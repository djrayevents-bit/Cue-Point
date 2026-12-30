const assert = require("assert");
const { sanitizeSignerName, sanitizeSignatureData, validateClientTypedSign, validateOwnerTypedSign, applyClientSignature } = require("./signature");

assert.strictEqual(sanitizeSignerName("  Ada Lovelace  "), "Ada Lovelace");
assert.strictEqual(sanitizeSignerName("x".repeat(250)).length, 200);

assert.deepStrictEqual(sanitizeSignatureData(null), { ok: true, value: null });
assert.strictEqual(sanitizeSignatureData(true).ok, false);
assert.strictEqual(sanitizeSignatureData("<script>alert(1)</script>").ok, false);
assert.strictEqual(sanitizeSignatureData("data:text/html;base64,PHNjcmlwdD4=").ok, false);
assert.strictEqual(
  sanitizeSignatureData("data:image/png;base64,iVBORw0KGgo=").ok,
  true
);
assert.strictEqual(sanitizeSignatureData("data:image/png;base64," + "A".repeat(400_001)).ok, false);

const unsigned = { id: "c1", client: "Ada Lovelace", filledBody: "Terms", djSigned: true };
assert.strictEqual(validateClientTypedSign(unsigned, { signerName: "Ada", esignConsent: true }).ok, false);
assert.strictEqual(validateClientTypedSign(unsigned, { signerName: "Ada Lovelace", esignConsent: false }).ok, false);
assert.strictEqual(validateClientTypedSign(unsigned, { signerName: "Ada Lovelace", esignConsent: true }).ok, true);
assert.strictEqual(validateClientTypedSign({ ...unsigned, djSigned: false }, { signerName: "Ada Lovelace", esignConsent: true }).ok, false);

const signed = applyClientSignature(unsigned, {
  signerName: "Ada Lovelace",
  signedAt: "December 30, 2026",
  audit: { ip: "203.0.113.9", userAgent: "TestAgent", signedAt: "2026-12-30T20:00:00.000Z" },
});
assert.strictEqual(signed.clientSignature.typedName, "Ada Lovelace");
assert.strictEqual(signed.clientSignature.ip, "203.0.113.9");
assert.strictEqual(signed.clientSignature.role, "client");
assert.ok(signed.clientSignature.snapshotHash.length === 64);
assert.strictEqual(signed.signedSnapshot.filledBody, "Terms");

assert.strictEqual(validateOwnerTypedSign({
  typedName: "Raymond Owner",
  expectedName: "Raymond Owner",
  consent: true,
  confirmMismatch: false,
}).ok, true);
assert.strictEqual(validateOwnerTypedSign({
  typedName: "Ray Other",
  expectedName: "Raymond Owner",
  consent: true,
  confirmMismatch: false,
}).ok, false);
assert.strictEqual(validateOwnerTypedSign({
  typedName: "Raymond Owner",
  expectedName: "Raymond Owner",
  consent: false,
  confirmMismatch: false,
}).ok, false);

console.log("signature.test.js: all passed");
