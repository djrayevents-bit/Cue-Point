/** Typed-name contract signatures, owner formal sign, send gating, and audit hashes. */

const CONSENT_TEXT_VERSION = "esign-ueta-v1";
const CONSENT_TEXT =
  "I agree to use electronic records and signatures. This electronic signature has the same effect as a handwritten signature under the federal E-SIGN Act and applicable Uniform Electronic Transactions Act.";
const LEGACY_SIGNED_NOTE = "signed before typed-signature update";
const SIGNATURE_FONT = '"Segoe Script", "Apple Chancery", "Snell Roundhand", "Brush Script MT", cursive';

const TERM_KEYS = [
  "name",
  "title",
  "client",
  "email",
  "clientEmail",
  "event",
  "eventName",
  "eventDate",
  "value",
  "total",
  "filledBody",
  "content",
  "headerConfig",
];

function collapseSpaces(value) {
  return String(value || "").replace(/\s+/g, " ").trim();
}

function normalizeLegalName(value) {
  return collapseSpaces(value)
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function nameParts(value) {
  return normalizeLegalName(value).split(" ").filter(Boolean);
}

function hasFirstAndLastName(value) {
  return nameParts(value).length >= 2;
}

function namesMatch(typed, expected) {
  const a = normalizeLegalName(typed);
  const b = normalizeLegalName(expected);
  if (!a || !b) return false;
  return a === b;
}

function clientNameOnContract(contract) {
  return collapseSpaces(contract?.client || contract?.clientName || contract?.signedSnapshot?.client || "");
}

function sanitizeTypedName(raw) {
  return collapseSpaces(raw).slice(0, 200);
}

function canonicalValue(value) {
  if (value == null) return null;
  if (Array.isArray(value)) return value.map(canonicalValue);
  if (typeof value === "object") {
    const out = {};
    for (const key of Object.keys(value).sort()) out[key] = canonicalValue(value[key]);
    return out;
  }
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "boolean") return value;
  return String(value);
}

function contractTermsPayload(contract) {
  const src = contract && typeof contract === "object" ? contract : {};
  const payload = {};
  for (const key of TERM_KEYS) {
    if (src[key] != null && src[key] !== "") payload[key] = canonicalValue(src[key]);
  }
  payload.filledBody = String(src.filledBody || src.content || "");
  payload.client = String(src.client || src.clientName || "");
  payload.name = String(src.name || src.title || "Contract");
  return canonicalValue(payload);
}

function canonicalJson(value) {
  return JSON.stringify(canonicalValue(value));
}

/** Compact SHA-256 so owner signing can hash synchronously in the browser. */
function sha256Hex(message) {
  const bytes = utf8Bytes(String(message || ""));
  const hash = sha256Bytes(bytes);
  return hash.map((b) => b.toString(16).padStart(2, "0")).join("");
}

function hashContractSnapshot(contractOrSnapshot) {
  return sha256Hex(canonicalJson(contractTermsPayload(contractOrSnapshot)));
}

function shortHash(hash) {
  const raw = String(hash || "");
  if (raw.length < 12) return raw;
  return `${raw.slice(0, 8)}…${raw.slice(-4)}`;
}

function maskIp(ip) {
  const raw = String(ip || "").trim();
  if (!raw || raw === "unknown") return "";
  if (raw.includes(":")) {
    const parts = raw.split(":").filter(Boolean);
    if (parts.length <= 2) return `${parts[0] || ""}:…`;
    return `${parts.slice(0, 2).join(":")}:…`;
  }
  const parts = raw.split(".");
  if (parts.length === 4) return `${parts[0]}.${parts[1]}.x.x`;
  return "x.x.x.x";
}

function formatNyTimestamp(iso) {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return String(iso);
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York",
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZoneName: "short",
  }).format(date);
}

function ownerSignatureFromBusiness(business) {
  const sig = business?.ownerSignature;
  if (!sig || typeof sig !== "object") return null;
  const legalName = sanitizeTypedName(sig.legalName);
  const title = collapseSpaces(sig.title).slice(0, 80);
  if (!legalName) return null;
  return {
    legalName,
    title: title || "Owner",
    consentedAt: sig.consentedAt || null,
    consentVersion: sig.consentVersion || CONSENT_TEXT_VERSION,
  };
}

/** Saved name/title may prefill the sign form. They never sign a contract by themselves. */
function ownerPrefillFromBusiness(business, profile) {
  const saved = ownerSignatureFromBusiness(business);
  const legalName = saved?.legalName || sanitizeTypedName(profile?.fullName || "");
  const title = saved?.title || collapseSpaces(business?.documentBusinessName || business?.name || "").slice(0, 80) || "Owner";
  return { legalName, title };
}

function ownerExpectedName(business, profile) {
  return collapseSpaces(
    business?.ownerSignature?.legalName
    || profile?.fullName
    || "",
  );
}

function ownerSignatureReady(business) {
  return !!ownerSignatureFromBusiness(business)?.legalName;
}

function businessForContract(businesses, contract) {
  const list = Array.isArray(businesses) ? businesses : [];
  const id = contract?.businessId;
  if (id) {
    const match = list.find((row) => String(row?.id) === String(id));
    if (match) return match;
  }
  return list[0] || null;
}

function contractIsClientSigned(contract) {
  if (!contract) return false;
  return contract.status === "Signed" || !!contract.signedBy || !!contract.signed;
}

function isLegacyClientSignature(contract) {
  if (!contractIsClientSigned(contract)) return false;
  return !contract?.clientSignature?.typedName && !contract?.signedSnapshot?.clientSignature?.typedName;
}

function isLegacyOwnerSignature(contract) {
  if (!contract?.djSigned && !contract?.ownerSignature?.typedName) return false;
  return !contract?.ownerSignature?.typedName && !contract?.signedSnapshot?.ownerSignature?.typedName;
}

function ownerHasSigned(contract) {
  if (!contract) return false;
  if (contract.ownerSignature?.typedName && contract.ownerSignature?.snapshotHash) {
    const current = hashContractSnapshot(contract);
    return contract.ownerSignature.snapshotHash === current;
  }
  return !!contract.djSigned;
}

function canSendContract(contract) {
  if (!contract) return false;
  if (contractIsClientSigned(contract)) return true;
  return ownerHasSigned(contract);
}

function ownerFacingStatusLabel(contract) {
  if (!contract) return "Draft";
  if (contractIsClientSigned(contract)) return "Signed";
  if (!ownerHasSigned(contract)) return "Awaiting your signature";
  if (String(contract.status || "") === "Draft") return "Draft · Owner signed";
  return "Awaiting client signature";
}

function contractWasShared(contract) {
  if (!contract) return false;
  if (contractIsClientSigned(contract)) return true;
  if (contract.sent) return true;
  return String(contract.status || "Draft") !== "Draft";
}

function canShowContractOnPortal(contract) {
  if (!contract) return false;
  if (contractIsClientSigned(contract)) return true;
  if (!contractWasShared(contract)) return false;
  if (ownerHasSigned(contract)) return true;
  // Already-shared contracts from before this update stay visible until the owner signs.
  return !contract.requireOwnerSignature;
}

function termsChanged(previous, next) {
  if (!previous || !next) return true;
  return hashContractSnapshot(previous) !== hashContractSnapshot(next);
}

function invalidateOwnerSignature(contract) {
  if (!contract || typeof contract !== "object") return contract;
  if (contractIsClientSigned(contract)) return contract;
  const next = { ...contract };
  next.djSigned = false;
  next.djSignedBy = null;
  next.djSignedDate = null;
  next.ownerSignature = null;
  if (next.ownerSignedSnapshot) next.ownerSignedSnapshot = null;
  return next;
}

function applyOwnerSignature(contract, ownerSig, audit = {}) {
  if (!contract || typeof contract !== "object") return contract;
  if (contractIsClientSigned(contract)) return contract;
  const ready = ownerSig && ownerSig.legalName ? ownerSig : null;
  if (!ready) return contract;
  const snapshotHash = hashContractSnapshot(contract);
  const signedAt = audit.signedAt || new Date().toISOString();
  const displayDate = formatNyTimestamp(signedAt);
  const typedName = ready.legalName;
  const title = ready.title || "Owner";
  const signature = {
    typedName,
    title,
    role: "owner",
    signedAt,
    ip: audit.ip || "",
    userAgent: String(audit.userAgent || "").slice(0, 400),
    consentTextVersion: ready.consentVersion || CONSENT_TEXT_VERSION,
    consentText: CONSENT_TEXT,
    snapshotHash,
    autoApplied: audit.autoApplied === true,
    nameMismatchConfirmed: !!audit.nameMismatchConfirmed,
  };
  return {
    ...contract,
    djSigned: true,
    djSignedBy: title ? `${typedName}, ${title}` : typedName,
    djSignedDate: displayDate,
    ownerSignature: signature,
    ownerSignedSnapshot: {
      ...contractTermsPayload(contract),
      snapshotHash,
      frozenAt: signedAt,
    },
    openLog: [
      ...(Array.isArray(contract.openLog) ? contract.openLog : []),
      { time: "Just now", action: `Signed by ${typedName} (owner)`, color: "#6C4DF6" },
    ],
  };
}

function reconcileOwnerSignature(contract, { partner = false, previous = null } = {}) {
  if (!contract || typeof contract !== "object") return contract;
  if (partner) return contract;
  if (contractIsClientSigned(contract)) return contract;

  const currentHash = hashContractSnapshot(contract);
  const signedHash = contract.ownerSignature?.snapshotHash || null;
  const alreadyCurrent = !!(contract.ownerSignature?.typedName && signedHash === currentHash);

  if (alreadyCurrent) {
    return contract.requireOwnerSignature ? contract : { ...contract, requireOwnerSignature: true };
  }

  // Legacy owner marks without a typed snapshot stay valid until the terms change.
  if (contract.djSigned && !contract.ownerSignature?.typedName) {
    if (previous && termsChanged(previous, contract)) {
      return { ...invalidateOwnerSignature(contract), requireOwnerSignature: true };
    }
    return contract.requireOwnerSignature ? contract : { ...contract, requireOwnerSignature: true };
  }

  let next = contract;
  if (contract.djSigned || contract.ownerSignature) {
    next = invalidateOwnerSignature(contract);
  } else if (previous && termsChanged(previous, contract) && (previous.djSigned || previous.ownerSignature)) {
    next = invalidateOwnerSignature(contract);
  }

  return { ...next, requireOwnerSignature: true };
}

function clientSignReadiness({ typedName, expectedName, consent, confirmMismatch }) {
  const name = sanitizeTypedName(typedName);
  if (!hasFirstAndLastName(name)) {
    return { ok: false, reason: "Enter your first and last name." };
  }
  if (!consent) {
    return { ok: false, reason: "Confirm electronic signature consent." };
  }
  const matches = namesMatch(name, expectedName);
  if (!matches && !confirmMismatch) {
    return { ok: false, reason: "Confirm the name you are signing as.", mismatch: true };
  }
  return { ok: true, mismatch: !matches, typedName: name };
}

function ownerSignReadiness({ typedName, expectedName, consent, confirmMismatch }) {
  const name = sanitizeTypedName(typedName);
  if (!hasFirstAndLastName(name)) {
    return { ok: false, reason: "Enter your first and last name." };
  }
  if (!consent) {
    return { ok: false, reason: "Confirm electronic signature consent." };
  }
  if (!expectedName) return { ok: true, mismatch: false, typedName: name };
  const matches = namesMatch(name, expectedName);
  if (!matches && !confirmMismatch) {
    return { ok: false, reason: "Confirm the name you are signing as.", mismatch: true };
  }
  return { ok: true, mismatch: !matches, typedName: name };
}

function publicSignatureAudit(signature, { clientCopy = false } = {}) {
  if (!signature || typeof signature !== "object" || !signature.typedName) return null;
  return {
    typedName: signature.typedName,
    title: signature.title || "",
    role: signature.role || "",
    signedAt: signature.signedAt || "",
    signedAtDisplay: formatNyTimestamp(signature.signedAt),
    ip: clientCopy ? maskIp(signature.ip) : (signature.ip || ""),
    consentTextVersion: signature.consentTextVersion || "",
    snapshotHash: signature.snapshotHash || "",
    snapshotHashShort: shortHash(signature.snapshotHash),
    legacy: false,
  };
}

function auditLine(signature, { clientCopy = false, legacy = false } = {}) {
  if (legacy) return LEGACY_SIGNED_NOTE;
  const pub = publicSignatureAudit(signature, { clientCopy });
  if (!pub) return "";
  const bits = [
    "Signed electronically",
    pub.signedAtDisplay,
    pub.ip ? `IP ${pub.ip}` : "",
    pub.snapshotHashShort ? `Document ${pub.snapshotHashShort}` : "",
  ].filter(Boolean);
  return bits.join(" · ");
}

function utf8Bytes(str) {
  if (typeof TextEncoder !== "undefined") return new TextEncoder().encode(str);
  const out = [];
  for (let i = 0; i < str.length; i += 1) {
    let c = str.charCodeAt(i);
    if (c < 0x80) out.push(c);
    else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 0x3f));
    else if (c >= 0xd800 && c <= 0xdbff) {
      const extra = str.charCodeAt(++i);
      const cp = 0x10000 + ((c & 0x3ff) << 10) + (extra & 0x3ff);
      out.push(0xf0 | (cp >> 18), 0x80 | ((cp >> 12) & 0x3f), 0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f));
    } else out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 0x3f), 0x80 | (c & 0x3f));
  }
  return Uint8Array.from(out);
}

function sha256Bytes(bytes) {
  const K = SHA256_K;
  const h = [
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
    0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
  ];
  const bitLen = bytes.length * 8;
  const withPad = new Uint8Array(((bytes.length + 9 + 63) >> 6) << 6);
  withPad.set(bytes);
  withPad[bytes.length] = 0x80;
  const view = new DataView(withPad.buffer);
  view.setUint32(withPad.length - 4, bitLen >>> 0);
  view.setUint32(withPad.length - 8, Math.floor(bitLen / 0x100000000));

  const w = new Uint32Array(64);
  for (let i = 0; i < withPad.length; i += 64) {
    for (let t = 0; t < 16; t += 1) w[t] = view.getUint32(i + t * 4);
    for (let t = 16; t < 64; t += 1) {
      const s0 = ror(w[t - 15], 7) ^ ror(w[t - 15], 18) ^ (w[t - 15] >>> 3);
      const s1 = ror(w[t - 2], 17) ^ ror(w[t - 2], 19) ^ (w[t - 2] >>> 10);
      w[t] = (w[t - 16] + s0 + w[t - 7] + s1) >>> 0;
    }
    let [a, b, c, d, e, f, g, hh] = h;
    for (let t = 0; t < 64; t += 1) {
      const S1 = ror(e, 6) ^ ror(e, 11) ^ ror(e, 25);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (hh + S1 + ch + K[t] + w[t]) >>> 0;
      const S0 = ror(a, 2) ^ ror(a, 13) ^ ror(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;
      hh = g; g = f; f = e; e = (d + temp1) >>> 0;
      d = c; c = b; b = a; a = (temp1 + temp2) >>> 0;
    }
    h[0] = (h[0] + a) >>> 0;
    h[1] = (h[1] + b) >>> 0;
    h[2] = (h[2] + c) >>> 0;
    h[3] = (h[3] + d) >>> 0;
    h[4] = (h[4] + e) >>> 0;
    h[5] = (h[5] + f) >>> 0;
    h[6] = (h[6] + g) >>> 0;
    h[7] = (h[7] + hh) >>> 0;
  }
  const out = [];
  for (const n of h) out.push((n >>> 24) & 0xff, (n >>> 16) & 0xff, (n >>> 8) & 0xff, n & 0xff);
  return out;
}

function ror(n, s) {
  return ((n >>> s) | (n << (32 - s))) >>> 0;
}

const SHA256_K = [
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
];

module.exports = {
  CONSENT_TEXT_VERSION,
  CONSENT_TEXT,
  LEGACY_SIGNED_NOTE,
  SIGNATURE_FONT,
  collapseSpaces,
  normalizeLegalName,
  nameParts,
  hasFirstAndLastName,
  namesMatch,
  clientNameOnContract,
  sanitizeTypedName,
  contractTermsPayload,
  canonicalJson,
  sha256Hex,
  hashContractSnapshot,
  shortHash,
  maskIp,
  formatNyTimestamp,
  ownerSignatureFromBusiness,
  ownerPrefillFromBusiness,
  ownerExpectedName,
  ownerSignatureReady,
  businessForContract,
  contractIsClientSigned,
  isLegacyClientSignature,
  isLegacyOwnerSignature,
  ownerHasSigned,
  canSendContract,
  ownerFacingStatusLabel,
  contractWasShared,
  canShowContractOnPortal,
  termsChanged,
  invalidateOwnerSignature,
  applyOwnerSignature,
  reconcileOwnerSignature,
  clientSignReadiness,
  ownerSignReadiness,
  publicSignatureAudit,
  auditLine,
};
