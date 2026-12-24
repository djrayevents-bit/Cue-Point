/**
 * Custom passwordless OTP for CuePoint login.
 * Mounted from api/notify-launch.js (Hobby plan function limit) and
 * reached via /api/auth-otp rewrite in vercel.json.
 * Email codes go through Resend (bypasses broken Supabase magic-link mailer).
 * SMS codes use the same OTP, delivered via Twilio when configured,
 * after resolving the account by auth phone or djProfile.phone.
 */
const { createClient } = require("@supabase/supabase-js");
const ALLOWED_ORIGINS = require("./allowedOrigins");
const { isPrivateOs } = require("./privateOs");
const { isRateLimited, clientIp } = require("./rateLimit");

const GENERIC_SEND_OK = { ok: true };
const GENERIC_LOGIN_FAIL = "Could not send a sign-in code. Check the details and try again.";
const GENERIC_VERIFY_FAIL = "That code is invalid or expired. Request a new one.";

function admin() {
  return createClient(
    process.env.SUPABASE_URL,
    process.env.SUPABASE_SERVICE_ROLE_KEY
  );
}

function authClient() {
  // Verify OTP with the public anon key only — never the service role.
  const key = process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY;
  if (!key) return null;
  return createClient(process.env.SUPABASE_URL, key);
}

function digitsOnly(raw) {
  return String(raw || "").replace(/\D/g, "");
}

function normalizePhoneE164(raw) {
  if (!raw || typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith("+")) {
    const d = digitsOnly(trimmed);
    if (d.length >= 10 && d.length <= 15) return `+${d}`;
    return null;
  }
  const only = digitsOnly(trimmed);
  if (only.length === 10) return `+1${only}`;
  if (only.length === 11 && only.startsWith("1")) return `+${only}`;
  if (only.length >= 10 && only.length <= 15) return `+${only}`;
  return null;
}

function phonesMatch(a, b) {
  const da = digitsOnly(a);
  const db = digitsOnly(b);
  if (!da || !db) return false;
  if (da === db) return true;
  const ta = da.length === 11 && da.startsWith("1") ? da.slice(1) : da;
  const tb = db.length === 11 && db.startsWith("1") ? db.slice(1) : db;
  return ta === tb && ta.length >= 10;
}

function isValidEmail(email) {
  return typeof email === "string" && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}

function signupAllowed(body) {
  if (!body?.create) return false;
  if (isPrivateOs()) return false;
  return true;
}

async function sendResendEmail({ to, subject, html, text }) {
  if (!process.env.RESEND_API_KEY) {
    throw new Error("Email provider is not configured (RESEND_API_KEY).");
  }
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
    },
    body: JSON.stringify({
      from: "CuePoint <hello@cuepointplanning.com>",
      to: [String(to).trim()],
      subject,
      html,
      ...(text ? { text } : {}),
    }),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const msg = typeof data?.message === "string" ? data.message : "Email provider rejected the send";
    throw new Error(msg);
  }
  return data;
}

async function sendTwilioSms({ to, body }) {
  const sid = process.env.TWILIO_ACCOUNT_SID;
  const token = process.env.TWILIO_AUTH_TOKEN;
  const from = process.env.TWILIO_FROM_NUMBER || process.env.TWILIO_PHONE_NUMBER;
  if (!sid || !token || !from) {
    throw new Error("SMS provider is not configured (Twilio).");
  }
  const auth = Buffer.from(`${sid}:${token}`).toString("base64");
  const params = new URLSearchParams({ To: to, From: from, Body: body });
  const response = await fetch(
    `https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`,
    {
      method: "POST",
      headers: {
        Authorization: `Basic ${auth}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: params.toString(),
    }
  );
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const msg = typeof data?.message === "string" ? data.message : "SMS provider rejected the send";
    throw new Error(msg);
  }
  return data;
}

function emailMatchesUser(user, normalizedEmail) {
  if (!user || !normalizedEmail) return false;
  if (String(user.email || "").toLowerCase() === normalizedEmail) return true;
  const identities = Array.isArray(user.identities) ? user.identities : [];
  return identities.some((id) => {
    const idEmail = id?.identity_data?.email || id?.email || "";
    return String(idEmail).toLowerCase() === normalizedEmail;
  });
}

/**
 * Resolve auth user by email. Prefer GoTrue admin `filter` (not exposed on
 * listUsers in supabase-js), then paginate — never stop early just because
 * the API returned fewer rows than our requested perPage.
 */
async function findUserByEmail(supabase, email) {
  const normalized = String(email || "").trim().toLowerCase();
  if (!normalized) return null;

  if (typeof supabase.auth.admin.getUserByEmail === "function") {
    try {
      const { data, error } = await supabase.auth.admin.getUserByEmail(normalized);
      if (!error && data?.user && emailMatchesUser(data.user, normalized)) return data.user;
    } catch {
      /* fall through — method may be absent or broken on this GoTrue build */
    }
  }

  try {
    const url = new URL(`${process.env.SUPABASE_URL}/auth/v1/admin/users`);
    url.searchParams.set("page", "1");
    url.searchParams.set("per_page", "200");
    url.searchParams.set("filter", normalized);
    const res = await fetch(url.toString(), {
      headers: {
        apikey: process.env.SUPABASE_SERVICE_ROLE_KEY,
        Authorization: `Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY}`,
      },
    });
    if (res.ok) {
      const body = await res.json().catch(() => ({}));
      const users = Array.isArray(body?.users) ? body.users : [];
      const hit = users.find((u) => emailMatchesUser(u, normalized));
      if (hit) return hit;
    }
  } catch (e) {
    console.warn("auth-otp email filter lookup failed:", e?.message || e);
  }

  const perPage = 100;
  for (let page = 1; page <= 50; page += 1) {
    const { data, error } = await supabase.auth.admin.listUsers({ page, perPage });
    if (error) {
      console.warn("auth-otp listUsers failed:", error.message);
      throw new Error("lookup_failed");
    }
    const users = data?.users || [];
    if (!users.length) break;
    const hit = users.find((u) => emailMatchesUser(u, normalized));
    if (hit) return hit;
    if (users.length < perPage) break;
  }
  return null;
}

async function findUserByPhone(supabase, e164) {
  const perPage = 100;
  for (let page = 1; page <= 50; page += 1) {
    const { data, error } = await supabase.auth.admin.listUsers({ page, perPage });
    if (error) {
      console.warn("auth-otp listUsers phone failed:", error.message);
      throw new Error("lookup_failed");
    }
    const users = data?.users || [];
    if (!users.length) break;
    const hit = users.find((u) => phonesMatch(u.phone, e164));
    if (hit) return hit;
    if (users.length < perPage) break;
  }

  const { data: rows, error: qErr } = await supabase
    .from("user_data")
    .select("user_id, value")
    .eq("key", "djProfile");
  if (qErr) {
    console.warn("auth-otp profile phone lookup failed:", qErr.message);
    throw new Error("lookup_failed");
  }
  if (!Array.isArray(rows)) return null;

  for (const row of rows) {
    let value = row?.value;
    if (typeof value === "string") {
      try {
        value = JSON.parse(value);
      } catch {
        value = null;
      }
    }
    const profilePhone = value?.phone;
    if (!phonesMatch(profilePhone, e164)) continue;
    const { data, error } = await supabase.auth.admin.getUserById(row.user_id);
    if (!error && data?.user) return data.user;
  }
  return null;
}

async function ensurePhoneOnUser(supabase, user, e164) {
  if (phonesMatch(user.phone, e164)) return user;
  const { data, error } = await supabase.auth.admin.updateUserById(user.id, {
    phone: e164,
  });
  if (error) {
    console.warn("auth-otp phone link failed:", error.message);
    return user;
  }
  return data?.user || user;
}

async function issueEmailOtp(supabase, email) {
  const { data, error } = await supabase.auth.admin.generateLink({
    type: "magiclink",
    email: String(email).trim(),
  });
  if (error) throw error;
  const otp = data?.properties?.email_otp;
  if (!otp) throw new Error("Could not generate login code.");
  return String(otp);
}

function otpEmailHtml(otp) {
  return `<div style="font-family:-apple-system,BlinkMacSystemFont,Segoe UI,sans-serif;line-height:1.5;color:#16161A">
            <p style="font-size:16px;margin:0 0 12px">Your CuePoint sign-in code:</p>
            <p style="font-size:32px;font-weight:800;letter-spacing:0.2em;margin:0 0 16px">${otp}</p>
            <p style="font-size:13px;color:#8E8E93;margin:0">Expires in about an hour. If you didn’t request this, ignore this email.</p>
          </div>`;
}

module.exports = async function handler(req, res) {
  const origin = req.headers.origin;
  if (origin && ALLOWED_ORIGINS.has(origin)) {
    res.setHeader("Access-Control-Allow-Origin", origin);
  }
  res.setHeader("Vary", "Origin");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  if (req.method === "OPTIONS") return res.status(200).end();
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });

  if (!process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return res.status(500).json({ error: "Auth server is not configured." });
  }

  const body = req.body || {};
  const action = String(body.action || "send");
  const channel = body.channel === "sms" ? "sms" : "email";
  const ip = clientIp(req);

  try {
    const supabase = admin();

    if (action === "send") {
      if (await isRateLimited(`otp-send-ip:${ip}`, { limit: 5, windowMs: 15 * 60 * 1000 })) {
        return res.status(429).json({ error: "Too many codes requested. Wait a few minutes and try again." });
      }

      if (body.create && !signupAllowed(body)) {
        return res.status(403).json({ error: "New accounts are closed." });
      }

      if (channel === "email") {
        const email = String(body.email || "").trim().toLowerCase();
        if (!isValidEmail(email)) return res.status(400).json({ error: "Enter a valid email address." });
        if (await isRateLimited(`otp-send-email:${email}`, { limit: 3, windowMs: 15 * 60 * 1000 })) {
          return res.status(429).json({ error: "Too many codes requested. Wait a few minutes and try again." });
        }

        let user = await findUserByEmail(supabase, email);
        if (!user && signupAllowed(body)) {
          const meta = body.meta && typeof body.meta === "object" ? body.meta : {};
          const safeMeta = {
            name: typeof meta.name === "string" ? meta.name.slice(0, 120) : undefined,
            preferred_auth: meta.preferred_auth === "sms" ? "sms" : "email",
            billing_email: email,
          };
          const { data: created, error: createErr } = await supabase.auth.admin.createUser({
            email,
            email_confirm: false,
            user_metadata: safeMeta,
          });
          if (createErr) {
            const msg = String(createErr.message || "");
            if (/already|registered|exists/i.test(msg)) {
              return res.status(409).json({ error: "An account with that email already exists. Sign in instead." });
            }
            throw createErr;
          }
          user = created?.user || null;
        }
        if (!user) {
          // Same success shape as a real send — do not reveal whether the account exists.
          return res.status(200).json({ ...GENERIC_SEND_OK, channel: "email" });
        }

        const otp = await issueEmailOtp(supabase, email);
        await sendResendEmail({
          to: email,
          subject: `${otp} is your CuePoint sign-in code`,
          text: `Your CuePoint sign-in code is ${otp}. It expires in about an hour.\n\nIf you didn’t request this, you can ignore this email.`,
          html: otpEmailHtml(otp),
        });
        return res.status(200).json({ ok: true, channel: "email" });
      }

      const e164 = normalizePhoneE164(body.phone);
      if (!e164) return res.status(400).json({ error: "Enter a valid mobile number, like (555) 123-4567." });
      if (await isRateLimited(`otp-send-sms:${e164}`, { limit: 3, windowMs: 15 * 60 * 1000 })) {
        return res.status(429).json({ error: "Too many codes requested. Wait a few minutes and try again." });
      }

      let user = await findUserByPhone(supabase, e164);
      if (!user && signupAllowed(body)) {
        const email = String(body.email || "").trim().toLowerCase();
        if (!isValidEmail(email)) {
          return res.status(400).json({ error: "Enter a valid email (needed for billing & receipts)." });
        }
        const existingEmail = await findUserByEmail(supabase, email);
        if (existingEmail) {
          return res.status(409).json({
            error: "An account with that email already exists. Sign in with email, then add this phone under Account & Brand.",
          });
        }
        const meta = body.meta && typeof body.meta === "object" ? body.meta : {};
        // Prove email ownership first. Do not bind the caller's phone until that email is verified.
        const { data: created, error: createErr } = await supabase.auth.admin.createUser({
          email,
          email_confirm: false,
          user_metadata: {
            name: typeof meta.name === "string" ? meta.name.slice(0, 120) : undefined,
            preferred_auth: "sms",
            billing_email: email,
            pending_phone: e164,
          },
        });
        if (createErr) {
          const msg = String(createErr.message || "");
          if (/already|registered|exists|phone/i.test(msg)) {
            return res.status(409).json({ error: "That email or phone is already registered. Try signing in." });
          }
          throw createErr;
        }
        user = created?.user || null;
        if (user?.email) {
          const otp = await issueEmailOtp(supabase, user.email);
          await sendResendEmail({
            to: user.email,
            subject: `${otp} is your CuePoint sign-in code`,
            text: `Verify this email to finish creating your CuePoint account. Your code is ${otp}.`,
            html: otpEmailHtml(otp),
          });
          return res.status(200).json({
            ok: true,
            channel: "sms",
            email: user.email,
            deliveredVia: "email_verify",
            message: "Check your email for a code. We’ll add this phone after the email is verified.",
          });
        }
      }
      if (!user) {
        return res.status(200).json({ ...GENERIC_SEND_OK, channel: "sms" });
      }
      if (!user.email) {
        return res.status(200).json({ ...GENERIC_SEND_OK, channel: "sms" });
      }

      user = await ensurePhoneOnUser(supabase, user, e164);
      const otp = await issueEmailOtp(supabase, user.email);

      const twilioReady = !!(
        process.env.TWILIO_ACCOUNT_SID &&
        process.env.TWILIO_AUTH_TOKEN &&
        (process.env.TWILIO_FROM_NUMBER || process.env.TWILIO_PHONE_NUMBER)
      );

      if (twilioReady) {
        await sendTwilioSms({
          to: e164,
          body: `Your CuePoint code is ${otp}. It expires soon.`,
        });
        return res.status(200).json({ ok: true, channel: "sms", email: user.email });
      }

      await sendResendEmail({
        to: user.email,
        subject: `${otp} is your CuePoint sign-in code`,
        text: `You asked for a text code. SMS isn’t configured on the server yet, so here’s your CuePoint code: ${otp}`,
        html: otpEmailHtml(otp),
      });
      return res.status(200).json({
        ok: true,
        channel: "sms",
        email: user.email,
        deliveredVia: "email_fallback",
        message: "SMS isn’t configured yet — we emailed the code to your account email.",
      });
    }

    if (action === "resolve") {
      if (await isRateLimited(`otp-resolve-ip:${ip}`, { limit: 8, windowMs: 15 * 60 * 1000 })) {
        return res.status(429).json({ error: "Too many attempts. Wait a few minutes and try again." });
      }
      if (channel === "sms") {
        const e164 = normalizePhoneE164(body.phone);
        if (!e164) return res.status(400).json({ error: "Missing phone number." });
        const user = await findUserByPhone(supabase, e164);
        if (!user?.email) {
          return res.status(404).json({ error: GENERIC_VERIFY_FAIL });
        }
        return res.status(200).json({ ok: true, email: String(user.email).toLowerCase() });
      }
      const email = String(body.email || "").trim().toLowerCase();
      if (!isValidEmail(email)) return res.status(400).json({ error: "Enter a valid email address." });
      const user = await findUserByEmail(supabase, email);
      if (!user) {
        return res.status(404).json({ error: GENERIC_VERIFY_FAIL });
      }
      return res.status(200).json({ ok: true, email });
    }

    if (action === "verify") {
      if (await isRateLimited(`otp-verify-ip:${ip}`, { limit: 8, windowMs: 15 * 60 * 1000 })) {
        return res.status(429).json({ error: "Too many attempts. Wait a few minutes and try again." });
      }
      const token = String(body.token || "").replace(/\s/g, "");
      if (!token || token.length < 6) {
        return res.status(400).json({ error: "Enter the 6-digit code we sent." });
      }

      let email = String(body.email || "").trim().toLowerCase();
      if (channel === "sms") {
        const e164 = normalizePhoneE164(body.phone);
        if (!e164) return res.status(400).json({ error: "Missing phone number." });
        if (await isRateLimited(`otp-verify-sms:${e164}`, { limit: 5, windowMs: 15 * 60 * 1000 })) {
          return res.status(429).json({ error: "Too many attempts. Wait a few minutes and try again." });
        }
        const user = await findUserByPhone(supabase, e164);
        if (!user?.email) {
          return res.status(400).json({ error: GENERIC_VERIFY_FAIL });
        }
        email = String(user.email).toLowerCase();
      } else if (email) {
        if (await isRateLimited(`otp-verify-email:${email}`, { limit: 5, windowMs: 15 * 60 * 1000 })) {
          return res.status(429).json({ error: "Too many attempts. Wait a few minutes and try again." });
        }
      }
      if (!isValidEmail(email)) {
        return res.status(400).json({ error: "Missing email for verification." });
      }

      const client = authClient();
      if (!client) {
        return res.status(500).json({ error: "Auth server is not configured." });
      }
      const { data, error } = await client.auth.verifyOtp({
        email,
        token,
        type: "email",
      });
      if (error) {
        return res.status(400).json({ error: GENERIC_VERIFY_FAIL });
      }
      const session = data?.session;
      if (!session?.access_token || !session?.refresh_token) {
        return res.status(500).json({ error: "Code worked, but no session was returned. Try again." });
      }
      return res.status(200).json({
        ok: true,
        session: {
          access_token: session.access_token,
          refresh_token: session.refresh_token,
          expires_in: session.expires_in,
          expires_at: session.expires_at,
          token_type: session.token_type,
          user: session.user,
        },
      });
    }

    return res.status(400).json({ error: "Unknown action." });
  } catch (err) {
    console.error("auth-otp error:", err?.message || err);
    const msg = String(err?.message || "");
    if (/RESEND|email provider/i.test(msg)) {
      return res.status(500).json({ error: "Couldn’t send the email code. Try again in a minute." });
    }
    if (/SMS provider|Twilio/i.test(msg)) {
      return res.status(500).json({ error: "Couldn’t send the text. Try email login, or try again shortly." });
    }
    if (action === "send") {
      return res.status(500).json({ error: GENERIC_LOGIN_FAIL });
    }
    return res.status(500).json({ error: "Could not process login code." });
  }
};

module.exports.signupAllowed = signupAllowed;
module.exports.GENERIC_LOGIN_FAIL = GENERIC_LOGIN_FAIL;
