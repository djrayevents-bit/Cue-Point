import {
  applyPendingQuestionnaireUpdate,
  applyQuestionnaireDrafts,
  confirmAllQuestionnaireDrafts,
  confirmTimelineItem,
  extractTime,
  mapQuestionnaireToTimeline,
} from "./questionnaireTimeline.js";

const assert = (cond, msg) => { if (!cond) throw new Error(msg); };

assert(extractTime("Cocktail hour at 5:30 PM") === "5:30 PM", "extracts 5:30 PM");
assert(extractTime("17:00") === "5:00 PM", "extracts 24h time");

const questions = [
  { id: 1, q: "What time is cocktail hour?" },
  { id: 2, q: "First dance song" },
  { id: 3, q: "Cake cutting time" },
  { id: 4, q: "Guest count" },
];
const mapped = mapQuestionnaireToTimeline({
  questions,
  answers: { 1: "5:30 PM", 2: "At Last", 3: "" },
  eventId: 9,
});
assert(mapped.drafts.length === 2, "maps answered timed/music moments");
assert(mapped.drafts[0].tag === "from questionnaire", "drafts are tagged");
assert(mapped.missing.length === 1 && mapped.missing[0].key === "cake", "blank cake answer is missing");

const applied = applyQuestionnaireDrafts([], mapped);
assert(applied.items.some((item) => item.status === "draft" && item.event === "Cocktail hour"), "creates draft cocktail hour");
assert(applied.items.some((item) => item.status === "missing"), "creates missing cake item");

const confirmed = confirmTimelineItem(applied.items, applied.items.find((i) => i.event === "Cocktail hour").id);
assert(confirmed.find((i) => i.event === "Cocktail hour").confirmed, "one-tap confirm works");

const all = confirmAllQuestionnaireDrafts(applied.items);
assert(all.filter((i) => i.status === "draft").length === 0, "confirm all drafts");

const changed = applyQuestionnaireDrafts(confirmed, mapQuestionnaireToTimeline({
  questions,
  answers: { 1: "6:00 PM", 2: "At Last", 3: "8:00 PM" },
  eventId: 9,
}));
const cocktail = changed.items.find((i) => i.event === "Cocktail hour");
assert(cocktail.time === "5:30 PM", "does not silently overwrite confirmed item");
assert(cocktail.pendingQuestionnaireUpdate?.after.includes("6:00"), "alerts owner of later answer change");
assert(changed.alerts.length === 1, "records one pending update alert");

const updated = applyPendingQuestionnaireUpdate(changed.items, cocktail.id);
assert(updated.find((i) => i.event === "Cocktail hour").time === "6:00 PM", "owner can apply the new answer");

console.log("questionnaireTimeline.test.js: all passed");
