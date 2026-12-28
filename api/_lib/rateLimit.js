/**
 * Durable rate limiting for Vercel serverless.
 * Uses Upstash Redis REST when either naming scheme is set:
 *   UPSTASH_REDIS_REST_URL + UPSTASH_REDIS_REST_TOKEN (preferred)
 *   KV_REST_API_URL + KV_REST_API_TOKEN (Vercel KV / marketplace Upstash)
 * Falls back to per-instance memory when neither pair is set.
 */

const memoryMap = new Map();
let warnedMemoryFallback = false;

function envValue(name) {
  const value = process.env[name];
  return typeof value === "string" && value.trim() ? value.trim() : "";
}

/**
 * Resolve Redis REST credentials. Upstash names take precedence over Vercel KV names.
 * Incomplete pairs are ignored so a URL from one scheme is never mixed with a token from the other.
 * @returns {{ url: string, token: string, source: "upstash" | "kv" } | null}
 */
function resolveRedisRestConfig() {
  const upstashUrl = envValue("UPSTASH_REDIS_REST_URL");
  const upstashToken = envValue("UPSTASH_REDIS_REST_TOKEN");
  if (upstashUrl && upstashToken) {
    return { url: upstashUrl, token: upstashToken, source: "upstash" };
  }
  const kvUrl = envValue("KV_REST_API_URL");
  const kvToken = envValue("KV_REST_API_TOKEN");
  if (kvUrl && kvToken) {
    return { url: kvUrl, token: kvToken, source: "kv" };
  }
  return null;
}

function warnMemoryFallbackOnce(reason) {
  if (warnedMemoryFallback) return;
  if (process.env.VERCEL_ENV !== "production") return;
  warnedMemoryFallback = true;
  console.warn(
    `rateLimit: falling back to in-memory counters in production (${reason}). ` +
      "Set UPSTASH_REDIS_REST_URL/UPSTASH_REDIS_REST_TOKEN or KV_REST_API_URL/KV_REST_API_TOKEN " +
      "so limits are shared across instances."
  );
}

function memoryLimited(key, limit, windowMs) {
  const now = Date.now();
  const entry = memoryMap.get(key) || { count: 0, start: now };
  if (now - entry.start > windowMs) {
    memoryMap.set(key, { count: 1, start: now });
    return false;
  }
  if (entry.count >= limit) return true;
  entry.count += 1;
  memoryMap.set(key, entry);
  return false;
}

/**
 * @param {string} key
 * @param {{ limit: number, windowMs: number }} opts
 * @returns {Promise<boolean>} true when limited
 */
async function isRateLimited(key, { limit, windowMs }) {
  const config = resolveRedisRestConfig();
  if (config) {
    try {
      const { Redis } = require("@upstash/redis");
      const redis = new Redis({ url: config.url, token: config.token });
      const redisKey = `cuepoint:rl:${key}`;
      const count = await redis.incr(redisKey);
      if (count === 1) {
        await redis.pexpire(redisKey, windowMs);
      }
      return count > limit;
    } catch (err) {
      console.warn("rateLimit Upstash fallback:", err.message);
      warnMemoryFallbackOnce("Redis request failed");
    }
  } else {
    warnMemoryFallbackOnce("Redis REST credentials are not set");
  }
  return memoryLimited(key, limit, windowMs);
}

/**
 * Prefer platform-provided client IP. Do not trust the left-most X-Forwarded-For
 * hop (clients can spoof it and bypass IP rate limits).
 */
function clientIp(req) {
  const headers = req.headers || {};
  const vercel = headers["x-vercel-forwarded-for"];
  if (typeof vercel === "string" && vercel.length) {
    // Vercel: comma-separated; left-most is the real client.
    return vercel.split(",")[0].trim() || "unknown";
  }
  const realIp = headers["x-real-ip"];
  if (typeof realIp === "string" && realIp.length) return realIp.trim();
  const xf = headers["x-forwarded-for"];
  if (typeof xf === "string" && xf.length) {
    // Behind a trusted proxy that appends: use the right-most hop.
    const parts = xf.split(",").map((p) => p.trim()).filter(Boolean);
    if (parts.length) return parts[parts.length - 1];
  }
  return req.socket?.remoteAddress || "unknown";
}

module.exports = { isRateLimited, clientIp, resolveRedisRestConfig };
