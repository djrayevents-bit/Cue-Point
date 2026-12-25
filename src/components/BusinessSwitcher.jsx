import { ALL_BUSINESSES_ID } from "../businesses";
import { BRAND_FONT, LIGHT_THEME as C } from "../brand";

export function BusinessSwitcher({
  businesses = [],
  activeBusinessId = ALL_BUSINESSES_ID,
  onChange,
  compact = false,
}) {
  const options = [
    { id: ALL_BUSINESSES_ID, name: "All businesses", brandColor: C.accent },
    ...(businesses || []),
  ];
  return (
    <label style={{ display: "flex", flexDirection: "column", gap: compact ? 4 : 6, minWidth: 0, width: "100%" }}>
      <span style={{
        fontSize: 10, fontWeight: 800, letterSpacing: "0.12em", textTransform: "uppercase",
        color: C.muted, fontFamily: BRAND_FONT,
      }}>
        Business
      </span>
      <select
        aria-label="Switch business"
        value={activeBusinessId || ALL_BUSINESSES_ID}
        onChange={(e) => onChange?.(e.target.value)}
        style={{
          width: "100%",
          minHeight: compact ? 40 : 44,
          borderRadius: 12,
          border: `1px solid ${C.border}`,
          background: C.surfaceAlt,
          color: C.text,
          fontFamily: BRAND_FONT,
          fontSize: 14,
          fontWeight: 700,
          padding: "8px 12px",
        }}
      >
        {options.map((row) => (
          <option key={row.id} value={row.id}>{row.name}</option>
        ))}
      </select>
    </label>
  );
}

export function BusinessSelect({
  businesses = [],
  value,
  onChange,
  label = "Business",
}) {
  return (
    <label style={{ display: "block", marginBottom: 16 }}>
      <span style={{
        fontSize: 12, color: C.muted, fontWeight: 600, marginBottom: 6, display: "block",
        textTransform: "uppercase", letterSpacing: "0.05em", fontFamily: BRAND_FONT,
      }}>
        {label}
      </span>
      <select
        aria-label={label}
        value={value || ""}
        onChange={(e) => onChange?.(e.target.value)}
        style={{
          width: "100%",
          background: C.surfaceAlt,
          border: `1px solid ${C.border}`,
          borderRadius: 14,
          padding: "10px 14px",
          color: C.text,
          fontSize: 14,
          fontFamily: BRAND_FONT,
        }}
      >
        {(businesses || []).map((row) => (
          <option key={row.id} value={row.id}>{row.name}</option>
        ))}
      </select>
    </label>
  );
}
