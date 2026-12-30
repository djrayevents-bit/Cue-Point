import { automationFlowNodes, eventAutomationMap } from "./automationFlow.js";

const assert = (cond, msg) => { if (!cond) throw new Error(msg); };

const nodes = automationFlowNodes({
  trigger: "days_before_event",
  triggerDays: 14,
  action: "send_email",
  eventTypes: ["Wedding"],
  enabled: true,
});
assert(nodes[0].kind === "trigger", "flow starts with trigger");
assert(nodes.some((n) => n.kind === "wait"), "days-before adds a wait");
assert(nodes.some((n) => n.kind === "condition"), "event type adds a condition");
assert(nodes.some((n) => n.kind === "action"), "flow ends with an action");

const map = eventAutomationMap({
  automations: [{ id: "a1", name: "Balance reminder", enabled: true }],
  runLog: [{ automationId: "a1", eventId: 5, status: "sent", timestamp: "2026-12-20T12:00:00.000Z" }],
  event: { id: 5 },
});
assert(map[0].state === "sent", "sent automations show as sent");
const objectRuns = eventAutomationMap({
  automations: [{ id: "a1", name: "Balance reminder", enabled: true }],
  runs: { once: { automationId: "a1", eventId: 5, status: "waiting" } },
  event: { id: 5 },
});
assert(objectRuns[0].state === "waiting", "object-shaped automation runs do not crash");

console.log("automationFlow.test.js: all passed");
