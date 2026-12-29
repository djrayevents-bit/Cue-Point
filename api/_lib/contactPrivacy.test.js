const assert = require("assert");
const {
  isEmailOptedOutInStore,
  isStopOrUnsubscribeReply,
  applyEmailOptOutToLists,
  bookingConsentFromBody,
} = require("./contactPrivacy");

assert.strictEqual(isStopOrUnsubscribeReply("STOP"), true);
assert.strictEqual(isStopOrUnsubscribeReply("unsubscribe"), true);
assert.strictEqual(isStopOrUnsubscribeReply("Can you stop by?"), false);

const store = {
  clients: [{ email: "pat@example.com" }],
  leads: [{ email: "pat@example.com", emailOptOut: true }],
  events: [],
  rentals: [],
};
assert.strictEqual(isEmailOptedOutInStore("pat@example.com", store), true);
assert.strictEqual(isEmailOptedOutInStore("other@example.com", store), false);

const next = applyEmailOptOutToLists(
  { clients: [{ email: "kim@example.com" }], leads: [], events: [], rentals: [] },
  "kim@example.com",
  "reply_stop"
);
assert.strictEqual(next.clients[0].emailOptOut, true);
assert.ok(next.clients[0].emailOptOutAt);

const denied = bookingConsentFromBody({});
assert.ok(denied.error);
const ok = bookingConsentFromBody({ privacyAccepted: true });
assert.strictEqual(ok.consent.privacyAccepted, true);
assert.ok(ok.consent.privacyPolicyVersion);

console.log("contactPrivacy.test.js OK");
