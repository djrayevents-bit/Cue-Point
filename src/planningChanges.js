/** Field-level planning change records for client portal updates. */

const SKIP_KEYS = new Set(["updatedAt", "createdAt", "openLog", "emailLog"]);

function stable(value) {
  if (value == null) return "";
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") return String(value);
  try { return JSON.stringify(value); } catch { return String(value); }
}

function walk(before, after, path, out) {
  const a = before;
  const b = after;
  if (stable(a) === stable(b)) return;
  const aObj = a && typeof a === "object";
  const bObj = b && typeof b === "object";
  if (aObj && bObj && !Array.isArray(a) && !Array.isArray(b)) {
    const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
    for (const key of keys) {
      if (SKIP_KEYS.has(key)) continue;
      walk(a[key], b[key], path ? `${path}.${key}` : key, out);
    }
    return;
  }
  out.push({
    field: path || "value",
    before: a == null || a === "" ? "—" : (typeof a === "object" ? stable(a) : String(a)),
    after: b == null || b === "" ? "—" : (typeof b === "object" ? stable(b) : String(b)),
  });
}

export function diffPlanningFields(before, after, { section = "planning", who = "client", at } = {}) {
  const changes = [];
  walk(before || {}, after || {}, "", changes);
  const when = at || new Date().toISOString();
  return changes.map((row, idx) => ({
    id: `${section}:${row.field}:${when}:${idx}`,
    section,
    field: row.field,
    before: row.before,
    after: row.after,
    who,
    at: when,
    seen: false,
    summary: formatChangeSummary(row.field, row.before, row.after),
  }));
}

export function formatChangeSummary(field, before, after) {
  const label = humanField(field);
  return `${label} ${before} -> ${after}`;
}

export function humanField(field) {
  const raw = String(field || "field");
  const last = raw.split(".").pop();
  const map = {
    cocktailHour: "Cocktail hour",
    firstDance: "First dance",
    lastDance: "Last dance",
    mustPlay: "Must play",
    doNotPlay: "Do not play",
    startTime: "Start time",
    endTime: "End time",
    time: "Time",
  };
  if (map[last]) return map[last];
  return last.replace(/([A-Z])/g, " $1").replace(/[_-]+/g, " ").replace(/^\w/, (c) => c.toUpperCase());
}

export function appendPlanningChanges(store, eventId, changes) {
  const next = store && typeof store === "object" ? { ...store } : {};
  const key = String(eventId);
  const prev = Array.isArray(next[key]) ? next[key] : [];
  next[key] = [...changes, ...prev].slice(0, 200);
  return next;
}

export function unseenChangeCount(store, eventId) {
  const rows = eventId == null
    ? Object.values(store || {}).flat()
    : (store?.[String(eventId)] || []);
  return (rows || []).filter((row) => row && !row.seen).length;
}

export function markChangesSeen(store, eventId, changeId = null) {
  const next = store && typeof store === "object" ? { ...store } : {};
  const key = String(eventId);
  next[key] = (next[key] || []).map((row) => {
    if (changeId && String(row.id) !== String(changeId)) return row;
    return { ...row, seen: true };
  });
  return next;
}

export function jumpTargetForChange(change) {
  const section = String(change?.section || "");
  const field = String(change?.field || "");
  if (section === "timeline" || field.includes("time")) return { tab: "Planning", panel: "timeline", field };
  if (section === "music" || /mustPlay|doNotPlay|firstDance|genre/i.test(field)) return { tab: "Planning", panel: "music", field };
  if (section === "questionnaire") return { tab: "Planning", panel: "questionnaire", field };
  return { tab: "Overview", panel: null, field };
}
