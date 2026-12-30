/**
 * Portal contract signature payload checks.
 * Clients type a legal name; they may not submit HTML or huge blobs.
 */

const {
  CONSENT_TEXT,
  CONSENT_TEXT_VERSION,
  clientSignReadiness,
  hashContractSnapshot,
  ownerHasSigned,
  ownerSignReadiness,
  sanitizeTypedName,
} = require("./contractSigning");

const MAX_SIGNATURE_CHARS = 400_000;
const DATA_URL_RE = /^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=\s]+$/i;

function sanitizeSignerName(raw) {
  return sanitizeTypedName(raw).slice(0, 200);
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

function requestUserAgent(req) {
  const raw = req?.headers?.["user-agent"];
  return typeof raw === "string" ? raw.slice(0, 400) : "";
}

function validateClientTypedSign(contract, body) {
  const typedName = sanitizeSignerName(body?.signerName || body?.typedName);
  const consent = body?.esignConsent === true || body?.consent === true;
  const confirmMismatch = body?.confirmNameMismatch === true;
  const expectedName = contract?.client || contract?.clientName || "";
  const ready = clientSignReadiness({
    typedName,
    expectedName,
    consent,
    confirmMismatch,
  });
  if (!ready.ok) return { ok: false, error: ready.reason || "Could not sign", mismatch: !!ready.mismatch };
  if (!ownerHasSigned(contract) && !(contract?.status === "Signed" || contract?.signedBy)) {
    return { ok: false, error: "This contract is not ready to sign yet." };
  }
  if (contract?.ownerSignature?.snapshotHash) {
    const current = hashContractSnapshot(contract);
    if (contract.ownerSignature.snapshotHash !== current) {
      return { ok: false, error: "This contract changed after it was signed. Ask your DJ to send the updated agreement." };
    }
  }
  return { ok: true, typedName: ready.typedName, mismatch: !!ready.mismatch };
}

function validateOwnerTypedSign({ typedName, expectedName, consent, confirmMismatch }) {
  const ready = ownerSignReadiness({
    typedName: sanitizeSignerName(typedName),
    expectedName,
    consent: consent === true,
    confirmMismatch: confirmMismatch === true,
  });
  if (!ready.ok) return { ok: false, error: ready.reason || "Could not sign", mismatch: !!ready.mismatch };
  return { ok: true, typedName: ready.typedName, mismatch: !!ready.mismatch };
}

function applyClientSignature(contract, { signerName, signatureData, signedAt, audit = {} }) {
  const whenDisplay = signedAt || serverSignedAt();
  const signedAtIso = audit.signedAt || new Date().toISOString();
  const snapshotHash = contract?.ownerSignature?.snapshotHash || hashContractSnapshot(contract);
  const clientSignature = {
    typedName: signerName,
    role: "client",
    signedAt: signedAtIso,
    ip: audit.ip || "",
    userAgent: String(audit.userAgent || "").slice(0, 400),
    consentTextVersion: CONSENT_TEXT_VERSION,
    consentText: CONSENT_TEXT,
    snapshotHash,
    nameMismatchConfirmed: !!audit.nameMismatchConfirmed,
  };
  const logEntry = {
    time: new Date().toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit" }),
    action: `Signed by ${signerName}`,
    color: "#16A34A",
  };
  const signed = {
    ...contract,
    status: "Signed",
    signed: whenDisplay,
    signedDate: whenDisplay,
    signedAt: signedAtIso,
    signedBy: signerName,
    signatureDrawn: true,
    clientSignature,
    ...(signatureData != null ? { signatureData } : {}),
    openLog: [...(Array.isArray(contract.openLog) ? contract.openLog : []), logEntry],
  };
  if (signed.signedSnapshot && signed.signedSnapshot.filledBody != null) {
    return {
      ...signed,
      signedSnapshot: {
        ...signed.signedSnapshot,
        signedBy: signerName,
        signedAt: signedAtIso,
        clientSignature,
        ownerSignature: contract.ownerSignature || signed.signedSnapshot.ownerSignature || null,
        snapshotHash,
      },
    };
  }
  return {
    ...signed,
    signedSnapshot: {
      filledBody: contract.filledBody || contract.content || "",
      name: contract.name || contract.title || "Contract",
      client: contract.client || "",
      email: contract.email || contract.clientEmail || "",
      event: contract.event || contract.eventName || "",
      eventDate: contract.eventDate || "",
      value: contract.value ?? contract.total ?? null,
      headerConfig: contract.headerConfig || null,
      signedBy: signerName,
      signedAt: signedAtIso,
      signatureData: signatureData != null ? signatureData : (contract.signatureData || null),
      djSigned: !!contract.djSigned,
      djSignedBy: contract.djSignedBy || null,
      djSignedDate: contract.djSignedDate || null,
      ownerSignature: contract.ownerSignature || null,
      clientSignature,
      snapshotHash,
      frozenAt: signedAtIso,
    },
  };
}

async function insertContractSignature(supabase, row) {
  if (!supabase || !row?.user_id || !row?.contract_id) return { ok: false, skipped: true };
  try {
    const { error } = await supabase.from("contract_signatures").insert(row);
    if (error) {
      const msg = String(error.message || error.code || "");
      if (/does not exist|schema cache|Could not find the table/i.test(msg)) {
        return { ok: false, skipped: true };
      }
      console.warn("contract_signatures insert skipped:", msg);
      return { ok: false, skipped: true };
    }
    return { ok: true };
  } catch (err) {
    console.warn("contract_signatures insert error:", err?.message || err);
    return { ok: false, skipped: true };
  }
}

module.exports = {
  MAX_SIGNATURE_CHARS,
  sanitizeSignerName,
  sanitizeSignatureData,
  serverSignedAt,
  requestUserAgent,
  validateClientTypedSign,
  validateOwnerTypedSign,
  applyClientSignature,
  insertContractSignature,
};
