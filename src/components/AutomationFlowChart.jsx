import { LIGHT_THEME as C, BRAND_FONT } from "../brand";
import { automationFlowNodes } from "../automationFlow";

const COLORS = {
  trigger: "#6C4DF6",
  wait: "#CA8A04",
  condition: "#2563EB",
  action: "#16A34A",
  paused: "#9CA3AF",
};

export function AutomationFlowChart({ automation, onEdit }) {
  const nodes = automationFlowNodes(automation);
  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "stretch", gap: 0, fontFamily: BRAND_FONT }}>
      {nodes.map((node, idx) => (
        <div key={node.id}>
          <button
            type="button"
            onClick={() => onEdit?.(automation, node)}
            style={{
              width: "100%",
              textAlign: "left",
              background: "#fff",
              border: `1.5px solid ${COLORS[node.status === "paused" ? "paused" : node.kind] || C.border}`,
              borderRadius: 12,
              padding: "10px 12px",
              cursor: "pointer",
              fontFamily: BRAND_FONT,
            }}
          >
            <div style={{ fontSize: 10, fontWeight: 800, letterSpacing: "0.08em", color: COLORS[node.kind] || C.muted, textTransform: "uppercase" }}>{node.kind}</div>
            <div style={{ fontWeight: 800, marginTop: 2 }}>{node.label}</div>
            {node.detail ? <div style={{ fontSize: 12, color: C.muted, marginTop: 2 }}>{node.detail}</div> : null}
          </button>
          {idx < nodes.length - 1 ? <div style={{ textAlign: "center", color: C.muted, fontSize: 16, lineHeight: "18px" }}>↓</div> : null}
        </div>
      ))}
    </div>
  );
}

export function EventAutomationMap({ rows = [] }) {
  if (!rows.length) return <div style={{ color: C.muted, fontSize: 13 }}>No automations for this event yet.</div>;
  const tone = { sent: "#16A34A", coming: "#2563EB", waiting: "#CA8A04", stuck: "#DC2626", paused: "#9CA3AF" };
  return (
    <div>
      {rows.map((row) => (
        <div key={row.id} style={{ display: "flex", justifyContent: "space-between", gap: 10, padding: "8px 0", borderBottom: `1px solid ${C.border}` }}>
          <div>
            <div style={{ fontWeight: 700, fontSize: 13 }}>{row.name}</div>
            <div style={{ fontSize: 12, color: C.muted }}>{row.detail}{row.date ? ` · ${new Date(row.date).toLocaleString()}` : ""}</div>
          </div>
          <span style={{ color: tone[row.state] || C.muted, fontWeight: 800, fontSize: 11, textTransform: "uppercase" }}>{row.state}</span>
        </div>
      ))}
    </div>
  );
}
