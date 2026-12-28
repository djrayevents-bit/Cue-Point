/** Server-side business branding overlay for client portals. No extra Vercel function. */

const DJ_RAY_BUSINESS_ID = "biz_dj_ray";
const RENTALS_BUSINESS_ID = "biz_rentals";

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
    businessId: business.id,
  };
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
  brandingProfileForBusiness,
  brandingProfileForRecord,
  businessById,
};
