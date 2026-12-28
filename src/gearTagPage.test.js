import {
  currentAndNextReservation,
  findEquipmentForTag,
  flagItemForRepair,
  itemStatusSummary,
  markItemAvailable,
  markPackedOnEvent,
  markRentalReturned,
  packedState,
} from "./gearTagPage.js";

const assert = (cond, msg) => {
  if (!cond) throw new Error(msg);
};

const speaker = {
  id: 7,
  name: "QSC K12",
  quantity: 1,
  inventoryStatus: "available",
  assignedEventIds: [10],
};

const events = [
  { id: 10, name: "Wedding", date: "2026-06-12", status: "Confirmed", gearPack: { toEvent: [], toHome: [] } },
  { id: 11, name: "Next week", date: "2026-06-20", status: "Confirmed", gearIds: [7] },
];

const rentals = [
  {
    id: 20,
    eventName: "School dance",
    startDate: "2026-06-18",
    endDate: "2026-06-19",
    status: "Active",
    items: [{ equipmentId: 7, qty: 1 }],
  },
];

assert(findEquipmentForTag({ equipmentId: "7" }, [speaker])?.name === "QSC K12", "find gear by tag equipment id");
assert(findEquipmentForTag({ equipmentId: "" }, [speaker]) == null, "unassigned tag has no gear");

const onEventDay = currentAndNextReservation(speaker, { events, rentals }, "2026-06-12");
assert(onEventDay.current.length === 1 && onEventDay.current[0].label === "Wedding", "current reservation is today's event");
assert(onEventDay.next?.label === "School dance", "next reservation is the later rental");

const before = currentAndNextReservation(speaker, { events, rentals }, "2026-06-10");
assert(before.current.length === 0, "nothing current before the first date");
assert(before.next?.label === "Wedding", "next reservation is the upcoming event");

assert(itemStatusSummary(speaker, { events, rentals }, "2026-06-12").startsWith("Out"), "status says out on the event day");
assert(itemStatusSummary(speaker, { events, rentals }, "2026-06-10").includes("Wedding"), "status names the next booking");

const packed = markPackedOnEvent(events, 10, 7);
assert(packedState(speaker, { kind: "event", id: 10 }, packed).toEvent, "packed action checks the event pack list");

const repaired = flagItemForRepair(speaker);
assert(repaired.inventoryStatus === "repair" && repaired.condition === "Needs Repair", "repair flag updates inventory");
assert(repaired.conditionBeforeRepair === undefined || repaired.condition === "Needs Repair", "repair flag marks condition");
assert(markItemAvailable({ ...speaker, ...repaired, conditionBeforeRepair: "Excellent" }).condition === "Excellent", "available restores the previous condition");
assert(markItemAvailable(repaired).inventoryStatus === "available", "available action clears repair");
assert(markRentalReturned(rentals, 20)[0].status === "Returned", "returned action closes the rental");

console.log("gearTagPage tests passed");
