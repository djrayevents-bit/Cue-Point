/** Keep questionnaire-link answers on the event record Event details reads. */

export function isRentalQuestionnaire(row) {
  return !!(row && (row.kind === "rental" || (row.rentalId != null && String(row.rentalId) !== "")));
}

export function instanceLinksToEvent(row, eventId) {
  if (!row || isRentalQuestionnaire(row) || eventId == null || eventId === "") return false;
  if (row.eventId != null && row.eventId !== "") return String(row.eventId) === String(eventId);
  if (row.linkedEventId != null && row.linkedEventId !== "") return String(row.linkedEventId) === String(eventId);
  return false;
}

export function answerText(value) {
  if (value == null) return "";
  if (typeof value === "object") return String(value.answer ?? value.value ?? value.text ?? "").trim();
  return String(value).trim();
}

export function normalizeAnswerMap(answers = {}) {
  const out = {};
  if (!answers || typeof answers !== "object") return out;
  for (const [key, value] of Object.entries(answers)) {
    if (String(key).startsWith("__")) {
      out[key] = value;
      continue;
    }
    const text = answerText(value);
    if (!text) continue;
    out[key] = typeof value === "object" && value ? { ...value, answer: text } : { answer: text };
  }
  return out;
}

export function filledAnswerCount(answers) {
  return Object.entries(normalizeAnswerMap(answers)).filter(([key]) => !String(key).startsWith("__")).length;
}

export function eventQuestionnaireInstances(list, eventId) {
  return (list || []).filter((row) => instanceLinksToEvent(row, eventId));
}

/** Prefer the instance Event details already points at, otherwise the one with the most answers. */
export function bestEventQuestionnaireInstance(list, eventId, instanceId = null) {
  const rows = eventQuestionnaireInstances(list, eventId);
  if (!rows.length) return null;
  if (instanceId != null && instanceId !== "") {
    const byId = rows.find((row) => String(row.id) === String(instanceId));
    if (byId && filledAnswerCount(byId.answers) > 0) return byId;
  }
  return [...rows].sort((a, b) => filledAnswerCount(b.answers) - filledAnswerCount(a.answers))[0];
}

export function mergedEventQuestionnaireAnswers({ eventId, questionnaireAnswers = {}, questionnaireInstances = [], instanceId = null } = {}) {
  const stored = questionnaireAnswers?.[eventId] || questionnaireAnswers?.[String(eventId)] || {};
  const inst = bestEventQuestionnaireInstance(questionnaireInstances, eventId, instanceId || stored.__instanceId);
  const fromInstance = normalizeAnswerMap(inst?.answers || {});
  const fromStored = normalizeAnswerMap(stored);
  const merged = { ...fromStored, ...fromInstance };
  const meta = {};
  for (const [key, value] of Object.entries(stored)) {
    if (String(key).startsWith("__")) meta[key] = value;
  }
  return {
    ...merged,
    ...meta,
    __templateId: meta.__templateId || inst?.templateId || "",
    __instanceId: meta.__instanceId || inst?.id || "",
  };
}

/** Copy link answers onto questionnaireAnswers so Event details and timeline drafts can read them. */
export function recoverQuestionnaireAnswers(questionnaireAnswers = {}, questionnaireInstances = []) {
  const next = { ...(questionnaireAnswers || {}) };
  let changed = false;
  const eventIds = new Set();
  for (const row of questionnaireInstances || []) {
    if (isRentalQuestionnaire(row)) continue;
    const id = row.eventId ?? row.linkedEventId;
    if (id == null || id === "") continue;
    eventIds.add(String(id));
  }
  for (const eventId of eventIds) {
    const current = next[eventId] || next[Number(eventId)] || {};
    const merged = mergedEventQuestionnaireAnswers({
      eventId,
      questionnaireAnswers: next,
      questionnaireInstances,
      instanceId: current.__instanceId,
    });
    const before = filledAnswerCount(current);
    const after = filledAnswerCount(merged);
    if (after > before || String(current.__instanceId || "") !== String(merged.__instanceId || "")) {
      next[eventId] = merged;
      changed = true;
    }
  }
  return { answers: next, changed };
}

/** Keep the richer answer set when a portal write would otherwise replace a filled instance. */
export function mergeQuestionnaireInstanceWrite(existing = [], incoming = [], eventId) {
  const isRental = (row) => isRentalQuestionnaire(row);
  const links = (row) => instanceLinksToEvent(row, eventId);
  const others = (existing || []).filter((row) => isRental(row) || !links(row));
  const previous = (existing || []).filter((row) => !isRental(row) && links(row));
  const nextIncoming = (Array.isArray(incoming) ? incoming : [])
    .filter((row) => !isRental(row) && (links(row) || row?.eventId == null || row?.eventId === ""))
    .map((row) => ({ ...row, eventId: row?.eventId ?? eventId }));

  const byId = new Map();
  for (const row of previous) byId.set(String(row.id), row);
  for (const row of nextIncoming) {
    const prev = byId.get(String(row.id));
    if (!prev) {
      byId.set(String(row.id), row);
      continue;
    }
    const prevAnswers = normalizeAnswerMap(prev.answers);
    const nextAnswers = normalizeAnswerMap(row.answers);
    const answers = filledAnswerCount(nextAnswers) >= filledAnswerCount(prevAnswers)
      ? { ...prevAnswers, ...nextAnswers }
      : { ...nextAnswers, ...prevAnswers };
    byId.set(String(row.id), {
      ...prev,
      ...row,
      eventId: row.eventId ?? prev.eventId ?? eventId,
      answers,
      questions: row.questions?.length ? row.questions : prev.questions,
      sections: row.sections?.length ? row.sections : prev.sections,
    });
  }

  // A stale portal list must not drop an answered instance that was omitted.
  for (const row of previous) {
    if (!byId.has(String(row.id)) && filledAnswerCount(row.answers) > 0) {
      byId.set(String(row.id), row);
    }
  }

  return [...others, ...byId.values()];
}
