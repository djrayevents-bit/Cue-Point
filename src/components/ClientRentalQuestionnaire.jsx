import React, { useMemo, useState } from "react";
import { BRAND_FONT, BRAND_RADIUS } from "../brand";
import { CueMark } from "./CuePointLogo";
import { FormConsent, PublicLegalFooter, useDocumentTitle } from "./PublicLegal";

const FONT = BRAND_FONT;

function hexRgb(hex) {
  const h = String(hex || "#6C4DF6").replace("#", "");
  const n = h.length === 3 ? h.split("").map((c) => c + c).join("") : h.padEnd(6, "0").slice(0, 6);
  return {
    r: parseInt(n.slice(0, 2), 16) || 108,
    g: parseInt(n.slice(2, 4), 16) || 77,
    b: parseInt(n.slice(4, 6), 16) || 246,
  };
}
function tint(hex, a) {
  const { r, g, b } = hexRgb(hex);
  return `rgba(${r},${g},${b},${a})`;
}

function fmtDate(ds) {
  if (!ds) return "";
  try {
    return new Date(String(ds).slice(0, 10) + "T00:00:00").toLocaleDateString("en-US", {
      weekday: "short", month: "short", day: "numeric", year: "numeric",
    });
  } catch {
    return ds;
  }
}

/**
 * Lightweight LED / rental questionnaire fill UI (not the event client portal).
 * QuestionAnswerInput is injected from App.jsx so photo type stays in one place.
 */
export default function ClientRentalQuestionnaire({
  profile = {},
  rental = null,
  questions = [],
  sections = [],
  answers = {},
  onChangeAnswer,
  onSubmit,
  submitting = false,
  submitted = false,
  QuestionAnswerInput,
  normalizeQTypeForFill,
  parsePhotoAnswer,
}) {
  const brand = profile.brandColor || "#6C4DF6";
  const djName = profile.businessName || profile.djName || "Your DJ";
  const rentalName = rental?.eventName || rental?.name || rental?.client || "LED Poster rental";
  const dateLine = [fmtDate(rental?.startDate), fmtDate(rental?.endDate)].filter(Boolean).join(" → ");
  const [localErr, setLocalErr] = useState("");
  const [consent, setConsent] = useState(false);
  useDocumentTitle(`Rental questionnaire — ${djName}`);

  const isAnswered = (q) => {
    const a = answers[q.id]?.answer;
    if (a == null || a === "") return false;
    const type = normalizeQTypeForFill ? normalizeQTypeForFill(q?.type) : String(q?.type || "").toLowerCase();
    if (type === "photo") {
      if (parsePhotoAnswer) return parsePhotoAnswer(a).length > 0;
      if (Array.isArray(a)) return a.length > 0;
      return String(a).trim().length > 2;
    }
    return String(a).trim() !== "";
  };

  const blocks = useMemo(() => {
    const matchSection = (q, sec) => {
      const raw = String(q?.section || "General").trim().toLowerCase();
      const id = String(sec?.id ?? "").trim().toLowerCase();
      const label = String(sec?.label ?? "").trim().toLowerCase();
      return !!raw && (raw === id || (!!label && raw === label));
    };
    const groupedIds = new Set();
    (sections || []).forEach((sec) => {
      questions.filter((q) => matchSection(q, sec)).forEach((q) => groupedIds.add(q.id));
    });
    const orphanQs = questions.filter((q) => !groupedIds.has(q.id));
    return [
      ...(sections || []).map((sec) => ({ sec, qs: questions.filter((q) => matchSection(q, sec)) })),
      ...(orphanQs.length ? [{ sec: { id: "General", label: "General" }, qs: orphanQs }] : []),
    ].filter((b) => b.qs.length);
  }, [questions, sections]);

  const doneCount = questions.filter(isAnswered).length;
  const total = questions.length;
  const pct = total ? Math.round((doneCount / total) * 100) : 0;

  const handleSubmit = async () => {
    setLocalErr("");
    if (!consent) {
      setLocalErr("Please agree to the Privacy Policy and Terms of Service.");
      return;
    }
    if (!total) {
      setLocalErr("No questions on this form yet.");
      return;
    }
    try {
      await onSubmit?.();
    } catch (e) {
      setLocalErr(e?.message || "Could not submit. Please try again.");
    }
  };

  if (submitted) {
    return (
      <div style={{ minHeight: "100vh", background: "#F7F7F9", fontFamily: FONT, color: "#F4F5F8" }}>
        <header style={{ background: brand, color: "#fff", padding: "28px 20px 36px" }}>
          <div style={{ maxWidth: 640, margin: "0 auto", display: "flex", alignItems: "center", gap: 12 }}>
            {profile.logoPhoto ? (
              <img src={profile.logoPhoto} alt={`${djName} logo`} style={{ width: 44, height: 44, borderRadius: 12, objectFit: "cover" }} />
            ) : (
              <div style={{ width: 44, height: 44, borderRadius: 12, background: "rgba(255,255,255,0.2)", display: "grid", placeItems: "center" }}>
                <CueMark size={22} tileFill="rgba(255,255,255,0.95)" barFill={brand} />
              </div>
            )}
            <div>
              <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: "0.08em", textTransform: "uppercase", opacity: 0.85 }}>Rental questionnaire</div>
              <div style={{ fontSize: 18, fontWeight: 800 }}>{djName}</div>
            </div>
          </div>
        </header>
        <main style={{ maxWidth: 640, margin: "-18px auto 40px", padding: "0 16px" }}>
          <div style={{
            background: "rgba(12,14,24,0.62)", borderRadius: BRAND_RADIUS.card, border: "1px solid rgba(255,255,255,0.12)",
            padding: "36px 28px", textAlign: "center", boxShadow: "0 8px 28px rgba(22,22,26,0.06)",
          }}>
            <div style={{
              width: 56, height: 56, borderRadius: "50%", background: tint(brand, 0.12), color: brand,
              display: "grid", placeItems: "center", margin: "0 auto 16px", fontSize: 24, fontWeight: 800,
            }}>✓</div>
            <h1 style={{ fontSize: 22, fontWeight: 800, margin: "0 0 8px" }}>Thanks — we got it</h1>
            <p style={{ margin: 0, color: "#C5C7D1", fontSize: 14, lineHeight: 1.55 }}>
              Your LED poster details were sent to {djName}. They’ll follow up if anything else is needed.
            </p>
          </div>
        </main>
      </div>
    );
  }

  return (
    <div style={{ minHeight: "100vh", background: "#F7F7F9", fontFamily: FONT, color: "#F4F5F8" }}>
      <header style={{ background: brand, color: "#fff", padding: "28px 20px 40px" }}>
        <div style={{ maxWidth: 640, margin: "0 auto" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 18 }}>
            {profile.logoPhoto ? (
              <img src={profile.logoPhoto} alt={`${djName} logo`} style={{ width: 44, height: 44, borderRadius: 12, objectFit: "cover" }} />
            ) : (
              <div style={{ width: 44, height: 44, borderRadius: 12, background: "rgba(255,255,255,0.2)", display: "grid", placeItems: "center" }}>
                <CueMark size={22} tileFill="rgba(255,255,255,0.95)" barFill={brand} />
              </div>
            )}
            <div>
              <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: "0.08em", textTransform: "uppercase", opacity: 0.85 }}>
                LED Poster form
              </div>
              <div style={{ fontSize: 18, fontWeight: 800 }}>{djName}</div>
            </div>
          </div>
          <h1 style={{ fontSize: 26, fontWeight: 900, letterSpacing: "-0.02em", margin: "0 0 6px", lineHeight: 1.2 }}>
            {rentalName}
          </h1>
          {dateLine && <div style={{ fontSize: 14, opacity: 0.9 }}>{dateLine}</div>}
          {rental?.venue && <div style={{ fontSize: 13, opacity: 0.8, marginTop: 4 }}>{rental.venue}</div>}
        </div>
      </header>

      <main style={{ maxWidth: 640, margin: "-20px auto 48px", padding: "0 16px" }}>
        <div style={{
          background: "rgba(12,14,24,0.62)", borderRadius: BRAND_RADIUS.card, border: "1px solid rgba(255,255,255,0.12)",
          padding: "14px 16px", marginBottom: 16, boxShadow: "0 4px 16px rgba(22,22,26,0.04)",
        }}>
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, fontWeight: 700, marginBottom: 8 }}>
            <span style={{ color: "#C5C7D1" }}>{doneCount}/{total} answered</span>
            <span style={{ color: brand }}>{pct}%</span>
          </div>
          <div style={{ height: 8, borderRadius: 99, background: "#F0F0F4", overflow: "hidden" }}>
            <div style={{ height: "100%", width: `${pct}%`, background: brand, borderRadius: 99, transition: "width 0.25s" }} />
          </div>
        </div>

        {blocks.map(({ sec, qs }) => (
          <section
            key={sec.id || sec.label}
            style={{
              background: "rgba(12,14,24,0.62)",
              borderRadius: BRAND_RADIUS.card,
              border: "1px solid rgba(255,255,255,0.12)",
              padding: "20px 18px",
              marginBottom: 14,
              boxShadow: "0 2px 10px rgba(22,22,26,0.04)",
            }}
          >
            <div style={{ marginBottom: 16, paddingBottom: 12, borderBottom: "1px solid rgba(255,255,255,0.12)" }}>
              <div style={{ fontWeight: 800, fontSize: 15, color: brand }}>{sec.label || sec.id}</div>
              {sec.desc && <div style={{ fontSize: 12, color: "#C5C7D1", marginTop: 4, lineHeight: 1.45 }}>{sec.desc}</div>}
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
              {qs.map((q) => (
                <div key={q.id}>
                  <label style={{
                    display: "block", fontSize: 12, fontWeight: 700, color: "#C5C7D1",
                    textTransform: "uppercase", letterSpacing: "0.04em", marginBottom: 8,
                  }}>
                    {q.q}
                    {isAnswered(q) && <span style={{ color: "#16A34A", marginLeft: 6 }}>✓</span>}
                  </label>
                  {QuestionAnswerInput ? (
                    <QuestionAnswerInput
                      q={q}
                      value={answers[q.id]?.answer || ""}
                      onChange={(val) => onChangeAnswer?.(q.id, val)}
                      inputStyle={{
                        width: "100%", boxSizing: "border-box", padding: "11px 12px",
                        border: "1px solid rgba(255,255,255,0.12)", borderRadius: BRAND_RADIUS.field,
                        background: "rgba(255,255,255,0.06)", fontSize: 14, fontFamily: FONT, color: "#F4F5F8", outline: "none",
                      }}
                    />
                  ) : (
                    <input
                      value={answers[q.id]?.answer || ""}
                      onChange={(e) => onChangeAnswer?.(q.id, e.target.value)}
                      style={{
                        width: "100%", boxSizing: "border-box", padding: "11px 12px",
                        border: "1px solid rgba(255,255,255,0.12)", borderRadius: BRAND_RADIUS.field,
                        background: "rgba(255,255,255,0.06)", fontSize: 14, fontFamily: FONT,
                      }}
                    />
                  )}
                </div>
              ))}
            </div>
          </section>
        ))}

        {!questions.length && (
          <div style={{ textAlign: "center", color: "#C5C7D1", padding: 40, fontSize: 14 }}>
            This form doesn’t have questions yet. Ask your DJ to attach a template.
          </div>
        )}

        {!!questions.length && (
          <div style={{ marginBottom: 14 }}>
            <FormConsent id="standalone-rental-q-consent" checked={consent} onChange={setConsent} />
          </div>
        )}

        {localErr && (
          <div role="alert" aria-live="polite" style={{ color: "#B91C1C", fontSize: 13, marginBottom: 12, textAlign: "center" }}>{localErr}</div>
        )}

        {!!questions.length && (
          <button
            type="button"
            disabled={submitting || !consent}
            onClick={handleSubmit}
            style={{
              width: "100%", padding: "14px 18px", border: "none", borderRadius: 12,
              background: brand, color: "#fff", fontWeight: 800, fontSize: 15,
              fontFamily: FONT, cursor: submitting ? "wait" : "pointer",
              opacity: submitting ? 0.7 : 1, boxShadow: `0 8px 20px ${tint(brand, 0.35)}`,
            }}
          >
            {submitting ? "Sending…" : "Submit form"}
          </button>
        )}

        <PublicLegalFooter businessName={djName} email={profile.email} phone={profile.phone} extra="Rental questionnaire" />
      </main>
    </div>
  );
}
