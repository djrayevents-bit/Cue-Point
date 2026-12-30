import { LIGHT_THEME as C, BRAND_FONT } from "../brand";
import { defaultEventDetailsTemplate, moveSection, normalizeEventDetailsTemplate } from "../eventDetailsTemplates";

export function EventDetailsTemplateEditor({ templates = [], onChange, eventTypes = [] }) {
  const list = templates.length ? templates.map(normalizeEventDetailsTemplate) : [defaultEventDetailsTemplate()];
  const update = (id, patch) => onChange(list.map((tpl) => (tpl.id === id ? { ...tpl, ...patch } : tpl)));

  return (
    <div style={{ fontFamily: BRAND_FONT }}>
      <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 12 }}>
        <div style={{ fontWeight: 800 }}>Event details templates</div>
        <button
          type="button"
          onClick={() => onChange([...list, normalizeEventDetailsTemplate({ id: `edt_${Date.now()}`, name: "New event details", eventTypes: ["all"] })])}
          style={{ border: `1px solid ${C.border}`, borderRadius: 8, padding: "6px 10px", fontWeight: 700, cursor: "pointer", background: "#fff" }}
        >
          + New template
        </button>
      </div>
      {list.map((tpl) => (
        <div key={tpl.id} style={{ background: "#fff", border: `1px solid ${C.border}`, borderRadius: 14, padding: 14, marginBottom: 12 }}>
          <input value={tpl.name} onChange={(e) => update(tpl.id, { name: e.target.value })} style={{ width: "100%", marginBottom: 8, padding: 8, borderRadius: 8, border: `1px solid ${C.border}` }} />
          <label style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 13, marginBottom: 8 }}>
            <input type="checkbox" checked={!!tpl.coupleNamesLarge} onChange={(e) => update(tpl.id, { coupleNamesLarge: e.target.checked })} />
            Couple / client names large
          </label>
          <select
            value={(tpl.eventTypes || ["all"])[0]}
            onChange={(e) => update(tpl.id, { eventTypes: [e.target.value] })}
            style={{ marginBottom: 10, padding: 8, borderRadius: 8, border: `1px solid ${C.border}` }}
          >
            <option value="all">All event types</option>
            {(eventTypes || []).map((type) => <option key={type} value={type}>{type}</option>)}
          </select>
          {(tpl.sections || []).map((section, idx) => (
            <div key={section.id} style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 6 }}>
              <span style={{ flex: 1, fontSize: 13 }}>{section.label}</span>
              <button type="button" onClick={() => update(tpl.id, { sections: moveSection(tpl.sections, idx, Math.max(0, idx - 1)) })} style={miniBtn}>Up</button>
              <button type="button" onClick={() => update(tpl.id, { sections: moveSection(tpl.sections, idx, Math.min(tpl.sections.length - 1, idx + 1)) })} style={miniBtn}>Down</button>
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

const miniBtn = { border: `1px solid ${C.border}`, borderRadius: 6, padding: "4px 8px", background: "#fff", cursor: "pointer", fontSize: 12 };
