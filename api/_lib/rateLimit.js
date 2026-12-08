/**
 * Durable rate limiting for Vercel serverless.
 * Uses Upstash Redis when UPSTASH_REDIS_REST_URL + UPSTASH_REDIS_REST_TOKEN are set;
 * falls back to per-instance memory (better than nothing on cold starts).
 */

const memoryMap = new Map();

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
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (url && token) {
    try {
      const { Redis } = require("@upstash/redis");
      const redis = new Redis({ url, token });
      const redisKey = `cuepoint:rl:${key}`;
      const count = await redis.incr(redisKey);
      if (count === 1) {
        await redis.pexpire(redisKey, windowMs);
      }
      return count > limit;
    } catch (err) {
      console.warn("rateLimit Upstash fallback:", err.message);
    }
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

module.exports = { isRateLimited, clientIp };
