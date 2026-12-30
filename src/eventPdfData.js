/** Assemble event PDF models and strip client-copy private fields. */

import { hydrateRunSheet, momentMusicFromItem, splitDoNotPlay } from "./runSheet.js";
import { songRequestLabel, splitMusicList } from "./musicPresets.js";
import { formatDisplayTime, formatTimeRange } from "./timeFormat.js";
import {
  contractViewForPdf,
  contractWasSent,
} from "./contractSnapshot.js";
import { formatPdfDate, safePdfFilename } from "./pdfToolkit.js";
import { canShowContractOnPortal, publicSignatureAudit } from "./contractSigning.js";

export const COPY_OWNER = "owner";
export const COPY_CLIENT = "client";

const INTERNAL_KEYS = [
  "notes",
  "internalNotes",
  "staffPay",
  "pay",
  "rate",
  "cost",
  "profit",
  "margin",
  "partnerNotes",
  "partnerComment",
  "nightOfBrief",
];

export function isClientCopy(audience) {
  return audience === COPY_CLIENT;
}

export function contactShownOnPortal(contact, index) {
  if (index === 0) return contact?.showOnPortal !== false;
  return contact?.showOnPortal === true;
}

export function filterContactsForCopy(contacts, audience) {
  const list = Array.isArray(contacts) ? contacts : [];
  return list.map((c, index) => {
    const show = !isClientCopy(audience) || contactShownOnPortal(c, index);
    const name = `${c?.first || ""} ${c?.last || ""}`.trim() || c?.name || "";
    return {
      name,
      relationship: c?.relationship || "",
      email: show ? (c?.email || "") : "",
      phone: show ? (c?.phone || "") : "",
      showOnPortal: contactShownOnPortal(c, index),
    };
  }).filter((c) => c.name || c.email || c.phone);
}

export function contractsForCopy(contracts, audience) {
  const list = Array.isArray(contracts) ? contracts : [];
  if (!isClientCopy(audience)) return list;
  return list.filter((c) => contractWasSent(c) && canShowContractOnPortal(c));
}

function songLine(song) {
  if (!song) return "";
  if (typeof song === "string") return song.trim();
  return songRequestLabel(song);
}

function moneyish(value) {
  if (value == null || value === "") return "";
  const n = Number(value);
  if (!Number.isFinite(n)) return String(value);
  return `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function eventTimeline(event, timelines) {
  if (!event) return [];
  const map = timelines && typeof timelines === "object" ? timelines : {};
  return map[event.id] || map[String(event.id)] || [];
}

function assignedStaff(event, staff) {
  const ids = new Set((event?.assignedStaffIds || []).map(String));
  return (staff || []).filter((member) => {
    if (ids.has(String(member.id))) return true;
    return (member.assignedEventIds || []).some((id) => String(id) === String(event?.id));
  });
}

function assignedGear(event, equipment) {
  const ids = new Set((event?.gearIds || []).map(String));
  return (equipment || []).filter((item) => {
    if (ids.has(String(item.id))) return true;
    return (item.assignedEventIds || []).some((id) => String(id) === String(event?.id));
  });
}

function questionnaireForEvent(event, instances, answers) {
  const list = (instances || []).filter((q) => String(q.eventId) === String(event?.id) || String(q.linkedEventId) === String(event?.id));
  const submitted = list.find((q) => q.status === "Completed" || q.status === "Submitted") || list[0] || null;
  const local = (event?.id != null && answers && answers[event.id]) || {};
  return { instance: submitted, answers: { ...(submitted?.answers || {}), ...local } };
}

function musicQuestion(text) {
  return /music|song|genre|dance|playlist|must[- ]play|do[- ]not[- ]play|avoid|vibe/i.test(String(text || ""));
}

export function buildEventInfoModel({
  event,
  audience = COPY_OWNER,
  staff = [],
  equipment = [],
  packages = [],
  addOns = [],
  timeFormat,
} = {}) {
  const clientCopy = isClientCopy(audience);
  const vf = event?.venueFull || {};
  const pkg = (packages || []).find((p) => p.name === event?.package || String(p.id) === String(event?.packageId));
  const includes = event?.packageIncludes?.length
    ? event.packageIncludes
    : (pkg?.includes || pkg?.features || []);
  const addonIds = Array.isArray(event?.selectedAddons) ? event.selectedAddons : [];
  const addonRows = (event?.selectedAddonsData || []).length
    ? event.selectedAddonsData
    : addonIds.map((id) => (addOns || []).find((a) => String(a.id) === String(id))).filter(Boolean);

  const contacts = filterContactsForCopy(
    event?.contacts?.length
      ? event.contacts
      : [{ first: event?.client || "", email: event?.clientEmail || "", phone: event?.clientPhone || "", relationship: "Client", showOnPortal: true }],
    audience,
  );

  const staffRows = assignedStaff(event, staff).map((member) => ({
    name: member.name || `${member.firstName || ""} ${member.lastName || ""}`.trim(),
    role: member.role || "",
    email: clientCopy ? "" : (member.email || ""),
    phone: clientCopy ? "" : (member.phone || ""),
    rate: clientCopy ? "" : (member.rate != null && member.rate !== "" ? `${moneyish(member.rate)}${member.rateType ? ` ${member.rateType}` : ""}` : ""),
    notes: clientCopy ? "" : (member.notes || ""),
  }));

  const gearRows = assignedGear(event, equipment).map((item) => ({
    name: item.name || item.label || "Item",
    category: item.category || "",
    qty: item.qty || item.quantity || 1,
    notes: clientCopy ? "" : (item.notes || ""),
    cost: clientCopy ? "" : (item.cost != null ? moneyish(item.cost) : ""),
  }));

  const vendors = (event?.vendors || []).map((v) => ({
    name: v.name || "",
    company: v.company || "",
    role: v.role || v.type || "",
    phone: v.phone || "",
    email: v.email || "",
    notes: clientCopy ? "" : (v.notes || ""),
  }));

  return {
    kind: "info",
    audience,
    copyLabel: clientCopy ? "Client copy" : "My copy",
    eventName: event?.name || "Event",
    client: event?.client || contacts[0]?.name || "",
    date: formatPdfDate(event?.date),
    endDate: formatPdfDate(event?.endDate),
    startTime: formatDisplayTime(event?.startTime, timeFormat) || event?.startTime || "",
    endTime: formatDisplayTime(event?.endTime, timeFormat) || event?.endTime || "",
    setupTime: formatDisplayTime(event?.setupTime, timeFormat) || event?.setupTime || "",
    timeRange: formatTimeRange(event?.startTime, event?.endTime, timeFormat),
    type: event?.type || event?.eventType || "",
    status: event?.status || "",
    guests: event?.guests || "",
    venue: vf.name || event?.venue || "",
    venueAddress: [vf.address || event?.venueAddress, vf.city || event?.venueCity, vf.state || event?.venueState, vf.zip].filter(Boolean).join(", "),
    venueRoom: vf.room || "",
    venueContact: vf.contact || vf.contactName || "",
    venuePhone: vf.phone || vf.contactPhone || "",
    venueEmail: vf.email || vf.contactEmail || "",
    venueNotes: clientCopy ? "" : (vf.notes || ""),
    loadIn: clientCopy ? "" : (vf.loadIn || ""),
    wifi: clientCopy ? "" : (vf.wifi || ""),
    contacts,
    packageName: pkg?.name || event?.package || event?.packageName || "",
    packageIncludes: (includes || []).map((row) => (typeof row === "string" ? row : (row?.label || row?.name || ""))).filter(Boolean),
    addons: addonRows.map((row) => ({
      name: row.name || row.label || "Add-on",
      qty: row.qty || 1,
      price: clientCopy ? "" : (row.lineTotal != null ? moneyish(row.lineTotal) : (row.price != null ? moneyish(row.price) : "")),
    })),
    fee: clientCopy ? "" : moneyish(event?.totalFee),
    deposit: clientCopy ? "" : moneyish(event?.depositAmount),
    staff: staffRows,
    equipment: gearRows,
    vendors,
    notes: clientCopy ? "" : (event?.notes || ""),
    nightOfBrief: clientCopy ? "" : (event?.nightOfBrief || ""),
    partnerNotes: clientCopy ? "" : (event?.partnerNotes || event?.partnerComment || ""),
  };
}

export function buildTimelineModel({
  event,
  timelines,
  audience = COPY_OWNER,
  timeFormat,
  announcementScripts = {},
} = {}) {
  const clientCopy = isClientCopy(audience);
  const raw = eventTimeline(event, timelines);
  const { moments } = hydrateRunSheet(raw, event?.music?.sections || []);
  const items = moments.map((item) => {
    const music = momentMusicFromItem(item, event?.music?.sections || []);
    const songs = [];
    if (music.mode === "special" && music.song) songs.push(songLine(music.song));
    if (music.mode === "playlist") (music.songs || []).forEach((s) => songs.push(songLine(s)));
    if (!songs.length && item.song) songs.push(String(item.song));
    return {
      time: formatDisplayTime(item.time, timeFormat) || item.time || "",
      duration: item.duration || "",
      title: item.event || item.label || "Moment",
      responsible: item.tag || item.responsible || item.who || "",
      note: item.note || item.desc || "",
      songs: songs.filter(Boolean),
      staffPay: clientCopy ? "" : (item.staffPay != null ? moneyish(item.staffPay) : ""),
    };
  });
  const scripts = clientCopy
    ? []
    : ((announcementScripts && (announcementScripts[event?.id] || announcementScripts[String(event?.id)])) || [])
      .map((s) => ({ label: s.label || "Announcement", text: s.text || "" }))
      .filter((s) => s.text);

  return {
    kind: "timeline",
    audience,
    copyLabel: clientCopy ? "Client copy" : "My copy",
    eventName: event?.name || "Event",
    date: formatPdfDate(event?.date),
    items,
    scripts,
  };
}

export function buildContractModels({
  event,
  contracts = [],
  audience = COPY_OWNER,
} = {}) {
  const linked = (contracts || []).filter((c) => {
    if (!c) return false;
    if (c.eventId != null && c.eventId !== "") return String(c.eventId) === String(event?.id);
    if (c.linkedEventId != null && c.linkedEventId !== "") return String(c.linkedEventId) === String(event?.id);
    const nameMatch = (c.event && event?.name && c.event === event.name)
      || (c.eventName && event?.name && c.eventName === event.name);
    const clientMatch = !!(c.client && event?.client && c.client === event.client);
    return !!(nameMatch && clientMatch);
  });
  return contractsForCopy(linked, audience).map((contract) => {
    const view = contractViewForPdf(contract);
    const clientCopy = isClientCopy(audience);
    return {
      kind: "contract",
      audience,
      copyLabel: clientCopy ? "Client copy" : "My copy",
      eventName: event?.name || view.event || "Event",
      ...view,
      ownerSignature: publicSignatureAudit(view.ownerSignature, { clientCopy }) || view.ownerSignature || null,
      clientSignature: publicSignatureAudit(view.clientSignature, { clientCopy }) || view.clientSignature || null,
      valueLabel: view.value != null && view.value !== "" ? moneyish(view.value) : "",
      watermark: view.signed ? "" : "DRAFT / UNSIGNED",
    };
  });
}

export function buildMusicModel({
  event,
  timelines,
  requests = [],
  questionnaireInstances = [],
  questionnaireAnswers = {},
  audience = COPY_OWNER,
  timeFormat,
} = {}) {
  const clientCopy = isClientCopy(audience);
  const music = event?.music || {};
  const { moments } = hydrateRunSheet(eventTimeline(event, timelines), music.sections || []);
  const momentsOut = [];
  for (const item of moments) {
    const modeMusic = momentMusicFromItem(item, music.sections || []);
    if (modeMusic.mode === "none" && !item.song) continue;
    const songs = [];
    if (modeMusic.mode === "special" && modeMusic.song) songs.push(songLine(modeMusic.song));
    if (modeMusic.mode === "playlist") (modeMusic.songs || []).forEach((s) => songs.push(songLine(s)));
    if (!songs.length && item.song) songs.push(String(item.song));
    momentsOut.push({
      title: item.event || item.label || "Moment",
      time: formatDisplayTime(item.time, timeFormat) || item.time || "",
      mode: modeMusic.mode,
      songs: songs.filter(Boolean),
      note: clientCopy ? (item.note || "") : (item.note || ""),
    });
  }

  const q = questionnaireForEvent(event, questionnaireInstances, questionnaireAnswers);
  const questions = q.instance?.questions || [];
  const questionnaireMusic = [];
  const answerEntries = Object.entries(q.answers || {}).filter(([k]) => !String(k).startsWith("__"));
  for (const [key, value] of answerEntries) {
    if (value == null || value === "") continue;
    const question = questions.find((row) => String(row.id) === String(key));
    const label = question?.q || question?.label || "";
    if (label && !musicQuestion(label) && question?.section !== "Music") continue;
    if (!label && !musicQuestion(String(value))) continue;
    questionnaireMusic.push({ label: label || "Questionnaire", value: String(value) });
  }

  const eventRequests = (requests || []).filter((r) => String(r.eventId) === String(event?.id));
  const mustFromRequests = eventRequests.filter((r) => /must/i.test(r.type || "")).map((r) => songLine(r) || r.song).filter(Boolean);
  const skipFromRequests = eventRequests.filter((r) => /do.?not|skip|avoid/i.test(r.type || "")).map((r) => songLine(r) || r.song).filter(Boolean);

  return {
    kind: "music",
    audience,
    copyLabel: clientCopy ? "Client copy" : "My copy",
    eventName: event?.name || "Event",
    date: formatPdfDate(event?.date),
    genres: [...(music.genres || []), ...(music.clientGenres || [])].filter(Boolean),
    mustPlay: [...splitMusicList(music.mustPlay), ...mustFromRequests],
    doNotPlay: [...splitDoNotPlay(music.doNotPlay || event?.doNotPlay), ...skipFromRequests],
    playIfPossible: splitMusicList(music.playIfPossible),
    firstDance: music.firstDance || "",
    lastDance: music.lastDance || "",
    openingAnnouncement: music.openingAnnouncement || "",
    specialRequests: music.specialRequests || "",
    playlistUrl: music.playlistUrl || "",
    ceremony: !!music.ceremony,
    cocktailHour: !!music.cocktailHour,
    reception: music.reception !== false,
    afterParty: !!music.afterParty,
    moments: momentsOut,
    questionnaire: questionnaireMusic,
    notes: clientCopy ? "" : (music.notes || music.internalNotes || ""),
  };
}

export function buildPacketModels(args = {}) {
  const info = buildEventInfoModel(args);
  const timeline = buildTimelineModel(args);
  const contracts = buildContractModels(args);
  const music = buildMusicModel(args);
  return {
    kind: "packet",
    audience: args.audience || COPY_OWNER,
    copyLabel: isClientCopy(args.audience) ? "Client copy" : "My copy",
    eventName: args.event?.name || "Event",
    date: formatPdfDate(args.event?.date),
    contents: [
      "Event information",
      "Timeline",
      contracts.length ? `Contract${contracts.length === 1 ? "" : "s"}` : "Contract (none on file)",
      "Music",
    ],
    info,
    timeline,
    contracts,
    music,
  };
}

export function eventPdfFilename(kind, event, audience) {
  const name = String(event?.name || "Event").replace(/[^\w.-]+/g, "-");
  const copy = isClientCopy(audience) ? "Client" : "Owner";
  const labels = {
    info: "Event-Info",
    timeline: "Timeline",
    contract: "Contract",
    music: "Music",
    packet: "Event-Packet",
  };
  return safePdfFilename(`${labels[kind] || "Event"}-${name}-${copy}`);
}

/** Collect strings that must never appear in a client-copy model. */
export function clientCopyLeakNeedles({
  event,
  staff = [],
  equipment = [],
} = {}) {
  const needles = [];
  const push = (value) => {
    const s = String(value || "").trim();
    if (s) needles.push(s);
  };
  push(event?.notes);
  push(event?.nightOfBrief);
  push(event?.partnerNotes);
  push(event?.partnerComment);
  push(event?.venueFull?.notes);
  push(event?.venueFull?.loadIn);
  push(event?.music?.notes);
  push(event?.music?.internalNotes);
  (event?.contacts || []).forEach((c, i) => {
    if (!contactShownOnPortal(c, i)) {
      push(c.email);
      push(c.phone);
    }
  });
  (event?.vendors || []).forEach((v) => push(v.notes));
  assignedStaff(event, staff).forEach((member) => {
    push(member.rate);
    push(member.notes);
    push(member.email);
    push(member.phone);
  });
  assignedGear(event, equipment).forEach((item) => {
    push(item.cost);
    push(item.notes);
  });
  if (event?.totalFee) push(String(event.totalFee));
  if (event?.cost) push(String(event.cost));
  if (event?.profit) push(String(event.profit));
  return needles;
}

export function modelContainsNeedle(model, needle) {
  const hay = JSON.stringify(model || {});
  return hay.includes(String(needle));
}

export function assertClientCopySafe(model, needles) {
  const leaks = (needles || []).filter((n) => n && modelContainsNeedle(model, n));
  return { ok: leaks.length === 0, leaks };
}
