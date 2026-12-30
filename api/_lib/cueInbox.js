/**
 * Cue inbox API + persistence. Called from /api/cue/chat (no new Vercel function).
 * Owner/superadmin only. Client emails send only after an explicit approve action.
 */

const { isRateLimited } = require("./rateLimit");
const { rejectUnlessOwner, isOwnerUser } = require("./partnerAccess");
const { adminNotifyEmail } = require("./adminEmail");
const { brandingProfileForRecord } = require("./businesses");
const {
  generateCueSuggestions,
  buildDailyBrief,
  normalizeSettings,
  brandingFor,
  TZ_DEFAULT,
} = require("./cueSuggestions");
const {
  wrapClientEmailHtml,
  wrapOwnerEmailHtml,
  sanitizeDraftSubject,
  sanitizeDraftBody,
  isValidEmail,
} = require("./cueEmail");
const {
  isEmailOptedOutInStore,
  isStopOrUnsubscribeReply,
  applyEmailOptOutToLists,
  normEmail,
} = require("./contactPrivacy");
const { invoiceBalance } = require("./invoicePublic");

const DATA_KEYS = [
  "leads",
  "invoices",
  "events",
  "rentals",
  "meetings",
  "clients",
  "businesses",
  "djProfile",
  "meetingSettings",
  "cueAssistantSettings",
  "emailSendLog",
  "staff",
  "crewAvailability",
  "crewConfirmations",
  "crewRequests",
];

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function isCueInboxRequest(req) {
  const body = req?.body || {};
  if (body.cueInbox === true) return true;
  if (typeof body.cueAction === "string" && body.cueAction) return true;
  const q = req?.query || {};
  return String(q.inbox || "") === "1" || String(q.cue || "") === "inbox";
}

async function loadUserBlobs(supabase, userId) {
  const { data, error } = await supabase
    .from("user_data")
    .select("key, value")
    .eq("user_id", userId)
    .in("key", DATA_KEYS);
  if (error) throw new Error(error.message);
  const blobs = {};
  for (const row of data || []) blobs[row.key] = row.value;
  return blobs;
}

function blobsToContext(blobs) {
  const meetingSettings = blobs.meetingSettings && typeof blobs.meetingSettings === "object"
    ? blobs.meetingSettings
    : {};
  return {
    leads: Array.isArray(blobs.leads) ? blobs.leads : [],
    invoices: Array.isArray(blobs.invoices) ? blobs.invoices : [],
    events: Array.isArray(blobs.events) ? blobs.events : [],
    rentals: Array.isArray(blobs.rentals) ? blobs.rentals : [],
    meetings: Array.isArray(blobs.meetings) ? blobs.meetings : [],
    clients: Array.isArray(blobs.clients) ? blobs.clients : [],
    businesses: Array.isArray(blobs.businesses) ? blobs.businesses : [],
    profile: blobs.djProfile && typeof blobs.djProfile === "object" ? blobs.djProfile : {},
    settings: normalizeSettings(blobs.cueAssistantSettings),
    timeZone: meetingSettings.timezone || TZ_DEFAULT,
    staff: Array.isArray(blobs.staff) ? blobs.staff : [],
    crewAvailability: blobs.crewAvailability && typeof blobs.crewAvailability === "object" ? blobs.crewAvailability : {},
    crewConfirmations: blobs.crewConfirmations && typeof blobs.crewConfirmations === "object" ? blobs.crewConfirmations : {},
    crewRequests: Array.isArray(blobs.crewRequests) ? blobs.crewRequests : [],
  };
}

async function listSuggestionRows(supabase, userId) {
  const { data, error } = await supabase
    .from("cue_suggestions")
    .select(
      "id, dedupe_key, kind, status, title, prompt, entity_type, entity_id, business_id, recipient_email, draft_subject, draft_body, sends_client_email, payload, created_at, updated_at, decided_at, sent_at"
    )
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(200);
  if (error) {
    const missing = /cue_suggestions|schema cache|does not exist/i.test(error.message || "");
    const err = new Error(missing ? "Cue inbox table is not installed yet." : error.message);
    err.code = missing ? "CUE_TABLE_MISSING" : "CUE_LIST_FAILED";
    throw err;
  }
  return data || [];
}

function publicRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    dedupeKey: row.dedupe_key,
    kind: row.kind,
    status: row.status,
    title: row.title,
    prompt: row.prompt,
    entityType: row.entity_type,
    entityId: row.entity_id,
    businessId: row.business_id,
    recipientEmail: row.recipient_email,
    draftSubject: row.draft_subject,
    draftBody: row.draft_body,
    sendsClientEmail: !!row.sends_client_email,
    payload: row.payload || {},
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    decidedAt: row.decided_at,
    sentAt: row.sent_at,
  };
}

async function personalizeDraft(suggestion, brand) {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey || !suggestion?.sendsClientEmail) return suggestion;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const response = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      signal: controller.signal,
      headers: {
        "Content-Type": "application/json",
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify({
        model: "claude-haiku-4-5-20251001",
        max_tokens: 500,
        system:
          "You write short client emails for a DJ / event rental owner. Use ONLY the facts given. Never invent prices, dates, or promises. Return JSON only: {\"subject\":\"...\",\"body\":\"...\"}. Keep a warm, professional voice. No markdown.",
        messages: [
          {
            role: "user",
            content: JSON.stringify({
              kind: suggestion.kind,
              business: brand.businessName,
              signer: brand.djName,
              title: suggestion.title,
              prompt: suggestion.prompt,
              fallbackSubject: suggestion.draftSubject,
              fallbackBody: suggestion.draftBody,
              facts: suggestion.payload || {},
            }),
          },
        ],
      }),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) return suggestion;
    const text = (data.content || [])
      .filter((b) => b.type === "text")
      .map((b) => b.text)
      .join("\n");
    const start = text.indexOf("{");
    const end = text.lastIndexOf("}");
    if (start < 0 || end <= start) return suggestion;
    const parsed = JSON.parse(text.slice(start, end + 1));
    const subject = sanitizeDraftSubject(parsed.subject);
    const body = sanitizeDraftBody(parsed.body);
    if (!subject || !body) return suggestion;
    return { ...suggestion, draftSubject: subject, draftBody: body };
  } catch {
    return suggestion;
  } finally {
    clearTimeout(timer);
  }
}

async function generateAndStore({ supabase, userId, blobs, personalize = false }) {
  const ctx = blobsToContext(blobs);
  const existingRows = await listSuggestionRows(supabase, userId);
  const existingKeys = existingRows.map((r) => r.dedupe_key);
  const generated = generateCueSuggestions({ ...ctx, existingKeys });
  const inserted = [];
  for (const raw of generated) {
    const brand = brandingFor(ctx.businesses, ctx.profile, raw.businessId);
    const suggestion = personalize ? await personalizeDraft(raw, brand) : raw;
    const row = {
      user_id: userId,
      dedupe_key: suggestion.dedupeKey,
      kind: suggestion.kind,
      status: "pending",
      title: String(suggestion.title || "").slice(0, 200),
      prompt: String(suggestion.prompt || "").slice(0, 400),
      entity_type: suggestion.entityType,
      entity_id: suggestion.entityId,
      business_id: suggestion.businessId,
      recipient_email: suggestion.recipientEmail,
      draft_subject: suggestion.draftSubject,
      draft_body: suggestion.draftBody,
      sends_client_email: !!suggestion.sendsClientEmail,
      payload: suggestion.payload || {},
      updated_at: new Date().toISOString(),
    };
    const { data, error } = await supabase
      .from("cue_suggestions")
      .upsert(row, { onConflict: "user_id,dedupe_key", ignoreDuplicates: true })
      .select("id")
      .maybeSingle();
    if (error && !/duplicate|unique/i.test(error.message || "")) {
      console.warn("cue suggestion insert:", error.message);
      continue;
    }
    if (data?.id) inserted.push(data.id);
  }
  return { generated: generated.length, inserted: inserted.length, settings: ctx.settings };
}

async function saveDailyBrief({ supabase, userId, blobs, suggestions }) {
  const ctx = blobsToContext(blobs);
  if (!ctx.settings.dailyBrief) return null;
  const brief = buildDailyBrief({
    timeZone: ctx.timeZone,
    events: ctx.events,
    meetings: ctx.meetings,
    rentals: ctx.rentals,
    invoices: ctx.invoices,
    leads: ctx.leads,
    suggestions,
    profile: ctx.profile,
  });
  const row = {
    user_id: userId,
    dedupe_key: `daily_brief:${brief.date}`,
    kind: "daily_brief",
    status: "pending",
    title: brief.subject,
    prompt: "Morning brief",
    sends_client_email: false,
    payload: brief,
    draft_body: brief.text,
    updated_at: new Date().toISOString(),
  };
  const { error } = await supabase
    .from("cue_suggestions")
    .upsert(row, { onConflict: "user_id,dedupe_key" });
  if (error) console.warn("cue daily brief store:", error.message);
  return brief;
}

async function sendResend({ fromName, replyTo, to, subject, html, text }) {
  if (!process.env.RESEND_API_KEY) {
    return { ok: false, error: "Email is not configured." };
  }
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
    },
    body: JSON.stringify({
      from: `${fromName} via CuePoint <hello@cuepointplanning.com>`,
      replyTo,
      to: [to],
      subject,
      html,
      ...(text ? { text } : {}),
    }),
  });
  if (!response.ok) {
    console.error("cue resend error:", response.status);
    return { ok: false, error: "Email provider rejected the send" };
  }
  return { ok: true };
}

function sanitizeFromName(name) {
  const cleaned = String(name || "CuePoint")
    .replace(/[<>\r\n"]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 64);
  return cleaned || "CuePoint";
}

function collectContactEmails(ctx) {
  const emails = new Set();
  const add = (raw) => {
    const e = String(raw || "").trim().toLowerCase();
    if (e.includes("@") && e.length <= 254) emails.add(e);
  };
  for (const l of ctx.leads) {
    add(l?.email);
    add(l?.clientEmail);
  }
  for (const c of ctx.clients) {
    add(c?.email);
    for (const ct of c?.contacts || []) add(ct?.email);
  }
  for (const ev of ctx.events) {
    add(ev?.clientEmail);
    add(ev?.email);
    for (const ct of ev?.contacts || []) add(ct?.email);
  }
  for (const inv of ctx.invoices) {
    add(inv?.email);
    add(inv?.clientEmail);
  }
  for (const r of ctx.rentals) {
    add(r?.email);
    for (const ct of r?.contacts || []) add(ct?.email);
  }
  return emails;
}

async function ownerInboxEmail(supabase, user, profile) {
  const admin = adminNotifyEmail();
  if (admin) return admin;
  const fromProfile = String(profile?.email || "").trim().toLowerCase();
  if (fromProfile.includes("@")) return fromProfile;
  const fromUser = String(user?.email || "").trim().toLowerCase();
  if (fromUser.includes("@")) return fromUser;
  try {
    const { data } = await supabase.auth.admin.getUserById(user.id);
    const e = String(data?.user?.email || "").trim().toLowerCase();
    if (e.includes("@")) return e;
  } catch {
    /* ignore */
  }
  return null;
}

async function handleCueInbox(req, res, { user, supabase }) {
  if (rejectUnlessOwner(res, user)) return;
  if (!isOwnerUser(user) && String(user?.email || "").toLowerCase() !== "djrayevents@gmail.com") {
    // Private OS already requires superadmin via rejectUnlessOwner. Keep a second gate.
    const role = String(user?.app_metadata?.role || "").toLowerCase();
    if (role && role !== "superadmin") {
      return res.status(403).json({ error: "This account cannot use Cue." });
    }
  }

  const action = String(req.body?.cueAction || req.body?.action || "list").trim();
  const allowed = new Set(["list", "generate", "approve", "dismiss", "edit", "settings", "saveSettings", "count", "ingestReply"]);
  if (!allowed.has(action)) {
    return res.status(400).json({ error: "Unknown Cue action" });
  }

  if (await isRateLimited(`cue-inbox:${user.id}`, { limit: 40, windowMs: 60 * 1000 })) {
    return res.status(429).json({ error: "Too many requests. Please wait a moment." });
  }

  try {
    if (action === "ingestReply") {
      const fromEmail = normEmail(req.body?.fromEmail || req.body?.email);
      const replyText = String(req.body?.body || req.body?.text || "");
      if (!fromEmail || !fromEmail.includes("@")) {
        return res.status(400).json({ error: "Reply sender email is required" });
      }
      if (!isStopOrUnsubscribeReply(replyText)) {
        return res.status(400).json({ error: "That reply is not a STOP or unsubscribe request." });
      }
      const blobs = await loadUserBlobs(supabase, user.id);
      const patched = applyEmailOptOutToLists(blobs, fromEmail, "reply_stop");
      const now = new Date().toISOString();
      for (const key of ["clients", "leads", "events", "rentals"]) {
        const { error } = await supabase.from("user_data").upsert(
          { user_id: user.id, key, value: patched[key] || [], updated_at: now },
          { onConflict: "user_id,key" }
        );
        if (error) return res.status(500).json({ error: "Could not save the opt-out." });
      }
      return res.status(200).json({
        ok: true,
        optedOut: true,
        email: fromEmail,
        note: "This contact opted out of email. CuePoint will not send them messages.",
      });
    }

    if (action === "settings" || action === "saveSettings") {
      if (action === "saveSettings") {
        const next = normalizeSettings(req.body?.settings);
        const { error } = await supabase.from("user_data").upsert(
          {
            user_id: user.id,
            key: "cueAssistantSettings",
            value: next,
            updated_at: new Date().toISOString(),
          },
          { onConflict: "user_id,key" }
        );
        if (error) return res.status(500).json({ error: "Could not save Cue settings" });
        return res.status(200).json({ ok: true, settings: next });
      }
      const blobs = await loadUserBlobs(supabase, user.id);
      return res.status(200).json({ ok: true, settings: normalizeSettings(blobs.cueAssistantSettings) });
    }

    if (action === "generate" || action === "list" || action === "count") {
      const blobs = await loadUserBlobs(supabase, user.id);
      await generateAndStore({
        supabase,
        userId: user.id,
        blobs,
        personalize: action === "generate",
      });
      const rows = await listSuggestionRows(supabase, user.id);
      const pending = rows.filter((r) => r.status === "pending" && r.kind !== "daily_brief");
      if (action === "count") {
        return res.status(200).json({ ok: true, pending: pending.length });
      }
      const ctx = blobsToContext(blobs);
      let briefRow = rows.find((r) => r.kind === "daily_brief" && r.status === "pending");
      let brief = briefRow?.payload && briefRow.payload.text ? briefRow.payload : null;
      if (ctx.settings.dailyBrief) {
        brief = await saveDailyBrief({
          supabase,
          userId: user.id,
          blobs,
          suggestions: pending.map(publicRow),
        });
      }
      return res.status(200).json({
        ok: true,
        settings: ctx.settings,
        brief: ctx.settings.dailyBrief ? brief : null,
        suggestions: pending.map(publicRow),
        recent: rows.filter((r) => r.kind !== "daily_brief" && r.status !== "pending").slice(0, 20).map(publicRow),
      });
    }

    const id = String(req.body?.id || "");
    if (!UUID_RE.test(id)) return res.status(400).json({ error: "Invalid suggestion id" });

    const { data: row, error: loadErr } = await supabase
      .from("cue_suggestions")
      .select("*")
      .eq("user_id", user.id)
      .eq("id", id)
      .maybeSingle();
    if (loadErr) return res.status(500).json({ error: "Could not load suggestion" });
    if (!row) return res.status(404).json({ error: "Suggestion not found" });
    if (row.kind === "daily_brief") return res.status(400).json({ error: "The daily brief is not an approval card" });

    if (action === "edit") {
      if (row.status !== "pending") return res.status(409).json({ error: "Only pending drafts can be edited" });
      if (!row.sends_client_email) return res.status(400).json({ error: "This reminder has no client email to edit" });
      const subject = sanitizeDraftSubject(req.body?.subject ?? row.draft_subject);
      const body = sanitizeDraftBody(req.body?.body ?? row.draft_body);
      if (!subject || !body) return res.status(400).json({ error: "Subject and body are required" });
      const { error } = await supabase
        .from("cue_suggestions")
        .update({
          draft_subject: subject,
          draft_body: body,
          updated_at: new Date().toISOString(),
        })
        .eq("id", id)
        .eq("user_id", user.id)
        .eq("status", "pending");
      if (error) return res.status(500).json({ error: "Could not save draft" });
      return res.status(200).json({ ok: true });
    }

    if (action === "dismiss") {
      if (row.status !== "pending") return res.status(409).json({ error: "Already decided" });
      if (row.kind === "crew_timeoff") {
        const { applyCrewTimeOffDecision } = require("./crewInboxActions");
        try {
          await applyCrewTimeOffDecision(supabase, user.id, row, { approve: false, note: req.body?.note });
        } catch (e) {
          return res.status(500).json({ error: e.message || "Could not deny that time off" });
        }
      }
      if (row.kind === "crew_pickup" || row.kind === "crew_swap") {
        const { applyCrewRequestDecision } = require("./crewInboxActions");
        try {
          await applyCrewRequestDecision(supabase, user.id, row, { approve: false, note: req.body?.note });
        } catch (e) {
          return res.status(500).json({ error: e.message || "Could not deny that crew request" });
        }
      }
      const { error } = await supabase
        .from("cue_suggestions")
        .update({
          status: "dismissed",
          decided_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        })
        .eq("id", id)
        .eq("user_id", user.id)
        .eq("status", "pending");
      if (error) return res.status(500).json({ error: "Could not dismiss" });
      return res.status(200).json({ ok: true, status: "dismissed" });
    }

    if (action === "approve") {
      if (row.status !== "pending") return res.status(409).json({ error: "Already decided" });
      if (await isRateLimited(`cue-send:${user.id}`, { limit: 8, windowMs: 60 * 1000 })) {
        return res.status(429).json({ error: "Too many sends. Please wait a moment." });
      }
      if (await isRateLimited(`cue-send-day:${user.id}`, { limit: 40, windowMs: 24 * 60 * 60 * 1000 })) {
        return res.status(429).json({ error: "Daily Cue send limit reached." });
      }

      if (row.kind === "crew_timeoff") {
        const { applyCrewTimeOffDecision } = require("./crewInboxActions");
        try {
          await applyCrewTimeOffDecision(supabase, user.id, row, { approve: true, note: req.body?.note });
        } catch (e) {
          return res.status(500).json({ error: e.message || "Could not approve that time off" });
        }
      }
      if (row.kind === "crew_pickup" || row.kind === "crew_swap") {
        const { applyCrewRequestDecision } = require("./crewInboxActions");
        try {
          await applyCrewRequestDecision(supabase, user.id, row, { approve: true, note: req.body?.note });
        } catch (e) {
          return res.status(500).json({ error: e.message || "Could not approve that crew request" });
        }
      }

      if (!row.sends_client_email) {
        const { error } = await supabase
          .from("cue_suggestions")
          .update({
            status: "approved",
            decided_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          })
          .eq("id", id)
          .eq("user_id", user.id)
          .eq("status", "pending");
        if (error) return res.status(500).json({ error: "Could not approve reminder" });
        return res.status(200).json({ ok: true, status: "approved", sent: false });
      }

      const subject = sanitizeDraftSubject(req.body?.subject ?? row.draft_subject);
      const body = sanitizeDraftBody(req.body?.body ?? row.draft_body);
      const to = String(row.recipient_email || "").trim().toLowerCase();
      if (!subject || !body) return res.status(400).json({ error: "Subject and body are required" });
      if (!isValidEmail(to)) return res.status(400).json({ error: "Recipient email is missing" });

      const blobs = await loadUserBlobs(supabase, user.id);
      const ctx = blobsToContext(blobs);
      const allowed = collectContactEmails(ctx);
      if (!allowed.has(to)) {
        return res.status(403).json({ error: "Recipient is not a lead, client, or event contact on your account." });
      }
      if (isEmailOptedOutInStore(to, ctx)) {
        return res.status(403).json({
          error: "This contact opted out of email. CuePoint will not send them messages.",
          code: "EMAIL_OPT_OUT",
        });
      }
      if (row.kind === "invoice_reminder" && row.entity_type === "invoice") {
        const live = (ctx.invoices || []).find((inv) => String(inv.id) === String(row.entity_id));
        if (!live || invoiceBalance(live) <= 0) {
          await supabase
            .from("cue_suggestions")
            .update({
              status: "dismissed",
              decided_at: new Date().toISOString(),
              updated_at: new Date().toISOString(),
            })
            .eq("id", id)
            .eq("user_id", user.id)
            .eq("status", "pending");
          return res.status(409).json({ error: "This invoice is already paid. The reminder was not sent." });
        }
      }

      const brand = brandingProfileForRecord(ctx.profile, ctx.businesses, {
        businessId: row.business_id,
        eventId: row.entity_type === "event" ? row.entity_id : undefined,
        rentalId: row.entity_type === "rental" ? row.entity_id : undefined,
      }, { events: ctx.events, rentals: ctx.rentals });
      const brandView = {
        businessName: brand.businessName || ctx.profile.businessName || "DJ Ray Events",
        djName: brand.djName || ctx.profile.djName,
        email: brand.email || ctx.profile.email,
        address: brand.address || ctx.profile.address,
        brandColor: brand.brandColor || ctx.profile.brandColor,
      };
      const html = wrapClientEmailHtml({
        bodyText: body,
        brand: brandView,
        recipientEmail: to,
        ownerEmail: user.email,
      });
      const fromName = sanitizeFromName(brandView.businessName || brandView.djName);
      const replyTo =
        (brandView.email && isValidEmail(brandView.email) && brandView.email) ||
        (user.email && isValidEmail(user.email) && user.email) ||
        "support@cuepointplanning.com";

      const sent = await sendResend({
        fromName,
        replyTo,
        to,
        subject,
        html,
        text: `${body}\n\n--\n${brandView.businessName}\nReply unsubscribe to opt out.`,
      });
      if (!sent.ok) return res.status(502).json({ error: sent.error || "Send failed" });

      const { error } = await supabase
        .from("cue_suggestions")
        .update({
          status: "sent",
          draft_subject: subject,
          draft_body: body,
          decided_at: new Date().toISOString(),
          sent_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        })
        .eq("id", id)
        .eq("user_id", user.id)
        .eq("status", "pending");
      if (error) console.warn("cue mark sent:", error.message);
      return res.status(200).json({ ok: true, status: "sent", sent: true });
    }

    return res.status(400).json({ error: "Unknown Cue action" });
  } catch (err) {
    if (err.code === "CUE_TABLE_MISSING") {
      return res.status(503).json({
        error: "Cue inbox is not installed yet. Run supabase/cue-suggestions.sql in the Supabase SQL editor.",
        code: "CUE_TABLE_MISSING",
      });
    }
    console.error("cue inbox error:", err.message);
    return res.status(500).json({ error: "Could not complete that Cue request." });
  }
}

module.exports = {
  isCueInboxRequest,
  handleCueInbox,
  loadUserBlobs,
  blobsToContext,
  generateAndStore,
  saveDailyBrief,
  listSuggestionRows,
  sendResend,
  ownerInboxEmail,
  wrapOwnerEmailHtml,
  sanitizeFromName,
};
