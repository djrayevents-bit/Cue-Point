import { useState } from "react";
import { LIGHT_THEME as C, BRAND_FONT } from "../brand";
import {
  DETAILS_FIELD_GROUPS,
  defaultEventDetailsTemplate,
  detailsFieldValues,
  fillDetailsText,
  normalizeEventDetailsTemplate,
} from "../eventDetailsTemplates";

const SAMPLE = {
  name: "Jess & Marcus Wedding",
  client: "Jess & Marcus",
  clientEmail: "jess@example.com",
  clientPhone: "(401) 555-0112",
  date: "2027-06-14",
  startTime: "4:00 PM",
  endTime: "11:00 PM",
  setupTime: "2:30 PM",
  type: "Wedding",
  guests: 140,
  venue: "Belle Mer",
  venueAddress: "Newport, RI",
  package: "Gold Wedding Package",
  contacts: [{ first: "Jess", last: "Bennett" }],
  music: { mustPlay: "September", doNotPlay: "Chicken Dance" },
};

function starterBlocks() {
  return [
    { id: "b1", kind: "heading", text: "{{couple_names}}", size: "XL", bold: true, align: "center" },
    { id: "b2", kind: "text", text: "{{event_type}} · {{event_date}} · {{venue_name}}", size: "M", align: "center" },
    { id: "b3", kind: "text", text: "{{timeline}}", size: "S", align: "left" },
    { id: "b4", kind: "columns", text: "Contacts\n{{contacts}}", right: "Package\n{{package}}\n\nCrew\n{{crew}}", size: "M", align: "left" },
  ];
}

export function EventDetailsTemplateEditor({ templates = [], onChange, eventTypes = [] }) {
  const list = templates.length ? templates.map(normalizeEventDetailsTemplate) : [defaultEventDetailsTemplate()];
  const [openId, setOpenId] = useState(null);
  const [preview, setPreview] = useState(false);
  const [pdfLook, setPdfLook] = useState(false);
  const [selectedId, setSelectedId] = useState(null);
  const current = list.find((tpl) => tpl.id === openId) || null;
  const types = ["Wedding", "Sweet 16", "Quinceañera", "Corporate", "Birthday", ...eventTypes].filter((t, i, all) => t && all.indexOf(t) === i);

  const saveList = (next) => onChange(next.map(normalizeEventDetailsTemplate));
  const update = (patch) => saveList(list.map((tpl) => (tpl.id === current.id ? { ...tpl, ...patch } : tpl)));

  if (!current) {
    return (
      <div style={{ fontFamily: BRAND_FONT, background: "#fff", border: `1px solid ${C.border}`, borderRadius: 16, padding: 16 }}>
        <div style={{ display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
          <div>
            <div style={{ fontWeight: 800, fontSize: 18 }}>Event details</div>
            <div style={{ fontSize: 13, color: C.muted }}>Lay out the page and insert fields that fill in from each event.</div>
          </div>
          <button type="button" onClick={() => {
            const tpl = normalizeEventDetailsTemplate({ id: `edt_${Date.now()}`, name: "New event details", eventTypes: ["all"], blocks: starterBlocks() });
            saveList([...list, tpl]);
            setOpenId(tpl.id);
          }} style={btn(true)}>+ New template</button>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 12 }}>
          {list.map((tpl) => (
            <button key={tpl.id} type="button" onClick={() => { setOpenId(tpl.id); setPreview(false); setPdfLook(false); }} style={{ ...btn(false), textAlign: "left" }}>
              <b>{tpl.name}</b>
              <div style={{ fontSize: 12, color: C.muted }}>{(tpl.eventTypes || []).join(", ")}</div>
            </button>
          ))}
        </div>
      </div>
    );
  }

  const blocks = current.blocks?.length ? current.blocks : starterBlocks();
  const selected = blocks.find((block) => block.id === selectedId) || blocks[0];
  const values = detailsFieldValues(SAMPLE, { timeline: [{ time: "4:00 PM", event: "Ceremony" }, { time: "5:30 PM", event: "Cocktail hour" }], crew: "Alex · DJ" });
  const sizePx = { S: 12, M: 14, L: 20, XL: 32 };
  const showFilled = preview || pdfLook;

  const patchSelected = (patch) => {
    if (!selected) return;
    update({ blocks: blocks.map((row) => (row.id === selected.id ? { ...row, ...patch } : row)) });
  };

  const insertField = (key) => {
    if (!selected || showFilled) return;
    patchSelected({ text: `${selected.text || ""}{{${key}}}` });
  };

  return (
    <div style={{ fontFamily: BRAND_FONT }}>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 10 }}>
        <button type="button" onClick={() => setOpenId(null)} style={btn(false)}>All event details</button>
        <input value={current.name} onChange={(e) => update({ name: e.target.value })} style={input()} />
        <button type="button" onClick={() => { setPreview((v) => !v); setPdfLook(false); }} style={btn(preview)}>{preview ? "Edit template" : "Preview sample"}</button>
        <button type="button" onClick={() => { setPdfLook((v) => !v); setPreview(true); }} style={btn(pdfLook)}>PDF preview</button>
      </div>
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 10 }}>
        {types.map((type) => {
          const on = (current.eventTypes || []).includes(type);
          return <button key={type} type="button" onClick={() => update({ eventTypes: on ? current.eventTypes.filter((t) => t !== type) : [...(current.eventTypes || []).filter((t) => t !== "all"), type] })} style={btn(on)}>{type}</button>;
        })}
      </div>
      {!showFilled ? (
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 10 }}>
          {["S", "M", "L", "XL"].map((size) => <button key={size} type="button" onClick={() => patchSelected({ size })} style={btn(selected?.size === size)}>{size}</button>)}
          <button type="button" onClick={() => patchSelected({ bold: !selected?.bold })} style={btn(!!selected?.bold)}>Bold</button>
          {["left", "center", "right"].map((align) => <button key={align} type="button" onClick={() => patchSelected({ align })} style={btn(selected?.align === align)}>{align}</button>)}
        </div>
      ) : null}
      <div style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) 240px", gap: 12 }}>
        <div style={{ background: pdfLook ? "#fff" : "#EDECF2", borderRadius: 8, padding: 16 }}>
          <div style={{ background: "#fff", padding: pdfLook ? "48px 42px" : 24, minHeight: 420, fontFamily: pdfLook ? "Georgia, serif" : BRAND_FONT, boxShadow: "0 8px 24px rgba(22,22,26,.07)" }}>
            {blocks.map((block) => (
              <button key={block.id} type="button" onClick={() => setSelectedId(block.id)} style={{ display: "block", width: "100%", textAlign: block.align || "left", border: !showFilled && selected?.id === block.id ? `1px solid ${C.accent}` : "1px solid transparent", background: "transparent", padding: 8, marginBottom: 6, cursor: "pointer" }}>
                {block.kind === "columns" ? (
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, fontSize: sizePx[block.size] || 14, fontWeight: block.bold ? 800 : 400, whiteSpace: "pre-wrap" }}>
                    <div>{showFilled ? fillDetailsText(block.text, values) : block.text}</div>
                    <div>{showFilled ? fillDetailsText(block.right, values) : block.right}</div>
                  </div>
                ) : showFilled ? (
                  <div style={{ whiteSpace: "pre-wrap", fontSize: sizePx[block.size] || 14, fontWeight: block.bold || block.kind === "heading" ? 800 : 400 }}>{fillDetailsText(block.text, values)}</div>
                ) : (
                  <textarea
                    value={block.text}
                    onChange={(e) => update({ blocks: blocks.map((row) => row.id === block.id ? { ...row, text: e.target.value } : row) })}
                    style={{ width: "100%", border: "none", fontSize: sizePx[block.size] || 14, fontWeight: block.bold || block.kind === "heading" ? 800 : 400, textAlign: block.align, fontFamily: BRAND_FONT, minHeight: 48 }}
                  />
                )}
              </button>
            ))}
            {!showFilled ? <button type="button" onClick={() => update({ blocks: [...blocks, { id: `blk_${Date.now()}`, kind: "text", text: "", size: "M", align: "left" }] })} style={btn(false)}>+ Text</button> : null}
          </div>
        </div>
        <div style={{ background: "#fff", border: `1px solid ${C.border}`, borderRadius: 12, padding: 10, maxHeight: 640, overflow: "auto" }}>
          <div style={{ fontWeight: 800, marginBottom: 8 }}>Fill-in fields</div>
          {DETAILS_FIELD_GROUPS.map((group) => (
            <div key={group.name} style={{ marginBottom: 10 }}>
              <div style={{ fontSize: 11, fontWeight: 800, color: C.muted, marginBottom: 4 }}>{group.name}</div>
              {group.fields.map(([key, label]) => (
                <button key={key} type="button" disabled={showFilled} onClick={() => insertField(key)} style={{ ...btn(false), display: "block", width: "100%", marginBottom: 4, textAlign: "left" }}>+ {label}</button>
              ))}
            </div>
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
