import {
  consumeOpenEquipment,
  consumeOpenLead,
  consumeOpenRental,
  markEventNextSteps,
  peekEventNextSteps,
  queueOpenEquipment,
  queueOpenEventPanel,
  queueOpenGearPack,
  queueOpenLead,
  queueOpenRental,
} from "./eventNav.js";
import { readPackListen } from "./gearPack.js";

const assert = (cond, msg) => {
  if (!cond) throw new Error(msg);
};

const store = new Map();
globalThis.sessionStorage = {
  getItem: (key) => (store.has(key) ? store.get(key) : null),
  setItem: (key, value) => { store.set(key, String(value)); },
  removeItem: (key) => { store.delete(key); },
};

queueOpenEventPanel(44, { tab: "Messages" });
const panel = JSON.parse(sessionStorage.getItem("cuepoint_openEventPanel"));
assert(panel.eventId === "44" && panel.tab === "Messages", "queues event messages tab");

queueOpenGearPack(55, { isPhone: true });
const phonePack = JSON.parse(sessionStorage.getItem("cuepoint_openEventPanel"));
assert(phonePack.tab === "Pack", "phone pack opens Pack tab");
assert(readPackListen()?.eventId === 55 && readPackListen()?.leg === "toEvent", "pack listen uses outbound leg");

queueOpenGearPack(56, { isPhone: false });
const deskPack = JSON.parse(sessionStorage.getItem("cuepoint_openEventPanel"));
assert(deskPack.tab === "Logistics" && deskPack.logisticsPanel === "gear", "desktop pack opens Logistics gear");

queueOpenRental(9);
assert(consumeOpenRental() === "9", "rental deep-link consumes once");
assert(consumeOpenRental() == null, "rental deep-link clears after read");

queueOpenLead(44);
assert(consumeOpenLead() === "44", "lead deep-link consumes once");
assert(consumeOpenLead() == null, "lead deep-link clears after read");

queueOpenEquipment(12);
assert(consumeOpenEquipment() === "12", "equipment deep-link consumes once");

markEventNextSteps(77);
assert(peekEventNextSteps(77), "next-steps flag stores the new event");
assert(!peekEventNextSteps(78), "next-steps flag is event-specific");

console.log("eventNav tests passed");
