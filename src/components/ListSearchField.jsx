export function ListSearchField({
  id,
  label,
  value,
  onChange,
  placeholder,
  style = {},
}) {
  return (
    <div style={{ marginBottom: 12, ...style }}>
      <label
        htmlFor={id}
        style={{
          display: "block",
          fontSize: 11,
          fontWeight: 800,
          letterSpacing: "0.06em",
          textTransform: "uppercase",
          color: "var(--cp-muted, #C5C7D1)",
          marginBottom: 6,
        }}
      >
        {label}
      </label>
      <input
        id={id}
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        autoComplete="off"
        style={{
          width: "100%",
          boxSizing: "border-box",
          background: "rgba(255,255,255,0.06)",
          border: "1px solid rgba(255,255,255,0.12)",
          borderRadius: 16,
          padding: "12px 16px",
          minHeight: 44,
          color: "var(--cp-text, #F4F5F8)",
          fontSize: 16,
          fontFamily: "inherit",
        }}
      />
    </div>
  );
}

export function FilterChipRow({ options, value, onChange, ariaLabel }) {
  return (
    <div role="group" aria-label={ariaLabel} style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 14 }}>
      {options.map((opt) => {
        const id = typeof opt === "string" ? opt : opt.id;
        const label = typeof opt === "string" ? opt : opt.label;
        const active = value === id;
        return (
          <button
            key={id}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(id)}
            style={{
              padding: "10px 14px",
              minHeight: 44,
              borderRadius: 999,
              border: `1px solid ${active ? "#8B74FF" : "rgba(255,255,255,0.12)"}`,
              background: active ? "#8B74FF" : "rgba(12,14,24,0.62)",
              color: active ? "#fff" : "#F4F5F8",
              fontSize: 14,
              fontWeight: 800,
              cursor: "pointer",
              fontFamily: "inherit",
            }}
          >
            {label}
          </button>
        );
      })}
    </div>
  );
}
