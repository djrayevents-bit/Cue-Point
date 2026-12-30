import {
  appendPlanningChanges,
  diffPlanningFields,
  formatChangeSummary,
  jumpTargetForChange,
  markChangesSeen,
  unseenChangeCount,
} from "./planningChanges.js";

const assert = (cond, msg) => { if (!cond) throw new Error(msg); };

const diffs = diffPlanningFields(
  { cocktailHour: "5:30 PM", firstDance: "At Last" },
  { cocktailHour: "6:00 PM", firstDance: "At Last" },
  { section: "timeline", who: "client", at: "2026-12-30T18:00:00.000Z" },
);
assert(diffs.length === 1, "only changed fields are recorded");
assert(diffs[0].summary === "Cocktail hour 5:30 PM -> 6:00 PM", "summary names before and after");
assert(formatChangeSummary("music.mustPlay", "September", "September, Valerie") === "Must play September -> September, Valerie", "nested field labels");

const store = appendPlanningChanges({}, 12, diffs);
assert(unseenChangeCount(store, 12) === 1, "new changes start unseen");
const seen = markChangesSeen(store, 12, diffs[0].id);
assert(unseenChangeCount(seen, 12) === 0, "mark seen clears badge");
assert(jumpTargetForChange(diffs[0]).panel === "timeline", "timeline change jumps to timeline");

console.log("planningChanges.test.js: all passed");
