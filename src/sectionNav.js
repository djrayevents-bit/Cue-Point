/** Keep-alive section navigation: preserve UI state unless the active tab is tapped again. */

export function resolveNavAction(currentSection, nextSection) {
  const current = currentSection || "dashboard";
  const next = nextSection || current;
  if (next === current) {
    return { type: "reset-active", section: current, remount: true, restoreScroll: false };
  }
  return { type: "switch", section: next, remount: false, restoreScroll: true };
}

export function bumpSectionReset(resetKeys, section) {
  const key = section || "dashboard";
  return { ...(resetKeys || {}), [key]: (Number(resetKeys?.[key]) || 0) + 1 };
}

export function rememberVisitedSection(visited, section) {
  const next = new Set(visited || []);
  if (section) next.add(section);
  return next;
}

export function captureScrollPosition(doc = typeof document !== "undefined" ? document : null, win = typeof window !== "undefined" ? window : null) {
  const main = doc?.querySelector?.("main");
  const phone = doc?.querySelector?.(".cuepoint-phone-scroll");
  return {
    main: main ? main.scrollTop : 0,
    phone: phone ? phone.scrollTop : 0,
    window: win ? (win.scrollY || win.pageYOffset || 0) : 0,
  };
}

export function applyScrollPosition(pos, doc = typeof document !== "undefined" ? document : null, win = typeof window !== "undefined" ? window : null) {
  const next = pos || { main: 0, phone: 0, window: 0 };
  const main = doc?.querySelector?.("main");
  const phone = doc?.querySelector?.(".cuepoint-phone-scroll");
  if (main) main.scrollTop = next.main || 0;
  if (phone) phone.scrollTop = next.phone || 0;
  if (win?.scrollTo) win.scrollTo({ top: next.window || 0, behavior: "instant" });
}

export function zeroScrollPosition() {
  return { main: 0, phone: 0, window: 0 };
}
