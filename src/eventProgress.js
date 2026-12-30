/** Progress checklist for events, rentals, and productions. */

function pct(done, total) {
  if (!total) return 0;
  return Math.round((done / total) * 100);
}

function eventChecklist(ev, ctx = {}) {
  const contracts = (ctx.contracts || []).filter((c) => String(c.eventId) === String(ev.id) || String(c.linkedEventId) === String(ev.id));
  const invoices = (ctx.invoices || []).filter((i) => String(i.eventId) === String(ev.id));
  const qs = (ctx.questionnaireInstances || []).filter((q) => String(q.eventId) === String(ev.id));
  const timeline = (ctx.timelines || {})[ev.id] || (ctx.timelines || {})[String(ev.id)] || [];
  const crew = (ctx.crewConfirmations || {})[ev.id] || (ctx.crewConfirmations || {})[String(ev.id)] || {};
  const assigned = (ev.assignedStaffIds || []).length;
  const crewConfirmed = assigned === 0 || Object.values(crew).some((row) => row === true || row?.status === "confirmed" || row?.confirmed);
  return [
    { id: "contract", label: "Contract signed by both", done: contracts.some((c) => c.status === "Signed" && (c.djSigned || c.ownerSignature || c.signedBy)) || contracts.some((c) => c.status === "Signed") },
    { id: "deposit", label: "Deposit / payments", done: Number(ev.depositPaid || 0) > 0 || invoices.some((i) => Number(i.paid || i.depositPaid || 0) > 0 || i.status === "Paid") },
    { id: "questionnaire", label: "Questionnaire complete", done: qs.some((q) => q.status === "Completed" || q.submittedAt) },
    { id: "timeline", label: "Timeline confirmed", done: timeline.length > 0 && timeline.every((item) => item.status !== "draft" && item.status !== "missing") },
    { id: "music", label: "Music done", done: !!(ev.music?.sections?.some((s) => s.song || s.songs?.length) || ev.music?.mustPlay || ev.music?.firstDance) },
    { id: "crew", label: "Crew confirmed", done: !!crewConfirmed },
    { id: "invoice", label: "Invoice", done: invoices.length > 0 },
  ];
}

function rentalChecklist(rental, ctx = {}) {
  const contracts = (ctx.contracts || []).filter((c) => String(c.rentalId) === String(rental.id) || String(c.id) === String(rental.contractId));
  const invoices = (ctx.invoices || []).filter((i) => String(i.rentalId) === String(rental.id) || String(i.id) === String(rental.invoiceId));
  return [
    { id: "contract", label: "Contract signed", done: contracts.some((c) => c.status === "Signed") },
    { id: "invoice", label: "Invoice", done: invoices.length > 0 },
    { id: "paid", label: "Payment", done: invoices.some((i) => i.status === "Paid" || Number(i.paid || 0) > 0) },
    { id: "gear", label: "Gear assigned", done: (rental.equipmentIds || rental.gearIds || []).length > 0 },
  ];
}

export function computeRecordProgress(record, kind, ctx = {}) {
  const items = kind === "rental" ? rentalChecklist(record, ctx) : eventChecklist(record, ctx);
  const done = items.filter((item) => item.done).length;
  return { pct: pct(done, items.length), done, total: items.length, items };
}

export function progressDelta(previousPct, nextPct, items = [], previousItems = []) {
  const reasons = [];
  for (const item of items) {
    const before = (previousItems || []).find((row) => row.id === item.id);
    if (before && !!before.done !== !!item.done) {
      reasons.push(`${item.label} ${item.done ? "completed" : "reopened"}`);
    }
  }
  return {
    from: previousPct,
    to: nextPct,
    changed: previousPct !== nextPct,
    reasons,
    label: previousPct === nextPct ? `${nextPct}%` : `${previousPct}% -> ${nextPct}%`,
  };
}

function blankish(value) {
  return value == null || value === "" || value === "—";
}

function applyChangeBefore(record, ctx, change) {
  const field = String(change?.field || "").split(".").pop();
  const before = blankish(change?.before) ? "" : change.before;
  const section = String(change?.section || "");
  if (section === "music" || /firstDance|lastDance|mustPlay|doNotPlay|playIfPossible|sections/i.test(field) || /^music\./i.test(String(change?.field || ""))) {
    record.music = { ...(record.music || {}), [field]: before };
    if (!before && field === "firstDance") record.music.firstDance = "";
    if (!before && (field === "mustPlay" || field === "sections")) {
      record.music.mustPlay = "";
      record.music.sections = [];
    }
  }
  if (section === "timeline" || field === "time" || field === "song") {
    const key = record.id;
    const items = [...((ctx.timelines || {})[key] || (ctx.timelines || {})[String(key)] || [])];
    if (items.length) {
      items[0] = { ...items[0], [field === "song" ? "song" : "time"]: before || items[0][field] };
      if (change?.after && blankish(change?.before)) items[0] = { ...items[0], status: "draft" };
      ctx.timelines = { ...(ctx.timelines || {}), [key]: items, [String(key)]: items };
    }
  }
  if (section === "questionnaire") {
    const rows = [...(ctx.questionnaireInstances || [])];
    ctx.questionnaireInstances = rows.map((row) => (
      String(row.eventId) === String(record.id)
        ? { ...row, status: "In progress", submittedAt: null }
        : row
    ));
  }
}

export function revertPlanningChanges(record, ctx = {}, changes = []) {
  const nextRecord = { ...(record || {}), music: { ...((record && record.music) || {}) } };
  const nextCtx = {
    ...ctx,
    timelines: { ...(ctx.timelines || {}) },
    questionnaireInstances: [...(ctx.questionnaireInstances || [])],
  };
  for (const change of changes || []) applyChangeBefore(nextRecord, nextCtx, change);
  return { record: nextRecord, ctx: nextCtx };
}

export function planningChangesForRecord(store, recordId) {
  if (recordId == null) return [];
  if (Array.isArray(store)) {
    return store.filter((row) => String(row?.eventId ?? row?.recordId ?? "") === String(recordId));
  }
  const rows = store?.[String(recordId)] || store?.[recordId] || [];
  return Array.isArray(rows) ? rows.filter(Boolean) : [];
}

export function firstViewProgressDelta(current, record, kind, ctx = {}, changes = []) {
  const rows = Array.isArray(changes) ? changes.filter(Boolean) : [];
  if (!rows.length) return null;
  const reverted = revertPlanningChanges(record, ctx, rows);
  const previous = computeRecordProgress(reverted.record, kind, reverted.ctx);
  const delta = progressDelta(previous.pct, current.pct, current.items, previous.items);
  const summaries = rows.map((row) => row.summary || (row.field ? `${row.field} ${row.before || "—"} -> ${row.after || "—"}` : "")).filter(Boolean);
  if (delta.reasons.length || delta.changed) {
    return {
      ...delta,
      reasons: delta.reasons.length ? delta.reasons : summaries.slice(0, 3),
      label: delta.changed ? delta.label : `${previous.pct}% -> ${current.pct}%`,
    };
  }
  if (!summaries.length) return null;
  return {
    ...delta,
    changed: true,
    reasons: summaries.slice(0, 3),
    label: previous.pct === current.pct ? `${current.pct}%` : `${previous.pct}% -> ${current.pct}%`,
  };
}

export function upcomingProgressRows({ events = [], rentals = [], today, businesses = [], businessId = "all", ctx = {} } = {}) {
  const day = today || new Date().toISOString().slice(0, 10);
  const matchBiz = (row) => !businessId || businessId === "all" || String(row.businessId || "") === String(businessId);
  const rows = [];
  for (const ev of events || []) {
    if (!ev?.date || ev.date < day) continue;
    if (!matchBiz(ev)) continue;
    const kind = /production/i.test(ev.type || ev.eventType || "") ? "production" : "event";
    rows.push({
      id: `event:${ev.id}`,
      kind,
      record: ev,
      title: ev.name || "Event",
      date: ev.date,
      businessId: ev.businessId || "",
      progress: computeRecordProgress(ev, "event", ctx),
    });
  }
  for (const rental of rentals || []) {
    const date = rental.startDate || rental.date;
    if (!date || date < day) continue;
    if (!matchBiz(rental)) continue;
    rows.push({
      id: `rental:${rental.id}`,
      kind: "rental",
      record: rental,
      title: rental.eventName || rental.name || rental.client || "Rental",
      date,
      businessId: rental.businessId || "",
      progress: computeRecordProgress(rental, "rental", ctx),
    });
  }
  rows.sort((a, b) => String(a.date).localeCompare(String(b.date)));
  return rows;
}
