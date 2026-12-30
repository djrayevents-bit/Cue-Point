/**
 * CuePoint Automations engine (V1)
 * Client-side scan + idempotent sends via /api/send-email.
 */

import { isEmailOptedOutInStore, optedOutNote } from "./contactPrivacy.js";
import { invoiceBalanceDue } from "./invoiceCore.js";
import { automationActionList, automationHasLiveAction } from "./automationBuilder.js";

const DAY_MS = 24 * 60 * 60 * 1000;

export const mergeAutomationText = (text, vars = {}) => {
  if (!text) return "";
  let out = String(text);
  const pairs = [
    ["Client Name", vars.clientName],
    ["Event Name", vars.eventName],
    ["Event Date", vars.eventDate],
    ["Venue Name", vars.venueName],
    ["DJ Name", vars.djName],
    ["Due Date", vars.dueDate],
    ["Portal Link", vars.portalLink],
    ["Business Name", vars.businessName],
    ["{{client_name}}", vars.clientFirst || vars.clientName],
    ["{{client_first_name}}", vars.clientFirst || vars.clientName],
    ["{{client_full_name}}", vars.clientName],
    ["{{event_name}}", vars.eventName],
    ["{{event_date}}", vars.eventDate],
    ["{{days_until_event}}", vars.daysUntilEvent],
    ["{{venue}}", vars.venueName],
    ["{{dj_name}}", vars.djName],
    ["{{due_date}}", vars.dueDate],
    ["{{portal_link}}", vars.portalLink],
    ["{{business_name}}", vars.businessName],
    ["{client_first_name}", vars.clientFirst || vars.clientName],
    ["{client_name}", vars.clientName],
    ["{event_name}", vars.eventName],
    ["{event_date}", vars.eventDate],
    ["{days_until_event}", vars.daysUntilEvent],
    ["{venue}", vars.venueName],
    ["{dj_name}", vars.djName],
    ["{due_date}", vars.dueDate],
    ["{portal_link}", vars.portalLink],
    ["{business_name}", vars.businessName],
  ];
  for (const [token, val] of pairs) {
    if (val == null || val === "") continue;
    out = out.split(token).join(String(val));
  }
  return out;
};

export const automationRunKey = (automationId, trigger, entityType, entityId, bucket = "once") =>
  `${automationId}:${trigger}:${entityType}:${entityId}:${bucket}`;

const todayISO = () => new Date().toISOString().slice(0, 10);

const parseDateOnly = (ds) => {
  if (!ds) return null;
  const s = String(ds).slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
  const d = new Date(s + "T12:00:00");
  return Number.isNaN(d.getTime()) ? null : d;
};

const daysUntil = (dateStr) => {
  const d = parseDateOnly(dateStr);
  if (!d) return null;
  const today = parseDateOnly(todayISO());
  return Math.round((d - today) / DAY_MS);
};

const entityEmail = (entity, type) => {
  if (!entity) return "";
  if (type === "lead") return String(entity.email || entity.clientEmail || "").trim();
  if (type === "event") {
    const fromContact = (entity.contacts || []).map((c) => c?.email).find(Boolean);
    return String(entity.clientEmail || entity.email || fromContact || "").trim();
  }
  if (type === "contract") return String(entity.email || entity.clientEmail || "").trim();
  if (type === "invoice") return String(entity.email || entity.clientEmail || "").trim();
  if (type === "questionnaire") return String(entity.clientEmail || entity.email || "").trim();
  return "";
};

const buildVars = ({ entity, type, profile, events, portalLink }) => {
  const djName = profile?.djName || profile?.businessName || profile?.fullName || "Your DJ";
  const businessName = profile?.businessName || djName;
  let clientName = "";
  let eventName = "";
  let eventDate = "";
  let venueName = "";
  let dueDate = "";

  if (type === "lead") {
    clientName = entity.name || entity.client || "";
    eventName = entity.event || entity.eventType || "your event";
    eventDate = entity.eventDate || entity.date || "";
    venueName = entity.venue || "";
  } else if (type === "event") {
    clientName = entity.client || "";
    eventName = entity.name || "";
    eventDate = entity.date || "";
    venueName = entity.venue || "";
  } else if (type === "contract") {
    clientName = entity.client || "";
    eventName = entity.event || entity.eventName || "";
    eventDate = entity.eventDate || "";
    const ev = (events || []).find((e) => String(e.id) === String(entity.eventId || entity.linkedEventId));
    if (ev) {
      venueName = ev.venue || "";
      if (!eventDate) eventDate = ev.date || "";
      if (!clientName) clientName = ev.client || "";
    }
  } else if (type === "invoice") {
    clientName = entity.client || "";
    eventName = entity.event || entity.eventName || "";
    dueDate = entity.due || entity.dueDate || "";
    const ev = (events || []).find((e) => String(e.id) === String(entity.eventId || entity.linkedEventId));
    if (ev) {
      venueName = ev.venue || "";
      eventDate = ev.date || "";
      if (!clientName) clientName = ev.client || "";
      if (!eventName) eventName = ev.name || "";
    }
  } else if (type === "questionnaire") {
    clientName = entity.client || "";
    eventName = entity.event || "";
    const ev = (events || []).find((e) => String(e.id) === String(entity.eventId));
    if (ev) {
      eventDate = ev.date || "";
      venueName = ev.venue || "";
      if (!clientName) clientName = ev.client || "";
      if (!eventName) eventName = ev.name || "";
    }
  }

  const clientFirst = clientName ? String(clientName).split(" ")[0] : "there";
  const daysLeft = eventDate ? daysUntil(eventDate) : null;
  return {
    clientName: clientName || "there",
    clientFirst,
    eventName: eventName || "your event",
    eventDate: eventDate || "your event date",
    daysUntilEvent: daysLeft == null ? "" : String(Math.max(0, daysLeft)),
    venueName: venueName || "the venue",
    djName,
    businessName,
    dueDate: dueDate || "the due date",
    portalLink: portalLink || "",
  };
};

const normalizeEventType = (t) => String(t || "").trim().toLowerCase();

/** True if automation applies to this entity's event type (or all types). */
export const automationAppliesToEntity = (auto, entity, entityType, events = []) => {
  const types = auto?.eventTypes;
  if (!types || !types.length || types.includes("all") || types.includes("Every event")) return true;
  let raw = "";
  if (entityType === "event") raw = entity?.type || entity?.eventType || "";
  else if (entityType === "lead") raw = entity?.event || entity?.eventType || entity?.type || "";
  else {
    const eid = entity?.eventId ?? entity?.linkedEventId;
    const ev = eid != null ? (events || []).find((e) => String(e.id) === String(eid)) : null;
    raw = ev?.type || entity?.eventType || entity?.event || "";
  }
  const n = normalizeEventType(raw);
  return types.some((t) => {
    const nt = normalizeEventType(t);
    if (!nt || nt === "all") return true;
    if (n === nt) return true;
    if (nt.includes("wedding") && n.includes("wedding")) return true;
    if (nt.includes("corporate") && n.includes("corporate")) return true;
    if ((nt.includes("quince") || nt.includes("sweet")) && (n.includes("quince") || n.includes("sweet"))) return true;
    if ((nt.includes("private") || nt.includes("party") || nt.includes("birthday")) && (n.includes("party") || n.includes("birthday") || n.includes("private"))) return true;
    return false;
  });
};

const relatedEvent = (entity, entityType, events = []) => {
  if (entityType === "event") return entity;
  const eid = entity?.eventId ?? entity?.linkedEventId;
  if (eid == null) return null;
  return (events || []).find((e) => String(e.id) === String(eid)) || null;
};

const triggerMomentMs = (auto, entity, entityType) => {
  const trigger = auto?.trigger;
  if (trigger === "days_before_event" || trigger === "event_7d" || trigger === "event_1d") {
    const date = parseDateOnly(entity?.date);
    if (!date) return null;
    const days = trigger === "event_7d" ? 7 : trigger === "event_1d" ? 1 : Math.max(0, Number(auto.triggerDays) || 0);
    return date.getTime() - days * DAY_MS;
  }
  if (trigger === "days_after_event" || trigger === "event_completed") {
    const date = parseDateOnly(entity?.date);
    if (!date) return null;
    const days = trigger === "days_after_event" ? Math.max(0, Number(auto.triggerDays) || 2) : 0;
    return date.getTime() + days * DAY_MS;
  }
  if (trigger === "balance_due_days") {
    const due = parseDateOnly(entity?.due || entity?.dueDate);
    if (!due) return null;
    return due.getTime() - Math.max(0, Number(auto.triggerDays) || 14) * DAY_MS;
  }
  if (trigger === "lead_no_reply") {
    const created = entityCreatedMs(entity);
    if (created == null) return null;
    return created + Math.max(1, Number(auto.triggerDays) || 1) * DAY_MS;
  }
  return entityCreatedMs(entity);
};

const DAY_MATCH_TRIGGERS = new Set([
  "days_before_event",
  "days_after_event",
  "event_7d",
  "event_1d",
  "balance_due_days",
]);

export const automationWaitReady = (auto, entity, entityType, now = Date.now()) => {
  const waitDays = Math.max(0, Number(auto?.waitDays) || 0);
  if (!waitDays) return true;
  // Exact-day triggers already shift their match day by waitDays.
  if (DAY_MATCH_TRIGGERS.has(auto?.trigger)) return true;
  const started = triggerMomentMs(auto, entity, entityType);
  if (started == null) return true;
  return now >= started + waitDays * DAY_MS;
};

export const automationConditionsPass = (auto, entity, entityType, ctx = {}) => {
  const conditions = Array.isArray(auto?.conditions) ? auto.conditions : [];
  if (!conditions.length) return true;
  const events = ctx.events || [];
  const event = relatedEvent(entity, entityType, events);
  const eventId = event?.id ?? (entityType === "event" ? entity?.id : entity?.eventId ?? entity?.linkedEventId);
  return conditions.every((row) => {
    const type = row?.type || row;
    if (type === "questionnaire_incomplete") {
      const qs = (ctx.questionnaireInstances || []).filter((q) => String(q.eventId) === String(eventId));
      return !qs.some((q) => q.status === "Completed" || q.submittedAt);
    }
    if (type === "balance_due") {
      const invoices = (ctx.invoices || []).filter((inv) => String(inv.eventId) === String(eventId) || String(inv.id) === String(entity?.id));
      if (entityType === "invoice") return invoiceBalanceDue(entity) > 0 && entity?.status !== "Paid";
      return invoices.some((inv) => inv.status !== "Paid" && inv.status !== "Void" && invoiceBalanceDue(inv) > 0);
    }
    if (type === "contract_unsigned") {
      const contracts = (ctx.contracts || []).filter((c) => String(c.eventId) === String(eventId) || String(c.linkedEventId) === String(eventId) || String(c.id) === String(entity?.id));
      if (entityType === "contract") return entity?.status !== "Signed";
      return !contracts.some((c) => c.status === "Signed");
    }
    if (type === "has_email") {
      return !!entityEmail(entity, entityType);
    }
    return true;
  });
};

const eventDisablesAutomation = (entity, entityType, auto, events = []) => {
  if (!auto?.id) return false;
  const id = String(auto.id);
  if (entityType === "event") {
    return (entity?.disabledAutomationIds || []).some((x) => String(x) === id);
  }
  const eid = entity?.eventId ?? entity?.linkedEventId;
  if (eid == null) return false;
  const ev = (events || []).find((e) => String(e.id) === String(eid));
  return (ev?.disabledAutomationIds || []).some((x) => String(x) === id);
};

const IMMEDIATE_TRIGGERS = new Set([
  "lead_added",
  "event_created",
  "contract_sent",
  "contract_signed",
  "invoice_sent",
  "invoice_paid",
  "questionnaire_done",
]);

const entityCreatedMs = (entity) => {
  const raw = entity?.createdAt || entity?.created || entity?.addedAt || null;
  if (raw) {
    const t = new Date(raw).getTime();
    if (!Number.isNaN(t)) return t;
  }
  // Many CuePoint ids are Date.now() at create time
  const idNum = Number(entity?.id);
  if (Number.isFinite(idNum) && idNum > 1e12) return idNum;
  return null;
};

/**
 * Collect candidate firings for one automation against current CRM data.
 */
export const collectAutomationCandidates = (auto, ctx) => {
  if (!auto?.enabled || !automationHasLiveAction(auto)) return [];
  const {
    events = [],
    leads = [],
    contracts = [],
    invoices = [],
    questionnaireInstances = [],
  } = ctx;
  const trigger = auto.trigger;
  const out = [];
  const enabledMs = auto.enabledAt ? new Date(auto.enabledAt).getTime() : null;

  const push = (entityType, entity, bucket = "once") => {
    if (!automationAppliesToEntity(auto, entity, entityType, events)) return;
    if (eventDisablesAutomation(entity, entityType, auto, events)) return;
    if (!automationWaitReady(auto, entity, entityType)) return;
    if (!automationConditionsPass(auto, entity, entityType, ctx)) return;
    if (IMMEDIATE_TRIGGERS.has(trigger) && enabledMs && !Number.isNaN(enabledMs)) {
      const created = entityCreatedMs(entity);
      // Skip historical rows when we know they predate enable (prevents backfill spam).
      if (created != null && created < enabledMs) return;
    }
    out.push({
      entityType,
      entityId: entity.id,
      entity,
      bucket,
    });
  };

  const daysN = Math.max(0, Number(auto.triggerDays) || 0);
  const waitDays = Math.max(0, Number(auto.waitDays) || 0);

  if (trigger === "lead_added") {
    (leads || []).forEach((l) => push("lead", l));
  } else if (trigger === "lead_no_reply") {
    const waitDays = daysN || 1;
    (leads || [])
      .filter((l) => {
        if (["Booked", "Lost", "Converted"].includes(l.status) || l.stage === "Booked") return false;
        const created = entityCreatedMs(l);
        if (created == null) return false;
        return (Date.now() - created) >= waitDays * DAY_MS;
      })
      .forEach((l) => push("lead", l, `noreply_${waitDays}`));
  } else if (trigger === "event_created") {
    (events || []).forEach((e) => push("event", e));
  } else if (trigger === "contract_sent") {
    (contracts || [])
      .filter((c) => c.status === "Awaiting Signature" || c.status === "Sent" || c.djSigned)
      .forEach((c) => push("contract", c));
  } else if (trigger === "contract_signed") {
    (contracts || []).filter((c) => c.status === "Signed").forEach((c) => push("contract", c));
  } else if (trigger === "invoice_sent") {
    (invoices || [])
      .filter((i) => i.status === "Unpaid" || i.status === "Sent" || i.status === "Partial")
      .forEach((i) => push("invoice", i));
  } else if (trigger === "invoice_paid" || trigger === "payment_received") {
    (invoices || []).filter((i) => i.status === "Paid").forEach((i) => push("invoice", i));
  } else if (trigger === "questionnaire_done") {
    (questionnaireInstances || [])
      .filter((q) => q.status === "Completed")
      .forEach((q) => push("questionnaire", q));
  } else if (trigger === "event_7d" || (trigger === "days_before_event" && daysN === 7)) {
    (events || [])
      .filter((e) => ["Confirmed", "Pending"].includes(e.status) && daysUntil(e.date) === Math.max(0, 7 - waitDays))
      .forEach((e) => push("event", e, e.date || todayISO()));
  } else if (trigger === "event_1d" || (trigger === "days_before_event" && daysN === 1)) {
    (events || [])
      .filter((e) => ["Confirmed", "Pending"].includes(e.status) && daysUntil(e.date) === Math.max(0, 1 - waitDays))
      .forEach((e) => push("event", e, e.date || todayISO()));
  } else if (trigger === "days_before_event") {
    const fireDays = Math.max(0, daysN - waitDays);
    (events || [])
      .filter((e) => ["Confirmed", "Pending"].includes(e.status) && daysUntil(e.date) === fireDays)
      .forEach((e) => push("event", e, `${e.date || todayISO()}_${daysN}`));
  } else if (trigger === "days_after_event") {
    const after = (daysN || 2) + waitDays;
    (events || [])
      .filter((e) => ["Confirmed", "Pending"].includes(e.status) && daysUntil(e.date) === -after)
      .forEach((e) => push("event", e, `after_${e.date || todayISO()}_${after}`));
  } else if (trigger === "event_completed") {
    (events || [])
      .filter((e) => ["Confirmed", "Pending"].includes(e.status) && daysUntil(e.date) != null && daysUntil(e.date) < 0)
      .forEach((e) => push("event", e, e.date || "past"));
  } else if (trigger === "balance_due_days") {
    const before = daysN || 14;
    (invoices || [])
      .filter((i) => {
        if (i.status === "Paid" || i.status === "Draft" || i.status === "Void") return false;
        if (invoiceBalanceDue(i) <= 0) return false;
        const due = i.due || i.dueDate;
        return daysUntil(due) === Math.max(0, before - waitDays);
      })
      .forEach((i) => push("invoice", i, `${i.due || i.dueDate || todayISO()}_${before}`));
  } else if (trigger === "invoice_overdue") {
    (invoices || [])
      .filter((i) => {
        if (i.status === "Paid" || i.status === "Draft" || i.status === "Void") return false;
        if (invoiceBalanceDue(i) <= 0) return false;
        if (i.status === "Overdue") return true;
        const due = i.due || i.dueDate;
        const d = daysUntil(due);
        return d != null && d < 0;
      })
      .forEach((i) => push("invoice", i, (i.due || i.dueDate || todayISO())));
  }

  return out;
};

/**
 * Resolve portal link for questionnaire / portal nudges when possible.
 */
export const resolvePortalLinkForEntity = (entity, type, ctx) => {
  const { profile, portalTokens, setPortalTokens, getEventPortalShareUrl } = ctx;
  if (typeof getEventPortalShareUrl !== "function") return "";
  let eventId = null;
  if (type === "event") eventId = entity.id;
  else if (type === "contract") eventId = entity.eventId ?? entity.linkedEventId;
  else if (type === "questionnaire") eventId = entity.eventId;
  else if (type === "invoice") eventId = entity.eventId ?? entity.linkedEventId;
  if (eventId == null || eventId === "") return "";
  try {
    const page = type === "questionnaire" ? "questionnaire" : undefined;
    return getEventPortalShareUrl(profile, eventId, portalTokens, setPortalTokens, page) || "";
  } catch {
    return "";
  }
};

/**
 * Mark current candidates as already handled so enabling rules / first install
 * does not backfill-spam historical leads/events. Returns merged runs map.
 */
export function seedBaselineAutomationRuns(automations, ctx, existingRuns = {}) {
  const runs = { ...(existingRuns || {}) };
  const stamp = new Date().toISOString();
  for (const auto of automations || []) {
    if (!auto?.enabled || !automationHasLiveAction(auto)) continue;
    const candidates = collectAutomationCandidates(auto, ctx);
    for (const cand of candidates) {
      const key = automationRunKey(auto.id, auto.trigger, cand.entityType, cand.entityId, cand.bucket);
      if (!runs[key]) runs[key] = stamp;
    }
  }
  return runs;
}

/**
 * Run all enabled automations once. Mutates persistence via callbacks.
 * Returns summary { ran, sent, skipped, failed, logs[] }.
 */
export async function runAutomationScan({
  automations,
  automationRuns,
  setAutomationRuns,
  setAutomations,
  setAutomationRunLog,
  setDashboardTodos,
  setEvents,
  setLeads,
  sendClientEmail,
  setEmailSendLog,
  profile,
  events,
  leads,
  contracts,
  invoices,
  questionnaireInstances,
  portalTokens,
  setPortalTokens,
  getEventPortalShareUrl,
  pausedAll,
  clients,
  rentals,
}) {

  const summary = { ran: 0, sent: 0, skipped: 0, failed: 0, logs: [] };
  if (pausedAll) return summary;

  const list = (automations && automations.length > 0) ? automations : [];
  const runs = { ...(automationRuns || {}) };
  const nowIso = new Date().toISOString();

  const appendLog = (entry) => {
    summary.logs.push(entry);
    if (typeof setAutomationRunLog === "function") {
      setAutomationRunLog((prev) => [entry, ...(Array.isArray(prev) ? prev : [])].slice(0, 300));
    }
  };

  const markRun = (key) => {
    runs[key] = nowIso;
  };

  for (const auto of list) {
    if (!auto.enabled) continue;
    if (!automationHasLiveAction(auto)) continue; // SMS channel not live yet
    // email_sms runs the email half today; text half lands when SMS is live

    const candidates = collectAutomationCandidates(auto, {
      events, leads, contracts, invoices, questionnaireInstances,
    });
    const actionSteps = automationActionList(auto).filter((step) => step.type !== "send_sms");
    const multiAction = actionSteps.length > 1;

    for (const cand of candidates) {
      for (let actionIdx = 0; actionIdx < actionSteps.length; actionIdx += 1) {
      const actionStep = actionSteps[actionIdx];
      summary.ran += 1;
      const legacyKey = automationRunKey(auto.id, auto.trigger, cand.entityType, cand.entityId, cand.bucket);
      const key = multiAction
        ? automationRunKey(auto.id, auto.trigger, cand.entityType, cand.entityId, `${cand.bucket}:a${actionIdx}`)
        : legacyKey;
      if (runs[key] || (multiAction && actionIdx === 0 && runs[legacyKey])) {
        // Idempotent hits are counted but not logged (would flood the run log on every scan).
        summary.skipped += 1;
        continue;
      }

      const portalLink = resolvePortalLinkForEntity(cand.entity, cand.entityType, {
        profile, portalTokens, setPortalTokens, getEventPortalShareUrl,
      });
      const vars = buildVars({
        entity: cand.entity,
        type: cand.entityType,
        profile,
        events,
        portalLink,
      });

      // Action: send_questionnaire requires portal link → email it
      let action = actionStep.type || auto.action;
      let template = actionStep.template || auto.template || { subject: "", body: "" };
      if (action === "send_questionnaire") {
        if (!portalLink) {
          summary.skipped += 1;
          appendLog({
            id: `arl_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
            automationId: auto.id,
            automationName: auto.name,
            trigger: auto.trigger,
            action,
            entityType: cand.entityType,
            entityId: cand.entityId,
            status: "skipped",
            error: "no portal link",
            timestamp: nowIso,
          });
          continue;
        }
        action = "send_email";
        template = {
          subject: template.subject || "Your event questionnaire",
          body: template.body || `Hi Client Name,\n\nPlease fill out your questionnaire here:\nPortal Link\n\nThanks!\nDJ Name`,
        };
      }
      if (action === "send_invoice") {
        action = "send_email";
        template = {
          subject: template.subject || "Invoice reminder — Event Name",
          body: template.body || `Hi Client Name,\n\nFriendly reminder about your invoice for Event Name. Due Date: Due Date.\n\nDJ Name`,
        };
      }
      if (action === "email_sms") {
        // SMS half not live yet — run email path today.
        action = "send_email";
      }

      const subject = mergeAutomationText(template.subject || auto.name || "Message from your DJ", vars);
      const body = mergeAutomationText(template.body || "", vars);
      const to = entityEmail(cand.entity, cand.entityType);

      try {
        if (action === "send_email") {
          if (to && isEmailOptedOutInStore(to, { clients, leads, events, rentals, contracts, invoices })) {
            summary.skipped += 1;
            appendLog({
              id: `arl_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
              automationId: auto.id,
              automationName: auto.name,
              trigger: auto.trigger,
              action,
              entityType: cand.entityType,
              entityId: cand.entityId,
              to,
              subject,
              status: "skipped",
              error: optedOutNote(to),
              timestamp: nowIso,
            });
            continue;
          }
          if (!to || !to.includes("@")) {
            summary.skipped += 1;
            appendLog({
              id: `arl_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
              automationId: auto.id,
              automationName: auto.name,
              trigger: auto.trigger,
              action,
              entityType: cand.entityType,
              entityId: cand.entityId,
              status: "skipped",
              error: "no recipient email",
              timestamp: nowIso,
            });
            continue;
          }
          const result = await sendClientEmail({
            to,
            subject,
            text: body,
            context: {
              source: "automation",
              automationId: auto.id,
              trigger: auto.trigger,
              entityType: cand.entityType,
              entityId: cand.entityId,
            },
            setEmailSendLog,
          });
          if (!result.ok) {
            summary.failed += 1;
            appendLog({
              id: `arl_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
              automationId: auto.id,
              automationName: auto.name,
              trigger: auto.trigger,
              action,
              entityType: cand.entityType,
              entityId: cand.entityId,
              to,
              subject,
              status: "failed",
              error: result.error || "send failed",
              timestamp: nowIso,
            });
            continue;
          }
          markRun(key);
          summary.sent += 1;
          if (typeof setAutomations === "function") {
            setAutomations((prev) => (prev || []).map((a) =>
              String(a.id) === String(auto.id)
                ? { ...a, runCount: (Number(a.runCount) || 0) + 1, lastRunAt: nowIso }
                : a
            ));
          }
          appendLog({
            id: `arl_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
            automationId: auto.id,
            automationName: auto.name,
            trigger: auto.trigger,
            action,
            entityType: cand.entityType,
            entityId: cand.entityId,
            to,
            subject,
            status: "sent",
            timestamp: nowIso,
          });
        } else if (action === "create_task") {
          const title = subject || body.slice(0, 80) || auto.name;
          if (typeof setDashboardTodos === "function") {
            setDashboardTodos((prev) => [{
              id: Date.now() + Math.random(),
              title,
              notes: body,
              priority: "Normal",
              dueDate: "",
              eventId: cand.entityType === "event" ? cand.entityId : (cand.entity?.eventId || ""),
              completedAt: null,
              source: "automation",
              automationId: auto.id,
            }, ...(prev || [])]);
          }
          markRun(key);
          summary.sent += 1;
          if (typeof setAutomations === "function") {
            setAutomations((prev) => (prev || []).map((a) =>
              String(a.id) === String(auto.id)
                ? { ...a, runCount: (Number(a.runCount) || 0) + 1, lastRunAt: nowIso }
                : a
            ));
          }
          appendLog({
            id: `arl_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
            automationId: auto.id,
            automationName: auto.name,
            trigger: auto.trigger,
            action,
            entityType: cand.entityType,
            entityId: cand.entityId,
            subject: title,
            status: "sent",
            timestamp: nowIso,
          });
        } else if (action === "internal_note") {
          const note = body || subject || auto.name;
          const stamp = new Date().toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
          if (cand.entityType === "event" && typeof setEvents === "function") {
            setEvents((prev) => (prev || []).map((e) => String(e.id) === String(cand.entityId)
              ? { ...e, notes: [e.notes, `[Automation] ${note} (${stamp})`].filter(Boolean).join("\n") }
              : e));
          } else if (cand.entityType === "lead" && typeof setLeads === "function") {
            setLeads((prev) => (prev || []).map((l) => String(l.id) === String(cand.entityId)
              ? { ...l, note: [l.note, `[Automation] ${note} (${stamp})`].filter(Boolean).join("\n") }
              : l));
          } else {
            summary.skipped += 1;
            appendLog({
              id: `arl_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
              automationId: auto.id,
              automationName: auto.name,
              trigger: auto.trigger,
              action,
              entityType: cand.entityType,
              entityId: cand.entityId,
              status: "skipped",
              error: "unsupported entity for note",
              timestamp: nowIso,
            });
            continue;
          }
          markRun(key);
          summary.sent += 1;
          if (typeof setAutomations === "function") {
            setAutomations((prev) => (prev || []).map((a) =>
              String(a.id) === String(auto.id)
                ? { ...a, runCount: (Number(a.runCount) || 0) + 1, lastRunAt: nowIso }
                : a
            ));
          }
          appendLog({
            id: `arl_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
            automationId: auto.id,
            automationName: auto.name,
            trigger: auto.trigger,
            action,
            entityType: cand.entityType,
            entityId: cand.entityId,
            subject: note.slice(0, 80),
            status: "sent",
            timestamp: nowIso,
          });
        } else {
          summary.skipped += 1;
          appendLog({
            id: `arl_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
            automationId: auto.id,
            automationName: auto.name,
            trigger: auto.trigger,
            action,
            entityType: cand.entityType,
            entityId: cand.entityId,
            status: "skipped",
            error: "action not supported",
            timestamp: nowIso,
          });
        }
      } catch (err) {
        summary.failed += 1;
        appendLog({
          id: `arl_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          automationId: auto.id,
          automationName: auto.name,
          trigger: auto.trigger,
          action: actionStep.type || auto.action,
          entityType: cand.entityType,
          entityId: cand.entityId,
          status: "failed",
          error: err?.message || "unexpected error",
          timestamp: nowIso,
        });
      }
      }
    }
  }

  if (typeof setAutomationRuns === "function") {
    setAutomationRuns(runs);
  }
  return summary;
}
