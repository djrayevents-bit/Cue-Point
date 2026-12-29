/** Session deep-links into event, rental, equipment, and gear-pack views. */

import { writePackListen } from "./gearPack.js";

export const OPEN_EVENT_PANEL_KEY = "cuepoint_openEventPanel";
export const OPEN_RENTAL_KEY = "cuepoint_openRental";
export const OPEN_LEAD_KEY = "cuepoint_openLead";
export const OPEN_EQUIPMENT_KEY = "cuepoint_openEquipment";
export const NEXT_STEPS_KEY = "cuepoint_eventNextSteps";

export function queueOpenEventPanel(eventId, opts = {}) {
  if (eventId == null || eventId === "") return;
  try {
    sessionStorage.setItem(OPEN_EVENT_PANEL_KEY, JSON.stringify({
      eventId: String(eventId),
      tab: opts.tab || null,
      businessPanel: opts.businessPanel || null,
      planningPanel: opts.planningPanel || null,
      logisticsPanel: opts.logisticsPanel || null,
      signContractId: opts.signContractId != null ? String(opts.signContractId) : null,
    }));
  } catch { /* ignore */ }
}

export function queueOpenGearPack(eventId, { isPhone = false, leg = "toEvent" } = {}) {
  if (eventId == null || eventId === "") return;
  writePackListen(eventId, leg === "toHome" ? "toHome" : "toEvent");
  queueOpenEventPanel(eventId, isPhone
    ? { tab: "Pack" }
    : { tab: "Logistics", logisticsPanel: "gear" });
}

export function queueOpenRental(rentalId) {
  if (rentalId == null || rentalId === "") return;
  try { sessionStorage.setItem(OPEN_RENTAL_KEY, String(rentalId)); } catch { /* ignore */ }
}

export function consumeOpenRental() {
  try {
    const id = sessionStorage.getItem(OPEN_RENTAL_KEY);
    if (id) sessionStorage.removeItem(OPEN_RENTAL_KEY);
    return id;
  } catch {
    return null;
  }
}

export function queueOpenLead(leadId) {
  if (leadId == null || leadId === "") return;
  try { sessionStorage.setItem(OPEN_LEAD_KEY, String(leadId)); } catch { /* ignore */ }
  try {
    if (typeof window !== "undefined") window.dispatchEvent(new Event("cuepoint-open-lead"));
  } catch { /* ignore */ }
}

export function consumeOpenLead() {
  try {
    const id = sessionStorage.getItem(OPEN_LEAD_KEY);
    if (id) sessionStorage.removeItem(OPEN_LEAD_KEY);
    return id;
  } catch {
    return null;
  }
}

export function queueOpenEquipment(itemId) {
  if (itemId == null || itemId === "") return;
  try { sessionStorage.setItem(OPEN_EQUIPMENT_KEY, String(itemId)); } catch { /* ignore */ }
}

export function consumeOpenEquipment() {
  try {
    const id = sessionStorage.getItem(OPEN_EQUIPMENT_KEY);
    if (id) sessionStorage.removeItem(OPEN_EQUIPMENT_KEY);
    return id;
  } catch {
    return null;
  }
}

export function markEventNextSteps(eventId) {
  if (eventId == null || eventId === "") return;
  try { sessionStorage.setItem(NEXT_STEPS_KEY, String(eventId)); } catch { /* ignore */ }
}

export function peekEventNextSteps(eventId) {
  try {
    return String(sessionStorage.getItem(NEXT_STEPS_KEY) || "") === String(eventId);
  } catch {
    return false;
  }
}

export function clearEventNextSteps(eventId) {
  try {
    if (eventId == null || String(sessionStorage.getItem(NEXT_STEPS_KEY) || "") === String(eventId)) {
      sessionStorage.removeItem(NEXT_STEPS_KEY);
    }
  } catch { /* ignore */ }
}
