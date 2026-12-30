import { EsignConsent } from "./PublicLegal";
import {
  SIGNATURE_FONT,
  clientNameOnContract,
  clientSignReadiness,
  hasFirstAndLastName,
  namesMatch,
  sanitizeTypedName,
} from "../contractSigning";

export function TypedSignatureForm({
  contract,
  typedName,
  onTypedName,
  consent,
  onConsent,
  confirmMismatch,
  onConfirmMismatch,
  error,
  saving,
  onSubmit,
  brandColor = "#6C4DF6",
  inputStyle,
  consentId = "typed-esign-consent",
  submitLabel = "Sign Contract",
  expectedName,
  mismatchNoun = "client name on the contract",
  mismatchHelp = "If you are signing for them, confirm below.",
  readiness = clientSignReadiness,
}) {
  const expected = expectedName != null ? expectedName : clientNameOnContract(contract);
  const name = sanitizeTypedName(typedName);
  const mismatch = !!(name && expected && hasFirstAndLastName(name) && !namesMatch(name, expected));
  const ready = readiness({
    typedName: name,
    expectedName: expected,
    consent,
    confirmMismatch,
  });
  const fieldStyle = inputStyle || {
    width: "100%",
    boxSizing: "border-box",
    padding: "11px 12px",
    border: "1px solid #E4E4EA",
    borderRadius: 10,
    fontSize: 14,
  };

  return (
    <div>
      <label htmlFor={`${consentId}-name`} style={{ fontSize: 11, color: "#3F3F46", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.06em", display: "block", marginBottom: 6 }}>
        Full legal name
      </label>
      <input
        id={`${consentId}-name`}
        type="text"
        autoComplete="name"
        value={typedName}
        onChange={(e) => onTypedName(e.target.value)}
        placeholder="Type your first and last name"
        style={{ ...fieldStyle, width: "100%", boxSizing: "border-box", marginBottom: 12, fontSize: 16 }}
      />
      <div style={{ fontSize: 11, color: "#3F3F46", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: 6 }}>
        Signature preview
      </div>
      <div
        aria-live="polite"
        style={{
          width: "100%",
          minHeight: 80,
          background: "#F9F9FB",
          border: "1px solid #E4E4E8",
          borderRadius: 10,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          marginBottom: 12,
          padding: "8px 12px",
        }}
      >
        {name
          ? <span style={{ fontFamily: SIGNATURE_FONT, fontSize: 28, color: brandColor }}>{name}</span>
          : <span style={{ color: "#3F3F46", fontSize: 13 }}>Your typed name will appear here</span>}
      </div>
      {mismatch && (
        <div style={{ background: "#FFFBEB", border: "1px solid #FDE68A", borderRadius: 10, padding: "10px 12px", marginBottom: 12 }}>
          <div style={{ fontSize: 13, color: "#92400E", lineHeight: 1.45, marginBottom: 8 }}>
            This name does not match the {mismatchNoun} ({expected}). {mismatchHelp}
          </div>
          <label style={{ display: "flex", gap: 8, alignItems: "flex-start", fontSize: 13, color: "#18181B", cursor: "pointer" }}>
            <input
              type="checkbox"
              checked={!!confirmMismatch}
              onChange={(e) => onConfirmMismatch(e.target.checked)}
              style={{ marginTop: 3 }}
            />
            <span>I am signing as {name}</span>
          </label>
        </div>
      )}
      <div style={{ marginBottom: 16 }}>
        <EsignConsent checked={consent} onChange={onConsent} id={consentId} />
      </div>
      {error && <div role="alert" aria-live="polite" style={{ fontSize: 12, color: "#DC2626", marginBottom: 12 }}>{error}</div>}
      <button
        type="button"
        disabled={!ready.ok || saving}
        onClick={onSubmit}
        style={{
          width: "100%",
          padding: "14px",
          background: !ready.ok || saving ? "#E4E4E8" : brandColor,
          color: !ready.ok || saving ? "#3F3F46" : "#fff",
          border: "none",
          borderRadius: 10,
          fontWeight: 700,
          fontSize: 15,
          cursor: !ready.ok || saving ? "not-allowed" : "pointer",
        }}
      >
        {saving ? "Saving…" : !hasFirstAndLastName(name) ? "Enter your first and last name" : !consent ? "Confirm electronic signature consent" : mismatch && !confirmMismatch ? "Confirm the name you are signing as" : submitLabel}
      </button>
    </div>
  );
}

export function SignatureAuditBlock({
  heading,
  typedName,
  subtitle,
  signed,
  audit,
  unsignedLabel = "Awaiting signature",
  fontFamily,
}) {
  return (
    <div>
      <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: "0.06em", textTransform: "uppercase", color: "#71717A", marginBottom: 8, fontFamily }}>
        {heading}
      </div>
      <div style={{ minHeight: 40, marginBottom: 8, borderBottom: signed ? "1.5px solid #18181B" : "1.5px solid #A1A1AA" }}>
        {signed && typedName
          ? <div style={{ fontFamily: SIGNATURE_FONT, fontSize: 28, color: "#18181B", lineHeight: 1.2 }}>{typedName}</div>
          : <div style={{ fontSize: 13, color: "#A1A1AA", paddingTop: 10 }}>{unsignedLabel}</div>}
      </div>
      <div style={{ fontWeight: 800, fontSize: 15, color: "#18181B" }}>{typedName || heading}</div>
      {subtitle ? <div style={{ fontSize: 12, color: "#71717A", marginTop: 3, fontFamily }}>{subtitle}</div> : null}
      {audit ? <div style={{ fontSize: 11, color: "#71717A", marginTop: 4, lineHeight: 1.4, fontFamily }}>{audit}</div> : null}
    </div>
  );
}
