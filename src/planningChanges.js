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

function songLabel(item) {
  if (!item || typeof item !== "object") return String(item || "");
  const title = item.title || item.song || item.name || "";
  const artist = item.artist || "";
  return [title, artist].filter(Boolean).join(" — ");
}

function walkArray(before, after, path, out) {
  const prev = Array.isArray(before) ? before : [];
  const next = Array.isArray(after) ? after : [];
  const prevMap = new Map(prev.map((item, index) => [itemKey(item, index), item]));
  const nextMap = new Map(next.map((item, index) => [itemKey(item, index), item]));
  const keys = new Set([...prevMap.keys(), ...nextMap.keys()]);
  for (const key of keys) {
    const a = prevMap.get(key);
    const b = nextMap.get(key);
    if (stable(a) === stable(b)) continue;
    const label = itemLabel(b || a);
    const field = path ? `${path}.${label}` : label;
    if (a && b && typeof a === "object" && typeof b === "object") {
      const aTime = itemTime(a);
      const bTime = itemTime(b);
      if (aTime !== bTime && (aTime || bTime)) {
        out.push({
          field,
          before: aTime || "—",
          after: bTime || "—",
          summary: `${label} moved ${aTime || "—"} -> ${bTime || "—"}`,
        });
      }
      const aSong = songLabel(a.songData || a.song || (a.title ? a : null));
      const bSong = songLabel(b.songData || b.song || (b.title ? b : null));
      if (aSong !== bSong && (aSong || bSong) && !a.event && !b.event) {
        out.push({
          field,
          before: aSong || "—",
          after: bSong || "—",
          summary: `${label} ${aSong || "—"} -> ${bSong || "—"}`,
        });
      } else if (aTime === bTime) {
        const nested = [];
        walk(a, b, field, nested);
        if (nested.length) out.push(...nested);
        else if (aSong === bSong) {
          out.push({ field, before: summarizeItem(a), after: summarizeItem(b) });
        }
      }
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

function summarizeItem(item) {
  if (item == null || item === "") return "—";
  if (typeof item !== "object") return String(item);
  const bits = [itemTime(item), itemLabel(item), songLabel(item.songData || item)].filter(Boolean);
  return bits.join(" · ") || "Item";
}

function walk(before, after, path, out) {
  const a = before;
  const b = after;
  if (stable(a) === stable(b)) return;
  if (Array.isArray(a) || Array.isArray(b)) {
    walkArray(a, b, path, out);
    return;
  }
  const aObj = a && typeof a === "object";
  const bObj = b && typeof b === "object";
  if (aObj && bObj) {
    const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
    for (const key of keys) {
      if (SKIP_KEYS.has(key)) continue;
      walk(a[key], b[key], path ? `${path}.${key}` : key, out);
    }
    return;
  }
  out.push({
    field: path || "value",
    before: a == null || a === "" ? "—" : String(a),
    after: b == null || b === "" ? "—" : String(b),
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
    summary: row.summary || formatChangeSummary(row.field, row.before, row.after),
  }));
}

export function formatChangeSummary(field, before, after) {
  const label = humanField(field);
  const clip = (value) => {
    const text = String(value ?? "");
    if (text.length <= 80) return text;
    return `${text.slice(0, 77)}…`;
  };
  return `${label} ${clip(before)} -> ${clip(after)}`;
}

export function collapseChangeText(value, limit = 140) {
  const text = String(value ?? "");
  if (text.length <= limit) return text;
  return `${text.slice(0, limit - 1)}…`;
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
