const assert = require("assert");
const {
  sealGoogleAuth,
  openGoogleAuth,
  sealZoomAuth,
  openZoomAuth,
  encryptString,
  decryptToString,
} = require("./secretCrypto");

// Without key → plaintext round-trip
delete process.env.GOOGLE_TOKEN_ENCRYPTION_KEY;
delete process.env.SECRETS_ENCRYPTION_KEY;

const plain = sealGoogleAuth({
  accessToken: "at",
  refreshToken: "rt",
  email: "dj@example.com",
  connectedAt: "2026-01-01T00:00:00.000Z",
  expiresAt: 123,
});
assert.strictEqual(plain.refreshToken, "rt");
assert.strictEqual(plain.accessToken, "at");
assert.ok(!plain._enc);
const openedPlain = openGoogleAuth(plain);
assert.strictEqual(openedPlain.refreshToken, "rt");
assert.strictEqual(openedPlain.email, "dj@example.com");

// With key → encrypted shape
process.env.GOOGLE_TOKEN_ENCRYPTION_KEY = "a".repeat(64);
const sealed = sealGoogleAuth({
  accessToken: "access-1",
  refreshToken: "refresh-1",
  email: "owner@example.com",
  pendingNonce: "abc",
  expiresAt: 999,
});
assert.ok(sealed._enc);
assert.ok(!sealed.refreshToken);
assert.ok(!sealed.accessToken);
assert.strictEqual(sealed.email, "owner@example.com");
assert.strictEqual(sealed.pendingNonce, "abc");
assert.strictEqual(sealed.hasRefresh, true);

const opened = openGoogleAuth(sealed);
assert.strictEqual(opened.refreshToken, "refresh-1");
assert.strictEqual(opened.accessToken, "access-1");
assert.strictEqual(opened.email, "owner@example.com");

// Low-level encrypt/decrypt
const enc = encryptString("hello");
assert.ok(enc.ct);
assert.strictEqual(decryptToString(enc), "hello");

// Legacy plaintext still opens
const legacy = openGoogleAuth({ refreshToken: "legacy-rt", accessToken: "legacy-at", email: "x" });
assert.strictEqual(legacy.refreshToken, "legacy-rt");

// Zoom: without key → plaintext round-trip
delete process.env.GOOGLE_TOKEN_ENCRYPTION_KEY;
delete process.env.SECRETS_ENCRYPTION_KEY;

const zoomPlain = sealZoomAuth({
  accessToken: "zoom-at",
  refreshToken: "zoom-rt",
  email: "zoom@example.com",
  personalLink: "https://zoom.us/j/123",
  connectedAt: "2026-01-01T00:00:00.000Z",
  expiresAt: 456,
});
assert.strictEqual(zoomPlain.refreshToken, "zoom-rt");
assert.strictEqual(zoomPlain.accessToken, "zoom-at");
assert.strictEqual(zoomPlain.personalLink, "https://zoom.us/j/123");
assert.ok(!zoomPlain._enc);
const openedZoomPlain = openZoomAuth(zoomPlain);
assert.strictEqual(openedZoomPlain.refreshToken, "zoom-rt");
assert.strictEqual(openedZoomPlain.accessToken, "zoom-at");
assert.strictEqual(openedZoomPlain.email, "zoom@example.com");
assert.strictEqual(openedZoomPlain.personalLink, "https://zoom.us/j/123");

// Zoom: with key → encrypted shape, then decrypt
process.env.GOOGLE_TOKEN_ENCRYPTION_KEY = "a".repeat(64);
const zoomSealed = sealZoomAuth({
  accessToken: "zoom-access-1",
  refreshToken: "zoom-refresh-1",
  email: "owner-zoom@example.com",
  personalLink: "https://zoom.us/j/999",
  pendingNonce: "zoom-nonce",
  expiresAt: 888,
});
assert.ok(zoomSealed._enc);
assert.ok(!zoomSealed.refreshToken);
assert.ok(!zoomSealed.accessToken);
assert.strictEqual(zoomSealed.email, "owner-zoom@example.com");
assert.strictEqual(zoomSealed.personalLink, "https://zoom.us/j/999");
assert.strictEqual(zoomSealed.pendingNonce, "zoom-nonce");
assert.strictEqual(zoomSealed.hasRefresh, true);

const openedZoom = openZoomAuth(zoomSealed);
assert.strictEqual(openedZoom.refreshToken, "zoom-refresh-1");
assert.strictEqual(openedZoom.accessToken, "zoom-access-1");
assert.strictEqual(openedZoom.email, "owner-zoom@example.com");
assert.strictEqual(openedZoom.personalLink, "https://zoom.us/j/999");

// Zoom: legacy plaintext still opens when the key is set
const zoomLegacy = openZoomAuth({
  refreshToken: "legacy-zoom-rt",
  accessToken: "legacy-zoom-at",
  email: "legacy-zoom@example.com",
  personalLink: "https://zoom.us/j/legacy",
});
assert.strictEqual(zoomLegacy.refreshToken, "legacy-zoom-rt");
assert.strictEqual(zoomLegacy.accessToken, "legacy-zoom-at");
assert.strictEqual(zoomLegacy.personalLink, "https://zoom.us/j/legacy");
assert.ok(!zoomLegacy._enc);

// Legacy plaintext upgrades to encrypted form on next write
const zoomUpgraded = sealZoomAuth(zoomLegacy);
assert.ok(zoomUpgraded._enc);
assert.ok(!zoomUpgraded.refreshToken);
assert.ok(!zoomUpgraded.accessToken);
assert.strictEqual(openZoomAuth(zoomUpgraded).refreshToken, "legacy-zoom-rt");

console.log("secretCrypto.test.js OK");
