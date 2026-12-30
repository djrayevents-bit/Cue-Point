import { LIGHT_THEME as C, BRAND_FONT } from "../brand";
import {
  QUESTIONNAIRE_TIMELINE_TAG,
  applyPendingQuestionnaireUpdate,
  applyQuestionnaireDrafts,
  confirmAllQuestionnaireDrafts,
  confirmTimelineItem,
  mapQuestionnaireToTimeline,
} from "../questionnaireTimeline";

export function QuestionnaireTimelineBanner({
  event,
  questions,
  answers,
  items,
  onSaveItems,
  onRemindClient,
  remindDisabledReason,
}) {
  const mapped = mapQuestionnaireToTimeline({ questions, answers, eventId: event?.id });
  const applied = applyQuestionnaireDrafts(items, mapped);
  const drafts = (items || []).filter((item) => item.tag === QUESTIONNAIRE_TIMELINE_TAG && item.status === "draft");
  const missing = (items || []).filter((item) => item.status === "missing");
  const pending = (items || []).filter((item) => item.pendingQuestionnaireUpdate);
  const hasWork = drafts.length || missing.length || pending.length || mapped.drafts.length || mapped.missing.length;

  if (!hasWork) return null;

  const pullDrafts = () => onSaveItems(applied.items);

  return (
    <div style={{ background: C.accentSoft || "#EFEBFF", border: `1px solid ${C.border}`, borderRadius: 14, padding: 14, marginBottom: 14, fontFamily: BRAND_FONT }}>
      <div style={{ fontWeight: 800, fontSize: 14, marginBottom: 6 }}>From questionnaire</div>
      <div style={{ fontSize: 12, color: C.muted, marginBottom: 10, lineHeight: 1.45 }}>
        Timed answers become draft timeline items. Confirm them before they count as locked.
      </div>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 10 }}>
        <button type="button" onClick={pullDrafts} style={btn(C.accent, "#fff")}>Add draft items</button>
        {drafts.length > 0 && (
          <button type="button" onClick={() => onSaveItems(confirmAllQuestionnaireDrafts(items))} style={btn("#fff", C.text)}>Confirm all</button>
        )}
      </div>
      {drafts.map((item) => (
        <div key={item.id} style={rowStyle}>
          <div>
            <div style={{ fontWeight: 700 }}>{item.event} {item.time ? `· ${item.time}` : ""}</div>
            <div style={{ fontSize: 12, color: C.muted }}>{item.tag}{item.song ? ` · ${item.song}` : ""}</div>
          </div>
          <button type="button" onClick={() => onSaveItems(confirmTimelineItem(items, item.id))} style={btn(C.accent, "#fff")}>Confirm</button>
        </div>
      ))}
      {missing.map((item) => (
        <div key={item.id} style={rowStyle}>
          <div>
            <div style={{ fontWeight: 700 }}>{item.event}</div>
            <div style={{ fontSize: 12, color: C.orange || "#FF7A3C" }}>Missing</div>
          </div>
          <button
            type="button"
            disabled={!!remindDisabledReason}
            title={remindDisabledReason || "Remind client"}
            onClick={() => onRemindClient?.(item)}
            style={btn("#fff", C.text)}
          >
            Remind client
          </button>
        </div>
      ))}
      {pending.map((item) => (
        <div key={`pending-${item.id}`} style={rowStyle}>
          <div>
            <div style={{ fontWeight: 700 }}>{item.event} changed</div>
            <div style={{ fontSize: 12, color: C.muted }}>{item.pendingQuestionnaireUpdate.before} → {item.pendingQuestionnaireUpdate.after}</div>
          </div>
          <button type="button" onClick={() => onSaveItems(applyPendingQuestionnaireUpdate(items, item.id))} style={btn(C.accent, "#fff")}>Update</button>
        </div>
      ))}
    </div>
  );
}

const rowStyle = {
  display: "flex",
  justifyContent: "space-between",
  gap: 10,
  alignItems: "center",
  background: "#fff",
  border: `1px solid ${C.border}`,
  borderRadius: 10,
  padding: "8px 10px",
  marginBottom: 8,
};

const btn = (bg, color) => ({
  background: bg,
  color,
  border: `1px solid ${C.border}`,
  borderRadius: 8,
  padding: "6px 10px",
  fontWeight: 700,
  fontSize: 12,
  cursor: "pointer",
  fontFamily: BRAND_FONT,
});
