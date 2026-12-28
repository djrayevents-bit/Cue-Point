const assert = require("assert");
const { isPartnerUser, isOwnerUser, rejectPartner, rejectUnlessOwner } = require("./partnerAccess");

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

assert.strictEqual(isOwnerUser({ app_metadata: { role: "superadmin" } }), true);
assert.strictEqual(isOwnerUser({ app_metadata: { role: "dj" } }), false);

const prevPrivate = process.env.CUEPOINT_PRIVATE_OS;
process.env.CUEPOINT_PRIVATE_OS = "true";
status = null;
assert.strictEqual(rejectUnlessOwner(res, { app_metadata: { role: "dj" } }), true);
assert.strictEqual(status, 403);
assert.strictEqual(rejectUnlessOwner(res, { app_metadata: { role: "superadmin" } }), false);
if (prevPrivate == null) delete process.env.CUEPOINT_PRIVATE_OS;
else process.env.CUEPOINT_PRIVATE_OS = prevPrivate;

console.log("partnerAccess.test.js OK");
