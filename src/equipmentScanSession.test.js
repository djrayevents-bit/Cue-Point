import {
  applyScanToEvent,
  evaluateScan,
  makeScanSession,
  packProgress,
  scanSessionActive,
} from "./equipmentScanSession.js";

const assert = (cond, msg) => {
  if (!cond) throw new Error(msg);
};

const session = makeScanSession({ eventId: 10, mode: "toEvent", now: Date.parse("2026-06-12T12:00:00Z") });
assert(scanSessionActive(session, Date.parse("2026-06-12T13:00:00Z")), "session stays active for a few hours");
assert(!scanSessionActive(session, Date.parse("2026-06-12T17:00:00Z")), "session expires after a few hours");

const speaker = { id: 7, name: "QSC K12", assignedEventIds: [10] };
const cable = { id: 8, name: "XLR", assignedEventIds: [] };
const event = { id: 10, name: "Wedding", date: "2026-06-12", gearIds: [7], gearPack: { toEvent: [], toHome: [] } };
const other = { id: 11, name: "Other gig", date: "2026-06-12", gearIds: [8] };

const first = evaluateScan({ item: speaker, event, events: [event], rentals: [], session, today: "2026-06-12", now: Date.parse("2026-06-12T13:00:00Z") });
assert(first.ok && first.warnings.length === 0, "assigned item scans cleanly");

const packedEvent = applyScanToEvent(event, 7, "toEvent");
const dup = evaluateScan({ item: speaker, event: packedEvent, events: [packedEvent], rentals: [], session, today: "2026-06-12", now: Date.parse("2026-06-12T13:00:00Z") });
assert(dup.warnings.includes("duplicate"), "second scan of the same item is a duplicate");

const extra = evaluateScan({ item: cable, event, events: [event, other], rentals: [], session, today: "2026-06-12", now: Date.parse("2026-06-12T13:00:00Z") });
assert(extra.warnings.includes("not_on_list"), "item missing from the event list is flagged");
assert(extra.warnings.includes("reserved_elsewhere"), "item reserved on another event is flagged");

const added = applyScanToEvent(event, 8, "toEvent", { addToList: true });
assert(added.gearIds.map(String).includes("8"), "add anyway puts the item on the event");
assert(packProgress(added, [speaker, cable], "toEvent").packed === 1, "progress counts packed items");
assert(packProgress(event, [speaker], "toEvent").missing.length === 1, "missing list shows unpacked items");

const returned = applyScanToEvent(packedEvent, 7, "toHome");
assert(packProgress(returned, [speaker], "toHome").packed === 1, "load-in uses the return list");

console.log("equipmentScanSession tests passed");
