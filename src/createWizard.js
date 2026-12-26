/** Short 3-step New Event / New Rental wizards, with legacy 7-step stage mapping. */

export const EVENT_WIZARD_STAGES = [
  { id: "basics", label: "Basics & Client" },
  { id: "gear", label: "Gear & Pricing" },
  { id: "review", label: "Review & Save" },
];

export const RENTAL_WIZARD_STAGES = [
  { id: "basics", label: "Basics & Client" },
  { id: "gear", label: "Gear & Pricing" },
  { id: "review", label: "Review & Save" },
];

export const EVENT_WIZARD_HEADERS = {
  basics: { title: "Basics & client", subtitle: "Name, schedule, venue, and who the client is. Save as soon as the required fields are filled." },
  gear: { title: "Gear & pricing", subtitle: "Pick a package, add-ons, and fees. Staff is optional for solo jobs." },
  review: { title: "Review & save", subtitle: "Double-check everything, then create the event." },
};

export const RENTAL_WIZARD_HEADERS = {
  basics: { title: "Basics & client", subtitle: "Event name, dates, venue, and renter. Save as soon as the required fields are filled." },
  gear: { title: "Gear & pricing", subtitle: "Choose rentable gear and fees. Team is optional for solo jobs." },
  review: { title: "Review & save", subtitle: "Double-check everything, then save the rental." },
};

const EVENT_LEGACY_STAGE_MAP = {
  "Basic Info": "basics",
  "Venue & Logistics": "basics",
  Contacts: "basics",
  Staff: "gear",
  Packages: "gear",
  Financial: "gear",
  Review: "review",
  basics: "basics",
  gear: "gear",
  review: "review",
};

const RENTAL_LEGACY_STAGE_MAP = {
  Basics: "basics",
  Venue: "basics",
  Contacts: "basics",
  Team: "gear",
  Gear: "gear",
  Financial: "gear",
  Review: "review",
  basics: "basics",
  gear: "gear",
  review: "review",
};

export function mapLegacyWizardStage(kind, stageId) {
  const map = kind === "rental" ? RENTAL_LEGACY_STAGE_MAP : EVENT_LEGACY_STAGE_MAP;
  return map[stageId] || "basics";
}

export function eventWizardErrorStage(errs = {}) {
  if (errs.eventType || errs.eventName || errs.date || errs.status || errs.startTime || errs.endTime) return "basics";
  if (errs.venueId || errs.venueName || errs.contactFirst || errs.contactLast || errs.contactEmail) return "basics";
  if (errs.package || errs.totalFee || errs.depositAmount) return "gear";
  return "review";
}

export function rentalWizardErrorStage(errs = {}) {
  if (errs.eventName || errs.startDate || errs.venueId || errs.venueName) return "basics";
  if (errs.contactFirst || errs.contactLast || errs.contactEmail) return "basics";
  if (errs.gear) return "gear";
  return "review";
}

export function eventBasicsComplete(form = {}, { tbdStart = false, tbdEnd = false } = {}) {
  return !!(
    form.eventType
    && form.eventName
    && form.date
    && form.status
    && (tbdStart || form.startTime)
    && (tbdEnd || form.endTime)
  );
}

export function eventClientComplete(form = {}) {
  const pc = form.contacts?.[0] || {};
  return !!(pc.first && pc.last && pc.email);
}

export function eventVenueComplete(form = {}) {
  return !!(form.venueId || form.venueName);
}

export function eventPackageComplete(form = {}, { packageCount = 0 } = {}) {
  if (packageCount > 0) return !!(form.packageId || form.package === "Custom / A La Carte");
  return !!(form.totalFee || form.packageId || form.package === "Custom / A La Carte");
}

export function eventWizardCanSave(form = {}, opts = {}) {
  return eventBasicsComplete(form, opts)
    && eventVenueComplete(form)
    && eventClientComplete(form)
    && eventPackageComplete(form, opts);
}

export function rentalBasicsComplete(form = {}) {
  return !!(String(form.eventName || "").trim() && form.startDate);
}

export function rentalClientComplete(form = {}) {
  const pc = form.contacts?.[0] || {};
  return !!(pc.first && pc.last && pc.email);
}

export function rentalVenueComplete(form = {}) {
  return !!(form.venueId || String(form.venueName || "").trim());
}

export function rentalGearComplete(pickedItems = []) {
  return (pickedItems || []).length > 0;
}

export function rentalWizardCanSave(form = {}, pickedItems = []) {
  return rentalBasicsComplete(form)
    && rentalVenueComplete(form)
    && rentalClientComplete(form)
    && rentalGearComplete(pickedItems);
}

export function wizardStageIndex(stages, stageId) {
  const ids = (stages || []).map((stage) => stage.id);
  const idx = ids.indexOf(stageId);
  return idx < 0 ? 0 : idx;
}

export function nextWizardStage(stages, stageId) {
  const ids = (stages || []).map((stage) => stage.id);
  const idx = wizardStageIndex(stages, stageId);
  return ids[Math.min(ids.length - 1, idx + 1)] || stageId;
}

export function prevWizardStage(stages, stageId) {
  const ids = (stages || []).map((stage) => stage.id);
  const idx = wizardStageIndex(stages, stageId);
  return ids[Math.max(0, idx - 1)] || stageId;
}
