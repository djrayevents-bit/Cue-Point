import { useMemo, useState } from "react";
import { BRAND_ACCENT, BRAND_ACCENT_SOFT, BRAND_FONT, LIGHT_THEME as C } from "../brand";
import {
  BUILDER_ACTIONS,
  BUILDER_CONDITIONS,
  BUILDER_EVENT_TYPES,
  BUILDER_TEMPLATE_PRESETS,
  BUILDER_TRIGGERS,
  addDraftStep,
  draftSteps,
  moveDraftAction,
  previewAutomationSentence,
  removeDraftStep,
  triggerNeedsDays,
} from "../automationBuilder";

const KIND_COLOR = {
  applies: BRAND_ACCENT,
  trigger: BRAND_ACCENT,
  wait: "#CA8A04",
  condition: "#2563EB",
  action: "#16A34A",
};

function stepDetail(draft, step) {
  if (step.kind === "applies") {
    const types = draft.eventTypes || [];
    if (!types.length || types.includes("all")) return "Every event";
    return types.map((id) => BUILDER_EVENT_TYPES.find((row) => row.id === id)?.label || id).join(", ");
  }
  if (step.kind === "trigger") {
    const trigger = BUILDER_TRIGGERS.find((row) => row.id === draft.trigger);
    if (trigger?.needsDays) return `${trigger.label} · ${draft.triggerDays || trigger.defaultDays || 1} days`;
    return trigger?.label || draft.trigger;
  }
  if (step.kind === "wait") return `${draft.waitDays} day${Number(draft.waitDays) === 1 ? "" : "s"}`;
  if (step.kind === "condition") {
    return (draft.conditions || []).map((row) => BUILDER_CONDITIONS.find((item) => item.id === row.type)?.label || row.type).join(", ");
  }
  const action = BUILDER_ACTIONS.find((row) => row.id === step.action?.type);
  const subject = step.action?.template?.subject;
  return [action?.label || step.action?.type, subject].filter(Boolean).join(" · ");
}

function insertChoices(step, draft) {
  const choices = [];
  if (!(draft.waitDays > 0)) choices.push({ id: "wait", label: "Wait" });
  if (!(draft.conditions || []).length) choices.push({ id: "condition", label: "Condition" });
  choices.push({ id: "action", label: "Another action" });
  if (step.kind === "applies") return [];
  return choices;
}

export function AutomationBuilder({ draft, onChange }) {
  const steps = useMemo(() => draftSteps(draft), [draft]);
  const [selectedId, setSelectedId] = useState(() => (typeof window !== "undefined" && window.innerWidth > 820 ? "trigger" : null));
  const [insertAfter, setInsertAfter] = useState(null);
  const selected = steps.find((step) => step.id === selectedId) || null;

  const patch = (partial) => onChange({ ...draft, ...partial });

  const toggleType = (id) => {
    let next = [...(draft.eventTypes || [])];
    if (id === "all") {
      patch({ eventTypes: ["all"] });
      return;
    }
    next = next.filter((item) => item !== "all");
    if (next.includes(id)) next = next.filter((item) => item !== id);
    else next.push(id);
    patch({ eventTypes: next.length ? next : ["all"] });
  };

  const updateAction = (idx, partial) => {
    const actions = (draft.actions || []).map((row, i) => (i === idx ? { ...row, ...partial, template: { ...(row.template || {}), ...(partial.template || {}) } } : row));
    patch({ actions });
  };

  const panel = selected ? (
    <StepPanel
      draft={draft}
      step={selected}
      toggleType={toggleType}
      patch={patch}
      updateAction={updateAction}
      onClose={() => setSelectedId(null)}
      onRemove={() => {
        const next = removeDraftStep(draft, selected.id);
        onChange(next);
        setSelectedId(null);
      }}
      onMove={(dir) => {
        if (selected.kind !== "action") return;
        onChange(moveDraftAction(draft, selected.index, selected.index + dir));
        setSelectedId(`action_${selected.index + dir}`);
      }}
    />
  ) : (
    <div style={{ fontSize: 13, color: C.muted, lineHeight: 1.45 }}>Tap a box to edit it.</div>
  );

  return (
    <div className="cuepoint-auto-builder" style={{ display: "grid", gridTemplateColumns: "minmax(0, 1.15fr) minmax(260px, 0.85fr)", minHeight: 0, fontFamily: BRAND_FONT }}>
      <style>{`
            @media (max-width: 820px) {
          .cuepoint-auto-builder { grid-template-columns: 1fr !important; }
          .cuepoint-auto-builder-panel {
            display: none;
          }
          .cuepoint-auto-builder-panel.is-open {
            display: block;
            position: fixed !important;
            left: 0; right: 0; bottom: 0;
            z-index: 260;
            max-height: 72dvh;
            overflow: auto;
            border-radius: 18px 18px 0 0;
            box-shadow: 0 -8px 30px rgba(22,22,26,0.16);
            padding-bottom: calc(16px + env(safe-area-inset-bottom, 0px)) !important;
          }
          .cuepoint-auto-builder-backdrop {
            display: block !important;
            position: fixed;
            inset: 0;
            background: rgba(22,22,26,0.28);
            z-index: 250;
          }
          .cuepoint-auto-phone-preview { display: block !important; }
        }
      `}</style>
      <div style={{ padding: "20px 24px 16px", borderRight: `1px solid ${C.border}` }}>
        <div style={{ fontSize: 11, fontWeight: 800, letterSpacing: "0.12em", textTransform: "uppercase", color: C.muted, marginBottom: 8 }}>Name</div>
        <input
          value={draft.name}
          onChange={(e) => patch({ name: e.target.value })}
          placeholder="e.g. Two-week playlist reminder"
          style={{ width: "100%", boxSizing: "border-box", background: "#fff", border: `1.5px solid ${C.border}`, borderRadius: 12, padding: "12px 14px", color: C.text, fontSize: 14, fontFamily: BRAND_FONT, outline: "none", marginBottom: 18 }}
        />
        <div style={{ fontSize: 12, color: C.muted, marginBottom: 12 }}>Tap a box to edit it. Use + to add a wait, a condition, or another action.</div>
        <div style={{ display: "flex", flexDirection: "column", alignItems: "stretch", maxWidth: 460 }}>
          {steps.map((step, idx) => (
            <div key={step.id}>
              <button
                type="button"
                onClick={() => setSelectedId(step.id)}
                style={{
                  width: "100%",
                  textAlign: "left",
                  background: selected?.id === step.id ? BRAND_ACCENT_SOFT : "#fff",
                  border: `1.5px solid ${selected?.id === step.id ? BRAND_ACCENT : (KIND_COLOR[step.kind] || C.border)}`,
                  borderRadius: 12,
                  padding: "12px 14px",
                  cursor: "pointer",
                  fontFamily: BRAND_FONT,
                }}
              >
                <div style={{ fontSize: 10, fontWeight: 800, letterSpacing: "0.08em", color: KIND_COLOR[step.kind] || C.muted, textTransform: "uppercase" }}>{step.kind}</div>
                <div style={{ fontWeight: 800, marginTop: 2, color: C.text }}>{step.label}</div>
                <div style={{ fontSize: 12, color: C.muted, marginTop: 2 }}>{stepDetail(draft, step)}</div>
              </button>
              {idx < steps.length - 1 || step.kind !== "applies" ? (
                <div style={{ display: "flex", flexDirection: "column", alignItems: "center", padding: "4px 0" }}>
                  <div style={{ color: C.muted, fontSize: 16, lineHeight: "18px" }}>↓</div>
                  {insertChoices(step, draft).length ? (
                    <button
                      type="button"
                      aria-label={`Add a step after ${step.label}`}
                      onClick={() => setInsertAfter(insertAfter === step.id ? null : step.id)}
                      style={{ width: 28, height: 28, borderRadius: 999, border: `1.5px solid ${BRAND_ACCENT}`, background: "#fff", color: BRAND_ACCENT, fontWeight: 900, cursor: "pointer" }}
                    >
                      +
                    </button>
                  ) : null}
                  {insertAfter === step.id ? (
                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap", justifyContent: "center", margin: "8px 0" }}>
                      {insertChoices(step, draft).map((choice) => (
                        <button
                          key={choice.id}
                          type="button"
                          onClick={() => {
                            const next = addDraftStep(draft, choice.id, step.id);
                            onChange(next);
                            setInsertAfter(null);
                            if (choice.id === "wait") setSelectedId("wait");
                            if (choice.id === "condition") setSelectedId("condition");
                            if (choice.id === "action") {
                              const afterIdx = String(step.id).startsWith("action_") ? Number(String(step.id).slice(7)) + 1 : (next.actions.length - 1);
                              setSelectedId(`action_${afterIdx}`);
                            }
                          }}
                          style={{ border: `1px solid ${C.border}`, background: "#fff", borderRadius: 999, padding: "6px 10px", fontWeight: 700, fontSize: 12, cursor: "pointer", fontFamily: BRAND_FONT }}
                        >
                          {choice.label}
                        </button>
                      ))}
                    </div>
                  ) : null}
                  {idx < steps.length - 1 ? <div style={{ color: C.muted, fontSize: 16, lineHeight: "18px" }}>↓</div> : null}
                </div>
              ) : null}
            </div>
          ))}
        </div>
        <div className="cuepoint-auto-phone-preview" style={{ display: "none", marginTop: 16 }}>
          <div style={{ fontSize: 11, fontWeight: 800, letterSpacing: "0.14em", textTransform: "uppercase", color: C.muted, marginBottom: 8 }}>Preview</div>
          <div style={{ fontSize: 14, color: C.text, lineHeight: 1.55, marginBottom: 12, fontWeight: 600 }}>{previewAutomationSentence(draft)}</div>
          <div style={{ background: "#FFF8E8", border: "1px solid #F0D98A", borderRadius: 12, padding: "12px 14px", fontSize: 12, color: "#8A6A1A", lineHeight: 1.45 }}>
            Nothing sends without a matching event. You’ll get a copy of the first run.
          </div>
        </div>
      </div>
      {selected ? <button type="button" className="cuepoint-auto-builder-backdrop" aria-label="Close step editor" onClick={() => setSelectedId(null)} style={{ display: "none", border: "none", padding: 0, cursor: "pointer" }} /> : null}
      <div className={`cuepoint-auto-builder-panel${selected ? " is-open" : ""}`} style={{ padding: "20px 20px 16px", background: "#F7F7FA" }}>
        {panel}
        <div style={{ fontSize: 11, fontWeight: 800, letterSpacing: "0.14em", textTransform: "uppercase", color: C.muted, margin: "18px 0 12px" }}>Preview</div>
        <div style={{ fontSize: 14, color: C.text, lineHeight: 1.55, marginBottom: 16, fontWeight: 600 }}>
          {previewAutomationSentence(draft)}
        </div>
        {(draft.actions || []).filter((row) => row.type !== "send_sms").slice(0, 1).map((row) => (
          <div key={row.type + (row.template?.subject || "")} style={{ background: "#fff", border: `1px solid ${C.border}`, borderRadius: 14, padding: 14, marginBottom: 14 }}>
            <div style={{ fontWeight: 800, fontSize: 13, color: C.text, marginBottom: 6 }}>{row.type === "create_task" ? (row.template?.subject || "Task") : (row.template?.subject || "Message")}</div>
            <div style={{ fontSize: 13, color: C.text, lineHeight: 1.55 }}>{(row.template?.body || "").split("\n").filter(Boolean).slice(0, 3).join(" ")}</div>
          </div>
        ))}
        <div style={{ background: "#FFF8E8", border: "1px solid #F0D98A", borderRadius: 12, padding: "12px 14px", fontSize: 12, color: "#8A6A1A", lineHeight: 1.45, display: "flex", gap: 8, alignItems: "flex-start" }}>
          <span style={{ fontWeight: 900, color: "#C9A227" }}>!</span>
          <span>Nothing sends without a matching event. You’ll get a copy of the first run.</span>
        </div>
      </div>
    </div>
  );
}

function StepPanel({ draft, step, toggleType, patch, updateAction, onRemove, onMove, onClose }) {
  if (!step) return null;
  const field = { width: "100%", boxSizing: "border-box", background: "#fff", border: `1.5px solid ${C.border}`, borderRadius: 12, padding: "10px 12px", fontFamily: BRAND_FONT, fontSize: 14 };
  return (
    <div>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 8, alignItems: "center", marginBottom: 12 }}>
        <div style={{ fontWeight: 900, fontSize: 16 }}>{step.label}</div>
        <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
          {!step.locked && !(step.kind === "action" && (draft.actions || []).length < 2) ? (
            <button type="button" onClick={onRemove} style={{ border: "none", background: "none", color: "#B42318", fontWeight: 800, cursor: "pointer", fontFamily: BRAND_FONT }}>Remove</button>
          ) : null}
          <button type="button" onClick={onClose} style={{ border: "none", background: "none", color: BRAND_ACCENT, fontWeight: 800, cursor: "pointer", fontFamily: BRAND_FONT }}>Done</button>
        </div>
      </div>
      {step.kind === "applies" ? (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
          {BUILDER_EVENT_TYPES.map((option) => {
            const on = (draft.eventTypes || []).includes(option.id);
            return (
              <button key={option.id} type="button" onClick={() => toggleType(option.id)} style={{ padding: "9px 14px", borderRadius: 999, cursor: "pointer", fontFamily: BRAND_FONT, fontWeight: 700, fontSize: 13, border: `1.5px solid ${on ? BRAND_ACCENT : C.border}`, background: on ? BRAND_ACCENT : "#fff", color: on ? "#fff" : C.text }}>
                {option.label}
              </button>
            );
          })}
        </div>
      ) : null}
      {step.kind === "trigger" ? (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {BUILDER_TRIGGERS.map((trigger) => {
            const on = draft.trigger === trigger.id;
            return (
              <button
                key={trigger.id}
                type="button"
                onClick={() => patch({ trigger: trigger.id, triggerDays: trigger.needsDays ? (draft.triggerDays || trigger.defaultDays || 14) : draft.triggerDays })}
                style={{ textAlign: "left", padding: "12px 14px", borderRadius: 14, cursor: "pointer", fontFamily: BRAND_FONT, border: `2px solid ${on ? BRAND_ACCENT : C.border}`, background: on ? BRAND_ACCENT_SOFT : "#fff" }}
              >
                <div style={{ fontWeight: 800, fontSize: 13 }}>{trigger.label}</div>
                {trigger.desc ? <div style={{ fontSize: 12, color: C.muted, marginTop: 2 }}>{trigger.desc}</div> : null}
              </button>
            );
          })}
          {triggerNeedsDays(draft.trigger) ? (
            <label style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, marginTop: 6, fontWeight: 800, fontSize: 13 }}>
              How many days?
              <input type="number" min={1} max={400} value={draft.triggerDays ?? 14} onChange={(e) => patch({ triggerDays: Math.max(1, Number(e.target.value) || 1) })} style={{ ...field, width: 80, textAlign: "center" }} />
            </label>
          ) : null}
        </div>
      ) : null}
      {step.kind === "wait" ? (
        <label style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, fontWeight: 800, fontSize: 13 }}>
          Wait this many days after the trigger
          <input type="number" min={1} max={400} value={draft.waitDays ?? 1} onChange={(e) => patch({ waitDays: Math.max(1, Number(e.target.value) || 1) })} style={{ ...field, width: 80, textAlign: "center" }} />
        </label>
      ) : null}
      {step.kind === "condition" ? (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {BUILDER_CONDITIONS.map((condition) => {
            const on = (draft.conditions || []).some((row) => row.type === condition.id);
            return (
              <button
                key={condition.id}
                type="button"
                onClick={() => {
                  const current = draft.conditions || [];
                  const next = on ? current.filter((row) => row.type !== condition.id) : [...current, { type: condition.id }];
                  patch({ conditions: next });
                }}
                style={{ textAlign: "left", padding: "12px 14px", borderRadius: 14, cursor: "pointer", fontFamily: BRAND_FONT, border: `2px solid ${on ? BRAND_ACCENT : C.border}`, background: on ? BRAND_ACCENT_SOFT : "#fff", fontWeight: 700 }}
              >
                {condition.label}
              </button>
            );
          })}
        </div>
      ) : null}
      {step.kind === "action" ? (
        <ActionPanel draft={draft} step={step} field={field} updateAction={updateAction} onMove={onMove} />
      ) : null}
    </div>
  );
}

function ActionPanel({ draft, step, field, updateAction, onMove }) {
  const action = draft.actions?.[step.index] || { type: "send_email", template: { subject: "", body: "" } };
  return (
    <div>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginBottom: 12 }}>
        {BUILDER_ACTIONS.filter((row) => row.live !== false || row.id === "send_sms").map((option) => {
          const on = action.type === option.id;
          const disabled = option.live === false;
          return (
            <button
              key={option.id}
              type="button"
              disabled={disabled}
              onClick={() => { if (!disabled) updateAction(step.index, { type: option.id }); }}
              style={{ padding: "12px 10px", borderRadius: 14, cursor: disabled ? "not-allowed" : "pointer", opacity: disabled ? 0.45 : 1, fontFamily: BRAND_FONT, border: `2px solid ${on ? BRAND_ACCENT : C.border}`, background: on ? BRAND_ACCENT_SOFT : "#fff", fontWeight: 800, fontSize: 12 }}
            >
              {option.label}{option.badge ? ` · ${option.badge}` : ""}
            </button>
          );
        })}
      </div>
      {action.type === "send_sms" ? (
        <div style={{ background: "#FFF4E8", border: "1px solid #F5D0A8", borderRadius: 12, padding: 12, fontSize: 13, color: "#9A5B10", marginBottom: 12 }}>
          SMS isn’t live yet — pick Email to save this rule.
        </div>
      ) : null}
      {(draft.actions || []).length > 1 ? (
        <div style={{ display: "flex", gap: 8, marginBottom: 12 }}>
          <button type="button" onClick={() => onMove(-1)} disabled={step.index === 0} style={{ ...miniBtn, opacity: step.index === 0 ? 0.4 : 1 }}>Move up</button>
          <button type="button" onClick={() => onMove(1)} disabled={step.index === draft.actions.length - 1} style={{ ...miniBtn, opacity: step.index === draft.actions.length - 1 ? 0.4 : 1 }}>Move down</button>
        </div>
      ) : null}
      {action.type !== "send_sms" ? (
        <>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 10 }}>
            {BUILDER_TEMPLATE_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => updateAction(step.index, { presetId: preset.id, template: { subject: preset.subject, body: preset.body } })}
                style={{ padding: "8px 12px", borderRadius: 999, cursor: "pointer", fontFamily: BRAND_FONT, fontWeight: 700, fontSize: 12, border: `1.5px solid ${action.presetId === preset.id ? BRAND_ACCENT : C.border}`, background: action.presetId === preset.id ? BRAND_ACCENT : "#fff", color: action.presetId === preset.id ? "#fff" : C.text }}
              >
                {preset.label}
              </button>
            ))}
          </div>
          <input value={action.template?.subject || ""} onChange={(e) => updateAction(step.index, { template: { subject: e.target.value } })} placeholder="Subject or task title" style={{ ...field, marginBottom: 8 }} />
          <textarea value={action.template?.body || ""} onChange={(e) => updateAction(step.index, { template: { body: e.target.value } })} rows={6} placeholder="Message" style={{ ...field, resize: "vertical", lineHeight: 1.5 }} />
        </>
      ) : null}
    </div>
  );
}

const miniBtn = { border: `1px solid ${C.border}`, borderRadius: 8, padding: "8px 10px", background: "#fff", cursor: "pointer", fontWeight: 700, fontFamily: BRAND_FONT };
