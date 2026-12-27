import { BRAND_FONT } from "../brand";

export default function HeroMetric({
  kicker = "Up next",
  metric,
  detail,
  action,
}) {
  if (!metric) return null;
  const isWord = metric.kind === "today";
  return (
    <div style={{ fontFamily: BRAND_FONT, color: "var(--cp-text)" }}>
      {kicker ? <div className="cp-kicker" style={{ marginBottom: 8 }}>{kicker}</div> : null}
      <div
        className="cp-hero-metric"
        style={{
          display: "flex",
          alignItems: "baseline",
          flexWrap: "wrap",
          gap: 0,
          fontSize: isWord ? "clamp(40px, 9vw, 64px)" : undefined,
        }}
      >
        <span>{metric.lead}</span>
        {metric.unit ? <span className="cp-hero-unit">{metric.unit}</span> : null}
        {metric.trail ? (
          <>
            <span style={{ marginLeft: "0.18em" }}>{metric.trail}</span>
            {metric.trailUnit ? <span className="cp-hero-unit">{metric.trailUnit}</span> : null}
          </>
        ) : null}
      </div>
      {(metric.caption || detail) && (
        <div style={{
          marginTop: 12,
          fontSize: "var(--cp-text-base)",
          color: "var(--cp-muted)",
          fontWeight: 600,
          lineHeight: 1.4,
        }}
        >
          {detail || metric.caption}
        </div>
      )}
      {action}
    </div>
  );
}

export function StatusPill({ tone = "green", children }) {
  const color = {
    green: "var(--cp-green)",
    amber: "var(--cp-yellow)",
    blue: "var(--cp-blue)",
    red: "var(--cp-red)",
  }[tone] || "var(--cp-green)";
  return (
    <span className="cp-status-pill">
      <span className="cp-status-dot" style={{ background: color, color }} />
      {children}
    </span>
  );
}
