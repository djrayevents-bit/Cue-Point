const assert = require("assert");
const {
  buildCrewSheetModel,
  publicCrewHomePayload,
  crewTimeOffRequest,
  sheetContainsNeedle,
} = require("./crewCore");
const { tokenActive } = require("./crewTokens");
const { applyCrewSheetVisibility, resolveCrewVisibility } = require("./crewVisibility");

const staffMember = {
  id: 1,
  name: "Alex Rivera",
  role: "DJ",
  phone: "4015550101",
  email: "alex@example.com",
  rate: 250,
  notes: "INTERNAL_STAFF_NOTE",
};
const other = { id: 2, name: "Sam Chen", role: "Assistant", phone: "4015550199", rate: 180, notes: "OTHER_NOTE" };
const event = {
  id: 12,
  name: "Garden Wedding",
  client: "Ada Client",
  clientEmail: "ada.secret@example.com",
  clientPhone: "4015550000",
  date: "2026-07-04",
  assignedStaffIds: [1, 2],
  notes: "INTERNAL_EVENT_NOTE_DO_NOT_SHARE",
  nightOfBrief: "SECRET_BRIEF",
  totalFee: 4500,
  cost: 800,
  profit: 3700,
  music: { mustPlay: "September", notes: "INTERNAL_MUSIC" },
};

const sheet = buildCrewSheetModel({
  kind: "event",
  job: event,
  staffMember,
  staff: [staffMember, other],
  payroll: [
    { staffId: 1, eventId: 12, amount: 250 },
    { staffId: 2, eventId: 12, amount: 180 },
  ],
  settings: { shareClientContact: false, shareCrewPhones: false, showPay: {} },
  profile: { djName: "Ray", phone: "4015550111" },
});

const leaks = [
  "ada.secret@example.com",
  "4015550000",
  "INTERNAL_EVENT_NOTE_DO_NOT_SHARE",
  "SECRET_BRIEF",
  "INTERNAL_STAFF_NOTE",
  "OTHER_NOTE",
  "4500",
  "3700",
  "180",
  "4015550199",
  "INTERNAL_MUSIC",
];
for (const needle of leaks) {
  assert.ok(!sheetContainsNeedle(sheet, needle), `crew sheet leaked ${needle}`);
}
assert.strictEqual(sheet.ownPay, null, "own pay hidden by default");
assert.strictEqual(sheet.otherCrew[0].phone, "", "other crew phone hidden by default");

const home = publicCrewHomePayload({
  staffMember,
  availabilityRow: { unavailable: [crewTimeOffRequest({ start: "2026-08-01", note: "Trip" })], recurringOff: [] },
  jobs: [{ key: "event:12", date: "2026-07-04", businessName: "DJ Ray Events", role: "DJ", callTime: "15:00" }],
  confirmations: {},
});
const homeHay = JSON.stringify(home);
assert.ok(!homeHay.includes("ada.secret@example.com"), "crew home omits client email");
assert.ok(!homeHay.includes("4500"), "crew home omits fee");
assert.strictEqual(home.timeOff[0].status, "pending", "crew sees pending time off");
assert.strictEqual(home.jobs[0].date, "2026-07-04");
assert.strictEqual(home.jobs[0].callTime, "15:00");

assert.strictEqual(tokenActive({ revokedAt: "2026-01-01" }), false, "revoked token is inactive");
assert.strictEqual(tokenActive({ expiresAt: "2000-01-01T00:00:00.000Z" }), false, "expired token is inactive");
assert.strictEqual(tokenActive({ expiresAt: "2999-01-01T00:00:00.000Z" }), true, "future token stays active");

{
  const vis = resolveCrewVisibility({ globalVisibility: { venueAddress: false, ownPay: false } });
  const hidden = applyCrewSheetVisibility(sheet, vis);
  assert.strictEqual(hidden.venueAddress, "", "toggled-off address is stripped server-side");
  assert.strictEqual(hidden.ownPay, null, "own pay stays hidden");
  assert.ok(!sheetContainsNeedle(hidden, "ada.secret@example.com"), "locked client email never appears");
  assert.ok(!sheetContainsNeedle(hidden, "4500"), "locked fee never appears");
}

console.log("crewPublic.test.js OK");
