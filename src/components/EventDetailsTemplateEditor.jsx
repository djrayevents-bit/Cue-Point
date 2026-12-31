import { useState } from "react";
import { LIGHT_THEME as C, BRAND_FONT } from "../brand";
import {
  DETAILS_FIELDS,
  defaultEventDetailsTemplate,
  detailsFieldValues,
  fillDetailsText,
  normalizeEventDetailsTemplate,
} from "../eventDetailsTemplates";

const SAMPLE = {
  name: "Sample Wedding",
  client: "Jess & Marcus",
  date: "2027-06-14",
  startTime: "4:00 PM",
  venue: "Belle Mer",
  package: "Gold Wedding Package",
  contacts: [{ first: "Jess", last: "Bennett" }],
  music: { mustPlay: "September" },
};

function starterBlocks() {
  return [
    { id: "b1", kind: "heading", text: "{{couple_names}}", size: "XL", bold: true, align: "center" },
    { id: "b2", kind: "text", text: "{{event_name}} · {{event_date}} · {{venue_name}}", size: "M", align: "center" },
    { id: "b3", kind: "text", text: "Start {{start_time}}\n{{timeline}}", size: "M" },
    { id: "b4", kind: "columns", text: "Contacts\n{{contacts}}", right: "Package\n{{package}}\n\nCrew\n{{crew}}", size: "M" },
  ];
}

export function EventDetailsTemplateEditor({ templates = [], onChange, eventTypes = [] }) {
  const list = templates.length ? templates.map(normalizeEventDetailsTemplate) : [defaultEventDetailsTemplate()];
  const [openId, setOpenId] = useState(null);
  const [preview, setPreview] = useState(false);
  const current = list.find((tpl) => tpl.id === openId) || null;
  const types = ["all", ...eventTypes.filter((t) => t && t !== "all")];

  const saveList = (next) => onChange(next.map(normalizeEventDetailsTemplate));
  const update = (patch) => saveList(list.map((tpl) => (tpl.id === current.id ? { ...tpl, ...patch } : tpl)));

  if (!current) {
    return (
      <div style={{ fontFamily: BRAND_FONT, background: "#fff", border: `1px solid ${C.border}`, borderRadius: 16, padding: 16 }}>
        <div style={{ display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
          <div>
            <div style={{ fontWeight: 800, fontSize: 18 }}>Event details</div>
            <div style={{ fontSize: 13, color: C.muted }}>Document templates with fill-in fields from each event.</div>
          </div>
          <button type="button" onClick={() => {
            const tpl = normalizeEventDetailsTemplate({ id: `edt_${Date.now()}`, name: "New event details", eventTypes: ["all"], blocks: starterBlocks() });
            saveList([...list, tpl]);
            setOpenId(tpl.id);
          }} style={btn(true)}>+ New template</button>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 12 }}>
          {list.map((tpl) => (
            <button key={tpl.id} type="button" onClick={() => { setOpenId(tpl.id); setPreview(false); }} style={{ ...btn(false), textAlign: "left" }}>
              <b>{tpl.name}</b>
              <div style={{ fontSize: 12, color: C.muted }}>{(tpl.eventTypes || []).join(", ")}</div>
            </button>
          ))}
        </div>
      </div>
    );
  }

  const blocks = current.blocks?.length ? current.blocks : starterBlocks();
  const values = detailsFieldValues(SAMPLE, { timeline: [{ time: "5:30 PM", event: "Cocktail hour" }], crew: "Alex · DJ" });
  const sizePx = { S: 12, M: 14, L: 20, XL: 32 };

  return (
    <div style={{ fontFamily: BRAND_FONT }}>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 10 }}>
        <button type="button" onClick={() => setOpenId(null)} style={btn(false)}>All event details</button>
        <input value={current.name} onChange={(e) => update({ name: e.target.value })} style={input()} />
        <button type="button" onClick={() => setPreview((v) => !v)} style={btn(preview)}>{preview ? "Edit template" : "Preview sample"}</button>
        <button type="button" onClick={() => window.print()} style={btn(false)}>PDF preview</button>
      </div>
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 10 }}>
        {types.map((type) => {
          const on = (current.eventTypes || []).includes(type);
          return <button key={type} type="button" onClick={() => update({ eventTypes: on ? current.eventTypes.filter((t) => t !== type) : [...(current.eventTypes || []), type] })} style={btn(on)}>{type}</button>;
        })}
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) 220px", gap: 12 }}>
        <div style={{ background: "#fff", borderRadius: 8, padding: 24, minHeight: 420, boxShadow: "0 8px 24px rgba(22,22,26,.07)" }}>
          {blocks.map((block, index) => (
            <div key={block.id} style={{ marginBottom: 10, textAlign: block.align || "left" }}>
              {block.kind === "columns" ? (
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, fontSize: sizePx[block.size] || 14, fontWeight: block.bold ? 800 : 400, whiteSpace: "pre-wrap" }}>
                  <div>{preview ? fillDetailsText(block.text, values) : block.text}</div>
                  <div>{preview ? fillDetailsText(block.right, values) : block.right}</div>
                </div>
              ) : (
                <textarea
                  readOnly={preview}
                  value={preview ? fillDetailsText(block.text, values) : block.text}
                  onChange={(e) => update({ blocks: blocks.map((row) => row.id === block.id ? { ...row, text: e.target.value } : row) })}
                  style={{ width: "100%", border: preview ? "none" : `1px dashed ${C.border}`, fontSize: sizePx[block.size] || 14, fontWeight: block.bold || block.kind === "heading" ? 800 : 400, textAlign: block.align, fontFamily: BRAND_FONT, minHeight: 48 }}
                />
              )}
              {!preview ? (
                <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
                  {["S", "M", "L", "XL"].map((size) => <button key={size} type="button" onClick={() => update({ blocks: blocks.map((row) => row.id === block.id ? { ...row, size } : row) })} style={btn(block.size === size)}>{size}</button>)}
                  <button type="button" onClick={() => update({ blocks: blocks.map((row) => row.id === block.id ? { ...row, bold: !row.bold } : row) })} style={btn(block.bold)}>B</button>
                  <button type="button" onClick={() => update({ blocks: blocks.filter((_, i) => i !== index) })} style={btn(false)}>Remove</button>
                </div>
              ) : null}
            </div>
          ))}
          {!preview ? <button type="button" onClick={() => update({ blocks: [...blocks, { id: `blk_${Date.now()}`, kind: "text", text: "", size: "M" }] })} style={btn(false)}>+ Text</button> : null}
        </div>
        <div style={{ background: "#fff", border: `1px solid ${C.border}`, borderRadius: 12, padding: 10 }}>
          <div style={{ fontWeight: 800, marginBottom: 8 }}>Fill-in fields</div>
          {DETAILS_FIELDS.map(([key, label]) => (
            <button key={key} type="button" disabled={preview} onClick={() => {
              const last = blocks[blocks.length - 1];
              if (!last) return;
              update({ blocks: blocks.map((row) => row.id === last.id ? { ...row, text: `${row.text || ""}{{${key}}}` } : row) });
            }} style={{ ...btn(false), display: "block", width: "100%", marginBottom: 6, textAlign: "left" }}>+ {label}</button>
          ))}
        </div>
      </div>
    </div>
  );
}

function btn(on) {
  return { border: `1px solid ${on ? C.accent : C.border}`, background: on ? C.accentSoft : "#fff", color: on ? C.accent : C.text, borderRadius: 10, padding: "8px 10px", fontWeight: 700, cursor: "pointer", fontFamily: BRAND_FONT };
}
function input() {
  return { border: `1px solid ${C.border}`, borderRadius: 10, padding: "8px 10px", fontFamily: BRAND_FONT, minWidth: 180 };
}
