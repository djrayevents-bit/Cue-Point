import { defaultEventDetailsTemplate, moveSection, templateForEvent } from "./eventDetailsTemplates.js";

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

console.log("eventDetailsTemplates.test.js: all passed");
