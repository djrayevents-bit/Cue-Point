const { createClient } = require("@supabase/supabase-js");
const crypto = require("crypto");
const authOtpHandler = require("./_lib/authOtpHandler");
const { applyCors } = require("./_lib/cors");
const { adminNotifyEmail } = require("./_lib/adminEmail");
const { escHtml } = require("./_lib/emailHtml");
const { isRateLimited, clientIp } = require("./_lib/rateLimit");
const { handleOperator, handleTags, handleTap } = require("./_lib/equipmentTags");

const WINDOW_MS = 10 * 60 * 1000;
const MAX_REQUESTS = 5;

function hashIP(ip) {
  const salt = process.env.IP_HASH_SALT || "";
  return crypto.createHash("sha256").update(ip + salt).digest("hex");
}

function isValidEmail(email) {
  if (typeof email !== "string") return false;
  if (email.length > 254) return false;
  // Pragmatic email regex - rejects obvious garbage, accepts real addresses
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function equipmentRoute(req) {
  const flag = String((req.query && req.query.equipment) || "");
  if (flag === "tags" || flag === "operator" || flag === "tap") return flag;
  const raw = [
    req.url,
    req.headers["x-forwarded-uri"],
    req.headers["x-vercel-original-url"],
    req.headers["x-original-url"],
  ].filter(Boolean).join(" ");
  if (/\/api\/equipment-tags(?:\?|$|\s)/.test(raw)) return "tags";
  if (/\/api\/equipment-operator(?:\?|$|\s)/.test(raw)) return "operator";
  if (/\/t\/[^/?\s]+/.test(raw)) return "tap";
  return "";
}

module.exports = async (req, res) => {
  // Hobby plan allows 12 serverless functions. Tag routes rewrite here.
  const equipment = equipmentRoute(req);
  if (equipment === "tags") return handleTags(req, res);
  if (equipment === "operator") return handleOperator(req, res);
  if (equipment === "tap") return handleTap(req, res);

  // Preflight has no body.action — must CORS here or Capacitor login fails with "Load failed".
  applyCors(req, res, { methods: "POST, OPTIONS", headers: "Content-Type, Authorization" });
  if (req.method === "OPTIONS") return res.status(200).end();

  // Hobby plan: fold login OTP into this public POST endpoint (also via /api/auth-otp rewrite).
  // Must include resolve — SMS login falls back to action=resolve when send didn't return email.
  const otpAction = String(req.body?.action || "");
  if (otpAction === "send" || otpAction === "verify" || otpAction === "resolve") {
    return authOtpHandler(req, res);
  }

  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });

  const rawIP = clientIp(req);
  const ipHash = hashIP(rawIP);

  if (await isRateLimited(`notify-launch:${ipHash}`, { limit: MAX_REQUESTS, windowMs: WINDOW_MS })) {
    return res.status(429).json({ error: "Too many requests. Please try again in a few minutes." });
  }

  const { email, name } = req.body || {};
  if (!isValidEmail(email)) {
    return res.status(400).json({ error: "Please enter a valid email address." });
  }

  const cleanEmail = email.trim().toLowerCase().replace(/[\r\n]+/g, "");
  const cleanName =
    typeof name === "string"
      ? name.trim().replace(/[\r\n]+/g, " ").slice(0, 100)
      : null;
  const userAgent = (req.headers["user-agent"] || "").slice(0, 500);

  const supabase = createClient(
    process.env.SUPABASE_URL,
    process.env.SUPABASE_SERVICE_ROLE_KEY
  );

  // Insert. If duplicate (unique index on lower(email)), treat as success silently
  // to avoid email enumeration via duplicate detection
  const { error: dbError } = await supabase
    .from("launch_notify_signups")
    .insert({
      email: cleanEmail,
      name: cleanName || null,
      ip_hash: ipHash,
      user_agent: userAgent,
    });

  // 23505 = unique violation (already on list) - return success
  if (dbError && dbError.code !== "23505") {
    console.error("notify-launch DB error:", dbError);
    return res.status(500).json({ error: "Could not save your signup. Try again?" });
  }

  // Send notification email to admin (only on new signups, not duplicates)
  const adminTo = adminNotifyEmail();
  if (!dbError && adminTo && process.env.RESEND_API_KEY) {
    try {
      await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${process.env.RESEND_API_KEY}`,
        },
        body: JSON.stringify({
          from: "CuePoint Launch List <hello@cuepointplanning.com>",
          to: [adminTo],
          subject: `[CuePoint Launch List] ${cleanName || "(no name)"} (${cleanEmail})`,
          html: `
            <h2 style="font-family:system-ui,sans-serif;margin:0 0 12px">New launch list signup</h2>
            <table style="font-family:system-ui,sans-serif;border-collapse:collapse">
              <tr><td style="padding:4px 12px 4px 0;color:#666">Name</td><td style="padding:4px 0;font-weight:600">${escHtml(cleanName || "(not provided)")}</td></tr>
              <tr><td style="padding:4px 12px 4px 0;color:#666">Email</td><td style="padding:4px 0;font-weight:600">${escHtml(cleanEmail)}</td></tr>
              <tr><td style="padding:4px 12px 4px 0;color:#666">Time</td><td style="padding:4px 0">${escHtml(new Date().toISOString())}</td></tr>
            </table>
          `,
        }),
      });
    } catch (err) {
      // Non-fatal: signup succeeded even if notification fails
      console.error("notify-launch notification email failed:", err.message);
    }
  }

  return res.status(200).json({ success: true });
};
