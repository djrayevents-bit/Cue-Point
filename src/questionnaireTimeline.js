/** Map questionnaire answers onto draft timeline moments. Never overwrite confirmed items. */

export const QUESTIONNAIRE_TIMELINE_TAG = "from questionnaire";

const MOMENT_RULES = [
  { key: "ceremony", label: "Ceremony", re: /\bceremony\b|\bprocessional\b/i },
  { key: "cocktail", label: "Cocktail hour", re: /cocktail\s*hour|\bcocktails?\b/i },
  { key: "reception", label: "Reception", re: /\breception\b/i },
  { key: "entrance", label: "Grand entrance", re: /grand\s*entrance|\bentrance\b/i },
  { key: "firstDance", label: "First dance", re: /first\s*dance/i },
  { key: "cake", label: "Cake cutting", re: /\bcake\b/i },
  { key: "lastDance", label: "Last dance", re: /last\s*(dance|song)/i },
  { key: "loadIn", label: "Load-in", re: /load[-\s]?in/i },
];

const TIME_RE = /\b(\d{1,2})(?::(\d{2}))?\s*(a\.?m\.?|p\.?m\.?)?\b/i;

export function extractTime(value) {
  const raw = String(value || "").trim();
  if (!raw) return "";
  const iso = raw.match(/\b([01]?\d|2[0-3]):([0-5]\d)\b/);
  if (iso && !/am|pm/i.test(raw)) {
    let h = Number(iso[1]);
    const m = iso[2];
    const ap = h >= 12 ? "PM" : "AM";
    h = h % 12 || 12;
    return `${h}:${m} ${ap}`;
  }
  const m = raw.match(TIME_RE);
  if (!m) return "";
  let hour = Number(m[1]);
  const min = m[2] || "00";
  let ap = (m[3] || "").replace(/\./g, "").toUpperCase();
  if (!ap) {
    if (hour > 12) {
      ap = "PM";
      hour -= 12;
    } else if (hour === 0) {
      ap = "AM";
      hour = 12;
    } else {
      ap = hour >= 8 && hour <= 11 ? "AM" : "PM";
    }
  } else {
    ap = ap.startsWith("P") ? "PM" : "AM";
  }
  if (hour === 0) hour = 12;
  if (hour > 12) hour -= 12;
  return `${hour}:${min} ${ap}`;
}

export function matchMomentRule(questionText) {
  const text = String(questionText || "");
  return MOMENT_RULES.find((rule) => rule.re.test(text)) || null;
}

function answerText(value) {
  if (value == null) return "";
  if (typeof value === "object") return String(value.answer || value.value || value.text || "").trim();
  return String(value).trim();
}

export function mapQuestionnaireToTimeline({ questions = [], answers = {}, eventId } = {}) {
  const drafts = [];
  const missing = [];
  for (const q of questions || []) {
    const rule = matchMomentRule(q?.q || q?.label || q?.text);
    if (!rule) continue;
    const raw = answerText(answers?.[q.id] ?? answers?.[String(q.id)]);
    if (!raw) {
      missing.push({
        key: rule.key,
        label: rule.label,
        questionId: q.id,
        question: q.q || q.label || rule.label,
        status: "missing",
        tag: QUESTIONNAIRE_TIMELINE_TAG,
      });
      continue;
    }
    const time = extractTime(raw);
    drafts.push({
      id: `qtl_${eventId || "ev"}_${rule.key}_${q.id}`,
      key: rule.key,
      time,
      event: rule.label,
      label: rule.label,
      song: time ? raw.replace(TIME_RE, "").replace(/^[\s,–-]+|[\s,–-]+$/g, "") : raw,
      note: "",
      source: "questionnaire",
      sourceQuestionId: q.id,
      sourceAnswer: raw,
      tag: QUESTIONNAIRE_TIMELINE_TAG,
      status: "draft",
      confirmed: false,
    });
  }
  return { drafts, missing };
}

function sameMoment(item, draft) {
  if (!item || !draft) return false;
  if (item.sourceQuestionId != null && draft.sourceQuestionId != null) {
    return String(item.sourceQuestionId) === String(draft.sourceQuestionId);
  }
  const a = String(item.event || item.label || "").toLowerCase();
  const b = String(draft.event || draft.label || "").toLowerCase();
  return a && a === b;
}

export function applyQuestionnaireDrafts(existingItems = [], mapped = { drafts: [], missing: [] }) {
  const items = Array.isArray(existingItems) ? existingItems.map((row) => ({ ...row })) : [];
  const alerts = [];
  for (const draft of mapped.drafts || []) {
    const idx = items.findIndex((item) => sameMoment(item, draft));
    if (idx < 0) {
      items.push(draft);
      continue;
    }
    const current = items[idx];
    if (current.confirmed || current.status === "confirmed") {
      const before = `${current.time || ""} ${current.song || current.sourceAnswer || ""}`.trim();
      const after = `${draft.time || ""} ${draft.song || draft.sourceAnswer || ""}`.trim();
      if (before !== after) {
        alerts.push({
          itemId: current.id,
          key: draft.key,
          label: draft.label,
          before,
          after,
          questionId: draft.sourceQuestionId,
        });
        items[idx] = { ...current, pendingQuestionnaireUpdate: { before, after, answer: draft.sourceAnswer, time: draft.time, song: draft.song } };
      }
      continue;
    }
    items[idx] = {
      ...current,
      ...draft,
      id: current.id || draft.id,
      status: "draft",
      confirmed: false,
    };
  }
  for (const miss of mapped.missing || []) {
    const idx = items.findIndex((item) => sameMoment(item, miss) || String(item.event || "").toLowerCase() === miss.label.toLowerCase());
    if (idx < 0) {
      items.push({
        id: `qtl_missing_${miss.key}_${miss.questionId}`,
        time: "",
        event: miss.label,
        label: miss.label,
        song: "",
        note: "Missing questionnaire answer",
        source: "questionnaire",
        sourceQuestionId: miss.questionId,
        tag: QUESTIONNAIRE_TIMELINE_TAG,
        status: "missing",
        confirmed: false,
      });
    }
  }
  return { items, alerts };
}

export function confirmTimelineItem(items, itemId) {
  return (items || []).map((item) => (
    String(item.id) === String(itemId)
      ? { ...item, status: "confirmed", confirmed: true, pendingQuestionnaireUpdate: null }
      : item
  ));
}

export function confirmAllQuestionnaireDrafts(items) {
  return (items || []).map((item) => (
    item?.tag === QUESTIONNAIRE_TIMELINE_TAG && item.status === "draft"
      ? { ...item, status: "confirmed", confirmed: true }
      : item
  ));
}

export function applyPendingQuestionnaireUpdate(items, itemId) {
  return (items || []).map((item) => {
    if (String(item.id) !== String(itemId) || !item.pendingQuestionnaireUpdate) return item;
    const pending = item.pendingQuestionnaireUpdate;
    return {
      ...item,
      time: pending.time || item.time,
      song: pending.song || item.song,
      sourceAnswer: pending.answer || item.sourceAnswer,
      pendingQuestionnaireUpdate: null,
    };
  });
}
