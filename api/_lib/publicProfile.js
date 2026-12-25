/** Fields safe to return on public booking, meeting, and portal surfaces. */
const PUBLIC_PROFILE_FIELDS = [
  "brandColor",
  "businessName",
  "djName",
  "fullName",
  "logoPhoto",
  "city",
  "market",
  "location",
  "phone",
  "email",
  "website",
];

function publicProfile(profile, extraFields = []) {
  if (!profile || typeof profile !== "object") return {};
  const out = {};
  for (const key of [...PUBLIC_PROFILE_FIELDS, ...extraFields]) {
    if (profile[key] != null && profile[key] !== "") out[key] = profile[key];
  }
  return out;
}

/** Client-visible event fields only. Internal notes, staff, gear, and cost stay off the portal. */
const PORTAL_EVENT_FIELDS = [
  "id",
  "name",
  "client",
  "clientEmail",
  "clientPhone",
  "date",
  "endDate",
  "type",
  "eventType",
  "venue",
  "venueAddress",
  "venueCity",
  "venueState",
  "city",
  "state",
  "zip",
  "startTime",
  "endTime",
  "hours",
  "setupTime",
  "status",
  "package",
  "packageId",
  "packageName",
  "packageIncludes",
  "selectedAddons",
  "selectedAddonsData",
  "totalFee",
  "depositAmount",
  "depositPaid",
  "balancePaid",
  "depositPaidDate",
  "balancePaidDate",
  "depositPayMethod",
  "balancePayMethod",
  "doNotPlay",
  "questionnaireTemplateId",
  "portalPayOptions",
  "cashCheckAddress",
  "businessId",
];

function publicVenueFull(venueFull) {
  if (!venueFull || typeof venueFull !== "object") return undefined;
  const out = {};
  for (const key of ["name", "address", "city", "state", "zip", "room"]) {
    if (venueFull[key] != null && venueFull[key] !== "") out[key] = venueFull[key];
  }
  return Object.keys(out).length ? out : undefined;
}

function publicSong(song) {
  if (!song || typeof song !== "object") return null;
  const title = String(song.title || song.song || "").trim();
  if (!title) return null;
  return {
    id: song.id,
    title,
    artist: song.artist || "",
    albumArt: song.albumArt || "",
    link: song.link || song.spotifyUrl || "",
  };
}

function publicMusic(music) {
  if (!music || typeof music !== "object") return undefined;
  const sections = Array.isArray(music.sections)
    ? music.sections.map((section) => ({
        id: section?.id,
        name: section?.name || "",
        type: section?.type || "",
        startTime: section?.startTime || "",
        linkedMomentId: section?.linkedMomentId,
        song: publicSong(section?.song),
        songs: Array.isArray(section?.songs) ? section.songs.map(publicSong).filter(Boolean) : [],
      }))
    : [];
  return {
    genres: Array.isArray(music.genres) ? music.genres : [],
    clientGenres: Array.isArray(music.clientGenres) ? music.clientGenres : [],
    playlistUrl: music.playlistUrl || "",
    doNotPlay: music.doNotPlay || "",
    mustPlay: music.mustPlay || "",
    templateId: music.templateId || "",
    sections,
  };
}

function publicContacts(contacts) {
  if (!Array.isArray(contacts)) return [];
  return contacts.map((c) => ({
    first: c?.first || "",
    last: c?.last || "",
    email: c?.email || "",
    phone: c?.phone || "",
  }));
}

function publicPortalEvent(event) {
  if (!event || typeof event !== "object") return null;
  const out = {};
  for (const key of PORTAL_EVENT_FIELDS) {
    if (event[key] != null) out[key] = event[key];
  }
  const venueFull = publicVenueFull(event.venueFull);
  if (venueFull) out.venueFull = venueFull;
  const music = publicMusic(event.music);
  if (music) out.music = music;
  if (Array.isArray(event.contacts)) out.contacts = publicContacts(event.contacts);
  return out;
}

function publicPortalContract(contract) {
  if (!contract || typeof contract !== "object") return null;
  return {
    id: contract.id,
    name: contract.name || contract.title || "Contract",
    title: contract.title || contract.name || "",
    status: contract.status || "Draft",
    client: contract.client || "",
    value: contract.value ?? contract.total ?? null,
    filledBody: contract.filledBody || contract.content || "",
    signed: contract.signed || null,
    signedBy: contract.signedBy || null,
    signedAt: contract.signedAt || contract.signedDate || null,
    signedDate: contract.signedDate || contract.signed || null,
    signatureData: contract.signatureData || null,
    djSigned: !!contract.djSigned,
    djSignedBy: contract.djSignedBy || null,
    headerConfig: contract.headerConfig || null,
    eventId: contract.eventId || contract.linkedEventId || null,
    sent: contract.sent || null,
  };
}

function publicPortalInvoice(inv) {
  if (!inv || typeof inv !== "object") return null;
  return {
    id: inv.id,
    status: inv.status || "Unpaid",
    amount: Number(inv.amount) || 0,
    depositAmount: Number(inv.depositAmount) || 0,
    depositPaid: Number(inv.depositPaid) || 0,
    balancePaid: Number(inv.balancePaid) || 0,
    paid: Number(inv.paid) || 0,
    due: inv.due || "",
    issued: inv.issued || "",
    paidDate: inv.paidDate || null,
    depositPaidDate: inv.depositPaidDate || null,
    balancePaidDate: inv.balancePaidDate || null,
    depositPayMethod: inv.depositPayMethod || null,
    balancePayMethod: inv.balancePayMethod || null,
    event: inv.event || inv.eventName || "",
    eventId: inv.eventId || null,
    lineItems: Array.isArray(inv.lineItems)
      ? inv.lineItems.map((li) => ({
          description: li.description || "",
          qty: li.qty || 1,
          rate: li.rate,
          amount: Number(li.amount ?? ((li.rate || 0) * (li.qty || 1))) || 0,
          category: li.category || "",
        }))
      : [],
  };
}

module.exports = {
  PUBLIC_PROFILE_FIELDS,
  PORTAL_EVENT_FIELDS,
  publicProfile,
  publicPortalEvent,
  publicPortalContract,
  publicPortalInvoice,
};
