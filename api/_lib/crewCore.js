/** Server-side crew helpers. Keep public payloads free of excluded job fields. */

const CREW_ACCESS_TTL_MS = 90 * 24 * 60 * 60 * 1000;
const CREW_SHEET_GRACE_DAYS = 3;
const TIME_OFF_PENDING = "pending";
const TIME_OFF_APPROVED = "approved";
const TIME_OFF_DENIED = "denied";
const DJ_RAY_BUSINESS_ID = "biz_dj_ray";
const RENTALS_BUSINESS_ID = "biz_rentals";

function ymd(value) {
  const s = String(value || "").slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : "";
}

function addDaysYmd(dateYmd, days) {
  const base = ymd(dateYmd);
  if (!base) return "";
  const d = new Date(`${base}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + Number(days || 0));
  return d.toISOString().slice(0, 10);
}

function jobKey(kind, id) {
  return `${kind === "rental" ? "rental" : "event"}:${id}`;
}

function firstName(name) {
  const s = String(name || "").trim();
  return s ? s.split(/\s+/)[0] : "";
}

function mapsLink(address) {
  const q = String(address || "").trim();
  return q ? `https://maps.google.com/?q=${encodeURIComponent(q)}` : "";
}

function makeCrewId(prefix) {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function normalizeTimeOffStatus(value, source) {
  const raw = String(value || "").trim().toLowerCase();
  if (raw === TIME_OFF_PENDING || raw === TIME_OFF_APPROVED || raw === TIME_OFF_DENIED) return raw;
  return source === "crew" ? TIME_OFF_PENDING : TIME_OFF_APPROVED;
}

function normalizeUnavailableEntry(entry) {
  const src = entry && typeof entry === "object" ? entry : {};
  const start = ymd(src.start || src.date);
  const end = ymd(src.end || src.start || src.date) || start;
  const source = src.source === "crew" ? "crew" : "owner";
  return {
    id: String(src.id || makeCrewId("off")),
    start,
    end: end && start && end < start ? start : end,
    note: String(src.note || "").slice(0, 400),
    status: normalizeTimeOffStatus(src.status, source),
    source,
    requestedAt: src.requestedAt || null,
    decidedAt: src.decidedAt || null,
    decisionNote: String(src.decisionNote || "").slice(0, 400),
  };
}

function normalizeRecurringOff(entry) {
  const src = entry && typeof entry === "object" ? entry : {};
  const weekday = Number(src.weekday);
  const source = src.source === "crew" ? "crew" : "owner";
  return {
    id: String(src.id || makeCrewId("rec")),
    weekday: Number.isInteger(weekday) && weekday >= 0 && weekday <= 6 ? weekday : 0,
    note: String(src.note || "").slice(0, 400),
    status: normalizeTimeOffStatus(src.status, source),
    source,
    requestedAt: src.requestedAt || null,
    decidedAt: src.decidedAt || null,
    decisionNote: String(src.decisionNote || "").slice(0, 400),
  };
}

function normalizeAvailabilityRow(row) {
  const src = row && typeof row === "object" ? row : {};
  return {
    usualBusinessId: String(src.usualBusinessId || ""),
    unavailable: (Array.isArray(src.unavailable) ? src.unavailable : []).map(normalizeUnavailableEntry).filter((e) => e.start),
    recurringOff: (Array.isArray(src.recurringOff) ? src.recurringOff : []).map(normalizeRecurringOff),
  };
}

function availabilityForStaff(store, staffId) {
  const map = store && typeof store === "object" ? store : {};
  return normalizeAvailabilityRow(map[staffId] || map[String(staffId)] || {});
}

function crewTimeOffRequest({ start, end, note, weekday, recurring } = {}) {
  const now = new Date().toISOString();
  if (recurring) {
    return normalizeRecurringOff({
      id: makeCrewId("rec"),
      weekday,
      note,
      status: TIME_OFF_PENDING,
      source: "crew",
      requestedAt: now,
    });
  }
  return normalizeUnavailableEntry({
    id: makeCrewId("off"),
    start,
    end: end || start,
    note,
    status: TIME_OFF_PENDING,
    source: "crew",
    requestedAt: now,
  });
}

function businessLabel(businessId, businesses = []) {
  const id = String(businessId || "");
  const match = (businesses || []).find((b) => String(b.id) === id);
  if (match?.name) return match.name;
  if (id === DJ_RAY_BUSINESS_ID) return "DJ Ray Events";
  if (id === RENTALS_BUSINESS_ID) return "Rentals & Productions";
  return id;
}

function eventAssignedStaffIds(event, staff = []) {
  const ids = new Set((event?.assignedStaffIds || []).map(String));
  for (const member of staff || []) {
    if ((member.assignedEventIds || []).some((id) => String(id) === String(event?.id))) ids.add(String(member.id));
  }
  return [...ids];
}

function rentalDutyLabel(row) {
  if (row?.dropoff && row?.pickup) return "Drop-off & pickup";
  if (row?.dropoff) return "Drop-off";
  if (row?.pickup) return "Pickup";
  return "Crew";
}

function staffCallTime(member, event) {
  const det = member?.eventDetails?.[event?.id] || member?.eventDetails?.[String(event?.id)] || {};
  return det.startTime || event?.setupTime || event?.startTime || "";
}

function jobsForStaff({ staffId, staff = [], events = [], rentals = [], businesses = [] } = {}) {
  const id = String(staffId);
  const member = (staff || []).find((s) => String(s.id) === id) || null;
  const jobs = [];
  for (const ev of events || []) {
    if (!ev || ev.status === "Cancelled" || ev.status === "Lost") continue;
    if (!eventAssignedStaffIds(ev, staff).includes(id)) continue;
    const bizId = ev.businessId || DJ_RAY_BUSINESS_ID;
    jobs.push({
      kind: "event",
      id: ev.id,
      key: jobKey("event", ev.id),
      date: ymd(ev.date),
      endDate: ymd(ev.endDate) || ymd(ev.date),
      businessId: bizId,
      businessName: businessLabel(bizId, businesses),
      name: ev.name || "Event",
      role: member?.role || "Staff",
      venue: ev.venueFull?.name || ev.venue || "",
      callTime: staffCallTime(member, ev),
      wrapTime: (member?.eventDetails?.[ev.id] || member?.eventDetails?.[String(ev.id)] || {}).endTime || ev.endTime || "",
    });
  }
  for (const rental of rentals || []) {
    if (!rental || rental.status === "Cancelled") continue;
    const crewRow = (rental.crew || []).find((row) => String(row.staffId) === id);
    if (!crewRow) continue;
    const bizId = rental.businessId || RENTALS_BUSINESS_ID;
    jobs.push({
      kind: "rental",
      id: rental.id,
      key: jobKey("rental", rental.id),
      date: ymd(rental.startDate),
      businessId: bizId,
      businessName: businessLabel(bizId, businesses),
      name: rental.eventName || rental.name || "Rental",
      role: rentalDutyLabel(crewRow),
      venue: rental.venueFull?.name || rental.venue || rental.venueName || "",
      callTime: rental.pickupTime || "",
      wrapTime: rental.returnTime || "",
      endDate: ymd(rental.endDate) || ymd(rental.startDate),
    });
  }
  return jobs.sort((a, b) => String(a.date || "").localeCompare(String(b.date || "")));
}

function confirmationFor(store, key, staffId) {
  const map = store && typeof store === "object" ? store : {};
  const job = map[key] || {};
  const row = job[staffId] || job[String(staffId)] || null;
  if (!row) return { status: "pending", note: "", at: null };
  return {
    status: row.status === "confirmed" || row.status === "declined" ? row.status : "pending",
    note: String(row.note || ""),
    at: row.at || null,
  };
}

function sheetSettingsFor(store, key) {
  const row = (store && store[key]) || {};
  return {
    shareClientContact: row.shareClientContact === true,
    shareCrewPhones: row.shareCrewPhones === true,
    showPay: row.showPay && typeof row.showPay === "object" ? row.showPay : {},
    visibility: row.visibility && typeof row.visibility === "object" ? row.visibility : {},
  };
}

function venueAddress(record) {
  const vf = record?.venueFull || {};
  return [vf.address || record?.venueAddress, vf.city || record?.venueCity, vf.state || record?.venueState, vf.zip || record?.venueZip]
    .filter(Boolean)
    .join(", ");
}

function musicNotesForJob(event) {
  const music = event?.music || {};
  return [
    music.mustPlay || event?.mustPlay ? `Must play: ${music.mustPlay || event.mustPlay}` : "",
    music.doNotPlay || event?.doNotPlay ? `Do not play: ${music.doNotPlay || event.doNotPlay}` : "",
    music.playIfPossible ? `Play if possible: ${music.playIfPossible}` : "",
    music.specialRequests || event?.specialRequests ? `Requests: ${music.specialRequests || event.specialRequests}` : "",
  ].filter(Boolean).join("\n");
}

function memberPayForJob({ payroll = [], staffMember, job } = {}) {
  const rows = (payroll || []).filter((p) => {
    const samePerson = String(p.staffId || "") === String(staffMember?.id)
      || String(p.name || "").toLowerCase() === String(staffMember?.name || "").toLowerCase();
    if (!samePerson) return false;
    if (job?.kind === "event" && p.eventId != null && String(p.eventId) === String(job.id)) return true;
    if (job?.kind === "rental" && p.rentalId != null && String(p.rentalId) === String(job.id)) return true;
    return false;
  });
  if (rows.length) return rows.reduce((sum, p) => sum + (Number(p.amount) || 0), 0);
  if (staffMember?.rate) return Number(staffMember.rate) || staffMember.rate;
  return null;
}

function buildCrewSheetModel({
  kind = "event",
  job,
  staffMember,
  staff = [],
  equipment = [],
  timelines = {},
  businesses = [],
  profile = {},
  payroll = [],
  settings = {},
} = {}) {
  if (!job || !staffMember) return null;
  const shareClient = settings.shareClientContact === true;
  const sharePhones = settings.shareCrewPhones === true;
  const showPay = settings.showPay?.[staffMember.id] === true || settings.showPay?.[String(staffMember.id)] === true;
  const isRental = kind === "rental";
  const bizId = job.businessId || (isRental ? RENTALS_BUSINESS_ID : DJ_RAY_BUSINESS_ID);
  const address = venueAddress(job);
  const venueName = job.venueFull?.name || job.venue || job.venueName || "";
  const det = staffMember.eventDetails?.[job.id] || staffMember.eventDetails?.[String(job.id)] || {};
  const crewRow = isRental ? (job.crew || []).find((row) => String(row.staffId) === String(staffMember.id)) : null;
  const otherCrew = isRental
    ? (job.crew || []).filter((row) => String(row.staffId || "") !== String(staffMember.id)).map((row) => {
      const member = (staff || []).find((s) => String(s.id) === String(row.staffId));
      return { firstName: firstName(row.name || member?.name), role: rentalDutyLabel(row), phone: sharePhones ? (row.phone || member?.phone || "") : "" };
    })
    : (staff || []).filter((member) => String(member.id) !== String(staffMember.id) && eventAssignedStaffIds(job, staff).includes(String(member.id)))
      .map((member) => ({ firstName: firstName(member.name), role: member.role || "Staff", phone: sharePhones ? (member.phone || "") : "" }));
  const gear = isRental
    ? (job.items || []).map((item) => ({ name: item.name || item.description || "Item", qty: item.qty || 1 }))
    : (equipment || []).filter((item) => (job.gearIds || []).map(String).includes(String(item.id)) || (item.assignedEventIds || []).some((id) => String(id) === String(job.id)))
      .map((item) => {
        const details = item.eventDetails || {};
        const key = Object.keys(details).find((row) => String(row) === String(job.id));
        const qty = key != null && details[key]?.qty != null && details[key]?.qty !== ""
          ? Math.max(1, Number(details[key].qty) || 1)
          : 1;
        return { name: item.name || "Gear", qty };
      });
  const timelineMap = timelines && typeof timelines === "object" ? timelines : {};
  const timelineRows = timelineMap[job.id] || timelineMap[String(job.id)] || [];

  return {
    businessName: businessLabel(bizId, businesses) || profile.businessName || "",
    jobKind: isRental ? "rental" : "event",
    jobName: isRental ? (job.eventName || job.name || "Rental") : (job.name || "Event"),
    jobType: isRental ? "Rental" : (job.type || job.eventType || "Event"),
    date: isRental ? ymd(job.startDate) : ymd(job.date),
    endDate: isRental ? (ymd(job.endDate) || ymd(job.startDate)) : (ymd(job.endDate) || ymd(job.date)),
    callTime: isRental ? (job.pickupTime || "") : (det.startTime || job.setupTime || job.startTime || ""),
    loadIn: isRental ? (job.pickupTime || "") : (job.setupTime || ""),
    wrapTime: isRental ? (job.returnTime || "") : (det.endTime || job.endTime || ""),
    venueName,
    venueAddress: address,
    mapLink: mapsLink([venueName, address].filter(Boolean).join(", ")),
    parkingNotes: job.venueFull?.parkingNotes || job.parkingNotes || "",
    loadInNotes: job.venueFull?.loadIn || job.loadInNotes || job.deliveryNotes || "",
    dayOfContact: { name: profile.djName || profile.fullName || profile.businessName || "Owner", phone: profile.phone || "" },
    role: isRental ? rentalDutyLabel(crewRow || {}) : (staffMember.role || "Staff"),
    dressCode: det.attire || job.dressCode || "",
    otherCrew,
    gear,
    pickupDropoff: isRental ? {
      pickupTime: job.pickupTime || "",
      returnTime: job.returnTime || "",
      pickupLocation: job.pickupLocation || "",
      returnLocation: job.returnLocation || "",
      fulfillmentType: job.fulfillmentType || "",
    } : null,
    timeline: isRental ? [] : (Array.isArray(timelineRows) ? timelineRows : []).map((item) => ({
      time: item.time || "",
      label: item.event || item.label || item.title || "",
      note: item.note || "",
    })),
    musicNotes: isRental ? "" : musicNotesForJob(job),
    clientDayOfContact: shareClient ? { name: job.client || "", phone: job.clientPhone || job.phone || "", email: "" } : null,
    ownPay: showPay ? memberPayForJob({ payroll, staffMember, job: { kind: isRental ? "rental" : "event", id: job.id } }) : null,
    ownerNote: det.crewNote || job.crewNote || "",
    crewFirstName: firstName(staffMember.name),
  };
}

function publicCrewHomePayload({ staffMember, availabilityRow, jobs = [], confirmations = {}, businesses = [] } = {}) {
  const row = normalizeAvailabilityRow(availabilityRow);
  const usual = String(staffMember?.usualBusinessId || row.usualBusinessId || "");
  return {
    name: staffMember?.name || "Crew",
    firstName: firstName(staffMember?.name),
    role: staffMember?.role || "Staff",
    usualBusinessId: usual,
    usualBusinessName: businessLabel(usual, businesses),
    timeOff: [
      ...row.unavailable.map((entry) => ({ ...entry, kind: "range" })),
      ...row.recurringOff.map((entry) => ({ ...entry, kind: "recurring" })),
    ],
    jobs: (jobs || []).map((job) => ({
      key: job.key,
      kind: job.kind,
      id: job.id,
      date: job.date,
      endDate: job.endDate || job.date,
      business: job.businessName,
      businessId: job.businessId,
      name: job.name || "",
      role: job.role,
      venue: job.venue || "",
      callTime: job.callTime || "",
      wrapTime: job.wrapTime || "",
      confirmation: confirmationFor(confirmations, job.key, staffMember?.id),
    })),
  };
}

function sheetContainsNeedle(model, needle) {
  return JSON.stringify(model || {}).includes(String(needle));
}

module.exports = {
  CREW_ACCESS_TTL_MS,
  CREW_SHEET_GRACE_DAYS,
  TIME_OFF_PENDING,
  TIME_OFF_APPROVED,
  TIME_OFF_DENIED,
  ymd,
  addDaysYmd,
  jobKey,
  firstName,
  normalizeAvailabilityRow,
  availabilityForStaff,
  crewTimeOffRequest,
  jobsForStaff,
  confirmationFor,
  sheetSettingsFor,
  buildCrewSheetModel,
  publicCrewHomePayload,
  sheetContainsNeedle,
  businessLabel,
};
