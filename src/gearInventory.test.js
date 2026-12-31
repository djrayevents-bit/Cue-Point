import {
  availabilityOnDate,
  inventoryStatus,
  markRepairReturned,
  minAvailabilityInRange,
  overbookMessage,
  reservedOnDate,
  usableQty,
} from "./gearInventory.js";

const assert = (cond, msg) => {
  if (!cond) throw new Error(msg);
};

const speaker = {
  id: 1,
  name: "QSC K12",
  quantity: 4,
  inventoryStatus: "available",
  assignedEventIds: [10],
  eventDetails: { 10: { qty: 2 } },
};

const events = [
  { id: 10, name: "Wedding", date: "2026-06-12", status: "Confirmed" },
  { id: 11, name: "Other day", date: "2026-06-13", status: "Confirmed", gearIds: [1] },
];

const rentals = [
  {
    id: 20,
    eventName: "School dance",
    startDate: "2026-06-12",
    endDate: "2026-06-13",
    status: "Draft",
    items: [{ equipmentId: 1, qty: 1 }],
  },
  {
    id: 21,
    eventName: "Returned rental",
    startDate: "2026-06-12",
    endDate: "2026-06-12",
    status: "Returned",
    items: [{ equipmentId: 1, qty: 4 }],
  },
];

assert(usableQty(speaker) === 4, "available items keep owned qty");
assert(inventoryStatus({ condition: "Needs Repair" }) === "repair", "legacy repair condition maps to repair");
assert(usableQty({ quantity: 4, inventoryStatus: "repair", repairQty: 1 }) === 3, "repair qty is held back");
{
  const returned = markRepairReturned({
    quantity: 2,
    inventoryStatus: "repair",
    condition: "Needs Repair",
    conditionBeforeRepair: "Excellent",
    repairStatus: "Out for repair",
    repairQty: 2,
  });
  assert(returned.inventoryStatus === "available", "returned repair is available again");
  assert(returned.condition === "Excellent", "returned repair restores the previous condition");
  assert(inventoryStatus(returned) === "available", "returned NFC or out-for-repair item is no longer in repair");
  assert(usableQty(returned) === 2, "returned item is usable again");
}
assert(usableQty({ quantity: 4, inventoryStatus: "retired" }) === 0, "retired items have no usable qty");

assert(reservedOnDate(speaker, "2026-06-12", { events, rentals }) === 3, "event qty plus rental qty on the same day");
assert(reservedOnDate(speaker, "2026-06-13", { events, rentals }) === 2, "next-day event plus overlapping rental");
assert(reservedOnDate(speaker, "2026-06-12", { events, rentals, excludeEventId: 10 }) === 1, "exclude current event");
assert(availabilityOnDate(speaker, "2026-06-12", { events, rentals }).free === 1, "free units on the event date");
assert(availabilityOnDate({ ...speaker, quantity: 2 }, "2026-06-12", { events, rentals }).overbooked, "overbook when reserved exceeds usable");
assert(minAvailabilityInRange(speaker, "2026-06-12", "2026-06-13", { events, rentals }).free === 1, "range uses the tightest day");
assert(overbookMessage(speaker, 4, 1).includes("Overbooked"), "warning text when overbooked");
assert(!overbookMessage(speaker, 1, 1), "no warning when the reservation fits");

console.log("gearInventory tests passed");
