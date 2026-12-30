/** What crew can see. Locked fields never leave the server, even if a toggle is on. */

export const CREW_VISIBILITY_DEFAULTS = {
  venueAddress: true,
  parkingLoadIn: true,
  dayOfContact: true,
  clientDayOfContact: false,
  otherCrewNames: true,
  otherCrewPhones: false,
  gearList: true,
  rentalPickupDropoff: true,
  timeline: true,
  musicNotes: true,
  dressCode: true,
  ownerNotes: true,
  ownPay: false,
  hoursEarningsTab: false,
  openJobsTab: true,
  swaps: true,
  inboxMessages: true,
  scheduleTab: true,
};

export const CREW_VISIBILITY_TOGGLES = [
  { key: "venueAddress", label: "Venue address", group: "Job essentials" },
  { key: "parkingLoadIn", label: "Parking / load-in notes", group: "Job essentials" },
  { key: "dayOfContact", label: "Day-of contact", group: "Job essentials" },
  { key: "clientDayOfContact", label: "Client day-of contact", group: "Job essentials" },
  { key: "otherCrewNames", label: "Other crew names and roles", group: "Job essentials" },
  { key: "otherCrewPhones", label: "Other crew phones", group: "Job essentials" },
  { key: "gearList", label: "Gear list", group: "Job essentials" },
  { key: "rentalPickupDropoff", label: "Rental pickup / drop-off", group: "Job essentials" },
  { key: "timeline", label: "Timeline / run of show", group: "Job essentials" },
  { key: "musicNotes", label: "Music notes", group: "Job essentials" },
  { key: "dressCode", label: "Dress code", group: "Job essentials" },
  { key: "ownerNotes", label: "Note from owner", group: "Job essentials" },
  { key: "ownPay", label: "Own pay", group: "Pay and tabs" },
  { key: "hoursEarningsTab", label: "Hours & earnings tab", group: "Pay and tabs" },
  { key: "openJobsTab", label: "Open jobs tab", group: "Pay and tabs" },
  { key: "swaps", label: "Swaps and job offers", group: "Pay and tabs" },
  { key: "inboxMessages", label: "Inbox / messages", group: "Pay and tabs" },
  { key: "scheduleTab", label: "Schedule tab", group: "Pay and tabs" },
];

export const CREW_LOCKED_FIELDS = [
  { key: "clientPayments", label: "Client payments / invoices" },
  { key: "contracts", label: "Contracts" },
  { key: "pricing", label: "Pricing / margins" },
  { key: "clientPersonalContact", label: "Client personal email / phone outside the day-of toggle" },
  { key: "internalNotes", label: "Internal notes" },
  { key: "otherCrewPay", label: "Other crew members' pay" },
];

export function normalizeCrewVisibility(raw) {
  const src = raw && typeof raw === "object" ? raw : {};
  const out = { ...CREW_VISIBILITY_DEFAULTS };
  for (const key of Object.keys(CREW_VISIBILITY_DEFAULTS)) {
    if (typeof src[key] === "boolean") out[key] = src[key];
  }
  return out;
}

export function mergeCrewVisibility(...layers) {
  const out = { ...CREW_VISIBILITY_DEFAULTS };
  for (const layer of layers) {
    if (!layer || typeof layer !== "object") continue;
    for (const key of Object.keys(CREW_VISIBILITY_DEFAULTS)) {
      if (typeof layer[key] === "boolean") out[key] = layer[key];
    }
  }
  return out;
}

export function resolveCrewVisibility({
  globalVisibility,
  staffMember,
  jobSettings,
} = {}) {
  return mergeCrewVisibility(
    globalVisibility,
    staffMember?.crewVisibility,
    jobSettings?.visibility,
    {
      clientDayOfContact: jobSettings?.shareClientContact === true
        ? true
        : (jobSettings?.visibility?.clientDayOfContact ?? staffMember?.crewVisibility?.clientDayOfContact ?? globalVisibility?.clientDayOfContact),
      otherCrewPhones: jobSettings?.shareCrewPhones === true
        ? true
        : (jobSettings?.visibility?.otherCrewPhones ?? staffMember?.crewVisibility?.otherCrewPhones ?? globalVisibility?.otherCrewPhones),
      ownPay: jobSettings?.showPay?.[staffMember?.id] === true || jobSettings?.showPay?.[String(staffMember?.id)] === true
        ? true
        : (jobSettings?.visibility?.ownPay ?? staffMember?.crewVisibility?.ownPay ?? globalVisibility?.ownPay),
    },
  );
}

export function applyCrewSheetVisibility(model, visibility) {
  if (!model) return null;
  const vis = normalizeCrewVisibility(visibility);
  const next = { ...model };
  if (!vis.venueAddress) {
    next.venueAddress = "";
    next.mapLink = "";
  }
  if (!vis.parkingLoadIn) {
    next.parkingNotes = "";
    next.loadInNotes = "";
  }
  if (!vis.dayOfContact) next.dayOfContact = null;
  if (!vis.clientDayOfContact) next.clientDayOfContact = null;
  if (!vis.otherCrewNames) next.otherCrew = [];
  else if (!vis.otherCrewPhones) {
    next.otherCrew = (next.otherCrew || []).map((person) => ({ ...person, phone: "" }));
  }
  if (!vis.gearList) next.gear = [];
  if (!vis.rentalPickupDropoff) next.pickupDropoff = null;
  if (!vis.timeline) next.timeline = [];
  if (!vis.musicNotes) next.musicNotes = "";
  if (!vis.dressCode) next.dressCode = "";
  if (!vis.ownerNotes) next.ownerNote = "";
  if (!vis.ownPay) next.ownPay = null;
  next.visibility = vis;
  return next;
}

export function crewPayloadContainsLocked(payload, needles = []) {
  const hay = JSON.stringify(payload || {});
  return (needles || []).filter((n) => n && hay.includes(String(n)));
}
