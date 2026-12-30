/**
 * Cue assistant suggestion generation.
 * Pure functions — no I/O. Safe to unit-test without Supabase.
 */

const DAY_MS = 24 * 60 * 60 * 1000;
const QUIET_DAYS = 2;
const TZ_DEFAULT = "America/New_York";

const DEFAULT_SETTINGS = {
  dailyBrief: true,
  leadFollowup: true,
  leadNudge: true,
  invoiceReminder: true,
  gigReminder: true,
  meetingReminder: true,
  rentalReminder: true,
};

const { isEmailOptedOutInStore } = require("./contactPrivacy");
const { invoiceBalance, invoicePaidAmount } = require("./invoicePublic");

const CLOSED_LEAD_STAGES = new Set(["Booked", "Lost"]);
const PAID_INVOICE = new Set(["Paid", "Draft", "Void"]);
const OPEN_EVENT = new Set(["Confirmed", "Pending", "Lead"]);

function normalizeSettings(raw) {
  const src = raw && typeof raw === "object" ? raw : {};
  const out = { ...DEFAULT_SETTINGS };
  for (const key of Object.keys(DEFAULT_SETTINGS)) {
    if (typeof src[key] === "boolean") out[key] = src[key];
  }
  return out;
}

function ymdInZone(date, timeZone = TZ_DEFAULT) {
  const d = date instanceof Date ? date : new Date(date);
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(d);
  const get = (t) => parts.find((p) => p.type === t)?.value;
  return `${get("year")}-${get("month")}-${get("day")}`;
}

function parseLooseDate(raw) {
  if (raw == null || raw === "") return null;
  if (raw instanceof Date) {
    return Number.isNaN(raw.getTime()) ? null : raw;
  }
  const s = String(raw).trim();
  if (!s || /^just now$/i.test(s)) return null;
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) {
    const d = new Date(`${s.slice(0, 10)}T12:00:00`);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : d;
}

function ymdFromLoose(raw, timeZone = TZ_DEFAULT) {
  const d = parseLooseDate(raw);
  if (!d) return null;
  if (/^\d{4}-\d{2}-\d{2}/.test(String(raw).trim())) return String(raw).trim().slice(0, 10);
  return ymdInZone(d, timeZone);
}

function daysBetweenYmd(fromYmd, toYmd) {
  if (!fromYmd || !toYmd) return null;
  const a = new Date(`${fromYmd}T12:00:00Z`);
  const b = new Date(`${toYmd}T12:00:00Z`);
  if (Number.isNaN(a.getTime()) || Number.isNaN(b.getTime())) return null;
  return Math.round((b - a) / DAY_MS);
}

function firstName(name) {
  const s = String(name || "").trim();
  if (!s) return "there";
  return s.split(/\s+/)[0];
}

function normEmail(s) {
  const e = String(s || "").trim().toLowerCase();
  return e.includes("@") && e.length <= 254 ? e : "";
}

function leadEmail(lead) {
  return normEmail(lead?.email || lead?.clientEmail);
}

function liveClientEmail(record, clients) {
  if (!record || record.clientId == null) return "";
  const client = (clients || []).find((c) => String(c.id) === String(record.clientId));
  return normEmail(client?.email);
}

function invoiceEmail(inv, events, clients) {
  const unpaid = inv?.status !== "Paid";
  if (unpaid) {
    const live = liveClientEmail(inv, clients);
    if (live) return live;
  }
  const direct = normEmail(inv?.email || inv?.clientEmail);
  if (direct) return direct;
  const ev = (events || []).find((e) => String(e.id) === String(inv?.eventId || inv?.linkedEventId));
  if (unpaid) {
    const liveEvent = liveClientEmail(ev, clients);
    if (liveEvent) return liveEvent;
  }
  const fromEvent = normEmail(ev?.clientEmail);
  if (fromEvent) return fromEvent;
  const client = (clients || []).find(
    (c) =>
      (inv?.clientId != null && String(c.id) === String(inv.clientId)) ||
      (inv?.client && c.name === inv.client)
  );
  return normEmail(client?.email);
}

function invoicePaid(inv) {
  return invoicePaidAmount(inv);
}

function leadLastTouchYmd(lead, todayYmd, timeZone) {
  if (String(lead?.last || "").trim().toLowerCase() === "just now") return todayYmd;
  return (
    ymdFromLoose(lead?.lastContactDate, timeZone) ||
    ymdFromLoose(lead?.last, timeZone) ||
    ymdFromLoose(lead?.createdAt, timeZone) ||
    ymdFromLoose(lead?.date, timeZone)
  );
}

function leadWasContacted(lead) {
  if (lead?.lastContactDate) return true;
  if (Array.isArray(lead?.followUps) && lead.followUps.length) return true;
  const last = String(lead?.last || "").trim();
  if (!last || /^just now$/i.test(last)) return false;
  const created = String(lead?.createdAt || "").slice(0, 10);
  if (created && last.slice(0, 10) === created) return false;
  return !!parseLooseDate(last) || last.length > 0;
}

function money(n) {
  return `$${Math.round(Number(n) || 0).toLocaleString("en-US")}`;
}

function templateLeadFollowup(lead, brand) {
  const name = firstName(lead?.name);
  const event = lead?.event || lead?.eventType || "your event";
  const date = lead?.date || lead?.eventDate || "";
  const biz = brand?.businessName || brand?.djName || "DJ Ray Events";
  const signer = brand?.djName || brand?.businessName || biz;
  return {
    subject: `Thanks for reaching out about ${event}`,
    body:
      `Hi ${name},\n\n` +
      `Thanks for getting in touch with ${biz}` +
      (event ? ` about ${event}` : "") +
      (date ? ` on ${date}` : "") +
      `. I received your inquiry and would love to hear more about what you have in mind.\n\n` +
      `Are you free for a quick call this week?\n\n` +
      `Talk soon,\n${signer}`,
  };
}

function templateLeadNudge(lead, brand) {
  const name = firstName(lead?.name);
  const event = lead?.event || lead?.eventType || "your event";
  const biz = brand?.businessName || brand?.djName || "DJ Ray Events";
  const signer = brand?.djName || brand?.businessName || biz;
  return {
    subject: `Checking in about ${event}`,
    body:
      `Hi ${name},\n\n` +
      `Just checking in on ${event}. I wanted to see if you still had questions or if dates are still open on your side.\n\n` +
      `Happy to help whenever you're ready.\n\n` +
      `${signer}\n${biz}`,
  };
}

function templateInvoiceReminder(inv, brand, balance) {
  const name = firstName(inv?.client);
  const event = inv?.event || inv?.eventName || "your event";
  const due = inv?.due || inv?.dueDate || "the due date";
  const biz = brand?.businessName || brand?.djName || "DJ Ray Events";
  const signer = brand?.djName || brand?.businessName || biz;
  return {
    subject: `Friendly reminder: ${money(balance)} still open for ${event}`,
    body:
      `Hi ${name},\n\n` +
      `This is a reminder that ${money(balance)} is still open for ${event}` +
      (due ? ` (due ${due})` : "") +
      `.\n\n` +
      `If you already sent payment, thank you — you can ignore this note. Otherwise I'm happy to resend the invoice or answer any questions.\n\n` +
      `${signer}\n${biz}`,
  };
}

function brandingFor(businesses, profile, businessId) {
  const list = Array.isArray(businesses) ? businesses : [];
  const biz =
    list.find((b) => b && String(b.id) === String(businessId || "")) ||
    list.find((b) => b && b.kind === "dj") ||
    list[0] ||
    null;
  const base = profile && typeof profile === "object" ? profile : {};
  return {
    businessId: biz?.id || businessId || "biz_dj_ray",
    businessName: biz?.documentBusinessName || biz?.name || base.businessName || "DJ Ray Events",
    djName: base.djName || biz?.name || base.businessName || "DJ Ray",
    email: biz?.email || base.email || "",
    phone: biz?.phone || base.phone || "",
    address: biz?.documentAddress || base.address || "",
    brandColor: biz?.brandColor || base.brandColor || "#6C4DF6",
  };
}

function makeSuggestion(partial) {
  return {
    dedupeKey: partial.dedupeKey,
    kind: partial.kind,
    title: partial.title,
    prompt: partial.prompt,
    entityType: partial.entityType || null,
    entityId: partial.entityId != null ? String(partial.entityId) : null,
    businessId: partial.businessId || null,
    recipientEmail: partial.recipientEmail || null,
    draftSubject: partial.draftSubject || null,
    draftBody: partial.draftBody || null,
    sendsClientEmail: !!partial.sendsClientEmail,
    payload: partial.payload || {},
  };
}

/**
 * @param {object} input
 * @param {object} input.settings
 * @param {Array} input.leads
 * @param {Array} input.invoices
 * @param {Array} input.events
 * @param {Array} input.rentals
 * @param {Array} input.meetings
 * @param {Array} input.clients
 * @param {Array} input.businesses
 * @param {object} input.profile
 * @param {Date|string} [input.now]
 * @param {string} [input.timeZone]
 * @param {Set<string>|string[]} [input.existingKeys] keys already stored (any status)
 */
function generateCueSuggestions(input = {}) {
  const settings = normalizeSettings(input.settings);
  const timeZone = input.timeZone || TZ_DEFAULT;
  const now = input.now ? new Date(input.now) : new Date();
  const today = ymdInZone(now, timeZone);
  const existing = new Set(
    [...(input.existingKeys || [])].map((k) => String(k))
  );
  const leads = Array.isArray(input.leads) ? input.leads : [];
  const invoices = Array.isArray(input.invoices) ? input.invoices : [];
  const events = Array.isArray(input.events) ? input.events : [];
  const rentals = Array.isArray(input.rentals) ? input.rentals : [];
  const meetings = Array.isArray(input.meetings) ? input.meetings : [];
  const clients = Array.isArray(input.clients) ? input.clients : [];
  const businesses = Array.isArray(input.businesses) ? input.businesses : [];
  const profile = input.profile || {};
  const staff = Array.isArray(input.staff) ? input.staff : [];
  const crewAvailability = input.crewAvailability && typeof input.crewAvailability === "object" ? input.crewAvailability : {};
  const crewConfirmations = input.crewConfirmations && typeof input.crewConfirmations === "object" ? input.crewConfirmations : {};
  const crewRequests = Array.isArray(input.crewRequests) ? input.crewRequests : [];
  const optOutStore = { leads, invoices, events, rentals, clients };
  const emailBlocked = (email) => isEmailOptedOutInStore(email, optOutStore);
  const out = [];

  const push = (row) => {
    if (!row?.dedupeKey || existing.has(row.dedupeKey)) return;
    existing.add(row.dedupeKey);
    out.push(row);
  };

  if (settings.leadFollowup || settings.leadNudge) {
    for (const lead of leads) {
      if (!lead || lead.id == null) continue;
      const stage = lead.stage || "New Inquiry";
      if (CLOSED_LEAD_STAGES.has(stage) || lead.status === "Lost" || lead.status === "Booked") continue;
      const email = leadEmail(lead);
      if (!email) continue;
      if (emailBlocked(email) || lead.emailOptOut) continue;
      const brand = brandingFor(businesses, profile, lead.businessId);
      const lastYmd = leadLastTouchYmd(lead, today, timeZone);
      const quietDays = lastYmd ? daysBetweenYmd(lastYmd, today) : null;
      const contacted = leadWasContacted(lead);
      const isNew = stage === "New Inquiry" && !contacted;

      if (settings.leadFollowup && isNew) {
        const draft = templateLeadFollowup(lead, brand);
        push(
          makeSuggestion({
            dedupeKey: `lead_followup:${lead.id}`,
            kind: "lead_followup",
            title: `New inquiry from ${lead.name || "a lead"}`,
            prompt: `Send a follow-up email to ${lead.name || email}?`,
            entityType: "lead",
            entityId: lead.id,
            businessId: brand.businessId,
            recipientEmail: email,
            draftSubject: draft.subject,
            draftBody: draft.body,
            sendsClientEmail: true,
            payload: { leadName: lead.name || "", event: lead.event || "", stage },
          })
        );
        continue;
      }

      if (settings.leadNudge && quietDays != null && quietDays >= QUIET_DAYS) {
        const draft = templateLeadNudge(lead, brand);
        push(
          makeSuggestion({
            dedupeKey: `lead_nudge:${lead.id}:${lastYmd}`,
            kind: "lead_nudge",
            title: `${lead.name || "A lead"} went quiet`,
            prompt: `Send a nudge to ${lead.name || email}? No reply in ${quietDays} days.`,
            entityType: "lead",
            entityId: lead.id,
            businessId: brand.businessId,
            recipientEmail: email,
            draftSubject: draft.subject,
            draftBody: draft.body,
            sendsClientEmail: true,
            payload: { leadName: lead.name || "", quietDays, lastYmd },
          })
        );
      }
    }
  }

  if (settings.invoiceReminder) {
    for (const inv of invoices) {
      if (!inv || inv.id == null) continue;
      if (PAID_INVOICE.has(inv.status)) continue;
      const balance = invoiceBalance(inv);
      if (balance <= 0) continue;
      const dueYmd = ymdFromLoose(inv.due || inv.dueDate, timeZone);
      const overdue =
        inv.status === "Overdue" || (dueYmd && daysBetweenYmd(dueYmd, today) > 0);
      if (!overdue) continue;
      const email = invoiceEmail(inv, events, clients);
      if (!email) continue;
      if (emailBlocked(email) || inv.emailOptOut) continue;
      const brand = brandingFor(businesses, profile, inv.businessId);
      const draft = templateInvoiceReminder(inv, brand, balance);
      const weekBucket = dueYmd || today;
      push(
        makeSuggestion({
          dedupeKey: `invoice_reminder:${inv.id}:${weekBucket}`,
          kind: "invoice_reminder",
          title: `Past-due balance for ${inv.client || "a client"}`,
          prompt: `Send a payment reminder to ${inv.client || email} for ${money(balance)}?`,
          entityType: "invoice",
          entityId: inv.id,
          businessId: brand.businessId,
          recipientEmail: email,
          draftSubject: draft.subject,
          draftBody: draft.body,
          sendsClientEmail: true,
          payload: { balance, due: inv.due || inv.dueDate || "", client: inv.client || "" },
        })
      );
    }

    // Event deposits / balances with no invoice row still count as money due.
    for (const ev of events) {
      if (!ev || ev.id == null) continue;
      if (!OPEN_EVENT.has(ev.status) && ev.status !== "Confirmed") continue;
      const linked = invoices.some(
        (inv) => String(inv.eventId || inv.linkedEventId || "") === String(ev.id)
      );
      if (linked) continue;
      const total = Number(ev.totalFee) || 0;
      const paid = (Number(ev.depositPaid) || 0) + (Number(ev.balancePaid) || 0);
      const balance = Math.max(0, total - paid);
      if (balance <= 0) continue;
      const dueYmd =
        ymdFromLoose(ev.balanceDue, timeZone) ||
        ymdFromLoose(ev.depositDue, timeZone) ||
        ymdFromLoose(ev.date, timeZone);
      if (!dueYmd || daysBetweenYmd(dueYmd, today) <= 0) continue;
      const email = liveClientEmail(ev, clients) || normEmail(ev.clientEmail);
      if (!email) continue;
      if (emailBlocked(email) || ev.emailOptOut) continue;
      const brand = brandingFor(businesses, profile, ev.businessId);
      const fakeInv = { client: ev.client, event: ev.name, due: dueYmd };
      const draft = templateInvoiceReminder(fakeInv, brand, balance);
      push(
        makeSuggestion({
          dedupeKey: `invoice_reminder:event:${ev.id}:${dueYmd}`,
          kind: "invoice_reminder",
          title: `Past-due balance for ${ev.client || ev.name || "a client"}`,
          prompt: `Send a payment reminder to ${ev.client || email} for ${money(balance)}?`,
          entityType: "event",
          entityId: ev.id,
          businessId: brand.businessId,
          recipientEmail: email,
          draftSubject: draft.subject,
          draftBody: draft.body,
          sendsClientEmail: true,
          payload: { balance, due: dueYmd, client: ev.client || "" },
        })
      );
    }
  }

  const reminderWindow = (dateYmd) => {
    const delta = daysBetweenYmd(today, dateYmd);
    return delta === 0 || delta === 1;
  };

  if (settings.gigReminder) {
    for (const ev of events) {
      if (!ev || ev.id == null || !ev.date) continue;
      if (ev.status === "Cancelled" || ev.status === "Lost") continue;
      const dateYmd = ymdFromLoose(ev.date, timeZone);
      if (!reminderWindow(dateYmd)) continue;
      const when = dateYmd === today ? "today" : "tomorrow";
      push(
        makeSuggestion({
          dedupeKey: `gig_reminder:${ev.id}:${dateYmd}`,
          kind: "gig_reminder",
          title: `${ev.name || ev.client || "Gig"} is ${when}`,
          prompt: `Keep a reminder for ${ev.name || "this gig"} ${when}${ev.startTime ? ` at ${ev.startTime}` : ""}?`,
          entityType: "event",
          entityId: ev.id,
          businessId: ev.businessId || null,
          sendsClientEmail: false,
          payload: {
            date: dateYmd,
            startTime: ev.startTime || "",
            venue: ev.venue || "",
            client: ev.client || "",
          },
        })
      );
    }
  }

  if (settings.meetingReminder) {
    for (const m of meetings) {
      if (!m || m.id == null || !m.date) continue;
      if (m.status === "cancelled") continue;
      const dateYmd = ymdFromLoose(m.date, timeZone);
      if (!reminderWindow(dateYmd)) continue;
      const when = dateYmd === today ? "today" : "tomorrow";
      const label = m.clientName || m.title || m.meetingTypeTitle || "Meeting";
      push(
        makeSuggestion({
          dedupeKey: `meeting_reminder:${m.id}:${dateYmd}`,
          kind: "meeting_reminder",
          title: `Meeting with ${label} is ${when}`,
          prompt: `Keep a reminder for your meeting with ${label} ${when}${m.startTime ? ` at ${m.startTime}` : ""}?`,
          entityType: "meeting",
          entityId: m.id,
          sendsClientEmail: false,
          payload: {
            date: dateYmd,
            startTime: m.startTime || "",
            clientName: m.clientName || "",
          },
        })
      );
    }
  }

  if (settings.rentalReminder) {
    for (const r of rentals) {
      if (!r || r.id == null) continue;
      if (r.status === "Cancelled" || r.status === "Completed") continue;
      const dateYmd = ymdFromLoose(r.startDate || r.date, timeZone);
      if (!reminderWindow(dateYmd)) continue;
      const when = dateYmd === today ? "today" : "tomorrow";
      const label = r.eventName || r.name || r.client || "Rental";
      push(
        makeSuggestion({
          dedupeKey: `rental_reminder:${r.id}:${dateYmd}`,
          kind: "rental_reminder",
          title: `${label} is ${when}`,
          prompt: `Keep a reminder for ${label} ${when}?`,
          entityType: "rental",
          entityId: r.id,
          businessId: r.businessId || null,
          sendsClientEmail: false,
          payload: { date: dateYmd, client: r.client || "", startDate: r.startDate || "" },
        })
      );
    }
  }

  const staffName = (id) => (staff.find((s) => String(s.id) === String(id)) || {}).name || "Crew";
  const confirmationOf = (key, staffId) => {
    const row = (crewConfirmations[key] || {})[staffId] || (crewConfirmations[key] || {})[String(staffId)];
    return row?.status || "pending";
  };

  for (const [staffId, raw] of Object.entries(crewAvailability)) {
    const row = raw && typeof raw === "object" ? raw : {};
    const entries = [
      ...(Array.isArray(row.unavailable) ? row.unavailable : []).map((e) => ({ ...e, kind: "range" })),
      ...(Array.isArray(row.recurringOff) ? row.recurringOff : []).map((e) => ({ ...e, kind: "recurring" })),
    ];
    for (const entry of entries) {
      const status = String(entry.status || (entry.source === "crew" ? "pending" : "approved"));
      if (status !== "pending") continue;
      const label = entry.kind === "recurring"
        ? `every weekday ${entry.weekday}`
        : `${entry.start || ""}${entry.end && entry.end !== entry.start ? ` to ${entry.end}` : ""}`;
      push(
        makeSuggestion({
          dedupeKey: `crew_timeoff:${staffId}:${entry.id}`,
          kind: "crew_timeoff",
          title: `${staffName(staffId)} requested time off`,
          prompt: `Approve or deny ${staffName(staffId)}'s time off for ${label}? It stays pending until you decide.`,
          entityType: "staff",
          entityId: staffId,
          sendsClientEmail: false,
          payload: { staffId, entryId: entry.id, label, note: entry.note || "" },
        })
      );
    }
  }

  const crewJobs = [];
  for (const ev of events) {
    if (!ev || ev.id == null || !ev.date) continue;
    if (ev.status === "Cancelled" || ev.status === "Lost") continue;
    const ids = new Set((ev.assignedStaffIds || []).map(String));
    for (const member of staff) {
      if ((member.assignedEventIds || []).some((id) => String(id) === String(ev.id))) ids.add(String(member.id));
    }
    for (const staffId of ids) {
      crewJobs.push({
        key: `event:${ev.id}`,
        staffId,
        date: ymdFromLoose(ev.date, timeZone),
        name: ev.name || ev.client || "Event",
        entityType: "event",
        entityId: ev.id,
        businessId: ev.businessId || null,
      });
    }
  }
  for (const rental of rentals) {
    if (!rental || rental.id == null) continue;
    if (rental.status === "Cancelled") continue;
    for (const row of rental.crew || []) {
      if (row?.staffId == null) continue;
      crewJobs.push({
        key: `rental:${rental.id}`,
        staffId: row.staffId,
        date: ymdFromLoose(rental.startDate || rental.date, timeZone),
        name: rental.eventName || rental.name || rental.client || "Rental",
        entityType: "rental",
        entityId: rental.id,
        businessId: rental.businessId || null,
      });
    }
  }
  for (const job of crewJobs) {
    if (!job.date) continue;
    const status = confirmationOf(job.key, job.staffId);
    const delta = daysBetweenYmd(today, job.date);
    if (status === "declined") {
      push(
        makeSuggestion({
          dedupeKey: `crew_declined:${job.key}:${job.staffId}`,
          kind: "crew_declined",
          title: `${staffName(job.staffId)} declined ${job.name}`,
          prompt: `${staffName(job.staffId)} declined ${job.name} on ${job.date}. Reassign or follow up? Nothing is sent automatically.`,
          entityType: job.entityType,
          entityId: job.entityId,
          businessId: job.businessId,
          sendsClientEmail: false,
          payload: { staffId: job.staffId, date: job.date, job: job.name },
        })
      );
    } else if (status !== "confirmed" && delta != null && delta >= 0 && delta <= 3) {
      push(
        makeSuggestion({
          dedupeKey: `crew_unconfirmed:${job.key}:${job.staffId}:${job.date}`,
          kind: "crew_unconfirmed",
          title: `${staffName(job.staffId)} has not confirmed ${job.name}`,
          prompt: `${job.name} is in ${delta} day${delta === 1 ? "" : "s"} and ${staffName(job.staffId)} is still unconfirmed.`,
          entityType: job.entityType,
          entityId: job.entityId,
          businessId: job.businessId,
          sendsClientEmail: false,
          payload: { staffId: job.staffId, date: job.date, job: job.name, days: delta },
        })
      );
    }
  }

  for (const req of crewRequests) {
    if (!req || req.status !== "pending") continue;
    const kind = req.type === "pickup" ? "crew_pickup" : "crew_swap";
    push(
      makeSuggestion({
        dedupeKey: `${kind}:${req.id}`,
        kind,
        title: `${staffName(req.staffId)} requested a ${req.type || "crew change"}`,
        prompt: `Approve or deny this ${req.type || "request"} for ${req.jobKey || "a job"}? Nothing is assigned until you approve.`,
        entityType: req.kind === "rental" ? "rental" : "event",
        entityId: req.jobId,
        sendsClientEmail: false,
        payload: { requestId: req.id, staffId: req.staffId, jobKey: req.jobKey, type: req.type },
      })
    );
  }

  return out;
}

function buildDailyBrief({
  now = new Date(),
  timeZone = TZ_DEFAULT,
  events = [],
  meetings = [],
  rentals = [],
  invoices = [],
  leads = [],
  suggestions = [],
  profile = {},
} = {}) {
  const today = ymdInZone(now, timeZone);
  const tomorrowDate = new Date(now.getTime() + DAY_MS);
  const tomorrow = ymdInZone(tomorrowDate, timeZone);
  const first = (profile.djName || profile.businessName || "there").split(/\s+/)[0];

  const todaysEvents = (events || []).filter((e) => ymdFromLoose(e.date, timeZone) === today);
  const todaysMeetings = (meetings || []).filter(
    (m) => m.status !== "cancelled" && ymdFromLoose(m.date, timeZone) === today
  );
  const todaysRentals = (rentals || []).filter(
    (r) => ymdFromLoose(r.startDate || r.date, timeZone) === today
  );
  const dueInvoices = (invoices || []).filter((inv) => {
    if (PAID_INVOICE.has(inv.status) || invoiceBalance(inv) <= 0) return false;
    const due = ymdFromLoose(inv.due || inv.dueDate, timeZone);
    return inv.status === "Overdue" || (due && daysBetweenYmd(due, today) >= 0);
  });
  const openLeads = (leads || []).filter(
    (l) => !CLOSED_LEAD_STAGES.has(l.stage || "New Inquiry") && l.status !== "Lost" && l.status !== "Booked"
  );
  const pending = (suggestions || []).filter((s) => !s.status || s.status === "pending");
  const drafted = pending.filter((s) => s.sendsClientEmail || s.sends_client_email);

  const lines = [];
  lines.push(`Good morning, ${first}.`);
  lines.push("");
  lines.push(`Today is ${today} (${timeZone}).`);
  lines.push("");
  lines.push("Today's schedule");
  if (!todaysEvents.length && !todaysMeetings.length && !todaysRentals.length) {
    lines.push("• Nothing on the calendar today.");
  } else {
    for (const e of todaysEvents) {
      lines.push(
        `• Gig: ${e.name || e.client || "Event"}${e.startTime ? ` · ${e.startTime}` : ""}${e.venue ? ` · ${e.venue}` : ""}`
      );
    }
    for (const m of todaysMeetings) {
      lines.push(
        `• Meeting: ${m.clientName || m.title || "Meeting"}${m.startTime ? ` · ${m.startTime}` : ""}`
      );
    }
    for (const r of todaysRentals) {
      lines.push(`• Rental: ${r.eventName || r.name || r.client || "Rental"}`);
    }
  }
  lines.push("");
  lines.push("What's due");
  if (!dueInvoices.length) {
    lines.push("• No invoices due or overdue.");
  } else {
    for (const inv of dueInvoices.slice(0, 12)) {
      lines.push(
        `• ${inv.client || "Client"} · ${money(invoiceBalance(inv))} · ${inv.status || "Unpaid"}${inv.due ? ` · due ${inv.due}` : ""}`
      );
    }
  }
  lines.push("");
  lines.push("Open inquiries");
  lines.push(`• ${openLeads.length} open lead${openLeads.length === 1 ? "" : "s"}.`);
  lines.push("");
  lines.push("Cue already drafted");
  if (!drafted.length) {
    lines.push("• No client emails waiting for your approval.");
  } else {
    for (const s of drafted.slice(0, 12)) {
      lines.push(`• ${s.title || s.prompt}`);
    }
  }
  lines.push("");
  lines.push("Nothing is sent to a client until you tap Approve in Cue.");

  return {
    date: today,
    tomorrow,
    subject: `Cue morning brief · ${today}`,
    text: lines.join("\n"),
    summary: {
      events: todaysEvents.length,
      meetings: todaysMeetings.length,
      rentals: todaysRentals.length,
      dueInvoices: dueInvoices.length,
      openLeads: openLeads.length,
      pendingSuggestions: pending.length,
      draftedEmails: drafted.length,
    },
    items: {
      events: todaysEvents.map((e) => ({
        id: e.id,
        name: e.name || e.client || "Event",
        startTime: e.startTime || "",
        venue: e.venue || "",
      })),
      meetings: todaysMeetings.map((m) => ({
        id: m.id,
        name: m.clientName || m.title || "Meeting",
        startTime: m.startTime || "",
      })),
      rentals: todaysRentals.map((r) => ({
        id: r.id,
        name: r.eventName || r.name || r.client || "Rental",
      })),
      invoices: dueInvoices.slice(0, 12).map((inv) => ({
        id: inv.id,
        client: inv.client || "",
        balance: invoiceBalance(inv),
        due: inv.due || inv.dueDate || "",
        status: inv.status || "",
      })),
      drafts: drafted.slice(0, 12).map((s) => ({
        id: s.id || s.dedupeKey || s.dedupe_key,
        title: s.title || s.prompt,
        kind: s.kind,
      })),
    },
  };
}

module.exports = {
  DAY_MS,
  QUIET_DAYS,
  TZ_DEFAULT,
  DEFAULT_SETTINGS,
  normalizeSettings,
  ymdInZone,
  parseLooseDate,
  ymdFromLoose,
  daysBetweenYmd,
  generateCueSuggestions,
  buildDailyBrief,
  brandingFor,
  templateLeadFollowup,
  templateLeadNudge,
  templateInvoiceReminder,
  invoiceBalance,
  leadEmail,
};
