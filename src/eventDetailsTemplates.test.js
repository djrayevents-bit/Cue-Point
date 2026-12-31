import { DETAILS_FIELD_GROUPS, defaultEventDetailsTemplate, detailsFieldValues, fillDetailsText, moveSection, normalizeEventDetailsTemplate, packetDrawOrder, templateForEvent, visibleTemplateSections } from "./eventDetailsTemplates.js";

const assert = (cond, msg) => { if (!cond) throw new Error(msg); };

const def = defaultEventDetailsTemplate();
assert(def.sections[0].id === "event", "default starts with event");
assert(def.sections.some((s) => s.id === "music"), "default includes music");

const moved = moveSection(def.sections, 4, 1);
assert(moved[1].id === "music", "music can be dragged to a new place");

const wedding = templateForEvent([
  def,
  { id: "w", name: "Wedding", eventTypes: ["Wedding"], coupleNamesLarge: true, sections: def.sections },
], { type: "Wedding" });
assert(wedding.id === "w" && wedding.coupleNamesLarge, "event type picks the matching template");

const custom = {
  ...def,
  sections: moveSection(def.sections, 4, 1).map((row) => row.id === "contacts" ? { ...row, emphasis: "large" } : row),
};
assert(visibleTemplateSections(custom)[1].id === "music", "saved order puts music second");
assert(visibleTemplateSections(custom).find((row) => row.id === "contacts").emphasis === "large", "emphasis is kept");
const packetOrder = packetDrawOrder(custom).map((step) => step.kind === "info" ? step.section.id : step.kind);
assert(packetOrder.indexOf("music") < packetOrder.indexOf("timeline"), "packet follows saved music/timeline order");
assert(packetOrder[packetOrder.length - 1] === "contract", "contract stays at the end of the packet");

const hiddenMusic = {
  ...def,
  sections: def.sections.map((row) => row.id === "music" ? { ...row, hidden: true } : row),
};
const hiddenOrder = packetDrawOrder(hiddenMusic).map((step) => step.kind === "info" ? step.section.id : step.kind);
assert(!hiddenOrder.includes("music"), "hidden music stays off the packet");
assert(visibleTemplateSections(hiddenMusic).every((row) => row.id !== "music"), "hidden sections stay off the event details view");
const reordered = moveSection(def.sections, 0, 3);
assert(reordered[3].id === "event" && reordered[0].id === "contacts", "drag reorder moves a section to the drop index");

const withBlocks = normalizeEventDetailsTemplate({
  id: "doc",
  name: "Doc",
  blocks: [{ id: "b1", kind: "heading", text: "{{couple_names}}", size: "XL", bold: true }],
});
assert(withBlocks.blocks[0].text === "{{couple_names}}", "document blocks are saved on the template");
assert(fillDetailsText("Hello {{couple_names}}", detailsFieldValues({ client: "Jess & Marcus" })) === "Hello Jess & Marcus", "fill-in fields resolve from the event");
assert(DETAILS_FIELD_GROUPS.map((group) => group.name).join(",") === "Couple / Client,Event,Venue,Times,Timeline,Music,Contacts,Package,Crew", "fields stay grouped for the editor");

console.log("eventDetailsTemplates.test.js: all passed");
