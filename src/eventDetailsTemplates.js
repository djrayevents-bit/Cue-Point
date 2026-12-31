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
    blocks: Array.isArray(raw.blocks) ? raw.blocks.map(normalizeDetailsBlock) : [],
  };
}

export function normalizeDetailsBlock(raw = {}) {
  return {
    id: raw.id || `blk_${Math.random().toString(36).slice(2, 8)}`,
    kind: raw.kind || "text",
    text: raw.text || "",
    right: raw.right || "",
    size: ["S", "M", "L", "XL"].includes(raw.size) ? raw.size : "M",
    bold: !!raw.bold,
    align: ["left", "center", "right"].includes(raw.align) ? raw.align : "left",
  };
}

export const DETAILS_FIELD_GROUPS = [
  { name: "Couple / Client", fields: [["couple_names", "Couple / client names"], ["client_name", "Client name"], ["client_email", "Client email"], ["client_phone", "Client phone"]] },
  { name: "Event", fields: [["event_name", "Event name"], ["event_date", "Event date"], ["event_type", "Event type"], ["guest_count", "Guest count"]] },
  { name: "Venue", fields: [["venue_name", "Venue name"], ["venue_address", "Venue address"]] },
  { name: "Times", fields: [["start_time", "Start time"], ["end_time", "End time"], ["arrival_time", "Arrival time"]] },
  { name: "Timeline", fields: [["timeline", "Whole run of show"]] },
  { name: "Music", fields: [["music", "Must play"], ["do_not_play", "Do not play"]] },
  { name: "Contacts", fields: [["contacts", "Contacts"]] },
  { name: "Package", fields: [["package", "Package name"]] },
  { name: "Crew", fields: [["crew", "Staff and crew"]] },
];

export const DETAILS_FIELDS = DETAILS_FIELD_GROUPS.flatMap((group) => group.fields);

export function detailsFieldValues(event = {}, extras = {}) {
  const contacts = (event.contacts || []).map((c) => [c.first, c.last].filter(Boolean).join(" ") || c.name).filter(Boolean).join(", ");
  return {
    couple_names: event.client || event.name || "",
    event_name: event.name || "",
    event_date: event.date || "",
    venue_name: event.venueFull?.name || event.venue || "",
    start_time: event.startTime || "",
    end_time: event.endTime || "",
    arrival_time: event.setupTime || "",
    client_name: event.client || "",
    client_email: event.clientEmail || event.email || "",
    client_phone: event.clientPhone || event.phone || "",
    event_type: event.type || event.eventType || "",
    guest_count: event.guests ? String(event.guests) : "",
    venue_address: event.venueFull?.address || event.venueAddress || "",
    timeline: (extras.timeline || []).map((row) => `${row.time || ""} ${row.event || row.label || ""}`.trim()).join("\n"),
    music: extras.music || event.music?.mustPlay || "",
    do_not_play: event.music?.doNotPlay || event.doNotPlay || "",
    contacts,
    package: event.package || event.packageName || "",
    crew: extras.crew || "",
  };
}

export function fillDetailsText(text, values = {}) {
  return String(text || "").replace(/\{\{(\w+)\}\}/g, (_, key) => values[key] || "");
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
