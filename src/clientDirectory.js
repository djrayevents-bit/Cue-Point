/** Shared client directory: businesses, linking, edits, timeline, import, merge, export. */

import {
  ALL_BUSINESSES_ID,
  DJ_RAY_BUSINESS_ID,
  RENTALS_BUSINESS_ID,
  isAllBusinesses,
  recordBusinessId,
} from "./businesses.js";
import {
  ANON_EMAIL,
  ANON_NAME,
  ANON_PHONE,
  anonymizeLinkedRecords,
  clientDisplayName,
  contractBelongsToClient,
  eventBelongsToClientId,
  isAnonymizedRecord,
  isArchivedClient,
  linkedRecordsForClient,
  sameId,
} from "./contactPrivacy.js";

const OPEN_EVENT = new Set(["Inquiry", "Pending", "Lead", "Confirmed", ""]);
const SIGNED_CONTRACT = new Set(["Signed"]);
const PAID_INVOICE = new Set(["Paid"]);
const CLOSED_RENTAL = new Set(["Returned", "Cancelled", "Completed"]);

export const IMPORT_FIELDS = [
  { id: "skip", label: "Skip" },
  { id: "name", label: "Full name" },
  { id: "firstName", label: "First name" },
  { id: "lastName", label: "Last name" },
  { id: "email", label: "Email" },
  { id: "phone", label: "Phone" },
  { id: "business", label: "Organization" },
  { id: "notes", label: "Notes" },
  { id: "role", label: "Role" },
];

const normEmail = (value) => String(value || "").trim().toLowerCase();
const digits = (value) => String(value || "").replace(/\D+/g, "");
const last10 = (value) => {
  const d = digits(value);
  return d.length > 10 ? d.slice(-10) : d;
};

export function phoneKey(value) {
  const d = last10(value);
  return d.length >= 7 ? d : "";
}

export function namesSimilar(a, b) {
  const left = String(a || "").trim().toLowerCase().replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ");
  const right = String(b || "").trim().toLowerCase().replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ");
  if (!left || !right) return false;
  if (left === right) return true;
  const lt = left.split(" ");
  const rt = right.split(" ");
  if (lt.length >= 2 && rt.length >= 2 && lt[0] === rt[rt.length - 1] && lt[lt.length - 1] === rt[0]) return true;
  if (Math.abs(left.length - right.length) > 2) return false;
  return levenshtein(left, right) <= (Math.max(left.length, right.length) >= 8 ? 2 : 1);
}

function levenshtein(a, b) {
  const rows = a.length + 1;
  const cols = b.length + 1;
  const grid = Array.from({ length: rows }, () => new Array(cols).fill(0));
  for (let i = 0; i < rows; i += 1) grid[i][0] = i;
  for (let j = 0; j < cols; j += 1) grid[0][j] = j;
  for (let i = 1; i < rows; i += 1) {
    for (let j = 1; j < cols; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      grid[i][j] = Math.min(grid[i - 1][j] + 1, grid[i][j - 1] + 1, grid[i - 1][j - 1] + cost);
    }
  }
  return grid[a.length][b.length];
}

export function clientBusinessIds(client, fallback = DJ_RAY_BUSINESS_ID) {
  if (!client || typeof client !== "object") return [fallback];
  const fromList = Array.isArray(client.businessIds)
    ? client.businessIds.map((id) => String(id || "").trim()).filter(Boolean)
    : [];
  if (fromList.length) return [...new Set(fromList)];
  return [recordBusinessId(client, fallback)];
}

export function stampClientBusinesses(client, fallback = DJ_RAY_BUSINESS_ID) {
  if (!client || typeof client !== "object") return client;
  const ids = clientBusinessIds(client, fallback);
  const primary = client.businessId && ids.includes(String(client.businessId))
    ? String(client.businessId)
    : ids[0];
  if (
    client.businessId === primary
    && Array.isArray(client.businessIds)
    && client.businessIds.length === ids.length
    && ids.every((id, i) => String(client.businessIds[i]) === id)
  ) {
    return client;
  }
  return { ...client, businessId: primary, businessIds: ids };
}

export function addClientBusiness(client, businessId) {
  const id = String(businessId || "").trim();
  const stamped = stampClientBusinesses(client);
  if (!id) return stamped;
  const ids = clientBusinessIds(stamped);
  if (ids.includes(id)) return stamped;
  return { ...stamped, businessIds: [...ids, id] };
}

export function clientMatchesBusiness(client, activeId, fallback = DJ_RAY_BUSINESS_ID) {
  if (isAllBusinesses(activeId)) return true;
  return clientBusinessIds(client, fallback).includes(String(activeId));
}

export function filterClientsByBusiness(list, activeId, fallback = DJ_RAY_BUSINESS_ID) {
  const rows = Array.isArray(list) ? list : [];
  if (isAllBusinesses(activeId) || !activeId || activeId === ALL_BUSINESSES_ID) return rows;
  return rows.filter((row) => clientMatchesBusiness(row, activeId, fallback));
}

export function clientBusinessLabel(client, businesses = []) {
  const ids = clientBusinessIds(client);
  const names = ids.map((id) => (businesses || []).find((b) => String(b.id) === String(id))?.name).filter(Boolean);
  if (names.length >= 2) return "Both businesses";
  return names[0] || "";
}

export function suggestClientsForPerson(person, clients = []) {
  const email = normEmail(person?.email);
  const phone = phoneKey(person?.phone);
  const name = String(person?.name || `${person?.firstName || ""} ${person?.lastName || ""}`).trim();
  const active = (clients || []).filter((c) => c && !isArchivedClient(c) && !isAnonymizedRecord(c));
  const scored = [];
  for (const client of active) {
    const reasons = [];
    if (email && normEmail(client.email) === email) reasons.push("email");
    if (phone && phoneKey(client.phone) === phone) reasons.push("phone");
    if (name && namesSimilar(name, clientDisplayName(client))) reasons.push("name");
    if (!reasons.length) continue;
    scored.push({ client, reasons, score: (reasons.includes("email") ? 4 : 0) + (reasons.includes("phone") ? 3 : 0) + (reasons.includes("name") ? 1 : 0) });
  }
  scored.sort((a, b) => b.score - a.score);
  const uniqueEmail = email ? scored.filter((row) => row.reasons.includes("email")) : [];
  return {
    suggestions: scored.map((row) => row.client),
    ranked: scored,
    uniqueEmailMatch: uniqueEmail.length === 1 ? uniqueEmail[0].client : null,
    person: { name, email: person?.email || "", phone: person?.phone || "" },
  };
}

export function newClientFromPerson(person, businessId) {
  const name = String(person?.name || `${person?.firstName || ""} ${person?.lastName || ""}`).trim();
  const parts = name.split(/\s+/).filter(Boolean);
  const firstName = person?.firstName || parts[0] || "";
  const lastName = person?.lastName || parts.slice(1).join(" ");
  return stampClientBusinesses({
    id: person?.id || Date.now(),
    name: name || "Client",
    firstName,
    lastName,
    email: String(person?.email || "").trim(),
    phone: String(person?.phone || "").trim(),
    role: person?.role || "Host",
    status: "Active",
    notes: person?.notes || "",
    business: person?.business || "",
    businessId: businessId || DJ_RAY_BUSINESS_ID,
    businessIds: [businessId || DJ_RAY_BUSINESS_ID],
    createdAt: new Date().toISOString(),
    source: person?.source || "",
  }, businessId || DJ_RAY_BUSINESS_ID);
}

export function linkRecordToClient(record, client) {
  if (!record || !client) return record;
  return { ...record, clientId: client.id };
}

function todayYmd(now = new Date()) {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function ymdOf(value) {
  const s = String(value || "").trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  const d = new Date(s);
  if (Number.isNaN(d.getTime())) return "";
  return todayYmd(d);
}

export function isUpcomingEvent(event, today = todayYmd()) {
  if (!event) return false;
  const status = event.status || "";
  if (status === "Cancelled" || status === "Completed") return false;
  const date = ymdOf(event.date);
  if (date && date < today) return false;
  return OPEN_EVENT.has(status) || !status || status === "Confirmed";
}

export function isOpenRental(rental, today = todayYmd()) {
  if (!rental) return false;
  if (CLOSED_RENTAL.has(rental.status)) return false;
  const end = ymdOf(rental.endDate || rental.startDate);
  if (end && end < today) return false;
  return true;
}

export function isUnsignedContract(contract) {
  if (!contract) return false;
  if (SIGNED_CONTRACT.has(contract.status) || contract.signed) return false;
  if (contract.status === "Cancelled") return false;
  return true;
}

export function isUnpaidInvoice(invoice) {
  if (!invoice) return false;
  if (PAID_INVOICE.has(invoice.status)) return false;
  if (invoice.status === "Void" || invoice.status === "Draft") return false;
  return true;
}

export function rentalBelongsToClient(rental, client) {
  if (!rental || !client) return false;
  if (client.id != null && rental.clientId != null) return sameId(rental.clientId, client.id);
  const email = normEmail(client.email);
  const name = clientDisplayName(client).toLowerCase();
  if (email && normEmail(rental.email) === email) return true;
  return !!(name && String(rental.client || "").trim().toLowerCase() === name);
}

export function meetingBelongsToClient(meeting, client) {
  if (!meeting || !client) return false;
  if (client.id != null && meeting.clientId != null) return sameId(meeting.clientId, client.id);
  const email = normEmail(client.email);
  const name = clientDisplayName(client).toLowerCase();
  if (email && normEmail(meeting.clientEmail) === email) return true;
  return !!(name && String(meeting.clientName || "").trim().toLowerCase() === name);
}

export function invoiceBelongsToClient(invoice, client) {
  if (!invoice || !client) return false;
  if (client.id != null && invoice.clientId != null) return sameId(invoice.clientId, client.id);
  const name = clientDisplayName(client).toLowerCase();
  return !!(name && String(invoice.client || "").trim().toLowerCase() === name);
}

export function collectLinkedForClient(client, store = {}) {
  const base = linkedRecordsForClient(client, store);
  return {
    ...base,
    meetings: (store.meetings || []).filter((m) => meetingBelongsToClient(m, client)),
    rentals: (store.rentals || []).filter((r) => rentalBelongsToClient(r, client) || base.rentals.some((x) => sameId(x.id, r.id))),
  };
}

export function openRecordsForClientEdit(client, store = {}, today = todayYmd()) {
  const linked = collectLinkedForClient(client, store);
  return {
    events: linked.events.filter((ev) => isUpcomingEvent(ev, today)),
    rentals: linked.rentals.filter((r) => isOpenRental(r, today)),
    contracts: linked.contracts.filter(isUnsignedContract),
    invoices: linked.invoices.filter(isUnpaidInvoice),
    meetings: linked.meetings.filter((m) => {
      const date = ymdOf(m.date);
      return (!date || date >= today) && m.status !== "cancelled" && m.status !== "canceled";
    }),
  };
}

function patchContactSnapshot(row, next, { nameKeys = ["client", "clientName"], emailKeys = ["email", "clientEmail"], phoneKeys = ["phone", "clientPhone"] } = {}) {
  const out = { ...row };
  if (next.name) {
    nameKeys.forEach((key) => {
      if (key in out || key === "client" || key === "clientName") out[key] = next.name;
    });
  }
  if (next.email != null) {
    emailKeys.forEach((key) => {
      if (key in out || key === "email" || key === "clientEmail") out[key] = next.email;
    });
  }
  if (next.phone != null) {
    phoneKeys.forEach((key) => {
      if (key in out || key === "phone" || key === "clientPhone") out[key] = next.phone;
    });
  }
  if (Array.isArray(out.contacts) && out.contacts.length) {
    const [first, ...rest] = String(next.name || "").split(" ");
    out.contacts = out.contacts.map((c, i) => (i === 0 ? {
      ...c,
      first: first || c.first,
      last: rest.join(" ") || c.last,
      email: next.email != null ? next.email : c.email,
      phone: next.phone != null ? next.phone : c.phone,
    } : c));
  }
  return out;
}

export function applyClientContactEdits(client, previous, store = {}, today = todayYmd()) {
  const next = {
    name: clientDisplayName(client),
    email: client?.email || "",
    phone: client?.phone || "",
  };
  const open = openRecordsForClientEdit(previous || client, store, today);
  const eventIds = new Set(open.events.map((e) => String(e.id)));
  const rentalIds = new Set(open.rentals.map((r) => String(r.id)));
  const contractIds = new Set(open.contracts.map((c) => String(c.id)));
  const invoiceIds = new Set(open.invoices.map((i) => String(i.id)));
  const meetingIds = new Set(open.meetings.map((m) => String(m.id)));

  return {
    events: (store.events || []).map((ev) => (eventIds.has(String(ev.id)) ? { ...patchContactSnapshot(ev, next), clientId: client.id } : ev)),
    rentals: (store.rentals || []).map((r) => (rentalIds.has(String(r.id)) ? { ...patchContactSnapshot(r, next), clientId: client.id } : r)),
    contracts: (store.contracts || []).map((c) => (contractIds.has(String(c.id)) ? { ...patchContactSnapshot(c, next, { nameKeys: ["client", "clientName"], emailKeys: ["email", "clientEmail"], phoneKeys: ["phone", "clientPhone"] }), clientId: client.id } : c)),
    invoices: (store.invoices || []).map((inv) => (invoiceIds.has(String(inv.id)) ? { ...patchContactSnapshot(inv, next, { nameKeys: ["client", "clientName"], emailKeys: ["email", "clientEmail"], phoneKeys: ["phone", "clientPhone"] }), clientId: client.id } : inv)),
    meetings: (store.meetings || []).map((m) => (meetingIds.has(String(m.id)) ? {
      ...m,
      clientId: client.id,
      clientName: next.name || m.clientName,
      clientEmail: next.email,
      clientPhone: next.phone,
    } : m)),
    preview: open,
  };
}

export function clientContactChanged(before, after) {
  if (!before || !after) return false;
  return clientDisplayName(before) !== clientDisplayName(after)
    || normEmail(before.email) !== normEmail(after.email)
    || phoneKey(before.phone) !== phoneKey(after.phone)
    || String(before.phone || "") !== String(after.phone || "");
}

export function liveClientForRecord(record, clients = []) {
  if (!record) return null;
  if (record.clientId != null) {
    const byId = (clients || []).find((c) => sameId(c.id, record.clientId));
    if (byId) return byId;
  }
  return null;
}

export function liveEmailForOpenRecord(record, clients = [], { kind = "event", today = todayYmd() } = {}) {
  const client = liveClientForRecord(record, clients);
  const open = kind === "invoice" ? isUnpaidInvoice(record)
    : kind === "rental" ? isOpenRental(record, today)
      : kind === "contract" ? isUnsignedContract(record)
        : kind === "meeting" ? true
          : isUpcomingEvent(record, today);
  if (open && client?.email) return String(client.email).trim();
  return String(record?.clientEmail || record?.email || "").trim();
}

function timelineDate(value) {
  const ymd = ymdOf(value);
  if (ymd) return ymd;
  const raw = String(value || "");
  const parsed = new Date(raw);
  if (!Number.isNaN(parsed.getTime())) return parsed.toISOString();
  return "";
}

export function buildClientTimeline(client, store = {}, businesses = []) {
  const linked = collectLinkedForClient(client, store);
  const items = [];
  const push = (row) => {
    if (!row) return;
    items.push(row);
  };

  linked.events.forEach((ev) => {
    push({
      id: `event-${ev.id}`,
      kind: "event",
      title: ev.name || ev.client || "Event",
      detail: [ev.status, ev.venue].filter(Boolean).join(" · "),
      date: timelineDate(ev.date),
      businessId: ev.businessId || DJ_RAY_BUSINESS_ID,
      record: ev,
    });
    (ev.portalMessages || []).forEach((msg) => {
      push({
        id: `msg-event-${ev.id}-${msg.id || msg.createdAt}`,
        kind: "message",
        title: msg.sender === "client" ? "Client message" : "Your message",
        detail: String(msg.text || "").slice(0, 140),
        date: timelineDate(msg.createdAt || msg.at),
        businessId: ev.businessId || DJ_RAY_BUSINESS_ID,
        record: ev,
      });
    });
  });

  linked.rentals.forEach((rental) => {
    push({
      id: `rental-${rental.id}`,
      kind: "rental",
      title: rental.eventName || rental.name || "Rental",
      detail: [rental.status, rental.venue].filter(Boolean).join(" · "),
      date: timelineDate(rental.startDate),
      businessId: rental.businessId || RENTALS_BUSINESS_ID,
      record: rental,
    });
    (rental.portalMessages || []).forEach((msg) => {
      push({
        id: `msg-rental-${rental.id}-${msg.id || msg.createdAt}`,
        kind: "message",
        title: msg.sender === "client" ? "Client message" : "Your message",
        detail: String(msg.text || "").slice(0, 140),
        date: timelineDate(msg.createdAt || msg.at),
        businessId: rental.businessId || RENTALS_BUSINESS_ID,
        record: rental,
      });
    });
    ["checkout", "checkin"].forEach((kind) => {
      const handoff = rental?.handoffs?.[kind];
      if (!handoff) return;
      push({
        id: `handoff-${rental.id}-${kind}`,
        kind: "handoff",
        title: kind === "checkout" ? "Rental checkout" : "Rental return",
        detail: handoff.signature?.signerName ? `Signed by ${handoff.signature.signerName}` : (handoff.savedAt ? "Saved" : "Started"),
        date: timelineDate(handoff.signature?.signedAt || handoff.savedAt),
        businessId: rental.businessId || RENTALS_BUSINESS_ID,
        record: rental,
      });
    });
  });

  linked.meetings.forEach((meeting) => {
    push({
      id: `meeting-${meeting.id}`,
      kind: "meeting",
      title: meeting.meetingTypeTitle || meeting.title || "Meeting",
      detail: [meeting.status, meeting.startTime].filter(Boolean).join(" · "),
      date: timelineDate(meeting.date),
      businessId: meeting.businessId || DJ_RAY_BUSINESS_ID,
      record: meeting,
    });
  });

  linked.invoices.forEach((inv) => {
    push({
      id: `invoice-${inv.id}`,
      kind: "invoice",
      title: inv.event ? `Invoice — ${inv.event}` : `Invoice #${inv.id}`,
      detail: [inv.status, inv.amount != null ? `$${Number(inv.amount) || 0}` : ""].filter(Boolean).join(" · "),
      date: timelineDate(inv.eventDate || inv.issued || inv.due),
      businessId: inv.businessId || DJ_RAY_BUSINESS_ID,
      record: inv,
    });
  });

  linked.contracts.forEach((contract) => {
    push({
      id: `contract-${contract.id}`,
      kind: "contract",
      title: contract.name || contract.event || "Contract",
      detail: contract.status || "",
      date: timelineDate(contract.eventDate || contract.date || contract.sent),
      businessId: contract.businessId || DJ_RAY_BUSINESS_ID,
      record: contract,
    });
  });

  const email = normEmail(client?.email);
  (store.emailSendLog || []).forEach((row, idx) => {
    const to = normEmail(row?.to);
    const matchesId = client?.id != null && row?.clientId != null && sameId(row.clientId, client.id);
    if (!matchesId && !(email && to === email)) return;
    push({
      id: `email-${row.id || idx}`,
      kind: "message",
      title: row.subject || "Email",
      detail: row.to || "",
      date: timelineDate(row.at || row.sentAt || row.time),
      businessId: row.businessId || clientBusinessIds(client)[0],
      record: row,
    });
  });

  items.sort((a, b) => String(b.date || "").localeCompare(String(a.date || "")));
  return items.map((item) => {
    const biz = (businesses || []).find((b) => String(b.id) === String(item.businessId));
    return {
      ...item,
      businessName: biz?.name || (item.businessId === RENTALS_BUSINESS_ID ? "Rentals & Productions" : "DJ Ray Events"),
      color: biz?.brandColor || (item.businessId === RENTALS_BUSINESS_ID ? "#2563EB" : "#6C4DF6"),
    };
  });
}

export function findDuplicateClientGroups(clients = []) {
  const active = (clients || []).filter((c) => c && !isArchivedClient(c) && !isAnonymizedRecord(c));
  const parent = active.map((_, i) => i);
  const find = (i) => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  const union = (a, b) => {
    const pa = find(a);
    const pb = find(b);
    if (pa !== pb) parent[pb] = pa;
  };
  for (let i = 0; i < active.length; i += 1) {
    for (let j = i + 1; j < active.length; j += 1) {
      const a = active[i];
      const b = active[j];
      const emailMatch = normEmail(a.email) && normEmail(a.email) === normEmail(b.email);
      const phoneMatch = phoneKey(a.phone) && phoneKey(a.phone) === phoneKey(b.phone);
      const nameMatch = namesSimilar(clientDisplayName(a), clientDisplayName(b));
      if (emailMatch || phoneMatch || nameMatch) union(i, j);
    }
  }
  const groups = new Map();
  active.forEach((client, i) => {
    const root = find(i);
    if (!groups.has(root)) groups.set(root, []);
    groups.get(root).push(client);
  });
  return [...groups.values()].filter((g) => g.length > 1);
}

function relinkList(list, fromIds, survivor, patcher) {
  const ids = new Set((fromIds || []).map((id) => String(id)));
  return (list || []).map((row) => {
    if (!row) return row;
    const linked = row.clientId != null && ids.has(String(row.clientId));
    if (!linked && typeof patcher === "function" && patcher(row)) {
      return { ...row, clientId: survivor.id };
    }
    if (!linked) return row;
    return { ...row, clientId: survivor.id };
  });
}

export function mergeClients({ survivor, absorbed = [], store = {} } = {}) {
  if (!survivor) return store;
  const keep = stampClientBusinesses(survivor);
  const others = (absorbed || []).filter((c) => c && !sameId(c.id, keep.id));
  const fromIds = others.map((c) => c.id);
  let merged = { ...keep };
  others.forEach((other) => {
    clientBusinessIds(other).forEach((id) => {
      merged = addClientBusiness(merged, id);
    });
    if (!merged.email && other.email) merged.email = other.email;
    if (!merged.phone && other.phone) merged.phone = other.phone;
    if (!merged.notes && other.notes) merged.notes = other.notes;
    if (other.emailOptOut) merged.emailOptOut = true;
    if (other.textOptOut) merged.textOptOut = true;
    if (other.favorite) merged.favorite = true;
  });

  const matchAbsorbed = (row, kind) => others.some((client) => {
    if (kind === "event") return eventBelongsToClientId(row, client);
    if (kind === "rental") return rentalBelongsToClient(row, client);
    if (kind === "meeting") return meetingBelongsToClient(row, client);
    if (kind === "contract") return contractBelongsToClient(row, client);
    if (kind === "invoice") return invoiceBelongsToClient(row, client);
    if (kind === "lead") {
      const email = normEmail(client.email);
      const name = clientDisplayName(client).toLowerCase();
      return (email && normEmail(row.email) === email) || (name && String(row.name || "").trim().toLowerCase() === name);
    }
    return false;
  });

  const clients = (store.clients || [])
    .filter((c) => !fromIds.some((id) => sameId(id, c.id)))
    .map((c) => (sameId(c.id, keep.id) ? merged : c));

  return {
    ...store,
    clients,
    events: relinkList(store.events, fromIds, merged, (row) => matchAbsorbed(row, "event")),
    rentals: relinkList(store.rentals, fromIds, merged, (row) => matchAbsorbed(row, "rental")),
    invoices: relinkList(store.invoices, fromIds, merged, (row) => matchAbsorbed(row, "invoice")),
    contracts: relinkList(store.contracts, fromIds, merged, (row) => matchAbsorbed(row, "contract")),
    meetings: relinkList(store.meetings, fromIds, merged, (row) => matchAbsorbed(row, "meeting")),
    leads: (store.leads || []).map((lead) => (
      matchAbsorbed(lead, "lead") || (lead.clientId != null && fromIds.some((id) => sameId(id, lead.clientId)))
        ? { ...lead, clientId: merged.id }
        : lead
    )),
    survivor: merged,
    absorbedIds: fromIds,
  };
}

export function mergePreview(survivor, absorbed, store) {
  const result = mergeClients({ survivor, absorbed, store });
  const before = collectLinkedForClient(survivor, store);
  const after = collectLinkedForClient(result.survivor, result);
  return {
    survivor: result.survivor,
    absorbed,
    relinked: {
      events: after.events.length - before.events.length,
      rentals: after.rentals.length - before.rentals.length,
      invoices: after.invoices.length - before.invoices.length,
      contracts: after.contracts.length - before.contracts.length,
      meetings: after.meetings.length - before.meetings.length,
    },
    after,
  };
}

function csvEscape(value) {
  const s = String(value ?? "");
  if (/[",\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

export function parseCsv(text) {
  const raw = String(text || "").replace(/^\uFEFF/, "");
  const rows = [];
  let row = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < raw.length; i += 1) {
    const ch = raw[i];
    if (quoted) {
      if (ch === '"') {
        if (raw[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else quoted = false;
      } else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") {
      row.push(cell);
      cell = "";
    } else if (ch === "\n") {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else if (ch !== "\r") cell += ch;
  }
  if (cell || row.length) {
    row.push(cell);
    rows.push(row);
  }
  const filtered = rows.filter((r) => r.some((c) => String(c).trim()));
  if (!filtered.length) return { headers: [], rows: [] };
  const headers = filtered[0].map((h) => String(h || "").trim());
  return {
    headers,
    rows: filtered.slice(1).map((cols) => {
      const obj = {};
      headers.forEach((h, i) => { obj[h] = cols[i] != null ? String(cols[i]).trim() : ""; });
      return obj;
    }),
  };
}

export function guessCsvMapping(headers = []) {
  const mapping = {};
  (headers || []).forEach((header) => {
    const h = String(header || "").trim().toLowerCase();
    if (/^(full[_\s-]?name|name|client)$/.test(h)) mapping[header] = "name";
    else if (/first/.test(h)) mapping[header] = "firstName";
    else if (/last|surname/.test(h)) mapping[header] = "lastName";
    else if (/e-?mail/.test(h)) mapping[header] = "email";
    else if (/phone|mobile|cell|tel/.test(h)) mapping[header] = "phone";
    else if (/org|company|business/.test(h)) mapping[header] = "business";
    else if (/note|comment/.test(h)) mapping[header] = "notes";
    else if (/role|type/.test(h)) mapping[header] = "role";
    else mapping[header] = "skip";
  });
  return mapping;
}

export function applyCsvMapping(rows, mapping) {
  return (rows || []).map((row) => {
    const out = { firstName: "", lastName: "", name: "", email: "", phone: "", business: "", notes: "", role: "" };
    Object.entries(mapping || {}).forEach(([header, field]) => {
      if (!field || field === "skip") return;
      out[field] = String(row[header] || "").trim();
    });
    if (!out.name) out.name = `${out.firstName} ${out.lastName}`.trim();
    if (!out.firstName && out.name) {
      const parts = out.name.split(/\s+/);
      out.firstName = parts[0] || "";
      out.lastName = parts.slice(1).join(" ");
    }
    return out;
  }).filter((row) => row.name || row.email || row.phone);
}

function unfoldVcard(text) {
  return String(text || "").replace(/\r\n/g, "\n").replace(/\n[ \t]/g, "");
}

export function parseVcard(text) {
  const unfolded = unfoldVcard(text);
  const cards = unfolded.split(/BEGIN:VCARD/i).slice(1);
  return cards.map((block) => {
    const lines = block.split("\n");
    const person = { name: "", firstName: "", lastName: "", email: "", phone: "", business: "", notes: "" };
    lines.forEach((line) => {
      const idx = line.indexOf(":");
      if (idx === -1) return;
      const left = line.slice(0, idx);
      const value = line.slice(idx + 1).trim();
      const key = left.split(";")[0].toUpperCase();
      if (key === "FN") person.name = value;
      else if (key === "N") {
        const [last, first] = value.split(";");
        person.lastName = (last || "").trim();
        person.firstName = (first || "").trim();
      } else if (key === "EMAIL" && !person.email) person.email = value;
      else if (key === "TEL" && !person.phone) person.phone = value;
      else if (key === "ORG" && !person.business) person.business = value.split(";")[0];
      else if (key === "NOTE" && !person.notes) person.notes = value.replace(/\\n/g, "\n");
    });
    if (!person.name) person.name = `${person.firstName} ${person.lastName}`.trim();
    return person;
  }).filter((row) => row.name || row.email || row.phone);
}

export function previewImportRows(people, clients = []) {
  return (people || []).map((person, index) => {
    const suggestion = suggestClientsForPerson(person, clients);
    return {
      index,
      person,
      duplicate: suggestion.suggestions[0] || null,
      reasons: suggestion.ranked[0]?.reasons || [],
    };
  });
}

export function importClientsFromPreview(previewRows, { clients = [], businessIds = [DJ_RAY_BUSINESS_ID], skipDuplicates = true } = {}) {
  const next = [...(clients || [])];
  const created = [];
  (previewRows || []).forEach((row) => {
    if (skipDuplicates && row.duplicate) return;
    const ids = (businessIds || []).filter(Boolean);
    const client = newClientFromPerson(row.person, ids[0] || DJ_RAY_BUSINESS_ID);
    client.businessIds = ids.length ? ids : [DJ_RAY_BUSINESS_ID];
    client.id = Date.now() + created.length + Math.floor(Math.random() * 1000);
    next.unshift(client);
    created.push(client);
  });
  return { clients: next, created };
}

function stripHeavy(value) {
  if (Array.isArray(value)) return value.map(stripHeavy);
  if (!value || typeof value !== "object") return value;
  const out = {};
  Object.entries(value).forEach(([key, val]) => {
    if (/photo|image|signatureData|dataUrl/i.test(key) && typeof val === "string" && val.length > 200) {
      out[key] = "[omitted]";
    } else out[key] = stripHeavy(val);
  });
  return out;
}

export function exportClientBundle(client, store = {}) {
  const linked = collectLinkedForClient(client, store);
  const timeline = buildClientTimeline(client, store);
  return {
    exportedAt: new Date().toISOString(),
    client: stripHeavy(client),
    events: stripHeavy(linked.events),
    rentals: stripHeavy(linked.rentals),
    invoices: stripHeavy(linked.invoices),
    contracts: stripHeavy(linked.contracts),
    leads: stripHeavy(linked.leads),
    meetings: stripHeavy(linked.meetings),
    timeline: timeline.map(({ record, ...rest }) => rest),
  };
}

export function exportClientJson(client, store) {
  return JSON.stringify(exportClientBundle(client, store), null, 2);
}

export function exportClientCsv(client, store) {
  const bundle = exportClientBundle(client, store);
  const lines = [["section", "id", "title", "status", "date", "email", "phone", "businessId"].map(csvEscape).join(",")];
  const add = (section, row, title, status, date) => {
    lines.push([
      section,
      row?.id ?? "",
      title || "",
      status || "",
      date || "",
      row?.email || row?.clientEmail || "",
      row?.phone || row?.clientPhone || "",
      row?.businessId || "",
    ].map(csvEscape).join(","));
  };
  add("client", bundle.client, clientDisplayName(bundle.client), bundle.client?.status, bundle.client?.createdAt);
  bundle.events.forEach((ev) => add("event", ev, ev.name, ev.status, ev.date));
  bundle.rentals.forEach((r) => add("rental", r, r.eventName || r.name, r.status, r.startDate));
  bundle.invoices.forEach((inv) => add("invoice", inv, inv.event || inv.id, inv.status, inv.issued));
  bundle.contracts.forEach((c) => add("contract", c, c.name || c.event, c.status, c.date || c.sent));
  bundle.meetings.forEach((m) => add("meeting", m, m.title || m.meetingTypeTitle, m.status, m.date));
  bundle.leads.forEach((l) => add("lead", l, l.name, l.stage || l.status, l.date));
  return lines.join("\n");
}

export function anonymizeClientForPrivacyRequest(client, store = {}) {
  const scrubbed = anonymizeLinkedRecords(client, store);
  const meetings = (store.meetings || []).map((meeting) => {
    if (!meetingBelongsToClient(meeting, client)) return meeting;
    return {
      ...meeting,
      clientName: ANON_NAME,
      clientEmail: ANON_EMAIL,
      clientPhone: ANON_PHONE,
      anonymized: true,
      clientAnonymized: true,
      emailOptOut: true,
    };
  });
  const nextClient = {
    ...client,
    name: ANON_NAME,
    firstName: "",
    lastName: "",
    email: ANON_EMAIL,
    phone: ANON_PHONE,
    notes: "",
    homeAddress: "",
    businessAddress: "",
    address: "",
    archived: true,
    status: "Archived",
    anonymized: true,
    clientAnonymized: true,
    emailOptOut: true,
    textOptOut: true,
    anonymizedAt: new Date().toISOString(),
    privacyRequest: true,
  };
  return {
    ...scrubbed,
    meetings,
    client: nextClient,
    note: "Paid invoices and signed contracts keep the required name. Email and phone are removed, and messages to this client stop.",
  };
}

export function downloadTextFile(filename, text, mime = "text/plain") {
  const blob = new Blob([text], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function unlinkedMeetings(meetings = []) {
  return (meetings || []).filter((m) => m && m.clientId == null && (m.clientName || m.clientEmail || m.clientPhone));
}
