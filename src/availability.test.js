import {
  BOTH_BUSINESSES_ID,
  calendarBlockState,
  findBlockedEntryForDate,
  isDateBlockedForBusiness,
  isPublicDateUnavailable,
  leadAvailabilityCheck,
  migrateAvailabilityStore,
  overrideForDate,
  publicUnavailableDates,
  sameBusinessDateConflicts,
  settingsForBusiness,
} from "./availability.js";
import { ALL_BUSINESSES_ID, DJ_RAY_BUSINESS_ID, RENTALS_BUSINESS_ID } from "./businesses.js";

const assert = (cond, msg) => {
  if (!cond) throw new Error(msg);
};

const businesses = [
  { id: DJ_RAY_BUSINESS_ID, name: "DJ Ray Events", brandColor: "#3b82f6" },
  { id: RENTALS_BUSINESS_ID, name: "Rentals & Productions", brandColor: "#2563EB" },
];

const migrated = migrateAvailabilityStore({
  blockedDates: [
    "2026-07-16",
    { date: "2026-08-01", note: "Vacation" },
    { date: "2026-09-01", note: "Rentals shop day", businessId: RENTALS_BUSINESS_ID },
  ],
  meetings: [{ id: 1, date: "2026-08-01", title: "Consult" }],
  meetingSettings: {
    dateOverrides: [{ date: "2026-08-02", type: "custom", hours: [{ start: "10:00", end: "12:00" }] }],
  },
});

assert(migrated.changed, "first availability migration reports a change");
assert(migrated.blockedDates[0].businessId === DJ_RAY_BUSINESS_ID, "legacy string blocks default to DJ Ray Events");
assert(migrated.blockedDates[1].businessId === DJ_RAY_BUSINESS_ID, "untagged object blocks default to DJ Ray Events");
assert(migrated.blockedDates[2].businessId === RENTALS_BUSINESS_ID, "already tagged blocks keep their business");
assert(migrated.meetings[0].businessId === DJ_RAY_BUSINESS_ID, "untagged meetings default to DJ Ray Events");
assert(migrated.meetingSettings.dateOverrides[0].businessId === DJ_RAY_BUSINESS_ID, "untagged booking hours default to DJ Ray Events");
assert(migrated.availabilityMigration.defaultBusinessId === DJ_RAY_BUSINESS_ID, "migration records the DJ Ray default");

const second = migrateAvailabilityStore({
  blockedDates: migrated.blockedDates,
  meetings: migrated.meetings,
  meetingSettings: migrated.meetingSettings,
  availabilityMigration: migrated.availabilityMigration,
});
assert(second.blockedDates[1].note === "Vacation", "second pass keeps block notes");
assert(second.availabilityMigration.migratedAt === migrated.availabilityMigration.migratedAt, "migration timestamp is stable");

const blocks = [
  { date: "2026-12-19", note: "DJ off", businessId: DJ_RAY_BUSINESS_ID },
  { date: "2026-12-20", note: "Everyone off", businessId: BOTH_BUSINESSES_ID },
  { date: "2026-12-21", recurrence: "weekly", weekDays: [1], businessId: RENTALS_BUSINESS_ID },
];

assert(isDateBlockedForBusiness(blocks, "2026-12-19", DJ_RAY_BUSINESS_ID), "DJ Ray block closes DJ Ray");
assert(!isDateBlockedForBusiness(blocks, "2026-12-19", RENTALS_BUSINESS_ID), "DJ Ray block leaves Rentals open");
assert(isDateBlockedForBusiness(blocks, "2026-12-20", DJ_RAY_BUSINESS_ID), "both-business block closes DJ Ray");
assert(isDateBlockedForBusiness(blocks, "2026-12-20", RENTALS_BUSINESS_ID), "both-business block closes Rentals");
assert(isDateBlockedForBusiness(blocks, "2026-12-28", RENTALS_BUSINESS_ID), "weekly rentals block repeats on Mondays");
assert(!isDateBlockedForBusiness(blocks, "2026-12-28", DJ_RAY_BUSINESS_ID), "weekly rentals block does not close DJ Ray");

const allState = calendarBlockState(blocks, "2026-12-19", ALL_BUSINESSES_ID, businesses);
assert(allState.partial, "All view marks a one-business block as partial");
assert(!allState.blocked, "All view does not treat one closed business as a fully blocked day");
const bothState = calendarBlockState(blocks, "2026-12-20", ALL_BUSINESSES_ID, businesses);
assert(bothState.blocked && !bothState.partial, "All view treats a both-business block as fully blocked");
const rentalsView = calendarBlockState(blocks, "2026-12-19", RENTALS_BUSINESS_ID, businesses);
assert(!rentalsView.blocked, "Rentals calendar stays open when only DJ Ray is blocked");

assert(
  findBlockedEntryForDate(blocks, "2026-12-19", DJ_RAY_BUSINESS_ID)?.note === "DJ off",
  "lookup returns the matching business block",
);

const overrides = [
  { date: "2026-12-19", type: "custom", hours: [{ start: "09:00", end: "11:00" }], businessId: DJ_RAY_BUSINESS_ID },
  { date: "2026-12-19", type: "unavailable", businessId: RENTALS_BUSINESS_ID },
  { date: "2026-12-22", type: "custom", hours: [{ start: "13:00", end: "15:00" }], businessId: BOTH_BUSINESSES_ID },
];
assert(overrideForDate(overrides, "2026-12-19", DJ_RAY_BUSINESS_ID)?.type === "custom", "DJ Ray uses its own custom hours");
assert(overrideForDate(overrides, "2026-12-19", RENTALS_BUSINESS_ID)?.type === "unavailable", "Rentals uses its own blocked override");
assert(overrideForDate(overrides, "2026-12-22", RENTALS_BUSINESS_ID)?.hours?.[0]?.start === "13:00", "both-business hours apply to Rentals");
assert(settingsForBusiness({ dateOverrides: overrides, weeklyHours: {} }, DJ_RAY_BUSINESS_ID).dateOverrides.length === 2, "settings keep DJ Ray and both-business overrides");

const events = [
  { id: 1, name: "DJ Wedding", date: "2026-12-19", status: "Confirmed", businessId: DJ_RAY_BUSINESS_ID },
  { id: 2, name: "Rentals Gala", date: "2026-12-19", status: "Confirmed", businessId: RENTALS_BUSINESS_ID },
];
const rentals = [
  { id: 9, eventName: "School dance", startDate: "2026-12-19", endDate: "2026-12-19", status: "Confirmed", businessId: RENTALS_BUSINESS_ID },
];
const meetings = [
  { id: 3, title: "Planning call", date: "2026-12-19", businessId: DJ_RAY_BUSINESS_ID },
];

const djConflicts = sameBusinessDateConflicts({
  date: "2026-12-19",
  businessId: DJ_RAY_BUSINESS_ID,
  events,
  rentals,
  meetings,
  excludeEventId: 1,
});
assert(djConflicts.length === 1 && djConflicts[0].kind === "meeting", "DJ Ray conflict ignores the other business on the same date");

const rentalConflicts = sameBusinessDateConflicts({
  date: "2026-12-19",
  businessId: RENTALS_BUSINESS_ID,
  events,
  rentals,
  meetings,
});
assert(rentalConflicts.some((row) => row.kind === "event"), "Rentals event on the same date is a same-business conflict");
assert(rentalConflicts.some((row) => row.kind === "rental"), "Rentals booking on the same date is a same-business conflict");
assert(!rentalConflicts.some((row) => row.kind === "meeting"), "DJ Ray meeting is not a Rentals conflict");

const leadOpen = leadAvailabilityCheck({
  date: "2026-12-19",
  businessId: RENTALS_BUSINESS_ID,
  blockedDates: blocks,
  events: [events[0]],
  rentals: [],
  meetings,
});
assert(leadOpen.available, "Rentals lead stays available when only DJ Ray is blocked or booked");

const leadBlocked = leadAvailabilityCheck({
  date: "2026-12-19",
  businessId: DJ_RAY_BUSINESS_ID,
  blockedDates: blocks,
  events,
  rentals,
  meetings,
});
assert(!leadBlocked.available && leadBlocked.blocked, "DJ Ray lead is unavailable on a DJ Ray blocked date");

const publicDates = publicUnavailableDates({
  blockedDates: blocks,
  dateOverrides: overrides,
  events,
  businessId: DJ_RAY_BUSINESS_ID,
});
assert(publicDates.includes("2026-12-19"), "public DJ dates include the DJ blocked day");
assert(publicDates.includes("2026-12-20"), "public DJ dates include a both-business block");
assert(!publicDates.includes("2026-12-21"), "public DJ dates ignore a Rentals-only repeating block");

assert(
  isPublicDateUnavailable("2026-12-19", { blockedDates: blocks, dateOverrides: overrides, events }, DJ_RAY_BUSINESS_ID),
  "public DJ booking sees the DJ Ray block",
);
assert(
  !isPublicDateUnavailable("2026-12-19", { blockedDates: [{ date: "2026-12-19", businessId: RENTALS_BUSINESS_ID }], dateOverrides: [], events: [] }, DJ_RAY_BUSINESS_ID),
  "public DJ booking stays open when only Rentals is blocked",
);
assert(
  isPublicDateUnavailable("2026-12-28", { blockedDates: blocks, dateOverrides: [], events: [] }, RENTALS_BUSINESS_ID),
  "public availability honors repeating blocks for the matching business",
);

console.log("availability tests passed");
