/** Event details view/PDF templates. Default matches the current layout. */

export const DEFAULT_EVENT_DETAILS_SECTIONS = [
  { id: "event", label: "Event", emphasis: "normal" },
  { id: "contacts", label: "Contacts", emphasis: "normal" },
  { id: "venue", label: "Venue", emphasis: "normal" },
  { id: "package", label: "Package and services", emphasis: "normal" },
  { id: "music", label: "Music", emphasis: "normal" },
  { id: "timeline", label: "Timeline", emphasis: "normal" },
  { id: "equipment", label: "Equipment", emphasis: "normal" },
  { id: "staff", label: "Staff and crew", emphasis: "normal" },
  { id: "notes", label: "Notes", emphasis: "normal" },
];

export function defaultEventDetailsTemplate() {
  return {
    id: "default",
    name: "Current layout",
    eventTypes: ["all"],
    coupleNamesLarge: false,
    sections: DEFAULT_EVENT_DETAILS_SECTIONS.map((row) => ({ ...row })),
  };
}

export function normalizeEventDetailsTemplate(raw = {}) {
  const sections = Array.isArray(raw.sections) && raw.sections.length
    ? raw.sections.map((row) => ({
      id: row.id,
      label: row.label || row.id,
      emphasis: row.emphasis === "large" ? "large" : "normal",
      hidden: !!row.hidden,
    }))
    : DEFAULT_EVENT_DETAILS_SECTIONS.map((row) => ({ ...row }));
  return {
    id: raw.id || `edt_${Date.now()}`,
    name: raw.name || "Event details",
    eventTypes: Array.isArray(raw.eventTypes) && raw.eventTypes.length ? raw.eventTypes : ["all"],
    coupleNamesLarge: !!raw.coupleNamesLarge,
    sections,
  };
}

export function templateForEvent(templates, event) {
  const list = Array.isArray(templates) && templates.length ? templates.map(normalizeEventDetailsTemplate) : [defaultEventDetailsTemplate()];
  const type = event?.type || event?.eventType || "";
  return list.find((tpl) => (tpl.eventTypes || []).includes(type))
    || list.find((tpl) => (tpl.eventTypes || []).includes("all"))
    || defaultEventDetailsTemplate();
}

export function moveSection(sections, fromIdx, toIdx) {
  const next = [...(sections || [])];
  if (fromIdx < 0 || toIdx < 0 || fromIdx >= next.length || toIdx >= next.length) return next;
  const [row] = next.splice(fromIdx, 1);
  next.splice(toIdx, 0, row);
  return next;
}
