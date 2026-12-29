import { useEffect, useState } from "react";
import { BRAND_ACCENT, BRAND_FONT, BRAND_RADIUS, LIGHT_THEME } from "../brand";
import { CUE_SETTING_ROWS, DEFAULT_CUE_SETTINGS, cueInboxRequest } from "../cueInboxApi";

const C = LIGHT_THEME;

export default function CueSettingsCard() {
  const [settings, setSettings] = useState(DEFAULT_CUE_SETTINGS);
  const [msg, setMsg] = useState("");

  useEffect(() => {
    cueInboxRequest({ cueAction: "settings" })
      .then((data) => setSettings({ ...DEFAULT_CUE_SETTINGS, ...(data.settings || {}) }))
      .catch(() => {});
  }, []);

  const toggle = async (key) => {
    const next = { ...settings, [key]: !settings[key] };
    setSettings(next);
    try {
      await cueInboxRequest({ cueAction: "saveSettings", settings: next });
      setMsg("Saved");
      setTimeout(() => setMsg(""), 1600);
    } catch (err) {
      setMsg(err.message || "Could not save");
    }
  };

  return (
    <div
      style={{
        background: C.surface,
        border: `1px solid ${C.border}`,
        borderRadius: BRAND_RADIUS.card,
        padding: 20,
        marginTop: 18,
        fontFamily: BRAND_FONT,
      }}
    >
      <div style={{ fontWeight: 700, fontSize: 15, marginBottom: 6 }}>Cue assistant</div>
      <div style={{ fontSize: 13, color: C.muted, marginBottom: 12, lineHeight: 1.5 }}>
        Turn the morning brief and each suggestion type on or off. Client emails still need your Approve tap.
      </div>
      {CUE_SETTING_ROWS.map((row) => (
        <div
          key={row.key}
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: 12,
            padding: "12px 0",
            borderBottom: `1px solid ${C.border}`,
          }}
        >
          <div>
            <div style={{ fontSize: 14, fontWeight: 700, color: C.text }}>{row.label}</div>
            <div style={{ fontSize: 12, color: C.muted, marginTop: 2 }}>{row.desc}</div>
          </div>
          <button
            type="button"
            aria-pressed={!!settings[row.key]}
            onClick={() => toggle(row.key)}
            style={{
              width: 44,
              height: 24,
              borderRadius: 999,
              border: "none",
              background: settings[row.key] ? BRAND_ACCENT : C.border,
              cursor: "pointer",
              position: "relative",
              flexShrink: 0,
            }}
          >
            <span
              style={{
                width: 18,
                height: 18,
                borderRadius: "50%",
                background: "#fff",
                position: "absolute",
                top: 3,
                left: settings[row.key] ? 23 : 3,
              }}
            />
          </button>
        </div>
      ))}
      {msg ? <div style={{ fontSize: 12, color: C.muted, marginTop: 10 }}>{msg}</div> : null}
    </div>
  );
}
