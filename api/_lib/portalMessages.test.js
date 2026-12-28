const assert = require("assert");
const {
  PORTAL_MESSAGE_MAX_LEN,
  sanitizePortalMessageText,
  publicPortalMessage,
  publicPortalMessages,
  appendPortalMessage,
} = require("./portalMessages");

assert.strictEqual(sanitizePortalMessageText("  hello  ").value, "hello");
assert.strictEqual(sanitizePortalMessageText("").ok, false);
assert.strictEqual(sanitizePortalMessageText("x".repeat(PORTAL_MESSAGE_MAX_LEN + 1)).ok, false);
assert.strictEqual(sanitizePortalMessageText("ok\u0000hidden").value, "okhidden");

const leaked = publicPortalMessage({
  id: "m1",
  sender: "client",
  text: "Need a call",
  createdAt: "2026-12-25T12:00:00.000Z",
  staffNote: "secret",
  email: "hidden@example.com",
});
assert.deepStrictEqual(Object.keys(leaked).sort(), ["createdAt", "id", "sender", "text"]);
assert.strictEqual(leaked.staffNote, undefined);
assert.strictEqual(leaked.email, undefined);

const fromLegacy = publicPortalMessage({ id: 2, from: "client", text: "Hi", at: "2026-01-01T00:00:00.000Z" });
assert.strictEqual(fromLegacy.sender, "client");
assert.strictEqual(fromLegacy.createdAt, "2026-01-01T00:00:00.000Z");

const ownerGuess = publicPortalMessage({ id: "m3", sender: "admin", text: "Nope" });
assert.strictEqual(ownerGuess.sender, "owner");

const listed = publicPortalMessages([
  { id: "a", sender: "client", text: "One", createdAt: "t1", token: "nope" },
  { text: "missing id" },
]);
assert.strictEqual(listed.length, 1);
assert.strictEqual(listed[0].token, undefined);

const appended = appendPortalMessage([], { sender: "client", text: "  Can we talk?  ", now: new Date("2026-12-25T15:00:00.000Z") });
assert.strictEqual(appended.ok, true);
assert.strictEqual(appended.message.sender, "client");
assert.strictEqual(appended.message.text, "Can we talk?");
assert.strictEqual(appended.messages.length, 1);

const rejected = appendPortalMessage([], { sender: "client", text: "   " });
assert.strictEqual(rejected.ok, false);

const capped = appendPortalMessage(
  Array.from({ length: 200 }, (_, i) => ({ id: `old_${i}`, sender: "owner", text: `n${i}`, createdAt: "t" })),
  { sender: "client", text: "latest" },
);
assert.strictEqual(capped.messages.length, 200);
assert.strictEqual(capped.messages[199].text, "latest");
assert.strictEqual(capped.messages[0].id, "old_1");

console.log("portalMessages.test.js: all passed");
