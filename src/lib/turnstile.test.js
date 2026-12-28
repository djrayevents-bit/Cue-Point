import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import {
  TURNSTILE_BODY_FIELD,
  getTurnstileToken,
  loadTurnstileScript,
  resetTurnstileScriptForTests,
  setTurnstileSiteKeyForTests,
  turnstileConfigured,
  turnstileSiteKey,
  turnstileSubmitBlocked,
  turnstileSubmitFields,
} from "./turnstile.js";

const require = createRequire(import.meta.url);
const { turnstileTokenFromBody } = require("../../api/_lib/turnstile.js");

const assert = (cond, msg) => {
  if (!cond) throw new Error(msg);
};

const originalProcessKey = process.env.VITE_TURNSTILE_SITE_KEY;

function restoreEnv() {
  setTurnstileSiteKeyForTests(undefined);
  resetTurnstileScriptForTests();
  if (originalProcessKey == null) delete process.env.VITE_TURNSTILE_SITE_KEY;
  else process.env.VITE_TURNSTILE_SITE_KEY = originalProcessKey;
}

try {
  delete process.env.VITE_TURNSTILE_SITE_KEY;
  setTurnstileSiteKeyForTests(undefined);
  assert(turnstileSiteKey() == null, "unset site key is null");
  assert(turnstileConfigured() === false, "unconfigured when site key missing");
  assert(turnstileSubmitBlocked("") === false, "unconfigured submit is not blocked");
  assert(Object.keys(turnstileSubmitFields("")).length === 0, "unconfigured payload omits token");
  assert(Object.keys(turnstileSubmitFields("abc")).length === 0, "unconfigured payload ignores leftover token");

  const skipped = await getTurnstileToken();
  assert(skipped === null, "getTurnstileToken returns null when unconfigured");
  const noScript = await loadTurnstileScript();
  assert(noScript == null, "script loader is a no-op without a window");

  setTurnstileSiteKeyForTests("  test-site-key  ");
  assert(turnstileSiteKey() === "test-site-key", "configured site key is trimmed");
  assert(turnstileConfigured() === true, "configured when site key present");
  assert(turnstileSubmitBlocked("") === true, "configured submit blocked without token");
  assert(turnstileSubmitBlocked("tok_123") === false, "configured submit allowed with token");
  assert(turnstileSubmitFields("")[TURNSTILE_BODY_FIELD] == null, "empty token is not attached");
  const fields = turnstileSubmitFields("tok_123");
  assert(fields[TURNSTILE_BODY_FIELD] === "tok_123", "configured payload uses turnstileToken");
  assert(turnstileTokenFromBody(fields) === "tok_123", "backend reads the same field name");
  assert(turnstileTokenFromBody({ turnstileToken: "abc" }) === "abc", "backend accepts turnstileToken");

  process.env.VITE_TURNSTILE_SITE_KEY = "env-site-key";
  setTurnstileSiteKeyForTests(undefined);
  assert(turnstileSiteKey() === "env-site-key", "process env site key is used in node tests");

  const appended = [];
  globalThis.window = globalThis;
  globalThis.document = {
    head: { appendChild: (node) => appended.push(node) },
    body: { appendChild() {} },
    querySelector: () => null,
    createElement: (tag) => {
      const node = {
        tag,
        style: {},
        dataset: {},
        addEventListener() {},
        setAttribute() {},
        remove() {},
      };
      if (tag === "script") {
        queueMicrotask(() => {
          window.turnstile = {
            render: (_host, opts) => {
              opts.callback("widget-token");
              return "widget-1";
            },
            execute() {},
            remove() {},
            reset() {},
          };
          node.onload?.();
        });
      }
      return node;
    },
  };
  setTurnstileSiteKeyForTests("configured-site-key");
  resetTurnstileScriptForTests();
  const liveToken = await getTurnstileToken();
  assert(liveToken === "widget-token", "configured helper returns the widget token");
  assert(appended.length === 1, "configured helper loads the Turnstile script once");
  delete globalThis.document;
  delete globalThis.window;
  delete globalThis.turnstile;

  const appSrc = readFileSync(new URL("../App.jsx", import.meta.url), "utf8");
  assert(appSrc.includes("TurnstileField"), "booking page renders TurnstileField");
  assert(appSrc.includes("turnstileSubmitFields"), "booking submit attaches Turnstile fields");
  assert(appSrc.includes("turnstileSubmitBlocked"), "booking submit requires a token when configured");
  assert(appSrc.includes('id={sticky ? "booking-consent" : "booking-consent-mobile"}'), "booking consent checkbox is preserved");
  assert(appSrc.includes("Complete the security check to send your request."), "blocked submit explains the missing check");
  assert(appSrc.includes("BookingSummaryCard({ sticky: true })"), "summary card is invoked without remounting Turnstile");
  assert(!appSrc.includes("<BookingSummaryCard"), "summary card is not mounted as a nested component type");

  const widgetSrc = readFileSync(new URL("../components/TurnstileField.jsx", import.meta.url), "utf8");
  assert(widgetSrc.includes("if (!configured) return null"), "widget renders nothing when unconfigured");
  assert(widgetSrc.includes("expired-callback"), "widget handles token expiry");
  assert(widgetSrc.includes("error-callback"), "widget handles challenge errors");
  assert(widgetSrc.includes('role="alert"'), "widget exposes a live error region");
  assert(widgetSrc.includes("aria-labelledby"), "widget is labelled");

  const meetingsSrc = readFileSync(new URL("../components/MeetingSchedule.jsx", import.meta.url), "utf8");
  assert(!meetingsSrc.includes("/api/booking-submit"), "meeting form does not post to booking-submit");

  console.log("turnstile.test.js OK");
} finally {
  restoreEnv();
}
