/** Helpers for the gear item page opened by an NFC tap or QR scan. */

import {
  addDaysYmd,
  inventoryStatus,
  reservationsOnDate,
  todayYmd,
  ymd,
} from "./gearInventory.js";
import { gearPackLists, idsInclude, withItemLoaded } from "./gearPack.js";

export function findEquipmentForTag(tag, equipment = []) {
  const equipmentId = String(tag?.equipmentId || "").trim();
  if (!equipmentId) return null;
  return (equipment || []).find((item) => String(item.id) === equipmentId) || null;
}

function upcomingReservations(item, { events = [], rentals = [] } = {}, today = todayYmd()) {
  const rows = [];
  (events || []).forEach((ev) => {
    if (!ev || ev.status === "Cancelled") return;
    const start = ymd(ev.date);
    if (!start || start < today) return;
    const assigned = (item.assignedEventIds || []).some((id) => String(id) === String(ev.id))
      || (ev.gearIds || []).some((id) => String(id) === String(item.id));
    if (!assigned) return;
    rows.push({
      kind: "event",
      id: ev.id,
      label: ev.name || ev.client || "Event",
      qty: 1,
      date: start,
      endDate: ymd(ev.endDate) || start,
    });
  });
  (rentals || []).forEach((rental) => {
    if (!rental || rental.status === "Cancelled" || rental.status === "Returned") return;
    const start = ymd(rental.startDate);
    if (!start) return;
    const end = ymd(rental.endDate) || start;
    if (end < today) return;
    (rental.items || []).forEach((row) => {
      if (String(row.equipmentId) !== String(item.id)) return;
      rows.push({
        kind: "rental",
        id: rental.id,
        label: rental.eventName || rental.name || rental.client || "Rental",
        qty: Math.max(1, Number(row.qty) || 1),
        date: start,
        endDate: end,
        status: rental.status || "Draft",
      });
    });
  });
  return rows.sort((a, b) => a.date.localeCompare(b.date) || String(a.label).localeCompare(String(b.label)));
}

export function currentAndNextReservation(item, ctx = {}, today = todayYmd()) {
  if (!item) return { current: [], next: null, upcoming: [] };
  const current = reservationsOnDate(item, today, ctx);
  const upcoming = upcomingReservations(item, ctx, today);
  const next = upcoming.find((row) => row.date > today) || upcoming.find((row) => row.date === today) || null;
  return { current, next: current.length ? (upcoming.find((row) => row.date > today) || null) : next, upcoming };
}

export function packedState(item, reservation, events = []) {
  if (!item || !reservation || reservation.kind !== "event") return null;
  const ev = (events || []).find((row) => String(row.id) === String(reservation.id));
  if (!ev) return { toEvent: false, toHome: false };
  const lists = gearPackLists(ev);
  return {
    toEvent: idsInclude(lists.toEvent, item.id),
    toHome: idsInclude(lists.toHome, item.id),
  };
}

export function markPackedOnEvent(events, eventId, equipmentId) {
  return (events || []).map((ev) => (
    String(ev.id) === String(eventId) ? withItemLoaded(ev, equipmentId, "toEvent", true) : ev
  ));
}

export function markReturnedOnEvent(events, eventId, equipmentId) {
  return (events || []).map((ev) => (
    String(ev.id) === String(eventId) ? withItemLoaded(ev, equipmentId, "toHome", true) : ev
  ));
}

export function markRentalReturned(rentals, rentalId) {
  return (rentals || []).map((rental) => (
    String(rental.id) === String(rentalId) ? { ...rental, status: "Returned" } : rental
  ));
}

export function flagItemForRepair(item) {
  const current = item?.condition && item.condition !== "Needs Repair" ? item.condition : (item?.conditionBeforeRepair || "Good");
  return {
    ...item,
    inventoryStatus: "repair",
    conditionBeforeRepair: current,
    condition: "Needs Repair",
    repairQty: Math.max(1, Number(item?.repairQty) || 1),
    repairStatus: item?.repairStatus || "Needs repair",
  };
}

export function markItemAvailable(item) {
  const restored = item?.conditionBeforeRepair || (item?.condition === "Needs Repair" ? "Good" : (item?.condition || "Good"));
  return {
    ...item,
    inventoryStatus: "available",
    condition: restored,
    conditionBeforeRepair: "",
    repairStatus: "",
    repairQty: "",
  };
}

export function itemStatusSummary(item, ctx = {}, today = todayYmd()) {
  const status = inventoryStatus(item);
  const { current, next } = currentAndNextReservation(item, ctx, today);
  if (status === "retired") return "Retired";
  if (status === "repair") return "Out for repair";
  if (current.length) return `Out · ${current.map((row) => row.label).join(", ")}`;
  if (next) return `Available · next ${next.label} on ${next.date}`;
  return "Available";
}

export function nextDateHint(today = todayYmd()) {
  return addDaysYmd(today, 1);
}
