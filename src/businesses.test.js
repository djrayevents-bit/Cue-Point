import {
  ALL_BUSINESSES_ID,
  DJ_RAY_BUSINESS_ID,
  RENTALS_BUSINESS_ID,
  brandingProfileForRecord,
  createBusinessIdForSelection,
  defaultBusinesses,
  ensureBusinessList,
  equipmentVisibleForBusiness,
  filterRecordsByBusiness,
  mapGearTagToBusinessId,
  mergeScopedBusinessWrite,
  migrateBusinessStore,
} from "./businesses.js";

const assert = (cond, msg) => {
  if (!cond) throw new Error(msg);
};

const profile = {
  businessName: "DJ Ray Events",
  email: "djrayevents@gmail.com",
  phone: "555-0100",
  brandColor: "#6C4DF6",
  logoPhoto: "logo-dj",
  businessStreet: "1 Main",
  businessCity: "Austin",
  businessState: "TX",
  businessZip: "78701",
};

const first = migrateBusinessStore({
  djProfile: profile,
  events: [{ id: 1, name: "Wedding" }],
  clients: [{ id: 2, name: "Ada" }],
  leads: [{ id: 3, name: "Lead" }],
  invoices: [{ id: "INV-1", eventId: 1 }],
  contracts: [{ id: "C-1", eventId: 1 }],
  proposals: [{ id: 4, name: "Quote" }],
  rentals: [{ id: 5, eventName: "School dance" }],
  equipment: [
    { id: 9, name: "K12", businessTag: "DJ Ray Events" },
    { id: 10, name: "Sub", businessTag: "Rentals" },
    { id: 11, name: "Cable" },
  ],
});

assert(first.changed, "first migration reports a change");
assert(first.events[0].businessId === DJ_RAY_BUSINESS_ID, "existing events default to DJ Ray Events");
assert(first.clients[0].businessId === DJ_RAY_BUSINESS_ID, "existing clients default to DJ Ray Events");
assert(first.leads[0].businessId === DJ_RAY_BUSINESS_ID, "existing leads default to DJ Ray Events");
assert(first.invoices[0].businessId === DJ_RAY_BUSINESS_ID, "invoices inherit the event business");
assert(first.contracts[0].businessId === DJ_RAY_BUSINESS_ID, "contracts inherit the event business");
assert(first.proposals[0].businessId === DJ_RAY_BUSINESS_ID, "quotes default to DJ Ray Events");
assert(first.rentals[0].businessId === RENTALS_BUSINESS_ID, "existing rentals map to the rentals company");
assert(first.equipment[0].businessId === DJ_RAY_BUSINESS_ID, "DJ Ray gear tag maps to DJ Ray");
assert(first.equipment[1].businessId === RENTALS_BUSINESS_ID, "Rentals gear tag maps to the rentals company");
assert(!first.equipment[2].businessId, "untagged gear stays shareable");
assert(first.businessMigrationBackup.events[0].name === "Wedding", "backup keeps the original event");
assert(first.businessMigrationBackup.events[0].businessId == null, "backup is the pre-migration copy");
assert(first.businesses.some((row) => row.id === DJ_RAY_BUSINESS_ID), "DJ Ray profile is created");
assert(first.businesses.some((row) => row.name === "Rentals & Productions"), "rentals placeholder is created");

const second = migrateBusinessStore({
  djProfile: profile,
  businesses: first.businesses,
  events: first.events,
  clients: first.clients,
  leads: first.leads,
  invoices: first.invoices,
  contracts: first.contracts,
  proposals: first.proposals,
  rentals: first.rentals,
  equipment: first.equipment,
  businessMigration: first.businessMigration,
  businessMigrationBackup: first.businessMigrationBackup,
});

assert(second.events[0].businessId === DJ_RAY_BUSINESS_ID, "second run keeps DJ Ray ownership");
assert(second.businessMigrationBackup.savedAt === first.businessMigrationBackup.savedAt, "backup is not overwritten");
assert(second.events[0].name === "Wedding", "migration does not drop event fields");

const kept = migrateBusinessStore({
  djProfile: profile,
  businesses: first.businesses,
  events: [{ id: 1, name: "Wedding", businessId: RENTALS_BUSINESS_ID, notes: "keep me" }],
  businessMigration: first.businessMigration,
  businessMigrationBackup: first.businessMigrationBackup,
});
assert(kept.events[0].businessId === RENTALS_BUSINESS_ID, "already tagged records are left alone");
assert(kept.events[0].notes === "keep me", "existing fields survive a later pass");

assert(filterRecordsByBusiness(first.events, ALL_BUSINESSES_ID).length === 1, "all businesses shows every event");
assert(filterRecordsByBusiness(first.events, RENTALS_BUSINESS_ID).length === 0, "rentals filter hides DJ Ray events");
assert(createBusinessIdForSelection(ALL_BUSINESSES_ID) === DJ_RAY_BUSINESS_ID, "new DJ work defaults to DJ Ray");
assert(createBusinessIdForSelection(ALL_BUSINESSES_ID, { rentals: true }) === RENTALS_BUSINESS_ID, "new rentals default to the rentals company");
assert(createBusinessIdForSelection(RENTALS_BUSINESS_ID) === RENTALS_BUSINESS_ID, "selected business is used for new records");

const renamed = ensureBusinessList([
  { id: RENTALS_BUSINESS_ID, name: "Ray & Partner Productions" },
], profile);
assert(mapGearTagToBusinessId("Rentals", renamed) === RENTALS_BUSINESS_ID, "legacy Rentals tag still maps after rename");
assert(mapGearTagToBusinessId("Ray & Partner Productions", renamed) === RENTALS_BUSINESS_ID, "renamed company matches its gear tag");
assert(equipmentVisibleForBusiness({ businessTag: "" }, RENTALS_BUSINESS_ID, renamed), "shared gear stays visible");
assert(!equipmentVisibleForBusiness({ businessTag: "DJ Ray Events" }, RENTALS_BUSINESS_ID, renamed), "DJ Ray tagged gear hides under rentals");
assert(equipmentVisibleForBusiness({ businessTag: "Rentals" }, RENTALS_BUSINESS_ID, renamed), "rentals tagged gear shows for that company");

const branded = brandingProfileForRecord(profile, first.businesses, { businessId: RENTALS_BUSINESS_ID });
assert(branded.businessName === "Rentals & Productions", "client documents use the record business name");
assert(branded.brandColor === "#2563EB", "client documents use the record brand color");

const defaults = defaultBusinesses(profile);
assert(defaults[0].documentAddress.includes("Austin"), "DJ Ray documents pick up the existing business address");

const stale = ensureBusinessList([
  { id: DJ_RAY_BUSINESS_ID, name: "Dev DJ", documentBusinessName: "Dev DJ" },
], profile);
assert(stale[0].name === "DJ Ray Events", "placeholder DJ Ray name picks up the saved profile name");

const bothEvents = [
  { id: 1, name: "DJ Wedding", businessId: DJ_RAY_BUSINESS_ID },
  { id: 2, name: "Rentals Gala", businessId: RENTALS_BUSINESS_ID },
];
const editedVisibleEvents = [{ id: 1, name: "DJ Wedding updated", businessId: DJ_RAY_BUSINESS_ID }];
const mergedEvents = mergeScopedBusinessWrite(bothEvents, editedVisibleEvents, DJ_RAY_BUSINESS_ID);
assert(mergedEvents.some((row) => row.id === 2 && row.name === "Rentals Gala"), "editing a DJ event keeps the rentals event");
assert(mergedEvents.some((row) => row.id === 1 && row.name === "DJ Wedding updated"), "editing a DJ event saves the visible change");
const deletedVisibleEvents = mergeScopedBusinessWrite(bothEvents, [], DJ_RAY_BUSINESS_ID);
assert(deletedVisibleEvents.length === 1 && deletedVisibleEvents[0].id === 2, "deleting the visible DJ event keeps the hidden rentals event");

const bothClients = [
  { id: 10, name: "Ada", businessId: DJ_RAY_BUSINESS_ID },
  { id: 11, name: "Bo", businessId: RENTALS_BUSINESS_ID },
];
const mergedClients = mergeScopedBusinessWrite(
  bothClients,
  [{ id: 11, name: "Bo updated", businessId: RENTALS_BUSINESS_ID }],
  RENTALS_BUSINESS_ID,
);
assert(mergedClients.some((row) => row.id === 10 && row.name === "Ada"), "editing a rentals client keeps the DJ client");
assert(mergedClients.some((row) => row.id === 11 && row.name === "Bo updated"), "editing a rentals client saves the visible change");

const bothInvoices = [
  { id: "INV-1", amount: 100, businessId: DJ_RAY_BUSINESS_ID },
  { id: "INV-2", amount: 200, businessId: RENTALS_BUSINESS_ID },
];
const paidVisible = mergeScopedBusinessWrite(
  bothInvoices,
  [{ id: "INV-1", amount: 100, paid: 100, businessId: DJ_RAY_BUSINESS_ID }],
  DJ_RAY_BUSINESS_ID,
);
assert(paidVisible.some((row) => row.id === "INV-2" && row.amount === 200), "recording a DJ payment keeps the rentals invoice");
assert(paidVisible.some((row) => row.id === "INV-1" && row.paid === 100), "recording a DJ payment saves the visible invoice");
const allWrite = mergeScopedBusinessWrite(bothInvoices, [{ id: "INV-1", amount: 100, businessId: DJ_RAY_BUSINESS_ID }], ALL_BUSINESSES_ID);
assert(allWrite.length === 1, "All businesses writes are left as the caller saved them");

console.log("businesses tests passed");
