import { buildCrewSheetPdfBytes } from "./crewPdf.js";

const assert = (cond, msg) => {
  if (!cond) throw new Error(msg);
};

const staffMember = { id: 1, name: "Alex Rivera", role: "DJ", rate: 250 };
const event = {
  id: 12,
  name: "Garden Wedding",
  date: "2026-07-04",
  clientEmail: "ada.secret@example.com",
  notes: "INTERNAL_EVENT_NOTE_DO_NOT_SHARE",
  totalFee: 4500,
  assignedStaffIds: [1],
  music: { mustPlay: "September" },
};

const { bytes, model } = await buildCrewSheetPdfBytes({
  kind: "event",
  job: event,
  staffMember,
  staff: [staffMember],
  settings: {},
  profile: { businessName: "DJ Ray Events", brandColor: "#6C4DF6" },
});

assert(bytes && bytes.length > 100, "crew sheet PDF has bytes");
assert(String.fromCharCode(...bytes.slice(0, 4)) === "%PDF", "crew sheet PDF starts with %PDF");
assert(!JSON.stringify(model).includes("ada.secret@example.com"), "PDF model omits client email");
assert(!JSON.stringify(model).includes("INTERNAL_EVENT_NOTE_DO_NOT_SHARE"), "PDF model omits internal notes");
assert(!JSON.stringify(model).includes("4500"), "PDF model omits fee");

console.log("crewPdf.test.js OK");
