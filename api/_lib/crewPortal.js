/**
 * Public crew link + crew sheet handler.
 * Invoked from /api/portal-data so Hobby function count stays at 12.
 */

const { isRateLimited, clientIp } = require("./rateLimit");
const { resolveCrewAccess, resolveCrewSheet } = require("./crewTokens");
const {
  availabilityForStaff,
  crewTimeOffRequest,
  jobsForStaff,
  publicCrewHomePayload,
  buildCrewSheetModel,
  sheetSettingsFor,
  jobKey,
  ymd,
} = require("./crewCore");

const CREW_READ_KEYS = [
  "staff",
  "events",
  "rentals",
  "businesses",
  "djProfile",
  "equipment",
  "djTimelines",
  "timelines",
  "payroll",
  "crewAvailability",
  "crewConfirmations",
  "crewSheetSettings",
];

async function loadBlobs(supabase, userId) {
  const { data, error } = await supabase
    .from("user_data")
    .select("key, value")
    .eq("user_id", userId)
    .in("key", CREW_READ_KEYS);
  if (error) throw error;
  const blob = {};
  for (const row of data || []) blob[row.key] = row.value;
  return blob;
}

async function saveBlob(supabase, userId, key, value) {
  const { error } = await supabase.from("user_data").upsert(
    { user_id: userId, key, value, updated_at: new Date().toISOString() },
    { onConflict: "user_id,key" },
  );
  if (error) throw error;
}

function findStaff(blob, staffId) {
  return (Array.isArray(blob.staff) ? blob.staff : []).find((s) => String(s.id) === String(staffId)) || null;
}

function assignedToJob(blob, kind, job, staffId) {
  if (kind === "rental") {
    return (job?.crew || []).some((row) => String(row.staffId) === String(staffId));
  }
  const staff = Array.isArray(blob.staff) ? blob.staff : [];
  const ids = new Set((job?.assignedStaffIds || []).map(String));
  const member = staff.find((s) => String(s.id) === String(staffId));
  if (member && (member.assignedEventIds || []).some((id) => String(id) === String(job?.id))) return true;
  return ids.has(String(staffId));
}

async function handleCrewAccess(req, res, supabase, token) {
  let access;
  try {
    access = await resolveCrewAccess(supabase, token);
  } catch (e) {
    console.error("Crew token resolve error:", e);
    return res.status(500).json({ error: "DB error" });
  }
  if (!access?.djUserId) return res.status(401).json({ error: "Invalid or expired crew link" });

  const staffId = access.value.staffId;
  if (!staffId) return res.status(401).json({ error: "Invalid crew link" });

  let blob;
  try {
    blob = await loadBlobs(supabase, access.djUserId);
  } catch (e) {
    console.error("Crew blob load error:", e);
    return res.status(500).json({ error: "DB error" });
  }

  const member = findStaff(blob, staffId);
  if (!member) return res.status(404).json({ error: "Crew member not found" });

  const action = String(req.body?.action || "load").trim();
  const availability = blob.crewAvailability && typeof blob.crewAvailability === "object" ? blob.crewAvailability : {};
  const confirmations = blob.crewConfirmations && typeof blob.crewConfirmations === "object" ? blob.crewConfirmations : {};
  const jobs = jobsForStaff({
    staffId,
    staff: blob.staff,
    events: blob.events,
    rentals: blob.rentals,
    businesses: blob.businesses,
  }).filter((job) => !job.date || job.date >= ymd(new Date().toISOString()));

  if (action === "load") {
    return res.status(200).json(publicCrewHomePayload({
      staffMember: member,
      availabilityRow: availabilityForStaff(availability, staffId),
      jobs,
      confirmations,
      businesses: blob.businesses,
    }));
  }

  if (action === "requestTimeOff") {
    const recurring = req.body?.recurring === true;
    const entry = crewTimeOffRequest({
      start: req.body?.start,
      end: req.body?.end,
      note: req.body?.note,
      weekday: req.body?.weekday,
      recurring,
    });
    if (!recurring && !entry.start) return res.status(400).json({ error: "Pick a date" });
    const next = { ...availability };
    const row = availabilityForStaff(next, staffId);
    next[String(staffId)] = recurring
      ? { ...row, recurringOff: [...row.recurringOff, entry] }
      : { ...row, unavailable: [...row.unavailable, entry] };
    try {
      await saveBlob(supabase, access.djUserId, "crewAvailability", next);
    } catch (e) {
      console.error("Crew time off save error:", e);
      return res.status(500).json({ error: "Could not save that request" });
    }
    return res.status(200).json({
      ok: true,
      entry,
      message: "Request sent. It stays pending until the owner approves it.",
    });
  }

  if (action === "confirm" || action === "decline") {
    const kind = req.body?.kind === "rental" ? "rental" : "event";
    const jobId = req.body?.jobId;
    if (jobId == null || jobId === "") return res.status(400).json({ error: "Missing job" });
    const list = kind === "rental" ? blob.rentals : blob.events;
    const job = (Array.isArray(list) ? list : []).find((row) => String(row.id) === String(jobId));
    if (!job || !assignedToJob(blob, kind, job, staffId)) {
      return res.status(403).json({ error: "That job is not assigned to you" });
    }
    const key = jobKey(kind, jobId);
    const next = { ...confirmations, [key]: { ...(confirmations[key] || {}) } };
    next[key][String(staffId)] = {
      status: action === "decline" ? "declined" : "confirmed",
      note: String(req.body?.note || "").slice(0, 400),
      at: new Date().toISOString(),
    };
    try {
      await saveBlob(supabase, access.djUserId, "crewConfirmations", next);
    } catch (e) {
      console.error("Crew confirm save error:", e);
      return res.status(500).json({ error: "Could not save that response" });
    }
    return res.status(200).json({ ok: true, confirmation: next[key][String(staffId)] });
  }

  return res.status(400).json({ error: "Unknown crew action" });
}

async function handleCrewSheet(req, res, supabase, token) {
  let access;
  try {
    access = await resolveCrewSheet(supabase, token);
  } catch (e) {
    console.error("Crew sheet token resolve error:", e);
    return res.status(500).json({ error: "DB error" });
  }
  if (!access?.djUserId) return res.status(401).json({ error: "Invalid or expired crew sheet" });

  const { staffId, jobId, kind } = access.value || {};
  if (!staffId || jobId == null) return res.status(401).json({ error: "Invalid crew sheet" });

  let blob;
  try {
    blob = await loadBlobs(supabase, access.djUserId);
  } catch (e) {
    console.error("Crew sheet blob load error:", e);
    return res.status(500).json({ error: "DB error" });
  }

  const member = findStaff(blob, staffId);
  const jobKind = kind === "rental" ? "rental" : "event";
  const list = jobKind === "rental" ? blob.rentals : blob.events;
  const job = (Array.isArray(list) ? list : []).find((row) => String(row.id) === String(jobId));
  if (!member || !job || !assignedToJob(blob, jobKind, job, staffId)) {
    return res.status(404).json({ error: "Crew sheet not found" });
  }

  const settings = sheetSettingsFor(blob.crewSheetSettings, jobKey(jobKind, jobId));
  const sheet = buildCrewSheetModel({
    kind: jobKind,
    job,
    staffMember: member,
    staff: blob.staff,
    equipment: blob.equipment,
    timelines: blob.djTimelines || blob.timelines || {},
    businesses: blob.businesses,
    profile: blob.djProfile || {},
    payroll: blob.payroll,
    settings,
  });
  return res.status(200).json({ sheet });
}

async function handleCrewPortal(req, res, supabase) {
  const token = req.body?.token;
  if (!token) return res.status(400).json({ error: "Missing token" });
  const ip = clientIp(req);
  if (await isRateLimited(`crew-portal:${ip}`, { limit: 40, windowMs: 60 * 1000 })) {
    return res.status(429).json({ error: "Too many requests. Please wait a moment." });
  }
  if (req.body?.crewSheet === true) return handleCrewSheet(req, res, supabase, token);
  return handleCrewAccess(req, res, supabase, token);
}

function isCrewPortalRequest(req) {
  return req.body?.crew === true || req.body?.crewSheet === true;
}

module.exports = {
  handleCrewPortal,
  isCrewPortalRequest,
  CREW_READ_KEYS,
};
