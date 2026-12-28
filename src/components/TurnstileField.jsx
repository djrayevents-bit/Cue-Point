import { forwardRef, useEffect, useId, useImperativeHandle, useRef, useState } from "react";
import { BRAND_FONT } from "../brand";
import { loadTurnstileScript, turnstileConfigured, turnstileSiteKey } from "../lib/turnstile";

const labelStyle = {
  fontSize: 11,
  color: "#5C5C66",
  fontWeight: 700,
  marginBottom: 6,
  display: "block",
  textTransform: "uppercase",
  letterSpacing: "0.06em",
  fontFamily: BRAND_FONT,
};

export const TurnstileField = forwardRef(function TurnstileField(
  { onTokenChange, id = "booking-turnstile", size = "flexible" },
  ref,
) {
  const hostRef = useRef(null);
  const widgetIdRef = useRef(null);
  const onTokenChangeRef = useRef(onTokenChange);
  const reactId = useId();
  const labelId = `${id}-label`;
  const hintId = `${id}-hint`;
  const statusId = `${id}-status`;
  const [status, setStatus] = useState("");
  const configured = turnstileConfigured();

  onTokenChangeRef.current = onTokenChange;

  const setToken = (token) => {
    onTokenChangeRef.current?.(String(token || ""));
  };

  const resetWidget = () => {
    setToken("");
    try {
      if (widgetIdRef.current != null && window.turnstile?.reset) {
        window.turnstile.reset(widgetIdRef.current);
      }
    } catch {
      /* widget may already be gone */
    }
  };

  useImperativeHandle(ref, () => ({
    reset: resetWidget,
    focus: () => {
      hostRef.current?.focus?.();
    },
  }));

  useEffect(() => {
    if (!configured) return undefined;
    let cancelled = false;

    const mount = async () => {
      try {
        const turnstile = await loadTurnstileScript();
        if (cancelled) return;
        if (!hostRef.current || !turnstile?.render) {
          setStatus("Security check could not load. Please refresh and try again.");
          setToken("");
          return;
        }
        widgetIdRef.current = turnstile.render(hostRef.current, {
          sitekey: turnstileSiteKey(),
          theme: "light",
          size,
          tabindex: 0,
          callback: (token) => {
            if (cancelled) return;
            setStatus("");
            setToken(token);
          },
          "expired-callback": () => {
            if (cancelled) return;
            setToken("");
            setStatus("Security check expired. Please complete it again.");
            try {
              turnstile.reset(widgetIdRef.current);
            } catch {
              /* ignore */
            }
          },
          "error-callback": () => {
            if (cancelled) return;
            setToken("");
            setStatus("Security check failed. Please try again.");
            try {
              turnstile.reset(widgetIdRef.current);
            } catch {
              /* ignore */
            }
          },
          "timeout-callback": () => {
            if (cancelled) return;
            setToken("");
            setStatus("Security check timed out. Please try again.");
            try {
              turnstile.reset(widgetIdRef.current);
            } catch {
              /* ignore */
            }
          },
        });
      } catch {
        if (!cancelled) {
          setStatus("Security check could not load. Please refresh and try again.");
          setToken("");
        }
      }
    };

    mount();
    return () => {
      cancelled = true;
      try {
        if (widgetIdRef.current != null) window.turnstile?.remove?.(widgetIdRef.current);
      } catch {
        /* ignore */
      }
      widgetIdRef.current = null;
    };
  }, [configured, size]);

  if (!configured) return null;

  return (
    <div style={{ marginTop: 4 }}>
      <div id={labelId} style={labelStyle}>
        Security check
      </div>
      <p
        id={hintId}
        style={{ margin: "0 0 10px", fontSize: 13, lineHeight: 1.5, color: "#4B4B55", fontFamily: BRAND_FONT }}
      >
        Complete this check to send your booking request.
      </p>
      <div
        id={id || reactId}
        ref={hostRef}
        role="group"
        tabIndex={-1}
        aria-labelledby={labelId}
        aria-describedby={`${hintId}${status ? ` ${statusId}` : ""}`}
        className="cp-turnstile-host"
        style={{ minHeight: size === "compact" ? 140 : 65, width: "100%", maxWidth: "100%", outline: "none" }}
      />
      <div
        id={statusId}
        role="alert"
        aria-live="polite"
        style={{
          marginTop: status ? 8 : 0,
          minHeight: status ? undefined : 0,
          fontSize: 13,
          color: "#DC2626",
          fontWeight: 600,
          lineHeight: 1.4,
          fontFamily: BRAND_FONT,
        }}
      >
        {status}
      </div>
    </div>
  );
});
