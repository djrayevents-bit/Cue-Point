import { useMemo, useState } from "react";
import { LIGHT_THEME as C, BRAND_FONT, TYPE } from "../brand";
import { firstViewProgressDelta, planningChangesForRecord, progressDelta, upcomingProgressRows } from "../eventProgress";
import { unseenChangeCount } from "../planningChanges";

export function ProgressPage({
  events = [],
  rentals = [],
  businesses = [],
  contracts = [],
  invoices = [],
  questionnaireInstances = [],
  timelines = {},
  crewConfirmations = {},
  planningChanges = {},
  progressViews = {},
  setProgressViews,
  onOpenEvent,
  onOpenRental,
}) {
  const [businessId, setBusinessId] = useState("all");
  const [kind, setKind] = useState("all");
  const rows = useMemo(() => upcomingProgressRows({
    events,
    rentals,
    businessId,
    ctx: { contracts, invoices, questionnaireInstances, timelines, crewConfirmations },
  }).filter((row) => kind === "all" || row.kind === kind), [events, rentals, businessId, kind, contracts, invoices, questionnaireInstances, timelines, crewConfirmations]);

  const unseenTotal = unseenChangeCount(planningChanges);

  return (
    <div style={{ fontFamily: BRAND_FONT }}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap", marginBottom: 16 }}>
        <div>
          <h2 style={{ ...TYPE.pageTitle, margin: 0 }}>Progress</h2>
          <div style={{ color: C.muted, fontSize: 14, marginTop: 4 }}>Upcoming events, rentals, and productions.</div>
        </div>
        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
          <span aria-label={`${unseenTotal} unseen client updates`} style={{ background: unseenTotal ? C.accent : C.surfaceAlt, color: unseenTotal ? "#fff" : C.muted, borderRadius: 999, padding: "6px 10px", fontWeight: 800, fontSize: 12 }}>
            {unseenTotal} new
          </span>
        </div>
      </div>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 16 }}>
        <select value={businessId} onChange={(e) => setBusinessId(e.target.value)} style={selectStyle}>
          <option value="all">Both businesses</option>
          {(businesses || []).map((biz) => <option key={biz.id} value={biz.id}>{biz.name}</option>)}
        </select>
        {["all", "event", "rental", "production"].map((id) => (
          <button key={id} type="button" onClick={() => setKind(id)} style={{ ...chipStyle, background: kind === id ? C.accent : "#fff", color: kind === id ? "#fff" : C.text }}>
            {id === "all" ? "All" : id[0].toUpperCase() + id.slice(1)}
          </button>
        ))}
      </div>
      {rows.length === 0 ? (
        <div style={{ color: C.muted, padding: 24, background: "#fff", border: `1px solid ${C.border}`, borderRadius: 14 }}>No upcoming records match this filter.</div>
      ) : rows.map((row) => {
        const prev = progressViews[row.id];
        const history = row.kind === "rental" ? [] : planningChangesForRecord(planningChanges, row.record.id);
        const firstView = !prev || prev.pct == null;
        const delta = firstView
          ? firstViewProgressDelta(row.progress, row.record, row.kind === "rental" ? "rental" : "event", { contracts, invoices, questionnaireInstances, timelines, crewConfirmations }, history)
          : progressDelta(prev.pct, row.progress.pct, row.progress.items, prev.items);
        const unseen = row.kind === "rental" ? 0 : unseenChangeCount(planningChanges, row.record.id);
        return (
          <button
            key={row.id}
            type="button"
            onClick={() => {
              setProgressViews?.((cur) => ({ ...(cur || {}), [row.id]: { pct: row.progress.pct, items: row.progress.items, at: new Date().toISOString() } }));
              if (row.kind === "rental") onOpenRental?.(row.record);
              else onOpenEvent?.(row.record.id, unseen > 0);
            }}
            style={{ display: "block", width: "100%", textAlign: "left", background: "#fff", border: `1px solid ${C.border}`, borderRadius: 16, padding: 16, marginBottom: 12, cursor: "pointer", fontFamily: BRAND_FONT }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", gap: 10 }}>
              <div>
                <div style={{ fontWeight: 800 }}>{row.title}</div>
                <div style={{ fontSize: 12, color: C.muted }}>{row.kind} · {row.date}</div>
              </div>
              <div style={{ fontWeight: 800 }}>{row.progress.pct}%</div>
            </div>
            <div style={{ height: 8, background: C.surfaceAlt, borderRadius: 99, marginTop: 10, overflow: "hidden" }}>
              <div style={{ width: `${row.progress.pct}%`, height: "100%", background: C.accent }} />
            </div>
            {delta?.changed ? (
              <div style={{ fontSize: 12, color: C.muted, marginTop: 8 }}>
                Why it changed: {delta.label}{delta.reasons?.length ? ` · ${delta.reasons.slice(0, 2).join(" · ")}` : ""}
              </div>
            ) : null}
            {unseen > 0 ? <div style={{ fontSize: 12, color: C.accent, marginTop: 6, fontWeight: 700 }}>{unseen} unseen client update{unseen === 1 ? "" : "s"}</div> : null}
          </button>
        );
      })}
    </div>
  );
}

const selectStyle = { border: `1px solid ${C.border}`, borderRadius: 8, padding: "8px 10px", fontFamily: BRAND_FONT };
const chipStyle = { border: `1px solid ${C.border}`, borderRadius: 999, padding: "7px 12px", fontWeight: 700, cursor: "pointer", fontFamily: BRAND_FONT };
