import { useEffect, useRef, useState } from "react";
import { BRAND_ACCENT, BRAND_FONT, LIGHT_THEME as C } from "../brand";
import { startQrCameraScan } from "../qrTag";

export function GearQrScanSheet({ onTagId, onClose }) {
  const videoRef = useRef(null);
  const [error, setError] = useState("");

  useEffect(() => {
    const onKey = (event) => {
      if (event.key === "Escape") onClose?.();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  useEffect(() => {
    let stop;
    let cancelled = false;
    (async () => {
      try {
        stop = await startQrCameraScan({
          video: videoRef.current,
          onTagId: (id) => {
            if (!cancelled) onTagId?.(id);
          },
          onError: (err) => {
            if (!cancelled) setError(err.message || "Could not open the camera.");
          },
        });
      } catch (err) {
        if (!cancelled) setError(err.message || "Could not open the camera.");
      }
    })();
    return () => {
      cancelled = true;
      try { stop?.(); } catch { /* ignore */ }
    };
  }, [onTagId]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Scan gear QR code"
      onClick={onClose}
      style={{
        position: "fixed", inset: 0, zIndex: 420,
        background: "rgba(11,11,16,0.62)",
        display: "flex", alignItems: "flex-end", justifyContent: "center",
        padding: "16px 12px calc(16px + env(safe-area-inset-bottom, 0px))",
      }}
    >
      <div
        onClick={(event) => event.stopPropagation()}
        style={{
          width: "100%", maxWidth: 420, background: "rgba(255,255,255,0.82)", borderRadius: 24,
          padding: "22px 18px 18px", fontFamily: BRAND_FONT,
        }}
      >
        <div style={{ fontWeight: 900, fontSize: 20, marginBottom: 8 }}>Scan gear QR</div>
        <p style={{ margin: "0 0 12px", color: C.muted, fontSize: 14, lineHeight: 1.45 }}>
          Point the camera at the QR code on the case. The iPhone Camera app can also open the same code.
        </p>
        <video
          ref={videoRef}
          muted
          playsInline
          style={{ width: "100%", borderRadius: 16, background: "#0B0B10", minHeight: 220 }}
        />
        {error ? <p style={{ color: C.red, fontSize: 13, margin: "10px 0 0" }}>{error}</p> : null}
        <button
          type="button"
          onClick={onClose}
          style={{
            width: "100%", marginTop: 14, padding: "14px 16px", borderRadius: 14, border: "none",
            background: BRAND_ACCENT, color: "#fff", fontWeight: 800, fontSize: 15,
            cursor: "pointer", fontFamily: "inherit", minHeight: 48,
          }}
        >
          Close
        </button>
      </div>
    </div>
  );
}
