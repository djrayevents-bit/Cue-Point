import { buildConvertedEvent, leadConvertDraft, resolveLeadPackage } from "./leadConvert.js";

const assert = (cond, msg) => {
  if (!cond) throw new Error(msg);
};

const packages = [
  { id: "gold", name: "Gold Package", price: 1800, equipmentIds: [10, 11] },
];

const lead = {
  id: 7,
  name: "Ava Chen",
  email: "ava@example.com",
  phone: "555-0100",
  event: "Wedding",
  eventType: "Wedding",
  date: "2026-08-15",
  venue: "The Grand Ballroom",
  startTime: "17:00",
  endTime: "22:00",
  budget: 1800,
  selectedPackage: "Gold Package",
  note: "Needs ceremony mic",
  businessId: "biz_dj_ray",
};

const draft = leadConvertDraft(lead, packages);
assert(draft.venue === "The Grand Ballroom", "draft keeps lead venue");
assert(draft.startTime === "17:00" && draft.endTime === "22:00", "draft keeps lead times");
assert(draft.package === "Gold Package" && draft.packageId === "gold", "draft resolves package from lead");
assert(resolveLeadPackage(lead, packages)?.id === "gold", "package lookup uses selectedPackage");

const converted = buildConvertedEvent({
  lead,
  draft,
  packages,
  clientId: 99,
  eventId: 123,
});
assert(converted.venue === "The Grand Ballroom", "converted event keeps venue");
assert(converted.startTime === "17:00" && converted.endTime === "22:00", "converted event keeps times");
assert(converted.package === "Gold Package", "converted event keeps package name");
assert(converted.gearIds.map(String).sort().join(",") === "10,11", "converted event gets package gear");
assert(converted.clientId === 99 && converted.id === 123, "converted event keeps ids");

const blankDraft = leadConvertDraft({ name: "Sam", event: "Birthday", date: "2026-09-01" }, packages);
assert(blankDraft.venue === "" && blankDraft.startTime === "", "missing venue/time stay empty for the form");

const filled = buildConvertedEvent({
  lead: { name: "Sam", event: "Birthday", venue: "Park Pavilion", selectedPackage: "Gold Package" },
  draft: { ...blankDraft, venue: "", startTime: "18:00", package: "Gold Package", packageId: "gold", totalFee: "1800" },
  packages,
  clientId: 1,
  eventId: 2,
});
assert(filled.venue === "Park Pavilion", "convert falls back to lead venue when the form is blank");
assert(filled.startTime === "18:00", "optional time from the convert form is kept");
assert(filled.gearIds.length === 2, "package gear still assigns when venue came from the lead");

console.log("leadConvert tests passed");
