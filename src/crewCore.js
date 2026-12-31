/** Crew availability, assignment warnings, confirmations, and private crew sheets. */

import {
  DJ_RAY_BUSINESS_ID,
  RENTALS_BUSINESS_ID,
  recordBusinessId,
} from "./businesses.js";

export const CREW_ACCESS_TTL_MS = 90 * 24 * 60 * 60 * 1000;
export const CREW_SHEET_GRACE_DAYS = 3;
export const CREW_TURNAROUND_MINUTES = 90;
export const CREW_UNCONFIRMED_DAYS = 3;

export const TIME_OFF_PENDING = "pending";
export const TIME_OFF_APPROVED = "approved";
export const TIME_OFF_DENIED = "denied";

export const CONFIRM_PENDING = "pending";
export const CONFIRM_CONFIRMED = "confirmed";
export const CONFIRM_DECLINED = "declined";

export const CREW_STORAGE_KEYS = [
  "crewAvailability",
  "crewAccessTokens",
  "crewConfirmations",
  "crewSheetSettings",
  "crewSheetTokens",
];

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

export function ymd(value) {
  const s = String(value || "").slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : "";
}

export function todayYmd(now = new Date()) {
  const d = now instanceof Date ? now : new Date(now);
  if (Number.isNaN(d.getTime())) return "";
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function addDaysYmd(dateYmd, days) {
  const base = ymd(dateYmd);
  if (!base) return "";
  const d = new Date(`${base}T12:00:00`);
  d.setDate(d.getDate() + Number(days || 0));
  return todayYmd(d);
}

export function daysBetweenYmd(fromYmd, toYmd) {
  const a = ymd(fromYmd);
  const b = ymd(toYmd);
  if (!a || !b) return null;
  const ms = Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`);
  if (!Number.isFinite(ms)) return null;
  return Math.round(ms / (24 * 60 * 60 * 1000));
}

export function weekdayIndex(dateYmd) {
  const d = ymd(dateYmd);
  if (!d) return null;
  const dt = new Date(`${d}T12:00:00`);
  return Number.isNaN(dt.getTime()) ? null : dt.getDay();
}

export function weekdayLabel(index) {
  return WEEKDAYS[Number(index)] || "";
}

export function jobKey(kind, id) {
  return `${kind === "rental" ? "rental" : "event"}:${id}`;
}

export function parseJobKey(key) {
  const raw = String(key || "");
  const idx = raw.indexOf(":");
  if (idx < 1) return null;
  return { kind: raw.slice(0, idx) === "rental" ? "rental" : "event", id: raw.slice(idx + 1) };
}

export function firstName(name) {
  const s = String(name || "").trim();
  return s ? s.split(/\s+/)[0] : "";
}

export function timeToMinutes(value) {
  const raw = String(value || "").trim();
  if (!raw || /^tbd$/i.test(raw)) return null;
  const m24 = raw.match(/^(\d{1,2}):(\d{2})$/);
  if (m24) {
    const h = Number(m24[1]);
    const min = Number(m24[2]);
    if (h >= 0 && h <= 23 && min >= 0 && min <= 59) return h * 60 + min;
  }
  const m12 = raw.match(/^(\d{1,2})(?::(\d{2}))?\s*([ap]m)$/i);
  if (m12) {
    let h = Number(m12[1]) % 12;
    const min = Number(m12[2] || 0);
    if (/pm/i.test(m12[3])) h += 12;
    return h * 60 + min;
  }
  return null;
}

export function formatClock(value) {
  const mins = timeToMinutes(value);
  if (mins == null) return String(value || "").trim();
  const h24 = Math.floor(mins / 60);
  const m = mins % 60;
  const suffix = h24 >= 12 ? "PM" : "AM";
  const h12 = h24 % 12 || 12;
  return `${h12}:${String(m).padStart(2, "0")} ${suffix}`;
}

export function mapsLink(address) {
  const q = String(address || "").trim();
  if (!q) return "";
  return `https://maps.google.com/?q=${encodeURIComponent(q)}`;
}

export function makeCrewId(prefix = "off") {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export function emptyAvailabilityRow() {
  return { usualBusinessId: "", unavailable: [], recurringOff: [] };
}

export function normalizeTimeOffStatus(value, source) {
  const raw = String(value || "").trim().toLowerCase();
  if (raw === TIME_OFF_PENDING || raw === TIME_OFF_APPROVED || raw === TIME_OFF_DENIED) return raw;
  if (source === "crew") return TIME_OFF_PENDING;
  return TIME_OFF_APPROVED;
}

export function normalizeUnavailableEntry(entry) {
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

export function normalizeRecurringOff(entry) {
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

export function normalizeAvailabilityRow(row) {
  const src = row && typeof row === "object" ? row : {};
  return {
    usualBusinessId: String(src.usualBusinessId || ""),
    unavailable: (Array.isArray(src.unavailable) ? src.unavailable : []).map(normalizeUnavailableEntry).filter((e) => e.start),
    recurringOff: (Array.isArray(src.recurringOff) ? src.recurringOff : []).map(normalizeRecurringOff),
  };
}

export function availabilityForStaff(store, staffId) {
  const map = store && typeof store === "object" ? store : {};
  return normalizeAvailabilityRow(map[staffId] || map[String(staffId)] || {});
}

export function dateInRange(dateYmd, start, end) {
  const d = ymd(dateYmd);
  const a = ymd(start);
  const b = ymd(end) || a;
  if (!d || !a) return false;
  return d >= a && d <= b;
}

export function matchingTimeOff(row, dateYmd, status) {
  const avail = normalizeAvailabilityRow(row);
  const hits = [];
  for (const entry of avail.unavailable) {
    if (status && entry.status !== status) continue;
    if (dateInRange(dateYmd, entry.start, entry.end)) hits.push({ ...entry, kind: "range" });
  }
  const dow = weekdayIndex(dateYmd);
  for (const entry of avail.recurringOff) {
    if (status && entry.status !== status) continue;
    if (dow != null && entry.weekday === dow) hits.push({ ...entry, kind: "recurring" });
  }
  return hits;
}

export function approvedOffOnDate(row, dateYmd) {
  return matchingTimeOff(row, dateYmd, TIME_OFF_APPROVED);
}

export function pendingOffOnDate(row, dateYmd) {
  return matchingTimeOff(row, dateYmd, TIME_OFF_PENDING);
}

export function ownerTimeOffEntry({ start, end, note, weekday, recurring } = {}) {
  const now = new Date().toISOString();
  if (recurring) {
    return normalizeRecurringOff({
      id: makeCrewId("rec"),
      weekday,
      note,
      status: TIME_OFF_APPROVED,
      source: "owner",
      decidedAt: now,
    });
  }
  return normalizeUnavailableEntry({
    id: makeCrewId("off"),
    start,
    end: end || start,
    note,
    status: TIME_OFF_APPROVED,
    source: "owner",
    decidedAt: now,
  });
}

export function crewTimeOffRequest({ start, end, note, weekday, recurring } = {}) {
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

export function decideTimeOffEntry(entry, { approve, note } = {}) {
  const next = entry?.weekday != null && !entry?.start
    ? normalizeRecurringOff(entry)
    : normalizeUnavailableEntry(entry);
  return {
    ...next,
    status: approve ? TIME_OFF_APPROVED : TIME_OFF_DENIED,
    decidedAt: new Date().toISOString(),
    decisionNote: String(note || "").slice(0, 400),
  };
}

export function applyTimeOffDecision(store, staffId, entryId, decision) {
  const map = { ...(store && typeof store === "object" ? store : {}) };
  const row = availabilityForStaff(map, staffId);
  const id = String(entryId);
  const patchList = (list) => list.map((item) => (String(item.id) === id ? decideTimeOffEntry(item, decision) : item));
  map[String(staffId)] = {
    ...row,
    unavailable: patchList(row.unavailable),
    recurringOff: patchList(row.recurringOff),
  };
  return map;
}

export function pendingTimeOffRequests(store, staffList = []) {
  const out = [];
  const names = new Map((staffList || []).map((s) => [String(s.id), s.name || "Crew"]));
  const map = store && typeof store === "object" ? store : {};
  for (const [staffId, raw] of Object.entries(map)) {
    const row = normalizeAvailabilityRow(raw);
    for (const entry of row.unavailable) {
      if (entry.status !== TIME_OFF_PENDING) continue;
      out.push({
        staffId,
        staffName: names.get(String(staffId)) || "Crew",
        entry,
        kind: "range",
      });
    }
    for (const entry of row.recurringOff) {
      if (entry.status !== TIME_OFF_PENDING) continue;
      out.push({
        staffId,
        staffName: names.get(String(staffId)) || "Crew",
        entry,
        kind: "recurring",
      });
    }
  }
  return out;
}

export function usualBusinessIdFor(member, availabilityRow) {
  return String(member?.usualBusinessId || availabilityRow?.usualBusinessId || "");
}

export function businessLabel(businessId, businesses = []) {
  const id = String(businessId || "");
  if (!id) return "";
  const match = (businesses || []).find((b) => String(b.id) === id);
  if (match?.name) return match.name;
  if (id === DJ_RAY_BUSINESS_ID) return "DJ Ray Events";
  if (id === RENTALS_BUSINESS_ID) return "Rentals & Productions";
  return id;
}

export function eventAssignedStaffIds(event, staff = []) {
  const ids = new Set((event?.assignedStaffIds || []).map(String));
  for (const member of staff || []) {
    if ((member.assignedEventIds || []).some((id) => String(id) === String(event?.id))) {
      ids.add(String(member.id));
    }
  }
  return [...ids];
}

export function rentalCrewStaffIds(rental) {
  return (rental?.crew || [])
    .map((row) => row?.staffId)
    .filter((id) => id != null && id !== "")
    .map(String);
}

export function staffCallTime(member, event) {
  const det = member?.eventDetails?.[event?.id] || member?.eventDetails?.[String(event?.id)] || {};
  return det.startTime || event?.setupTime || event?.startTime || "";
}

export function staffWrapTime(member, event) {
  const det = member?.eventDetails?.[event?.id] || member?.eventDetails?.[String(event?.id)] || {};
  return det.endTime || event?.endTime || "";
}

export function rentalDutyLabel(row) {
  if (row?.dropoff && row?.pickup) return "Drop-off & pickup";
  if (row?.dropoff) return "Drop-off";
  if (row?.pickup) return "Pickup";
  return "Crew";
}

export function jobsForStaff({ staffId, staff = [], events = [], rentals = [], businesses = [] } = {}) {
  const id = String(staffId);
  const member = (staff || []).find((s) => String(s.id) === id) || null;
  const jobs = [];
  for (const ev of events || []) {
    if (!ev || ev.status === "Cancelled" || ev.status === "Lost") continue;
    if (!eventAssignedStaffIds(ev, staff).includes(id)) continue;
    const bizId = recordBusinessId(ev) || ev.businessId || DJ_RAY_BUSINESS_ID;
    jobs.push({
      kind: "event",
      id: ev.id,
      key: jobKey("event", ev.id),
      name: ev.name || ev.client || "Event",
      date: ymd(ev.date),
      endDate: ymd(ev.endDate) || ymd(ev.date),
      businessId: bizId,
      businessName: businessLabel(bizId, businesses),
      role: member?.role || "Staff",
      venue: ev.venueFull?.name || ev.venue || "",
      callTime: staffCallTime(member, ev),
      wrapTime: staffWrapTime(member, ev),
      startTime: ev.startTime || "",
      endTime: ev.endTime || "",
    });
  }
  for (const rental of rentals || []) {
    if (!rental || rental.status === "Cancelled") continue;
    const crewRow = (rental.crew || []).find((row) => String(row.staffId) === id);
    if (!crewRow) continue;
    const bizId = recordBusinessId(rental) || rental.businessId || RENTALS_BUSINESS_ID;
    const start = ymd(rental.startDate);
    const end = ymd(rental.endDate) || start;
    jobs.push({
      kind: "rental",
      id: rental.id,
      key: jobKey("rental", rental.id),
      name: rental.eventName || rental.name || rental.client || "Rental",
      date: start,
      endDate: end,
      businessId: bizId,
      businessName: businessLabel(bizId, businesses),
      role: rentalDutyLabel(crewRow),
      venue: rental.venueFull?.name || rental.venue || rental.venueName || "",
      callTime: rental.pickupTime || "",
      wrapTime: rental.returnTime || "",
      startTime: rental.pickupTime || "",
      endTime: rental.returnTime || "",
    });
  }
  return jobs.sort((a, b) => String(a.date || "").localeCompare(String(b.date || "")));
}

export function jobsOnDate(jobs, dateYmd) {
  const d = ymd(dateYmd);
  return (jobs || []).filter((job) => job.date && d && d >= job.date && d <= (job.endDate || job.date));
}

export function rangesOverlap(aStart, aEnd, bStart, bEnd) {
  if (aStart == null || bStart == null) return false;
  const a1 = aStart;
  const a2 = aEnd == null ? aStart + 60 : aEnd;
  const b1 = bStart;
  const b2 = bEnd == null ? bStart + 60 : bEnd;
  return a1 < b2 && b1 < a2;
}

export function turnaroundMinutes(firstEnd, secondStart) {
  if (firstEnd == null || secondStart == null) return null;
  return secondStart - firstEnd;
}

export function assignmentStatusForDate({
  staffId,
  date,
  availability,
  staff = [],
  events = [],
  rentals = [],
  businesses = [],
  excludeJobKey = "",
} = {}) {
  const dateYmd = ymd(date);
  const row = availabilityForStaff(availability, staffId);
  const approved = approvedOffOnDate(row, dateYmd);
  const pending = pendingOffOnDate(row, dateYmd);
  const jobs = jobsOnDate(
    jobsForStaff({ staffId, staff, events, rentals, businesses }),
    dateYmd,
  ).filter((job) => job.key !== excludeJobKey);

  let status = "available";
  if (approved.length) status = "off";
  else if (jobs.length) status = "booked";
  else if (pending.length) status = "pending";

  return {
    status,
    approvedOff: approved,
    pendingOff: pending,
    jobs,
    date: dateYmd,
  };
}

export function assignmentWarnings({
  staffId,
  date,
  callTime,
  wrapTime,
  availability,
  staff = [],
  events = [],
  rentals = [],
  businesses = [],
  excludeJobKey = "",
} = {}) {
  const snap = assignmentStatusForDate({
    staffId, date, availability, staff, events, rentals, businesses, excludeJobKey,
  });
  const warnings = [];
  if (snap.approvedOff.length) {
    const note = snap.approvedOff.map((e) => e.note).filter(Boolean).join("; ");
    warnings.push({
      level: "off",
      message: note ? `Marked off: ${note}` : "Marked off this day",
    });
  }
  if (snap.pendingOff.length) {
    warnings.push({
      level: "pending",
      message: "Time off requested and still waiting for your approval",
    });
  }
  const thisStart = timeToMinutes(callTime);
  const thisEnd = timeToMinutes(wrapTime);
  for (const job of snap.jobs) {
    const otherStart = timeToMinutes(job.callTime || job.startTime);
    const otherEnd = timeToMinutes(job.wrapTime || job.endTime);
    const overlap = rangesOverlap(thisStart, thisEnd, otherStart, otherEnd);
    const gapAfter = turnaroundMinutes(otherEnd, thisStart);
    const gapBefore = turnaroundMinutes(thisEnd, otherStart);
    const tight = (gapAfter != null && gapAfter >= 0 && gapAfter < CREW_TURNAROUND_MINUTES)
      || (gapBefore != null && gapBefore >= 0 && gapBefore < CREW_TURNAROUND_MINUTES);
    const timeBits = [formatClock(job.callTime || job.startTime), formatClock(job.wrapTime || job.endTime)].filter(Boolean).join("–");
    if (overlap) {
      warnings.push({
        level: "overlap",
        message: `Already booked on ${job.name} (${job.businessName}${timeBits ? `, ${timeBits}` : ""}) — times overlap`,
        job,
      });
    } else if (tight) {
      warnings.push({
        level: "turnaround",
        message: `Already booked on ${job.name} (${job.businessName}${timeBits ? `, ${timeBits}` : ""}) — turnaround is under ${CREW_TURNAROUND_MINUTES} minutes`,
        job,
      });
    } else {
      warnings.push({
        level: "booked",
        message: `Already booked on ${job.name} (${job.businessName}${timeBits ? `, ${timeBits}` : ""})`,
        job,
      });
    }
  }
  return { ...snap, warnings, needsOverride: warnings.some((w) => w.level !== "pending") || snap.pendingOff.length > 0 };
}

export function confirmationFor(store, jobKeyValue, staffId) {
  const map = store && typeof store === "object" ? store : {};
  const job = map[jobKeyValue] || map[String(jobKeyValue)] || {};
  const row = job[staffId] || job[String(staffId)] || null;
  if (!row) return { status: CONFIRM_PENDING, note: "", at: null };
  const status = [CONFIRM_CONFIRMED, CONFIRM_DECLINED, CONFIRM_PENDING].includes(row.status)
    ? row.status
    : CONFIRM_PENDING;
  return { status, note: String(row.note || ""), at: row.at || null };
}

export function setConfirmation(store, jobKeyValue, staffId, { status, note } = {}) {
  const map = { ...(store && typeof store === "object" ? store : {}) };
  const job = { ...(map[jobKeyValue] || {}) };
  job[String(staffId)] = {
    status: status === CONFIRM_DECLINED ? CONFIRM_DECLINED : CONFIRM_CONFIRMED,
    note: String(note || "").slice(0, 400),
    at: new Date().toISOString(),
  };
  map[jobKeyValue] = job;
  return map;
}

export function sheetSettingsFor(store, jobKeyValue) {
  const map = store && typeof store === "object" ? store : {};
  const row = map[jobKeyValue] || {};
  return {
    shareClientContact: row.shareClientContact === true,
    shareCrewPhones: row.shareCrewPhones === true,
    showPay: row.showPay && typeof row.showPay === "object" ? row.showPay : {},
    visibility: row.visibility && typeof row.visibility === "object" ? row.visibility : {},
  };
}

export function payVisibleFor(settings, staffId) {
  return settings?.showPay?.[staffId] === true || settings?.showPay?.[String(staffId)] === true;
}

export function memberPayForJob({ payroll = [], staffMember, job } = {}) {
  const rows = (payroll || []).filter((p) => {
    const samePerson = String(p.staffId || "") === String(staffMember?.id)
      || String(p.name || "").toLowerCase() === String(staffMember?.name || "").toLowerCase();
    if (!samePerson) return false;
    if (job?.kind === "event" && p.eventId != null && String(p.eventId) === String(job.id)) return true;
    if (job?.kind === "rental" && p.rentalId != null && String(p.rentalId) === String(job.id)) return true;
    return false;
  });
  if (rows.length) {
    return rows.reduce((sum, p) => sum + (Number(p.amount) || 0), 0);
  }
  if (staffMember?.rate) return Number(staffMember.rate) || staffMember.rate;
  return null;
}

function venueAddress(record) {
  const vf = record?.venueFull || {};
  return [
    vf.address || record?.venueAddress,
    vf.city || record?.venueCity || record?.city,
    vf.state || record?.venueState || record?.state,
    vf.zip || record?.venueZip || record?.zip,
  ].filter(Boolean).join(", ");
}

function musicNotesForJob(event) {
  const music = event?.music || {};
  const bits = [
    music.mustPlay || event?.mustPlay ? `Must play: ${music.mustPlay || event.mustPlay}` : "",
    music.doNotPlay || event?.doNotPlay ? `Do not play: ${music.doNotPlay || event.doNotPlay}` : "",
    music.playIfPossible ? `Play if possible: ${music.playIfPossible}` : "",
    music.genres ? `Genres: ${Array.isArray(music.genres) ? music.genres.join(", ") : music.genres}` : "",
    music.specialRequests || event?.specialRequests ? `Requests: ${music.specialRequests || event.specialRequests}` : "",
  ].filter(Boolean);
  return bits.join("\n");
}

function timelineForJob(event, timelines) {
  const map = timelines && typeof timelines === "object" ? timelines : {};
  const rows = map[event?.id] || map[String(event?.id)] || [];
  return (Array.isArray(rows) ? rows : []).map((item) => ({
    time: item.time || "",
    label: item.event || item.label || item.title || "",
    note: item.note || "",
  })).filter((item) => item.label || item.time);
}

function reservedQtyForEvent(item, eventId) {
  const details = item?.eventDetails || {};
  const key = Object.keys(details).find((row) => String(row) === String(eventId));
  if (key != null && details[key]?.qty != null && details[key]?.qty !== "") {
    return Math.max(1, Number(details[key].qty) || 1);
  }
  if (item?.packQty != null && item.packQty !== "") return Math.max(1, Number(item.packQty) || 1);
  return 1;
}

function gearForEvent(event, equipment) {
  const ids = new Set((event?.gearIds || []).map(String));
  return (equipment || []).filter((item) => {
    if (ids.has(String(item.id))) return true;
    return (item.assignedEventIds || []).some((id) => String(id) === String(event?.id));
  }).map((item) => ({
    name: item.name || "Gear",
    qty: reservedQtyForEvent(item, event?.id),
  }));
}

function gearForRental(rental) {
  return (rental?.items || []).map((item) => ({
    name: item.name || item.description || "Item",
    qty: item.qty || 1,
  }));
}

function otherCrewForEvent(event, staff, selfId, sharePhones) {
  return (staff || [])
    .filter((member) => String(member.id) !== String(selfId) && eventAssignedStaffIds(event, staff).includes(String(member.id)))
    .map((member) => ({
      firstName: firstName(member.name),
      role: member.role || "Staff",
      phone: sharePhones ? (member.phone || "") : "",
    }));
}

function otherCrewForRental(rental, staff, selfId, sharePhones) {
  return (rental?.crew || [])
    .filter((row) => String(row.staffId || "") !== String(selfId) && (row.name || row.staffId))
    .map((row) => {
      const member = (staff || []).find((s) => String(s.id) === String(row.staffId));
      return {
        firstName: firstName(row.name || member?.name),
        role: rentalDutyLabel(row),
        phone: sharePhones ? (row.phone || member?.phone || "") : "",
      };
    });
}

const EXCLUDED_SHEET_KEYS = [
  "totalFee", "depositAmount", "depositPaid", "balancePaid", "cost", "profit", "margin",
  "invoice", "invoices", "contract", "contracts", "clientEmail", "email", "notes",
  "internalNotes", "nightOfBrief", "partnerNotes", "rate", "staffPay",
];

export function buildCrewSheetModel({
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
  const showPay = payVisibleFor(settings, staffMember.id);
  const isRental = kind === "rental";
  const bizId = recordBusinessId(job) || job.businessId || (isRental ? RENTALS_BUSINESS_ID : DJ_RAY_BUSINESS_ID);
  const address = venueAddress(job);
  const venueName = job.venueFull?.name || job.venue || job.venueName || "";
  const det = staffMember.eventDetails?.[job.id] || staffMember.eventDetails?.[String(job.id)] || {};
  const crewRow = isRental ? (job.crew || []).find((row) => String(row.staffId) === String(staffMember.id)) : null;
  const clientContact = shareClient
    ? {
      name: job.client || "",
      phone: job.clientPhone || job.phone || "",
      email: "",
    }
    : null;

  const model = {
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
    dayOfContact: {
      name: profile.djName || profile.fullName || profile.businessName || "Owner",
      phone: profile.phone || "",
    },
    role: isRental ? rentalDutyLabel(crewRow || {}) : (staffMember.role || "Staff"),
    dressCode: det.attire || job.dressCode || "",
    otherCrew: isRental
      ? otherCrewForRental(job, staff, staffMember.id, sharePhones)
      : otherCrewForEvent(job, staff, staffMember.id, sharePhones),
    gear: isRental ? gearForRental(job) : gearForEvent(job, equipment),
    pickupDropoff: isRental
      ? {
        pickupTime: job.pickupTime || "",
        returnTime: job.returnTime || "",
        pickupLocation: job.pickupLocation || "",
        returnLocation: job.returnLocation || "",
        fulfillmentType: job.fulfillmentType || "",
      }
      : null,
    timeline: isRental ? [] : timelineForJob(job, timelines),
    musicNotes: isRental ? "" : musicNotesForJob(job),
    clientDayOfContact: clientContact,
    ownPay: showPay ? memberPayForJob({ payroll, staffMember, job: { kind: isRental ? "rental" : "event", id: job.id } }) : null,
    ownerNote: det.crewNote || job.crewNote || "",
    crewFirstName: firstName(staffMember.name),
  };
  return model;
}

export function crewSheetLeakNeedles({
  job,
  staff = [],
  staffMember,
  payroll = [],
} = {}) {
  const needles = [];
  const push = (value) => {
    const s = String(value || "").trim();
    if (s) needles.push(s);
  };
  push(job?.notes);
  push(job?.internalNotes);
  push(job?.nightOfBrief);
  push(job?.partnerNotes);
  push(job?.clientEmail);
  push(job?.email);
  push(job?.clientPhone);
  push(job?.phone);
  if (job?.totalFee) push(String(job.totalFee));
  if (job?.cost) push(String(job.cost));
  if (job?.profit) push(String(job.profit));
  if (job?.depositAmount) push(String(job.depositAmount));
  for (const member of staff || []) {
    if (String(member.id) === String(staffMember?.id)) continue;
    push(member.rate);
    push(member.notes);
    push(member.email);
  }
  for (const row of payroll || []) {
    if (String(row.staffId) === String(staffMember?.id)) continue;
    if (row.amount) push(String(row.amount));
  }
  return needles;
}

export function sheetContainsNeedle(model, needle) {
  return JSON.stringify(model || {}).includes(String(needle));
}

export function assertCrewSheetSafe(model, needles) {
  const leaks = (needles || []).filter((n) => n && sheetContainsNeedle(model, n));
  const keys = Object.keys(model || {});
  const banned = EXCLUDED_SHEET_KEYS.filter((k) => keys.includes(k));
  return { ok: leaks.length === 0 && banned.length === 0, leaks, banned };
}

export function publicCrewHomePayload({
  staffMember,
  availabilityRow,
  jobs = [],
  confirmations = {},
  businesses = [],
} = {}) {
  const row = normalizeAvailabilityRow(availabilityRow);
  return {
    name: staffMember?.name || "Crew",
    firstName: firstName(staffMember?.name),
    role: staffMember?.role || "Staff",
    usualBusinessId: usualBusinessIdFor(staffMember, row),
    usualBusinessName: businessLabel(usualBusinessIdFor(staffMember, row), businesses),
    timeOff: [
      ...row.unavailable.map((entry) => ({ ...entry, kind: "range" })),
      ...row.recurringOff.map((entry) => ({ ...entry, kind: "recurring", weekdayLabel: weekdayLabel(entry.weekday) })),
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

export function dayConflicts({
  date,
  staff = [],
  events = [],
  rentals = [],
  availability = {},
  businesses = [],
} = {}) {
  const dateYmd = ymd(date);
  const conflicts = [];
  for (const member of staff || []) {
    const snap = assignmentStatusForDate({
      staffId: member.id,
      date: dateYmd,
      availability,
      staff,
      events,
      rentals,
      businesses,
    });
    if (snap.jobs.length > 1 || (snap.jobs.length && snap.approvedOff.length)) {
      conflicts.push({
        staffId: member.id,
        name: member.name,
        status: snap.status,
        jobs: snap.jobs,
        off: snap.approvedOff.length > 0,
      });
    }
  }
  return conflicts;
}

export function jobCrewConflicts({
  kind,
  job,
  staff = [],
  events = [],
  rentals = [],
  availability = {},
  businesses = [],
} = {}) {
  if (!job) return [];
  const date = kind === "rental" ? job.startDate : job.date;
  const ids = kind === "rental" ? rentalCrewStaffIds(job) : eventAssignedStaffIds(job, staff);
  const exclude = jobKey(kind, job.id);
  return ids.map((staffId) => {
    const member = (staff || []).find((s) => String(s.id) === String(staffId));
    const warn = assignmentWarnings({
      staffId,
      date,
      callTime: kind === "rental" ? job.pickupTime : staffCallTime(member, job),
      wrapTime: kind === "rental" ? job.returnTime : staffWrapTime(member, job),
      availability,
      staff,
      events,
      rentals,
      businesses,
      excludeJobKey: exclude,
    });
    return { staffId, name: member?.name || "Crew", ...warn };
  }).filter((row) => row.warnings.length);
}
