/**
 * Optional Cloudflare Turnstile helper.
 * When VITE_TURNSTILE_SITE_KEY is unset, captcha is skipped (server also skips).
 */

export const TURNSTILE_BODY_FIELD = "turnstileToken";
export const TURNSTILE_SCRIPT_SRC = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";

let scriptPromise = null;
let siteKeyOverride;

function readViteSiteKey() {
  try {
    return String(import.meta.env?.VITE_TURNSTILE_SITE_KEY || "").trim();
  } catch {
    return "";
  }
}

function readProcessSiteKey() {
  try {
    if (typeof process === "undefined") return "";
    return String(process.env?.VITE_TURNSTILE_SITE_KEY || "").trim();
  } catch {
    return "";
  }
}

export function turnstileSiteKey() {
  if (siteKeyOverride !== undefined) {
    return String(siteKeyOverride || "").trim() || null;
  }
  return readViteSiteKey() || readProcessSiteKey() || null;
}

export function turnstileConfigured() {
  return !!turnstileSiteKey();
}

/** Test-only override. Pass `undefined` to restore env lookup. */
export function setTurnstileSiteKeyForTests(value) {
  siteKeyOverride = value;
}

export function resetTurnstileScriptForTests() {
  scriptPromise = null;
}

export function turnstileSubmitFields(token, configured = turnstileConfigured()) {
  if (!configured) return {};
  const value = String(token || "").trim();
  return value ? { [TURNSTILE_BODY_FIELD]: value } : {};
}

export function turnstileSubmitBlocked(token, configured = turnstileConfigured()) {
  return !!configured && !String(token || "").trim();
}

export function loadTurnstileScript() {
  if (typeof window === "undefined" || typeof document === "undefined") {
    return Promise.resolve(null);
  }
  if (window.turnstile) return Promise.resolve(window.turnstile);
  if (scriptPromise) return scriptPromise;
  scriptPromise = new Promise((resolve, reject) => {
    const finish = (err) => {
      if (err) {
        scriptPromise = null;
        reject(err);
        return;
      }
      resolve(window.turnstile || null);
    };
    const existing = document.querySelector("script[data-cuepoint-turnstile]");
    if (existing) {
      if (window.turnstile) {
        finish();
        return;
      }
      existing.addEventListener("load", () => finish(), { once: true });
      existing.addEventListener("error", () => finish(new Error("Failed to load Turnstile")), { once: true });
      return;
    }
    const s = document.createElement("script");
    s.src = TURNSTILE_SCRIPT_SRC;
    s.async = true;
    s.defer = true;
    s.dataset.cuepointTurnstile = "1";
    s.onload = () => finish();
    s.onerror = () => finish(new Error("Failed to load Turnstile"));
    document.head.appendChild(s);
  });
  return scriptPromise;
}

/**
 * Invisible fallback used only when a visible widget is not mounted.
 * @returns {Promise<string|null>} token or null when captcha not configured
 */
export async function getTurnstileToken() {
  const key = turnstileSiteKey();
  if (!key) return null;
  const turnstile = await loadTurnstileScript();
  if (!turnstile?.render) throw new Error("Captcha unavailable");

  return new Promise((resolve, reject) => {
    const host = document.createElement("div");
    host.setAttribute("aria-hidden", "true");
    host.style.cssText = "position:fixed;left:-9999px;top:0;width:1px;height:1px;overflow:hidden;";
    document.body.appendChild(host);
    let widgetId = null;
    const cleanup = () => {
      try {
        if (widgetId != null) turnstile.remove(widgetId);
      } catch {}
      host.remove();
    };
    try {
      widgetId = turnstile.render(host, {
        sitekey: key,
        size: "invisible",
        callback: (token) => {
          cleanup();
          resolve(token);
        },
        "error-callback": () => {
          cleanup();
          reject(new Error("Captcha failed"));
        },
        "expired-callback": () => {
          cleanup();
          reject(new Error("Captcha expired"));
        },
      });
      if (typeof turnstile.execute === "function") {
        turnstile.execute(widgetId);
      }
    } catch (err) {
      cleanup();
      reject(err);
    }
  });
}
