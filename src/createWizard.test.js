import {
  EVENT_WIZARD_STAGES,
  RENTAL_WIZARD_STAGES,
  eventWizardCanSave,
  eventWizardErrorStage,
  mapLegacyWizardStage,
  nextWizardStage,
  prevWizardStage,
  rentalWizardCanSave,
  rentalWizardErrorStage,
  wizardStageIndex,
} from "./createWizard.js";

const assert = (cond, msg) => {
  if (!cond) throw new Error(msg);
};

assert(EVENT_WIZARD_STAGES.length === 3, "new event wizard has 3 steps");
assert(EVENT_WIZARD_STAGES.map((s) => s.label).join("|") === "Basics & Client|Gear & Pricing|Review & Save", "event steps use the shortened labels");
assert(RENTAL_WIZARD_STAGES.length === 3, "new rental wizard has 3 steps");
assert(RENTAL_WIZARD_STAGES[0].id === "basics" && RENTAL_WIZARD_STAGES[2].id === "review", "rental steps keep stable ids");

assert(mapLegacyWizardStage("event", "Basic Info") === "basics", "legacy event basics maps to step 1");
assert(mapLegacyWizardStage("event", "Venue & Logistics") === "basics", "legacy event venue maps to step 1");
assert(mapLegacyWizardStage("event", "Contacts") === "basics", "legacy event contacts maps to step 1");
assert(mapLegacyWizardStage("event", "Staff") === "gear", "legacy event staff maps to gear step");
assert(mapLegacyWizardStage("event", "Packages") === "gear", "legacy event packages maps to gear step");
assert(mapLegacyWizardStage("event", "Financial") === "gear", "legacy event financial maps to gear step");
assert(mapLegacyWizardStage("event", "Review") === "review", "legacy event review maps to review");

assert(mapLegacyWizardStage("rental", "Basics") === "basics", "legacy rental basics maps to step 1");
assert(mapLegacyWizardStage("rental", "Venue") === "basics", "legacy rental venue maps to step 1");
assert(mapLegacyWizardStage("rental", "Contacts") === "basics", "legacy rental contacts maps to step 1");
assert(mapLegacyWizardStage("rental", "Team") === "gear", "legacy rental team maps to gear step");
assert(mapLegacyWizardStage("rental", "Gear") === "gear", "legacy rental gear maps to gear step");
assert(mapLegacyWizardStage("rental", "Financial") === "gear", "legacy rental financial maps to gear step");

assert(eventWizardErrorStage({ eventName: "Required" }) === "basics", "event name errors stay on basics");
assert(eventWizardErrorStage({ venueId: "Required" }) === "basics", "event venue errors stay on basics");
assert(eventWizardErrorStage({ contactEmail: "Required" }) === "basics", "event contact errors stay on basics");
assert(eventWizardErrorStage({ package: "Required" }) === "gear", "event package errors go to gear");
assert(rentalWizardErrorStage({ startDate: "Required" }) === "basics", "rental date errors stay on basics");
assert(rentalWizardErrorStage({ gear: "Required" }) === "gear", "rental gear errors go to gear");

const eventReady = {
  eventType: "Wedding",
  eventName: "Ava Wedding",
  date: "2026-12-30",
  status: "Confirmed",
  startTime: "18:00",
  endTime: "22:00",
  venueName: "The Hall",
  contacts: [{ first: "Ava", last: "Chen", email: "ava@example.com" }],
  packageId: 9,
};
assert(eventWizardCanSave(eventReady, { packageCount: 2 }), "event can save once required fields are filled");
assert(!eventWizardCanSave({ ...eventReady, venueName: "" }, { packageCount: 2 }), "event still needs a venue");
assert(eventWizardCanSave({ ...eventReady, startTime: "", endTime: "" }, { tbdStart: true, tbdEnd: true, packageCount: 2 }), "TBD times count as filled");
assert(!eventWizardCanSave({ ...eventReady, packageId: null, package: "" }, { packageCount: 2 }), "event still needs a package when packages exist");
assert(!eventWizardCanSave({ ...eventReady, packageId: null, package: "Custom / A La Carte", totalFee: "" }, { packageCount: 2 }), "custom package still needs a fee");
assert(eventWizardCanSave({ ...eventReady, packageId: null, package: "Custom / A La Carte", totalFee: "400" }, { packageCount: 2 }), "custom fee unlocks save");
assert(eventWizardCanSave({ ...eventReady, packageId: null, package: "", totalFee: "400" }, { packageCount: 0 }), "custom fee is enough when no packages exist");

const rentalReady = {
  eventName: "Backyard PA",
  startDate: "2026-12-30",
  venueName: "Park",
  contacts: [{ first: "Kim", last: "Ng", email: "kim@example.com" }],
};
assert(rentalWizardCanSave(rentalReady, [{ id: 1 }]), "rental can save once required fields are filled");
assert(!rentalWizardCanSave(rentalReady, []), "rental still needs gear");
assert(!rentalWizardCanSave({ ...rentalReady, eventName: "" }, [{ id: 1 }]), "rental still needs an event name");

assert(wizardStageIndex(EVENT_WIZARD_STAGES, "gear") === 1, "gear is the second event step");
assert(nextWizardStage(EVENT_WIZARD_STAGES, "basics") === "gear", "continue advances one event step");
assert(nextWizardStage(EVENT_WIZARD_STAGES, "review") === "review", "continue stays on the last event step");
assert(prevWizardStage(RENTAL_WIZARD_STAGES, "review") === "gear", "back returns to gear");
assert(prevWizardStage(RENTAL_WIZARD_STAGES, "basics") === "basics", "back stays on the first rental step");

console.log("createWizard.test.js passed");
