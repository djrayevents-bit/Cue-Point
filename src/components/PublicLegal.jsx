import { useEffect, useId, useState } from "react";
import { BRAND_ACCENT, BRAND_FONT } from "../brand";

export const PRIVACY_HREF = "/privacy";
export const TERMS_HREF = "/terms";
export const PUBLIC_CONTACT_EMAIL = "djrayevents@gmail.com";
export const PUBLIC_SUPPORT_EMAIL = "support@cuepointplanning.com";
export const PUBLIC_MUTED = "var(--cp-muted, #475569)";

const linkStyle = {
  color: BRAND_ACCENT,
  fontWeight: 700,
  textDecoration: "underline",
};

export function LegalLink({ href, children }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" style={linkStyle}>
      {children}
      <span style={{ position: "absolute", width: 1, height: 1, overflow: "hidden", clip: "rect(0 0 0 0)" }}> (opens in a new tab)</span>
    </a>
  );
}

export function SkipToMain({ href = "#main-content" }) {
  return (
    <a className="cp-skip-link" href={href}>
      Skip to main content
    </a>
  );
}

export function useDocumentTitle(title) {
  useEffect(() => {
    if (!title) return undefined;
    const previous = document.title;
    document.title = title;
    return () => {
      document.title = previous;
    };
  }, [title]);
}

export function PrivacyTermsNotice({ action = "continuing", style }) {
  return (
    <p style={{ margin: "12px 0 0", fontSize: 13, lineHeight: 1.5, color: PUBLIC_MUTED, fontFamily: BRAND_FONT, ...style }}>
      By {action}, you acknowledge the{" "}
      <LegalLink href={PRIVACY_HREF}>Privacy Policy</LegalLink>
      {" "}and{" "}
      <LegalLink href={TERMS_HREF}>Terms of Service</LegalLink>.
    </p>
  );
}

export function ConsentCheckbox({
  checked,
  onChange,
  children,
  id,
  required = true,
}) {
  const autoId = useId();
  const inputId = id || autoId;
  return (
    <label
      htmlFor={inputId}
      style={{
        display: "flex",
        alignItems: "flex-start",
        gap: 10,
        fontSize: 13,
        lineHeight: 1.5,
        color: "var(--cp-text, #0F172A)",
        fontFamily: BRAND_FONT,
        cursor: "pointer",
      }}
    >
      <input
        id={inputId}
        type="checkbox"
        checked={!!checked}
        required={required}
        onChange={(e) => onChange?.(e.target.checked)}
        style={{ marginTop: 3, width: 18, height: 18, flexShrink: 0 }}
      />
      <span>{children}</span>
    </label>
  );
}

export function FormConsent({ checked, onChange, id }) {
  return (
    <ConsentCheckbox id={id} checked={checked} onChange={onChange}>
      I have read and agree to the{" "}
      <LegalLink href={PRIVACY_HREF}>Privacy Policy</LegalLink>
      {" "}and{" "}
      <LegalLink href={TERMS_HREF}>Terms of Service</LegalLink>.
    </ConsentCheckbox>
  );
}

export function EsignConsent({ checked, onChange, id }) {
  return (
    <ConsentCheckbox id={id} checked={checked} onChange={onChange}>
      I agree to use electronic records and signatures. I can access this agreement
      in this portal, and my typed name is my electronic signature under the federal
      E-SIGN Act and Rhode Island’s Uniform Electronic Transactions Act. I also agree
      to the{" "}
      <LegalLink href={PRIVACY_HREF}>Privacy Policy</LegalLink>
      {" "}and{" "}
      <LegalLink href={TERMS_HREF}>Terms of Service</LegalLink>.
    </ConsentCheckbox>
  );
}

export function useSessionConsent(storageKey) {
  const [checked, setChecked] = useState(() => {
    try {
      return sessionStorage.getItem(storageKey) === "1";
    } catch {
      return false;
    }
  });
  const setConsent = (next) => {
    setChecked(!!next);
    try {
      if (next) sessionStorage.setItem(storageKey, "1");
      else sessionStorage.removeItem(storageKey);
    } catch { /* ignore */ }
  };
  return [checked, setConsent];
}

export function PublicLegalFooter({
  businessName = "DJ Ray Events",
  email = PUBLIC_CONTACT_EMAIL,
  phone = "",
  extra = "",
}) {
  const name = String(businessName || "").trim() || "DJ Ray Events";
  return (
    <footer
      style={{
        marginTop: 28,
        padding: "18px 8px 8px",
        textAlign: "center",
        fontSize: 13,
        lineHeight: 1.6,
        color: PUBLIC_MUTED,
        fontFamily: BRAND_FONT,
      }}
    >
      <div style={{ fontWeight: 700, color: "var(--cp-text, #0F172A)" }}>{name}</div>
      <div>Rhode Island{extra ? ` · ${extra}` : ""}</div>
      {phone ? (
        <div>
          <a href={`tel:${phone}`} style={linkStyle}>{phone}</a>
        </div>
      ) : null}
      <div>
        <a href={`mailto:${email || PUBLIC_CONTACT_EMAIL}`} style={linkStyle}>
          {email || PUBLIC_CONTACT_EMAIL}
        </a>
      </div>
      <div style={{ marginTop: 8 }}>
        <a href={PRIVACY_HREF} style={linkStyle}>Privacy Policy</a>
        {" · "}
        <a href={TERMS_HREF} style={linkStyle}>Terms of Service</a>
        {" · "}
        <a href="/contact" style={linkStyle}>Contact</a>
      </div>
      <div style={{ marginTop: 6 }}>© {new Date().getFullYear()} {name} · Cue-Point</div>
    </footer>
  );
}
