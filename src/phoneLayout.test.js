import {
  LEAD_STAGE_FILTERS,
  PHONE_MORE_GROUP_DAILY,
  PHONE_MORE_GROUP_SETUP,
  PHONE_MORE_ITEMS,
  leadMatchesStageFilter,
  leadSearchFields,
  phoneBusinessChips,
  phoneLeadOpenTarget,
  phoneMoreGroups,
  rentalCardDateLabel,
  rentalCardTitle,
  rentalGearCount,
} from "./phoneLayout.js";
import { ALL_BUSINESSES_ID, DJ_RAY_BUSINESS_ID, RENTALS_BUSINESS_ID } from "./businesses.js";
import { filterByQuery } from "./listSearch.js";

const assert = (cond, msg) => {
  if (!cond) throw new Error(msg);
};

const labels = PHONE_MORE_ITEMS.map((item) => item.label);
assert(!labels.includes("Contracts"), "duplicate Contracts row is removed");
assert(labels.includes("Cue"), "Cue inbox is reachable from More");
assert(labels.includes("Leads"), "Leads is reachable from More");
assert(labels.includes("Rentals"), "Rentals is reachable from More");
assert(labels.includes("Calendar"), "Calendar is reachable from More");
assert(labels.includes("Equipment"), "Equipment is reachable from More");
assert(labels.includes("Partner desk"), "Partner desk is reachable from More");
assert(labels.includes("Client Portals"), "Client Portals is reachable from More");
assert(!labels.includes("Client Portal Rentals"), "legacy rental portal row is merged into Client Portals");
assert(!PHONE_MORE_ITEMS.some((item) => item.section === "rentalportal"), "More no longer opens a separate rental portal section");

const groups = phoneMoreGroups();
assert(groups.length === 2, "More is organized into two groups");
assert(groups[0].name === PHONE_MORE_GROUP_DAILY, "first group is Daily operations");
assert(groups[1].name === PHONE_MORE_GROUP_SETUP, "second group is Setup & Settings");
assert(groups[0].items.some((item) => item.section === "leads"), "daily group includes Leads");
assert(groups[0].items.some((item) => item.section === "availability"), "daily group includes Calendar");
assert(groups[1].items.some((item) => item.section === "settings"), "setup group includes Settings");
assert(groups[1].items.some((item) => item.section === "preferences"), "setup group includes Lists & Defaults");
assert(labels.includes("Lists & Defaults"), "Lists & Defaults is reachable from More");
assert(
  PHONE_MORE_ITEMS.find((item) => item.section === "settings")?.blurb === "Account, profile and branding",
  "Settings blurb does not mention billing",
);

const sections = PHONE_MORE_ITEMS.map((item) => item.section);
assert(new Set(sections).size === sections.length, "each More row opens a unique section");
assert(PHONE_MORE_ITEMS.every((item) => item.section !== "templates" || item.label === "Templates"), "Templates is the only More row for blueprints");

assert(LEAD_STAGE_FILTERS[0] === "All", "lead chips start with All");
assert(LEAD_STAGE_FILTERS.includes("New Inquiry"), "lead chips include existing New Inquiry stage");
assert(LEAD_STAGE_FILTERS.includes("Quoted"), "lead chips include Quoted");
assert(leadMatchesStageFilter({ stage: "Quoted" }, "All"), "All keeps every lead");
assert(leadMatchesStageFilter({ stage: "Quoted" }, "Quoted"), "Quoted filter keeps quoted leads");
assert(!leadMatchesStageFilter({ stage: "New Inquiry" }, "Quoted"), "Quoted filter drops other stages");
assert(leadMatchesStageFilter({}, "New Inquiry"), "missing stage counts as New Inquiry");

const leads = [
  { name: "Ava Chen", event: "Wedding", email: "ava@example.com", stage: "Quoted" },
  { name: "Northwind", event: "Corporate", email: "ops@northwind.test", stage: "New Inquiry" },
];
assert(filterByQuery(leads, "ava", leadSearchFields).length === 1, "lead search hits name");
assert(filterByQuery(leads, "corporate", leadSearchFields)[0].name === "Northwind", "lead search hits event");

assert(rentalGearCount({ items: [{ qty: 2 }, { qty: 1 }, {}] }) === 4, "gear count sums quantities");
assert(rentalCardTitle({ eventName: "Backyard PA", client: "Kim" }) === "Backyard PA", "card title prefers event name");
assert(rentalCardTitle({ client: "Kim" }) === "Kim", "card title falls back to client");
assert(rentalCardDateLabel({ startDate: "2026-12-30", endDate: "2026-12-31" }) === "2026-12-30 → 2026-12-31", "card date shows range");
assert(rentalCardDateLabel({}) === "Date TBD", "missing dates stay readable");

const chips = phoneBusinessChips([
  { id: DJ_RAY_BUSINESS_ID, name: "DJ Ray Events" },
  { id: RENTALS_BUSINESS_ID, name: "Stage Lights Co" },
]);
assert(chips[0].id === ALL_BUSINESSES_ID && chips[0].label === "All", "first chip is All");
assert(chips[1].label === "DJ Ray Events", "chip uses configured DJ business name");
assert(chips[2].label === "Stage Lights Co", "chip reflects a renamed rentals business");

assert(phoneLeadOpenTarget({ isLead: true, leadId: 44, id: "lead-44" }).kind === "lead", "CRM lead rows open the lead");
assert(phoneLeadOpenTarget({ isLead: true, leadId: 44, id: "lead-44" }).id === "44", "lead open target keeps the lead id");
assert(phoneLeadOpenTarget({ id: 9, name: "Lead gig" }).kind === "event", "event-status leads still open the event");

console.log("phoneLayout tests passed");
