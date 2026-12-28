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
          color: "#4B4B55",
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
          background: "#F7F7FA",
          border: "1px solid #D8D8E0",
          borderRadius: 10,
          padding: "10px 14px",
          minHeight: 44,
          color: "#16161A",
          fontSize: 14,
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
              border: `1px solid ${active ? "#6C4DF6" : "#D8D8E0"}`,
              background: active ? "#6C4DF6" : "#F7F7FA",
              color: active ? "#fff" : "#3F3F46",
              fontSize: 12,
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
