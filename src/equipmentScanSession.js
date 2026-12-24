import { gearPackLists, idsInclude, withItemLoaded } from "./gearPack.js";
import { reservationsOnDate, todayYmd } from "./gearInventory.js";

export const SCAN_SESSION_KEY = "equipmentScanSession";
export const SCAN_SESSION_HOURS = 4;

export function makeScanSession({ eventId, mode, now = Date.now() } = {}) {
  return {
    eventId: String(eventId || ""),
    mode: mode === "toHome" ? "toHome" : "toEvent",
    startedAt: new Date(now).toISOString(),
    expiresAt: new Date(now + SCAN_SESSION_HOURS * 60 * 60 * 1000).toISOString(),
  };
}

export function scanSessionActive(session, now = Date.now()) {
  if (!session || !session.eventId || !session.expiresAt) return false;
  return new Date(session.expiresAt).getTime() > now;
}

export function eventHasGear(item, event) {
  if (!item || !event) return false;
  if ((item.assignedEventIds || []).some((id) => String(id) === String(event.id))) return true;
  return (event.gearIds || []).some((id) => String(id) === String(item.id));
}

export function evaluateScan({
  item,
  event,
  events = [],
  rentals = [],
  session,
  today = todayYmd(),
  now = Date.now(),
} = {}) {
  if (!scanSessionActive(session, now)) return { ok: false, code: "no_session", warnings: [] };
  if (!item) return { ok: false, code: "unknown_item", warnings: [] };
  if (!event) return { ok: false, code: "missing_event", warnings: [] };

  const lists = gearPackLists(event);
  const loadedIds = session.mode === "toHome" ? lists.toHome : lists.toEvent;
  const warnings = [];
  if (!eventHasGear(item, event)) warnings.push("not_on_list");
  if (idsInclude(loadedIds, item.id)) warnings.push("duplicate");

  const holds = reservationsOnDate(item, today, { events, rentals })
    .filter((row) => !(row.kind === "event" && String(row.id) === String(event.id)));
  if (holds.length) warnings.push("reserved_elsewhere");

  return {
    ok: true,
    code: warnings[0] || "ok",
    warnings,
    duplicate: warnings.includes("duplicate"),
    notOnList: warnings.includes("not_on_list"),
    reservedElsewhere: holds,
    alreadyLoaded: idsInclude(loadedIds, item.id),
  };
}

export function applyScanToEvent(event, equipmentId, mode, { addToList = false } = {}) {
  let next = event;
  if (addToList) {
    const gearIds = Array.isArray(event.gearIds) ? event.gearIds.slice() : [];
    if (!gearIds.some((id) => String(id) === String(equipmentId))) gearIds.push(equipmentId);
    next = { ...event, gearIds };
  }
  return withItemLoaded(next, equipmentId, mode === "toHome" ? "toHome" : "toEvent", true);
}

export function packProgress(event, equipment = [], mode = "toEvent") {
  const assigned = (equipment || []).filter((item) => eventHasGear(item, event));
  const lists = gearPackLists(event);
  const loadedIds = mode === "toHome" ? lists.toHome : lists.toEvent;
  const packed = assigned.filter((item) => idsInclude(loadedIds, item.id));
  const missing = assigned.filter((item) => !idsInclude(loadedIds, item.id));
  return {
    packed: packed.length,
    total: assigned.length,
    missing,
    packedItems: packed,
  };
}

