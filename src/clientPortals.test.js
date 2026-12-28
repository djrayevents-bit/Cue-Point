import {
  ALL_BUSINESSES_ID,
  DJ_RAY_BUSINESS_ID,
  RENTALS_BUSINESS_ID,
} from "./businesses.js";
import {
  CLIENT_PORTALS_SECTION,
  LEGACY_RENTAL_PORTAL_SECTION,
  PORTAL_TAB_GIGS,
  PORTAL_TAB_RENTALS,
  applyLegacyPortalNavigation,
  consumePortalTab,
  defaultPortalTabForBusiness,
  initialPortalTab,
  isClientPortalsSection,
  nextPortalTabId,
  peekPortalTab,
  portalTabFromLegacySection,
  rememberPortalTab,
  resolveClientPortalsSection,
} from "./clientPortals.js";

const assert = (cond, msg) => {
  if (!cond) throw new Error(msg);
};

const memory = () => {
  const map = new Map();
  return {
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => { map.set(key, String(value)); },
    removeItem: (key) => { map.delete(key); },
  };
};

assert(isClientPortalsSection("clientportal"), "gig portal section is the unified hub");
assert(isClientPortalsSection("rentalportal"), "legacy rental portal section still maps to the hub");
assert(isClientPortalsSection("clientportals"), "plural alias maps to the hub");
assert(!isClientPortalsSection("rentals"), "rentals list is not the portal hub");

assert(resolveClientPortalsSection("rentalportal") === CLIENT_PORTALS_SECTION, "legacy rentalportal resolves to clientportal");
assert(resolveClientPortalsSection("clientportal") === CLIENT_PORTALS_SECTION, "clientportal stays the hub section");
assert(resolveClientPortalsSection("events") === "events", "unrelated sections stay unchanged");

assert(defaultPortalTabForBusiness(RENTALS_BUSINESS_ID) === PORTAL_TAB_RENTALS, "Rentals & Productions defaults to the Rentals tab");
assert(defaultPortalTabForBusiness(DJ_RAY_BUSINESS_ID) === PORTAL_TAB_GIGS, "DJ business defaults to the Gigs tab");
assert(defaultPortalTabForBusiness(ALL_BUSINESSES_ID) === PORTAL_TAB_GIGS, "All businesses defaults to Gigs");
assert(defaultPortalTabForBusiness("biz_custom", [{ id: "biz_custom", kind: "rentals" }]) === PORTAL_TAB_RENTALS, "custom rentals-kind business defaults to Rentals");
assert(defaultPortalTabForBusiness("biz_custom", [{ id: "biz_custom", kind: "dj" }]) === PORTAL_TAB_GIGS, "custom DJ-kind business defaults to Gigs");

assert(portalTabFromLegacySection(LEGACY_RENTAL_PORTAL_SECTION) === PORTAL_TAB_RENTALS, "legacy rental portal section opens Rentals");
assert(portalTabFromLegacySection(CLIENT_PORTALS_SECTION) == null, "hub section itself does not force a tab");

assert(initialPortalTab({ requestedTab: PORTAL_TAB_RENTALS, activeBusinessId: DJ_RAY_BUSINESS_ID }) === PORTAL_TAB_RENTALS, "requested Rentals tab wins over DJ business");
assert(initialPortalTab({ activeBusinessId: RENTALS_BUSINESS_ID }) === PORTAL_TAB_RENTALS, "no request uses the rentals business default");
assert(initialPortalTab({ activeBusinessId: DJ_RAY_BUSINESS_ID }) === PORTAL_TAB_GIGS, "no request uses the gigs default");

const store = memory();
assert(rememberPortalTab(PORTAL_TAB_RENTALS, store) === PORTAL_TAB_RENTALS, "remember stores the Rentals tab");
assert(peekPortalTab(store) === PORTAL_TAB_RENTALS, "peek reads the remembered tab");
assert(consumePortalTab(store) === PORTAL_TAB_RENTALS, "consume returns the remembered tab");
assert(peekPortalTab(store) == null, "consume clears the remembered tab");

const navStore = memory();
assert(applyLegacyPortalNavigation("rentalportal", navStore) === CLIENT_PORTALS_SECTION, "legacy navigation lands on the hub");
assert(peekPortalTab(navStore) === PORTAL_TAB_RENTALS, "legacy rental navigation remembers the Rentals tab");

assert(nextPortalTabId(PORTAL_TAB_GIGS, "ArrowRight") === PORTAL_TAB_RENTALS, "ArrowRight moves from Gigs to Rentals");
assert(nextPortalTabId(PORTAL_TAB_RENTALS, "ArrowRight") === PORTAL_TAB_GIGS, "ArrowRight wraps to Gigs");
assert(nextPortalTabId(PORTAL_TAB_GIGS, "ArrowLeft") === PORTAL_TAB_RENTALS, "ArrowLeft wraps to Rentals");
assert(nextPortalTabId(PORTAL_TAB_RENTALS, "Home") === PORTAL_TAB_GIGS, "Home selects Gigs");
assert(nextPortalTabId(PORTAL_TAB_GIGS, "End") === PORTAL_TAB_RENTALS, "End selects Rentals");
assert(nextPortalTabId(PORTAL_TAB_GIGS, "Tab") === PORTAL_TAB_GIGS, "unrelated keys keep the current tab");

console.log("clientPortals.test.js passed");
