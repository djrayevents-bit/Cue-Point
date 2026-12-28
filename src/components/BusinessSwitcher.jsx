import { ALL_BUSINESSES_ID } from "../businesses";
import { BRAND_FONT, LIGHT_THEME as C } from "../brand";
import { phoneBusinessChips } from "../phoneLayout";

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

export function BusinessSwitcherChips({
  businesses = [],
  activeBusinessId = ALL_BUSINESSES_ID,
  onChange,
}) {
  const chips = phoneBusinessChips(businesses);
  const activeId = activeBusinessId || ALL_BUSINESSES_ID;
  return (
    <div
      role="group"
      aria-label="Switch business"
      style={{
        display: "flex",
        gap: 8,
        overflowX: "auto",
        WebkitOverflowScrolling: "touch",
        padding: "2px 0 4px",
        width: "100%",
      }}
    >
      {chips.map((chip) => {
        const active = String(chip.id) === String(activeId);
        return (
          <button
            key={chip.id}
            type="button"
            aria-pressed={active}
            aria-label={chip.name}
            title={chip.name}
            onClick={() => onChange?.(chip.id)}
            style={{
              flex: "0 0 auto",
              minHeight: 44,
              padding: "10px 14px",
              borderRadius: 999,
              border: `1.5px solid ${active ? C.accent : C.border}`,
              background: active ? C.accent : C.surface,
              color: active ? "#fff" : C.text,
              fontFamily: BRAND_FONT,
              fontSize: 13,
              fontWeight: 800,
              cursor: "pointer",
              whiteSpace: "nowrap",
              boxShadow: active ? "0 4px 12px rgba(108,77,246,0.22)" : "none",
            }}
          >
            {chip.label}
          </button>
        );
      })}
    </div>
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
