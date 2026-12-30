/** Contact opt-out, consent, archive, and anonymize helpers. Back-compat: missing fields mean opted in / active. */

export const PRIVACY_POLICY_VERSION = "2026-12-25";
export const PRIVACY_POLICY_HREF = "/privacy";
export const PRIVACY_POLICY_LABEL = "Cue-Point Privacy Policy (updated December 25, 2026)";

export const ANON_NAME = "Deleted client";
export const ANON_EMAIL = "";
export const ANON_PHONE = "";

const normEmail = (value) => String(value || "").trim().toLowerCase();
const digits = (value) => String(value || "").replace(/\D+/g, "");

export function isArchivedClient(client) {
  return !!(client && (client.archived === true || client.status === "Archived"));
}

export function isAnonymizedRecord(record) {
  return !!(record && (record.anonymized === true || record.clientAnonymized === true));
}

export function emailOptedOut(record) {
  if (!record || typeof record !== "object") return false;
  if (record.emailOptOut === true) return true;
  if (record.contactPrefs?.emailOptOut === true) return true;
  return false;
}

export function textOptedOut(record) {
  if (!record || typeof record !== "object") return false;
  if (record.textOptOut === true) return true;
  if (record.contactPrefs?.textOptOut === true) return true;
  return false;
}

export function optOutStamp({ channel = "email", source = "owner", at } = {}) {
  const when = at || new Date().toISOString();
  if (channel === "text") {
    return { textOptOut: true, textOptOutAt: when, textOptOutSource: source };
  }
  return { emailOptOut: true, emailOptOutAt: when, emailOptOutSource: source };
}

export function clearOptOutStamp(channel = "email") {
  if (channel === "text") {
    return { textOptOut: false, textOptOutAt: null, textOptOutSource: null };
  }
  return { emailOptOut: false, emailOptOutAt: null, emailOptOutSource: null };
}

export function recordMatchesEmail(record, email) {
  const target = normEmail(email);
  if (!target || !record) return false;
  const emails = [
    record.email,
    record.clientEmail,
    ...(Array.isArray(record.contacts) ? record.contacts.map((c) => c?.email) : []),
  ];
  return emails.some((e) => normEmail(e) === target);
}

export function findRecordsByEmail({ email, clients = [], leads = [], events = [], rentals = [] } = {}) {
  const target = normEmail(email);
  if (!target) return { clients: [], leads: [], events: [], rentals: [] };
  return {
    clients: (clients || []).filter((c) => recordMatchesEmail(c, target)),
    leads: (leads || []).filter((l) => recordMatchesEmail(l, target)),
    events: (events || []).filter((e) => recordMatchesEmail(e, target)),
    rentals: (rentals || []).filter((r) => recordMatchesEmail(r, target)),
  };
}

export function isEmailOptedOutInStore(email, store = {}) {
  const target = normEmail(email);
  if (!target) return false;
  const lists = [store.clients, store.leads, store.events, store.rentals, store.staff];
  for (const list of lists) {
    for (const row of list || []) {
      if (emailOptedOut(row) && recordMatchesEmail(row, target)) return true;
      for (const contact of row?.contacts || []) {
        if (emailOptedOut(contact) && normEmail(contact.email) === target) return true;
      }
    }
  }
  return false;
}

export function optedOutNote(nameOrEmail) {
  const who = String(nameOrEmail || "This contact").trim() || "This contact";
  return `${who} opted out of email. CuePoint will not send them messages.`;
}

export function isStopOrUnsubscribeReply(text) {
  const body = String(text || "").trim();
  if (!body) return false;
  const first = body.split(/\r?\n/)[0].trim();
  if (/^(stop|stopall)\b/i.test(first)) return true;
  if (/^(please\s+)?unsubscribe\b/i.test(first)) return true;
  if (/\bunsubscribe\b/i.test(body) && body.length <= 240) return true;
  if (/^(opt[\s-]?out|remove me)\b/i.test(first)) return true;
  return false;
}

export function applyEmailOptOutToStore(store, email, source = "reply_stop") {
  const stamp = optOutStamp({ channel: "email", source });
  const target = normEmail(email);
  const patchList = (list) => (list || []).map((row) => {
    if (!row) return row;
    let next = row;
    if (recordMatchesEmail(row, target) && !emailOptedOut(row)) {
      next = { ...next, ...stamp };
    }
    if (Array.isArray(row.contacts)) {
      const contacts = row.contacts.map((c) => (
        normEmail(c?.email) === target && !emailOptedOut(c) ? { ...c, ...stamp } : c
      ));
      if (contacts !== row.contacts) next = { ...next, contacts };
    }
    return next;
  });
  return {
    ...store,
    clients: patchList(store.clients),
    leads: patchList(store.leads),
    events: patchList(store.events),
    rentals: patchList(store.rentals),
  };
}

export function bookingConsentRecord({ accepted, at } = {}) {
  if (!accepted) return null;
  return {
    privacyAccepted: true,
    privacyAcceptedAt: at || new Date().toISOString(),
    privacyPolicyVersion: PRIVACY_POLICY_VERSION,
    privacyPolicyHref: PRIVACY_POLICY_HREF,
    privacyPolicyLabel: PRIVACY_POLICY_LABEL,
  };
}

export function clientDisplayName(client) {
  if (!client) return "";
  return String(client.name || `${client.firstName || ""} ${client.lastName || ""}`.trim() || "").trim();
}

export function sameId(a, b) {
  if (a == null || b == null || a === "" || b === "") return false;
  return String(a) === String(b);
}

export function leadMatchesId(lead, id) {
  if (!lead || id == null || id === "") return false;
  if (lead.id != null) return sameId(lead.id, id);
  return String(lead.name || "") === String(id);
}

export function findLeadById(leads, id) {
  return (leads || []).find((lead) => leadMatchesId(lead, id)) || null;
}

export function contractBelongsToClient(contract, client) {
  if (!contract || !client) return false;
  if (client.id != null && contract.clientId != null) return sameId(contract.clientId, client.id);
  const cname = clientDisplayName(client).toLowerCase();
  if (!cname) return false;
  return String(contract.client || "").trim().toLowerCase() === cname;
}

export function eventBelongsToClientId(event, client) {
  if (!event || !client) return false;
  if (client.id != null && event.clientId != null) return sameId(event.clientId, client.id);
  const cname = clientDisplayName(client).toLowerCase();
  const cemail = normEmail(client.email);
  if (cname && String(event.client || "").trim().toLowerCase() === cname) return true;
  return (event.contacts || []).some((x) => {
    const contactName = `${x.first || ""} ${x.last || ""}`.trim().toLowerCase();
    const contactEmail = normEmail(x.email);
    return (cname && contactName === cname) || (cemail && contactEmail === cemail);
  });
}

export function resolveClientForLead(clients, lead) {
  const list = clients || [];
  const email = normEmail(lead?.email);
  if (email) {
    const byEmail = list.filter((c) => !isArchivedClient(c) && normEmail(c.email) === email);
    if (byEmail.length === 1) return { match: byEmail[0], suggestions: [], reason: "email" };
    if (byEmail.length > 1) return { match: null, suggestions: byEmail, reason: "email-ambiguous" };
  }
  const name = String(lead?.name || "").trim().toLowerCase();
  if (!name) return { match: null, suggestions: [], reason: "none" };
  const byName = list.filter((c) => !isArchivedClient(c) && clientDisplayName(c).toLowerCase() === name);
  if (byName.length) return { match: null, suggestions: byName, reason: "name" };
  return { match: null, suggestions: [], reason: "none" };
}

export function linkedRecordsForClient(client, { events = [], rentals = [], invoices = [], contracts = [], leads = [] } = {}) {
  const email = normEmail(client?.email);
  const name = clientDisplayName(client).toLowerCase();
  const matchClient = (row) => {
    if (!row) return false;
    if (client?.id != null && row.clientId != null) return sameId(row.clientId, client.id);
    if (email && recordMatchesEmail(row, email)) return true;
    const rowName = String(row.client || row.name || "").trim().toLowerCase();
    return !!(name && rowName === name);
  };
  return {
    events: (events || []).filter((ev) => eventBelongsToClientId(ev, client) || matchClient(ev)),
    rentals: (rentals || []).filter(matchClient),
    invoices: (invoices || []).filter(matchClient),
    contracts: (contracts || []).filter((c) => contractBelongsToClient(c, client) || matchClient(c)),
    leads: (leads || []).filter((lead) => {
      if (email && normEmail(lead.email) === email) return true;
      return !!(name && String(lead.name || "").trim().toLowerCase() === name);
    }),
  };
}

const OPEN_EVENT = new Set(["Inquiry", "Pending", "Lead", "Confirmed", ""]);
const SIGNED_CONTRACT = new Set(["Signed"]);
const PAIDISH_INVOICE = new Set(["Paid", "Deposit Paid", "Partial"]);

function scrubContactFields(row, { keepName = false } = {}) {
  if (!row || typeof row !== "object") return row;
  const next = { ...row, anonymized: true, clientAnonymized: true };
  if (!keepName) {
    if ("client" in next) next.client = ANON_NAME;
    if ("name" in next && next.client == null) next.name = ANON_NAME;
    if ("clientName" in next) next.clientName = ANON_NAME;
  }
  if ("email" in next) next.email = ANON_EMAIL;
  if ("clientEmail" in next) next.clientEmail = ANON_EMAIL;
  if ("phone" in next) next.phone = ANON_PHONE;
  if ("clientPhone" in next) next.clientPhone = ANON_PHONE;
  next.emailOptOut = true;
  next.emailOptOutAt = next.emailOptOutAt || new Date().toISOString();
  next.emailOptOutSource = next.emailOptOutSource || "client_deleted";
  if (Array.isArray(next.contacts)) {
    next.contacts = next.contacts.map((c) => ({
      ...c,
      first: keepName ? c.first : "",
      last: keepName ? c.last : "",
      email: "",
      phone: "",
      anonymized: true,
    }));
  }
  return next;
}

export function anonymizeLinkedRecords(client, store) {
  const linked = linkedRecordsForClient(client, store);
  const eventIds = new Set(linked.events.map((e) => String(e.id)));
  const rentalIds = new Set(linked.rentals.map((r) => String(r.id)));
  const invoiceIds = new Set(linked.invoices.map((i) => String(i.id)));
  const contractIds = new Set(linked.contracts.map((c) => String(c.id)));
  const leadIds = new Set(linked.leads.map((l) => String(l.id)));

  const events = (store.events || []).map((ev) => {
    if (!eventIds.has(String(ev.id))) return ev;
    const open = OPEN_EVENT.has(ev.status || "") || !ev.status;
    return scrubContactFields(ev, { keepName: !open && (Number(ev.totalFee) > 0 || ev.contract === "Signed") });
  });
  const rentals = (store.rentals || []).map((r) => {
    if (!rentalIds.has(String(r.id))) return r;
    const open = !["Returned", "Cancelled", "Completed"].includes(r.status);
    return scrubContactFields(r, { keepName: !open });
  });
  const invoices = (store.invoices || []).map((inv) => {
    if (!invoiceIds.has(String(inv.id))) return inv;
    const keep = PAIDISH_INVOICE.has(inv.status) || inv.status === "Sent" || inv.status === "Overdue";
    return scrubContactFields(inv, { keepName: keep });
  });
  const contracts = (store.contracts || []).map((c) => {
    if (!contractIds.has(String(c.id))) return c;
    const keep = SIGNED_CONTRACT.has(c.status) || !!c.signed;
    return scrubContactFields(c, { keepName: keep });
  });
  const leads = (store.leads || []).map((lead) => (
    leadIds.has(String(lead.id)) ? scrubContactFields(lead, { keepName: false }) : lead
  ));

  const scrubLog = (log) => (log || []).map((row) => {
    const to = normEmail(row?.to);
    if (client.email && to === normEmail(client.email)) {
      return { ...row, to: "", anonymized: true };
    }
    return row;
  });

  const backup = store.businessMigrationBackup && typeof store.businessMigrationBackup === "object"
    ? {
        ...store.businessMigrationBackup,
        clients: (store.businessMigrationBackup.clients || []).map((c) => (
          sameId(c.id, client.id) || (client.email && normEmail(c.email) === normEmail(client.email))
            ? { ...c, name: ANON_NAME, email: "", phone: "", anonymized: true }
            : c
        )),
        events: (store.businessMigrationBackup.events || []).map((ev) => (
          eventIds.has(String(ev.id)) ? scrubContactFields(ev, { keepName: false }) : ev
        )),
        leads: (store.businessMigrationBackup.leads || []).map((lead) => (
          leadIds.has(String(lead.id)) ? scrubContactFields(lead, { keepName: false }) : lead
        )),
        rentals: (store.businessMigrationBackup.rentals || []).map((r) => (
          rentalIds.has(String(r.id)) ? scrubContactFields(r, { keepName: false }) : r
        )),
      }
    : store.businessMigrationBackup;

  return {
    events,
    rentals,
    invoices,
    contracts,
    leads,
    emailSendLog: scrubLog(store.emailSendLog),
    businessMigrationBackup: backup,
  };
}

export function phoneDigitsMatch(query, phone) {
  const q = digits(query);
  if (!q) return false;
  return digits(phone).includes(q);
}
