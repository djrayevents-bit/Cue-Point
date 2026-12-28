const assert = require("assert");
const { sanitizeSignerName, sanitizeSignatureData } = require("./signature");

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

console.log("signature.test.js: all passed");
