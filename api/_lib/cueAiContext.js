/** Minimize event / lead / business fields sent to the AI provider. */

const EMAIL_RE = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
const PHONE_RE = /(?:\+?1[-.\s]?)?(?:\(?\d{3}\)?[-.\s]?)\d{3}[-.\s]?\d{4}/g;

function wantsContactDetails(intent, message) {
  if (intent === "lead_email" || intent === "new_event") return true;
  const text = String(message || "").toLowerCase();
  return /\b(e-?mail|phone|call|text|sms|contact)\b/.test(text);
}

function publicContact(contact, includeDetails) {
  if (!contact || typeof contact !== "object") return null;
  const out = {
    first: contact.first || "",
    last: contact.last || "",
    relationship: contact.relationship || contact.role || "",
  };
  if (includeDetails) {
    if (contact.email) out.email = contact.email;
    if (contact.phone) out.phone = contact.phone;
  }
  return out;
}

function minimizeEventForAi(event, { intent = "chat", message = "" } = {}) {
  if (!event || typeof event !== "object") return null;
  const includeDetails = wantsContactDetails(intent, message);
  const dayOf = String(intent || "").startsWith("dayof_") || intent === "night_brief" || intent === "timeline" || intent === "mc_scripts";
  const out = {
    id: event.id,
    name: event.name || "",
    client: event.client || event.clientName || "",
    date: event.date || "",
    endDate: event.endDate || "",
    type: event.type || event.eventType || "",
    venue: event.venue || event.venueFull?.name || "",
    venueCity: event.venueFull?.city || event.city || "",
    startTime: event.startTime || "",
    endTime: event.endTime || "",
    setupTime: event.setupTime || "",
    guests: event.guests || "",
    status: event.status || "",
    package: event.package || event.packageName || "",
    hours: event.hours || "",
    doNotPlay: event.doNotPlay || event.music?.doNotPlay || "",
    mustPlay: event.music?.mustPlay || "",
    businessId: event.businessId || "",
  };
  if (dayOf || intent === "chat") {
    out.notes = event.notes || "";
  }
  if (event.music && typeof event.music === "object") {
    out.music = {
      mustPlay: event.music.mustPlay || "",
      doNotPlay: event.music.doNotPlay || "",
      genres: Array.isArray(event.music.genres) ? event.music.genres : [],
    };
  }
  if (Array.isArray(event.contacts)) {
    out.contacts = event.contacts.map((c) => publicContact(c, includeDetails)).filter(Boolean);
  }
  if (includeDetails) {
    if (event.clientEmail) out.clientEmail = event.clientEmail;
    if (event.clientPhone) out.clientPhone = event.clientPhone;
  }
  if (event._computed) out._computed = event._computed;
  if (event._timeline) out._timeline = event._timeline;
  if (event._announcementScripts) out._announcementScripts = event._announcementScripts;
  if (event.nightOfBrief) out.nightOfBrief = event.nightOfBrief;
  if (event._dayOf) out._dayOf = event._dayOf;
  return out;
}

function minimizeLeadForAi(lead, { intent = "chat", message = "" } = {}) {
  if (!lead || typeof lead !== "object") return null;
  const includeDetails = wantsContactDetails(intent, message);
  const out = {
    id: lead.id,
    name: lead.name || "",
    event: lead.event || lead.eventType || "",
    eventType: lead.eventType || "",
    date: lead.date || lead.eventDate || "",
    venue: lead.venue || "",
    stage: lead.stage || "",
    status: lead.status || "",
    budget: lead.budget ?? null,
    source: lead.source || "",
    note: lead.note || lead.notes || "",
    businessId: lead.businessId || "",
  };
  if (includeDetails) {
    if (lead.email) out.email = lead.email;
    if (lead.phone) out.phone = lead.phone;
  }
  return out;
}

function minimizeLeadsForAi(leads, opts) {
  return (Array.isArray(leads) ? leads : [])
    .filter((l) => l && l.stage !== "Converted" && l.stage !== "Lost")
    .slice(0, 12)
    .map((l) => minimizeLeadForAi(l, opts));
}

function minimizeProfileForAi(profile, { intent, message } = {}) {
  if (!profile || typeof profile !== "object") return {};
  const includeDetails = wantsContactDetails(intent, message);
  const out = {
    businessName: profile.businessName || "",
    djName: profile.djName || "",
    city: profile.city || "",
  };
  if (includeDetails) {
    if (profile.email) out.email = profile.email;
    if (profile.phone) out.phone = profile.phone;
  }
  return out;
}

function redactContactStrings(value) {
  if (typeof value === "string") {
    return value.replace(EMAIL_RE, "[email]").replace(PHONE_RE, "[phone]");
  }
  if (Array.isArray(value)) return value.map(redactContactStrings);
  if (value && typeof value === "object") {
    const out = {};
    for (const [k, v] of Object.entries(value)) out[k] = redactContactStrings(v);
    return out;
  }
  return value;
}

module.exports = {
  wantsContactDetails,
  minimizeEventForAi,
  minimizeLeadForAi,
  minimizeLeadsForAi,
  minimizeProfileForAi,
  redactContactStrings,
};
