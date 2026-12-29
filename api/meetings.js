const { createClient } = require("@supabase/supabase-js");
const crypto = require("crypto");
const {
  createMeetEvent,
  updateMeetEvent,
  cancelMeetEvent,
  googleConfigured,
  buildAuthUrl,
  saveStoredAuth,
  getStoredAuth,
  clearStoredAuth,
  exchangeCode,
  fetchGoogleEmail,
  appOrigin,
} = require("./_lib/googleCalendar");
const {
  zoomConfigured,
  getStoredAuth: getZoomAuth,
  saveStoredAuth: saveZoomAuth,
  clearStoredAuth: clearZoomAuth,
  exchangeCode: exchangeZoomCode,
  fetchZoomEmail,
  buildAuthUrl: buildZoomAuthUrl,
  createZoomMeeting,
} = require("./_lib/zoom");
const {
  DJ_RAY_BUSINESS_ID,
  bookedEventDatesForBusiness,
  isDateBlockedForBusiness,
  overridesForBusiness,
  settingsForBusiness,
} = require("./_lib/businesses");
const { runMeetingReminders } = require("./_lib/meetingReminders");
const { isCronAuthorized, isAllowedMeetLink } = require("./_lib/meetingSecurity");
const ALLOWED_ORIGINS = require("./_lib/allowedOrigins");
const { applyCors } = require("./_lib/cors");
const { clientIp } = require("./_lib/rateLimit");
const { rejectPartner, rejectUnlessOwner } = require("./_lib/partnerAccess");
const { isRateLimited: durableRateLimited } = require("./_lib/rateLimit");
const { publicProfile } = require("./_lib/publicProfile");
const { safeAppOrigin } = require("./_lib/safeOrigin");

/** URL-safe token with ≥128 bits of entropy. */
function makeSecretToken(byteLength = 18) {
  const n = Math.max(16, byteLength | 0);
  return crypto.randomBytes(n).toString("base64url");
}

const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY
);

const rateLimitMap = new Map();
const WINDOW_MS = 15 * 60 * 1000;
const MAX_REQUESTS = 12;

const normalizeHandle = (h) =>
  String(h || "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");

const slugFromProfile = (p) =>
  normalizeHandle(p?.bookingHandle || p?.subdomain || p?.djName || p?.businessName || "");

function isRateLimited(key) {
  const now = Date.now();
  const entry = rateLimitMap.get(key) || { count: 0, start: now };
  if (now - entry.start > WINDOW_MS) {
    rateLimitMap.set(key, { count: 1, start: now });
    return false;
  }
  if (entry.count >= MAX_REQUESTS) return true;
  entry.count++;
  rateLimitMap.set(key, entry);
  return false;
}

function escHtml(s) {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function formatWhen(date, startTime, endTime, timezone) {
  const tz = timezone ? ` (${timezone})` : "";
  return `${date} · ${startTime}–${endTime}${tz}`;
}

function slugifyMeetingType(s) {
  return (
    String(s || "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 40) || "meeting"
  );
}

function meetingLocationId(type) {
  const id = String(type?.location || "").toLowerCase();
  if (id === "phone" || id === "google_meet" || id === "zoom") return id;
  const title = String(type?.title || "");
  if (/zoom/i.test(title)) return "zoom";
  if (/phone/i.test(title)) return "phone";
  return "google_meet";
}

function normalizeFormFields(fields) {
  return (Array.isArray(fields) ? fields : [])
    .filter((f) => f && (f.label || f.id))
    .map((f, i) => ({
      id: String(f.id || `ff-${i}`),
      label: String(f.label || "Question").trim() || "Question",
      type: ["text", "textarea", "email", "phone", "date", "number", "select"].includes(f.type)
        ? f.type
        : "text",
      required: !!f.required,
      placeholder: String(f.placeholder || ""),
      options: Array.isArray(f.options)
        ? f.options.map((o) => String(o || "").trim()).filter(Boolean)
        : [],
    }));
}

/** Resolve Calendly-style meeting types; migrates legacy single title/duration. */
function normalizeMeetingTypes(settings = {}) {
  const raw = Array.isArray(settings.meetingTypes) ? settings.meetingTypes : [];
  const cleaned = raw
    .filter((t) => t && (t.title || t.id))
    .map((t, i) => {
      const title = String(t.title || "Meeting").trim() || "Meeting";
      return {
        id: String(t.id || `mt-${i}`),
        slug: slugifyMeetingType(t.slug || title),
        title,
        description: String(t.description || ""),
        durationMins: Math.max(5, Number(t.durationMins) || Number(settings.durationMins) || 30),
        enabled: t.enabled !== false,
        location: meetingLocationId(t),
        formFields: normalizeFormFields(t.formFields),
        ...(t.weeklyHours && typeof t.weeklyHours === "object"
          ? { weeklyHours: cloneWeeklyHours(t.weeklyHours) }
          : {}),
      };
    });
  if (cleaned.length) {
    const seen = new Set();
    return cleaned.map((t) => {
      let slug = t.slug;
      let n = 2;
      while (seen.has(slug)) slug = `${t.slug}-${n++}`;
      seen.add(slug);
      return { ...t, slug };
    });
  }
  return [
    {
      id: "mt-default",
      slug: "meeting",
      title: settings.title || "Book a Meeting",
      description: settings.description || "",
      durationMins: Number(settings.durationMins) || 30,
      enabled: true,
      location: "google_meet",
      formFields: [],
    },
  ];
}

function resolveMeetingType(settings, { meetingTypeId, typeSlug } = {}) {
  const types = normalizeMeetingTypes(settings).filter((t) => t.enabled);
  if (!types.length) return null;
  if (meetingTypeId) {
    const byId = types.find((t) => String(t.id) === String(meetingTypeId));
    if (byId) return byId;
  }
  if (typeSlug) {
    const bySlug = types.find((t) => t.slug === slugifyMeetingType(typeSlug));
    if (bySlug) return bySlug;
  }
  if (types.length === 1) return types[0];
  return null;
}

function sanitizeFormAnswers(rawAnswers, formFields) {
  const fields = Array.isArray(formFields) ? formFields : [];
  const byId = new Map(
    (Array.isArray(rawAnswers) ? rawAnswers : []).map((a) => [String(a?.id || ""), a])
  );
  const out = [];
  for (const f of fields) {
    const raw = byId.get(String(f.id));
    const value = String(raw?.value ?? "").trim();
    if (f.required && !value) {
      return { error: `Please fill in "${f.label}"` };
    }
    out.push({ id: f.id, label: f.label, value });
  }
  return { answers: out };
}

function buildMeetingIcs({ meeting, djName, joinUrl }) {
  const stamp = new Date().toISOString().replace(/[-:.]/g, "").slice(0, 15) + "Z";
  const start = `${meeting.date.replace(/-/g, "")}T${String(meeting.startTime).replace(":", "")}00`;
  const end = `${meeting.date.replace(/-/g, "")}T${String(meeting.endTime).replace(":", "")}00`;
  const summary = String(meeting.title || `Meeting with ${djName}`).replace(/[,;\n]/g, " ");
  const desc = [
    `Scheduled via CuePoint Planning with ${djName}.`,
    meeting.notes ? `Notes: ${meeting.notes}` : "",
    joinUrl ? `Join page: ${joinUrl}` : "",
    meeting.meetLink ? `Meet link: ${meeting.meetLink}` : "",
  ]
    .filter(Boolean)
    .join("\\n")
    .replace(/[,;]/g, " ");
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//CuePoint Planning//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:meeting-${meeting.id}@cuepointplanning.com`,
    `DTSTAMP:${stamp}`,
    `DTSTART:${start}`,
    `DTEND:${end}`,
    `SUMMARY:${summary}`,
    `DESCRIPTION:${desc}`,
    "STATUS:CONFIRMED",
    "TRANSP:OPAQUE",
    "END:VEVENT",
    "END:VCALENDAR",
  ];
  return lines.join("\r\n");
}

async function resolveDjEmails(userId, profile) {
  const emails = new Set();
  try {
    const { data: authData } = await supabase.auth.admin.getUserById(userId);
    const authEmail = String(authData?.user?.email || "").trim();
    if (authEmail.includes("@")) emails.add(authEmail);
  } catch (err) {
    console.warn("meetings auth email:", err.message);
  }
  const profileEmail = String(profile?.email || "").trim();
  if (profileEmail.includes("@")) emails.add(profileEmail);
  return [...emails];
}

async function sendResend({ to, subject, html, replyTo, attachments }) {
  if (!process.env.RESEND_API_KEY) {
    console.warn("meetings email skipped: RESEND_API_KEY missing");
    return { ok: false, skipped: true };
  }
  const payload = {
    from: "CuePoint Planning <hello@cuepointplanning.com>",
    replyTo: replyTo || "support@cuepointplanning.com",
    to: [to],
    subject,
    html,
  };
  if (attachments?.length) payload.attachments = attachments;

  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
    },
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    const body = await response.text().catch(() => "");
    console.error("meetings resend failed:", response.status, body);
    return { ok: false, status: response.status };
  }
  return { ok: true };
}

function appBaseUrl(req) {
  const origin = req.headers.origin;
  if (origin && ALLOWED_ORIGINS.has(origin)) return origin;
  return safeAppOrigin(req);
}

async function notifyMeetingBooked({ req, userId, profile, meeting, settings }) {
  const djName = profile?.businessName || profile?.djName || "Your DJ";
  const when = formatWhen(meeting.date, meeting.startTime, meeting.endTime, settings?.timezone);
  const base = appBaseUrl(req);
  const joinUrl = `${base}/app#/m/${meeting.id}/${meeting.joinToken}`;
  const ics = buildMeetingIcs({ meeting, djName, joinUrl });
  const icsAttachment = {
    filename: "cuepoint-meeting.ics",
    content: Buffer.from(ics, "utf8").toString("base64"),
  };

  const clientHtml = `
    <div style="font-family:system-ui,sans-serif;max-width:560px">
      <h2 style="margin:0 0 12px">You're booked with ${escHtml(djName)}</h2>
      <p style="color:#444;line-height:1.6">Your meeting is confirmed for <strong>${escHtml(when)}</strong>.</p>
      <p style="color:#444;line-height:1.6">Use this page when it's time to join (Google Meet link appears here once your DJ adds it):</p>
      <p><a href="${escHtml(joinUrl)}" style="color:#6C4DF6;font-weight:700">${escHtml(joinUrl)}</a></p>
      <p style="color:#888;font-size:13px">A calendar invite (.ics) is attached. You can also add it from Google Calendar using the link in CuePoint.</p>
      <p style="color:#aaa;font-size:12px;margin-top:24px">Powered by CuePoint Planning</p>
    </div>`;

  const djRows = [
    ["Type", meeting.meetingTypeTitle || meeting.title],
    ["Client", meeting.clientName],
    ["Email", meeting.clientEmail],
    ["Phone", meeting.clientPhone],
    ["When", when],
    ["Notes", meeting.notes],
    ...(Array.isArray(meeting.formAnswers)
      ? meeting.formAnswers.filter((a) => a?.value).map((a) => [a.label || "Answer", a.value])
      : []),
  ]
    .filter(([, v]) => v)
    .map(
      ([label, value]) =>
        `<tr><td style="padding:4px 12px 4px 0;color:#666;vertical-align:top">${escHtml(label)}</td><td style="padding:4px 0;font-weight:600;white-space:pre-wrap">${escHtml(value)}</td></tr>`
    )
    .join("");

  const djHtml = `
    <div style="font-family:system-ui,sans-serif;max-width:560px">
      <h2 style="margin:0 0 12px">New meeting booked</h2>
      <table style="border-collapse:collapse">${djRows}</table>
      <p style="margin-top:16px"><a href="${escHtml(base)}/app#meetings" style="color:#6C4DF6;font-weight:700">Open Meetings in CuePoint</a> to attach a Google Meet link.</p>
    </div>`;

  const clientTo = String(meeting.clientEmail || "").trim();
  const djEmails = await resolveDjEmails(userId, profile);
  const tasks = [];

  if (clientTo.includes("@")) {
    tasks.push(
      sendResend({
        to: clientTo,
        subject: `Confirmed: ${meeting.title || "Meeting"} with ${djName}`,
        html: clientHtml,
        replyTo: djEmails[0] || undefined,
        attachments: [icsAttachment],
      })
    );
  }

  for (const to of djEmails) {
    if (to.toLowerCase() === clientTo.toLowerCase()) continue;
    tasks.push(
      sendResend({
        to,
        subject: `[CuePoint] New meeting — ${meeting.clientName || "Client"}`,
        html: djHtml,
        replyTo: clientTo.includes("@") ? clientTo : undefined,
        attachments: [icsAttachment],
      })
    );
  }

  await Promise.all(tasks);
}

async function notifyMeetingCancelled({ userId, profile, meeting, settings }) {
  const djName = profile?.businessName || profile?.djName || "Your DJ";
  const when = formatWhen(meeting.date, meeting.startTime, meeting.endTime, settings?.timezone);
  const clientTo = String(meeting.clientEmail || "").trim();
  const djEmails = await resolveDjEmails(userId, profile);

  const clientHtml = `
    <div style="font-family:system-ui,sans-serif;max-width:560px">
      <h2 style="margin:0 0 12px">Meeting cancelled</h2>
      <p style="color:#444;line-height:1.6">Your meeting with <strong>${escHtml(djName)}</strong> on <strong>${escHtml(when)}</strong> was cancelled.</p>
      <p style="color:#888;font-size:13px">Reply to this email if you need to reschedule.</p>
    </div>`;

  const djHtml = `
    <div style="font-family:system-ui,sans-serif;max-width:560px">
      <h2 style="margin:0 0 12px">Meeting cancelled</h2>
      <p style="color:#444">${escHtml(meeting.clientName)} · ${escHtml(when)}</p>
    </div>`;

  const tasks = [];
  if (clientTo.includes("@")) {
    tasks.push(
      sendResend({
        to: clientTo,
        subject: `Cancelled: meeting with ${djName}`,
        html: clientHtml,
        replyTo: djEmails[0] || undefined,
      })
    );
  }
  for (const to of djEmails) {
    if (to.toLowerCase() === clientTo.toLowerCase()) continue;
    tasks.push(
      sendResend({
        to,
        subject: `[CuePoint] Meeting cancelled — ${meeting.clientName || "Client"}`,
        html: djHtml,
        replyTo: clientTo.includes("@") ? clientTo : undefined,
      })
    );
  }
  await Promise.all(tasks);
}

async function notifyMeetLinkReady({ userId, profile, meeting }) {
  const djName = profile?.businessName || profile?.djName || "Your DJ";
  const clientTo = String(meeting.clientEmail || "").trim();
  if (!clientTo.includes("@") || !meeting.meetLink) return;
  const djEmails = await resolveDjEmails(userId, profile);
  const html = `
    <div style="font-family:system-ui,sans-serif;max-width:560px">
      <h2 style="margin:0 0 12px">Your Google Meet link is ready</h2>
      <p style="color:#444;line-height:1.6">${escHtml(djName)} added the video link for your meeting on <strong>${escHtml(meeting.date)} · ${escHtml(meeting.startTime)}</strong>.</p>
      <p><a href="${escHtml(meeting.meetLink)}" style="display:inline-block;background:#6C4DF6;color:#fff;text-decoration:none;font-weight:700;border-radius:8px;padding:10px 16px">Join Google Meet</a></p>
    </div>`;
  await sendResend({
    to: clientTo,
    subject: `Meet link ready — ${meeting.title || "your meeting"}`,
    html,
    replyTo: djEmails[0] || undefined,
  });
}

async function findDjByHandle(handle) {
  const target = normalizeHandle(handle);
  if (!target) return null;

  const { data: rows, error } = await supabase
    .from("user_data")
    .select("user_id, key, value")
    .in("key", ["djProfile", "meetingSettings", "meetings", "blockedDates", "events"]);


  if (error) throw error;

  const byUser = {};
  for (const row of rows || []) {
    if (!byUser[row.user_id]) byUser[row.user_id] = { userId: row.user_id };
    byUser[row.user_id][row.key] = row.value;
  }

  for (const data of Object.values(byUser)) {
    const slug = slugFromProfile(data.djProfile || {});
    if (slug === target || normalizeHandle(data.userId) === target) return data;
  }

  return null;
}

function slotTaken(meetings, date, startTime, endTime, excludeId) {
  return (meetings || []).some((m) => {
    if (excludeId && String(m.id) === String(excludeId)) return false;
    if (m.status === "cancelled") return false;
    if (m.date !== date) return false;
    return m.startTime < endTime && m.endTime > startTime;
  });
}

function addMinutes(timeHHMM, mins) {
  const [h, m] = timeHHMM.split(":").map(Number);
  const total = h * 60 + m + mins;
  const nh = Math.floor(total / 60) % 24;
  const nm = total % 60;
  return `${String(nh).padStart(2, "0")}:${String(nm).padStart(2, "0")}`;
}

function timeToMins(t) {
  const [h, m] = String(t || "00:00").split(":").map(Number);
  return h * 60 + m;
}

function cloneWeeklyHours(source) {
  const src = source && typeof source === "object" ? source : {};
  const out = {};
  for (let d = 0; d <= 6; d += 1) {
    const ranges = src[d] ?? src[String(d)] ?? [];
    out[d] = (Array.isArray(ranges) ? ranges : [])
      .filter((r) => r && r.start && r.end)
      .map((r) => ({ start: String(r.start), end: String(r.end) }));
  }
  return out;
}

function settingsForType(settings, type) {
  const weekly = type?.weeklyHours && typeof type.weeklyHours === "object"
    ? type.weeklyHours
    : settings?.weeklyHours;
  return { ...(settings || {}), weeklyHours: cloneWeeklyHours(weekly) };
}

function getWindowsForDate(settings, ds) {
  const override = (settings?.dateOverrides || []).find((o) => o && o.date === ds);
  if (override) {
    if (override.type === "unavailable") return [];
    if (override.type === "custom") return Array.isArray(override.hours) ? override.hours : [];
  }
  const d = new Date(ds + "T12:00:00");
  const day = d.getDay();
  const weekly = settings.weeklyHours || {};
  return weekly[day] || weekly[String(day)] || [];
}

function isSlotAllowed(settings, date, startTime, endTime) {
  const windows = getWindowsForDate(settings, date);
  if (!windows.length) return false;
  return windows.some(
    (w) =>
      w?.start &&
      w?.end &&
      timeToMins(startTime) >= timeToMins(w.start) &&
      timeToMins(endTime) <= timeToMins(w.end)
  );
}

async function loadProfile(userId) {
  const { data } = await supabase
    .from("user_data")
    .select("value")
    .eq("user_id", userId)
    .eq("key", "djProfile")
    .maybeSingle();
  return data?.value || {};
}

async function loadMeetingSettings(userId) {
  const { data } = await supabase
    .from("user_data")
    .select("value")
    .eq("user_id", userId)
    .eq("key", "meetingSettings")
    .maybeSingle();
  return data?.value || {};
}

module.exports = async function handler(req, res) {
  applyCors(req, res, {
    methods: "GET, POST, PATCH, DELETE, OPTIONS",
    headers: "Content-Type, Authorization",
  });
  if (req.method === "OPTIONS") return res.status(200).end();

  try {
    const bearer = String(req.headers.authorization || "");
    if (bearer.startsWith("Bearer ") && process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY) {
      const gate = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
      const { data } = await gate.auth.getUser(bearer.slice(7));
      if (data?.user && rejectUnlessOwner(res, data.user)) return;
    }
    // --- Cron: daily meeting reminders (Hobby-safe path on /api/meetings) ---
    if (req.method === "GET" || req.method === "POST") {
      const cronPath =
        req.query.reminders === "1" ||
        req.headers["x-vercel-cron"] === "1" ||
        isCronAuthorized(req);
      if (cronPath && !req.query.handle && !req.query.meetingId && !req.query.google && !req.query.zoom && !req.query.code) {
        return runMeetingReminders(req, res);
      }
    }

    // --- Google OAuth callback (redirect URI = /api/meetings) ---
    if (req.method === "GET" && req.query.code && req.query.state && !req.query.handle && !req.query.meetingId) {
      const origin = appOrigin(req);
      if (String(req.query.state).startsWith("z.")) {
        const failZoom = (msg) => {
          res.writeHead(302, {
            Location: `${origin}/app#meetings?zoom=error&msg=${encodeURIComponent(msg || "connect_failed")}`,
          });
          return res.end();
        };
        if (!zoomConfigured()) return failZoom("not_configured");
        const { code, state, error: oauthErr } = req.query || {};
        if (oauthErr) return failZoom(String(oauthErr));
        const parts = String(state).split(".");
        const userId = parts[1];
        const nonce = parts[2];
        if (!userId || !nonce) return failZoom("bad_state");
        try {
          const pending = await getZoomAuth(userId);
          if (!pending?.pendingNonce || pending.pendingNonce !== nonce) return failZoom("state_mismatch");
          const tokens = await exchangeZoomCode(code, req);
          const email = await fetchZoomEmail(tokens.access_token);
          await saveZoomAuth(userId, {
            ...pending,
            accessToken: tokens.access_token,
            refreshToken: tokens.refresh_token || pending.refreshToken || "",
            expiresAt: Date.now() + (Number(tokens.expires_in) || 3600) * 1000,
            email,
            connectedAt: new Date().toISOString(),
            pendingNonce: "",
          });
          res.writeHead(302, { Location: `${origin}/app#meetings?zoom=connected` });
          return res.end();
        } catch (e) {
          console.error("zoom callback:", e);
          return failZoom(e.message || "callback_failed");
        }
      }
      const fail = (msg) => {
        res.writeHead(302, {
          Location: `${origin}/app#meetings?google=error&msg=${encodeURIComponent(msg || "connect_failed")}`,
        });
        return res.end();
      };
      if (!googleConfigured()) return fail("not_configured");
      const { code, state, error: oauthErr } = req.query || {};
      if (oauthErr) return fail(String(oauthErr));
      const [userId, nonce] = String(state).split(".");
      if (!userId || !nonce) return fail("bad_state");
      try {
        const pending = await getStoredAuth(userId);
        if (!pending?.pendingNonce || pending.pendingNonce !== nonce) return fail("state_mismatch");
        const tokens = await exchangeCode(code, req);
        const email = await fetchGoogleEmail(tokens.access_token);
        await saveStoredAuth(userId, {
          accessToken: tokens.access_token,
          refreshToken: tokens.refresh_token || pending.refreshToken || "",
          expiresAt: Date.now() + (Number(tokens.expires_in) || 3600) * 1000,
          email,
          connectedAt: new Date().toISOString(),
        });
        res.writeHead(302, { Location: `${origin}/app#meetings?google=connected` });
        return res.end();
      } catch (e) {
        console.error("google calendar callback:", e);
        return fail(e.message || "callback_failed");
      }
    }

    // --- Google connect / status ---
    if (req.method === "GET" && (req.query.google === "connect" || req.query.google === "status")) {
      const auth = req.headers.authorization || "";
      const bearer = auth.startsWith("Bearer ") ? auth.slice(7) : "";
      if (!bearer) return res.status(401).json({ error: "Not signed in" });
      const { data: userData, error: userErr } = await supabase.auth.getUser(bearer);
      if (userErr || !userData?.user) return res.status(401).json({ error: "Not signed in" });
      const user = userData.user;

      if (req.query.google === "status") {
        const stored = await getStoredAuth(user.id);
        const connected = !!(stored?.refreshToken || stored?.accessToken);
        return res.status(200).json({
          configured: googleConfigured(),
          connected,
          email: connected ? stored.email || "" : "",
          connectedAt: connected ? stored.connectedAt || null : null,
        });
      }

      // google=connect
      if (!googleConfigured()) {
        return res.status(503).json({
          error: "Google Calendar is not configured. Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET.",
        });
      }
      const nonce = crypto.randomBytes(12).toString("hex");
      const existing = await getStoredAuth(user.id);
      await saveStoredAuth(user.id, {
        ...(existing || {}),
        pendingNonce: nonce,
        pendingAt: new Date().toISOString(),
      });
      const url = buildAuthUrl({ userId: user.id, req, stateNonce: nonce });
      if (req.query.redirect === "0") return res.status(200).json({ url });
      res.writeHead(302, { Location: url });
      return res.end();
    }

    if (req.method === "DELETE" && req.query.google === "1") {
      const auth = req.headers.authorization || "";
      const bearer = auth.startsWith("Bearer ") ? auth.slice(7) : "";
      if (!bearer) return res.status(401).json({ error: "Not signed in" });
      const { data: userData, error: userErr } = await supabase.auth.getUser(bearer);
      if (userErr || !userData?.user) return res.status(401).json({ error: "Not signed in" });
      await clearStoredAuth(userData.user.id);
      return res.status(200).json({ ok: true });
    }

    if (req.method === "GET" && (req.query.zoom === "connect" || req.query.zoom === "status")) {
      const auth = req.headers.authorization || "";
      const bearer = auth.startsWith("Bearer ") ? auth.slice(7) : "";
      if (!bearer) return res.status(401).json({ error: "Not signed in" });
      const { data: userData, error: userErr } = await supabase.auth.getUser(bearer);
      if (userErr || !userData?.user) return res.status(401).json({ error: "Not signed in" });
      const user = userData.user;
      if (req.query.zoom === "status") {
        const stored = await getZoomAuth(user.id);
        const connected = !!(stored?.refreshToken || stored?.accessToken);
        return res.status(200).json({
          configured: zoomConfigured(),
          connected,
          email: connected ? stored.email || "" : "",
          personalLink: stored?.personalLink || "",
        });
      }
      if (!zoomConfigured()) {
        return res.status(503).json({
          error: "Zoom is not configured. Set ZOOM_CLIENT_ID and ZOOM_CLIENT_SECRET, or save a personal Zoom link.",
        });
      }
      const nonce = crypto.randomBytes(12).toString("hex");
      const existing = await getZoomAuth(user.id);
      await saveZoomAuth(user.id, {
        ...(existing || {}),
        pendingNonce: nonce,
        pendingAt: new Date().toISOString(),
      });
      const url = buildZoomAuthUrl({ userId: user.id, req, stateNonce: nonce });
      if (req.query.redirect === "0") return res.status(200).json({ url });
      res.writeHead(302, { Location: url });
      return res.end();
    }

    if (req.method === "POST" && req.query.zoom === "link") {
      const auth = req.headers.authorization || "";
      const bearer = auth.startsWith("Bearer ") ? auth.slice(7) : "";
      if (!bearer) return res.status(401).json({ error: "Not signed in" });
      const { data: userData, error: userErr } = await supabase.auth.getUser(bearer);
      if (userErr || !userData?.user) return res.status(401).json({ error: "Not signed in" });
      const link = String(req.body?.link || "").trim();
      const existing = await getZoomAuth(userData.user.id);
      await saveZoomAuth(userData.user.id, { ...(existing || {}), personalLink: link });
      return res.status(200).json({ ok: true, personalLink: link });
    }

    if (req.method === "DELETE" && req.query.zoom === "1") {
      const auth = req.headers.authorization || "";
      const bearer = auth.startsWith("Bearer ") ? auth.slice(7) : "";
      if (!bearer) return res.status(401).json({ error: "Not signed in" });
      const { data: userData, error: userErr } = await supabase.auth.getUser(bearer);
      if (userErr || !userData?.user) return res.status(401).json({ error: "Not signed in" });
      const existing = await getZoomAuth(userData.user.id);
      if (existing?.personalLink) {
        await saveZoomAuth(userData.user.id, { personalLink: existing.personalLink });
      } else {
        await clearZoomAuth(userData.user.id);
      }
      return res.status(200).json({ ok: true });
    }

    if (req.method === "GET") {
      const handle = req.query.handle;
      const meetingId = req.query.meetingId;
      const token = req.query.token;

      if (meetingId && token) {
        const ip = clientIp(req);
        if (await durableRateLimited(`meeting-join:${ip}`, { limit: 30, windowMs: 60 * 1000 })) {
          return res.status(429).json({ error: "Too many requests. Please wait a moment." });
        }
        const { data: rows, error } = await supabase
          .from("user_data")
          .select("user_id, value")
          .eq("key", "meetings");
        if (error) return res.status(500).json({ error: "DB error" });

        for (const row of rows || []) {
          const list = Array.isArray(row.value) ? row.value : [];
          const meeting = list.find(
            (m) => String(m.id) === String(meetingId) && m.joinToken === token
          );
          if (meeting) {
            const profile = await loadProfile(row.user_id);
            const settings = settingsForBusiness(await loadMeetingSettings(row.user_id), DJ_RAY_BUSINESS_ID);
            return res.status(200).json({
              meeting: {
                id: meeting.id,
                title: meeting.title,
                date: meeting.date,
                startTime: meeting.startTime,
                endTime: meeting.endTime,
                durationMins: meeting.durationMins || null,
                status: meeting.status,
                clientName: meeting.clientName,
                meetLink: meeting.meetLink || "",
                location: meeting.location || "",
                googleCalendarUrl: meeting.googleCalendarUrl || "",
                timezone: meeting.timezone || settings.timezone || "",
                meetingTypeTitle: meeting.meetingTypeTitle || "",
                meetingTypeId: meeting.meetingTypeId || "",
              },
              scheduleHandle: slugFromProfile(profile || {}),
              timezone: meeting.timezone || settings.timezone || "America/New_York",
              djProfile: publicProfile(profile || {}),
            });
          }
        }
        return res.status(404).json({ error: "Meeting not found" });
      }

      if (!handle) return res.status(400).json({ error: "Missing handle" });
      const dj = await findDjByHandle(handle);
      if (!dj) return res.status(404).json({ error: "Scheduler not found" });

      const settings = settingsForBusiness(dj.meetingSettings || {}, DJ_RAY_BUSINESS_ID);
      if (settings.enabled === false) {
        return res.status(404).json({ error: "Scheduling is disabled" });
      }

      const meetings = (Array.isArray(dj.meetings) ? dj.meetings : [])
        .filter((m) => m.status !== "cancelled")
        .filter((m) => !m.businessId || m.businessId === DJ_RAY_BUSINESS_ID)
        .map((m) => ({
          date: m.date,
          startTime: m.startTime,
          endTime: m.endTime,
          status: m.status,
        }));

      return res.status(200).json({
        djProfile: {
          businessName: dj.djProfile?.businessName || "",
          djName: dj.djProfile?.djName || "",
          fullName: dj.djProfile?.fullName || "",
          email: dj.djProfile?.email || "",
          brandColor: dj.djProfile?.brandColor || "",
          logoPhoto: dj.djProfile?.logoPhoto || "",
        },
        settings: {
          enabled: settings.enabled !== false,
          title: settings.title || "Book a Meeting",
          description:
            settings.description ||
            "Pick a time that works for you. You’ll get a confirmation email and join link through CuePoint.",
          durationMins: Number(settings.durationMins) || 30,
          bufferMins: Number(settings.bufferMins) || 0,
          daysAhead: Number(settings.daysAhead) || 30,
          weeklyHours: settings.weeklyHours || null,
          dateOverrides: overridesForBusiness(settings.dateOverrides, DJ_RAY_BUSINESS_ID),
          timezone: settings.timezone || "America/New_York",
          meetingTypes: normalizeMeetingTypes(settings),
        },
        meetings,
        blockedDates: (Array.isArray(dj.blockedDates) ? dj.blockedDates : []).filter((entry) => {
          const owner = typeof entry === "string" ? DJ_RAY_BUSINESS_ID : (entry?.businessId || DJ_RAY_BUSINESS_ID);
          return owner === DJ_RAY_BUSINESS_ID || owner === "both" || owner === "all";
        }),
        bookedEventDates: bookedEventDatesForBusiness(dj.events, DJ_RAY_BUSINESS_ID),
      });
    }

    if (req.method === "POST") {
      const {
        handle,
        clientName,
        clientEmail,
        clientPhone,
        date,
        startTime,
        notes,
        title,
        meetingTypeId,
        typeSlug,
        formAnswers: rawFormAnswers,
      } = req.body || {};

      if (!handle || !clientName || !clientEmail || !date || !startTime) {
        return res.status(400).json({ error: "Missing required fields" });
      }

      const ip = clientIp(req);
      if (await durableRateLimited(`meetings-book:${ip}:${normalizeHandle(handle)}`, { limit: MAX_REQUESTS, windowMs: WINDOW_MS })) {
        return res.status(429).json({ error: "Too many requests. Please try again later." });
      }

      const dj = await findDjByHandle(handle);
      if (!dj) return res.status(404).json({ error: "Scheduler not found" });

      const settings = settingsForBusiness(dj.meetingSettings || {}, DJ_RAY_BUSINESS_ID);
      if (settings.enabled === false) {
        return res.status(403).json({ error: "Scheduling is disabled" });
      }

      const meetingType = resolveMeetingType(settings, { meetingTypeId, typeSlug });
      if (!meetingType) {
        return res.status(400).json({ error: "Pick a meeting type" });
      }

      const formCheck = sanitizeFormAnswers(rawFormAnswers, meetingType.formFields);
      if (formCheck.error) {
        return res.status(400).json({ error: formCheck.error });
      }
      const formAnswers = formCheck.answers || [];

      const duration = Number(meetingType.durationMins) || Number(settings.durationMins) || 30;
      const endTime = addMinutes(startTime, duration);
      const existing = Array.isArray(dj.meetings) ? dj.meetings : [];

      if (slotTaken(existing, date, startTime, endTime)) {
        return res.status(409).json({ error: "That time was just booked. Pick another slot." });
      }

      if (!isSlotAllowed(settingsForType(settings, meetingType), date, startTime, endTime)) {
        return res.status(409).json({ error: "That time is no longer available. Pick another slot." });
      }

      const blocked = Array.isArray(dj.blockedDates) ? dj.blockedDates : [];
      if (isDateBlockedForBusiness(blocked, date, DJ_RAY_BUSINESS_ID)) {
        return res.status(409).json({ error: "That day is blocked. Pick another day." });
      }

      const bookedEventDates = bookedEventDatesForBusiness(dj.events, DJ_RAY_BUSINESS_ID);
      if (bookedEventDates.includes(date)) {
        return res.status(409).json({ error: "That day is booked for an event. Pick another day." });
      }

      const id = Date.now();
      const joinToken = makeSecretToken(18);
      const meetingTitle =
        title ||
        meetingType.title ||
        settings.title ||
        `Meeting with ${dj.djProfile?.djName || dj.djProfile?.businessName || "DJ"}`;

      const startStamp = `${date.replace(/-/g, "")}T${startTime.replace(":", "")}00`;
      const endStamp = `${date.replace(/-/g, "")}T${endTime.replace(":", "")}00`;
      const formAnswerLines = formAnswers
        .filter((a) => a.value)
        .map((a) => `${a.label}: ${a.value}`);
      const details = [
        `Scheduled via CuePoint Planning.`,
        `Type: ${meetingType.title} (${duration} min)`,
        notes ? `Notes: ${notes}` : "",
        ...formAnswerLines,
        `Client: ${clientName} (${clientEmail})`,
        `Timezone: ${settings.timezone || "local"}`,
      ]
        .filter(Boolean)
        .join("\n");

      const googleCalendarUrl =
        `https://calendar.google.com/calendar/render?action=TEMPLATE` +
        `&text=${encodeURIComponent(meetingTitle)}` +
        `&dates=${startStamp}/${endStamp}` +
        `&details=${encodeURIComponent(details)}` +
        `&add=${encodeURIComponent(clientEmail)}`;

      const meeting = {
        id,
        businessId: DJ_RAY_BUSINESS_ID,
        title: meetingTitle,
        meetingTypeId: meetingType.id,
        meetingTypeSlug: meetingType.slug,
        meetingTypeTitle: meetingType.title,
        clientName: String(clientName).trim(),
        clientEmail: String(clientEmail).trim().toLowerCase(),
        clientPhone: clientPhone || "",
        date,
        startTime,
        endTime,
        durationMins: duration,
        notes: notes || "",
        formAnswers,
        status: "scheduled",
        location: meetingLocationId(meetingType),
        meetLink: "",
        joinToken,
        googleCalendarUrl,
        timezone: settings.timezone || "",
        createdAt: new Date().toISOString(),
        source: "schedule_link",
        googleEventId: "",
      };

      try {
        if (meeting.location === "zoom") {
          const zoom = await createZoomMeeting({
            userId: dj.userId,
            meeting,
            timeZone: settings.timezone || "America/New_York",
            personalLink: settings.zoomPersonalLink || "",
          });
          if (zoom?.meetLink) meeting.meetLink = zoom.meetLink;
          else if (zoom?.error) console.warn("auto Zoom create skipped:", zoom.error);
        } else if (meeting.location !== "phone") {
          const gcal = await createMeetEvent({
            userId: dj.userId,
            meeting,
            timeZone: settings.timezone || "America/New_York",
            djName: dj.djProfile?.businessName || dj.djProfile?.djName || "",
          });
          if (gcal?.eventId || gcal?.meetLink) {
            meeting.meetLink = gcal.meetLink || "";
            meeting.googleEventId = gcal.eventId || "";
            if (gcal.htmlLink) meeting.googleCalendarUrl = gcal.htmlLink;
          } else if (gcal?.error) {
            console.warn("auto Meet create skipped:", gcal.error);
          }
        }
      } catch (err) {
        console.warn("auto join link skipped:", err.message);
      }

      const nextMeetings = [meeting, ...existing];
      const { error: upErr } = await supabase.from("user_data").upsert(
        {
          user_id: dj.userId,
          key: "meetings",
          value: nextMeetings,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "user_id,key" }
      );
      if (upErr) return res.status(500).json({ error: "Could not save meeting" });

      // Fire-and-forget emails — booking already succeeded
      notifyMeetingBooked({
        req,
        userId: dj.userId,
        profile: dj.djProfile || {},
        meeting,
        settings,
      }).catch((err) => console.error("meeting notify error:", err));

      return res.status(200).json({
        ok: true,
        meeting: {
          id: meeting.id,
          title: meeting.title,
          date: meeting.date,
          startTime: meeting.startTime,
          endTime: meeting.endTime,
          joinToken: meeting.joinToken,
          googleCalendarUrl: meeting.googleCalendarUrl,
          meetLink: meeting.meetLink || "",
          status: meeting.status,
          timezone: meeting.timezone,
          meetingTypeTitle: meeting.meetingTypeTitle,
          durationMins: meeting.durationMins,
        },
        djName: dj.djProfile?.businessName || dj.djProfile?.djName || "Your DJ",
        emailed: true,
      });
    }

    if (req.method === "PATCH") {
      // DJ or client: meet link, cancel, or reschedule via meeting id + joinToken
      const { meetingId, token, meetLink, status, date, startTime, action, eventId } = req.body || {};
      if (!meetingId || !token) return res.status(400).json({ error: "Missing params" });

      const { data: rows, error } = await supabase
        .from("user_data")
        .select("user_id, value")
        .eq("key", "meetings");
      if (error) return res.status(500).json({ error: "DB error" });

      for (const row of rows || []) {
        const list = Array.isArray(row.value) ? row.value : [];
        const idx = list.findIndex(
          (m) => String(m.id) === String(meetingId) && m.joinToken === token
        );
        if (idx === -1) continue;

        const prev = list[idx];
        const profile = await loadProfile(row.user_id);
        const settings = settingsForBusiness(await loadMeetingSettings(row.user_id), DJ_RAY_BUSINESS_ID);
        const updated = [...list];
        let next = { ...updated[idx] };

        if (action === "delete") {
          // Join-token holders may cancel/reschedule only — delete is owner (Bearer) only.
          const auth = req.headers.authorization || "";
          const bearer = auth.startsWith("Bearer ") ? auth.slice(7) : "";
          if (!bearer) {
            return res.status(403).json({ error: "Sign in to delete a meeting. Clients can cancel instead." });
          }
          const { data: userData, error: userErr } = await supabase.auth.getUser(bearer);
          if (userErr || !userData?.user?.id || userData.user.id !== row.user_id) {
            return res.status(403).json({ error: "Only the meeting owner can delete." });
          }
          const remaining = list.filter((_, i) => i !== idx);
          const { error: upErr } = await supabase.from("user_data").upsert(
            {
              user_id: row.user_id,
              key: "meetings",
              value: remaining,
              updated_at: new Date().toISOString(),
            },
            { onConflict: "user_id,key" }
          );
          if (upErr) return res.status(500).json({ error: "Could not save meeting" });
          if (prev.googleEventId) {
            cancelMeetEvent({ userId: row.user_id, eventId: prev.googleEventId }).catch(() => {});
          }
          return res.status(200).json({ ok: true, deleted: true });
        }

        if (action === "createMeet") {
          const auth = req.headers.authorization || "";
          const bearer = auth.startsWith("Bearer ") ? auth.slice(7) : "";
          if (!bearer) return res.status(403).json({ error: "Sign in to create a Google Meet." });
          const { data: userData, error: userErr } = await supabase.auth.getUser(bearer);
          if (userErr || !userData?.user?.id || userData.user.id !== row.user_id) {
            return res.status(403).json({ error: "Only the meeting owner can create the Meet link." });
          }
          if (prev.meetLink) {
            return res.status(200).json({ ok: true, meeting: prev, meetLink: prev.meetLink });
          }
          const loc = meetingLocationId({ location: req.body?.location || prev.location, title: prev.meetingTypeTitle });
          if (loc === "phone") {
            return res.status(400).json({ error: "Phone calls don’t get a video link." });
          }
          if (loc === "zoom") {
            const zoom = await createZoomMeeting({
              userId: row.user_id,
              meeting: prev,
              timeZone: prev.timezone || settings.timezone || "America/New_York",
              personalLink: settings.zoomPersonalLink || "",
            });
            if (!zoom?.meetLink) {
              return res.status(502).json({ error: zoom?.error || "Could not create the Zoom meeting." });
            }
            next = {
              ...next,
              location: "zoom",
              meetLink: zoom.meetLink,
              zoomMeetingId: zoom.eventId || next.zoomMeetingId || "",
              updatedAt: new Date().toISOString(),
            };
          } else {
            const gcal = await createMeetEvent({
              userId: row.user_id,
              meeting: prev,
              timeZone: prev.timezone || settings.timezone || "America/New_York",
              djName: profile?.businessName || profile?.djName || "",
            });
            if (!gcal?.eventId && !gcal?.meetLink) {
              return res.status(502).json({ error: gcal?.error || "Could not add this meeting to Google Calendar." });
            }
            next = {
              ...next,
              location: "google_meet",
              meetLink: gcal.meetLink || next.meetLink || "",
              googleEventId: gcal.eventId || next.googleEventId || "",
              ...(gcal.htmlLink ? { googleCalendarUrl: gcal.htmlLink } : {}),
              updatedAt: new Date().toISOString(),
            };
          }
          updated[idx] = next;
          const { error: upErr } = await supabase.from("user_data").upsert(
            {
              user_id: row.user_id,
              key: "meetings",
              value: updated,
              updated_at: new Date().toISOString(),
            },
            { onConflict: "user_id,key" }
          );
          if (upErr) return res.status(500).json({ error: "Could not save meeting" });
          notifyMeetLinkReady({
            userId: row.user_id,
            profile,
            meeting: next,
          }).catch((err) => console.error("meet link notify:", err));
          return res.status(200).json({ ok: true, meeting: next, meetLink: next.meetLink });
        }

        if (action === "reschedule" || (date && startTime && !status && meetLink == null && eventId === undefined)) {
          if (prev.status === "cancelled") {
            return res.status(409).json({ error: "Cancelled meetings cannot be rescheduled" });
          }
          if (!date || !startTime) {
            return res.status(400).json({ error: "date and startTime required to reschedule" });
          }
          const duration = Number(prev.durationMins) || Number(settings.durationMins) || 30;
          const endTime = addMinutes(startTime, duration);
          if (slotTaken(list, date, startTime, endTime, meetingId)) {
            return res.status(409).json({ error: "That time was just booked. Pick another slot." });
          }
          const bookedType = normalizeMeetingTypes(settings).find(
            (t) => String(t.id) === String(prev.meetingTypeId) || (prev.meetingTypeTitle && t.title === prev.meetingTypeTitle)
          );
          if (!isSlotAllowed(settingsForType(settings, bookedType), date, startTime, endTime)) {
            return res.status(409).json({ error: "That time is no longer available." });
          }

          const { data: blockedRow } = await supabase
            .from("user_data")
            .select("value")
            .eq("user_id", row.user_id)
            .eq("key", "blockedDates")
            .maybeSingle();
          const blockedDates = Array.isArray(blockedRow?.value) ? blockedRow.value : [];
          if (isDateBlockedForBusiness(blockedDates, date, DJ_RAY_BUSINESS_ID)) {
            return res.status(409).json({ error: "That day is blocked." });
          }

          next = {
            ...next,
            date,
            startTime,
            endTime,
            durationMins: duration,
            reminderSentAt: null,
            rescheduledAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          };

          if (next.googleEventId) {
            try {
              await updateMeetEvent({
                userId: row.user_id,
                eventId: next.googleEventId,
                meeting: next,
                timeZone: settings.timezone || next.timezone || "America/New_York",
              });
            } catch (err) {
              console.warn("google event update:", err.message);
            }
          }

          updated[idx] = next;
          const { error: upErr } = await supabase.from("user_data").upsert(
            {
              user_id: row.user_id,
              key: "meetings",
              value: updated,
              updated_at: new Date().toISOString(),
            },
            { onConflict: "user_id,key" }
          );
          if (upErr) return res.status(500).json({ error: "Could not save meeting" });

          notifyMeetingBooked({
            req,
            userId: row.user_id,
            profile,
            meeting: { ...next, title: `${next.title || "Meeting"} (rescheduled)` },
            settings,
          }).catch((err) => console.error("reschedule notify:", err));

          return res.status(200).json({ ok: true, meeting: next, rescheduled: true });
        }

        // Meet link / event linking is owner-only (Bearer). Join token may cancel only here.
        const wantsMeetLink = typeof meetLink === "string";
        const wantsEventLink = eventId !== undefined;
        if (wantsMeetLink || wantsEventLink) {
          const auth = req.headers.authorization || "";
          const bearer = auth.startsWith("Bearer ") ? auth.slice(7) : "";
          if (!bearer) {
            return res.status(403).json({ error: "Sign in to update the meeting link." });
          }
          const { data: userData, error: userErr } = await supabase.auth.getUser(bearer);
          if (userErr || !userData?.user?.id || userData.user.id !== row.user_id) {
            return res.status(403).json({ error: "Only the meeting owner can update the Meet link." });
          }
          if (wantsMeetLink && !isAllowedMeetLink(meetLink)) {
            return res.status(400).json({ error: "Meet link must be an https Google Meet, Zoom, or Teams URL." });
          }
        }

        next = {
          ...next,
          ...(wantsMeetLink ? { meetLink: meetLink.trim() } : {}),
          ...(status ? { status } : {}),
          ...(wantsEventLink
            ? { eventId: eventId === null || eventId === "" ? null : String(eventId) }
            : {}),
          updatedAt: new Date().toISOString(),
          ...(status === "cancelled" && prev.status !== "cancelled"
            ? { cancelledAt: new Date().toISOString() }
            : {}),
        };
        updated[idx] = next;

        const { error: upErr } = await supabase.from("user_data").upsert(
          {
            user_id: row.user_id,
            key: "meetings",
            value: updated,
            updated_at: new Date().toISOString(),
          },
          { onConflict: "user_id,key" }
        );
        if (upErr) return res.status(500).json({ error: "Could not save meeting" });

        if (status === "cancelled" && prev.status !== "cancelled") {
          if (prev.googleEventId) {
            cancelMeetEvent({ userId: row.user_id, eventId: prev.googleEventId }).catch(() => {});
          }
          notifyMeetingCancelled({
            userId: row.user_id,
            profile,
            meeting: next,
            settings,
          }).catch((err) => console.error("meeting cancel notify:", err));
        }

        const linkJustAdded =
          wantsMeetLink &&
          meetLink.trim() &&
          !prev.meetLink;
        if (linkJustAdded) {
          notifyMeetLinkReady({
            userId: row.user_id,
            profile,
            meeting: next,
          }).catch((err) => console.error("meet link notify:", err));
        }

        return res.status(200).json({ ok: true, meeting: next });
      }

      return res.status(404).json({ error: "Meeting not found" });
    }

    return res.status(405).json({ error: "Method not allowed" });
  } catch (e) {
    console.error("meetings API error:", e);
    return res.status(500).json({ error: "Server error" });
  }
};
