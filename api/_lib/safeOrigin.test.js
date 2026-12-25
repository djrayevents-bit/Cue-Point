const assert = require("assert");
const { isAllowedHost, safeAppOrigin, safeAppUrl } = require("./safeOrigin");

assert.strictEqual(isAllowedHost("cuepointplanning.com"), true);
assert.strictEqual(isAllowedHost("www.cuepointplanning.com"), true);
assert.strictEqual(isAllowedHost("evil.example"), false);
assert.strictEqual(isAllowedHost("cuepointplanning.com.evil.example"), false);
assert.strictEqual(isAllowedHost("cue-point-git-main.vercel.app"), true);

const spoofed = safeAppOrigin({
  headers: { "x-forwarded-host": "evil.example", host: "evil.example", "x-forwarded-proto": "https" },
});
assert.strictEqual(spoofed, "https://cuepointplanning.com");

const local = safeAppOrigin({
  headers: { host: "localhost:5173", "x-forwarded-proto": "http" },
});
assert.strictEqual(local, "http://localhost:5173");

const prev = process.env.APP_URL;
process.env.APP_URL = "https://evil.example";
assert.strictEqual(safeAppUrl(), "https://cuepointplanning.com");
process.env.APP_URL = "https://cuepointplanning.com/app";
assert.strictEqual(safeAppUrl(), "https://cuepointplanning.com");
if (prev == null) delete process.env.APP_URL;
else process.env.APP_URL = prev;

console.log("safeOrigin.test.js: all passed");
