import { useRef, useState } from "react";
import { LIGHT_THEME as C, BRAND_FONT } from "../brand";
import { defaultEventDetailsTemplate, moveSection, normalizeEventDetailsTemplate } from "../eventDetailsTemplates";

export function EventDetailsTemplateEditor({ templates = [], onChange, eventTypes = [] }) {
  const list = templates.length ? templates.map(normalizeEventDetailsTemplate) : [defaultEventDetailsTemplate()];
  const update = (id, patch) => onChange(list.map((tpl) => (tpl.id === id ? { ...tpl, ...patch } : tpl)));
  const [drag, setDrag] = useState(null);
  const dragRef = useRef(null);
  const listRef = useRef(null);

  const setDragState = (next) => {
    dragRef.current = next;
    setDrag(next);
  };

  const reorderToPoint = (tpl, clientY) => {
    const root = listRef.current;
    const current = dragRef.current;
    if (!root || !current || current.tplId !== tpl.id) return;
    const rows = [...root.querySelectorAll(`[data-template-id="${tpl.id}"] [data-section-row]`)];
    let target = rows.length - 1;
    for (let idx = 0; idx < rows.length; idx += 1) {
      const box = rows[idx].getBoundingClientRect();
      if (clientY < box.top + box.height / 2) {
        target = idx;
        break;
      }
    }
    if (target !== current.idx) {
      update(tpl.id, { sections: moveSection(tpl.sections, current.idx, target) });
      setDragState({ tplId: tpl.id, idx: target });
    }
  };

  return (
    <div ref={listRef} style={{ fontFamily: BRAND_FONT }}>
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
        <div key={tpl.id} data-template-id={tpl.id} style={{ background: "#fff", border: `1px solid ${C.border}`, borderRadius: 14, padding: 14, marginBottom: 12 }}>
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
              data-section-row={section.id}
              onDragOver={(e) => {
                e.preventDefault();
                e.dataTransfer.dropEffect = "move";
              }}
              onDrop={(e) => {
                e.preventDefault();
                const from = dragRef.current?.tplId === tpl.id ? dragRef.current.idx : Number(String(e.dataTransfer.getData("text/plain") || "").split(":")[1]);
                if (Number.isFinite(from)) update(tpl.id, { sections: moveSection(tpl.sections, from, idx) });
                setDragState(null);
              }}
              style={{
                display: "flex",
                gap: 8,
                alignItems: "center",
                marginBottom: 6,
                padding: "8px 6px",
                border: `1px solid ${drag?.tplId === tpl.id && drag.idx === idx ? C.accent : C.border}`,
                borderRadius: 10,
                background: "#fff",
                flexWrap: "wrap",
              }}
            >
              <button
                type="button"
                aria-label={`Drag ${section.label} to reorder`}
                draggable
                onDragStart={(e) => {
                  setDragState({ tplId: tpl.id, idx });
                  e.dataTransfer.effectAllowed = "move";
                  e.dataTransfer.setData("text/plain", `${tpl.id}:${idx}`);
                }}
                onDragEnd={() => setDragState(null)}
                onPointerDown={(e) => {
                  if (e.pointerType === "mouse" && e.button !== 0) return;
                  e.preventDefault();
                  e.currentTarget.setPointerCapture?.(e.pointerId);
                  setDragState({ tplId: tpl.id, idx });
                }}
                onPointerMove={(e) => {
                  if (!dragRef.current || dragRef.current.tplId !== tpl.id) return;
                  if (e.pointerType === "mouse" && e.buttons !== 1) return;
                  e.preventDefault();
                  reorderToPoint(tpl, e.clientY);
                }}
                onPointerUp={() => setDragState(null)}
                onPointerCancel={() => setDragState(null)}
                style={{
                  cursor: "grab",
                  color: C.muted,
                  fontWeight: 800,
                  padding: "8px 10px",
                  minWidth: 44,
                  minHeight: 44,
                  border: `1px solid ${C.border}`,
                  borderRadius: 8,
                  background: "#fff",
                  touchAction: "none",
                }}
              >
                ⋮⋮
              </button>
              <span style={{ flex: 1, fontSize: 13, minWidth: 80 }}>{section.label}</span>
              <button type="button" aria-label={`Move ${section.label} up`} disabled={idx === 0} onClick={() => update(tpl.id, { sections: moveSection(tpl.sections, idx, Math.max(0, idx - 1)) })} style={{ ...miniBtn, opacity: idx === 0 ? 0.4 : 1 }}>Up</button>
              <button type="button" aria-label={`Move ${section.label} down`} disabled={idx === tpl.sections.length - 1} onClick={() => update(tpl.id, { sections: moveSection(tpl.sections, idx, Math.min(tpl.sections.length - 1, idx + 1)) })} style={{ ...miniBtn, opacity: idx === tpl.sections.length - 1 ? 0.4 : 1 }}>Down</button>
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

const miniBtn = { border: `1px solid ${C.border}`, borderRadius: 6, padding: "8px 10px", background: "#fff", cursor: "pointer", fontSize: 12, minHeight: 44, minWidth: 44 };
