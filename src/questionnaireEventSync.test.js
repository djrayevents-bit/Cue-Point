import {
  bestEventQuestionnaireInstance,
  mergeQuestionnaireInstanceWrite,
  mergedEventQuestionnaireAnswers,
  recoverQuestionnaireAnswers,
} from "./questionnaireEventSync.js";

const assert = (cond, msg) => { if (!cond) throw new Error(msg); };

const instances = [
  { id: 1, eventId: 44, answers: {}, templateId: "wedding" },
  { id: 2, eventId: "44", answers: { q1: { answer: "Jess & Marcus" }, q2: "6:00 PM" }, templateId: "wedding" },
  { id: 9, kind: "rental", rentalId: 3, eventId: 44, answers: { q1: { answer: "nope" } } },
];

const best = bestEventQuestionnaireInstance(instances, 44, 1);
assert(String(best.id) === "2", "answered link instance wins over an empty assigned instance");

const merged = mergedEventQuestionnaireAnswers({
  eventId: 44,
  questionnaireAnswers: { 44: { __templateId: "wedding", __instanceId: 1 } },
  questionnaireInstances: instances,
});
assert(merged.q1.answer === "Jess & Marcus", "link answers reach the event questionnaire map");
assert(merged.q2.answer === "6:00 PM", "plain string answers are normalized");
assert(String(merged.__instanceId) === "1" || String(merged.__instanceId) === "2", "instance id is kept");

const recovered = recoverQuestionnaireAnswers({ 44: { __instanceId: 1 } }, instances);
assert(recovered.changed, "recovery writes missing link answers");
assert(recovered.answers["44"].q1.answer === "Jess & Marcus", "recovered answers are stored on the event");

const kept = mergeQuestionnaireInstanceWrite(
  [{ id: 2, eventId: 44, answers: { q1: { answer: "Jess & Marcus" } } }],
  [{ id: 2, eventId: 44, answers: {} }],
  "44",
);
assert(kept.find((row) => String(row.id) === "2").answers.q1.answer === "Jess & Marcus", "empty portal write does not wipe answers");

const omitted = mergeQuestionnaireInstanceWrite(
  [{ id: 2, eventId: 44, answers: { q1: { answer: "Saved" } } }, { id: 8, kind: "rental", rentalId: 1, answers: { a: 1 } }],
  [],
  "44",
);
assert(omitted.some((row) => String(row.id) === "2"), "answered instance survives an empty portal list");
assert(omitted.some((row) => String(row.id) === "8"), "rental questionnaire stays untouched");

console.log("questionnaireEventSync.test.js: all passed");
