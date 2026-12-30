import { useState } from "react";
import { LIGHT_THEME as C, BRAND_FONT } from "../brand";
import { defaultEventDetailsTemplate, moveSection, normalizeEventDetailsTemplate } from "../eventDetailsTemplates";

export function EventDetailsTemplateEditor({ templates = [], onChange, eventTypes = [] }) {
  const list = templates.length ? templates.map(normalizeEventDetailsTemplate) : [defaultEventDetailsTemplate()];
  const update = (id, patch) => onChange(list.map((tpl) => (tpl.id === id ? { ...tpl, ...patch } : tpl)));
  const [drag, setDrag] = useState(null);

  return (
    <div style={{ fontFamily: BRAND_FONT }}>
      <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 12, gap: 8, flexWrap: "wrap" }}>
        <div style={{ fontWeight: 800 }}>Event details templates</div>
        <button
          type="button"
          onClick={() => onChange([...list, normalizeEventDetailsTemplate({ id: `edt_${Date.now()}`, name: "New event details", eventTypes: ["all"] })])}
          style={{ border: `1px solid ${C.border}`, borderRadius: 8, padding: "8px 12px", fontWeight: 700, cursor: "pointer", background: "#fff", minHeight: 44 }}
        >
          + New template
        </button>
      </div>
      {list.map((tpl) => (
        <div key={tpl.id} style={{ background: "#fff", border: `1px solid ${C.border}`, borderRadius: 14, padding: 14, marginBottom: 12 }}>
          <input value={tpl.name} onChange={(e) => update(tpl.id, { name: e.target.value })} style={{ width: "100%", marginBottom: 8, padding: 10, borderRadius: 8, border: `1px solid ${C.border}`, minHeight: 44, boxSizing: "border-box" }} />
          <label style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 13, marginBottom: 8 }}>
            <input type="checkbox" checked={!!tpl.coupleNamesLarge} onChange={(e) => update(tpl.id, { coupleNamesLarge: e.target.checked })} />
            Couple / client names large
          </label>
          <select
            value={(tpl.eventTypes || ["all"])[0]}
            onChange={(e) => update(tpl.id, { eventTypes: [e.target.value] })}
            style={{ marginBottom: 10, padding: 8, borderRadius: 8, border: `1px solid ${C.border}`, minHeight: 44 }}
          >
            <option value="all">All event types</option>
            {(eventTypes || []).map((type) => <option key={type} value={type}>{type}</option>)}
          </select>
          <div style={{ fontSize: 12, color: C.muted, marginBottom: 8 }}>Drag a section to reorder, or use Up and Down.</div>
          {(tpl.sections || []).map((section, idx) => (
            <div
              key={section.id}
              draggable
              onDragStart={(e) => {
                setDrag({ tplId: tpl.id, idx });
                e.dataTransfer.effectAllowed = "move";
                e.dataTransfer.setData("text/plain", `${tpl.id}:${idx}`);
              }}
              onDragOver={(e) => {
                e.preventDefault();
                e.dataTransfer.dropEffect = "move";
              }}
              onDrop={(e) => {
                e.preventDefault();
                const from = drag?.tplId === tpl.id ? drag.idx : Number(String(e.dataTransfer.getData("text/plain") || "").split(":")[1]);
                if (Number.isFinite(from)) update(tpl.id, { sections: moveSection(tpl.sections, from, idx) });
                setDrag(null);
              }}
              onDragEnd={() => setDrag(null)}
              style={{
                display: "flex",
                gap: 8,
                alignItems: "center",
                marginBottom: 6,
                padding: "8px 6px",
                border: `1px solid ${drag?.tplId === tpl.id && drag.idx === idx ? C.accent : C.border}`,
                borderRadius: 10,
                background: "#fff",
                flexWrap: "nowrap",
              }}
            >
              <span aria-hidden="true" title="Drag to reorder" style={{ cursor: "grab", color: C.muted, fontWeight: 800, padding: "0 4px", minWidth: 18 }}>⋮⋮</span>
              <span style={{ flex: 1, fontSize: 13, minWidth: 0 }}>{section.label}</span>
              <button type="button" aria-label={`Move ${section.label} up`} onClick={() => update(tpl.id, { sections: moveSection(tpl.sections, idx, Math.max(0, idx - 1)) })} style={miniBtn}>Up</button>
              <button type="button" aria-label={`Move ${section.label} down`} onClick={() => update(tpl.id, { sections: moveSection(tpl.sections, idx, Math.min(tpl.sections.length - 1, idx + 1)) })} style={miniBtn}>Down</button>
              <button
                type="button"
                onClick={() => update(tpl.id, { sections: tpl.sections.map((row) => row.id === section.id ? { ...row, emphasis: row.emphasis === "large" ? "normal" : "large" } : row) })}
                style={miniBtn}
              >
                {section.emphasis === "large" ? "Large" : "Normal"}
              </button>
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}

const miniBtn = { border: `1px solid ${C.border}`, borderRadius: 6, padding: "8px 10px", background: "#fff", cursor: "pointer", fontSize: 12, minHeight: 40, minWidth: 44 };
