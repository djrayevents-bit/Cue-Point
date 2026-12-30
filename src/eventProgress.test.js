import { computeRecordProgress, firstViewProgressDelta, planningChangesForRecord, progressDelta, upcomingProgressRows } from "./eventProgress.js";

const assert = (cond, msg) => { if (!cond) throw new Error(msg); };

const event = {
  id: 1,
  name: "Wedding",
  date: "2026-12-31",
  depositPaid: 500,
  assignedStaffIds: [],
  music: { firstDance: "At Last", sections: [{ songs: [{ title: "September" }] }] },
};
const ctx = {
  contracts: [{ eventId: 1, status: "Signed", djSigned: true }],
  invoices: [{ eventId: 1, status: "Paid", paid: 500 }],
  questionnaireInstances: [{ eventId: 1, status: "Completed" }],
  timelines: { 1: [{ id: "m1", status: "confirmed", confirmed: true }] },
};
const progress = computeRecordProgress(event, "event", ctx);
assert(progress.pct === 100, "complete event is 100%");

const partial = computeRecordProgress({ ...event, depositPaid: 0, music: {} }, "event", { ...ctx, invoices: [], questionnaireInstances: [] });
assert(partial.pct < 100, "missing items lower progress");

const delta = progressDelta(60, 70, [{ id: "music", label: "Music done", done: true }], [{ id: "music", label: "Music done", done: false }]);
assert(delta.label === "60% -> 70%", "shows before and after percent");
assert(delta.reasons[0].includes("Music done"), "explains why progress changed");

const rows = upcomingProgressRows({
  events: [event, { id: 2, name: "Past", date: "2026-01-01" }],
  rentals: [{ id: 8, name: "Speakers", startDate: "2026-12-31", businessId: "biz_rentals" }],
  today: "2026-12-30",
  ctx,
});
assert(rows.length === 2, "upcoming events and rentals are listed");
assert(rows.some((row) => row.kind === "rental"), "rentals appear on progress");

const beforeMusic = { ...event, music: {} };
const afterMusic = computeRecordProgress(event, "event", ctx);
const firstView = firstViewProgressDelta(
  afterMusic,
  event,
  "event",
  ctx,
  [{ section: "music", field: "firstDance", before: "—", after: "At Last", summary: "First dance — -> At Last" }],
);
assert(firstView && firstView.changed, "first view explains progress from change history");
assert(firstView.reasons.some((reason) => /Music done|First dance/.test(reason)), "first view names why progress changed");
assert(computeRecordProgress(beforeMusic, "event", ctx).pct < afterMusic.pct, "missing music lowers progress");

const keyed = planningChangesForRecord({ 1: [{ summary: "First dance — -> At Last", section: "music", field: "firstDance", before: "—", after: "At Last" }] }, 1);
assert(keyed.length === 1, "first view reads change history by event id");
const noSummary = firstViewProgressDelta(
  afterMusic,
  event,
  "event",
  ctx,
  [{ section: "music", field: "music.mustPlay", before: "—", after: "September" }],
);
assert(noSummary && noSummary.changed, "first view still explains a change without a summary");

console.log("eventProgress.test.js: all passed");
