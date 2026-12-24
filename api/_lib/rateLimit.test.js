const { isRateLimited, resolveRedisRestConfig } = require("./rateLimit");

async function assert(cond, msg) {
  if (!cond) throw new Error(msg || "assertion failed");
}

const REDIS_ENV_KEYS = [
  "UPSTASH_REDIS_REST_URL",
  "UPSTASH_REDIS_REST_TOKEN",
  "KV_REST_API_URL",
  "KV_REST_API_TOKEN",
];

function snapshotEnv(keys) {
  const snap = {};
  for (const key of keys) snap[key] = process.env[key];
  return snap;
}

function restoreEnv(snap) {
  for (const [key, value] of Object.entries(snap)) {
    if (value == null) delete process.env[key];
    else process.env[key] = value;
  }
}

function clearRedisEnv() {
  for (const key of REDIS_ENV_KEYS) delete process.env[key];
}

(async () => {
  const envSnap = snapshotEnv([...REDIS_ENV_KEYS, "VERCEL_ENV"]);
  const warnSnap = console.warn;
  try {
    clearRedisEnv();
    assert(resolveRedisRestConfig() === null, "no Redis env → null");

    process.env.KV_REST_API_URL = "https://kv.example";
    process.env.KV_REST_API_TOKEN = "kv-token";
    const kv = resolveRedisRestConfig();
    assert(kv && kv.source === "kv", "KV pair is used when Upstash names are unset");
    assert(kv.url === "https://kv.example" && kv.token === "kv-token", "KV url/token");

    process.env.UPSTASH_REDIS_REST_URL = "https://upstash.example";
    process.env.UPSTASH_REDIS_REST_TOKEN = "upstash-token";
    const both = resolveRedisRestConfig();
    assert(both && both.source === "upstash", "Upstash names take precedence");
    assert(
      both.url === "https://upstash.example" && both.token === "upstash-token",
      "Upstash url/token"
    );

    delete process.env.UPSTASH_REDIS_REST_TOKEN;
    const incompleteUpstash = resolveRedisRestConfig();
    assert(
      incompleteUpstash && incompleteUpstash.source === "kv",
      "incomplete Upstash pair falls through to complete KV pair"
    );

    clearRedisEnv();
    process.env.UPSTASH_REDIS_REST_URL = "https://upstash.example";
    assert(resolveRedisRestConfig() === null, "URL without token is not enough");

    clearRedisEnv();
    process.env.KV_REST_API_TOKEN = "kv-token";
    assert(resolveRedisRestConfig() === null, "KV token without URL is not enough");

    clearRedisEnv();
    process.env.UPSTASH_REDIS_REST_URL = "  https://upstash.example  ";
    process.env.UPSTASH_REDIS_REST_TOKEN = "  upstash-token  ";
    const trimmed = resolveRedisRestConfig();
    assert(
      trimmed && trimmed.url === "https://upstash.example" && trimmed.token === "upstash-token",
      "trims credential whitespace"
    );

    const warnings = [];
    console.warn = (...args) => {
      warnings.push(args.map(String).join(" "));
    };
    clearRedisEnv();
    process.env.VERCEL_ENV = "production";
    const warnKey = `warn:${Date.now()}:${Math.random()}`;
    await isRateLimited(warnKey, { limit: 10, windowMs: 60_000 });
    await isRateLimited(warnKey, { limit: 10, windowMs: 60_000 });
    const fallbackWarns = warnings.filter((line) =>
      line.includes("falling back to in-memory counters in production")
    );
    assert(fallbackWarns.length === 1, "production memory fallback warns once");

    clearRedisEnv();
    delete process.env.VERCEL_ENV;
    const key = `test:${Date.now()}:${Math.random()}`;
    assert((await isRateLimited(key, { limit: 2, windowMs: 60_000 })) === false, "1st ok");
    assert((await isRateLimited(key, { limit: 2, windowMs: 60_000 })) === false, "2nd ok");
    assert((await isRateLimited(key, { limit: 2, windowMs: 60_000 })) === true, "3rd limited");
  } finally {
    console.warn = warnSnap;
    restoreEnv(envSnap);
  }
  console.log("rateLimit.test.js OK");
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
