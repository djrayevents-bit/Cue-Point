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
const { resolveCrewVisibility, applyCrewSheetVisibility } = require("./crewVisibility");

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
  "crewVisibility",
  "crewOpenJobs",
  "crewRequests",
  "crewInbox",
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

function visibilityFor(blob, member, jobKeyValue) {
  const jobSettings = sheetSettingsFor(blob.crewSheetSettings, jobKeyValue);
  return resolveCrewVisibility({
    globalVisibility: blob.crewVisibility,
    staffMember: member,
    jobSettings,
  });
}

function inboxFor(blob, staffId) {
  const inbox = blob.crewInbox && typeof blob.crewInbox === "object" ? blob.crewInbox : {};
  const announcements = (Array.isArray(inbox.announcements) ? inbox.announcements : []).filter((row) => {
    if (!Array.isArray(row?.recipientIds) || !row.recipientIds.length) return true;
    return row.recipientIds.map(String).includes(String(staffId));
  });
  const thread = (inbox.threads && (inbox.threads[staffId] || inbox.threads[String(staffId)])) || [];
  return {
    announcements: announcements.map((row) => ({
      id: row.id,
      title: row.title || "Announcement",
      body: row.body || "",
      at: row.at || "",
      read: Array.isArray(row.readBy) ? row.readBy.map(String).includes(String(staffId)) : false,
    })),
    messages: (Array.isArray(thread) ? thread : []).map((row) => ({
      id: row.id,
      from: row.from === "crew" ? "crew" : "owner",
      body: row.body || "",
      at: row.at || "",
      read: row.from === "crew" ? true : row.read === true,
    })),
  };
}

function openJobsFor(blob, staffId, member) {
  const open = blob.crewOpenJobs && typeof blob.crewOpenJobs === "object" ? blob.crewOpenJobs : {};
  const vis = resolveCrewVisibility({ globalVisibility: blob.crewVisibility, staffMember: member });
  if (!vis.openJobsTab) return [];
  const out = [];
  for (const [key, row] of Object.entries(open)) {
    if (!row || row.open !== true) continue;
    const [kind, id] = String(key).split(":");
    const list = kind === "rental" ? blob.rentals : blob.events;
    const job = (Array.isArray(list) ? list : []).find((item) => String(item.id) === String(id));
    if (!job) continue;
    if (assignedToJob(blob, kind === "rental" ? "rental" : "event", job, staffId)) continue;
    const date = kind === "rental" ? ymd(job.startDate) : ymd(job.date);
    if (date && date < ymd(new Date().toISOString())) continue;
    out.push({
      key,
      kind: kind === "rental" ? "rental" : "event",
      id: job.id,
      name: kind === "rental" ? (job.eventName || job.name || "Rental") : (job.name || "Event"),
      date,
      businessId: job.businessId || "",
      venue: job.venueFull?.name || job.venue || "",
      callTime: kind === "rental" ? (job.pickupTime || "") : (job.setupTime || job.startTime || ""),
      note: row.note || "",
    });
  }
  return out;
}

function requestsFor(blob, staffId) {
  return (Array.isArray(blob.crewRequests) ? blob.crewRequests : [])
    .filter((row) => String(row.staffId) === String(staffId) || String(row.targetStaffId) === String(staffId))
    .map((row) => ({
      id: row.id,
      type: row.type,
      jobKey: row.jobKey,
      status: row.status || "pending",
      note: row.note || "",
      at: row.at || "",
      mine: String(row.staffId) === String(staffId),
    }));
}

function hoursFor(blob, member, vis) {
  if (!vis.hoursEarningsTab) return null;
  const rows = (Array.isArray(blob.payroll) ? blob.payroll : []).filter((p) => (
    String(p.staffId || "") === String(member.id)
    || String(p.name || "").toLowerCase() === String(member.name || "").toLowerCase()
  ));
  return {
    entries: rows.map((p) => ({
      date: p.date || "",
      amount: Number(p.amount) || 0,
      eventName: p.eventName || "",
      period: p.period || "",
    })),
    total: rows.reduce((sum, p) => sum + (Number(p.amount) || 0), 0),
  };
}

function buildHome(blob, member, staffId) {
  const availability = blob.crewAvailability && typeof blob.crewAvailability === "object" ? blob.crewAvailability : {};
  const confirmations = blob.crewConfirmations && typeof blob.crewConfirmations === "object" ? blob.crewConfirmations : {};
  const jobs = jobsForStaff({
    staffId,
    staff: blob.staff,
    events: blob.events,
    rentals: blob.rentals,
    businesses: blob.businesses,
  }).filter((job) => !job.date || job.date >= ymd(new Date().toISOString()));
  const vis = resolveCrewVisibility({ globalVisibility: blob.crewVisibility, staffMember: member });
  const home = publicCrewHomePayload({
    staffMember: member,
    availabilityRow: availabilityForStaff(availability, staffId),
    jobs,
    confirmations,
    businesses: blob.businesses,
  });
  const inbox = vis.inboxMessages ? inboxFor(blob, staffId) : { announcements: [], messages: [] };
  const unread = inbox.announcements.filter((a) => !a.read).length + inbox.messages.filter((m) => m.from === "owner" && !m.read).length;
  return {
    ...home,
    visibility: vis,
    businesses: (Array.isArray(blob.businesses) ? blob.businesses : []).map((b) => ({
      id: b.id,
      name: b.name || "",
      brandColor: b.brandColor || "#6C4DF6",
    })),
    openJobs: openJobsFor(blob, staffId, member),
    requests: requestsFor(blob, staffId),
    inbox,
    unread,
    hours: hoursFor(blob, member, vis),
    waitingOn: [
      ...home.timeOff.filter((e) => e.status === "pending").map((e) => ({ type: "timeoff", label: "Time off waiting for approval", id: e.id })),
      ...home.jobs.filter((j) => j.confirmation?.status === "pending").map((j) => ({ type: "confirm", label: `Confirm ${j.date} ${j.business}`, id: j.key })),
      ...requestsFor(blob, staffId).filter((r) => r.status === "pending").map((r) => ({ type: r.type, label: `${r.type} request pending`, id: r.id })),
    ],
  };
}

function buildSheet(blob, member, job, jobKind) {
  const settings = sheetSettingsFor(blob.crewSheetSettings, jobKey(jobKind, job.id));
  const vis = visibilityFor(blob, member, jobKey(jobKind, job.id));
  const raw = buildCrewSheetModel({
    kind: jobKind,
    job,
    staffMember: member,
    staff: blob.staff,
    equipment: blob.equipment,
    timelines: blob.djTimelines || blob.timelines || {},
    businesses: blob.businesses,
    profile: blob.djProfile || {},
    payroll: blob.payroll,
    settings: {
      ...settings,
      shareClientContact: vis.clientDayOfContact,
      shareCrewPhones: vis.otherCrewPhones,
      showPay: { ...(settings.showPay || {}), [member.id]: vis.ownPay },
    },
  });
  return applyCrewSheetVisibility(raw, vis);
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
  const vis = resolveCrewVisibility({ globalVisibility: blob.crewVisibility, staffMember: member });

  if (action === "load") {
    return res.status(200).json(buildHome(blob, member, staffId));
  }

  if (action === "loadSheet") {
    const kind = req.body?.kind === "rental" ? "rental" : "event";
    const jobId = req.body?.jobId;
    const list = kind === "rental" ? blob.rentals : blob.events;
    const job = (Array.isArray(list) ? list : []).find((row) => String(row.id) === String(jobId));
    if (!job || !assignedToJob(blob, kind, job, staffId)) {
      return res.status(403).json({ error: "That job is not assigned to you" });
    }
    return res.status(200).json({ sheet: buildSheet(blob, member, job, kind) });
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

  if (action === "requestPickup" || action === "requestSwap" || action === "offerJob") {
    if (action === "requestPickup" && !vis.openJobsTab) return res.status(403).json({ error: "Open jobs are turned off" });
    if ((action === "requestSwap" || action === "offerJob") && !vis.swaps) {
      return res.status(403).json({ error: "Swaps are turned off" });
    }
    const kind = req.body?.kind === "rental" ? "rental" : "event";
    const jobId = req.body?.jobId;
    const key = jobKey(kind, jobId);
    if (action === "requestPickup") {
      const open = blob.crewOpenJobs && blob.crewOpenJobs[key];
      if (!open?.open) return res.status(400).json({ error: "That job is not open to crew" });
    } else if (!assignedToJob(blob, kind, (kind === "rental" ? blob.rentals : blob.events || []).find((j) => String(j.id) === String(jobId)), staffId)) {
      return res.status(403).json({ error: "That job is not assigned to you" });
    }
    const requests = Array.isArray(blob.crewRequests) ? [...blob.crewRequests] : [];
    const row = {
      id: `req-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
      type: action === "requestPickup" ? "pickup" : action === "requestSwap" ? "swap" : "offer",
      staffId: String(staffId),
      targetStaffId: req.body?.targetStaffId ? String(req.body.targetStaffId) : "",
      jobKey: key,
      kind,
      jobId: String(jobId),
      note: String(req.body?.note || "").slice(0, 400),
      status: "pending",
      at: new Date().toISOString(),
    };
    requests.unshift(row);
    try {
      await saveBlob(supabase, access.djUserId, "crewRequests", requests);
    } catch (e) {
      return res.status(500).json({ error: "Could not save that request" });
    }
    return res.status(200).json({ ok: true, request: row });
  }

  if (action === "reply") {
    if (!vis.inboxMessages) return res.status(403).json({ error: "Inbox is turned off" });
    const body = String(req.body?.body || "").trim().slice(0, 1000);
    if (!body) return res.status(400).json({ error: "Write a reply" });
    const inbox = blob.crewInbox && typeof blob.crewInbox === "object" ? { ...blob.crewInbox } : {};
    const threads = { ...(inbox.threads || {}) };
    const thread = Array.isArray(threads[String(staffId)]) ? [...threads[String(staffId)]] : [];
    thread.push({
      id: `msg-${Date.now().toString(36)}`,
      from: "crew",
      body,
      at: new Date().toISOString(),
      read: false,
    });
    threads[String(staffId)] = thread;
    try {
      await saveBlob(supabase, access.djUserId, "crewInbox", { ...inbox, threads });
    } catch (e) {
      return res.status(500).json({ error: "Could not send that reply" });
    }
    return res.status(200).json({ ok: true });
  }

  if (action === "markRead") {
    const inbox = blob.crewInbox && typeof blob.crewInbox === "object" ? { ...blob.crewInbox } : {};
    const announcements = (Array.isArray(inbox.announcements) ? inbox.announcements : []).map((row) => ({
      ...row,
      readBy: [...new Set([...(row.readBy || []).map(String), String(staffId)])],
    }));
    const threads = { ...(inbox.threads || {}) };
    threads[String(staffId)] = (Array.isArray(threads[String(staffId)]) ? threads[String(staffId)] : []).map((msg) => (
      msg.from === "owner" ? { ...msg, read: true } : msg
    ));
    try {
      await saveBlob(supabase, access.djUserId, "crewInbox", { ...inbox, announcements, threads });
    } catch (e) {
      return res.status(500).json({ error: "Could not update inbox" });
    }
    return res.status(200).json({ ok: true });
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

  const action = String(req.body?.action || "load").trim();
  if (action === "requestSwap" || action === "offerJob") {
    req.body.crew = true;
    req.body.token = req.body.crewAccessToken;
    // Sheet token is job-scoped; swap/offer still require the person to be assigned, which they are.
    const vis = resolveCrewVisibility({ globalVisibility: blob.crewVisibility, staffMember: member });
    if (!vis.swaps) return res.status(403).json({ error: "Swaps are turned off" });
    const requests = Array.isArray(blob.crewRequests) ? [...blob.crewRequests] : [];
    const row = {
      id: `req-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
      type: action === "requestSwap" ? "swap" : "offer",
      staffId: String(staffId),
      targetStaffId: req.body?.targetStaffId ? String(req.body.targetStaffId) : "",
      jobKey: jobKey(jobKind, jobId),
      kind: jobKind,
      jobId: String(jobId),
      note: String(req.body?.note || "").slice(0, 400),
      status: "pending",
      at: new Date().toISOString(),
    };
    requests.unshift(row);
    try {
      await saveBlob(supabase, access.djUserId, "crewRequests", requests);
    } catch (e) {
      return res.status(500).json({ error: "Could not save that request" });
    }
    return res.status(200).json({ ok: true, request: row });
  }

  return res.status(200).json({ sheet: buildSheet(blob, member, job, jobKind) });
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
  buildHome,
  buildSheet,
};
