/**
 * Rental client portal API (separate from event /api/portal-data).
 * Token index: rentalQToken:<token> / rentalQuestionnaireTokens blob.
 *
 * Writes are action-scoped only (ensureInstance / submitAnswers / signContract).
 * Clients cannot bulk-replace questionnaireInstances (prevents cross-tenant clobber).
 */
const { createClient } = require("@supabase/supabase-js");
const { resolveRentalAccess } = require("./_lib/rentalQTokens");
const { publicPortalInvoice } = require("./_lib/invoicePublic");
const { isRateLimited, clientIp } = require("./_lib/rateLimit");
const { applyCors } = require("./_lib/cors");
const { brandingProfileForRecord } = require("./_lib/businesses");
const { publicQuestionnaireTemplate, publicQuestionnaireInstance } = require("./_lib/publicProfile");
const {
  sanitizeSignatureData,
  serverSignedAt,
  requestUserAgent,
  validateClientTypedSign,
  applyClientSignature,
  insertContractSignature,
} = require("./_lib/signature");
const {
  canShowContractOnPortal,
  publicSignatureAudit,
  isLegacyClientSignature,
  isLegacyOwnerSignature,
} = require("./_lib/contractSigning");
const { appendPortalMessage, publicPortalMessage, publicPortalMessages } = require("./_lib/portalMessages");
const {
  applyPortalHandoffSignature,
  publicHandoffsForRental,
  signedUrlMap,
} = require("./_lib/rentalHandoff");

const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY
);

const PUBLIC_DJ_PROFILE_FIELDS = [
  "brandColor",
  "businessName",
  "djName",
  "logoPhoto",
  "bgPhoto",
  "fullName",
  "city",
  "market",
  "location",
  "phone",
  "email",
  "website",
  "venmo",
  "address",
  "paymentTerms",
];

function publicDjProfile(profile) {
  if (!profile || typeof profile !== "object") return {};
  const out = {};
  for (const key of PUBLIC_DJ_PROFILE_FIELDS) {
    if (profile[key] != null && profile[key] !== "") out[key] = profile[key];
  }
  return out;
}

function isRentalInstance(q) {
  return !!(q && (q.kind === "rental" || (q.rentalId != null && q.rentalId !== "")));
}

function sameRentalQ(rec, rentalId) {
  if (!isRentalInstance(rec)) return false;
  return String(rec.rentalId) === String(rentalId);
}

function linksToRental(rec, rentalId) {
  if (!rec) return false;
  if (rec.rentalId != null && String(rec.rentalId) === String(rentalId)) return true;
  return false;
}

function publicRental(rental) {
  if (!rental || typeof rental !== "object") return null;
  const venueFull = rental.venueFull || {};
  return {
    id: rental.id,
    name: rental.eventName || rental.name || rental.client || "Rental",
    eventName: rental.eventName || rental.name || "",
    client: rental.client || "",
    email: rental.email || "",
    phone: rental.phone || "",
    startDate: rental.startDate || "",
    endDate: rental.endDate || "",
    pickupTime: rental.pickupTime || "",
    returnTime: rental.returnTime || "",
    fulfillmentType: rental.fulfillmentType || "",
    returnPickupOption: rental.returnPickupOption || "",
    venue: venueFull.name || rental.venue || "",
    venueAddress: [venueFull.address, venueFull.city, venueFull.state, venueFull.zip].filter(Boolean).join(", "),
    venueRoom: venueFull.room || "",
    items: Array.isArray(rental.items)
      ? rental.items.map((it) => ({
          name: it.name || "Gear",
          qty: Number(it.qty) || 1,
          category: it.category || "Other",
        }))
      : [],
    invoiceId: rental.invoiceId || null,
    contractId: rental.contractId || null,
    depositHeld: rental.depositHeld ?? null,
  };
}

function publicContract(c) {
  if (!c) return null;
  if (!canShowContractOnPortal(c) && c.status !== "Signed" && !c.signedBy) return null;
  const snap = c.signedSnapshot && typeof c.signedSnapshot === "object" ? c.signedSnapshot : null;
  return {
    id: c.id,
    name: c.name || "Rental agreement",
    status: c.status || "Draft",
    client: c.client || "",
    value: c.value ?? c.total ?? null,
    filledBody: snap?.filledBody || c.filledBody || "",
    signed: c.signed || null,
    signedBy: c.signedBy || null,
    signedAt: c.signedAt || c.signedDate || null,
    signatureData: c.signatureData || null,
    djSigned: !!c.djSigned,
    djSignedBy: c.djSignedBy || null,
    djSignedDate: c.djSignedDate || null,
    ownerSignature: publicSignatureAudit(snap?.ownerSignature || c.ownerSignature, { clientCopy: true }),
    clientSignature: publicSignatureAudit(snap?.clientSignature || c.clientSignature, { clientCopy: true }),
    legacyClientSignature: isLegacyClientSignature(c),
    legacyOwnerSignature: isLegacyOwnerSignature(c),
    snapshotHash: snap?.snapshotHash || c.ownerSignature?.snapshotHash || c.clientSignature?.snapshotHash || null,
    headerConfig: c.headerConfig || null,
    rentalId: c.rentalId || null,
  };
}

function publicInvoice(inv) {
  return publicPortalInvoice(inv);
}

function sanitizeAnswers(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const out = {};
  for (const [qid, val] of Object.entries(raw)) {
    const key = String(qid).slice(0, 120);
    if (!key) continue;
    if (val == null) {
      out[key] = { answer: "" };
      continue;
    }
    if (typeof val === "object" && !Array.isArray(val)) {
      const answer = val.answer;
      out[key] = {
        answer: typeof answer === "string"
          ? answer.slice(0, 200_000)
          : Array.isArray(answer)
            ? answer.slice(0, 40).map((x) => (typeof x === "string" ? x.slice(0, 5000) : String(x ?? "").slice(0, 500)))
            : String(answer ?? "").slice(0, 200_000),
      };
    } else {
      out[key] = { answer: String(val).slice(0, 200_000) };
    }
  }
  return out;
}

function strField(v, max = 200) {
  return String(v == null ? "" : v).trim().slice(0, max);
}

module.exports = async function handler(req, res) {
  applyCors(req, res, { methods: "POST, OPTIONS", headers: "Content-Type" });
  if (req.method === "OPTIONS") return res.status(200).end();
  if (req.method === "GET") {
    return res.status(405).json({ error: "Use POST with token in body" });
  }
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const ip = clientIp(req);
  if (await isRateLimited(`rental-portal:ip:${ip}`, { limit: 60, windowMs: 60 * 1000 })) {
    return res.status(429).json({ error: "Too many requests. Please wait a moment." });
  }

  const rentalId = req.body?.rentalId;
  const token = req.body?.token;
  if (!rentalId || !token) return res.status(400).json({ error: "Missing params" });
  const id = String(rentalId);
  const tokenKey = String(token).slice(0, 128);

  // Rate-limit by token BEFORE resolve — index lookup only; no legacy table scan (Strix).
  if (await isRateLimited(`rental-q:${ip}:${tokenKey}`, { limit: 30, windowMs: 60 * 1000 })) {
    return res.status(429).json({ error: "Too many requests. Please wait a moment." });
  }

  let access;
  try {
    access = await resolveRentalAccess(supabase, rentalId, token);
  } catch (e) {
    console.error("Rental portal token resolve error:", e);
    return res.status(500).json({ error: "DB error" });
  }
  if (!access?.djUserId) return res.status(401).json({ error: "Invalid token" });
  const djUserId = access.djUserId;
  const formOnly = access.scope === "form";

  const { action } = req.body || {};
  const isWrite = action === "submitAnswers" || action === "signContract" || action === "signHandoff" || action === "ensureInstance" || action === "sendPortalMessage";
  if (formOnly && action && action !== "load" && action !== "submitAnswers" && action !== "ensureInstance") {
    return res.status(403).json({ error: "This form link can only open the rental form." });
  }
  if (isWrite) {
    if (await isRateLimited(`rental-portal:write:${ip}:${id}`, { limit: 20, windowMs: 60 * 1000 })) {
      return res.status(429).json({ error: "Too many requests. Please wait a moment." });
    }
  }

  const readKeys = [
    "djProfile",
    "businesses",
    "rentals",
    "questionnaireInstances",
    "customQuestionnaires",
    "contracts",
    "invoices",
  ];
  const { data: rows, error } = await supabase
    .from("user_data").select("key, value").eq("user_id", djUserId).in("key", readKeys);
  if (error) return res.status(500).json({ error: "DB error" });

  const blob = {};
  for (const r of (rows || [])) blob[r.key] = r.value;

  const arr = (x) => (Array.isArray(x) ? x : []);
  const thisRental = arr(blob.rentals).find((r) => String(r.id) === id) || null;
  const questionnaireInstances = arr(blob.questionnaireInstances)
    .filter((q) => sameRentalQ(q, id))
    .map(publicQuestionnaireInstance)
    .filter(Boolean);
  const contracts = arr(blob.contracts)
    .filter((c) => linksToRental(c, id) || (thisRental?.contractId != null && String(c.id) === String(thisRental.contractId)))
    .map(publicContract)
    .filter(Boolean);
  const invoices = formOnly
    ? []
    : arr(blob.invoices)
      .filter((inv) => linksToRental(inv, id) || (thisRental?.invoiceId != null && String(inv.id) === String(thisRental.invoiceId)))
      .map(publicInvoice)
      .filter(Boolean);

  const buildLoadPayload = async () => {
    if (formOnly) {
      return {
        djProfile: publicDjProfile(brandingProfileForRecord(blob.djProfile, blob.businesses, thisRental, { rentals: blob.rentals })),
        customQuestionnaires: arr(blob.customQuestionnaires).map(publicQuestionnaireTemplate).filter(Boolean),
        rental: publicRental(thisRental),
        handoffs: { checkout: null, checkin: null },
        questionnaireInstances,
        contracts: [],
        invoices: [],
        messages: [],
        formOnly: true,
        portalSettings: {
          allowContract: false,
          allowQuestionnaire: true,
          allowPayments: false,
          welcomeMsg: "",
        },
      };
    }
    const urls = thisRental ? await signedUrlMap(supabase, djUserId, id, thisRental) : {};
    return {
      djProfile: publicDjProfile(brandingProfileForRecord(blob.djProfile, blob.businesses, thisRental, { rentals: blob.rentals })),
      customQuestionnaires: arr(blob.customQuestionnaires).map(publicQuestionnaireTemplate).filter(Boolean),
      rental: publicRental(thisRental),
      handoffs: publicHandoffsForRental(thisRental, urls),
      questionnaireInstances,
      contracts,
      invoices,
      messages: publicPortalMessages(thisRental?.portalMessages),
      formOnly: false,
      portalSettings: {
        allowContract: true,
        allowQuestionnaire: true,
        allowPayments: false,
        welcomeMsg: "",
      },
    };
  };

  if (!action || action === "load") {
    return res.status(200).json(await buildLoadPayload());
  }

  if (action === "ensureInstance") {
    const existing = arr(blob.questionnaireInstances);
    const idx = existing.findIndex((q) => sameRentalQ(q, id));
    if (idx >= 0) {
      return res.status(200).json({ ok: true, instance: publicQuestionnaireInstance(existing[idx]), created: false });
    }
    if (!thisRental) return res.status(404).json({ error: "Rental not found" });

    const templateId = strField(req.body?.templateId, 120) || "led_poster";
    const name = strField(req.body?.name, 200) || `${thisRental.eventName || thisRental.name || "Rental"} questionnaire`;
    const questions = Array.isArray(req.body?.questions) ? req.body.questions.slice(0, 200) : [];
    const sections = Array.isArray(req.body?.sections) ? req.body.sections.slice(0, 50) : [];
    const shareToken = strField(req.body?.shareToken, 64) || `rq_${Date.now().toString(36)}`;

    // Server-owned id only; never accept client id / eventId / recipientEmail (Strix).
    const instance = {
      id: `rq_${Date.now()}`,
      kind: "rental",
      rentalId: id,
      shareToken,
      name,
      client: strField(thisRental.client, 200),
      templateId,
      status: "Draft",
      answers: {},
      questions,
      sections,
      createdAt: new Date().toISOString(),
      sentAt: null,
      submittedAt: null,
    };
    delete instance.eventId;
    delete instance.linkedEventId;
    delete instance.recipientEmail;
    const merged = [...existing, instance];
    const { error: writeErr } = await supabase.from("user_data").upsert(
      { user_id: djUserId, key: "questionnaireInstances", value: merged, updated_at: new Date().toISOString() },
      { onConflict: "user_id,key" }
    );
    if (writeErr) return res.status(500).json({ error: "Could not save" });
    return res.status(200).json({ ok: true, instance: publicQuestionnaireInstance(instance), created: true });
  }

  if (action === "submitAnswers") {
    const answers = sanitizeAnswers(req.body?.answers);
    const instanceId = req.body?.instanceId;
    if (!Object.keys(answers).length && req.body?.answers == null) {
      return res.status(400).json({ error: "Missing answers" });
    }
    const existing = arr(blob.questionnaireInstances);
    let idx = -1;
    if (instanceId != null && instanceId !== "") {
      idx = existing.findIndex(
        (q) => String(q.id) === String(instanceId) && sameRentalQ(q, id)
      );
      if (idx < 0) {
        // Do not fall through to another rental's / another instance's row.
        return res.status(404).json({ error: "Questionnaire not found" });
      }
    } else {
      idx = existing.findIndex((q) => sameRentalQ(q, id));
    }
    if (idx < 0) return res.status(404).json({ error: "Questionnaire not found" });

    const current = existing[idx];
    // Only merge answers — never accept client-supplied replacement of the whole instance list.
    const updated = {
      ...current,
      kind: "rental",
      rentalId: id,
      answers: { ...(current.answers || {}), ...answers },
      status: "Completed",
      submittedAt: new Date().toISOString(),
    };
    delete updated.eventId;
    delete updated.linkedEventId;
    delete updated.recipientEmail;
    const merged = existing.map((q, i) => (i === idx ? updated : q));
    const { error: writeErr } = await supabase.from("user_data").upsert(
      { user_id: djUserId, key: "questionnaireInstances", value: merged, updated_at: new Date().toISOString() },
      { onConflict: "user_id,key" }
    );
    if (writeErr) return res.status(500).json({ error: "Could not save" });
    return res.status(200).json({ ok: true, instance: publicQuestionnaireInstance(updated) });
  }

  if (action === "sendPortalMessage") {
    if (await isRateLimited(`rental-msg:${clientIp(req)}:${id}`, { limit: 8, windowMs: 60 * 1000 })) {
      return res.status(429).json({ error: "Too many messages. Please wait a moment." });
    }
    if (!thisRental) return res.status(404).json({ error: "Rental not found" });
    const appended = appendPortalMessage(thisRental.portalMessages, {
      sender: "client",
      text: req.body?.text,
    });
    if (!appended.ok) return res.status(400).json({ error: appended.error });
    const rentals = arr(blob.rentals).map((row) => (
      String(row.id) === id ? { ...row, portalMessages: appended.messages } : row
    ));
    const { error: writeErr } = await supabase.from("user_data").upsert(
      { user_id: djUserId, key: "rentals", value: rentals, updated_at: new Date().toISOString() },
      { onConflict: "user_id,key" }
    );
    if (writeErr) return res.status(500).json({ error: "Could not save" });
    return res.status(200).json({
      ok: true,
      message: publicPortalMessage(appended.message),
      messages: publicPortalMessages(appended.messages),
    });
  }

  if (action === "signContract") {
    const contractId = req.body?.contractId;
    const signatureCheck = sanitizeSignatureData(req.body?.signatureData);
    if (!signatureCheck.ok) {
      return res.status(400).json({ error: signatureCheck.error });
    }
    const signatureData = signatureCheck.value;
    const signedAt = serverSignedAt();
    if (!contractId) {
      return res.status(400).json({ error: "Missing contractId or signerName" });
    }
    const existing = arr(blob.contracts);
    const idx = existing.findIndex((c) => String(c?.id) === String(contractId));
    if (idx < 0) return res.status(404).json({ error: "Contract not found" });
    const current = existing[idx];
    const belongs =
      linksToRental(current, id)
      || (thisRental?.contractId != null && String(current.id) === String(thisRental.contractId));
    if (!belongs) return res.status(403).json({ error: "Contract does not belong to this rental" });
    if (current.status === "Signed" && current.signedBy) {
      return res.status(200).json({ ok: true, contract: publicContract(current), alreadySigned: true });
    }
    const typed = validateClientTypedSign(current, req.body || {});
    if (!typed.ok) return res.status(400).json({ error: typed.error, mismatch: !!typed.mismatch });
    const signedAtIso = new Date().toISOString();
    const updated = applyClientSignature(current, {
      signerName: typed.typedName,
      signatureData,
      signedAt,
      audit: {
        ip,
        userAgent: requestUserAgent(req),
        signedAt: signedAtIso,
        nameMismatchConfirmed: !!typed.mismatch,
      },
    });
    if (!updated.rentalId) updated.rentalId = id;
    const merged = existing.map((c, i) => (i === idx ? updated : c));
    const { error: writeErr } = await supabase.from("user_data").upsert(
      { user_id: djUserId, key: "contracts", value: merged, updated_at: new Date().toISOString() },
      { onConflict: "user_id,key" }
    );
    if (writeErr) return res.status(500).json({ error: "Could not save" });
    await insertContractSignature(supabase, {
      user_id: djUserId,
      contract_id: String(contractId),
      signer_role: "client",
      typed_name: typed.typedName,
      signed_at: signedAtIso,
      ip,
      user_agent: requestUserAgent(req),
      consent_text_version: updated.clientSignature.consentTextVersion,
      snapshot_hash: updated.clientSignature.snapshotHash,
      rental_id: id,
    });
    return res.status(200).json({ ok: true, contract: publicContract(updated) });
  }

  if (action === "signHandoff") {
    if (!thisRental) return res.status(404).json({ error: "Rental not found" });
    const kind = String(req.body?.kind || "");
    const applied = applyPortalHandoffSignature(thisRental, {
      kind,
      signerName: req.body?.signerName,
      signatureData: req.body?.signatureData,
    });
    if (!applied.ok) return res.status(applied.status || 400).json({ error: applied.error });
    if (!applied.alreadySigned) {
      const rentals = arr(blob.rentals).map((row) => (
        String(row.id) === id ? applied.rental : row
      ));
      const { error: writeErr } = await supabase.from("user_data").upsert(
        { user_id: djUserId, key: "rentals", value: rentals, updated_at: new Date().toISOString() },
        { onConflict: "user_id,key" }
      );
      if (writeErr) return res.status(500).json({ error: "Could not save" });
    }
    const urls = await signedUrlMap(supabase, djUserId, id, applied.rental);
    return res.status(200).json({
      ok: true,
      alreadySigned: !!applied.alreadySigned,
      handoffs: publicHandoffsForRental(applied.rental, urls),
    });
  }

  return res.status(400).json({ error: "Unknown action" });
};
