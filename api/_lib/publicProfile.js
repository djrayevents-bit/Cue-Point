/** Fields safe to return on public booking, meeting, and portal surfaces. */
const PUBLIC_PROFILE_FIELDS = [
  "brandColor",
  "businessName",
  "djName",
  "fullName",
  "logoPhoto",
  "bgPhoto",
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
  "cashCheckAddress",
  "businessId",
  "portalHeroPhoto",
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
  const out = {
    id: song.id,
    title,
    artist: song.artist || "",
    albumArt: song.albumArt || "",
    link: song.link || song.spotifyUrl || "",
  };
  if (song.addedBy === "client") out.addedBy = "client";
  return out;
}

function publicMusicSection(section) {
  if (!section || typeof section !== "object") return null;
  return {
    id: section.id,
    name: section.name || "",
    type: section.type || "",
    startTime: section.startTime || "",
    notes: section.notes || section.note || "",
    linkedMomentId: section.linkedMomentId,
    songLimit: section.songLimit ?? section.limit ?? null,
    song: publicSong(section.song),
    songs: Array.isArray(section.songs) ? section.songs.map(publicSong).filter(Boolean) : [],
  };
}

function publicMusic(music) {
  if (!music || typeof music !== "object") return undefined;
  const sections = Array.isArray(music.sections)
    ? music.sections.map(publicMusicSection).filter(Boolean)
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
  return contacts.map((c, index) => {
    const showOnPortal = index === 0
      ? c?.showOnPortal !== false
      : c?.showOnPortal === true;
    return {
      first: c?.first || "",
      last: c?.last || "",
      email: showOnPortal ? (c?.email || "") : "",
      phone: showOnPortal ? (c?.phone || "") : "",
      relationship: c?.relationship || "",
      showOnPortal,
    };
  });
}

function publicSelectedAddonsData(rows) {
  if (!Array.isArray(rows)) return [];
  return rows.map((row) => {
    if (row == null) return null;
    if (typeof row === "string" || typeof row === "number") return row;
    if (typeof row !== "object") return null;
    return {
      id: row.id,
      qty: Math.max(1, Number(row.qty) || 1),
      name: row.name || row.label || "",
      price: row.unitPrice ?? row.price,
      lineTotal: row.lineTotal,
    };
  }).filter((row) => row != null);
}

function publicPayOptions(options) {
  if (!Array.isArray(options)) return [];
  return options
    .filter((opt) => opt && (opt.label || opt.id))
    .map((opt) => ({
      id: opt.id || opt.label,
      label: opt.label || "",
      detail: opt.detail || "",
    }));
}

function publicPortalEvent(event) {
  if (!event || typeof event !== "object") return null;
  const out = {};
  for (const key of PORTAL_EVENT_FIELDS) {
    if (event[key] != null) out[key] = event[key];
  }
  if (out.portalHeroPhoto && !/^data:image\/(jpeg|png|webp);base64,/.test(String(out.portalHeroPhoto))) {
    delete out.portalHeroPhoto;
  }
  const venueFull = publicVenueFull(event.venueFull);
  if (venueFull) out.venueFull = venueFull;
  const music = publicMusic(event.music);
  if (music) out.music = music;
  if (Array.isArray(event.contacts)) out.contacts = publicContacts(event.contacts);
  if (Array.isArray(event.selectedAddonsData)) out.selectedAddonsData = publicSelectedAddonsData(event.selectedAddonsData);
  if (Array.isArray(event.portalPayOptions)) out.portalPayOptions = publicPayOptions(event.portalPayOptions);
  return out;
}

const { canShowContractOnPortal, publicSignatureAudit, isLegacyClientSignature, isLegacyOwnerSignature } = require("./contractSigning");

function contractWasSentToClient(contract) {
  return canShowContractOnPortal(contract);
}

function publicClientSignature(signature) {
  return publicSignatureAudit(signature, { clientCopy: true });
}

function publicSignedSnapshot(snapshot) {
  if (!snapshot || typeof snapshot !== "object") return null;
  return {
    filledBody: snapshot.filledBody || "",
    name: snapshot.name || "",
    client: snapshot.client || "",
    email: snapshot.email || "",
    event: snapshot.event || "",
    eventDate: snapshot.eventDate || "",
    value: snapshot.value ?? null,
    headerConfig: snapshot.headerConfig || null,
    signedBy: snapshot.signedBy || null,
    signedAt: snapshot.signedAt || null,
    signatureData: snapshot.signatureData || null,
    djSigned: !!snapshot.djSigned,
    djSignedBy: snapshot.djSignedBy || null,
    djSignedDate: snapshot.djSignedDate || null,
    ownerSignature: snapshot.ownerSignature || null,
    clientSignature: snapshot.clientSignature || null,
    snapshotHash: snapshot.snapshotHash || snapshot.ownerSignature?.snapshotHash || null,
  };
}

function publicPortalContract(contract) {
  if (!contract || typeof contract !== "object") return null;
  if (!contractWasSentToClient(contract)) return null;
  const snapshot = publicSignedSnapshot(contract.signedSnapshot);
  return {
    id: contract.id,
    name: contract.name || contract.title || "Contract",
    title: contract.title || contract.name || "",
    status: contract.status || "Draft",
    client: contract.client || "",
    email: contract.email || contract.clientEmail || "",
    value: contract.value ?? contract.total ?? null,
    filledBody: snapshot?.filledBody || contract.filledBody || contract.content || "",
    signed: contract.signed || null,
    signedBy: contract.signedBy || null,
    signedAt: contract.signedAt || contract.signedDate || null,
    signedDate: contract.signedDate || contract.signed || null,
    signatureData: snapshot?.signatureData || contract.signatureData || null,
    djSigned: !!contract.djSigned,
    djSignedBy: contract.djSignedBy || null,
    djSignedDate: contract.djSignedDate || null,
    ownerSignature: publicClientSignature(snapshot?.ownerSignature || contract.ownerSignature),
    clientSignature: publicClientSignature(snapshot?.clientSignature || contract.clientSignature),
    legacyClientSignature: isLegacyClientSignature(contract),
    legacyOwnerSignature: isLegacyOwnerSignature(contract),
    snapshotHash: snapshot?.snapshotHash || contract.ownerSignature?.snapshotHash || contract.clientSignature?.snapshotHash || null,
    headerConfig: contract.headerConfig || null,
    eventId: contract.eventId || contract.linkedEventId || null,
    event: contract.event || contract.eventName || "",
    eventDate: contract.eventDate || "",
    sent: contract.sent || null,
    signedSnapshot: snapshot,
  };
}

const { publicPortalInvoice } = require("./invoicePublic");

function publicClientComment(comment) {
  if (!comment || typeof comment !== "object") return null;
  return {
    id: comment.id,
    text: comment.text || "",
    at: comment.at || "",
    from: comment.from || "",
    resolvedAt: comment.resolvedAt || null,
    resolutionNote: comment.resolutionNote || "",
    seenByClientAt: comment.seenByClientAt || null,
  };
}

function publicPortalTimelineItem(item) {
  if (!item || typeof item !== "object") return null;
  const music = item.music && typeof item.music === "object"
    ? {
        mode: item.music.mode || "none",
        song: publicSong(item.music.song),
        songs: Array.isArray(item.music.songs) ? item.music.songs.map(publicSong).filter(Boolean) : [],
        limit: item.music.limit ?? item.music.songLimit ?? null,
      }
    : undefined;
  return {
    id: item.id,
    time: item.time || "",
    duration: item.duration != null && item.duration !== "" ? String(item.duration) : "",
    event: item.event || item.label || "",
    label: item.label || item.event || "",
    note: item.note || item.desc || "",
    tag: item.tag || "",
    song: typeof item.song === "string" ? item.song : "",
    musicMode: item.musicMode || music?.mode || "",
    songData: publicSong(item.songData),
    playlistSongs: Array.isArray(item.playlistSongs) ? item.playlistSongs.map(publicSong).filter(Boolean) : [],
    songLimit: item.songLimit ?? music?.limit ?? null,
    linkedSectionId: item.linkedSectionId || null,
    dotColor: item.dotColor || "",
    music,
    clientComments: Array.isArray(item.clientComments)
      ? item.clientComments.map(publicClientComment).filter(Boolean)
      : [],
  };
}

function publicPortalTimeline(items) {
  return (Array.isArray(items) ? items : []).map(publicPortalTimelineItem).filter(Boolean);
}

function publicPortalRequest(req) {
  if (!req || typeof req !== "object") return null;
  return {
    id: req.id,
    eventId: req.eventId ?? null,
    song: req.song || req.title || "",
    title: req.title || req.song || "",
    artist: req.artist || "",
    albumArt: req.albumArt || "",
    spotifyUrl: req.spotifyUrl || req.link || "",
    type: req.type || "request",
    status: req.status || "pending",
    submittedBy: req.submittedBy || "",
    note: req.note || "",
    addedAt: req.addedAt || null,
  };
}

function publicQuestion(q) {
  if (!q || typeof q !== "object") return null;
  return {
    id: q.id,
    q: q.q || q.label || q.question || "",
    type: q.type || "text",
    section: q.section || "General",
    required: !!q.required,
    options: Array.isArray(q.options) ? q.options : undefined,
    placeholder: q.placeholder || "",
  };
}

function publicQuestionSection(sec) {
  if (!sec || typeof sec !== "object") return null;
  return {
    id: sec.id,
    label: sec.label || sec.id || "",
    desc: sec.desc || sec.description || "",
  };
}

function publicQuestionnaireTemplate(tpl) {
  if (!tpl || typeof tpl !== "object") return null;
  return {
    id: tpl.id,
    name: tpl.name || "",
    questions: Array.isArray(tpl.questions) ? tpl.questions.map(publicQuestion).filter(Boolean) : [],
    sections: Array.isArray(tpl.sections) ? tpl.sections.map(publicQuestionSection).filter(Boolean) : [],
  };
}

function publicQuestionnaireInstance(instance) {
  if (!instance || typeof instance !== "object") return null;
  return {
    id: instance.id,
    kind: instance.kind || "",
    eventId: instance.eventId ?? instance.linkedEventId ?? null,
    rentalId: instance.rentalId ?? null,
    templateId: instance.templateId || "",
    name: instance.name || "",
    client: instance.client || "",
    clientEmail: instance.clientEmail || "",
    status: instance.status || "Draft",
    answers: instance.answers && typeof instance.answers === "object" ? instance.answers : {},
    questions: Array.isArray(instance.questions) ? instance.questions.map(publicQuestion).filter(Boolean) : [],
    sections: Array.isArray(instance.sections) ? instance.sections.map(publicQuestionSection).filter(Boolean) : [],
    createdAt: instance.createdAt || null,
    sentAt: instance.sentAt || null,
    submittedAt: instance.submittedAt || null,
    updatedAt: instance.updatedAt || null,
  };
}

function publicBookingPackage(pkg) {
  if (!pkg || typeof pkg !== "object") return null;
  return {
    id: pkg.id,
    name: pkg.name || "",
    price: Number(pkg.price) || 0,
    duration: pkg.duration || pkg.hours || "",
    hours: pkg.hours || "",
    includes: Array.isArray(pkg.includes) ? pkg.includes : (Array.isArray(pkg.features) ? pkg.features : []),
    features: Array.isArray(pkg.features) ? pkg.features : [],
    includedAddOnIds: Array.isArray(pkg.includedAddOnIds) ? pkg.includedAddOnIds : [],
    eventTypes: Array.isArray(pkg.eventTypes) ? pkg.eventTypes : [],
    popular: !!pkg.popular,
    tagline: pkg.tagline || "",
    description: pkg.description || "",
    imageUrl: pkg.imageUrl || "",
    useImage: !!pkg.useImage,
    color: pkg.color || "",
    emoji: pkg.emoji || "",
  };
}

function publicBookingAddOn(addon) {
  if (!addon || typeof addon !== "object" || addon.id == null) return null;
  return {
    id: addon.id,
    name: addon.name || "",
    price: Number(addon.price) || 0,
    desc: addon.desc || addon.description || "",
    icon: addon.icon || "",
    maxQty: addon.maxQty === "" || addon.maxQty == null ? addon.maxQty ?? null : addon.maxQty,
    imageUrl: addon.imageUrl || "",
    useImage: !!addon.useImage,
  };
}

function publicPricingSettings(settings) {
  if (!settings || typeof settings !== "object") return {};
  return {
    heading: settings.heading || "",
    bio: settings.bio || "",
    addonsByType: settings.addonsByType && typeof settings.addonsByType === "object" ? settings.addonsByType : {},
    page: settings.page && typeof settings.page === "object" ? settings.page : {},
  };
}

module.exports = {
  PUBLIC_PROFILE_FIELDS,
  PORTAL_EVENT_FIELDS,
  publicProfile,
  publicPortalEvent,
  publicPortalContract,
  contractWasSentToClient,
  publicPortalInvoice,
  publicPortalTimeline,
  publicPortalTimelineItem,
  publicPortalRequest,
  publicQuestionnaireTemplate,
  publicQuestionnaireInstance,
  publicBookingPackage,
  publicBookingAddOn,
  publicPricingSettings,
  publicSong,
};
