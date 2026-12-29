// Public booking form submit → append lead to the matched DJ's user_data.leads.
// POST { handle, name, email, ... } — no auth required. Service role write only for that DJ.

const { createClient } = require("@supabase/supabase-js");
const { applyCors } = require("./_lib/cors");
const { resolveUserIdByHandle, profileMatchesHandle, backfillHandleIndex } = require("./_lib/djHandles");
const { adminNotifyEmail } = require("./_lib/adminEmail");
const { isRateLimited, clientIp } = require("./_lib/rateLimit");
const { verifyTurnstile, turnstileTokenFromBody } = require("./_lib/turnstile");
const { DJ_RAY_BUSINESS_ID, isPublicDateUnavailable } = require("./_lib/businesses");
const { bookingConsentFromBody } = require("./_lib/contactPrivacy");


const WINDOW_MS = 15 * 60 * 1000;
const MAX_REQUESTS = 8;

const norm = (s) =>
  String(s || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "")
    .replace(/[^a-z0-9]/g, "");

function handleMatches(profile, userId, handleNorm) {
  if (!handleNorm) return false;
  if (String(userId) === handleNorm || norm(userId) === handleNorm) return true;
  if (!profile || typeof profile !== "object") return false;
  const candidates = [profile.subdomain, profile.bookingHandle, profile.djName, profile.businessName]
    .map(norm)
    .filter(Boolean);
  return candidates.includes(handleNorm);
}

function str(v, max = 500) {
  const s = String(v == null ? "" : v).trim();
  return s.length > max ? s.slice(0, max) : s;
}

function buildLead(body) {
  const name = str(body.name, 200);
  const email = str(body.email, 320);
  if (!name || !email) return { error: "Name and email are required" };

  const phone = str(body.phone, 40);
  const date = str(body.date, 40);
  const venue = str(body.venue, 300);
  const guestCount = str(body.guestCount, 40);
  const notes = str(body.notes, 4000);
  const eventType = str(body.eventType, 120);
  const packageName = str(body.packageName || body.selectedPackage, 200);
  const addOns = Array.isArray(body.selectedAddOns)
    ? body.selectedAddOns.map((a) => str(a, 120)).filter(Boolean).slice(0, 30)
    : Array.isArray(body.addOns)
      ? body.addOns.map((a) => str(a, 120)).filter(Boolean).slice(0, 30)
      : [];
  const customLines = Array.isArray(body.customAnswers)
    ? body.customAnswers
        .map((row) => {
          const label = str(row?.label, 120);
          const answer = str(row?.answer, 1000);
          return label && answer ? `${label}: ${answer}` : "";
        })
        .filter(Boolean)
        .slice(0, 40)
    : [];

  let budget = Number(body.budget);
  if (!Number.isFinite(budget) || budget < 0) budget = 0;
  if (budget > 1e7) budget = 1e7;

  const note = [
    venue ? `Venue: ${venue}` : "",
    guestCount ? `Guests: ${guestCount}` : "",
    notes,
    ...customLines,
  ]
    .filter(Boolean)
    .join("\n")
    .slice(0, 8000);

  const today = new Date().toISOString().slice(0, 10);
  const leadId = Date.now();

  return {
    lead: {
      id: leadId,
      name,
      email,
      phone,
      event: packageName || eventType || "Booking Request",
      eventType: eventType || "",
      date,
      venue,
      guestCount,
      budget,
      source: "Booking Form",
      status: "Hot",
      stage: "New Inquiry",
      note,
      selectedPackage: packageName || null,
      selectedAddOns: addOns,
      createdAt: today,
      last: "Just now",
      tasks: [],
      businessId: "biz_dj_ray",
    },
  };
}

function adminFallbackEmail() {
  return adminNotifyEmail();
}

function escHtml(s) {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

async function resolveDjNotifyEmail(supabase, userId) {
  const emails = new Set();
  try {
    const { data: authData } = await supabase.auth.admin.getUserById(userId);
    const authEmail = String(authData?.user?.email || "").trim();
    if (authEmail.includes("@")) emails.add(authEmail);
  } catch (err) {
    console.warn("booking-submit auth email:", err.message);
  }
  try {
    const { data: profileRow } = await supabase
      .from("user_data")
      .select("value")
      .eq("user_id", userId)
      .eq("key", "djProfile")
      .maybeSingle();
    const profileEmail = String(profileRow?.value?.email || "").trim();
    if (profileEmail.includes("@")) emails.add(profileEmail);
  } catch (err) {
    console.warn("booking-submit profile email:", err.message);
  }
  return [...emails];
}

async function sendResend({ to, subject, html, replyTo }) {
  if (!process.env.RESEND_API_KEY) {
    console.warn("booking-submit notify skipped: RESEND_API_KEY missing");
    return;
  }
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
    },
    body: JSON.stringify({
      from: "DJ Ray at CuePoint <hello@cuepointplanning.com>",
      replyTo: replyTo || "support@cuepointplanning.com",
      to: [to],
      subject,
      html,
    }),
  });
  if (!response.ok) {
    const body = await response.text().catch(() => "");
    console.error("booking-submit resend failed:", response.status, body);
  }
}

async function notifyBookingInquiry(supabase, userId, lead) {
  const addOns = Array.isArray(lead.selectedAddOns) ? lead.selectedAddOns.join(", ") : "";
  const notesOnly = String(lead.note || "")
    .split("\n")
    .filter((line) => !/^Venue:\s/i.test(line) && !/^Guests:\s/i.test(line))
    .join("\n")
    .trim();

  const rows = [
    ["Name", lead.name],
    ["Email", lead.email],
    ["Phone", lead.phone],
    ["Event type", lead.eventType || lead.event],
    ["Event date", lead.date],
    ["Venue", lead.venue],
    ["Guests", lead.guestCount],
    ["Package", lead.selectedPackage],
    ["Add-ons", addOns],
    ["Message / notes", notesOnly],
    ["Source", lead.source || "Booking Form"],
  ]
    .filter(([, v]) => v)
    .map(
      ([label, value]) =>
        `<tr><td style="padding:4px 12px 4px 0;color:#666;vertical-align:top">${escHtml(label)}</td><td style="padding:4px 0;font-weight:600;white-space:pre-wrap">${escHtml(value)}</td></tr>`
    )
    .join("");

  const subject = `[CuePoint] New booking inquiry — ${lead.name || "Client"}`;
  const html = `<h2 style="font-family:system-ui,sans-serif;margin:0 0 12px">New booking inquiry</h2><table style="font-family:system-ui,sans-serif;border-collapse:collapse">${rows}</table>`;

  const djEmails = (await resolveDjNotifyEmail(supabase, userId))
    .filter((email) => email.toLowerCase() !== String(lead.email || "").trim().toLowerCase());

  // Prefer DJ account/profile email; fall back to admin whitelist only.
  const recipients = djEmails.length > 0 ? djEmails : [adminFallbackEmail()].filter(Boolean);
  const clientReply = String(lead.email || "").trim();
  const replyTo = clientReply.includes("@") ? clientReply : undefined;

  await Promise.all(recipients.map((to) => sendResend({ to, subject, html, replyTo })));
}

module.exports = async (req, res) => {
  applyCors(req, res, { methods: "POST, OPTIONS", headers: "Content-Type" });
  if (req.method === "OPTIONS") return res.status(200).end();
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });

  const body = req.body || {};
  const handle = str(body.handle, 80);
  const handleNorm = norm(handle);
  if (!handleNorm) return res.status(400).json({ error: "Missing handle" });

  const ip = clientIp(req);
  const rateKey = `${ip}:${handleNorm}`;
  if (await isRateLimited(`booking:${rateKey}`, { limit: MAX_REQUESTS, windowMs: WINDOW_MS })) {
    return res.status(429).json({ error: "Too many requests. Please try again later." });
  }

  const captcha = await verifyTurnstile(turnstileTokenFromBody(body), { remoteip: ip });
  if (!captcha.ok) {
    return res.status(403).json({ error: captcha.error || "Captcha failed" });
  }

  const consent = bookingConsentFromBody(body);
  if (consent.error) return res.status(400).json({ error: consent.error });

  const built = buildLead(body);
  if (built.error) return res.status(400).json({ error: built.error });
  const { lead } = built;
  Object.assign(lead, consent.consent);
  lead.id = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

  const supabase = createClient(
    process.env.SUPABASE_URL,
    process.env.SUPABASE_SERVICE_ROLE_KEY
  );

  try {
    let matchedUserId = null;

    // Prefer explicit djUserId from load response when present, still verify handle match.
    const claimedId = str(body.djUserId, 80);
    if (claimedId) {
      const { data: profileRow, error: pErr } = await supabase
        .from("user_data")
        .select("user_id, value")
        .eq("user_id", claimedId)
        .eq("key", "djProfile")
        .maybeSingle();
      if (pErr) {
        console.error("booking-submit profile by id:", pErr.message);
        return res.status(500).json({ error: "Submit failed" });
      }
      if (profileRow && handleMatches(profileRow.value, profileRow.user_id, handleNorm)) {
        matchedUserId = profileRow.user_id;
      }
    }

    if (!matchedUserId) {
      try {
        matchedUserId = await resolveUserIdByHandle(supabase, handle);
      } catch (e) {
        console.error("booking-submit handle resolve:", e.message);
        return res.status(500).json({ error: "Submit failed" });
      }
    }

    if (matchedUserId) {
      const { data: profileRow } = await supabase
        .from("user_data")
        .select("value")
        .eq("user_id", matchedUserId)
        .eq("key", "djProfile")
        .maybeSingle();
      if (!profileMatchesHandle(profileRow?.value, matchedUserId, handleNorm)) {
        matchedUserId = null;
      } else {
        await backfillHandleIndex(supabase, matchedUserId, profileRow.value);
      }
    }

    if (!matchedUserId) {
      return res.status(404).json({ error: "DJ not found" });
    }

    if (lead.date) {
      const { data: availRows, error: availErr } = await supabase
        .from("user_data")
        .select("key, value")
        .eq("user_id", matchedUserId)
        .in("key", ["blockedDates", "meetingSettings", "events"]);
      if (availErr) {
        console.error("booking-submit availability read:", availErr.message);
        return res.status(500).json({ error: "Submit failed" });
      }
      const avail = {};
      for (const row of availRows || []) avail[row.key] = row.value;
      if (isPublicDateUnavailable(lead.date, {
        blockedDates: avail.blockedDates,
        dateOverrides: avail.meetingSettings?.dateOverrides,
        events: avail.events,
      }, DJ_RAY_BUSINESS_ID)) {
        return res.status(409).json({ error: "That date is not available. Please pick another day." });
      }
    }

    let wroteLead = false;
    for (let attempt = 0; attempt < 5 && !wroteLead; attempt += 1) {
      const { data: leadsRow, error: leadsErr } = await supabase
        .from("user_data")
        .select("value, updated_at")
        .eq("user_id", matchedUserId)
        .eq("key", "leads")
        .maybeSingle();
      if (leadsErr) {
        console.error("booking-submit leads read:", leadsErr.message);
        return res.status(500).json({ error: "Submit failed" });
      }

      const existing = Array.isArray(leadsRow?.value) ? leadsRow.value : [];
      if (existing.some((row) => String(row?.id) === String(lead.id))) {
        wroteLead = true;
        break;
      }
      const merged = [lead, ...existing];
      const updated_at = new Date().toISOString();

      if (!leadsRow) {
        const { error: insertErr } = await supabase.from("user_data").insert({
          user_id: matchedUserId,
          key: "leads",
          value: merged,
          updated_at,
        });
        if (!insertErr) {
          wroteLead = true;
          break;
        }
        if (insertErr.code !== "23505") {
          console.error("booking-submit leads insert:", insertErr.message);
          return res.status(500).json({ error: "Submit failed" });
        }
        continue;
      }

      const { data: updatedRows, error: writeErr } = await supabase
        .from("user_data")
        .update({ value: merged, updated_at })
        .eq("user_id", matchedUserId)
        .eq("key", "leads")
        .eq("updated_at", leadsRow.updated_at)
        .select("updated_at");
      if (writeErr) {
        console.error("booking-submit leads write:", writeErr.message);
        return res.status(500).json({ error: "Submit failed" });
      }
      if (Array.isArray(updatedRows) && updatedRows.length) {
        wroteLead = true;
        break;
      }
    }
    if (!wroteLead) {
      console.error("booking-submit leads write: concurrent update retries exhausted");
      return res.status(503).json({ error: "Could not save that inquiry. Please try again." });
    }

    // Soft-start notify via Resend (server-side; no visitor session).
    // Lead write already succeeded — email failure must not change the response.
    try {
      await notifyBookingInquiry(supabase, matchedUserId, lead);
    } catch (mailErr) {
      console.error("booking-submit notify:", mailErr.message);
    }

    return res.status(200).json({ ok: true, leadId: lead.id });
  } catch (err) {
    console.error("booking-submit error:", err.message);
    return res.status(500).json({ error: "Submit failed" });
  }
};
