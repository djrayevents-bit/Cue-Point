/** Multi-business profiles, record ownership, branding, and the one-time JSON migration. */

export const DJ_RAY_BUSINESS_ID = "biz_dj_ray";
export const RENTALS_BUSINESS_ID = "biz_rentals";
export const ALL_BUSINESSES_ID = "all";
export const BUSINESSES_KEY = "businesses";
export const ACTIVE_BUSINESS_KEY = "activeBusinessId";
export const BUSINESS_MIGRATION_KEY = "businessMigration";
export const BUSINESS_MIGRATION_BACKUP_KEY = "businessMigrationBackup";
export const BUSINESS_MIGRATION_VERSION = 1;

export const DEFAULT_DJ_RAY_NAME = "DJ Ray Events";
export const DEFAULT_RENTALS_NAME = "Rentals & Productions";

const LEGACY_RENTALS_TAGS = new Set(["rentals", "rentals & productions", "rentals and productions"]);

export function newBusinessId() {
  return `biz_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export function emptyBusiness(overrides = {}) {
  return {
    id: overrides.id || newBusinessId(),
    name: "",
    logoPhoto: "",
    brandColor: "#6C4DF6",
    email: "",
    phone: "",
    documentBusinessName: "",
    documentAddress: "",
    paymentTerms: "Due on Receipt",
    website: "",
    venmo: "",
    instagram: "",
    kind: "custom",
    salesTaxEnabled: false,
    salesTaxRate: 7,
    salesTaxLabel: "Sales tax",
    ...overrides,
  };
}

export function defaultBusinesses(profile = {}) {
  const djName = String(profile.businessName || "").trim() || DEFAULT_DJ_RAY_NAME;
  return [
    emptyBusiness({
      id: DJ_RAY_BUSINESS_ID,
      name: djName,
      logoPhoto: profile.logoPhoto || "",
      brandColor: profile.brandColor || "#6C4DF6",
      email: profile.email || "",
      phone: profile.phone || "",
      documentBusinessName: djName,
      documentAddress: formatBusinessAddress(profile),
      paymentTerms: "Due on Receipt",
      website: profile.website || "",
      venmo: profile.venmo || "",
      instagram: profile.instagram || "",
      kind: "dj",
    }),
    emptyBusiness({
      id: RENTALS_BUSINESS_ID,
      name: DEFAULT_RENTALS_NAME,
      logoPhoto: "",
      brandColor: "#2563EB",
      email: profile.email || "",
      phone: profile.phone || "",
      documentBusinessName: DEFAULT_RENTALS_NAME,
      documentAddress: formatBusinessAddress(profile),
      paymentTerms: "Due on Receipt",
      website: "",
      venmo: profile.venmo || "",
      instagram: "",
      kind: "rentals",
    }),
  ];
}

export function formatBusinessAddress(profile = {}) {
  const street = profile.businessStreet || profile.homeStreet || profile.address || "";
  const city = profile.businessCity || profile.homeCity || profile.city || "";
  const state = profile.businessState || profile.homeState || profile.state || "";
  const zip = profile.businessZip || profile.homeZip || profile.zipCode || "";
  const cityLine = [city, state].filter(Boolean).join(", ");
  return [street, cityLine, zip].filter(Boolean).join(", ");
}

export function normalizeBusiness(row, fallback = {}) {
  const src = row && typeof row === "object" ? row : {};
  const name = String(src.name || fallback.name || "").trim();
  return emptyBusiness({
    ...fallback,
    ...src,
    id: String(src.id || fallback.id || newBusinessId()),
    name: name || fallback.name || "Business",
    logoPhoto: String(src.logoPhoto || src.logoUrl || fallback.logoPhoto || ""),
    brandColor: String(src.brandColor || fallback.brandColor || "#6C4DF6"),
    email: String(src.email || fallback.email || ""),
    phone: String(src.phone || fallback.phone || ""),
    documentBusinessName: String(src.documentBusinessName || name || fallback.documentBusinessName || ""),
    documentAddress: String(src.documentAddress || fallback.documentAddress || ""),
    paymentTerms: String(src.paymentTerms || fallback.paymentTerms || "Due on Receipt"),
    website: String(src.website || fallback.website || ""),
    venmo: String(src.venmo || fallback.venmo || ""),
    instagram: String(src.instagram || fallback.instagram || ""),
    kind: src.kind || fallback.kind || "custom",
    salesTaxEnabled: src.salesTaxEnabled === true,
    salesTaxRate: Number.isFinite(Number(src.salesTaxRate)) ? Number(src.salesTaxRate) : (fallback.salesTaxRate ?? 7),
    salesTaxLabel: String(src.salesTaxLabel || fallback.salesTaxLabel || "Sales tax"),
  });
}

export function ensureBusinessList(list, profile = {}) {
  const defaults = defaultBusinesses(profile);
  const incoming = Array.isArray(list) ? list.filter((row) => row && typeof row === "object") : [];
  const byId = new Map();
  defaults.forEach((row) => byId.set(row.id, row));
  incoming.forEach((row) => {
    const id = String(row.id || "");
    if (!id) return;
    const base = byId.get(id) || emptyBusiness({ id });
    byId.set(id, normalizeBusiness(row, base));
  });
  const dj = byId.get(DJ_RAY_BUSINESS_ID);
  if (dj) {
    const profileName = String(profile.businessName || "").trim();
    const staleName = !dj.name || dj.name === DEFAULT_DJ_RAY_NAME || dj.name === "Dev DJ" || dj.name === "DJ";
    if (profileName && staleName && dj.name !== profileName) {
      dj.name = profileName;
      if (!dj.documentBusinessName || dj.documentBusinessName === DEFAULT_DJ_RAY_NAME || dj.documentBusinessName === "Dev DJ") {
        dj.documentBusinessName = profileName;
      }
    }
    if (!dj.email && profile.email) dj.email = profile.email;
    if (!dj.phone && profile.phone) dj.phone = profile.phone;
    if (!dj.logoPhoto && profile.logoPhoto) dj.logoPhoto = profile.logoPhoto;
    if ((!dj.brandColor || dj.brandColor === "#6C4DF6") && profile.brandColor) dj.brandColor = profile.brandColor;
    if (!dj.documentAddress) dj.documentAddress = formatBusinessAddress(profile);
  }
  const ordered = [];
  const seen = new Set();
  [DJ_RAY_BUSINESS_ID, RENTALS_BUSINESS_ID, ...incoming.map((row) => String(row.id || "")), ...byId.keys()].forEach((id) => {
    if (!id || seen.has(id) || !byId.has(id)) return;
    seen.add(id);
    ordered.push(byId.get(id));
  });
  return ordered;
}

export function businessById(businesses, id) {
  const list = Array.isArray(businesses) ? businesses : [];
  return list.find((row) => String(row.id) === String(id)) || null;
}

export function recordBusinessId(record, fallback = DJ_RAY_BUSINESS_ID) {
  const raw = record?.businessId;
  if (raw != null && String(raw).trim()) return String(raw).trim();
  return fallback;
}

export function isAllBusinesses(activeId) {
  return !activeId || activeId === ALL_BUSINESSES_ID;
}

export function recordMatchesBusiness(record, activeId, fallback = DJ_RAY_BUSINESS_ID) {
  if (isAllBusinesses(activeId)) return true;
  return recordBusinessId(record, fallback) === String(activeId);
}

export function filterRecordsByBusiness(list, activeId, fallback = DJ_RAY_BUSINESS_ID) {
  const rows = Array.isArray(list) ? list : [];
  if (isAllBusinesses(activeId)) return rows;
  return rows.filter((row) => recordMatchesBusiness(row, activeId, fallback));
}

function recordKey(row) {
  if (!row || typeof row !== "object") return "";
  if (row.id != null && row.id !== "") return String(row.id);
  if (row.token != null && row.token !== "") return String(row.token);
  return "";
}

/**
 * If a write saved only the currently visible business slice, put back every
 * record the filter was hiding. Visible records still add, edit, delete, and reorder.
 */
export function mergeScopedBusinessWrite(prev, next, activeId, fallback = DJ_RAY_BUSINESS_ID, isVisible = null) {
  if (!Array.isArray(next)) return next;
  const full = Array.isArray(prev) ? prev : [];
  if (isAllBusinesses(activeId) || !full.length) return next;
  const nextIds = new Set(next.map(recordKey).filter(Boolean));
  const hidden = full.filter((row) => {
    const key = recordKey(row);
    if (key && nextIds.has(key)) return false;
    const visible = typeof isVisible === "function"
      ? isVisible(row)
      : recordMatchesBusiness(row, activeId, fallback);
    return !visible;
  });
  return hidden.length ? [...next, ...hidden] : next;
}

export function createBusinessIdForSelection(activeId, { rentals = false } = {}) {
  if (rentals) {
    if (!isAllBusinesses(activeId)) return String(activeId);
    return RENTALS_BUSINESS_ID;
  }
  if (!isAllBusinesses(activeId)) return String(activeId);
  return DJ_RAY_BUSINESS_ID;
}

export function mapGearTagToBusinessId(tag, businesses = []) {
  const raw = String(tag || "").trim();
  if (!raw) return "";
  const lower = raw.toLowerCase();
  const list = Array.isArray(businesses) ? businesses : [];
  const byName = list.find((row) => String(row.name || "").trim().toLowerCase() === lower);
  if (byName) return byName.id;
  if (lower === DEFAULT_DJ_RAY_NAME.toLowerCase() || lower === "dj ray") return DJ_RAY_BUSINESS_ID;
  if (LEGACY_RENTALS_TAGS.has(lower)) return RENTALS_BUSINESS_ID;
  const byId = list.find((row) => String(row.id) === raw);
  return byId ? byId.id : "";
}

export function gearTagLabel(item, businesses = []) {
  const tag = String(item?.businessTag || "").trim();
  const id = item?.businessId || mapGearTagToBusinessId(tag, businesses);
  const biz = businessById(businesses, id);
  if (biz?.name) return biz.name;
  return tag;
}

export function equipmentVisibleForBusiness(item, activeId, businesses = []) {
  if (isAllBusinesses(activeId)) return true;
  const tag = String(item?.businessTag || "").trim();
  const mapped = item?.businessId || mapGearTagToBusinessId(tag, businesses);
  if (!mapped && !tag) return true;
  return String(mapped) === String(activeId);
}

export function brandingProfileForBusiness(profile = {}, business) {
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
    venmo: business.venmo || base.venmo || "",
    instagram: business.instagram || (business.kind === "dj" ? base.instagram : "") || "",
    address: business.documentAddress || base.address || "",
    businessStreet: business.documentAddress || base.businessStreet || "",
    businessCity: business.documentAddress ? "" : (base.businessCity || ""),
    businessState: business.documentAddress ? "" : (base.businessState || ""),
    businessZip: business.documentAddress ? "" : (base.businessZip || ""),
    addressSource: business.documentAddress ? "business" : (base.addressSource || "business"),
    paymentTerms: business.paymentTerms || "Due on Receipt",
    businessId: business.id,
    salesTaxEnabled: business.salesTaxEnabled === true,
    salesTaxRate: Number(business.salesTaxRate) || 0,
    salesTaxLabel: business.salesTaxLabel || "Sales tax",
    documentBusinessName: business.documentBusinessName || name,
    documentAddress: business.documentAddress || "",
  };
}

export function brandingProfileForRecord(profile, businesses, record, extras = {}) {
  const lists = extras || {};
  let businessId = record?.businessId;
  if (!businessId && record?.eventId != null && Array.isArray(lists.events)) {
    const ev = lists.events.find((row) => String(row.id) === String(record.eventId) || String(row.id) === String(record.linkedEventId));
    businessId = ev?.businessId;
  }
  if (!businessId && record?.rentalId != null && Array.isArray(lists.rentals)) {
    const rental = lists.rentals.find((row) => String(row.id) === String(record.rentalId));
    businessId = rental?.businessId;
  }
  const biz = businessById(businesses, businessId || DJ_RAY_BUSINESS_ID) || businessById(businesses, DJ_RAY_BUSINESS_ID);
  return brandingProfileForBusiness(profile, biz);
}

export function stampRecordBusiness(record, businessId) {
  if (!record || typeof record !== "object") return record;
  if (record.businessId) return record;
  return { ...record, businessId };
}

export function stampListBusiness(list, resolveId) {
  if (!Array.isArray(list)) return { list, changed: false };
  let changed = false;
  const next = list.map((row) => {
    if (!row || typeof row !== "object") return row;
    if (row.businessId) return row;
    changed = true;
    const id = typeof resolveId === "function" ? resolveId(row) : resolveId;
    return { ...row, businessId: id || DJ_RAY_BUSINESS_ID };
  });
  return { list: changed ? next : list, changed };
}

function cloneJson(value) {
  try {
    return JSON.parse(JSON.stringify(value ?? null));
  } catch {
    return value ?? null;
  }
}

function stampEquipment(list, businesses) {
  if (!Array.isArray(list)) return { list, changed: false };
  let changed = false;
  const next = list.map((item) => {
    if (!item || typeof item !== "object") return item;
    const mapped = item.businessId || mapGearTagToBusinessId(item.businessTag, businesses);
    const label = mapped ? (businessById(businesses, mapped)?.name || item.businessTag || "") : (item.businessTag || "");
    if (item.businessId === mapped && (!mapped || item.businessTag === label || !label)) return item;
    if (!mapped && !item.businessTag && !item.businessId) return item;
    changed = true;
    return {
      ...item,
      businessId: mapped || item.businessId || "",
      businessTag: label || item.businessTag || "",
    };
  });
  return { list: changed ? next : list, changed };
}

/**
 * Non-destructive, idempotent migration of user_data JSON blobs.
 * Existing records without businessId become DJ Ray Events.
 * A backup copy is kept the first time anything is stamped.
 */
export function migrateBusinessStore(store = {}) {
  const profile = store.djProfile && typeof store.djProfile === "object" ? store.djProfile : {};
  const businesses = ensureBusinessList(store.businesses, profile);
  const already = store.businessMigration && Number(store.businessMigration.version) >= BUSINESS_MIGRATION_VERSION;

  const events = stampListBusiness(store.events, DJ_RAY_BUSINESS_ID);
  const clients = stampListBusiness(store.clients, DJ_RAY_BUSINESS_ID);
  const leads = stampListBusiness(store.leads, DJ_RAY_BUSINESS_ID);
  const rentals = stampListBusiness(store.rentals, RENTALS_BUSINESS_ID);
  const invoices = stampListBusiness(store.invoices, (row) => {
    const ev = (events.list || []).find((item) => String(item.id) === String(row.eventId) || String(item.id) === String(row.linkedEventId));
    if (ev?.businessId) return ev.businessId;
    const rental = (rentals.list || []).find((item) => String(item.id) === String(row.rentalId));
    if (rental?.businessId) return rental.businessId;
    return DJ_RAY_BUSINESS_ID;
  });
  const contracts = stampListBusiness(store.contracts, (row) => {
    const ev = (events.list || []).find((item) => String(item.id) === String(row.eventId) || String(item.id) === String(row.linkedEventId));
    if (ev?.businessId) return ev.businessId;
    const rental = (rentals.list || []).find((item) => String(item.id) === String(row.rentalId));
    if (rental?.businessId) return rental.businessId;
    return DJ_RAY_BUSINESS_ID;
  });
  const proposals = stampListBusiness(store.proposals, DJ_RAY_BUSINESS_ID);
  const equipment = stampEquipment(store.equipment, businesses);

  const recordsChanged = events.changed || clients.changed || leads.changed || invoices.changed
    || contracts.changed || proposals.changed || rentals.changed || equipment.changed;
  const businessesChanged = JSON.stringify(store.businesses || null) !== JSON.stringify(businesses);
  const needsBackup = recordsChanged && !store.businessMigrationBackup;

  const backup = needsBackup
    ? {
        savedAt: new Date().toISOString(),
        events: cloneJson(store.events || []),
        clients: cloneJson(store.clients || []),
        leads: cloneJson(store.leads || []),
        invoices: cloneJson(store.invoices || []),
        contracts: cloneJson(store.contracts || []),
        proposals: cloneJson(store.proposals || []),
        rentals: cloneJson(store.rentals || []),
        equipment: cloneJson(store.equipment || []),
      }
    : store.businessMigrationBackup || null;

  const migration = {
    version: BUSINESS_MIGRATION_VERSION,
    migratedAt: already && store.businessMigration?.migratedAt
      ? store.businessMigration.migratedAt
      : new Date().toISOString(),
    defaultBusinessId: DJ_RAY_BUSINESS_ID,
  };

  return {
    changed: recordsChanged || businessesChanged || !already || needsBackup,
    businesses,
    events: events.list,
    clients: clients.list,
    leads: leads.list,
    invoices: invoices.list,
    contracts: contracts.list,
    proposals: proposals.list,
    rentals: rentals.list,
    equipment: equipment.list,
    businessMigration: migration,
    businessMigrationBackup: backup,
  };
}

export function businessesFromStorage() {
  try {
    const raw = localStorage.getItem("cuepoint_businesses");
    const parsed = raw ? JSON.parse(raw) : null;
    const profile = JSON.parse(localStorage.getItem("cuepoint_djProfile") || "{}");
    return ensureBusinessList(parsed, profile);
  } catch {
    return defaultBusinesses({});
  }
}

export function activeBusinessIdFromStorage() {
  try {
    const raw = localStorage.getItem("cuepoint_activeBusinessId");
    const parsed = raw ? JSON.parse(raw) : ALL_BUSINESSES_ID;
    return parsed || ALL_BUSINESSES_ID;
  } catch {
    return ALL_BUSINESSES_ID;
  }
}
