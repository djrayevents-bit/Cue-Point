import { useState } from "react";
import { BRAND_FONT } from "../brand";
import { COPY_CLIENT, COPY_OWNER } from "../eventPdfData";
import { brandingForEventPdf, buildEventPdfBlob } from "../eventPdf";
import { exportPdfBlob } from "../pdfShare";

const ITEMS = [
  { id: "info", label: "Event information" },
  { id: "timeline", label: "Timeline" },
  { id: "contract", label: "Contract" },
  { id: "music", label: "Music" },
  { id: "packet", label: "Event packet" },
];

export default function EventPdfMenu({
  event,
  profile,
  businesses,
  staff = [],
  equipment = [],
  packages = [],
  addOns = [],
  timelines = {},
  contracts = [],
  requests = [],
  questionnaireInstances = [],
  questionnaireAnswers = {},
  announcementScripts = {},
  timeFormat,
  audienceDefault = COPY_OWNER,
  allowAudienceToggle = true,
  kinds = ITEMS.map((item) => item.id),
  buttonLabel = "Export / PDF",
  buttonStyle,
  compact = false,
}) {
  const [open, setOpen] = useState(false);
  const [audience, setAudience] = useState(audienceDefault);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");

  const run = async (kind) => {
    setError("");
    setBusy(kind);
    try {
      const branded = brandingForEventPdf(profile, businesses, event);
      const { blob, filename } = await buildEventPdfBlob(kind, {
        event,
        profile: branded,
        audience,
        staff,
        equipment,
        packages,
        addOns,
        timelines,
        contracts,
        requests,
        questionnaireInstances,
        questionnaireAnswers,
        announcementScripts,
        timeFormat,
      });
      await exportPdfBlob(blob, filename, { dialogTitle: "Share PDF" });
      setOpen(false);
    } catch (err) {
      setError(err?.message || "Could not make that PDF.");
    } finally {
      setBusy("");
    }
  };

  const visibleItems = ITEMS.filter((item) => kinds.includes(item.id));

  return (
    <div style={{ position: "relative", display: compact ? "block" : "inline-flex" }}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        style={buttonStyle || {
          background: "#fff",
          color: "#16161A",
          border: "1px solid #EEEEF2",
          borderRadius: 999,
          padding: "7px 14px",
          fontSize: 12,
          fontWeight: 700,
          cursor: "pointer",
          fontFamily: BRAND_FONT,
        }}
      >
        {buttonLabel}
      </button>
      {open && (
        <div
          role="menu"
          style={{
            position: compact ? "relative" : "fixed",
            right: compact ? undefined : 24,
            top: compact ? 8 : 72,
            background: "#fff",
            border: "1px solid #EEEEF2",
            borderRadius: 12,
            boxShadow: "0 8px 24px rgba(22,22,26,0.12)",
            minWidth: 220,
            zIndex: 4000,
            padding: 10,
            fontFamily: BRAND_FONT,
          }}
        >
          {allowAudienceToggle && (
            <div style={{ display: "flex", gap: 6, marginBottom: 8 }}>
              {[
                { id: COPY_OWNER, label: "My copy" },
                { id: COPY_CLIENT, label: "Client copy" },
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setAudience(opt.id)}
                  style={{
                    flex: 1,
                    border: "none",
                    borderRadius: 999,
                    padding: "6px 8px",
                    fontSize: 11,
                    fontWeight: 800,
                    cursor: "pointer",
                    fontFamily: "inherit",
                    background: audience === opt.id ? "#EFEBFF" : "#F4F4F8",
                    color: audience === opt.id ? "#6C4DF6" : "#4B4B55",
                  }}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          )}
          {visibleItems.map((item) => (
            <button
              key={item.id}
              type="button"
              disabled={!!busy}
              onClick={() => run(item.id)}
              style={{
                display: "block",
                width: "100%",
                textAlign: "left",
                padding: "9px 8px",
                background: "none",
                border: "none",
                color: "#16161A",
                fontWeight: 700,
                fontSize: 13,
                cursor: busy ? "wait" : "pointer",
                fontFamily: "inherit",
              }}
            >
              {busy === item.id ? "Preparing…" : item.label}
            </button>
          ))}
          {error ? <div style={{ color: "#DC2626", fontSize: 11, padding: "6px 8px 2px" }}>{error}</div> : null}
        </div>
      )}
    </div>
  );
}

export function PortalPdfButtons({
  event,
  profile,
  timelines,
  contracts,
  requests,
  questionnaire,
  timeFormat,
  brand = "#6C4DF6",
  kinds = ["info", "timeline", "contract", "music"],
}) {
  const [busy, setBusy] = useState("");
  const labels = {
    info: "Event info PDF",
    timeline: "Timeline PDF",
    contract: "Contract PDF",
    music: "Music PDF",
  };
  const run = async (kind) => {
    setBusy(kind);
    try {
      const { blob, filename } = await buildEventPdfBlob(kind, {
        event,
        profile,
        audience: COPY_CLIENT,
        timelines: timelines || {},
        contracts: contracts || [],
        requests: requests || [],
        questionnaireInstances: questionnaire ? [questionnaire] : [],
        questionnaireAnswers: questionnaire?.answers ? { [event?.id]: questionnaire.answers } : {},
        timeFormat,
      });
      await exportPdfBlob(blob, filename, { dialogTitle: "Share PDF" });
    } finally {
      setBusy("");
    }
  };
  return (
    <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
      {kinds.map((kind) => (
        <button
          key={kind}
          type="button"
          disabled={!!busy}
          onClick={() => run(kind)}
          style={{
            border: "1px solid #EEEEF2",
            background: "#fff",
            color: brand,
            borderRadius: 999,
            padding: "8px 12px",
            fontWeight: 800,
            fontSize: 12,
            cursor: busy ? "wait" : "pointer",
            fontFamily: BRAND_FONT,
          }}
        >
          {busy === kind ? "Preparing…" : labels[kind]}
        </button>
      ))}
    </div>
  );
}
