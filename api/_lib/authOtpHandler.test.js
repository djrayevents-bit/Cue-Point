/**
 * Policy checks for passwordless login.
 * Run: node api/_lib/authOtpHandler.test.js
 */
const assert = require("assert");
const { signupAllowed } = require("./authOtpHandler");

const prev = process.env.CUEPOINT_PRIVATE_OS;

process.env.CUEPOINT_PRIVATE_OS = "true";
assert.strictEqual(signupAllowed({ create: true }), false, "private OS must reject public signup");
assert.strictEqual(signupAllowed({ create: false }), false, "login send is not signup");

process.env.CUEPOINT_PRIVATE_OS = "false";
assert.strictEqual(signupAllowed({ create: true }), true, "explicit SaaS mode may create");
assert.strictEqual(signupAllowed({}), false, "create flag required");

if (prev == null) delete process.env.CUEPOINT_PRIVATE_OS;
else process.env.CUEPOINT_PRIVATE_OS = prev;

console.log("authOtpHandler.test.js OK");
