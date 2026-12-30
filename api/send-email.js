const { createClient } = require("@supabase/supabase-js");
const ALLOWED_ORIGINS = require("./_lib/allowedOrigins");
const { adminNotifyEmail } = require("./_lib/adminEmail");
const { resolveEmailHtml } = require("./_lib/emailHtml");
const { isPartnerUser, rejectUnlessOwner } = require("./_lib/partnerAccess");
const { isRateLimited, clientIp } = require("./_lib/rateLimit");
const { requestUserAgent, insertContractSignature, validateOwnerTypedSign } = require("./_lib/signature");
const {
  CONSENT_TEXT_VERSION,
  applyOwnerSignature,
  businessForContract,
  hashContractSnapshot,
  ownerExpectedName,
  ownerHasSigned,
  ownerPrefillFromBusiness,
} = require("./_lib/contractSigning");
const { isEmailOptedOutInStore } = require("./_lib/contactPrivacy");

const CONTACT_KEYS = ["leads", "clients", "events", "djProfile", "rentals", "invoices", "staff"];

function normEmail(s) {
  return String(s || "").trim().toLowerCase();
}

function addEmail(set, raw) {
  const e = normEmail(raw);
  if (e && e.includes("@") && e.length <= 254) set.add(e);
}

/** Collect every email address that appears on this DJ's CRM blobs. */
function collectContactEmails(rows) {
  const emails = new Set();
  for (const row of rows || []) {
    const key = row.key;
    const value = row.value;
    if (key === "djProfile" && value && typeof value === "object") {
      addEmail(emails, value.email);
      continue;
    }
    if (!Array.isArray(value)) continue;
    if (key === "leads") {
      for (const l of value) {
        addEmail(emails, l?.email);
        addEmail(emails, l?.clientEmail);
      }
    } else if (key === "clients") {
      for (const c of value) {
        addEmail(emails, c?.email);
        for (const ct of c?.contacts || []) addEmail(emails, ct?.email);
      }
    } else if (key === "events") {
      for (const ev of value) {
        addEmail(emails, ev?.clientEmail);
        addEmail(emails, ev?.email);
        for (const ct of ev?.contacts || []) addEmail(emails, ct?.email);
      }
    } else if (key === "rentals") {
      for (const rental of value) {
        addEmail(emails, rental?.email);
        for (const ct of rental?.contacts || []) addEmail(emails, ct?.email);
      }
    } else if (key === "invoices") {
      for (const inv of value) {
        addEmail(emails, inv?.email);
        addEmail(emails, inv?.clientEmail);
      }
    } else if (key === "staff") {
      for (const member of value) addEmail(emails, member?.email);
    }
  }
  return emails;
}

async function partnerNotifyEmails(supabase) {
  try {
    const { data, error } = await supabase.rpc("cuepoint_partner_emails");
    if (error || !Array.isArray(data)) return [];
    return data.map(normEmail).filter(Boolean);
  } catch {
    return [];
  }
}

async function isAllowedRecipient(supabase, user, toRaw, { allowAdmin = false } = {}) {
  const to = normEmail(toRaw);
  if (!to || !to.includes("@")) return false;
  if (allowAdmin && to === adminNotifyEmail()) return true;
  if (normEmail(user.email) === to) return true;
  if (!isPartnerUser(user)) {
    const partners = await partnerNotifyEmails(supabase);
    if (partners.includes(to)) return true;
  }

  try {
    const { data: rows, error } = await supabase
      .from("user_data")
      .select("key, value")
      .eq("user_id", user.id)
      .in("key", CONTACT_KEYS);
    if (error) {
      console.warn("send-email contact lookup failed:", error.message);
      return false;
    }
    const allowed = collectContactEmails(rows);
    return allowed.has(to);
  } catch (err) {
    console.warn("send-email contact lookup error:", err.message);
    return false;
  }
}

async function loadDjProfile(supabase, userId) {
  try {
    const { data } = await supabase
      .from("user_data")
      .select("value")
      .eq("user_id", userId)
      .eq("key", "djProfile")
      .maybeSingle();
    return data?.value && typeof data.value === "object" ? data.value : {};
  } catch {
    return {};
  }
}

const MAX_PDF_BYTES = 2 * 1024 * 1024;

function parsePdfAttachment(raw) {
  if (!raw || typeof raw !== "object") return null;
  const filename = String(raw.filename || "invoice.pdf").replace(/[^\w.\-]+/g, "_").slice(0, 80);
  if (!/\.pdf$/i.test(filename)) return { error: "Attachments must be PDF files." };
  const content = String(raw.content || "").replace(/\s+/g, "");
  if (!content || content.length > Math.ceil(MAX_PDF_BYTES * 4 / 3) + 16) {
    return { error: "PDF attachment is too large." };
  }
  let bytes;
  try {
    bytes = Buffer.from(content, "base64");
  } catch {
    return { error: "PDF attachment could not be read." };
  }
  if (!bytes.length || bytes.length > MAX_PDF_BYTES) return { error: "PDF attachment is too large." };
  if (bytes.slice(0, 4).toString("utf8") !== "%PDF") return { error: "Attachment is not a PDF." };
  return { filename: filename.toLowerCase().endsWith(".pdf") ? filename : `${filename}.pdf`, content };
}

async function loadBusinessSender(supabase, userId, businessId) {
  if (!businessId) return null;
  try {
    const { data } = await supabase
      .from("user_data")
      .select("value")
      .eq("user_id", userId)
      .eq("key", "businesses")
      .maybeSingle();
    const list = Array.isArray(data?.value) ? data.value : [];
    return list.find((row) => String(row?.id) === String(businessId)) || null;
  } catch {
    return null;
  }
}

function sanitizeFromName(name) {
  const cleaned = String(name || "CuePoint")
    .replace(/[<>\r\n"]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 64);
  return cleaned || "CuePoint";
}

module.exports = async (req, res) => {
  const origin = req.headers.origin;
  if (ALLOWED_ORIGINS.has(origin)) {
    res.setHeader("Access-Control-Allow-Origin", origin);
  }
  res.setHeader("Vary", "Origin");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
  if (req.method === "OPTIONS") return res.status(200).end();
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });

  const authHeader = req.headers.authorization;
  if (!authHeader?.startsWith("Bearer ")) {
    return res.status(401).json({ error: "Unauthorized" });
  }
  const token = authHeader.split(" ")[1];
  const supabase = createClient(
    process.env.SUPABASE_URL,
    process.env.SUPABASE_SERVICE_ROLE_KEY
  );
  const { data: { user }, error: authError } = await supabase.auth.getUser(token);
  if (authError || !user) return res.status(401).json({ error: "Invalid session" });

  const body = req.body || {};
  if (body.action === "ownerSignMeta") {
    if (isPartnerUser(user)) {
      return res.status(403).json({ error: "This account cannot sign as the owner." });
    }
    if (rejectUnlessOwner(res, user)) return;
    if (await isRateLimited(`owner-sign-meta:${user.id}`, { limit: 60, windowMs: 60 * 1000 })) {
      return res.status(429).json({ error: "Too many requests. Please wait a moment." });
    }
    return res.status(200).json({
      ok: true,
      ip: clientIp(req),
      userAgent: requestUserAgent(req),
      signedAt: new Date().toISOString(),
    });
  }
  if (body.action === "recordOwnerSignature") {
    if (isPartnerUser(user)) {
      return res.status(403).json({ error: "This account cannot sign as the owner." });
    }
    if (rejectUnlessOwner(res, user)) return;
    if (await isRateLimited(`owner-sign:${user.id}`, { limit: 20, windowMs: 60 * 1000 })) {
      return res.status(429).json({ error: "Too many requests. Please wait a moment." });
    }
    const contractId = String(body.contractId || "").slice(0, 80);
    if (!contractId) {
      return res.status(400).json({ error: "Missing contract" });
    }

    const { data: rows, error: loadErr } = await supabase
      .from("user_data")
      .select("key, value")
      .eq("user_id", user.id)
      .in("key", ["contracts", "businesses", "djProfile"]);
    if (loadErr) return res.status(500).json({ error: "Could not load contracts" });

    const byKey = {};
    for (const row of rows || []) byKey[row.key] = row.value;
    const contracts = Array.isArray(byKey.contracts) ? byKey.contracts : [];
    const idx = contracts.findIndex((c) => String(c?.id) === String(contractId));
    if (idx < 0) {
      return res.status(404).json({ error: "Contract not found. Save the contract, then try signing again." });
    }

    const current = contracts[idx];
    if (current.status === "Signed" && current.signedBy) {
      return res.status(200).json({ ok: true, alreadySigned: true, contract: current, ownerHasSigned: ownerHasSigned(current) });
    }
    if (ownerHasSigned(current)) {
      return res.status(200).json({ ok: true, alreadySigned: true, contract: current, ownerHasSigned: true });
    }

    const businesses = Array.isArray(byKey.businesses) ? byKey.businesses : [];
    const profile = byKey.djProfile && typeof byKey.djProfile === "object" ? byKey.djProfile : {};
    const business = businessForContract(businesses, current);
    const expectedName = ownerExpectedName(business, profile);
    const typed = validateOwnerTypedSign({
      typedName: body.typedName || body.signerName,
      expectedName,
      consent: body.esignConsent === true || body.consent === true,
      confirmMismatch: body.confirmNameMismatch === true,
    });
    if (!typed.ok) {
      return res.status(400).json({ error: typed.error, mismatch: !!typed.mismatch });
    }

    const snapshotHash = hashContractSnapshot(current);
    const clientHash = String(body.snapshotHash || "").trim().toLowerCase();
    if (clientHash && clientHash !== snapshotHash) {
      return res.status(409).json({ error: "This contract changed. Review the latest terms, then sign again." });
    }

    const prefill = ownerPrefillFromBusiness(business, profile);
    const title = String(body.title || prefill.title || "Owner").slice(0, 80);
    const signedAtIso = new Date().toISOString();
    const signed = applyOwnerSignature(current, {
      legalName: typed.typedName,
      title,
      consentVersion: CONSENT_TEXT_VERSION,
    }, {
      signedAt: signedAtIso,
      ip: clientIp(req),
      userAgent: requestUserAgent(req),
      autoApplied: false,
      nameMismatchConfirmed: !!typed.mismatch,
    });
    signed.requireOwnerSignature = true;
    if (String(signed.status || "Draft") === "Draft") signed.status = "Awaiting Signature";

    const merged = contracts.map((row, i) => (i === idx ? signed : row));
    const { error: writeErr } = await supabase.from("user_data").upsert(
      { user_id: user.id, key: "contracts", value: merged, updated_at: signedAtIso },
      { onConflict: "user_id,key" },
    );
    if (writeErr) return res.status(500).json({ error: "Could not save signature" });

    await insertContractSignature(supabase, {
      user_id: user.id,
      contract_id: contractId,
      signer_role: "owner",
      typed_name: typed.typedName,
      title: title || null,
      signed_at: signedAtIso,
      ip: clientIp(req),
      user_agent: requestUserAgent(req),
      consent_text_version: CONSENT_TEXT_VERSION,
      snapshot_hash: signed.ownerSignature.snapshotHash,
      event_id: current.eventId != null ? String(current.eventId) : (current.linkedEventId != null ? String(current.linkedEventId) : null),
      rental_id: current.rentalId != null ? String(current.rentalId) : null,
    });
    return res.status(200).json({
      ok: true,
      contract: signed,
      ownerHasSigned: ownerHasSigned(signed),
    });
  }

  if (await isRateLimited(`send-email:${user.id}`, { limit: 10, windowMs: 60 * 1000 })) {
    return res.status(429).json({ error: "Too many requests. Please wait a moment." });
  }
  const notifyAdmin = body.notifyAdmin === true;
  if (isPartnerUser(user) && !notifyAdmin) {
    return res.status(403).json({ error: "This account cannot send that email." });
  }
  if (!isPartnerUser(user) && rejectUnlessOwner(res, user)) return;
  const to = notifyAdmin ? adminNotifyEmail() : body.to;
  const subject = body.subject;
  const htmlBody = resolveEmailHtml({ html: body.html, text: body.text });

  if (!to || !subject || !htmlBody) {
    return res.status(400).json({ error: "Missing fields (to, subject, and html or text required)" });
  }
  if (String(subject).length > 200) {
    return res.status(400).json({ error: "Subject too long" });
  }

  const allowed = await isAllowedRecipient(supabase, user, to, { allowAdmin: notifyAdmin });
  if (!allowed) {
    console.warn("send-email blocked: recipient not on contacts", { userId: user.id, to: normEmail(to) });
    return res.status(403).json({ error: "Recipient not allowed — email must match a lead, client, or event contact on your account." });
  }

  if (!notifyAdmin && normEmail(to) !== normEmail(user.email)) {
    try {
      const { data: rows } = await supabase
        .from("user_data")
        .select("key, value")
        .eq("user_id", user.id)
        .in("key", CONTACT_KEYS);
      const store = {};
      for (const row of rows || []) store[row.key] = row.value;
      if (isEmailOptedOutInStore(to, store)) {
        return res.status(403).json({
          error: "This contact opted out of email. CuePoint will not send them messages.",
          code: "EMAIL_OPT_OUT",
        });
      }
    } catch (err) {
      console.warn("send-email opt-out lookup:", err.message);
    }
  }

  const profile = await loadDjProfile(supabase, user.id);
  const business = await loadBusinessSender(supabase, user.id, body.businessId);
  const fromName = sanitizeFromName(
    business?.documentBusinessName || business?.name || profile.djName || profile.businessName || profile.fullName || "CuePoint"
  );
  const replySource = business?.email || profile.email;
  const replyTo =
    normEmail(replySource)?.includes("@")
      ? String(replySource).trim()
      : normEmail(user.email)?.includes("@")
        ? String(user.email).trim()
        : "support@cuepointplanning.com";

  let attachment = null;
  if (body.attachment) {
    const parsed = parsePdfAttachment(body.attachment);
    if (parsed?.error) return res.status(400).json({ error: parsed.error });
    attachment = parsed;
  }

  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
      },
      body: JSON.stringify({
        from: `${fromName} via CuePoint <hello@cuepointplanning.com>`,
        replyTo,
        to: [String(to).trim()],
        subject: String(subject),
        html: htmlBody,
        ...(body.text ? { text: String(body.text) } : {}),
        ...(attachment ? { attachments: [{ filename: attachment.filename, content: attachment.content }] } : {}),
      }),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      console.error("send-email Resend error:", response.status, typeof data?.message === "string" ? data.message : "failed");
      return res.status(500).json({ error: "Email provider rejected the send" });
    }
    return res.status(200).json({ success: true });
  } catch (err) {
    console.error("send-email error:", err.message);
    return res.status(500).json({ error: "Send failed" });
  }
};
