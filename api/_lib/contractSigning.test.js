const assert = require("assert");
const {
  canSendContract,
  clientSignReadiness,
  hashContractSnapshot,
  namesMatch,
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
const signed = reconcileOwnerSignature(draft, { businesses });
assert.strictEqual(canSendContract(signed), true);
assert.strictEqual(signed.ownerSignature.snapshotHash, hashContractSnapshot(signed));

const edited = reconcileOwnerSignature({ ...signed, filledBody: "New terms" }, { businesses, previous: signed });
assert.notStrictEqual(edited.ownerSignature.snapshotHash, signed.ownerSignature.snapshotHash);
assert.strictEqual(sha256Hex("abc"), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");

console.log("contractSigning.test.js: all passed");
