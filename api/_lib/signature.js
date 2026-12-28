/**
 * Portal contract signature payload checks.
 * Clients may draw a signature image; they may not submit HTML or huge blobs.
 */

const MAX_SIGNATURE_CHARS = 400_000;
const DATA_URL_RE = /^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=\s]+$/i;

function sanitizeSignerName(raw) {
  return String(raw || "").trim().slice(0, 200);
}

function sanitizeSignatureData(raw) {
  if (raw == null || raw === "") return { ok: true, value: null };
  if (typeof raw !== "string") return { ok: false, error: "Invalid signature" };
  if (raw.length > MAX_SIGNATURE_CHARS) return { ok: false, error: "Signature is too large" };
  if (!DATA_URL_RE.test(raw)) return { ok: false, error: "Signature must be a PNG or JPEG image" };
  return { ok: true, value: raw };
}

function serverSignedAt() {
  return new Date().toLocaleDateString("en-US", {
    month: "long",
    day: "numeric",
    year: "numeric",
  });
}

module.exports = {
  MAX_SIGNATURE_CHARS,
  sanitizeSignerName,
  sanitizeSignatureData,
  serverSignedAt,
};
