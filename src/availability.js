/** Per-business availability: blocked dates, booking-hour overrides, and same-business conflicts. */

import {
  ALL_BUSINESSES_ID,
  DJ_RAY_BUSINESS_ID,
  RENTALS_BUSINESS_ID,
  isAllBusinesses,
  recordBusinessId,
} from "./businesses.js";

export const BOTH_BUSINESSES_ID = "both";
export const AVAILABILITY_MIGRATION_KEY = "availabilityMigration";
export const AVAILABILITY_MIGRATION_VERSION = 1;

export const AVAILABILITY_BUSINESS_OPTIONS = [
  { id: DJ_RAY_BUSINESS_ID, label: "DJ Ray Events" },
  { id: RENTALS_BUSINESS_ID, label: "Rentals & Productions" },
  { id: BOTH_BUSINESSES_ID, label: "Both businesses" },
];

export function ymd(value) {
  const s = String(value || "").slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : "";
}

export function dateFromValue(value) {
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    const y = value.getFullYear();
    const m = String(value.getMonth() + 1).padStart(2, "0");
    const d = String(value.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }
  return ymd(value);
}

export function normalizeAvailabilityBusinessId(value, fallback = DJ_RAY_BUSINESS_ID) {
  const raw = String(value || "").trim();
  if (!raw) return fallback;
  if (raw === BOTH_BUSINESSES_ID || raw === ALL_BUSINESSES_ID) return BOTH_BUSINESSES_ID;
  return raw;
}

export function defaultBlockBusinessId(activeId) {
  if (isAllBusinesses(activeId)) return BOTH_BUSINESSES_ID;
  return String(activeId);
}

export function availabilityAppliesToBusiness(recordBusinessIdValue, businessId) {
  const owner = normalizeAvailabilityBusinessId(recordBusinessIdValue);
  if (owner === BOTH_BUSINESSES_ID) return true;
  if (!businessId || isAllBusinesses(businessId)) return true;
  return owner === String(businessId);
}

export function normalizeBlockedEntry(entry) {
  if (typeof entry === "string") {
    return { date: ymd(entry) || entry, recurrence: "none", businessId: DJ_RAY_BUSINESS_ID };
  }
  const src = entry && typeof entry === "object" ? entry : {};
  const recurrence = src.recurrence || (src.recurring ? "annual" : "none");
  return {
    ...src,
    date: ymd(src.date) || src.date || "",
    recurrence,
    businessId: normalizeAvailabilityBusinessId(src.businessId),
  };
}

export function isDateBlockedByEntry(entry, date) {
  const row = normalizeBlockedEntry(entry);
  const ds = dateFromValue(date);
  if (!row.date || !ds) return false;
  if (row.date === ds) return true;
  if (!row.recurrence || row.recurrence === "none") return false;
  const anchor = new Date(`${row.date}T00:00:00`);
  const target = new Date(`${ds}T00:00:00`);
  if (Number.isNaN(anchor.getTime()) || Number.isNaN(target.getTime())) return false;
  if (target < anchor && row.recurrence === "daily") return false;
  switch (row.recurrence) {
    case "annual":
      return anchor.getMonth() === target.getMonth() && anchor.getDate() === target.getDate();
    case "monthly":
      return anchor.getDate() === target.getDate();
    case "weekly": {
      const days = row.weekDays?.length ? row.weekDays : [anchor.getDay()];
      return days.includes(target.getDay());
    }
    case "daily":
      return true;
    default:
      return false;
  }
}

export function blocksForBusiness(blockedDates, businessId) {
  return (blockedDates || []).filter((entry) =>
    availabilityAppliesToBusiness(normalizeBlockedEntry(entry).businessId, businessId)
  );
}

export function findBlockedEntryForDate(blockedDates, date, businessId) {
  return blocksForBusiness(blockedDates, businessId).find((entry) => isDateBlockedByEntry(entry, date)) || null;
}

export function isDateBlockedForBusiness(blockedDates, date, businessId) {
  return !!findBlockedEntryForDate(blockedDates, date, businessId);
}

export function blockedBusinessIdsOnDate(blockedDates, date, businesses = []) {
  const ids = [];
  const list = Array.isArray(businesses) && businesses.length
    ? businesses.map((row) => row.id)
    : [DJ_RAY_BUSINESS_ID, RENTALS_BUSINESS_ID];
  list.forEach((id) => {
    if (isDateBlockedForBusiness(blockedDates, date, id)) ids.push(id);
  });
  return ids;
}

export function calendarBlockState(blockedDates, date, activeId, businesses = []) {
  if (!isAllBusinesses(activeId)) {
    const entry = findBlockedEntryForDate(blockedDates, date, activeId);
    return {
      blocked: !!entry,
      partial: false,
      entry,
      blockedBusinessIds: entry ? [String(activeId)] : [],
    };
  }
  const blockedBusinessIds = blockedBusinessIdsOnDate(blockedDates, date, businesses);
  const known = (businesses || []).map((row) => row.id).filter(Boolean);
  const total = known.length || 2;
  const entry = findBlockedEntryForDate(blockedDates, date, ALL_BUSINESSES_ID);
  return {
    blocked: blockedBusinessIds.length > 0 && blockedBusinessIds.length >= total,
    partial: blockedBusinessIds.length > 0 && blockedBusinessIds.length < total,
    entry,
    blockedBusinessIds,
  };
}

export function normalizeDateOverride(override) {
  const src = override && typeof override === "object" ? override : {};
  return {
    ...src,
    date: ymd(src.date) || src.date || "",
    type: src.type === "custom" ? "custom" : (src.type || "unavailable"),
    hours: Array.isArray(src.hours) ? src.hours : [],
    note: src.note || "",
    businessId: normalizeAvailabilityBusinessId(src.businessId),
  };
}

export function overridesForBusiness(dateOverrides, businessId) {
  return (dateOverrides || [])
    .map(normalizeDateOverride)
    .filter((row) => row.date && availabilityAppliesToBusiness(row.businessId, businessId));
}

export function overrideForDate(dateOverrides, date, businessId) {
  const ds = dateFromValue(date);
  const rows = overridesForBusiness(dateOverrides, businessId).filter((row) => row.date === ds);
  if (!rows.length) return null;
  const specific = rows.find((row) => row.businessId !== BOTH_BUSINESSES_ID);
  return specific || rows[0];
}

export function settingsForBusiness(settings, businessId) {
  const base = settings && typeof settings === "object" ? settings : {};
  return {
    ...base,
    dateOverrides: overridesForBusiness(base.dateOverrides, businessId),
  };
}

export function recordBusinessIdOrDefault(record, fallback = DJ_RAY_BUSINESS_ID) {
  return recordBusinessId(record, fallback);
}

export function sameBusinessRecords(list, businessId, fallback = DJ_RAY_BUSINESS_ID) {
  const rows = Array.isArray(list) ? list : [];
  if (!businessId) return rows;
  return rows.filter((row) => recordBusinessIdOrDefault(row, fallback) === String(businessId));
}

export function eventsOnDateForBusiness(events, date, businessId) {
  const ds = dateFromValue(date);
  return sameBusinessRecords(events, businessId, DJ_RAY_BUSINESS_ID).filter((ev) => {
    if (!ev?.date || ev.status === "Cancelled") return false;
    return ymd(ev.date) === ds && ["Confirmed", "Pending"].includes(ev.status || "Confirmed");
  });
}

export function rentalsOnDateForBusiness(rentals, date, businessId) {
  const ds = dateFromValue(date);
  return sameBusinessRecords(rentals, businessId, RENTALS_BUSINESS_ID).filter((rental) => {
    if (!rental || rental.status === "Cancelled" || rental.status === "Returned") return false;
    const start = ymd(rental.startDate);
    if (!start) return false;
    const end = ymd(rental.endDate) || start;
    return start <= ds && ds <= end;
  });
}

export function meetingsOnDateForBusiness(meetings, date, businessId) {
  const ds = dateFromValue(date);
  return sameBusinessRecords(meetings, businessId, DJ_RAY_BUSINESS_ID).filter((meeting) => {
    if (!meeting?.date || meeting.status === "cancelled") return false;
    return ymd(meeting.date) === ds;
  });
}

export function sameBusinessDateConflicts({
  date,
  businessId,
  events = [],
  rentals = [],
  meetings = [],
  excludeEventId = null,
  excludeRentalId = null,
  excludeMeetingId = null,
} = {}) {
  const ds = dateFromValue(date);
  const biz = businessId || DJ_RAY_BUSINESS_ID;
  if (!ds) return [];
  const conflicts = [];
  eventsOnDateForBusiness(events, ds, biz).forEach((ev) => {
    if (excludeEventId != null && String(ev.id) === String(excludeEventId)) return;
    conflicts.push({ kind: "event", id: ev.id, label: ev.name || ev.client || "Event", businessId: recordBusinessIdOrDefault(ev) });
  });
  rentalsOnDateForBusiness(rentals, ds, biz).forEach((rental) => {
    if (excludeRentalId != null && String(rental.id) === String(excludeRentalId)) return;
    conflicts.push({
      kind: "rental",
      id: rental.id,
      label: rental.eventName || rental.name || rental.client || "Rental",
      businessId: recordBusinessIdOrDefault(rental, RENTALS_BUSINESS_ID),
    });
  });
  meetingsOnDateForBusiness(meetings, ds, biz).forEach((meeting) => {
    if (excludeMeetingId != null && String(meeting.id) === String(excludeMeetingId)) return;
    conflicts.push({
      kind: "meeting",
      id: meeting.id,
      label: meeting.meetingTypeTitle || meeting.title || meeting.clientName || "Meeting",
      businessId: recordBusinessIdOrDefault(meeting),
    });
  });
  return conflicts;
}

export function leadAvailabilityCheck({
  date,
  businessId,
  blockedDates = [],
  events = [],
  rentals = [],
  meetings = [],
} = {}) {
  const ds = dateFromValue(date);
  const biz = businessId || DJ_RAY_BUSINESS_ID;
  if (!ds) return { available: true, blocked: false, conflicts: [], reasons: [] };
  const blocked = isDateBlockedForBusiness(blockedDates, ds, biz);
  const conflicts = sameBusinessDateConflicts({ date: ds, businessId: biz, events, rentals, meetings });
  const reasons = [];
  if (blocked) reasons.push("This business is blocked on that date.");
  if (conflicts.length) reasons.push("This business already has a booking on that date.");
  return {
    available: !blocked && conflicts.length === 0,
    blocked,
    conflicts,
    reasons,
  };
}

export function publicUnavailableDates({
  blockedDates = [],
  dateOverrides = [],
  events = [],
  businessId = DJ_RAY_BUSINESS_ID,
} = {}) {
  const dates = new Set();
  (blockedDates || []).forEach((entry) => {
    const row = normalizeBlockedEntry(entry);
    if (!availabilityAppliesToBusiness(row.businessId, businessId)) return;
    if (!row.recurrence || row.recurrence === "none") {
      if (row.date) dates.add(row.date);
    }
  });
  overridesForBusiness(dateOverrides, businessId).forEach((row) => {
    if (row.type === "unavailable" && row.date) dates.add(row.date);
  });
  sameBusinessRecords(events, businessId, DJ_RAY_BUSINESS_ID).forEach((ev) => {
    if (ev?.date && ["Confirmed", "Pending"].includes(ev.status) && ymd(ev.date)) dates.add(ymd(ev.date));
  });
  return [...dates].sort();
}

export function isPublicDateUnavailable(date, payload = {}, businessId = DJ_RAY_BUSINESS_ID) {
  const ds = dateFromValue(date);
  if (!ds) return false;
  if (isDateBlockedForBusiness(payload.blockedDates, ds, businessId)) return true;
  const override = overrideForDate(payload.dateOverrides, ds, businessId);
  if (override?.type === "unavailable") return true;
  return eventsOnDateForBusiness(payload.events, ds, businessId).length > 0;
}

function stampAvailabilityBusiness(row, fallback = DJ_RAY_BUSINESS_ID) {
  if (typeof row === "string") return { date: row, businessId: fallback };
  if (!row || typeof row !== "object") return row;
  if (row.businessId) {
    const nextId = normalizeAvailabilityBusinessId(row.businessId, fallback);
    return nextId === row.businessId ? row : { ...row, businessId: nextId };
  }
  return { ...row, businessId: fallback };
}

export function migrateAvailabilityStore(store = {}) {
  const blockedDates = Array.isArray(store.blockedDates) ? store.blockedDates : [];
  const meetings = Array.isArray(store.meetings) ? store.meetings : [];
  const settings = store.meetingSettings && typeof store.meetingSettings === "object" ? store.meetingSettings : null;
  const already = store.availabilityMigration && Number(store.availabilityMigration.version) >= AVAILABILITY_MIGRATION_VERSION;

  let blockedChanged = false;
  const nextBlocked = blockedDates.map((row) => {
    const stamped = stampAvailabilityBusiness(row, DJ_RAY_BUSINESS_ID);
    if (stamped !== row) blockedChanged = true;
    return stamped;
  });

  let meetingsChanged = false;
  const nextMeetings = meetings.map((row) => {
    if (!row || typeof row !== "object" || row.businessId) return row;
    meetingsChanged = true;
    return { ...row, businessId: DJ_RAY_BUSINESS_ID };
  });

  let settingsChanged = false;
  let nextSettings = settings;
  if (settings) {
    const overrides = Array.isArray(settings.dateOverrides) ? settings.dateOverrides : [];
    const nextOverrides = overrides.map((row) => {
      const stamped = stampAvailabilityBusiness(row, DJ_RAY_BUSINESS_ID);
      if (stamped !== row) settingsChanged = true;
      return stamped;
    });
    if (settingsChanged) nextSettings = { ...settings, dateOverrides: nextOverrides };
  }

  const migration = {
    version: AVAILABILITY_MIGRATION_VERSION,
    migratedAt: already && store.availabilityMigration?.migratedAt
      ? store.availabilityMigration.migratedAt
      : new Date().toISOString(),
    defaultBusinessId: DJ_RAY_BUSINESS_ID,
  };

  return {
    changed: blockedChanged || meetingsChanged || settingsChanged || !already,
    blockedDates: blockedChanged ? nextBlocked : blockedDates,
    meetings: meetingsChanged ? nextMeetings : meetings,
    meetingSettings: settingsChanged ? nextSettings : settings,
    availabilityMigration: migration,
  };
}

export function businessLabelForAvailability(businessId, businesses = []) {
  const id = normalizeAvailabilityBusinessId(businessId);
  if (id === BOTH_BUSINESSES_ID) return "Both businesses";
  const match = (businesses || []).find((row) => String(row.id) === String(id));
  if (match?.name) return match.name;
  if (id === RENTALS_BUSINESS_ID) return "Rentals & Productions";
  return "DJ Ray Events";
}

export function businessColorForRecord(record, businesses = [], fallback = DJ_RAY_BUSINESS_ID) {
  const id = recordBusinessIdOrDefault(record, fallback);
  const match = (businesses || []).find((row) => String(row.id) === String(id));
  if (match?.brandColor) return match.brandColor;
  if (id === RENTALS_BUSINESS_ID) return "#2563EB";
  return "#3b82f6";
}
