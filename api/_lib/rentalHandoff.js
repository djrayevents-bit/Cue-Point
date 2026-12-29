/**
 * Server-side rental handoff helpers for the existing rental portal API.
 * Portal visitors may read this rental's handoff and sign once.
 */

const { sanitizeSignerName, sanitizeSignatureData } = require("./signature");

const HANDOFF_KINDS = ["checkout", "checkin"];
const HANDOFF_CONDITIONS = ["good", "scuffed", "damaged", "missing"];
const CHECKOUT_ACK = "I received the items listed in the condition shown.";
const CHECKIN_ACK = "I returned the items listed in the condition shown.";
const BUCKET = "rental-handoff-photos";
const SIGNED_URL_TTL_SEC = 60 * 30;

function isHandoffKind(kind) {
  return HANDOFF_KINDS.includes(kind);
}

function acknowledgmentFor(kind) {
  return kind === "checkin" ? CHECKIN_ACK : CHECKOUT_ACK;
}

function normalizeCondition(value) {
  const raw = String(value || "").trim().toLowerCase();
  return HANDOFF_CONDITIONS.includes(raw) ? raw : "good";
}

function isHandoffSigned(handoff) {
  return !!(handoff?.signature?.signerName && handoff?.signature?.signedAt);
}

function pathBelongsToRental(path, userId, rentalId) {
  const raw = String(path || "");
  if (!raw || raw.includes("..") || raw.startsWith("/") || raw.includes("\\")) return false;
  const prefix = `${userId}/${rentalId}/`;
  if (!raw.startsWith(prefix)) return false;
  const rest = raw.slice(prefix.length);
  return /^(checkout|checkin)\/[A-Za-z0-9._-]+$/.test(rest);
}

function publicHandoffItem(item, kind) {
  if (!item || typeof item !== "object") return null;
  return {
    itemId: item.itemId != null ? String(item.itemId) : "",
    name: String(item.name || "Gear").slice(0, 200),
    qtyOut: Math.max(0, Number(item.qtyOut) || 0),
    qtyBack: kind === "checkin" ? Math.max(0, Number(item.qtyBack) || 0) : null,
    condition: normalizeCondition(item.condition),
    notes: String(item.notes || "").slice(0, 500),
  };
}

function publicSignature(signature) {
  if (!signature || typeof signature !== "object") return null;
  if (!signature.signerName || !signature.signedAt) return null;
  return {
    signerName: String(signature.signerName).slice(0, 200),
    signedAt: signature.signedAt,
    acknowledgment: String(signature.acknowledgment || "").slice(0, 400),
    signedVia: signature.signedVia === "portal" ? "portal" : "owner_phone",
    signatureUrl: signature.signatureUrl || null,
    signatureData: signature.signatureData && String(signature.signatureData).startsWith("data:image/")
      ? signature.signatureData
      : null,
  };
}

function publicHandoff(handoff, kind, photoUrls = {}) {
  if (!handoff || typeof handoff !== "object") return null;
  const photos = (Array.isArray(handoff.photos) ? handoff.photos : []).slice(0, 24).map((photo) => ({
    id: photo.id,
    itemId: photo.itemId || null,
    takenAt: photo.takenAt || null,
    url: photoUrls[photo.id] || null,
  }));
  return {
    kind,
    items: (Array.isArray(handoff.items) ? handoff.items : []).map((item) => publicHandoffItem(item, kind)).filter(Boolean),
    notes: String(handoff.notes || "").slice(0, 2000),
    photos,
    signature: publicSignature({
      ...(handoff.signature || {}),
      signatureUrl: photoUrls.signature || handoff.signature?.signatureUrl || null,
    }),
    receiptSavedAt: handoff.receipt?.savedAt || null,
    acknowledgment: acknowledgmentFor(kind),
    signed: isHandoffSigned(handoff),
  };
}

async function signedUrlMap(supabase, userId, rentalId, rental) {
  const urls = {};
  const handoffs = rental?.handoffs && typeof rental.handoffs === "object" ? rental.handoffs : {};
  for (const kind of HANDOFF_KINDS) {
    const handoff = handoffs[kind];
    if (!handoff) continue;
    for (const photo of Array.isArray(handoff.photos) ? handoff.photos : []) {
      if (!photo?.id || !pathBelongsToRental(photo.path, userId, rentalId)) continue;
      try {
        const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(photo.path, SIGNED_URL_TTL_SEC);
        if (!error && data?.signedUrl) urls[photo.id] = data.signedUrl;
      } catch {
        /* bucket may not exist until the manual migration is applied */
      }
    }
    const sigPath = handoff.signature?.signaturePath;
    if (pathBelongsToRental(sigPath, userId, rentalId)) {
      try {
        const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(sigPath, SIGNED_URL_TTL_SEC);
        if (!error && data?.signedUrl) urls[`${kind}:signature`] = data.signedUrl;
      } catch {
        /* ignore */
      }
    }
  }
  return urls;
}

function publicHandoffsForRental(rental, urlMap = {}) {
  const handoffs = rental?.handoffs && typeof rental.handoffs === "object" ? rental.handoffs : {};
  const checkoutUrls = { ...urlMap, signature: urlMap["checkout:signature"] };
  const checkinUrls = { ...urlMap, signature: urlMap["checkin:signature"] };
  return {
    checkout: publicHandoff(handoffs.checkout, "checkout", checkoutUrls),
    checkin: publicHandoff(handoffs.checkin, "checkin", checkinUrls),
  };
}

function applyPortalHandoffSignature(rental, { kind, signerName, signatureData }) {
  if (!rental || typeof rental !== "object") return { ok: false, status: 404, error: "Rental not found" };
  if (!isHandoffKind(kind)) return { ok: false, status: 400, error: "Invalid handoff" };
  const current = rental.handoffs?.[kind];
  if (!current || typeof current !== "object") {
    return { ok: false, status: 404, error: "Handoff is not ready to sign yet" };
  }
  if (isHandoffSigned(current)) {
    return { ok: true, alreadySigned: true, rental, handoff: current };
  }
  const name = sanitizeSignerName(signerName);
  if (!name) return { ok: false, status: 400, error: "Missing signerName" };
  const signatureCheck = sanitizeSignatureData(signatureData);
  if (!signatureCheck.ok) return { ok: false, status: 400, error: signatureCheck.error };
  if (!signatureCheck.value) return { ok: false, status: 400, error: "Signature image required" };

  const signedAt = new Date().toISOString();
  const updatedHandoff = {
    ...current,
    kind,
    signature: {
      signerName: name,
      signedAt,
      acknowledgment: acknowledgmentFor(kind),
      signatureData: signatureCheck.value,
      signaturePath: current.signature?.signaturePath || null,
      signedVia: "portal",
    },
    receipt: current.receipt || {
      savedAt: signedAt,
      kind,
    },
  };
  const updatedRental = {
    ...rental,
    handoffs: {
      ...(rental.handoffs || {}),
      [kind]: updatedHandoff,
    },
  };
  return { ok: true, rental: updatedRental, handoff: updatedHandoff };
}

module.exports = {
  BUCKET,
  HANDOFF_KINDS,
  CHECKOUT_ACK,
  CHECKIN_ACK,
  isHandoffKind,
  acknowledgmentFor,
  isHandoffSigned,
  pathBelongsToRental,
  publicHandoff,
  publicHandoffsForRental,
  signedUrlMap,
  applyPortalHandoffSignature,
};
