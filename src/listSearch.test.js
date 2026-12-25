import {
  equipmentSearchFields,
  eventSearchFields,
  filterByQuery,
  invoiceSearchFields,
  matchesQuery,
  rentalMatchesStatusFilter,
  rentalSearchFields,
  rentalStatusBucket,
} from "./listSearch.js";

const assert = (cond, msg) => {
  if (!cond) throw new Error(msg);
};

assert(matchesQuery("", ["Anything"]), "empty query matches");
assert(matchesQuery("gold", ["Gold Package", "Wedding"]), "query is case-insensitive");
assert(!matchesQuery("silver", ["Gold Package"]), "non-matching query fails");

const events = [
  { name: "Chen Wedding", client: "Ava Chen", venue: "Grand Ballroom" },
  { name: "Office Party", client: "Northwind", venue: "HQ" },
];
assert(filterByQuery(events, "ballroom", eventSearchFields).length === 1, "event search hits venue");
assert(filterByQuery(events, "north", eventSearchFields)[0].name === "Office Party", "event search hits client");

const rentals = [
  { eventName: "Backyard PA", client: "Kim", status: "Draft", startDate: "2026-12-30", endDate: "2026-12-31" },
  { eventName: "Club Night", client: "Lee", status: "Active", startDate: "2026-12-24", endDate: "2026-12-26" },
  { eventName: "Returned kit", client: "Pat", status: "Returned", startDate: "2026-12-01", endDate: "2026-12-02" },
];
assert(filterByQuery(rentals, "lee", rentalSearchFields).length === 1, "rental search hits renter");
assert(rentalStatusBucket(rentals[0], "2026-12-25") === "Upcoming", "future rental is upcoming");
assert(rentalStatusBucket(rentals[1], "2026-12-25") === "Out", "in-range rental is out");
assert(rentalStatusBucket(rentals[2], "2026-12-25") === "Returned", "returned status wins");
assert(rentalMatchesStatusFilter(rentals[1], "Out", "2026-12-25"), "out filter keeps active rental");
assert(!rentalMatchesStatusFilter(rentals[0], "Out", "2026-12-25"), "out filter drops upcoming rental");

const gear = [
  { name: "QSC K12", category: "Speakers", notes: "Left cabinet", serial: "SN-22" },
  { name: "Shure SM58", category: "Microphones", notes: "", serial: "MIC-9" },
];
assert(filterByQuery(gear, "cabinet", equipmentSearchFields).length === 1, "equipment search hits notes");
assert(filterByQuery(gear, "mic-9", equipmentSearchFields)[0].name === "Shure SM58", "equipment search hits tag/serial");
assert(filterByQuery(gear, "speakers", equipmentSearchFields).length === 1, "equipment search hits category");

const invoices = [
  { id: "INV-100", client: "Ava Chen", event: "Chen Wedding", status: "Unpaid" },
  { id: "INV-200", client: "Kim", event: "Backyard PA", status: "Paid" },
];
assert(filterByQuery(invoices, "inv-100", invoiceSearchFields).length === 1, "invoice search hits number");
assert(filterByQuery(invoices, "unpaid", invoiceSearchFields)[0].client === "Ava Chen", "invoice search hits status");
assert(filterByQuery(invoices, "backyard", invoiceSearchFields)[0].id === "INV-200", "invoice search hits event/rental name");

console.log("listSearch tests passed");
