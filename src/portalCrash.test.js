import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const assert = (cond, msg) => {
  if (!cond) throw new Error(msg);
};

const src = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "App.jsx"), "utf8");
const start = src.indexOf("const StandaloneClientPortal =");
const end = src.indexOf("const StandaloneRentalPortal =");
assert(start >= 0 && end > start, "StandaloneClientPortal source is present");
const portalFn = src.slice(start, end);
assert(!/\bformOnly\b/.test(portalFn), "event client portal must not reference undefined formOnly");
assert(!/\bdata\?\.formOnly\b/.test(portalFn), "event client portal must not read rental formOnly data");
assert(portalFn.includes("focusedPage={focusedPage}"), "event client portal still passes its own focused page");

console.log("portalCrash.test.js: all passed");
