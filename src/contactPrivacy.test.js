import {
  applyEmailOptOutToStore,
  bookingConsentRecord,
  contractBelongsToClient,
  emailOptedOut,
  isEmailOptedOutInStore,
  isStopOrUnsubscribeReply,
  resolveClientForLead,
  anonymizeLinkedRecords,
  phoneDigitsMatch,
  PRIVACY_POLICY_VERSION,
} from "./contactPrivacy.js";

const assert = (cond, msg) => {
  if (!cond) throw new Error(msg);
};

assert(!emailOptedOut({ email: "a@b.c" }), "missing opt-out fields stay opted in");
assert(emailOptedOut({ emailOptOut: true }), "emailOptOut flag is honored");
assert(isStopOrUnsubscribeReply("STOP"), "STOP is detected");
assert(isStopOrUnsubscribeReply("Please unsubscribe"), "unsubscribe is detected");
assert(!isStopOrUnsubscribeReply("Can we stop by at 5?"), "ordinary use of stop is ignored");

const consent = bookingConsentRecord({ accepted: true, at: "2026-12-29T00:00:00.000Z" });
assert(consent.privacyPolicyVersion === PRIVACY_POLICY_VERSION, "consent stores policy version");
assert(consent.privacyAcceptedAt === "2026-12-29T00:00:00.000Z", "consent stores timestamp");

const store = {
  clients: [{ id: 1, name: "Ada", email: "ada@example.com" }],
  leads: [{ id: 2, name: "Ada", email: "ada@example.com" }],
  events: [],
  rentals: [],
};
assert(!isEmailOptedOutInStore("ada@example.com", store), "store starts opted in");
const opted = applyEmailOptOutToStore(store, "ada@example.com", "reply_stop");
assert(isEmailOptedOutInStore("ada@example.com", opted), "STOP marks matching client and lead");
assert(opted.clients[0].emailOptOutSource === "reply_stop", "opt-out source is saved");

const clients = [
  { id: 10, name: "Sam Lee", email: "sam1@example.com" },
  { id: 11, name: "Sam Lee", email: "sam2@example.com" },
];
const byEmail = resolveClientForLead(clients, { name: "Sam Lee", email: "sam2@example.com" });
assert(byEmail.match?.id === 11, "lead convert prefers unique email match");
const byName = resolveClientForLead(clients, { name: "Sam Lee", email: "" });
assert(byName.match == null && byName.suggestions.length === 2, "same-name matches stay suggestions");

assert(contractBelongsToClient({ clientId: 10, client: "Old Name" }, { id: 10, name: "New Name" }), "contracts link by client id after rename");
assert(contractBelongsToClient({ client: "Ada" }, { name: "Ada" }), "legacy contracts still match by name");
assert(!contractBelongsToClient({ clientId: 11, client: "Ada" }, { id: 10, name: "Ada" }), "client id wins over a shared name");

const scrubbed = anonymizeLinkedRecords(
  { id: 1, name: "Ada", email: "ada@example.com", phone: "555" },
  {
    events: [{ id: 9, client: "Ada", clientId: 1, clientEmail: "ada@example.com", status: "Inquiry", contacts: [{ email: "ada@example.com", phone: "555" }] }],
    rentals: [],
    invoices: [{ id: "i1", client: "Ada", clientId: 1, email: "ada@example.com", status: "Paid", amount: 100 }],
    contracts: [{ id: "c1", client: "Ada", clientId: 1, email: "ada@example.com", status: "Signed", signed: "yes" }],
    leads: [{ id: 2, name: "Ada", email: "ada@example.com" }],
    emailSendLog: [{ to: "ada@example.com", subject: "Hi" }],
    businessMigrationBackup: { clients: [{ id: 1, name: "Ada", email: "ada@example.com" }], events: [], leads: [], rentals: [] },
  }
);
assert(scrubbed.events[0].clientEmail === "", "open events lose email on delete");
assert(scrubbed.invoices[0].client === "Ada" && scrubbed.invoices[0].email === "", "paid invoices keep the name and drop email");
assert(scrubbed.contracts[0].anonymized === true, "signed contracts are marked anonymized");
assert(scrubbed.emailSendLog[0].to === "", "send log emails are scrubbed");
assert(scrubbed.businessMigrationBackup.clients[0].email === "", "migration backup is scrubbed");

assert(phoneDigitsMatch("401555", "(401) 555-0100"), "phone search ignores punctuation");

console.log("contactPrivacy tests passed");
