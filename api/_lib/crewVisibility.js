/** Server-side crew visibility. Locked fields never appear in token payloads. */

const CREW_VISIBILITY_DEFAULTS = {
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

function normalizeCrewVisibility(raw) {
  const src = raw && typeof raw === "object" ? raw : {};
  const out = { ...CREW_VISIBILITY_DEFAULTS };
  for (const key of Object.keys(CREW_VISIBILITY_DEFAULTS)) {
    if (typeof src[key] === "boolean") out[key] = src[key];
  }
  return out;
}

function mergeCrewVisibility(...layers) {
  const out = { ...CREW_VISIBILITY_DEFAULTS };
  for (const layer of layers) {
    if (!layer || typeof layer !== "object") continue;
    for (const key of Object.keys(CREW_VISIBILITY_DEFAULTS)) {
      if (typeof layer[key] === "boolean") out[key] = layer[key];
    }
  }
  return out;
}

function resolveCrewVisibility({ globalVisibility, staffMember, jobSettings } = {}) {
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

function applyCrewSheetVisibility(model, visibility) {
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

module.exports = {
  CREW_VISIBILITY_DEFAULTS,
  normalizeCrewVisibility,
  mergeCrewVisibility,
  resolveCrewVisibility,
  applyCrewSheetVisibility,
};
