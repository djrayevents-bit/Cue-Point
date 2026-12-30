import { useState } from "react";
import { BRAND_FONT, LIGHT_THEME as C } from "../brand";
import { emptyBusiness, ensureBusinessList } from "../businesses";
import { CONSENT_TEXT, CONSENT_TEXT_VERSION, SIGNATURE_FONT, ownerSignatureReady } from "../contractSigning";

const fieldStyle = {
  width: "100%",
  boxSizing: "border-box",
  background: C.surfaceAlt,
  border: `1px solid ${C.border}`,
  borderRadius: 14,
  padding: "10px 14px",
  color: C.text,
  fontSize: 14,
  fontFamily: BRAND_FONT,
};

const labelStyle = {
  fontSize: 12,
  color: C.muted,
  fontWeight: 600,
  marginBottom: 6,
  display: "block",
  textTransform: "uppercase",
  letterSpacing: "0.05em",
};

function Field({ label, children }) {
  return (
    <div style={{ marginBottom: 12 }}>
      <label style={labelStyle}>{label}</label>
      {children}
    </div>
  );
}

export function BusinessProfiles({ businesses, setBusinesses, profile }) {
  const list = ensureBusinessList(businesses, profile);
  const [openId, setOpenId] = useState(list[0]?.id || null);

  const update = (id, patch) => {
    setBusinesses((prev) => ensureBusinessList(prev, profile).map((row) => {
      if (String(row.id) !== String(id)) return row;
      const next = { ...row, ...patch };
      if (patch.name && (!row.documentBusinessName || row.documentBusinessName === row.name)) {
        next.documentBusinessName = patch.name;
      }
      return next;
    }));
  };

  const addBusiness = () => {
    const next = emptyBusiness({
      name: "New business",
      documentBusinessName: "New business",
      email: profile?.email || "",
      phone: profile?.phone || "",
    });
    setBusinesses((prev) => [...ensureBusinessList(prev, profile), next]);
    setOpenId(next.id);
  };

  return (
    <div style={{ marginBottom: 24 }}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 12, alignItems: "flex-start", flexWrap: "wrap", marginBottom: 12 }}>
        <div>
          <h3 style={{ margin: 0, fontSize: 20, fontWeight: 800 }}>Business profiles</h3>
          <p style={{ margin: "6px 0 0", color: C.muted, fontSize: 13, lineHeight: 1.45 }}>
            Each company keeps its own name, logo, color, contact details, and invoice wording. Rename Rentals & Productions when the new company has a name.
          </p>
        </div>
        <button
          type="button"
          onClick={addBusiness}
          style={{
            border: "none", borderRadius: 999, background: C.accent, color: "#fff",
            fontWeight: 800, fontFamily: BRAND_FONT, padding: "10px 16px", cursor: "pointer",
          }}
        >
          Add business
        </button>
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        {list.map((biz) => {
          const open = String(openId) === String(biz.id);
          return (
            <div key={biz.id} style={{ border: `1px solid ${C.border}`, borderRadius: 16, background: C.surface, overflow: "hidden" }}>
              <button
                type="button"
                onClick={() => setOpenId(open ? null : biz.id)}
                style={{
                  width: "100%", display: "flex", alignItems: "center", gap: 12, padding: 14,
                  background: "transparent", border: "none", cursor: "pointer", textAlign: "left", fontFamily: BRAND_FONT,
                }}
              >
                <span style={{ width: 14, height: 14, borderRadius: 99, background: biz.brandColor || C.accent, flexShrink: 0 }} />
                {biz.logoPhoto ? <img src={biz.logoPhoto} alt="" style={{ width: 32, height: 32, borderRadius: 8, objectFit: "cover" }} /> : null}
                <span style={{ flex: 1, minWidth: 0 }}>
                  <span style={{ display: "block", fontWeight: 800, color: C.text }}>{biz.name}</span>
                  <span style={{ display: "block", fontSize: 12, color: C.muted }}>{biz.email || "No email yet"} · {biz.phone || "No phone yet"}</span>
                </span>
                <span style={{ color: C.muted, fontSize: 12, fontWeight: 700 }}>{open ? "Hide" : "Edit"}</span>
              </button>
              {open && (
                <div style={{ padding: "0 14px 16px" }}>
                  <Field label="Business name">
                    <input aria-label={`${biz.name} name`} value={biz.name} onChange={(e) => update(biz.id, { name: e.target.value, documentBusinessName: biz.documentBusinessName || e.target.value })} style={fieldStyle} />
                  </Field>
                  <Field label="Contact email">
                    <input aria-label={`${biz.name} email`} value={biz.email} onChange={(e) => update(biz.id, { email: e.target.value })} style={fieldStyle} />
                  </Field>
                  <Field label="Contact phone">
                    <input aria-label={`${biz.name} phone`} value={biz.phone} onChange={(e) => update(biz.id, { phone: e.target.value })} style={fieldStyle} />
                  </Field>
                  <Field label="Brand color">
                    <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                      <input type="color" value={biz.brandColor || "#6C4DF6"} onChange={(e) => update(biz.id, { brandColor: e.target.value })} style={{ width: 44, height: 44, border: "none", background: "transparent" }} />
                      <input value={biz.brandColor || ""} onChange={(e) => update(biz.id, { brandColor: e.target.value })} style={fieldStyle} />
                    </div>
                  </Field>
                  <Field label="Logo">
                    <input
                      type="file"
                      accept="image/*"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (!file) return;
                        const reader = new FileReader();
                        reader.onload = (ev) => update(biz.id, { logoPhoto: ev.target.result });
                        reader.readAsDataURL(file);
                      }}
                    />
                    {biz.logoPhoto ? (
                      <button type="button" onClick={() => update(biz.id, { logoPhoto: "" })} style={{ marginTop: 8, background: "none", border: "none", color: C.muted, cursor: "pointer", fontFamily: BRAND_FONT }}>
                        Remove logo
                      </button>
                    ) : null}
                  </Field>
                  <Field label="Name on invoices and contracts">
                    <input value={biz.documentBusinessName || ""} onChange={(e) => update(biz.id, { documentBusinessName: e.target.value })} style={fieldStyle} />
                  </Field>
                  <Field label="Address on documents">
                    <textarea value={biz.documentAddress || ""} onChange={(e) => update(biz.id, { documentAddress: e.target.value })} rows={2} style={{ ...fieldStyle, resize: "vertical" }} />
                  </Field>
                  <Field label="Payment terms">
                    <select value={biz.paymentTerms || "Due on Receipt"} onChange={(e) => update(biz.id, { paymentTerms: e.target.value })} style={fieldStyle}>
                      <option>Due on Receipt</option>
                      <option>Net 15</option>
                      <option>Net 30</option>
                    </select>
                  </Field>
                  <Field label="Owner contract signature">
                    <p style={{ margin: "0 0 8px", fontSize: 12, color: C.muted, lineHeight: 1.45 }}>
                      Saved once per business. New contracts are signed with this name before they can be sent to a client.
                    </p>
                    <input
                      aria-label={`${biz.name} owner legal name`}
                      placeholder="Full legal name"
                      value={biz.ownerSignature?.legalName || ""}
                      onChange={(e) => update(biz.id, {
                        ownerSignature: {
                          ...(biz.ownerSignature || {}),
                          legalName: e.target.value,
                          title: biz.ownerSignature?.title || `Owner, ${biz.documentBusinessName || biz.name || "Business"}`,
                        },
                      })}
                      style={{ ...fieldStyle, marginBottom: 8 }}
                    />
                    <input
                      aria-label={`${biz.name} owner title`}
                      placeholder="Title, e.g. Owner, DJ Ray Events"
                      value={biz.ownerSignature?.title || ""}
                      onChange={(e) => update(biz.id, {
                        ownerSignature: {
                          ...(biz.ownerSignature || {}),
                          legalName: biz.ownerSignature?.legalName || "",
                          title: e.target.value,
                        },
                      })}
                      style={{ ...fieldStyle, marginBottom: 8 }}
                    />
                    <div style={{ minHeight: 56, border: `1px dashed ${C.border}`, borderRadius: 12, display: "flex", alignItems: "center", justifyContent: "center", marginBottom: 8, background: C.surfaceAlt }}>
                      <span style={{ fontFamily: SIGNATURE_FONT, fontSize: 26, color: C.accent }}>
                        {biz.ownerSignature?.legalName || "Signature preview"}
                      </span>
                    </div>
                    <label style={{ display: "flex", gap: 8, alignItems: "flex-start", fontSize: 13, color: C.text, lineHeight: 1.45 }}>
                      <input
                        type="checkbox"
                        checked={!!biz.ownerSignature?.consentedAt}
                        onChange={(e) => update(biz.id, {
                          ownerSignature: {
                            legalName: biz.ownerSignature?.legalName || "",
                            title: biz.ownerSignature?.title || `Owner, ${biz.documentBusinessName || biz.name || "Business"}`,
                            consentedAt: e.target.checked ? new Date().toISOString() : null,
                            consentVersion: CONSENT_TEXT_VERSION,
                          },
                        })}
                        style={{ marginTop: 3 }}
                      />
                      <span>{CONSENT_TEXT}</span>
                    </label>
                    <p style={{ margin: "8px 0 0", fontSize: 12, color: ownerSignatureReady(biz) ? C.green : C.muted }}>
                      {ownerSignatureReady(biz) ? "Owner signature is ready for new contracts." : "Enter your legal name and consent before contracts can be sent."}
                    </p>
                  </Field>
                  <Field label="Sales tax">
                    <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, color: C.text, marginBottom: 8 }}>
                      <input
                        type="checkbox"
                        checked={biz.salesTaxEnabled === true}
                        onChange={(e) => update(biz.id, { salesTaxEnabled: e.target.checked })}
                      />
                      Charge sales tax on taxable invoice lines
                    </label>
                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                      <input
                        aria-label={`${biz.name} sales tax rate`}
                        type="number"
                        min="0"
                        step="0.01"
                        value={biz.salesTaxRate ?? 7}
                        onChange={(e) => update(biz.id, { salesTaxRate: Number(e.target.value) || 0 })}
                        style={fieldStyle}
                      />
                      <input
                        aria-label={`${biz.name} sales tax label`}
                        value={biz.salesTaxLabel || "Sales tax"}
                        onChange={(e) => update(biz.id, { salesTaxLabel: e.target.value })}
                        style={fieldStyle}
                      />
                    </div>
                    <p style={{ margin: "8px 0 0", fontSize: 12, color: C.muted, lineHeight: 1.45 }}>
                      Rhode Island generally charges 7% on equipment rentals. Confirm with your accountant.
                    </p>
                  </Field>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
