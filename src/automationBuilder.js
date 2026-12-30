/** Visual automation builder: load/save against the existing automation record shape. */

export const BUILDER_EVENT_TYPES = [
  { id: "all", label: "Every event" },
  { id: "Wedding", label: "Weddings" },
  { id: "Corporate", label: "Corporate" },
  { id: "Quinceañera", label: "Quinceañera & Sweet 16" },
  { id: "Private Party", label: "Private Parties" },
];

export const BUILDER_TRIGGERS = [
  { id: "contract_signed", label: "Contract signed", desc: "The moment a client e-signs", needsDays: false },
  { id: "payment_received", label: "Payment received", desc: "Deposit or balance clears", needsDays: false },
  { id: "days_before_event", label: "Days before the event", desc: "Countdown from event date", needsDays: true, defaultDays: 14 },
  { id: "days_after_event", label: "Days after the event", desc: "Follow-up window", needsDays: true, defaultDays: 2 },
  { id: "balance_due_days", label: "Balance due date", desc: "Relative to the invoice due date", needsDays: true, defaultDays: 14, daysLabel: "How many days before due?" },
  { id: "lead_no_reply", label: "New inquiry, no reply", desc: "Lead goes cold", needsDays: true, defaultDays: 1, daysLabel: "Days with no reply" },
  { id: "event_created", label: "Event is created", needsDays: false },
  { id: "questionnaire_done", label: "Questionnaire is submitted", needsDays: false },
  { id: "invoice_overdue", label: "Invoice becomes overdue", needsDays: false },
];

export const BUILDER_ACTIONS = [
  { id: "send_email", label: "Send an email", live: true, hasTemplate: true },
  { id: "send_sms", label: "Send a text", live: false, hasTemplate: true, badge: "Coming later" },
  { id: "email_sms", label: "Email + text", live: true, hasTemplate: true },
  { id: "create_task", label: "Create a task", live: true, hasTemplate: true },
  { id: "internal_note", label: "Add internal note", live: true, hasTemplate: true },
  { id: "send_questionnaire", label: "Email portal questionnaire link", live: true, hasTemplate: true },
  { id: "send_invoice", label: "Email invoice reminder", live: true, hasTemplate: true },
];

export const BUILDER_CONDITIONS = [
  { id: "questionnaire_incomplete", label: "Questionnaire is not submitted" },
  { id: "balance_due", label: "Balance is still due" },
  { id: "contract_unsigned", label: "Contract is not signed" },
  { id: "has_email", label: "Client has an email" },
];

export const BUILDER_TEMPLATE_PRESETS = [
  {
    id: "welcome",
    label: "Welcome & next steps",
    subject: "You're booked — next steps for {event_name}",
    body: "Hi {client_first_name},\n\nExcited to be your DJ for {event_name}! Here's what happens next, and your client portal link:\n{portal_link}\n\nTalk soon,\n{dj_name}",
  },
  {
    id: "balance",
    label: "Balance reminder",
    subject: "Friendly reminder — balance for {event_name}",
    body: "Hi {client_first_name} — we're {days_until_event} days out from {event_name}. Your remaining balance is due soon ({due_date}). Reply if you have any questions!\n\n{dj_name}",
  },
  {
    id: "questionnaire",
    label: "Planning questionnaire",
    subject: "Planning questionnaire for {event_name}",
    body: "Hi {client_first_name} — we're {days_until_event} days out from {event_name}. Here's what I need from you before we lock things in:\n{portal_link}\n\nThanks!\n{dj_name}",
  },
  {
    id: "review",
    label: "Review request",
    subject: "Thank you — how was {event_name}?",
    body: "Hi {client_first_name},\n\nThank you so much for having me at {event_name}! If you have a moment, a quick review would mean the world.\n\n{dj_name}",
  },
];

const DEFAULT_TEMPLATE = {
  subject: BUILDER_TEMPLATE_PRESETS[2].subject,
  body: BUILDER_TEMPLATE_PRESETS[2].body,
};

function cloneTemplate(template) {
  return {
    subject: template?.subject || "",
    body: template?.body || "",
  };
}

function normalizeAction(raw, fallbackTemplate) {
  const type = raw?.type || raw?.action || raw || "send_email";
  return {
    type: String(type),
    template: cloneTemplate(raw?.template || fallbackTemplate || DEFAULT_TEMPLATE),
    presetId: raw?.presetId || "",
  };
}

export function triggerNeedsDays(triggerId) {
  return !!BUILDER_TRIGGERS.find((row) => row.id === triggerId)?.needsDays;
}

export function actionIsLive(actionId) {
  const row = BUILDER_ACTIONS.find((item) => item.id === actionId);
  return row ? row.live !== false : actionId !== "send_sms";
}

export function loadAutomationDraft(auto = {}) {
  const fallbackTemplate = auto.template || DEFAULT_TEMPLATE;
  const actions = Array.isArray(auto.actions) && auto.actions.length
    ? auto.actions.map((row) => normalizeAction(row, fallbackTemplate))
    : [normalizeAction({ type: auto.action || "send_email", template: fallbackTemplate, presetId: auto.presetId }, fallbackTemplate)];
  const waitDays = auto.waitDays != null && Number(auto.waitDays) > 0 ? Math.max(1, Number(auto.waitDays) || 1) : null;
  const conditions = Array.isArray(auto.conditions)
    ? auto.conditions.map((row) => (typeof row === "string" ? { type: row } : { type: row?.type || row?.id })).filter((row) => row.type)
    : [];
  return {
    id: auto.id,
    name: auto.name || "",
    eventTypes: Array.isArray(auto.eventTypes) && auto.eventTypes.length ? [...auto.eventTypes] : ["Wedding"],
    trigger: auto.trigger || "days_before_event",
    triggerDays: auto.triggerDays != null ? auto.triggerDays : 14,
    waitDays,
    conditions,
    actions,
    enabled: auto.enabled !== false,
    enabledAt: auto.enabledAt,
    runCount: auto.runCount,
    lastRunAt: auto.lastRunAt,
    presetId: auto.presetId || actions[0]?.presetId || "questionnaire",
  };
}

export function draftSteps(draft = {}) {
  const steps = [
    { id: "applies", kind: "applies", label: "Applies to", locked: true },
    { id: "trigger", kind: "trigger", label: "When this happens", locked: true },
  ];
  if (draft.waitDays != null && Number(draft.waitDays) > 0) {
    steps.push({ id: "wait", kind: "wait", label: "Wait" });
  }
  if (Array.isArray(draft.conditions) && draft.conditions.length) {
    steps.push({ id: "condition", kind: "condition", label: "Only if" });
  }
  (draft.actions || []).forEach((action, idx) => {
    steps.push({ id: `action_${idx}`, kind: "action", label: "Then do this", index: idx, action });
  });
  return steps;
}

export function addDraftStep(draft, kind, afterId) {
  const next = {
    ...draft,
    eventTypes: [...(draft.eventTypes || [])],
    conditions: [...(draft.conditions || [])],
    actions: (draft.actions || []).map((row) => ({ ...row, template: cloneTemplate(row.template) })),
  };
  if (kind === "wait" && !(next.waitDays > 0)) next.waitDays = 1;
  if (kind === "condition" && !next.conditions.length) next.conditions = [{ type: "questionnaire_incomplete" }];
  if (kind === "action") {
    const insertAt = String(afterId || "").startsWith("action_")
      ? Number(String(afterId).slice(7)) + 1
      : next.actions.length;
    next.actions.splice(Math.max(0, insertAt), 0, normalizeAction({ type: "send_email", template: DEFAULT_TEMPLATE, presetId: "questionnaire" }));
  }
  return next;
}

export function removeDraftStep(draft, stepId) {
  const next = {
    ...draft,
    conditions: [...(draft.conditions || [])],
    actions: (draft.actions || []).map((row) => ({ ...row, template: cloneTemplate(row.template) })),
  };
  if (stepId === "wait") next.waitDays = null;
  if (stepId === "condition") next.conditions = [];
  if (String(stepId).startsWith("action_")) {
    const idx = Number(String(stepId).slice(7));
    if (next.actions.length > 1 && idx >= 0 && idx < next.actions.length) next.actions.splice(idx, 1);
  }
  return next;
}

export function moveDraftAction(draft, fromIdx, toIdx) {
  const actions = (draft.actions || []).map((row) => ({ ...row, template: cloneTemplate(row.template) }));
  if (fromIdx < 0 || toIdx < 0 || fromIdx >= actions.length || toIdx >= actions.length || fromIdx === toIdx) {
    return { ...draft, actions };
  }
  const [row] = actions.splice(fromIdx, 1);
  actions.splice(toIdx, 0, row);
  return { ...draft, actions };
}

export function draftToAutomation(draft, existing = {}) {
  const actions = (draft.actions || []).map((row) => normalizeAction(row, draft.template));
  const liveActions = actions.filter((row) => actionIsLive(row.type));
  const savedActions = liveActions.length ? liveActions : actions.filter((row) => row.type !== "send_sms");
  const first = savedActions[0] || normalizeAction({ type: "send_email", template: DEFAULT_TEMPLATE });
  const payload = {
    ...existing,
    id: draft.id ?? existing.id,
    name: String(draft.name || "").trim(),
    eventTypes: draft.eventTypes?.length ? [...draft.eventTypes] : ["all"],
    trigger: draft.trigger || "days_before_event",
    triggerDays: triggerNeedsDays(draft.trigger) ? Math.max(1, Number(draft.triggerDays) || 1) : (existing.triggerDays ?? draft.triggerDays),
    action: first.type === "email_sms" ? "email_sms" : first.type,
    template: cloneTemplate(first.template),
    presetId: first.presetId || draft.presetId || existing.presetId,
    enabled: draft.enabled !== false,
  };
  if (draft.enabledAt || existing.enabledAt) payload.enabledAt = draft.enabledAt || existing.enabledAt;
  if (draft.runCount != null || existing.runCount != null) payload.runCount = draft.runCount ?? existing.runCount ?? 0;
  if (draft.lastRunAt || existing.lastRunAt) payload.lastRunAt = draft.lastRunAt || existing.lastRunAt;
  if (draft.waitDays != null && Number(draft.waitDays) > 0) payload.waitDays = Math.max(1, Number(draft.waitDays) || 1);
  else delete payload.waitDays;
  if (Array.isArray(draft.conditions) && draft.conditions.length) {
    payload.conditions = draft.conditions.map((row) => ({ type: row.type || row }));
  } else {
    delete payload.conditions;
  }
  if (savedActions.length > 1) {
    payload.actions = savedActions.map((row) => ({
      type: row.type,
      template: cloneTemplate(row.template),
      presetId: row.presetId || "",
    }));
  } else {
    delete payload.actions;
  }
  return payload;
}

export function automationActionList(auto = {}) {
  if (Array.isArray(auto.actions) && auto.actions.length) {
    return auto.actions.map((row) => normalizeAction(row, auto.template));
  }
  return [normalizeAction({ type: auto.action || "send_email", template: auto.template, presetId: auto.presetId }, auto.template)];
}

export function automationHasLiveAction(auto = {}) {
  return automationActionList(auto).some((row) => actionIsLive(row.type) && row.type !== "send_sms");
}

export function previewAutomationSentence(draft = {}) {
  const types = draft.eventTypes || [];
  const applies = !types.length || types.includes("all")
    ? "every event"
    : types.map((id) => BUILDER_EVENT_TYPES.find((row) => row.id === id)?.label || id).join(", ");
  const trigger = BUILDER_TRIGGERS.find((row) => row.id === draft.trigger);
  let when = trigger?.label || draft.trigger || "something happens";
  if (trigger?.needsDays && draft.triggerDays != null) when = `${draft.triggerDays} days — ${trigger.label.toLowerCase()}`;
  const wait = draft.waitDays > 0 ? `, wait ${draft.waitDays} day${Number(draft.waitDays) === 1 ? "" : "s"}` : "";
  const condition = (draft.conditions || []).map((row) => BUILDER_CONDITIONS.find((item) => item.id === (row.type || row))?.label || row.type).filter(Boolean);
  const onlyIf = condition.length ? `, only if ${condition.join(" and ").toLowerCase()}` : "";
  const actions = (draft.actions || []).map((row) => BUILDER_ACTIONS.find((item) => item.id === row.type)?.label || row.type);
  const then = actions.length ? actions.join(", then ").toLowerCase() : "do nothing";
  return `${draft.name?.trim() || "Untitled automation"}. For ${applies}, when ${when}${wait}${onlyIf}, CuePoint will ${then}.`;
}
