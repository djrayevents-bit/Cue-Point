import {
  TIME_OFF_APPROVED,
  TIME_OFF_PENDING,
  applyTimeOffDecision,
  approvedOffOnDate,
  assertCrewSheetSafe,
  assignmentStatusForDate,
  assignmentWarnings,
  buildCrewSheetModel,
  crewSheetLeakNeedles,
  crewTimeOffRequest,
  ownerTimeOffEntry,
  pendingOffOnDate,
  pendingTimeOffRequests,
  publicCrewHomePayload,
} from "./crewCore.js";

const assert = (cond, msg) => {
  if (!cond) throw new Error(msg);
};

const staff = [
  { id: 1, name: "Alex Rivera", role: "DJ", phone: "4015550101", email: "alex@example.com", rate: 250, notes: "INTERNAL_STAFF_NOTE", usualBusinessId: "biz_dj_ray" },
  { id: 2, name: "Sam Chen", role: "Assistant", phone: "4015550199", email: "sam@example.com", rate: 999, notes: "OTHER_CREW_NOTE" },
];

const event = {
  id: 12,
  name: "Garden Wedding",
  client: "Ada Client",
  clientEmail: "ada.secret@example.com",
  clientPhone: "4015550000",
  email: "ada.secret@example.com",
  phone: "4015550000",
  date: "2026-07-04",
  startTime: "17:00",
  endTime: "22:00",
  setupTime: "15:00",
  type: "Wedding",
  venue: "Rose Hall",
  venueFull: { name: "Rose Hall", address: "1 Main St", city: "Providence", state: "RI", loadIn: "Use side door", parkingNotes: "Lot B" },
  assignedStaffIds: [1, 2],
  notes: "INTERNAL_EVENT_NOTE_DO_NOT_SHARE",
  nightOfBrief: "SECRET_BRIEF",
  totalFee: 4500,
  cost: 800,
  profit: 3700,
  depositAmount: 1000,
  dressCode: "All black",
  music: { mustPlay: "September", doNotPlay: "Chicken Dance", notes: "INTERNAL_MUSIC" },
  businessId: "biz_dj_ray",
};

const otherEvent = {
  id: 13,
  name: "Corporate Gala",
  date: "2026-07-04",
  startTime: "18:00",
  endTime: "21:00",
  setupTime: "16:30",
  assignedStaffIds: [1],
  businessId: "biz_rentals",
};

{
  const ownerOff = ownerTimeOffEntry({ start: "2026-07-04", note: "Family" });
  assert(ownerOff.status === TIME_OFF_APPROVED, "owner-entered time off is approved automatically");
  const crewReq = crewTimeOffRequest({ start: "2026-07-04", note: "Wedding" });
  assert(crewReq.status === TIME_OFF_PENDING, "crew-submitted time off starts pending");
}

{
  const store = {
    1: {
      unavailable: [crewTimeOffRequest({ start: "2026-07-10", end: "2026-07-11", note: "Trip" })],
      recurringOff: [],
    },
  };
  assert(pendingOffOnDate(store[1], "2026-07-10").length === 1, "pending request is visible");
  assert(approvedOffOnDate(store[1], "2026-07-10").length === 0, "pending request does not count as off");
  const pendingStatus = assignmentStatusForDate({
    staffId: 1, date: "2026-07-10", availability: store, staff, events: [], rentals: [],
  });
  assert(pendingStatus.status === "pending", "pending request shows as pending, not off");

  const approvedStore = applyTimeOffDecision(store, 1, store[1].unavailable[0].id, { approve: true, note: "OK" });
  assert(approvedOffOnDate(approvedStore[1], "2026-07-10").length === 1, "approved request counts as off");
  const offStatus = assignmentStatusForDate({
    staffId: 1, date: "2026-07-10", availability: approvedStore, staff, events: [], rentals: [],
  });
  assert(offStatus.status === "off", "approved time off makes someone off");

  const deniedStore = applyTimeOffDecision(store, 1, store[1].unavailable[0].id, { approve: false, note: "Need you" });
  assert(approvedOffOnDate(deniedStore[1], "2026-07-10").length === 0, "denied request is not off");
  assert(pendingTimeOffRequests(deniedStore, staff).length === 0, "denied request leaves the pending list");
}

{
  const store = { 1: { unavailable: [ownerTimeOffEntry({ start: "2026-07-04" })], recurringOff: [] } };
  const warn = assignmentWarnings({
    staffId: 1,
    date: "2026-07-04",
    callTime: "15:00",
    wrapTime: "22:00",
    availability: store,
    staff,
    events: [event, otherEvent],
    rentals: [],
    excludeJobKey: "event:12",
  });
  assert(warn.status === "off" || warn.warnings.some((w) => w.level === "off"), "approved off warns when assigning");
  assert(warn.warnings.some((w) => /Corporate Gala/.test(w.message)), "booked warning names the other job");
  assert(warn.needsOverride, "warnings allow override rather than hard-block");
}

{
  const pendingStore = { 1: { unavailable: [crewTimeOffRequest({ start: "2026-07-04" })], recurringOff: [] } };
  const warn = assignmentWarnings({
    staffId: 1, date: "2026-07-04", availability: pendingStore, staff, events: [], rentals: [],
  });
  assert(warn.warnings.some((w) => w.level === "pending"), "pending time off is a soft assignment warning");
  assert(warn.status === "pending", "pending does not mark the person off");
}

{
  const home = publicCrewHomePayload({
    staffMember: staff[0],
    availabilityRow: { unavailable: [crewTimeOffRequest({ start: "2026-08-01" })], recurringOff: [] },
    jobs: [{ key: "event:12", kind: "event", date: "2026-07-04", businessName: "DJ Ray Events", role: "DJ", callTime: "15:00", name: "Garden Wedding" }],
    confirmations: {},
    businesses: [{ id: "biz_dj_ray", name: "DJ Ray Events" }],
  });
  const hay = JSON.stringify(home);
  assert(!hay.includes("Ada Client"), "crew home omits client");
  assert(!hay.includes("4500"), "crew home omits fee");
  assert(home.jobs[0].date && home.jobs[0].business && home.jobs[0].role, "crew home shows date, business, role");
  assert(home.timeOff[0].status === TIME_OFF_PENDING, "crew sees pending status on their link");
}

{
  const hidden = buildCrewSheetModel({
    kind: "event",
    job: event,
    staffMember: staff[0],
    staff,
    payroll: [
      { staffId: 1, eventId: 12, amount: 250, name: "Alex Rivera" },
      { staffId: 2, eventId: 12, amount: 180, name: "Sam Chen" },
    ],
    settings: { shareClientContact: false, shareCrewPhones: false, showPay: {} },
    businesses: [{ id: "biz_dj_ray", name: "DJ Ray Events" }],
    profile: { djName: "Ray", phone: "4015550111", businessName: "DJ Ray Events" },
    timelines: { 12: [{ time: "18:00", event: "First Dance", note: "Spotlight" }] },
  });
  const needles = crewSheetLeakNeedles({
    job: event,
    staff,
    staffMember: staff[0],
    payroll: [
      { staffId: 1, eventId: 12, amount: 250 },
      { staffId: 2, eventId: 12, amount: 180 },
    ],
  });
  const safe = assertCrewSheetSafe(hidden, needles);
  assert(safe.ok, `crew sheet leaked excluded fields: ${safe.leaks.join(", ")} ${safe.banned.join(", ")}`);
  assert(!JSON.stringify(hidden).includes("ada.secret@example.com"), "client email stays off the sheet");
  assert(!JSON.stringify(hidden).includes("4015550000"), "client phone stays off unless toggled");
  assert(!JSON.stringify(hidden).includes("4015550199"), "other crew phones stay off unless allowed");
  assert(!JSON.stringify(hidden).includes("180"), "other crew pay stays off the sheet");
  assert(hidden.ownPay == null, "own pay stays off unless toggled");
  assert(hidden.otherCrew[0].firstName === "Sam", "other crew shows first names");
  assert(hidden.timeline[0].label === "First Dance", "run of show is included");
  assert(/September/.test(hidden.musicNotes), "job music notes are included");

  const shown = buildCrewSheetModel({
    kind: "event",
    job: event,
    staffMember: staff[0],
    staff,
    payroll: [{ staffId: 1, eventId: 12, amount: 250 }],
    settings: { shareClientContact: true, shareCrewPhones: true, showPay: { 1: true } },
    profile: { djName: "Ray", phone: "4015550111" },
  });
  assert(shown.clientDayOfContact?.phone === "4015550000", "client day-of phone appears only when toggled");
  assert(shown.otherCrew[0].phone === "4015550199", "crew phones appear only when allowed");
  assert(shown.ownPay === 250, "own pay appears only when toggled");
  assert(!JSON.stringify(shown).includes("INTERNAL_EVENT_NOTE_DO_NOT_SHARE"), "internal notes never appear");
}

{
  const sheet = buildCrewSheetModel({
    kind: "event",
    job: { ...event, gearIds: [7] },
    staffMember: staff[0],
    staff,
    equipment: [{ id: 7, name: "Uplights", quantity: 8, assignedEventIds: [12], eventDetails: { 12: { qty: 4 } } }],
    settings: {},
  });
  assert(sheet.gear?.[0]?.qty === 4, "crew gear list shows the quantity reserved for the event");
}

console.log("crewCore.test.js OK");
