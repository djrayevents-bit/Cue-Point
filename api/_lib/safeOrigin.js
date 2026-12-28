/**
 * Allowlist request hosts before building redirects or OAuth callback URLs.
 * Never trust a raw Host / X-Forwarded-Host value.
 */

const ALLOWED_HOSTS = new Set([
  "cuepointplanning.com",
  "www.cuepointplanning.com",
  "localhost",
  "127.0.0.1",
]);

function firstHeader(value) {
  if (value == null) return "";
  return String(value).split(",")[0].trim();
}

function hostnameOf(host) {
  const raw = String(host || "").trim().toLowerCase();
  if (!raw || raw.length > 253) return "";
  if (raw.startsWith("[")) return "";
  return raw.split(":")[0];
}

function isAllowedHost(host) {
  const name = hostnameOf(host);
  if (!name) return false;
  if (ALLOWED_HOSTS.has(name)) return true;
  if (name.endsWith(".vercel.app") && /^[a-z0-9.-]+\.vercel\.app$/.test(name)) return true;
  return false;
}

function requestProto(req) {
  const forwarded = firstHeader(req?.headers?.["x-forwarded-proto"]).replace(/:$/, "").toLowerCase();
  if (forwarded === "https" || forwarded === "http") return forwarded;
  return "https";
}

function requestHost(req) {
  const forwarded = firstHeader(req?.headers?.["x-forwarded-host"]);
  const host = forwarded || firstHeader(req?.headers?.host);
  if (isAllowedHost(host)) return host;
  return "cuepointplanning.com";
}

function safeAppOrigin(req) {
  const proto = requestProto(req) === "http" && hostnameOf(requestHost(req)) !== "cuepointplanning.com"
    && hostnameOf(requestHost(req)) !== "www.cuepointplanning.com"
    ? "http"
    : "https";
  const host = requestHost(req);
  const name = hostnameOf(host);
  const scheme = (name === "localhost" || name === "127.0.0.1") ? requestProto(req) : proto;
  return `${scheme}://${host}`;
}

function safeRedirectUri(req, path = "/api/meetings") {
  return `${safeAppOrigin(req)}${path}`;
}

function safeAppUrl(fallback = "https://cuepointplanning.com") {
  const raw = String(process.env.APP_URL || "").trim();
  if (!raw) return fallback;
  try {
    const url = new URL(raw);
    if (url.protocol !== "https:" && url.protocol !== "http:") return fallback;
    if (!isAllowedHost(url.host)) return fallback;
    return `${url.protocol}//${url.host}`;
  } catch {
    return fallback;
  }
}

module.exports = {
  ALLOWED_HOSTS,
  isAllowedHost,
  safeAppOrigin,
  safeRedirectUri,
  safeAppUrl,
};
