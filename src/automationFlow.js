/** Turn existing automation records into a simple flow chart model. */

const TRIGGER_LABELS = {
  contract_signed: "Contract signed",
  payment_received: "Payment received",
  days_before_event: "Days before the event",
  days_after_event: "Days after the event",
  questionnaire_done: "Questionnaire submitted",
  event_created: "Event created",
};

const ACTION_LABELS = {
  send_email: "Send email",
  send_sms: "Send text",
  email_sms: "Email + text",
  create_task: "Create task",
  send_questionnaire: "Email questionnaire link",
  send_invoice: "Email invoice reminder",
  internal_note: "Add internal note",
};

export function automationFlowNodes(automation = {}) {
  const nodes = [];
  nodes.push({
    id: "trigger",
    kind: "trigger",
    label: TRIGGER_LABELS[automation.trigger] || automation.trigger || "Trigger",
    detail: automation.triggerDays != null ? `${automation.triggerDays} days` : "",
    status: automation.enabled === false ? "paused" : "ready",
  });
  if (automation.triggerDays != null || (automation.waitDays != null && Number(automation.waitDays) > 0)) {
    const waitDays = automation.waitDays != null && Number(automation.waitDays) > 0
      ? Number(automation.waitDays)
      : automation.triggerDays;
    nodes.push({
      id: "wait",
      kind: "wait",
      label: "Wait",
      detail: `${waitDays} days`,
      status: automation.enabled === false ? "paused" : "waiting",
    });
  }
  if ((automation.eventTypes && !automation.eventTypes.includes("all")) || (Array.isArray(automation.conditions) && automation.conditions.length)) {
    const conditionBits = [];
    if (automation.eventTypes && !automation.eventTypes.includes("all")) conditionBits.push(automation.eventTypes.join(", "));
    for (const row of automation.conditions || []) conditionBits.push(row?.type || row);
    nodes.push({
      id: "condition",
      kind: "condition",
      label: "If",
      detail: conditionBits.join(" · "),
      status: "ready",
    });
  }
  const actions = Array.isArray(automation.actions) && automation.actions.length
    ? automation.actions
    : [{ type: automation.action || "send_email" }];
  actions.forEach((action, idx) => {
    nodes.push({
      id: `action_${idx}`,
      kind: "action",
      label: ACTION_LABELS[action.type || action] || action.type || "Action",
      detail: action.subject || automation.template?.subject || "",
      status: automation.enabled === false ? "paused" : "ready",
    });
  });
  return nodes;
}

function asList(value) {
  if (Array.isArray(value)) return value;
  if (value && typeof value === "object") return Object.values(value);
  return [];
}

export function eventAutomationMap({ automations = [], runs = [], runLog = [], event } = {}) {
  const eventId = event?.id;
  const rows = [];
  const runList = asList(runs);
  const logList = asList(runLog);
  for (const auto of automations || []) {
    const relatedRuns = runList.filter((run) => String(run.automationId) === String(auto.id) && (eventId == null || String(run.entityId) === String(eventId) || String(run.eventId) === String(eventId)));
    const logs = logList.filter((entry) => String(entry.automationId) === String(auto.id) && (eventId == null || String(entry.entityId) === String(eventId) || String(entry.eventId) === String(eventId)));
    const last = logs[0] || relatedRuns[0] || null;
    let state = "coming";
    if (auto.enabled === false) state = "paused";
    else if (last?.status === "sent" || last?.status === "done") state = "sent";
    else if (last?.status === "failed") state = "stuck";
    else if (last?.status === "waiting" || last?.status === "pending") state = "waiting";
    rows.push({
      id: auto.id,
      name: auto.name || "Automation",
      state,
      date: last?.timestamp || last?.ranAt || last?.at || null,
      detail: last?.status || (auto.enabled === false ? "Paused" : "Coming up"),
    });
  }
  return rows;
}
