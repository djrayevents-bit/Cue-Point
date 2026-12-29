/** SSRF guards for owner-triggered remote fetches. */

const dns = require("node:dns").promises;
const net = require("node:net");

const BLOCKED_HOSTS = new Set([
  "localhost",
  "localhost.localdomain",
  "metadata.google.internal",
  "metadata.google.com",
  "kubernetes",
  "kubernetes.default",
  "kubernetes.default.svc",
]);

function ipv4ToInt(ip) {
  return ip.split(".").reduce((acc, part) => (acc << 8) + Number(part), 0) >>> 0;
}

function inCidr4(ip, base, bits) {
  const mask = bits === 0 ? 0 : (~0 << (32 - bits)) >>> 0;
  return (ipv4ToInt(ip) & mask) === (ipv4ToInt(base) & mask);
}

function isPrivateIp(ip) {
  const value = String(ip || "").trim().toLowerCase();
  if (!value) return true;
  if (value.startsWith("::ffff:")) return isPrivateIp(value.slice(7));
  if (net.isIP(value) === 4) {
    return (
      inCidr4(value, "0.0.0.0", 8)
      || inCidr4(value, "10.0.0.0", 8)
      || inCidr4(value, "100.64.0.0", 10)
      || inCidr4(value, "127.0.0.0", 8)
      || inCidr4(value, "169.254.0.0", 16)
      || inCidr4(value, "172.16.0.0", 12)
      || inCidr4(value, "192.0.0.0", 24)
      || inCidr4(value, "192.168.0.0", 16)
      || inCidr4(value, "198.18.0.0", 15)
      || inCidr4(value, "224.0.0.0", 4)
      || inCidr4(value, "240.0.0.0", 4)
    );
  }
  if (net.isIP(value) === 6) {
    return (
      value === "::"
      || value === "::1"
      || value.startsWith("fc")
      || value.startsWith("fd")
      || value.startsWith("fe80:")
      || value.startsWith("ff")
    );
  }
  return true;
}

function parseHttpsUrl(raw) {
  let url;
  try {
    url = new URL(String(raw || "").trim());
  } catch {
    throw new Error("Enter a full https product link.");
  }
  if (url.protocol !== "https:") throw new Error("Product links must use https.");
  if (url.username || url.password) throw new Error("Product links cannot include a username or password.");
  const host = url.hostname.replace(/\.$/, "").toLowerCase();
  if (!host || BLOCKED_HOSTS.has(host) || host.endsWith(".localhost") || host.endsWith(".local") || host.endsWith(".internal")) {
    throw new Error("That host is not allowed.");
  }
  if (net.isIP(host) && isPrivateIp(host)) throw new Error("That host is not allowed.");
  return url;
}

async function assertPublicHost(hostname) {
  const host = String(hostname || "").replace(/\.$/, "").toLowerCase();
  if (net.isIP(host)) {
    if (isPrivateIp(host)) throw new Error("That host is not allowed.");
    return [host];
  }
  let records;
  try {
    records = await dns.lookup(host, { all: true, verbatim: true });
  } catch {
    throw new Error("Could not resolve that product host.");
  }
  if (!records.length) throw new Error("Could not resolve that product host.");
  for (const rec of records) {
    if (isPrivateIp(rec.address)) throw new Error("That host is not allowed.");
  }
  return records.map((r) => r.address);
}

async function assertSafeUrl(raw) {
  const url = parseHttpsUrl(raw);
  await assertPublicHost(url.hostname);
  return url;
}

async function readLimited(response, maxBytes) {
  const length = Number(response.headers.get("content-length") || 0);
  if (length > maxBytes) throw new Error("That file is too large.");
  const reader = response.body?.getReader?.();
  if (!reader) {
    const buf = Buffer.from(await response.arrayBuffer());
    if (buf.length > maxBytes) throw new Error("That file is too large.");
    return buf;
  }
  const chunks = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      try { await reader.cancel(); } catch { /* ignore */ }
      throw new Error("That file is too large.");
    }
    chunks.push(Buffer.from(value));
  }
  return Buffer.concat(chunks);
}

async function safeFetch(rawUrl, { timeoutMs = 8000, maxBytes = 1_500_000, maxRedirects = 3, accept = "*/*" } = {}) {
  let current = await assertSafeUrl(rawUrl);
  for (let hop = 0; hop <= maxRedirects; hop += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    let response;
    try {
      response = await fetch(current.toString(), {
        method: "GET",
        redirect: "manual",
        signal: controller.signal,
        headers: {
          Accept: accept,
          "User-Agent": "CuePointWardrobe/1.0 (+https://cuepointplanning.com)",
        },
      });
    } catch (err) {
      clearTimeout(timer);
      if (err?.name === "AbortError") throw new Error("The product page took too long to load.");
      throw new Error("Could not load that product link.");
    }
    clearTimeout(timer);

    if ([301, 302, 303, 307, 308].includes(response.status)) {
      const location = response.headers.get("location");
      if (!location) throw new Error("The product page redirected without a destination.");
      current = await assertSafeUrl(new URL(location, current).toString());
      continue;
    }
    if (!response.ok) throw new Error("Could not load that product link.");
    const body = await readLimited(response, maxBytes);
    return { url: current.toString(), status: response.status, headers: response.headers, body };
  }
  throw new Error("The product page redirected too many times.");
}

module.exports = {
  isPrivateIp,
  parseHttpsUrl,
  assertPublicHost,
  assertSafeUrl,
  safeFetch,
};
