import {
  applyCrewSheetVisibility,
  crewPayloadContainsLocked,
  resolveCrewVisibility,
} from "./crewVisibility.js";
import { buildCrewSheetModel } from "./crewCore.js";
import { buildCrewSheetPdfBytes } from "./crewPdf.js";

const assert = (cond, msg) => {
  if (!cond) throw new Error(msg);
};

const staffMember = { id: 1, name: "Alex Rivera", role: "DJ", rate: 250 };
const other = { id: 2, name: "Sam Chen", role: "Assistant", phone: "4015550199", rate: 180 };
const event = {
  id: 12,
  name: "Garden Wedding",
  date: "2026-07-04",
  venue: "Rose Hall",
  venueFull: { name: "Rose Hall", address: "1 Main St", parkingNotes: "Lot B", loadIn: "Side door" },
  assignedStaffIds: [1, 2],
  clientEmail: "ada.secret@example.com",
  clientPhone: "4015550000",
  notes: "INTERNAL_EVENT_NOTE_DO_NOT_SHARE",
  totalFee: 4500,
  cost: 800,
  profit: 3700,
  dressCode: "All black",
  music: { mustPlay: "September" },
  crewNote: "Meet at the side door",
};

{
  const vis = resolveCrewVisibility({
    globalVisibility: { venueAddress: false, ownPay: false, musicNotes: false },
    staffMember,
    jobSettings: {},
  });
  const model = applyCrewSheetVisibility(buildCrewSheetModel({
    kind: "event",
    job: event,
    staffMember,
    staff: [staffMember, other],
    payroll: [{ staffId: 1, eventId: 12, amount: 250 }, { staffId: 2, eventId: 12, amount: 180 }],
    settings: {},
    profile: { djName: "Ray", phone: "4015550111" },
  }), vis);
  assert(!model.venueAddress, "toggled-off venue address is stripped");
  assert(!model.mapLink, "toggled-off maps link is stripped");
  assert(model.ownPay == null, "own pay stays off by default");
  assert(!model.musicNotes, "toggled-off music notes are stripped");
  const leaks = crewPayloadContainsLocked(model, [
    "ada.secret@example.com",
    "4015550000",
    "INTERNAL_EVENT_NOTE_DO_NOT_SHARE",
    "4500",
    "3700",
    "180",
  ]);
  assert(leaks.length === 0, `locked fields leaked: ${leaks.join(", ")}`);
}

{
  const { model } = await buildCrewSheetPdfBytes({
    kind: "event",
    job: event,
    staffMember,
    staff: [staffMember, other],
    settings: {},
    crewVisibility: { venueAddress: false, parkingLoadIn: false, ownPay: false },
    profile: { businessName: "DJ Ray Events", brandColor: "#6C4DF6" },
    payroll: [{ staffId: 2, eventId: 12, amount: 180 }],
  });
  const hay = JSON.stringify(model);
  assert(!hay.includes("1 Main St"), "PDF model omits toggled-off address");
  assert(!hay.includes("Lot B"), "PDF model omits toggled-off parking");
  assert(!hay.includes("ada.secret@example.com"), "PDF model omits client email");
  assert(!hay.includes("INTERNAL_EVENT_NOTE_DO_NOT_SHARE"), "PDF model omits internal notes");
  assert(!hay.includes("4500"), "PDF model omits fee");
  assert(!hay.includes("180"), "PDF model omits other crew pay");
}

console.log("crewVisibility.test.js OK");
