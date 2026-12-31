/** Field-level planning change records for client portal updates. */

const SKIP_KEYS = new Set(["updatedAt", "createdAt", "openLog", "emailLog"]);

function stable(value) {
  if (value == null) return "";
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") return String(value);
  try { return JSON.stringify(value); } catch { return String(value); }
}

function itemKey(item, index) {
  if (item && typeof item === "object") {
    if (item.id != null && item.id !== "") return `id:${item.id}`;
    const label = item.event || item.label || item.title || item.name || item.song || "";
    if (label) return `label:${String(label).toLowerCase()}`;
  }
  return `idx:${index}`;
}

function itemLabel(item) {
  if (item == null) return "";
  if (typeof item !== "object") return String(item);
  return String(item.event || item.label || item.title || item.name || item.song || item.q || "Item");
}

function itemTime(item) {
  if (!item || typeof item !== "object") return "";
  return String(item.time || item.startTime || "").trim();
}

function summarizeItem(item) {
  if (item == null || item === "") return "—";
  if (typeof item !== "object") return String(item);
  const bits = [itemTime(item), itemLabel(item)].filter(Boolean);
  return bits.join(" · ") || "Item";
}

function walkArray(before, after, path, out) {
  const prev = Array.isArray(before) ? before : [];
  const next = Array.isArray(after) ? after : [];
  const prevMap = new Map(prev.map((item, index) => [itemKey(item, index), item]));
  const nextMap = new Map(next.map((item, index) => [itemKey(item, index), item]));
  for (const key of new Set([...prevMap.keys(), ...nextMap.keys()])) {
    const a = prevMap.get(key);
    const b = nextMap.get(key);
    if (stable(a) === stable(b)) continue;
    const label = itemLabel(b || a);
    const field = path ? `${path}.${label}` : label;
    if (a && b && typeof a === "object" && typeof b === "object") {
      const aTime = itemTime(a);
      const bTime = itemTime(b);
      if (aTime !== bTime && (aTime || bTime)) {
        out.push({ field, before: aTime || "—", after: bTime || "—", summary: `${label} moved ${aTime || "—"} -> ${bTime || "—"}` });
        continue;
      }
      walk(a, b, field, out);
      continue;
    }
    if (!a && b) {
      out.push({ field, before: "—", after: summarizeItem(b), summary: `${label} added${itemTime(b) ? ` at ${itemTime(b)}` : ""}` });
      continue;
    }
    if (a && !b) {
      out.push({ field, before: summarizeItem(a), after: "—", summary: `${label} removed` });
      continue;
    }
    out.push({ field, before: summarizeItem(a), after: summarizeItem(b) });
  }
}

function walk(before, after, path, out) {
  if (stable(before) === stable(after)) return;
  if (Array.isArray(before) || Array.isArray(after)) {
    walkArray(before, after, path, out);
    return;
  }
  const aObj = before && typeof before === "object";
  const bObj = after && typeof after === "object";
  if (aObj && bObj) {
    const keys = new Set([...Object.keys(before), ...Object.keys(after)]);
    for (const key of keys) {
      if (SKIP_KEYS.has(key)) continue;
      walk(before[key], after[key], path ? `${path}.${key}` : key, out);
    }
    return;
  }
  out.push({
    field: path || "value",
    before: before == null || before === "" ? "—" : String(before),
    after: after == null || after === "" ? "—" : String(after),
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
    summary: row.summary || `${humanField(row.field)} ${String(row.before).slice(0, 80)} -> ${String(row.after).slice(0, 80)}`,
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
