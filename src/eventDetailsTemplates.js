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

export function visibleTemplateSections(template) {
  return normalizeEventDetailsTemplate(template || defaultEventDetailsTemplate())
    .sections
    .filter((section) => !section.hidden);
}

export function sectionEmphasis(template, sectionId) {
  const section = visibleTemplateSections(template).find((row) => row.id === sectionId);
  return section?.emphasis === "large" ? "large" : "normal";
}

export function resolveDetailsTemplate(args = {}) {
  if (args.detailsTemplate) return normalizeEventDetailsTemplate(args.detailsTemplate);
  return templateForEvent(args.eventDetailsTemplates, args.event);
}

/** Packet pages follow the template: info blocks, then timeline/music when those sections appear. */
export function packetDrawOrder(template) {
  const sections = visibleTemplateSections(template);
  const order = [];
  let sawTimeline = false;
  let sawMusic = false;
  for (const section of sections) {
    if (section.id === "timeline") {
      order.push({ kind: "timeline", section });
      sawTimeline = true;
    } else if (section.id === "music") {
      order.push({ kind: "music", section });
      sawMusic = true;
    } else {
      order.push({ kind: "info", section });
    }
  }
  const hidden = new Set(
    normalizeEventDetailsTemplate(template || defaultEventDetailsTemplate())
      .sections
      .filter((section) => section.hidden)
      .map((section) => section.id),
  );
  if (!sawTimeline && !hidden.has("timeline")) order.push({ kind: "timeline", section: { id: "timeline", label: "Timeline", emphasis: "normal" } });
  if (!sawMusic && !hidden.has("music")) order.push({ kind: "music", section: { id: "music", label: "Music", emphasis: "normal" } });
  order.push({ kind: "contract", section: { id: "contract", label: "Contract", emphasis: "normal" } });
  return order;
}
