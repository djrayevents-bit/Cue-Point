import { useMemo, useState } from "react";
import { BRAND_FONT, LIGHT_THEME as C } from "../brand";
import {
  businessForContract,
  ownerExpectedName,
  ownerPrefillFromBusiness,
  ownerSignReadiness,
} from "../contractSigning";
import { TypedSignatureForm } from "./TypedSignatureForm";

export function OwnerContractSign({
  contract,
  businesses = [],
  profile,
  bodyHtml,
  brandColor = C.accent,
  onSign,
  onCancel,
  isPhone = false,
}) {
  const business = businessForContract(businesses, contract);
  const prefill = ownerPrefillFromBusiness(business, profile);
  const expectedName = ownerExpectedName(business, profile);
  const [typedName, setTypedName] = useState(prefill.legalName || "");
  const [consent, setConsent] = useState(false);
  const [confirmMismatch, setConfirmMismatch] = useState(false);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const title = prefill.title || "Owner";
  const fieldStyle = useMemo(() => ({
    width: "100%",
    boxSizing: "border-box",
    padding: isPhone ? "12px 14px" : "11px 12px",
    border: `1px solid ${C.border}`,
    borderRadius: 10,
    fontSize: 16,
    fontFamily: BRAND_FONT,
    background: C.surface,
    color: C.text,
  }), [isPhone]);

  const handleSubmit = async () => {
    const ready = ownerSignReadiness({
      typedName,
      expectedName,
      consent,
      confirmMismatch,
    });
    if (!ready.ok) {
      setError(ready.reason || "Could not sign");
      return;
    }
    setSaving(true);
    setError("");
    try {
      await onSign({
        typedName: ready.typedName,
        consent: true,
        confirmMismatch,
        title,
      });
    } catch (err) {
      setError(err?.message || "Could not save your signature. Please try again.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div>
      <div style={{ background: C.accent + "08", border: `1px solid ${C.accent}25`, borderRadius: 10, padding: "12px 14px", marginBottom: 16 }}>
        <div style={{ fontWeight: 700, fontSize: 14 }}>Awaiting your signature</div>
        <div style={{ fontSize: 12, color: C.muted, marginTop: 4, lineHeight: 1.5 }}>
          Review the contract, type your full name, and sign. Sending to the client stays blocked until you sign.
        </div>
      </div>
      <div style={{ background: "#fff", border: `1px solid ${C.border}`, borderRadius: 12, padding: isPhone ? "16px 14px" : "22px 26px", marginBottom: 16 }}>
        <div
          style={{ fontSize: 14, color: "#18181B", lineHeight: 1.75, maxHeight: isPhone ? "40vh" : "50vh", overflowY: "auto" }}
          dangerouslySetInnerHTML={{ __html: bodyHtml || "" }}
        />
      </div>
      <div style={{ background: C.surface, border: `1px solid ${C.border}`, borderRadius: 12, padding: isPhone ? 16 : 20 }}>
        <div style={{ fontWeight: 700, fontSize: 15, marginBottom: 12 }}>Sign contract</div>
        <TypedSignatureForm
          contract={contract}
          typedName={typedName}
          onTypedName={(value) => { setTypedName(value); setConfirmMismatch(false); }}
          consent={consent}
          onConsent={setConsent}
          confirmMismatch={confirmMismatch}
          onConfirmMismatch={setConfirmMismatch}
          error={error}
          saving={saving}
          onSubmit={handleSubmit}
          brandColor={brandColor}
          inputStyle={fieldStyle}
          consentId={`owner-esign-${contract?.id || "contract"}`}
          submitLabel="Sign"
          expectedName={expectedName}
          mismatchNoun="owner name on the business profile"
          mismatchHelp="If this is still your legal name, confirm below."
          readiness={ownerSignReadiness}
        />
        {onCancel ? (
          <button
            type="button"
            onClick={onCancel}
            style={{
              width: "100%",
              marginTop: 10,
              padding: "12px 14px",
              background: "transparent",
              color: C.muted,
              border: `1px solid ${C.border}`,
              borderRadius: 10,
              fontWeight: 700,
              fontSize: 14,
              cursor: "pointer",
              fontFamily: BRAND_FONT,
            }}
          >
            Back
          </button>
        ) : null}
      </div>
    </div>
  );
}
