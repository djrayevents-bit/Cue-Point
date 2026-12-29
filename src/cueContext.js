/** Shared CUE context helpers — used by full-page Cue + CueAssistant panel. */

import { buildEventFinancialComputed } from "./eventMoney";

/** Resolve display client name from event shape (client | clientName | contacts). */
export const eventClientName = (ev) => {
  if (!ev) return "";
  if (ev.client && String(ev.client).trim()) return String(ev.client).trim();
  if (ev.clientName && String(ev.clientName).trim()) return String(ev.clientName).trim();
  const c = (ev.contacts || [])[0];
  if (c) {
    const n = `${c.first || ""} ${c.last || ""}`.trim();
    if (n) return n;
    if (c.name) return String(c.name).trim();
  }
  return "";
};

const clientLabel = (c) => {
  const n = `${c?.first || ""} ${c?.last || ""}`.trim();
  return n || c?.name || "Unnamed";
};

/** Compact event row for business snapshot (times + money for “last gig” questions). */
const summarizeEventForBusiness = (e, invoices) => {
  const computed = buildEventFinancialComputed(e, invoices);
  return {
    name: e.name || "Unnamed",
    date: e.date || null,
    start_time: e.startTime || null,
    end_time: e.endTime || null,
    type: e.type || "Event",
    venue: e.venue || null,
    status: e.status || "Confirmed",
    client: eventClientName(e) || null,
    fee: Number(e.totalFee) || 0,
    amount_paid: computed.amount_paid,
    balance_remaining: computed.balance_remaining,
    deposit_status: computed.deposit_status,
  };
};

/**
 * Structured business snapshot for POST /api/cue/chat (scope: "business").
 * Uses live AppContext fields (pricingPackages / addOns — not packages/addons).
 */
export const buildBusinessContextSnapshot = ({
  profile = {},
  events = [],
  clients = [],
  leads = [],
  invoices = [],
  expenses = [],
  staff = [],
  pricingPackages = [],
  addOns = [],
  focusedEventId = "",
  timelines = {},
  wardrobeCategories = [],
  equipmentCategories = [],
  equipmentLocations = [],
} = {}) => {
  const today = new Date().toISOString().slice(0, 10);
  const thisYear = new Date().getFullYear();

  const upcomingEvents = (events || [])
    .filter((e) => e.date && e.date >= today)
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(0, 10)
    .map((e) => summarizeEventForBusiness(e, invoices));

  const pastEvents = (events || [])
    .filter((e) => e.date && e.date < today)
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 10)
    .map((e) => summarizeEventForBusiness(e, invoices));

  const clientList = (clients || []).slice(0, 15).map((c) => ({
    name: clientLabel(c),
  }));

  const activeLeads = (leads || [])
    .filter((l) => l.stage !== "Converted" && l.stage !== "Lost")
    .slice(0, 8)
    .map((l) => ({
      name: l.name || "Unnamed",
      stage: l.stage || "New",
      eventType: l.eventType || l.event || null,
      eventDate: l.eventDate || null,
      budget: l.budget != null && l.budget !== "" ? Number(l.budget) || l.budget : null,
    }));

  const yearRevenue = (invoices || [])
    .filter((inv) => inv.status === "Paid" && inv.issued && String(inv.issued).startsWith(String(thisYear)))
    .reduce((s, inv) => s + (Number(inv.amount) || 0), 0);
  const yearExpenses = (expenses || [])
    .filter((ex) => ex.date && String(ex.date).startsWith(String(thisYear)))
    .reduce((s, ex) => s + (Number(ex.amount) || 0), 0);
  const outstandingInvoices = (invoices || [])
    .filter((inv) => inv.status === "Sent" || inv.status === "Overdue")
    .reduce((s, inv) => s + (Number(inv.amount) || 0), 0);

  const packages = (pricingPackages || []).map((p) => ({
    name: p.name,
    price: Number(p.price) || 0,
  }));
  const addons = (addOns || []).map((a) => ({
    name: a.name,
    price: Number(a.price) || 0,
  }));

  const team = (staff || []).map((s) => ({
    name: s.name,
    role: s.role,
    rate: Number(s.rate) || 0,
    rateType: s.rateType || null,
  }));

  const focused = focusedEventId
    ? (events || []).find((e) => String(e.id) === String(focusedEventId))
    : null;

  const focusedEvent = focused
    ? {
        ...summarizeEventForBusiness(focused, invoices),
        notes: focused.notes || null,
        _computed: buildEventFinancialComputed(focused, invoices),
        _timeline: timelines?.[focused.id] || timelines?.[String(focused.id)] || [],
      }
    : null;

  return {
    profile: {
      businessName: profile.businessName || null,
      djName: profile.djName || null,
      website: profile.website || null,
    },
    year: thisYear,
    today,
    financials: {
      revenue_collected: yearRevenue,
      expenses: yearExpenses,
      net_profit: yearRevenue - yearExpenses,
      outstanding_invoices: outstandingInvoices,
    },
    upcoming_events: upcomingEvents,
    past_events: pastEvents,
    /** Most recent past gig first — use for “last event” questions */
    last_event: pastEvents[0] || null,
    clients: clientList,
    clients_total: (clients || []).length,
    active_leads: activeLeads,
    packages,
    add_ons: addons,
    staff: team,
    focused_event: focusedEvent,
    wardrobe_categories: (wardrobeCategories || []).length
      ? wardrobeCategories
      : ["Suit Jacket", "Dress Shirt", "Pants", "Vest", "Tie", "Bow Tie", "Shoes", "Belt", "Accessories", "Full Outfit", "Other"],
    equipment_categories: (equipmentCategories || []).length
      ? equipmentCategories
      : ["Speakers", "Subwoofers", "Mixers", "Controllers", "Lighting", "Microphones", "Cables & Stands", "Laptops", "DJ Accessories", "Other"],
    equipment_locations: (equipmentLocations || []).length
      ? equipmentLocations
      : ["Home", "Van / Vehicle", "Storage Unit", "Venue Locker", "Other"],
  };
};

const cueContactPreview = (contact) => {
  if (!contact || typeof contact !== "object") return null;
  return {
    first: contact.first || "",
    last: contact.last || "",
    relationship: contact.relationship || contact.role || "",
  };
};

/** Attach authoritative financials for event-scoped CUE calls. Emails/phones stay off unless a later task asks. */
export const enrichEventForCue = (ev, invoices) => {
  if (!ev || typeof ev !== "object") return null;
  return {
    id: ev.id,
    name: ev.name || "",
    client: eventClientName(ev) || ev.client || null,
    clientName: eventClientName(ev) || ev.clientName || null,
    date: ev.date || "",
    endDate: ev.endDate || "",
    type: ev.type || ev.eventType || "",
    venue: ev.venue || ev.venueFull?.name || "",
    startTime: ev.startTime || "",
    endTime: ev.endTime || "",
    setupTime: ev.setupTime || "",
    guests: ev.guests || "",
    status: ev.status || "",
    package: ev.package || "",
    notes: ev.notes || "",
    doNotPlay: ev.doNotPlay || ev.music?.doNotPlay || "",
    music: ev.music && typeof ev.music === "object"
      ? { mustPlay: ev.music.mustPlay || "", doNotPlay: ev.music.doNotPlay || "", genres: ev.music.genres || [] }
      : undefined,
    contacts: Array.isArray(ev.contacts) ? ev.contacts.map(cueContactPreview).filter(Boolean) : [],
    businessId: ev.businessId || "",
    _computed: buildEventFinancialComputed(ev, invoices),
  };
};

/** Anthropic messages must alternate and start with user — drop leading assistant turns. */
export const sanitizeCueHistory = (history = []) => {
  const cleaned = (history || [])
    .filter((m) => m && (m.role === "user" || m.role === "assistant") && typeof m.content === "string")
    .map((m) => ({ role: m.role, content: m.content }));
  let i = 0;
  while (i < cleaned.length && cleaned[i].role === "assistant") i += 1;
  return cleaned.slice(i);
};

/** Merge questionnaire answers from local cache + live instance for CUE night_brief. */
export const resolveQuestionnaireForCue = (eventId, questionnaireAnswers = {}, questionnaireInstances = [], questionCatalog = []) => {
  if (eventId == null || eventId === "") return null;
  const id = String(eventId);
  const cached = questionnaireAnswers?.[eventId] ?? questionnaireAnswers?.[id] ?? null;
  const inst = (questionnaireInstances || []).find((q) => String(q.eventId) === id);
  const merged = { ...(cached || {}), ...(inst?.answers || {}) };
  const questions = (inst?.questions?.length ? inst.questions : questionCatalog) || [];
  const rows = Object.entries(merged)
    .filter(([k]) => !String(k).startsWith("__"))
    .map(([qId, val]) => {
      const answer = val && typeof val === "object" && "answer" in val ? val.answer : val;
      if (answer == null || String(answer).trim() === "") return null;
      const q = questions.find((qq) => String(qq.id) === String(qId));
      return {
        id: qId,
        question: q?.q || `Question ${qId}`,
        section: q?.section || "General",
        answer: String(answer),
      };
    })
    .filter(Boolean);
  if (!rows.length) return null;
  return {
    templateId: inst?.templateId || cached?.__templateId || null,
    status: inst?.status || null,
    answers: rows,
  };
};

export const EVENT_SCOPED_CUE_INTENTS = new Set([
  "timeline", "mc_scripts", "night_brief",
  "dayof_next", "dayof_mc", "dayof_replan",
]);
