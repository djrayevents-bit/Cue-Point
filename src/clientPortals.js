/** Unified Client Portals hub: Gigs / Rentals tabs, business defaults, and legacy routes. */

import { ALL_BUSINESSES_ID, RENTALS_BUSINESS_ID } from "./businesses.js";

export const CLIENT_PORTALS_SECTION = "clientportal";
export const LEGACY_RENTAL_PORTAL_SECTION = "rentalportal";
export const PORTAL_TAB_GIGS = "gigs";
export const PORTAL_TAB_RENTALS = "rentals";
export const PORTAL_TAB_STORAGE_KEY = "cuepoint_clientPortalsTab";
export const PORTAL_TAB_EVENT = "cuepoint-portal-tab";

export const PORTAL_HUB_TABS = [
  { id: PORTAL_TAB_GIGS, label: "Gigs" },
  { id: PORTAL_TAB_RENTALS, label: "Rentals" },
];

export function isClientPortalsSection(section) {
  return section === CLIENT_PORTALS_SECTION
    || section === LEGACY_RENTAL_PORTAL_SECTION
    || section === "clientportals";
}

export function resolveClientPortalsSection(section) {
  return isClientPortalsSection(section) ? CLIENT_PORTALS_SECTION : section;
}

export function isRentalsBusiness(activeBusinessId, businesses = []) {
  if (!activeBusinessId || activeBusinessId === ALL_BUSINESSES_ID) return false;
  if (String(activeBusinessId) === RENTALS_BUSINESS_ID) return true;
  const match = (businesses || []).find((row) => String(row?.id) === String(activeBusinessId));
  return match?.kind === "rentals";
}

export function defaultPortalTabForBusiness(activeBusinessId, businesses = []) {
  return isRentalsBusiness(activeBusinessId, businesses) ? PORTAL_TAB_RENTALS : PORTAL_TAB_GIGS;
}

export function portalTabFromLegacySection(section) {
  if (section === LEGACY_RENTAL_PORTAL_SECTION) return PORTAL_TAB_RENTALS;
  if (section === CLIENT_PORTALS_SECTION || section === "clientportals") return null;
  return null;
}

export function normalizePortalTab(tab) {
  return tab === PORTAL_TAB_RENTALS ? PORTAL_TAB_RENTALS : PORTAL_TAB_GIGS;
}

export function rememberPortalTab(tab, storage = typeof sessionStorage !== "undefined" ? sessionStorage : null) {
  const next = normalizePortalTab(tab);
  try { storage?.setItem?.(PORTAL_TAB_STORAGE_KEY, next); } catch { /* ignore */ }
  if (typeof window !== "undefined" && typeof window.dispatchEvent === "function") {
    try { window.dispatchEvent(new CustomEvent(PORTAL_TAB_EVENT, { detail: next })); } catch { /* ignore */ }
  }
  return next;
}

export function peekPortalTab(storage = typeof sessionStorage !== "undefined" ? sessionStorage : null) {
  try {
    const raw = storage?.getItem?.(PORTAL_TAB_STORAGE_KEY);
    if (raw === PORTAL_TAB_RENTALS || raw === PORTAL_TAB_GIGS) return raw;
  } catch { /* ignore */ }
  return null;
}

export function consumePortalTab(storage = typeof sessionStorage !== "undefined" ? sessionStorage : null) {
  const tab = peekPortalTab(storage);
  try { storage?.removeItem?.(PORTAL_TAB_STORAGE_KEY); } catch { /* ignore */ }
  return tab;
}

export function initialPortalTab({
  requestedTab = null,
  activeBusinessId,
  businesses = [],
} = {}) {
  if (requestedTab === PORTAL_TAB_RENTALS || requestedTab === PORTAL_TAB_GIGS) return requestedTab;
  return defaultPortalTabForBusiness(activeBusinessId, businesses);
}

export function nextPortalTabId(current, key) {
  const ids = PORTAL_HUB_TABS.map((tab) => tab.id);
  const idx = Math.max(0, ids.indexOf(normalizePortalTab(current)));
  if (key === "ArrowRight" || key === "ArrowDown") return ids[(idx + 1) % ids.length];
  if (key === "ArrowLeft" || key === "ArrowUp") return ids[(idx - 1 + ids.length) % ids.length];
  if (key === "Home") return ids[0];
  if (key === "End") return ids[ids.length - 1];
  return ids[idx];
}

export function applyLegacyPortalNavigation(section, storage) {
  const tab = portalTabFromLegacySection(section);
  if (tab) rememberPortalTab(tab, storage);
  return resolveClientPortalsSection(section);
}
