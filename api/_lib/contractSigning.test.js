const assert = require("assert");
const {
  applyOwnerSignature,
  canSendContract,
  clientSignReadiness,
  hashContractSnapshot,
  namesMatch,
  ownerHasSigned,
  ownerSignReadiness,
  reconcileOwnerSignature,
  sha256Hex,
} = require("./contractSigning");

assert.strictEqual(namesMatch("Ada Lovelace", "ADA LOVELACE"), true);
assert.strictEqual(namesMatch("Ada Lovelace", "Ada"), false);
assert.strictEqual(clientSignReadiness({
  typedName: "Pat Client",
  expectedName: "Ada Lovelace",
  consent: true,
  confirmMismatch: false,
}).ok, false);
assert.strictEqual(ownerSignReadiness({
  typedName: "Raymond Owner",
  expectedName: "Raymond Owner",
  consent: true,
  confirmMismatch: false,
}).ok, true);

const draft = { id: "c1", name: "Agreement", client: "Ada Lovelace", filledBody: "Terms", status: "Draft", businessId: "biz_dj_ray" };
assert.strictEqual(canSendContract(draft), false);

const businesses = [{
  id: "biz_dj_ray",
  ownerSignature: {
    legalName: "Raymond Owner",
    title: "Owner",
    consentedAt: "2026-12-01T12:00:00.000Z",
  },
}];
const reconciled = reconcileOwnerSignature(draft, { businesses });
assert.strictEqual(canSendContract(reconciled), false);
assert.strictEqual(ownerHasSigned(reconciled), false);

const signed = applyOwnerSignature(draft, businesses[0].ownerSignature, {
  signedAt: "2026-12-30T15:00:00.000Z",
  autoApplied: false,
});
assert.strictEqual(canSendContract(signed), true);
assert.strictEqual(signed.ownerSignature.snapshotHash, hashContractSnapshot(signed));
assert.strictEqual(signed.ownerSignature.autoApplied, false);

const edited = reconcileOwnerSignature({ ...signed, filledBody: "New terms" }, { businesses, previous: signed });
assert.strictEqual(ownerHasSigned(edited), false);
assert.strictEqual(sha256Hex("abc"), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");

console.log("contractSigning.test.js: all passed");
