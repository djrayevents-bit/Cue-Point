/** Phone layout helpers: More menu groups, lead filters, rental cards, business chips. */

import { ALL_BUSINESSES_ID } from "./businesses.js";

export const PHONE_MORE_GROUP_DAILY = "Daily operations";
export const PHONE_MORE_GROUP_SETUP = "Setup & Settings";

export const LEAD_STAGE_FILTERS = [
  "All",
  "New Inquiry",
  "Quoted",
  "Negotiating",
  "Ready to Book",
  "Booked",
  "Lost",
];

/** Phone More destinations, grouped so the hub is not a flat wall of rows. */
export const PHONE_MORE_ITEMS = [
  { label: "Progress", blurb: "Upcoming event and rental progress", section: "progress", group: PHONE_MORE_GROUP_DAILY, tint: "#EFEBFF", ink: "#6C4DF6", mark: "%" },
  { label: "Cue", blurb: "Suggestions that wait for your yes", section: "cue", group: PHONE_MORE_GROUP_DAILY, tint: "#EFEBFF", ink: "#6C4DF6", mark: "✦" },
  { label: "Leads", blurb: "Inquiries and follow-ups", section: "leads", group: PHONE_MORE_GROUP_DAILY, tint: "#E8F4FC", ink: "#2563EB", mark: "L" },
  { label: "Rentals", blurb: "Gear invoices and contracts", section: "rentals", group: PHONE_MORE_GROUP_DAILY, tint: "#DBEAFE", ink: "#2563EB", mark: "💵" },
  { label: "Calendar", blurb: "Gigs, rentals, and blocked dates", section: "availability", group: PHONE_MORE_GROUP_DAILY, tint: "#EDE9FE", ink: "#6C4DF6", mark: "📅" },
  { label: "Equipment", blurb: "Inventory and NFC tags", section: "equipment", group: PHONE_MORE_GROUP_DAILY, tint: "#DBEAFE", ink: "#2563EB", mark: "📦" },
  { label: "Partner desk", blurb: "Approvals and partner submissions", section: "partner", group: PHONE_MORE_GROUP_DAILY, tint: "#EDE9FE", ink: "#6C4DF6", mark: "🤝" },
  { label: "Client Portals", blurb: "Share gig and rental links with clients", section: "clientportal", group: PHONE_MORE_GROUP_DAILY, tint: "#EDE9FE", ink: "#6C4DF6", mark: "🌐" },
  { label: "Clients", blurb: "Everyone you have booked", section: "clients", group: PHONE_MORE_GROUP_DAILY, tint: "#DBEAFE", ink: "#2563EB", mark: "👤" },
  { label: "Scheduling", blurb: "Share a booking link", section: "meetings", group: PHONE_MORE_GROUP_DAILY, tint: "#EDE9FE", ink: "#6C4DF6", mark: "🗓️" },
  { label: "Quick Texts", blurb: "Saved SMS and email templates", section: "quicktexts", group: PHONE_MORE_GROUP_DAILY, tint: "#EDE9FE", ink: "#6C4DF6", mark: "💬" },
  { label: "Financials", blurb: "Invoices, expenses and P&L", section: "financials", group: PHONE_MORE_GROUP_DAILY, tint: "#DCFCE7", ink: "#16A34A", mark: "📊" },
  { label: "Templates", blurb: "Run sheets, quotes and replies", section: "templates", group: PHONE_MORE_GROUP_SETUP, tint: "#FFEDD5", ink: "#C2410C", mark: "📄" },
  { label: "Music", blurb: "Set lists and vibe blocks", section: "music", group: PHONE_MORE_GROUP_SETUP, tint: "#EDE9FE", ink: "#6C4DF6", mark: "♪" },
  { label: "Automations", blurb: "Follow-ups that send themselves", section: "automations", group: PHONE_MORE_GROUP_SETUP, tint: "#EDE9FE", ink: "#6C4DF6", mark: "⚡" },
  { label: "Pricing and Packaging", blurb: "Packages and add-ons", section: "pricing", group: PHONE_MORE_GROUP_SETUP, tint: "#FFEDD5", ink: "#C2410C", mark: "🏷" },
  { label: "Venues", blurb: "Saved locations", section: "venues", group: PHONE_MORE_GROUP_SETUP, tint: "#FFEDD5", ink: "#C2410C", mark: "📍" },
  { label: "Wardrobe", blurb: "Outfits per event", section: "wardrobe", group: PHONE_MORE_GROUP_SETUP, tint: "#EDE9FE", ink: "#6C4DF6", mark: "👗" },
  { label: "Staff", blurb: "MCs, dancers, ops", section: "staff", group: PHONE_MORE_GROUP_SETUP, tint: "#DCFCE7", ink: "#16A34A", mark: "👥" },
  { label: "Crew availability", blurb: "Who is free, off, pending, or booked", section: "crew", group: PHONE_MORE_GROUP_DAILY, tint: "#DCFCE7", ink: "#16A34A", mark: "🗓️" },
  { label: "Lists & Defaults", blurb: "Event types, roles, and reminder lists", section: "preferences", group: PHONE_MORE_GROUP_SETUP, tint: "#F3F4F6", ink: "#4B5563", mark: "☰" },
  { label: "Settings", blurb: "Account, profile and branding", section: "settings", group: PHONE_MORE_GROUP_SETUP, tint: "#F3F4F6", ink: "#4B5563", mark: "⚙️" },
];

export function phoneMoreGroups(items = PHONE_MORE_ITEMS) {
  const groups = [];
  const index = new Map();
  (items || []).forEach((item) => {
    const name = item.group || PHONE_MORE_GROUP_SETUP;
    if (!index.has(name)) {
      const bucket = { name, items: [] };
      index.set(name, bucket);
      groups.push(bucket);
    }
    index.get(name).items.push(item);
  });
  return groups;
}

export function leadStageValue(lead) {
  return lead?.stage || "New Inquiry";
}

export function leadMatchesStageFilter(lead, filter) {
  if (!filter || filter === "All") return true;
  return leadStageValue(lead) === filter;
}

export function leadSearchFields(lead) {
  return [
    lead?.name,
    lead?.email,
    lead?.phone,
    lead?.event,
    lead?.eventType,
    lead?.venue,
    lead?.date,
    lead?.stage,
    lead?.source,
    lead?.status,
    lead?.note,
  ];
}

export function rentalGearCount(rental) {
  return (rental?.items || []).reduce((sum, item) => sum + (Number(item?.qty) || 1), 0);
}

export function rentalCardTitle(rental) {
  return rental?.eventName || rental?.name || rental?.client || "Untitled rental";
}

export function rentalCardDateLabel(rental) {
  const start = rental?.startDate || "";
  const end = rental?.endDate || "";
  if (start && end && start !== end) return `${start} → ${end}`;
  return start || end || "Date TBD";
}

export function phoneBusinessChips(businesses = []) {
  return [
    { id: ALL_BUSINESSES_ID, label: "All", name: "All businesses" },
    ...(businesses || []).map((row) => {
      const name = String(row?.name || "").trim() || "Business";
      return { id: row.id, label: name, name };
    }),
  ];
}

export function phoneLeadOpenTarget(row) {
  if (!row) return null;
  if (row.isLead && row.leadId != null && row.leadId !== "") {
    return { kind: "lead", id: String(row.leadId) };
  }
  if (row.id != null && row.id !== "") return { kind: "event", id: String(row.id) };
  return null;
}
