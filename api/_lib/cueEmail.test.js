const assert = require("assert");
const {
  wrapClientEmailHtml,
  wrapOwnerEmailHtml,
  sanitizeDraftSubject,
  sanitizeDraftBody,
  isValidEmail,
} = require("./cueEmail");

assert.strictEqual(sanitizeDraftSubject("  Hello\nWorld  "), "Hello World");
assert.ok(sanitizeDraftBody("x".repeat(9000)).length === 8000);
assert.ok(isValidEmail("ava@example.com"));
assert.ok(!isValidEmail("not-an-email"));

const html = wrapOwnerEmailHtml({
  title: "Morning brief",
  bodyText: "Gig: <b>Party</b>",
});
assert.ok(html.includes("Morning brief"));
assert.ok(html.includes("&lt;b&gt;Party"));
assert.ok(!html.includes("<b>Party"));

const client = wrapClientEmailHtml({
  bodyText: "Hello",
  brand: { businessName: "Rentals & Productions", brandColor: "javascript:alert(1)" },
  recipientEmail: "kim@example.com",
});
assert.ok(client.includes("Rentals &amp; Productions"));
assert.ok(!client.includes("javascript:"));

console.log("cueEmail.test.js OK");
