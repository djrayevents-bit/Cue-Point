/** Inventory helpers for gear reservations, date availability, and overbook warnings. */

export const INVENTORY_STATUSES = [
  { id: "available", label: "Available" },
  { id: "repair", label: "Out for repair" },
  { id: "retired", label: "Retired" },
];

export const DEFAULT_GEAR_BUSINESSES = ["DJ Ray Events", "Rentals"];

export function ymd(value) {
  const s = String(value || "").slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : "";
}

export function addDaysYmd(date, days) {
  const start = ymd(date);
  if (!start) return "";
  const [year, month, day] = start.split("-").map(Number);
  const next = new Date(year, month - 1, day + Number(days || 0));
  const yy = next.getFullYear();
  const mm = String(next.getMonth() + 1).padStart(2, "0");
  const dd = String(next.getDate()).padStart(2, "0");
  return `${yy}-${mm}-${dd}`;
}

export function todayYmd() {
  const now = new Date();
  const yy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, "0");
  const dd = String(now.getDate()).padStart(2, "0");
  return `${yy}-${mm}-${dd}`;
}

export function inventoryStatus(item) {
  const raw = String(item?.inventoryStatus || "").trim().toLowerCase().replace(/\s+/g, "_");
  if (raw === "retired") return "retired";
  if (raw === "repair" || raw === "out_for_repair") return "repair";
  if (item?.condition === "Needs Repair") return "repair";
  return "available";
}

/** Clear a repair and put the item back in service. */
export function markRepairReturned(item) {
  const restored = item?.conditionBeforeRepair
    || (item?.condition === "Needs Repair" ? "Good" : (item?.condition || "Good"));
  return {
    ...item,
    inventoryStatus: "available",
    condition: restored === "Needs Repair" ? "Good" : restored,
    conditionBeforeRepair: "",
    repairStatus: "Returned",
    repairQty: 0,
  };
}

export function inventoryStatusLabel(item) {
  const status = inventoryStatus(item);
  return INVENTORY_STATUSES.find((row) => row.id === status)?.label || "Available";
}

export function ownedQty(item) {
  return Math.max(0, Number(item?.quantity) || 1);
}

export function usableQty(item) {
  const owned = ownedQty(item);
  const status = inventoryStatus(item);
  if (status === "retired") return 0;
  if (status === "repair") {
    const repairQty = Math.min(owned, Math.max(1, Number(item?.repairQty) || 1));
    return Math.max(0, owned - repairQty);
  }
  return owned;
}

export function datesOverlap(aStart, aEnd, bStart, bEnd) {
  const aS = ymd(aStart);
  const bS = ymd(bStart);
  if (!aS || !bS) return false;
  const aE = ymd(aEnd) || aS;
  const bE = ymd(bEnd) || bS;
  return aS <= bE && bS <= aE;
}

export function eventOccupiesDate(ev, date) {
  if (!ev || ev.status === "Cancelled") return false;
  const start = ymd(ev.date);
  if (!start) return false;
  return datesOverlap(start, ymd(ev.endDate) || start, date, date);
}

export function rentalOccupiesDate(rental, date) {
  if (!rental) return false;
  if (rental.status === "Cancelled" || rental.status === "Returned") return false;
  const start = ymd(rental.startDate);
  if (!start) return false;
  return datesOverlap(start, ymd(rental.endDate) || start, date, date);
}

export function eventReservedQty(item, eventId) {
  if (!item || eventId == null) return 0;
  const details = item.eventDetails || {};
  const key = Object.keys(details).find((row) => String(row) === String(eventId));
  if (key != null && details[key]?.qty != null && details[key]?.qty !== "") {
    return Math.max(1, Number(details[key].qty) || 1);
  }
  if ((item.assignedEventIds || []).some((id) => String(id) === String(eventId))) return 1;
  return 0;
}

function eventHasGear(item, ev) {
  if ((item.assignedEventIds || []).some((id) => String(id) === String(ev.id))) return true;
  return (ev.gearIds || []).some((id) => String(id) === String(item.id));
}

export function reservedOnDate(item, date, {
  events = [],
  rentals = [],
  excludeEventId = null,
  excludeRentalId = null,
} = {}) {
  const day = ymd(date);
  if (!day || !item) return 0;
  let reserved = 0;
  (events || []).forEach((ev) => {
    if (excludeEventId != null && String(ev.id) === String(excludeEventId)) return;
    if (!eventOccupiesDate(ev, day)) return;
    if (!eventHasGear(item, ev)) return;
    reserved += eventReservedQty(item, ev.id) || 1;
  });
  (rentals || []).forEach((rental) => {
    if (excludeRentalId != null && String(rental.id) === String(excludeRentalId)) return;
    if (!rentalOccupiesDate(rental, day)) return;
    (rental.items || []).forEach((row) => {
      if (String(row.equipmentId) === String(item.id)) {
        reserved += Math.max(1, Number(row.qty) || 1);
      }
    });
  });
  return reserved;
}

export function availabilityOnDate(item, date, ctx = {}) {
  const usable = usableQty(item);
  const reserved = reservedOnDate(item, date, ctx);
  const free = usable - reserved;
  return {
    owned: ownedQty(item),
    usable,
    reserved,
    free,
    overbooked: reserved > usable,
    date: ymd(date),
  };
}

export function minAvailabilityInRange(item, start, end, ctx = {}) {
  const from = ymd(start);
  const to = ymd(end) || from;
  if (!from) {
    return { owned: ownedQty(item), usable: usableQty(item), reserved: 0, free: usableQty(item), overbooked: false, date: "" };
  }
  let worst = null;
  let cursor = from;
  let guard = 0;
  while (cursor && cursor <= to && guard < 370) {
    const snap = availabilityOnDate(item, cursor, ctx);
    if (!worst || snap.free < worst.free) worst = snap;
    cursor = addDaysYmd(cursor, 1);
    guard += 1;
  }
  return worst || availabilityOnDate(item, from, ctx);
}

export function overbookMessage(item, qty, free) {
  const need = Math.max(1, Number(qty) || 1);
  const status = inventoryStatus(item);
  if (status === "retired") return `${item?.name || "This item"} is retired and should not be reserved.`;
  if (need > Math.max(0, free)) {
    const freeLabel = Math.max(0, free);
    return `Overbooked: ${need} reserved, ${freeLabel} free.`;
  }
  if (status === "repair" && usableQty(item) === 0) {
    return `${item?.name || "This item"} is out for repair.`;
  }
  return "";
}

export function reservationsOnDate(item, date, { events = [], rentals = [] } = {}) {
  const day = ymd(date);
  const rows = [];
  if (!day || !item) return rows;
  (events || []).forEach((ev) => {
    if (!eventOccupiesDate(ev, day) || !eventHasGear(item, ev)) return;
    rows.push({
      kind: "event",
      id: ev.id,
      label: ev.name || ev.client || "Event",
      qty: eventReservedQty(item, ev.id) || 1,
      date: ymd(ev.date),
    });
  });
  (rentals || []).forEach((rental) => {
    if (!rentalOccupiesDate(rental, day)) return;
    (rental.items || []).forEach((row) => {
      if (String(row.equipmentId) !== String(item.id)) return;
      rows.push({
        kind: "rental",
        id: rental.id,
        label: rental.eventName || rental.name || rental.client || "Rental",
        qty: Math.max(1, Number(row.qty) || 1),
        date: ymd(rental.startDate),
      });
    });
  });
  return rows;
}

export function businessTag(item) {
  return String(item?.businessTag || "").trim();
}
