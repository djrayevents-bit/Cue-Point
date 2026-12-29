/** Server-side business branding overlay for client portals. No extra Vercel function. */

const DJ_RAY_BUSINESS_ID = "biz_dj_ray";
const RENTALS_BUSINESS_ID = "biz_rentals";
const BOTH_BUSINESSES_ID = "both";

function businessById(businesses, id) {
  const list = Array.isArray(businesses) ? businesses : [];
  return list.find((row) => row && String(row.id) === String(id)) || null;
}

function brandingProfileForBusiness(profile, business) {
  const base = profile && typeof profile === "object" ? profile : {};
  if (!business) return { ...base };
  const name = business.documentBusinessName || business.name || base.businessName || "";
  return {
    ...base,
    businessName: name,
    djName: business.kind === "dj" ? (base.djName || name) : (business.name || name),
    logoPhoto: business.logoPhoto || (business.kind === "dj" ? base.logoPhoto : "") || "",
    brandColor: business.brandColor || base.brandColor,
    email: business.email || base.email || "",
    phone: business.phone || base.phone || "",
    website: business.website || (business.kind === "dj" ? base.website : "") || "",
    address: business.documentAddress || base.address || "",
    paymentTerms: business.paymentTerms || "",
    venmo: business.venmo || base.venmo || "",
    instagram: business.instagram || (business.kind === "dj" ? base.instagram : "") || "",
    businessId: business.id,
    salesTaxEnabled: business.salesTaxEnabled === true,
    salesTaxRate: Number(business.salesTaxRate) || 0,
    salesTaxLabel: business.salesTaxLabel || "Sales tax",
  };
}

function ymd(value) {
  const s = String(value || "").slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : "";
}

function normalizeAvailabilityBusinessId(value) {
  const raw = String(value || "").trim();
  if (!raw) return DJ_RAY_BUSINESS_ID;
  if (raw === BOTH_BUSINESSES_ID || raw === "all") return BOTH_BUSINESSES_ID;
  return raw;
}

function availabilityAppliesToBusiness(recordBusinessId, businessId) {
  const owner = normalizeAvailabilityBusinessId(recordBusinessId);
  if (owner === BOTH_BUSINESSES_ID) return true;
  if (!businessId || businessId === "all") return true;
  return owner === String(businessId);
}

function normalizeBlockedEntry(entry) {
  if (typeof entry === "string") {
    return { date: ymd(entry) || entry, recurrence: "none", businessId: DJ_RAY_BUSINESS_ID };
  }
  const src = entry && typeof entry === "object" ? entry : {};
  return {
    ...src,
    date: ymd(src.date) || src.date || "",
    recurrence: src.recurrence || (src.recurring ? "annual" : "none"),
    businessId: normalizeAvailabilityBusinessId(src.businessId),
  };
}

function isDateBlockedByEntry(entry, date) {
  const row = normalizeBlockedEntry(entry);
  const ds = ymd(date);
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
      const days = row.weekDays && row.weekDays.length ? row.weekDays : [anchor.getDay()];
      return days.includes(target.getDay());
    }
    case "daily":
      return true;
    default:
      return false;
  }
}

function isDateBlockedForBusiness(blockedDates, date, businessId) {
  return (blockedDates || []).some((entry) => {
    const row = normalizeBlockedEntry(entry);
    return availabilityAppliesToBusiness(row.businessId, businessId) && isDateBlockedByEntry(row, date);
  });
}

function overridesForBusiness(dateOverrides, businessId) {
  return (dateOverrides || [])
    .filter((row) => row && row.date && availabilityAppliesToBusiness(row.businessId, businessId))
    .map((row) => ({ ...row, businessId: normalizeAvailabilityBusinessId(row.businessId) }));
}

function overrideForDate(dateOverrides, date, businessId) {
  const ds = ymd(date);
  const rows = overridesForBusiness(dateOverrides, businessId).filter((row) => ymd(row.date) === ds);
  if (!rows.length) return null;
  return rows.find((row) => row.businessId !== BOTH_BUSINESSES_ID) || rows[0];
}

function settingsForBusiness(settings, businessId) {
  const base = settings && typeof settings === "object" ? settings : {};
  return { ...base, dateOverrides: overridesForBusiness(base.dateOverrides, businessId) };
}

function recordBusinessId(record, fallback) {
  const raw = record && record.businessId;
  if (raw != null && String(raw).trim()) return String(raw).trim();
  return fallback;
}

function eventsForBusiness(events, businessId) {
  return (Array.isArray(events) ? events : []).filter(
    (ev) => recordBusinessId(ev, DJ_RAY_BUSINESS_ID) === String(businessId || DJ_RAY_BUSINESS_ID)
  );
}

function bookedEventDatesForBusiness(events, businessId) {
  return eventsForBusiness(events, businessId)
    .filter((e) => e && e.date && ["Confirmed", "Pending"].includes(e.status))
    .map((e) => ymd(e.date) || e.date);
}

function publicUnavailableDates({ blockedDates, dateOverrides, events, businessId }) {
  const biz = businessId || DJ_RAY_BUSINESS_ID;
  const dates = new Set();
  (blockedDates || []).forEach((entry) => {
    const row = normalizeBlockedEntry(entry);
    if (!availabilityAppliesToBusiness(row.businessId, biz)) return;
    if (!row.recurrence || row.recurrence === "none") {
      if (row.date) dates.add(row.date);
    }
  });
  overridesForBusiness(dateOverrides, biz).forEach((row) => {
    if (row.type === "unavailable" && row.date) dates.add(ymd(row.date) || row.date);
  });
  bookedEventDatesForBusiness(events, biz).forEach((ds) => dates.add(ds));
  return [...dates].sort();
}

function isPublicDateUnavailable(date, payload, businessId) {
  const ds = ymd(date);
  const biz = businessId || DJ_RAY_BUSINESS_ID;
  if (!ds) return false;
  if (isDateBlockedForBusiness(payload && payload.blockedDates, ds, biz)) return true;
  const override = overrideForDate(payload && payload.dateOverrides, ds, biz);
  if (override && override.type === "unavailable") return true;
  return bookedEventDatesForBusiness(payload && payload.events, biz).includes(ds);
}

function brandingProfileForRecord(profile, businesses, record, extras = {}) {
  let businessId = record && record.businessId;
  if (!businessId && record && record.eventId != null && Array.isArray(extras.events)) {
    const ev = extras.events.find((row) => String(row.id) === String(record.eventId) || String(row.id) === String(record.linkedEventId));
    businessId = ev && ev.businessId;
  }
  if (!businessId && record && record.rentalId != null && Array.isArray(extras.rentals)) {
    const rental = extras.rentals.find((row) => String(row.id) === String(record.rentalId));
    businessId = rental && rental.businessId;
  }
  const biz = businessById(businesses, businessId || DJ_RAY_BUSINESS_ID) || businessById(businesses, DJ_RAY_BUSINESS_ID);
  return brandingProfileForBusiness(profile, biz);
}

module.exports = {
  DJ_RAY_BUSINESS_ID,
  RENTALS_BUSINESS_ID,
  BOTH_BUSINESSES_ID,
  brandingProfileForBusiness,
  brandingProfileForRecord,
  businessById,
  bookedEventDatesForBusiness,
  eventsForBusiness,
  isDateBlockedForBusiness,
  isPublicDateUnavailable,
  overrideForDate,
  overridesForBusiness,
  publicUnavailableDates,
  settingsForBusiness,
};
