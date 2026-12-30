import React, { useMemo, useState } from "react";
import { BRAND_FONT, BRAND_RADIUS, TYPE } from "../brand";
import { CueMark } from "./CuePointLogo";
import { formatDisplayTime } from "../timeFormat";
import { invoicePaidAmount } from "../eventMoney";
import { formatInvoiceNumber } from "../invoiceCore";
import { buildInvoicePdfBlob } from "../invoicePdf";
import { exportInvoicePdf } from "../invoiceShare";
import { FormConsent, PrivacyTermsNotice, PublicLegalFooter, useDocumentTitle, useSessionConsent } from "./PublicLegal";
import { TypedSignatureForm, SignatureAuditBlock } from "./TypedSignatureForm";
import { auditLine } from "../contractSigning";
import SignaturePad from "./SignaturePad";
import { HANDOFF_CONDITION_LABEL, formatHandoffStamp } from "../rentalHandoff";

const FONT = BRAND_FONT;
const PILL = BRAND_RADIUS.pill;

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
function dollars(n) {
  const value = Math.round(Number(n) || 0);
  const abs = Math.abs(value).toLocaleString();
  return value < 0 ? `−$${abs}` : `$${abs}`;
}
function escapeHtml(s) {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
function contractBodyHtml(raw) {
  return escapeHtml(raw).replace(/\n/g, "<br/>");
}
function initials(name) {
  const parts = String(name || "").trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return ((parts[0][0] || "") + (parts[1][0] || "")).toUpperCase();
  return (parts[0] || "YO").slice(0, 2).toUpperCase();
}
function fmtDate(ds, opts = { weekday: "long", month: "long", day: "numeric", year: "numeric" }) {
  if (!ds) return "";
  const d = new Date(String(ds).slice(0, 10) + "T00:00:00");
  if (Number.isNaN(d.getTime())) return ds;
  return d.toLocaleDateString("en-US", opts);
}
function daysUntil(ds) {
  if (!ds) return null;
  const target = new Date(String(ds).slice(0, 10) + "T00:00:00");
  if (Number.isNaN(target.getTime())) return null;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return Math.round((target - today) / 86400000);
}

const ICONS = {
  home: "M2.5 7.5 8 2.5l5.5 5V13.5H9.5v-3h-3v3H2.5V7.5z",
  gear: "M3 4.5h10v2H3v-2zm0 4h10v2H3v-2zm0 4h7v2H3v-2z",
  questionnaire: "M4 2.5h6l2 2V13.5H4V2.5zM6 7h4M6 9.5h3",
  documents: "M4 2.5h6l2 2V13.5H4V2.5zM10 2.5V4.5h2",
  payments: "M2.5 5.5h11v6H2.5v-6zm0 2h11",
  check: "M3.5 8.2 6.6 11.3 12.5 4.8",
};

function Icon({ d, size = 18, color = "currentColor" }) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path d={d} stroke={color} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function Card({ children, style }) {
  return (
    <div style={{
      background: "#fff", border: "1px solid #EEEEF2", borderRadius: BRAND_RADIUS.card,
      padding: "18px 18px", boxShadow: "0 2px 10px rgba(22,22,26,0.04)", ...style,
    }}>{children}</div>
  );
}

function TaskRow({ title, sub, ctaLabel, onClick, color, brand }) {
  return (
    <button
      type="button"
      onClick={onClick}
      style={{
        width: "100%", display: "flex", alignItems: "center", gap: 12, textAlign: "left",
        background: "#fff", border: "1px solid #EEEEF2", borderRadius: 14, padding: "14px 16px",
        cursor: "pointer", fontFamily: FONT, marginBottom: 10,
      }}
    >
      <div style={{
        width: 40, height: 40, borderRadius: 12, background: tint(color || brand, 0.12), color: color || brand,
        display: "grid", placeItems: "center", flexShrink: 0,
      }}>
        <Icon d={ICONS.questionnaire} size={16} color={color || brand} />
      </div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontWeight: 800, fontSize: 14 }}>{title}</div>
        {sub && <div style={{ fontSize: 12, color: "#6B6B76", marginTop: 2 }}>{sub}</div>}
      </div>
      <span style={{ fontSize: 12, fontWeight: 800, color: brand }}>{ctaLabel || "Open"} ›</span>
    </button>
  );
}

/**
 * Rental client portal — parallel to event portal, without music/timeline.
 * Sections: home · gear · questionnaire · documents · payment
 */
export default function ClientRentalPortalUI({
  section, setSection,
  profile = {},
  rental = null,
  contracts = [],
  invoices = [],
  questionnaire = null,
  onChangeAnswer,
  onSubmitQuestionnaire,
  submittingQ = false,
  submittedQ = false,
  QuestionAnswerInput,
  normalizeQTypeForFill,
  parsePhotoAnswer,
  onSignContract,
  focusedPage = null,
  messages = [],
  onSendMessage,
  handoffs = null,
  onSignHandoff,
}) {
  const brand = profile.brandColor || "#6C4DF6";
  const djName = profile.businessName || profile.djName || "Your DJ";
  const logoPhoto = profile.logoPhoto;
  const rentalName = rental?.eventName || rental?.name || "Gear rental";
  const clientName = rental?.client || "Renter";
  const days = daysUntil(rental?.startDate);
  const [navOpen, setNavOpen] = useState(false);
  const [signName, setSignName] = useState("");
  const [signing, setSigning] = useState(false);
  const [signErr, setSignErr] = useState("");
  const [esignConsent, setEsignConsent] = useState(false);
  const [confirmMismatch, setConfirmMismatch] = useState(false);
  const [handoffKind, setHandoffKind] = useState("checkout");
  const [handoffName, setHandoffName] = useState(clientName || "");
  const [handoffSig, setHandoffSig] = useState("");
  const [handoffBusy, setHandoffBusy] = useState(false);
  const [handoffErr, setHandoffErr] = useState("");
  const [qConsent, setQConsent] = useSessionConsent("cuepoint_rental_q_consent");
  useDocumentTitle(`Rental portal — ${profile.businessName || profile.djName || "Rentals & Productions"}`);

  const qTotal = questionnaire?.total || 0;
  const qAnswered = questionnaire?.answeredCount || 0;
  const qLeft = Math.max(0, qTotal - qAnswered);
  const contract = contracts[0] || null;
  const visibleInvoices = (invoices || []).filter((inv) => inv && inv.status !== "Draft");
  const invoice = visibleInvoices[0] || null;
  const invoiceTotal = visibleInvoices.reduce((s, inv) => s + (Number(inv?.amount) || 0), 0);
  const paid = visibleInvoices.reduce((s, inv) => s + invoicePaidAmount(inv), 0);
  const due = Math.max(0, invoiceTotal - paid);
  const gearItems = rental?.items || [];

  const isAnswered = (q) => {
    const a = questionnaire?.answers?.[q.id]?.answer;
    if (a == null || a === "") return false;
    const type = normalizeQTypeForFill ? normalizeQTypeForFill(q?.type) : String(q?.type || "").toLowerCase();
    if (type === "photo") {
      if (parsePhotoAnswer) return parsePhotoAnswer(a).length > 0;
      return Array.isArray(a) ? a.length > 0 : String(a).trim().length > 2;
    }
    return String(a).trim() !== "";
  };

  const qBlocks = useMemo(() => {
    const questions = questionnaire?.questions || [];
    const sections = questionnaire?.sections || [];
    const matchSection = (q, sec) => {
      const raw = String(q?.section || "General").trim().toLowerCase();
      const id = String(sec?.id ?? "").trim().toLowerCase();
      const label = String(sec?.label ?? "").trim().toLowerCase();
      return !!raw && (raw === id || (!!label && raw === label));
    };
    const grouped = new Set();
    sections.forEach((sec) => questions.filter((q) => matchSection(q, sec)).forEach((q) => grouped.add(q.id)));
    const orphan = questions.filter((q) => !grouped.has(q.id));
    return [
      ...sections.map((sec) => ({ sec, qs: questions.filter((q) => matchSection(q, sec)) })),
      ...(orphan.length ? [{ sec: { id: "General", label: "General" }, qs: orphan }] : []),
    ].filter((b) => b.qs.length);
  }, [questionnaire]);

  const nav = [
    { id: "home", label: "Overview", icon: ICONS.home },
    { id: "gear", label: "Gear", icon: ICONS.gear, badge: gearItems.length || null },
    qTotal > 0 && { id: "questionnaire", label: "Form", icon: ICONS.questionnaire, badge: qLeft || null },
    { id: "documents", label: "Documents", icon: ICONS.documents, badge: contract && contract.status !== "Signed" ? 1 : null },
    (handoffs?.checkout || handoffs?.checkin) && { id: "handoff", label: "Handoff", icon: ICONS.check, badge: ((handoffs?.checkout && !handoffs.checkout.signed) || (handoffs?.checkin && !handoffs.checkin.signed)) ? 1 : null },
    visibleInvoices.length > 0 && { id: "payment", label: "Payments", icon: ICONS.payments, badge: due > 0 ? 1 : null },
    { id: "messages", label: "Messages", icon: ICONS.documents },
  ].filter(Boolean).filter((item) => !focusedPage || item.id === focusedPage);

  const active = focusedPage || section || "home";
  const go = (id) => { setSection(id); setNavOpen(false); };

  const dateLine = [fmtDate(rental?.startDate, { month: "short", day: "numeric", year: "numeric" }), fmtDate(rental?.endDate, { month: "short", day: "numeric", year: "numeric" })].filter(Boolean).join(" → ");

  const handleSign = async () => {
    if (!contract || !String(signName).trim() || !esignConsent) return;
    setSigning(true);
    setSignErr("");
    try {
      await onSignContract?.({
        contractId: contract.id,
        signerName: String(signName).trim(),
        signedAt: new Date().toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" }),
        esignConsent: true,
        confirmNameMismatch: confirmMismatch,
      });
    } catch (e) {
      setSignErr(e?.message || "Could not save signature.");
    } finally {
      setSigning(false);
    }
  };

  const sidebar = (
    <aside style={{
      width: 248, flexShrink: 0, background: "#fff", borderRight: "1px solid #EEEFF3",
      display: "flex", flexDirection: "column", padding: "22px 16px 16px", height: "100%",
    }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "0 8px 22px" }}>
        {logoPhoto
          ? <img src={logoPhoto} alt={`${djName} logo`} style={{ width: 36, height: 36, borderRadius: 10, objectFit: "contain" }} />
          : <CueMark size={36} tileFill={brand} barFill="#fff" />}
        <div style={{ minWidth: 0 }}>
          <div style={{ fontWeight: 800, fontSize: 15, color: "#16161A", lineHeight: 1.2 }}>{djName}</div>
          <div style={{ fontSize: 11, color: "#4B4B55", marginTop: 2 }}>Rental portal</div>
        </div>
      </div>
      <nav style={{ flex: 1, display: "flex", flexDirection: "column", gap: 4 }}>
        {nav.map((item) => {
          const on = active === item.id;
          return (
            <button key={item.id} type="button" onClick={() => go(item.id)} style={{
              display: "flex", alignItems: "center", gap: 10, width: "100%",
              background: on ? tint(brand, 0.12) : "transparent",
              color: on ? brand : "#3F3F46",
              border: "none", borderRadius: 12, padding: "10px 12px",
              fontWeight: on ? 800 : 600, fontSize: 14, fontFamily: FONT, cursor: "pointer", textAlign: "left",
            }}>
              <Icon d={item.icon} size={17} color={on ? brand : "#4B4B55"} />
              <span style={{ flex: 1 }}>{item.label}</span>
              {item.badge ? (
                <span style={{
                  minWidth: 20, height: 20, borderRadius: PILL, background: brand, color: "#fff",
                  fontSize: 11, fontWeight: 800, display: "inline-flex", alignItems: "center", justifyContent: "center", padding: "0 6px",
                }}>{item.badge}</span>
              ) : null}
            </button>
          );
        })}
      </nav>
      <div style={{ background: "#F6F6FA", borderRadius: 16, padding: "14px 16px", marginTop: 16 }}>
        <div style={{ ...TYPE.label, color: "#4B4B55", marginBottom: 4 }}>
          {rental?.fulfillmentType === "dropoff" ? "Drop-off" : "Pickup"}
        </div>
        <div style={{ fontSize: 22, fontWeight: 900, letterSpacing: "-0.03em" }}>
          {days == null ? "—" : days === 0 ? "Today" : days > 0 ? `${days} day${days === 1 ? "" : "s"}` : "Done"}
        </div>
        <div style={{ fontSize: 12, color: "#4B4B55", marginTop: 4 }}>
          {fmtDate(rental?.startDate, { weekday: "long", month: "long", day: "numeric" })}
          {rental?.pickupTime ? ` · ${formatDisplayTime(rental.pickupTime)}` : ""}
        </div>
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "16px 6px 4px" }}>
        <div style={{
          width: 36, height: 36, borderRadius: "50%", background: "#16161A", color: "#fff",
          display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 800, fontSize: 12,
        }}>{initials(clientName)}</div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontWeight: 800, fontSize: 13, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{clientName}</div>
          <div style={{ fontSize: 11, color: "#4B4B55" }}>Rental client</div>
        </div>
      </div>
    </aside>
  );

  const home = (
    <div>
      <div style={{
        background: `linear-gradient(135deg, ${brand}, ${tint(brand, 0.75)})`,
        borderRadius: 18, padding: "28px 24px", color: "#fff", marginBottom: 18,
      }}>
        <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: "0.08em", textTransform: "uppercase", opacity: 0.85, marginBottom: 8 }}>
          Gear rental portal
        </div>
        <h1 style={{ margin: 0, fontSize: 28, fontWeight: 900, letterSpacing: "-0.03em", lineHeight: 1.15 }}>{rentalName}</h1>
        <div style={{ marginTop: 10, fontSize: 14, opacity: 0.92 }}>
          {[dateLine, rental?.venue].filter(Boolean).join(" · ")}
        </div>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: 12, marginBottom: 18 }}>
        <Card>
          <div style={{ fontSize: 11, fontWeight: 700, color: "#4B4B55", textTransform: "uppercase", letterSpacing: "0.06em" }}>Status</div>
          <div style={{ fontWeight: 800, fontSize: 16, marginTop: 6 }}>
            {contract?.status === "Signed" ? "Agreement signed" : contract ? "Agreement pending" : "In progress"}
          </div>
        </Card>
        <Card>
          <div style={{ fontSize: 11, fontWeight: 700, color: "#4B4B55", textTransform: "uppercase", letterSpacing: "0.06em" }}>Gear</div>
          <div style={{ fontWeight: 800, fontSize: 16, marginTop: 6 }}>{gearItems.length} item{gearItems.length === 1 ? "" : "s"}</div>
        </Card>
        <Card>
          <div style={{ fontSize: 11, fontWeight: 700, color: "#4B4B55", textTransform: "uppercase", letterSpacing: "0.06em" }}>Balance</div>
          <div style={{ fontWeight: 800, fontSize: 16, marginTop: 6 }}>{invoice ? dollars(due) : "—"}</div>
        </Card>
      </div>

      <div style={{ fontWeight: 800, fontSize: 15, marginBottom: 10 }}>Next up</div>
      {qLeft > 0 && (
        <TaskRow title="Complete your rental form" sub={`${qAnswered} of ${qTotal} answered`} ctaLabel="Continue" onClick={() => go("questionnaire")} brand={brand} />
      )}
      {contract && contract.status !== "Signed" && (
        <TaskRow title="Sign your rental agreement" sub={contract.name || "Contract ready"} ctaLabel="Sign" onClick={() => go("documents")} brand={brand} color="#16A34A" />
      )}
      {handoffs?.checkout && !handoffs.checkout.signed && (
        <TaskRow title="Sign checkout handoff" sub="Confirm the gear and condition you received" ctaLabel="Sign" onClick={() => { setHandoffKind("checkout"); go("handoff"); }} brand={brand} color="#16A34A" />
      )}
      {handoffs?.checkin && !handoffs.checkin.signed && (
        <TaskRow title="Sign return handoff" sub="Confirm the gear and condition you returned" ctaLabel="Sign" onClick={() => { setHandoffKind("checkin"); go("handoff"); }} brand={brand} color="#16A34A" />
      )}
      {due > 0 && (
        <TaskRow title="Review payment" sub={`${dollars(due)} remaining`} ctaLabel="View" onClick={() => go("payment")} brand={brand} color="#EA580C" />
      )}
      {qLeft === 0 && (!contract || contract.status === "Signed") && due <= 0 && (
        <Card>
          <div style={{ fontWeight: 800, fontSize: 15, marginBottom: 6 }}>You're all set</div>
          <div style={{ fontSize: 13, color: "#6B6B76", lineHeight: 1.5 }}>
            {djName} has everything they need for this rental. Review gear or documents anytime.
          </div>
        </Card>
      )}

      {(rental?.venue || rental?.venueAddress) && (
        <Card style={{ marginTop: 16 }}>
          <div style={{ fontWeight: 800, fontSize: 15, marginBottom: 8 }}>Venue</div>
          <div style={{ fontWeight: 700, fontSize: 14 }}>{rental.venue || "Venue"}</div>
          {rental.venueAddress && <div style={{ fontSize: 13, color: "#6B6B76", marginTop: 4, lineHeight: 1.45 }}>{rental.venueAddress}</div>}
          {rental.venueRoom && <div style={{ fontSize: 12, color: "#4B4B55", marginTop: 6 }}>Room · {rental.venueRoom}</div>}
        </Card>
      )}
    </div>
  );

  const gear = (
    <div>
      <h2 style={{ margin: "0 0 6px", fontSize: 22, fontWeight: 900 }}>Gear on this rental</h2>
      <p style={{ margin: "0 0 16px", fontSize: 13, color: "#6B6B76" }}>What you’re renting — quantities included.</p>
      <Card>
        {gearItems.length === 0 ? (
          <div style={{ color: "#6B6B76", fontSize: 13 }}>Gear list will appear here once your DJ adds items.</div>
        ) : gearItems.map((it, i) => (
          <div key={`${it.name}-${i}`} style={{
            display: "flex", justifyContent: "space-between", gap: 12, padding: "12px 0",
            borderBottom: i < gearItems.length - 1 ? "1px solid #EEEEF2" : "none",
          }}>
            <div>
              <div style={{ fontWeight: 700, fontSize: 14 }}>{it.name}</div>
              {it.category && <div style={{ fontSize: 12, color: "#4B4B55", marginTop: 2 }}>{it.category}</div>}
            </div>
            <div style={{ fontWeight: 800, fontSize: 14 }}>×{it.qty || 1}</div>
          </div>
        ))}
      </Card>
    </div>
  );

  const questionnairePage = (
    <div>
      <h2 style={{ margin: "0 0 6px", fontSize: 22, fontWeight: 900 }}>Rental form</h2>
      <p style={{ margin: "0 0 16px", fontSize: 13, color: "#6B6B76" }}>
        Artwork, logos, and details for this rental (including LED Poster content when needed).
      </p>
      {submittedQ || questionnaire?.status === "Completed" ? (
        <Card style={{ textAlign: "center", padding: 36 }}>
          <div style={{
            width: 52, height: 52, borderRadius: "50%", background: tint(brand, 0.12), color: brand,
            display: "grid", placeItems: "center", margin: "0 auto 14px",
          }}>
            <Icon d={ICONS.check} size={20} color={brand} />
          </div>
          <div style={{ fontWeight: 800, fontSize: 18, marginBottom: 6 }}>Form submitted</div>
          <div style={{ fontSize: 13, color: "#6B6B76" }}>Thanks — {djName} has your answers.</div>
        </Card>
      ) : (
        <>
          <div style={{ marginBottom: 14, fontSize: 12, fontWeight: 700, color: "#6B6B76" }}>
            {qAnswered}/{qTotal} answered
          </div>
          {qBlocks.map(({ sec, qs }) => (
            <Card key={sec.id || sec.label} style={{ marginBottom: 14, padding: 0, overflow: "hidden" }}>
              <div style={{ padding: "14px 18px", background: tint(brand, 0.06), borderBottom: "1px solid #EEEEF2" }}>
                <div style={{ fontWeight: 800, fontSize: 14, color: brand }}>{sec.label || sec.id}</div>
                {sec.desc && <div style={{ fontSize: 12, color: "#6B6B76", marginTop: 4 }}>{sec.desc}</div>}
              </div>
              <div style={{ padding: "16px 18px", display: "flex", flexDirection: "column", gap: 16 }}>
                {qs.map((q) => (
                  <div key={q.id}>
                    <label style={{
                      display: "block", fontSize: 12, fontWeight: 700, color: "#6B6B76",
                      textTransform: "uppercase", letterSpacing: "0.04em", marginBottom: 8,
                    }}>
                      {q.q}
                      {isAnswered(q) && <span style={{ color: "#16A34A", marginLeft: 6 }}>✓</span>}
                    </label>
                    {QuestionAnswerInput ? (
                      <QuestionAnswerInput
                        q={q}
                        value={questionnaire?.answers?.[q.id]?.answer || ""}
                        onChange={(val) => onChangeAnswer?.(q.id, val)}
                        inputStyle={{
                          width: "100%", boxSizing: "border-box", padding: "11px 12px",
                          border: "1px solid #E4E4EA", borderRadius: BRAND_RADIUS.field,
                          background: "#FAFAFB", fontSize: 14, fontFamily: FONT, outline: "none",
                        }}
                      />
                    ) : null}
                  </div>
                ))}
              </div>
            </Card>
          ))}
          {qTotal > 0 && (
            <>
            <div style={{ marginBottom: 12 }}>
              <FormConsent id="rental-q-consent" checked={qConsent} onChange={setQConsent} />
            </div>
            <button
              type="button"
              disabled={submittingQ || !qConsent}
              onClick={() => { if (qConsent) onSubmitQuestionnaire?.(); }}
              style={{
                width: "100%", padding: "14px 18px", border: "none", borderRadius: 12,
                background: brand, color: "#fff", fontWeight: 800, fontSize: 15, fontFamily: FONT,
                cursor: submittingQ ? "wait" : "pointer", opacity: submittingQ ? 0.7 : 1,
              }}
            >
              {submittingQ ? "Sending…" : "Submit form"}
            </button>
            </>
          )}
        </>
      )}
    </div>
  );

  const documents = (
    <div>
      <h2 style={{ margin: "0 0 6px", fontSize: 22, fontWeight: 900 }}>Documents</h2>
      <p style={{ margin: "0 0 16px", fontSize: 13, color: "#6B6B76" }}>Rental agreement and related paperwork.</p>
      {!contract ? (
        <Card>
          <div style={{ fontSize: 13, color: "#6B6B76" }}>No agreement attached yet. Your DJ will send one when ready.</div>
        </Card>
      ) : contract.status === "Signed" ? (
        <Card>
          <div style={{ fontWeight: 800, fontSize: 16, color: "#16A34A", marginBottom: 6 }}>Signed</div>
          <div style={{ fontSize: 13, color: "#6B6B76", marginBottom: 12 }}>
            Signed by <strong style={{ color: "#16161A" }}>{contract.clientSignature?.typedName || contract.signedBy}</strong>
            {contract.signedAt ? ` on ${contract.signedAt}` : ""}
          </div>
          {contract.legacyClientSignature ? <div style={{ fontSize: 12, color: "#6B6B76", marginBottom: 12 }}>signed before typed-signature update</div> : null}
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 20, marginBottom: 12 }}>
            <SignatureAuditBlock
              heading="Owner"
              typedName={contract.ownerSignature?.typedName || contract.djSignedBy || ""}
              subtitle={contract.ownerSignature?.title || ""}
              signed={!!(contract.djSigned || contract.ownerSignature?.typedName)}
              audit={auditLine(contract.ownerSignature, { clientCopy: true, legacy: !!contract.legacyOwnerSignature })}
              unsignedLabel="Awaiting owner signature"
            />
            <SignatureAuditBlock
              heading="Client"
              typedName={contract.clientSignature?.typedName || contract.signedBy || ""}
              signed
              audit={auditLine(contract.clientSignature, { clientCopy: true, legacy: !!contract.legacyClientSignature })}
            />
          </div>
          {contract.filledBody && (
            <div style={{
              fontSize: 14, lineHeight: 1.7, color: "#18181B", fontFamily: "Georgia, serif",
              maxHeight: 420, overflow: "auto", borderTop: "1px solid #EEEEF2", paddingTop: 14,
            }}
              dangerouslySetInnerHTML={{ __html: contractBodyHtml(contract.filledBody) }}
            />
          )}
        </Card>
      ) : (
        <Card>
          <div style={{ fontWeight: 800, fontSize: 16, marginBottom: 4 }}>{contract.name || "Rental agreement"}</div>
          <div style={{ fontSize: 13, color: "#6B6B76", marginBottom: 14 }}>
            Status: {contract.status || "Awaiting Signature"}
            {contract.value != null ? ` · ${dollars(contract.value)}` : ""}
          </div>
          {contract.filledBody && (
            <div style={{
              fontSize: 14, lineHeight: 1.7, color: "#18181B", fontFamily: "Georgia, serif",
              maxHeight: 320, overflow: "auto", border: "1px solid #EEEEF2", borderRadius: 12,
              padding: 14, marginBottom: 16, background: "#FAFAFB",
            }}
              dangerouslySetInnerHTML={{ __html: contractBodyHtml(contract.filledBody) }}
            />
          )}
          {!(contract.djSigned || contract.ownerSignature?.typedName) ? (
            <div style={{ fontSize: 13, color: "#6B6B76" }}>Your DJ needs to sign first. Check back shortly.</div>
          ) : (
            <>
              <div style={{ marginBottom: 16 }}>
                <SignatureAuditBlock
                  heading="Owner"
                  typedName={contract.ownerSignature?.typedName || contract.djSignedBy || ""}
                  subtitle={contract.ownerSignature?.title || ""}
                  signed
                  audit={auditLine(contract.ownerSignature, { clientCopy: true, legacy: !!contract.legacyOwnerSignature })}
                />
              </div>
              <TypedSignatureForm
                contract={contract}
                typedName={signName}
                onTypedName={(value) => { setSignName(value); setConfirmMismatch(false); }}
                consent={esignConsent}
                onConsent={setEsignConsent}
                confirmMismatch={confirmMismatch}
                onConfirmMismatch={setConfirmMismatch}
                error={signErr}
                saving={signing}
                brandColor={brand}
                consentId="rental-esign-consent"
                submitLabel="Sign agreement"
                onSubmit={handleSign}
              />
            </>
          )}
        </Card>
      )}
    </div>
  );

  const activeHandoff = handoffKind === "checkin" ? handoffs?.checkin : handoffs?.checkout;
  const signHandoff = async () => {
    if (!activeHandoff || activeHandoff.signed || !handoffSig || !String(handoffName).trim()) return;
    setHandoffBusy(true);
    setHandoffErr("");
    try {
      await onSignHandoff?.({
        kind: handoffKind,
        signerName: String(handoffName).trim(),
        signatureData: handoffSig,
      });
    } catch (e) {
      setHandoffErr(e?.message || "Could not save signature.");
    } finally {
      setHandoffBusy(false);
    }
  };
  const handoffPage = (
    <div>
      <h2 style={{ margin: "0 0 6px", fontSize: 22, fontWeight: 900 }}>Handoff</h2>
      <p style={{ margin: "0 0 16px", fontSize: 13, color: "#6B6B76" }}>Review photos and condition, then sign.</p>
      <div style={{ display: "flex", gap: 8, marginBottom: 14 }}>
        {["checkout", "checkin"].map((id) => (
          <button
            key={id}
            type="button"
            onClick={() => { setHandoffKind(id); setHandoffSig(""); setHandoffErr(""); }}
            style={{
              flex: 1, minHeight: 44, borderRadius: 12, cursor: "pointer", fontFamily: FONT, fontWeight: 800,
              border: `1px solid ${handoffKind === id ? brand : "#E4E4EA"}`,
              background: handoffKind === id ? tint(brand, 0.12) : "#fff",
              color: handoffKind === id ? brand : "#16161A",
            }}
          >
            {id === "checkin" ? "Return" : "Checkout"}
          </button>
        ))}
      </div>
      {!activeHandoff ? (
        <Card><div style={{ fontSize: 13, color: "#6B6B76" }}>This handoff is not ready yet.</div></Card>
      ) : (
        <>
          <Card style={{ marginBottom: 12 }}>
            {(activeHandoff.items || []).map((item, i) => (
              <div key={item.itemId || i} style={{ padding: "10px 0", borderBottom: i < activeHandoff.items.length - 1 ? "1px solid #EEEEF2" : "none" }}>
                <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                  <div style={{ fontWeight: 700 }}>{item.name}</div>
                  <div style={{ fontWeight: 800 }}>×{handoffKind === "checkin" ? item.qtyBack : item.qtyOut}</div>
                </div>
                <div style={{ fontSize: 12, color: "#6B6B76", marginTop: 4 }}>
                  {HANDOFF_CONDITION_LABEL[item.condition] || item.condition}
                  {item.notes ? ` · ${item.notes}` : ""}
                </div>
              </div>
            ))}
          </Card>
          <Card style={{ marginBottom: 12 }}>
            <div style={{ fontWeight: 800, marginBottom: 8 }}>Photos</div>
            {(activeHandoff.photos || []).length === 0 ? (
              <div style={{ fontSize: 13, color: "#6B6B76" }}>No photos on this handoff.</div>
            ) : (
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                {activeHandoff.photos.map((photo) => (
                  <div key={photo.id}>
                    {photo.url ? <img src={photo.url} alt="" style={{ width: "100%", height: 110, objectFit: "cover", borderRadius: 10 }} /> : <div style={{ height: 110, background: "#F4F4F8", borderRadius: 10 }} />}
                    <div style={{ fontSize: 11, color: "#6B6B76", marginTop: 4 }}>{formatHandoffStamp(photo.takenAt)}</div>
                  </div>
                ))}
              </div>
            )}
          </Card>
          <Card>
            <div style={{ fontWeight: 800, marginBottom: 6 }}>Sign-off</div>
            <div style={{ fontSize: 13, color: "#6B6B76", marginBottom: 10 }}>{activeHandoff.acknowledgment}</div>
            {activeHandoff.signed ? (
              <div>
                <div style={{ fontSize: 13, marginBottom: 8 }}>
                  Signed by <strong>{activeHandoff.signature?.signerName}</strong>
                  {activeHandoff.signature?.signedAt ? ` · ${formatHandoffStamp(activeHandoff.signature.signedAt)}` : ""}
                </div>
                {(activeHandoff.signature?.signatureUrl || activeHandoff.signature?.signatureData) && (
                  <img
                    src={activeHandoff.signature.signatureUrl || activeHandoff.signature.signatureData}
                    alt="Signature"
                    style={{ maxWidth: 260, border: "1px solid #EEEEF2", borderRadius: 8 }}
                  />
                )}
              </div>
            ) : (
              <>
                <label htmlFor="portal-handoff-name" style={{ display: "block", fontSize: 11, fontWeight: 700, color: "#4B4B55", textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: 6 }}>Full name</label>
                <input
                  id="portal-handoff-name"
                  value={handoffName}
                  onChange={(e) => setHandoffName(e.target.value)}
                  style={{ width: "100%", boxSizing: "border-box", padding: "11px 12px", marginBottom: 12, border: "1px solid #E4E4EA", borderRadius: BRAND_RADIUS.field, fontFamily: FONT, fontSize: 14 }}
                />
                <SignaturePad value={handoffSig} onChange={setHandoffSig} brand={brand} />
                {handoffErr && <div role="alert" style={{ color: "#B91C1C", fontSize: 13, margin: "10px 0" }}>{handoffErr}</div>}
                <button
                  type="button"
                  disabled={handoffBusy || !handoffSig || !String(handoffName).trim()}
                  onClick={signHandoff}
                  style={{
                    width: "100%", marginTop: 12, padding: "13px 16px", border: "none", borderRadius: 12,
                    background: brand, color: "#fff", fontWeight: 800, fontSize: 14, fontFamily: FONT,
                    cursor: handoffBusy ? "wait" : "pointer",
                    opacity: (handoffBusy || !handoffSig || !String(handoffName).trim()) ? 0.6 : 1,
                  }}
                >
                  {handoffBusy ? "Saving…" : "Save signature"}
                </button>
              </>
            )}
          </Card>
        </>
      )}
    </div>
  );

  const payment = (
    <div>
      <h2 style={{ margin: "0 0 6px", fontSize: 22, fontWeight: 900 }}>Payments</h2>
      <p style={{ margin: "0 0 16px", fontSize: 13, color: "#6B6B76" }}>Invoice summary for this rental. Online pay may be arranged by your DJ separately.</p>
      {!visibleInvoices.length ? (
        <Card><div style={{ fontSize: 13, color: "#6B6B76" }}>No invoice yet.</div></Card>
      ) : visibleInvoices.map((inv) => {
        const invTotal = Number(inv.amount) || 0;
        const invPaid = invoicePaidAmount(inv);
        const invDue = Math.max(0, invTotal - invPaid);
        return (
        <Card key={inv.id} style={{ marginBottom: 12 }}>
          <div style={{ display: "flex", justifyContent: "space-between", gap: 12, marginBottom: 14 }}>
            <div>
              <div style={{ fontWeight: 800, fontSize: 16 }}>Invoice {formatInvoiceNumber(inv)}</div>
              <div style={{ fontSize: 12, color: "#4B4B55", marginTop: 4 }}>{inv.status}</div>
            </div>
            <div style={{ textAlign: "right" }}>
              <div style={{ fontWeight: 900, fontSize: 20 }}>{dollars(invTotal)}</div>
              <div style={{ fontSize: 12, color: invDue > 0 ? "#EA580C" : "#16A34A", fontWeight: 700 }}>{invDue > 0 ? `${dollars(invDue)} due` : "Paid"}</div>
            </div>
          </div>
          {(inv.lineItems || []).map((li, i) => (
            <div key={i} style={{ display: "flex", justifyContent: "space-between", padding: "8px 0", borderTop: "1px solid #EEEEF2", fontSize: 13 }}>
              <span>{li.description} × {li.qty}</span>
              <span style={{ fontWeight: 700 }}>{dollars(li.amount)}</span>
            </div>
          ))}
          <button
            type="button"
            onClick={async () => {
              const blob = await buildInvoicePdfBlob({ invoice: inv, profile });
              await exportInvoicePdf(blob, inv);
            }}
            style={{ marginTop: 12, border: "none", borderRadius: 10, background: brand, color: "#fff", fontWeight: 800, padding: "8px 12px", cursor: "pointer", fontFamily: FONT }}
          >Download PDF</button>
        </Card>
        );
      })}
    </div>
  );

  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [msgErr, setMsgErr] = useState("");
  const sendMessage = async (text) => {
    const t = String(text || "").trim().slice(0, 2000);
    if (!t || sending) return;
    setSending(true);
    setMsgErr("");
    try {
      await onSendMessage?.(t);
      setDraft("");
    } catch (e) {
      setMsgErr(e?.message || "Could not send that message.");
    } finally {
      setSending(false);
    }
  };
  const messagesPage = (
    <div>
      <h2 style={{ margin: "0 0 6px", fontSize: 22, fontWeight: 900 }}>Messages</h2>
      <p style={{ margin: "0 0 16px", fontSize: 13, color: "#6B6B76" }}>Write here and the owner will see it on this rental.</p>
      <Card style={{ padding: 0, overflow: "hidden" }}>
        <div style={{ padding: 16, display: "flex", flexDirection: "column", gap: 12, minHeight: 240, background: "#FAFAFC" }}>
          {(messages || []).length === 0 ? (
            <div style={{ color: "#4B4B55", fontSize: 13 }}>No messages yet.</div>
          ) : (messages || []).map((m) => {
            const mine = m.sender === "client";
            return (
              <div key={m.id} style={{ alignSelf: mine ? "flex-end" : "flex-start", maxWidth: "82%" }}>
                <div style={{
                  background: mine ? brand : "#fff", color: mine ? "#fff" : "#16161A",
                  border: mine ? "none" : "1px solid #EDEDF3",
                  borderRadius: mine ? "16px 16px 4px 16px" : "16px 16px 16px 4px",
                  padding: "10px 12px", fontSize: 14, whiteSpace: "pre-wrap",
                }}>{m.text}</div>
              </div>
            );
          })}
        </div>
        <div style={{ padding: 12, borderTop: "1px solid #F0F0F5", display: "flex", gap: 8 }}>
          <label htmlFor="rental-portal-message" style={{ position: "absolute", width: 1, height: 1, overflow: "hidden", clip: "rect(0 0 0 0)" }}>Message</label>
          <input id="rental-portal-message" value={draft} onChange={(e) => setDraft(e.target.value.slice(0, 2000))} onKeyDown={(e) => { if (e.key === "Enter") sendMessage(draft); }}
            placeholder="Write a message…" style={{ flex: 1, border: "1px solid #E6E6EE", borderRadius: 12, padding: "10px 12px", fontFamily: FONT }} />
          <button type="button" disabled={sending} onClick={() => sendMessage(draft)} style={{ border: "none", borderRadius: 12, padding: "10px 14px", background: brand, color: "#fff", fontWeight: 800, cursor: "pointer", fontFamily: FONT }}>Send</button>
        </div>
        {msgErr ? <div style={{ color: "#B91C1C", fontSize: 12, fontWeight: 700, padding: "0 12px 12px" }}>{msgErr}</div> : null}
      </Card>
    </div>
  );

  const body = active === "gear" ? gear
    : active === "questionnaire" ? questionnairePage
    : active === "documents" ? documents
    : active === "handoff" ? handoffPage
    : active === "payment" ? payment
    : active === "messages" ? messagesPage
    : home;

  return (
    <div style={{ minHeight: "100vh", background: "#F4F4F8", fontFamily: FONT, color: "#16161A" }}>
      {/* Mobile top bar */}
      <div style={{
        display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12,
        padding: "12px 16px", background: "#fff", borderBottom: "1px solid #EEEEF2",
      }} className="rental-portal-mobile-bar">
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          {logoPhoto
            ? <img src={logoPhoto} alt={`${djName} logo`} style={{ width: 32, height: 32, borderRadius: 8, objectFit: "contain" }} />
            : <CueMark size={32} tileFill={brand} barFill="#fff" />}
          <div>
            <div style={{ fontWeight: 800, fontSize: 14 }}>{djName}</div>
            <div style={{ fontSize: 11, color: "#4B4B55" }}>Rental portal</div>
          </div>
        </div>
        <button type="button" onClick={() => setNavOpen((v) => !v)} style={{
          border: `1px solid #E4E4EA`, background: "#FAFAFB", borderRadius: 10, padding: "8px 12px",
          fontWeight: 700, fontSize: 12, fontFamily: FONT, cursor: "pointer",
        }}>{navOpen ? "Close" : "Menu"}</button>
      </div>
      {navOpen && (
        <div style={{ background: "#fff", borderBottom: "1px solid #EEEEF2", padding: 12, display: "grid", gap: 6 }}>
          {nav.map((item) => (
            <button key={item.id} type="button" onClick={() => go(item.id)} style={{
              textAlign: "left", padding: "12px 14px", borderRadius: 12, border: "none",
              background: active === item.id ? tint(brand, 0.12) : "transparent",
              color: active === item.id ? brand : "#16161A", fontWeight: 700, fontFamily: FONT, cursor: "pointer",
            }}>{item.label}</button>
          ))}
        </div>
      )}

      <div style={{ display: "flex", maxWidth: 1100, margin: "0 auto", minHeight: "calc(100vh - 60px)" }}>
        <div className="rental-portal-sidebar-wrap">{sidebar}</div>
        <main id="main-content" style={{ flex: 1, padding: "20px 16px 48px", maxWidth: 720, width: "100%" }}>
          {body}
          <PrivacyTermsNotice action="using this rental portal" />
          <PublicLegalFooter businessName={djName} email={profile?.email} phone={profile?.phone} extra="Rental client portal" />
        </main>
      </div>

      <style>{`
        .rental-portal-sidebar-wrap { display: none; }
        @media (min-width: 900px) {
          .rental-portal-mobile-bar { display: none !important; }
          .rental-portal-sidebar-wrap {
            display: block !important;
            position: sticky;
            top: 0;
            height: 100vh;
            flex-shrink: 0;
          }
        }
      `}</style>
    </div>
  );
}
