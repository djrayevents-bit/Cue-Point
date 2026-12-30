import {
  addDraftStep,
  automationActionList,
  draftSteps,
  draftToAutomation,
  loadAutomationDraft,
  moveDraftAction,
  previewAutomationSentence,
  removeDraftStep,
} from "./automationBuilder.js";

const assert = (cond, msg) => { if (!cond) throw new Error(msg); };

const legacy = {
  id: 11,
  name: "Playlist reminder",
  trigger: "days_before_event",
  triggerDays: 14,
  action: "send_email",
  eventTypes: ["Wedding"],
  template: { subject: "Songs", body: "Please send songs" },
  enabled: true,
  runCount: 2,
};

const loaded = loadAutomationDraft(legacy);
assert(loaded.name === "Playlist reminder", "loads the existing name");
assert(loaded.actions.length === 1 && loaded.actions[0].type === "send_email", "legacy action becomes one action step");
assert(loaded.waitDays == null, "legacy automations have no extra wait");
assert(draftSteps(loaded).map((step) => step.kind).join(",") === "applies,trigger,action", "legacy draft stays a short chain");

const savedLegacy = draftToAutomation(loaded, legacy);
assert(savedLegacy.action === "send_email", "save keeps the legacy action field");
assert(savedLegacy.template.subject === "Songs", "save keeps the legacy template");
assert(savedLegacy.actions == null, "single-action automations stay on the old shape");
assert(savedLegacy.runCount === 2, "save keeps run history fields");

let draft = loadAutomationDraft({});
draft = { ...draft, name: "Two step", eventTypes: ["all"] };
draft = addDraftStep(draft, "wait", "trigger");
draft = addDraftStep(draft, "condition", "wait");
draft = addDraftStep(draft, "action", "action_0");
draft.actions[1] = { type: "create_task", template: { subject: "Pack", body: "Pack gear" }, presetId: "" };
draft.waitDays = 2;
const saved = draftToAutomation(draft);
assert(saved.waitDays === 2, "wait saves as waitDays");
assert(saved.conditions[0].type === "questionnaire_incomplete", "condition saves");
assert(saved.actions.length === 2, "second action saves");
assert(saved.action === "send_email", "first action stays on the legacy action field");
assert(automationActionList(saved).length === 2, "engine can read both actions");

const roundTrip = loadAutomationDraft(saved);
assert(roundTrip.waitDays === 2 && roundTrip.actions.length === 2, "save/load round-trip keeps extra steps");
assert(draftSteps(roundTrip).some((step) => step.kind === "wait"), "round-trip still shows wait");

const moved = moveDraftAction(roundTrip, 1, 0);
assert(moved.actions[0].type === "create_task", "actions can be reordered");
const trimmed = removeDraftStep(moved, "wait");
assert(trimmed.waitDays == null, "wait can be removed");
assert(previewAutomationSentence(roundTrip).includes("wait 2 days"), "preview mentions the wait");

const smsDraft = loadAutomationDraft({ name: "Text", action: "send_sms", template: { body: "Hi" } });
const smsSaved = draftToAutomation({ ...smsDraft, actions: [{ type: "send_sms", template: { body: "Hi" } }, { type: "send_email", template: { subject: "Hi", body: "Hi" } }] });
assert(smsSaved.action === "send_email", "SMS stays disabled and is not saved as the live action");

console.log("automationBuilder.test.js: all passed");
