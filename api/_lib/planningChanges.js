/** Field-level planning change records for client portal updates. */

const SKIP_KEYS = new Set(["updatedAt", "createdAt", "openLog", "emailLog"]);

function stable(value) {
  if (value == null) return "";
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") return String(value);
  try { return JSON.stringify(value); } catch { return String(value); }
}

function walk(before, after, path, out) {
  if (stable(before) === stable(after)) return;
  const aObj = before && typeof before === "object";
  const bObj = after && typeof after === "object";
  if (aObj && bObj && !Array.isArray(before) && !Array.isArray(after)) {
    const keys = new Set([...Object.keys(before), ...Object.keys(after)]);
    for (const key of keys) {
      if (SKIP_KEYS.has(key)) continue;
      walk(before[key], after[key], path ? `${path}.${key}` : key, out);
    }
    return;
  }
  out.push({
    field: path || "value",
    before: before == null || before === "" ? "—" : (typeof before === "object" ? stable(before) : String(before)),
    after: after == null || after === "" ? "—" : (typeof after === "object" ? stable(after) : String(after)),
  });
}

function humanField(field) {
  const last = String(field || "field").split(".").pop();
  return last.replace(/([A-Z])/g, " $1").replace(/[_-]+/g, " ").replace(/^\w/, (c) => c.toUpperCase());
}

function diffPlanningFields(before, after, { section = "planning", who = "client", at } = {}) {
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
    summary: `${humanField(row.field)} ${row.before} -> ${row.after}`,
  }));
}

function appendPlanningChanges(store, eventId, changes) {
  const next = store && typeof store === "object" ? { ...store } : {};
  const key = String(eventId);
  const prev = Array.isArray(next[key]) ? next[key] : [];
  next[key] = [...changes, ...prev].slice(0, 200);
  return next;
}

async function recordPortalPlanningChanges(supabase, { userId, eventId, section, before, after }) {
  if (!supabase || !userId || eventId == null) return;
  const changes = diffPlanningFields(before, after, { section, who: "client" });
  if (!changes.length) return;
  try {
    const { data } = await supabase.from("user_data").select("value").eq("user_id", userId).eq("key", "planningChanges").maybeSingle();
    const merged = appendPlanningChanges(data?.value, eventId, changes);
    await supabase.from("user_data").upsert(
      { user_id: userId, key: "planningChanges", value: merged, updated_at: new Date().toISOString() },
      { onConflict: "user_id,key" },
    );
  } catch (err) {
    console.warn("planningChanges write skipped:", err?.message || err);
  }
}

module.exports = {
  diffPlanningFields,
  appendPlanningChanges,
  recordPortalPlanningChanges,
};
