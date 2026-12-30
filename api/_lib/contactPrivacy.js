/** Server-side contact opt-out helpers. Missing fields mean the contact is still opted in. */

function normEmail(value) {
  return String(value || "").trim().toLowerCase();
}

function emailOptedOut(record) {
  if (!record || typeof record !== "object") return false;
  if (record.emailOptOut === true) return true;
  if (record.contactPrefs && record.contactPrefs.emailOptOut === true) return true;
  return false;
}

function recordMatchesEmail(record, email) {
  const target = normEmail(email);
  if (!target || !record) return false;
  const emails = [
    record.email,
    record.clientEmail,
    ...(Array.isArray(record.contacts) ? record.contacts.map((c) => c && c.email) : []),
  ];
  return emails.some((e) => normEmail(e) === target);
}

function isEmailOptedOutInStore(email, store = {}) {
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

function isStopOrUnsubscribeReply(text) {
  const body = String(text || "").trim();
  if (!body) return false;
  const first = body.split(/\r?\n/)[0].trim();
  if (/^(stop|stopall)\b/i.test(first)) return true;
  if (/^(please\s+)?unsubscribe\b/i.test(first)) return true;
  if (/\bunsubscribe\b/i.test(body) && body.length <= 240) return true;
  if (/^(opt[\s-]?out|remove me)\b/i.test(first)) return true;
  return false;
}

function optOutStamp(source) {
  const when = new Date().toISOString();
  return {
    emailOptOut: true,
    emailOptOutAt: when,
    emailOptOutSource: source || "reply_stop",
  };
}

function applyEmailOptOutToLists(store, email, source) {
  const stamp = optOutStamp(source);
  const target = normEmail(email);
  const patchList = (list) => (Array.isArray(list) ? list : []).map((row) => {
    if (!row) return row;
    let next = row;
    if (recordMatchesEmail(row, target) && !emailOptedOut(row)) next = { ...next, ...stamp };
    if (Array.isArray(row.contacts)) {
      next = {
        ...next,
        contacts: row.contacts.map((c) => (
          normEmail(c && c.email) === target && !emailOptedOut(c) ? { ...c, ...stamp } : c
        )),
      };
    }
    return next;
  });
  return {
    clients: patchList(store.clients),
    leads: patchList(store.leads),
    events: patchList(store.events),
    rentals: patchList(store.rentals),
  };
}

const PRIVACY_POLICY_VERSION = "2026-12-25";
const PRIVACY_POLICY_HREF = "/privacy";
const PRIVACY_POLICY_LABEL = "Cue-Point Privacy Policy (updated December 25, 2026)";

function bookingConsentFromBody(body) {
  if (!body || body.privacyAccepted !== true) return { error: "Please agree to the Privacy Policy and Terms of Service." };
  return {
    consent: {
      privacyAccepted: true,
      privacyAcceptedAt: new Date().toISOString(),
      privacyPolicyVersion: String(body.privacyPolicyVersion || PRIVACY_POLICY_VERSION).slice(0, 40),
      privacyPolicyHref: PRIVACY_POLICY_HREF,
      privacyPolicyLabel: PRIVACY_POLICY_LABEL,
    },
  };
}

module.exports = {
  normEmail,
  emailOptedOut,
  recordMatchesEmail,
  isEmailOptedOutInStore,
  isStopOrUnsubscribeReply,
  applyEmailOptOutToLists,
  bookingConsentFromBody,
  PRIVACY_POLICY_VERSION,
  PRIVACY_POLICY_HREF,
  PRIVACY_POLICY_LABEL,
};
