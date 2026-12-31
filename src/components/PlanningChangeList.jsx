import { LIGHT_THEME as C, BRAND_FONT } from "../brand";
import { collapseChangeText } from "../planningChanges";

export function PlanningChangeList({ changes = [], highlightId, onOpenChange, onMarkSeen }) {
  if (!changes.length) return null;
  return (
    <div style={{ marginBottom: 16, fontFamily: BRAND_FONT }}>
      <div style={{ fontWeight: 800, fontSize: 14, marginBottom: 8 }}>Client updates</div>
      {changes.map((change) => {
        const active = highlightId && String(highlightId) === String(change.id);
        return (
          <button
            key={change.id}
            type="button"
            onClick={() => { onOpenChange?.(change); onMarkSeen?.(change); }}
            style={{
              display: "block",
              width: "100%",
              textAlign: "left",
              background: active ? "#FFF7D6" : "#fff",
              border: `1px solid ${active ? "#EAB308" : C.border}`,
              borderRadius: 10,
              padding: "10px 12px",
              marginBottom: 8,
              cursor: "pointer",
              fontFamily: BRAND_FONT,
            }}
          >
            <div style={{ fontWeight: 700, fontSize: 13 }}>{collapseChangeText(change.summary)}</div>
            <div style={{ fontSize: 11, color: C.muted, marginTop: 3 }}>
              {change.who || "client"} · {change.at ? new Date(change.at).toLocaleString() : ""}
              {change.seen ? "" : " · New"}
            </div>
            {active ? (
              <div style={{ fontSize: 12, marginTop: 6 }}>
                Before: <strong>{collapseChangeText(change.before)}</strong> · After: <strong>{collapseChangeText(change.after)}</strong>
              </div>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}
