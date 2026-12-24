const assert = require("assert");
const { isPartnerUser, rejectPartner } = require("./partnerAccess");

assert.strictEqual(isPartnerUser({ app_metadata: { role: "partner" } }), true);
assert.strictEqual(isPartnerUser({ app_metadata: { role: "superadmin" } }), false);
assert.strictEqual(isPartnerUser({ user_metadata: { role: "partner" } }), false);
assert.strictEqual(isPartnerUser(null), false);

let status = null;
let body = null;
const res = {
  status(code) {
    status = code;
    return this;
  },
  json(payload) {
    body = payload;
    return this;
  },
};

assert.strictEqual(rejectPartner(res, { app_metadata: { role: "superadmin" } }), false);
assert.strictEqual(rejectPartner(res, { app_metadata: { role: "partner" } }), true);
assert.strictEqual(status, 403);
assert.ok(String(body.error).includes("cannot"));

console.log("partnerAccess.test.js OK");
