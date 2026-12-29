import {
  applyScrollPosition,
  bumpSectionReset,
  captureScrollPosition,
  rememberVisitedSection,
  resolveInitialSection,
  resolveNavAction,
  zeroScrollPosition,
} from "./sectionNav.js";

const assert = (cond, msg) => {
  if (!cond) throw new Error(msg);
};

const switched = resolveNavAction("events", "clients");
assert(switched.type === "switch" && switched.remount === false, "switching tabs does not remount");
assert(switched.restoreScroll === true, "switching tabs restores the destination scroll");

const tapped = resolveNavAction("events", "events");
assert(tapped.type === "reset-active" && tapped.remount === true, "tapping the active tab remounts to the list");
assert(tapped.restoreScroll === false, "active-tab reset starts at the top");

const resets = bumpSectionReset({ events: 1 }, "events");
assert(resets.events === 2, "reset nonce increments for the active section");
assert(bumpSectionReset({}, "clients").clients === 1, "first reset starts at 1");

const visited = rememberVisitedSection(new Set(["dashboard"]), "events");
assert(visited.has("dashboard") && visited.has("events"), "visited sections stay mounted");

const fakeDoc = {
  querySelector: (sel) => {
    if (sel === "main") return { scrollTop: 120 };
    if (sel === ".cuepoint-phone-scroll") return { scrollTop: 44 };
    return null;
  },
};
const captured = captureScrollPosition(fakeDoc, { scrollY: 9 });
assert(captured.main === 120 && captured.phone === 44 && captured.window === 9, "captures current scroll");

const applied = { main: { scrollTop: 0 }, phone: { scrollTop: 0 } };
applyScrollPosition(
  { main: 80, phone: 12, window: 3 },
  { querySelector: (sel) => (sel === "main" ? applied.main : applied.phone) },
  { scrollTo: ({ top }) => { applied.window = top; } },
);
assert(applied.main.scrollTop === 80 && applied.phone.scrollTop === 12 && applied.window === 3, "restores saved scroll");
assert(zeroScrollPosition().main === 0, "reset scroll is the top");

assert(resolveInitialSection("#cue") === "cue", "Cue inbox hash survives reload");
assert(resolveInitialSection("cue") === "cue", "Cue hash works without the leading mark");
assert(resolveInitialSection("#dashboard") === "dashboard", "dashboard hash stays dashboard");
assert(resolveInitialSection("#not-a-page") === "dashboard", "unknown hash falls back to Home");
assert(resolveInitialSection("#ai") === "dashboard", "legacy Cue assistant hash opens dashboard");
assert(resolveInitialSection("#preferences") === "preferences", "Lists and Defaults hash is valid");

console.log("sectionNav.test.js passed");
