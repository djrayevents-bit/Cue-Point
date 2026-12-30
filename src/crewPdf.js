/** Private crew-sheet PDF built with the shared PDF toolkit. */

import { brandingProfileForRecord } from "./businesses.js";
import { buildCrewSheetModel, formatClock } from "./crewCore.js";
import { applyCrewSheetVisibility, resolveCrewVisibility } from "./crewVisibility.js";
import {
  createPdfDocument,
  pdfBlobFromBytes,
  safePdfFilename,
  formatPdfDate,
} from "./pdfToolkit.js";

export function crewSheetFilename(model) {
  return safePdfFilename(`crew-sheet-${model?.crewFirstName || "crew"}-${model?.jobName || "job"}-${model?.date || ""}`);
}

export async function buildCrewSheetPdfBytes({
  kind,
  job,
  staffMember,
  staff,
  equipment,
  timelines,
  businesses,
  profile,
  payroll,
  settings,
  crewVisibility,
} = {}) {
  const branded = brandingProfileForRecord(profile, businesses, job);
  const vis = resolveCrewVisibility({ globalVisibility: crewVisibility, staffMember, jobSettings: settings });
  const model = applyCrewSheetVisibility(buildCrewSheetModel({
    kind, job, staffMember, staff, equipment, timelines, businesses, profile: branded, payroll,
    settings: {
      ...settings,
      shareClientContact: vis.clientDayOfContact,
      shareCrewPhones: vis.otherCrewPhones,
      showPay: { ...(settings?.showPay || {}), [staffMember?.id]: vis.ownPay },
    },
  }), vis);
  if (!model) throw new Error("Crew sheet is missing job or crew details.");
  const ctx = await createPdfDocument({ profile: branded || {}, pageNumbers: true });
  await ctx.drawHeader({
    title: "CREW SHEET",
    subtitle: [model.crewFirstName, model.jobName, formatPdfDate(model.date)].filter(Boolean).join("  ·  "),
    copyLabel: "Private crew copy",
  });
  ctx.sectionTitle("Job");
  ctx.keyValue("Business", model.businessName);
  ctx.keyValue("Name", model.jobName);
  ctx.keyValue("Type", model.jobType);
  ctx.keyValue("Date", [formatPdfDate(model.date), model.endDate && model.endDate !== model.date ? `to ${formatPdfDate(model.endDate)}` : ""].filter(Boolean).join(" "));
  ctx.keyValue("Call time", formatClock(model.callTime) || "TBD");
  ctx.keyValue("Load-in", formatClock(model.loadIn) || model.loadIn || "");
  ctx.keyValue("Role", model.role);
  ctx.keyValue("Dress code", model.dressCode);
  ctx.spacer(8);

  ctx.sectionTitle("Venue");
  ctx.keyValue("Name", model.venueName);
  ctx.keyValue("Address", model.venueAddress);
  if (model.mapLink) ctx.paragraph(model.mapLink, { size: 10, color: ctx.colors.muted });
  if (model.parkingNotes) ctx.paragraph(`Parking: ${model.parkingNotes}`);
  if (model.loadInNotes) ctx.paragraph(`Load-in: ${model.loadInNotes}`);
  ctx.spacer(8);

  ctx.sectionTitle("Day-of contact");
  ctx.paragraph([model.dayOfContact?.name, model.dayOfContact?.phone].filter(Boolean).join("  ·  "));
  if (model.clientDayOfContact?.name || model.clientDayOfContact?.phone) {
    ctx.paragraph(`Client: ${[model.clientDayOfContact.name, model.clientDayOfContact.phone].filter(Boolean).join("  ·  ")}`);
  }
  ctx.spacer(8);

  ctx.sectionTitle("Crew");
  if (!model.otherCrew.length) ctx.paragraph("No other crew listed.", { color: ctx.colors.muted });
  for (const person of model.otherCrew) {
    ctx.paragraph([person.firstName, person.role, person.phone].filter(Boolean).join("  ·  "));
  }
  ctx.spacer(8);

  if (model.gear.length) {
    ctx.sectionTitle("Gear");
    for (const item of model.gear) ctx.paragraph(`${item.qty || 1} × ${item.name}`);
    ctx.spacer(8);
  }

  if (model.pickupDropoff) {
    ctx.sectionTitle("Pickup / drop-off");
    ctx.keyValue("Pickup", [formatClock(model.pickupDropoff.pickupTime), model.pickupDropoff.pickupLocation].filter(Boolean).join("  ·  "));
    ctx.keyValue("Return", [formatClock(model.pickupDropoff.returnTime), model.pickupDropoff.returnLocation].filter(Boolean).join("  ·  "));
    ctx.spacer(8);
  }

  if (model.timeline.length) {
    ctx.sectionTitle("Run of show");
    for (const item of model.timeline) {
      ctx.paragraph([formatClock(item.time) || item.time, item.label, item.note].filter(Boolean).join("  ·  "));
    }
    ctx.spacer(8);
  }

  if (model.musicNotes) {
    ctx.sectionTitle("Music notes");
    ctx.paragraph(model.musicNotes);
    ctx.spacer(8);
  }

  if (model.ownerNote) {
    ctx.sectionTitle("Note from owner");
    ctx.paragraph(model.ownerNote);
  }

  if (model.ownPay != null && model.ownPay !== "") {
    ctx.sectionTitle("Your pay");
    ctx.paragraph(typeof model.ownPay === "number" ? `$${model.ownPay.toLocaleString()}` : String(model.ownPay));
  }

  ctx.spacer(8);
  ctx.paragraph("This sheet never includes client payments, contracts, or pricing.", { color: ctx.colors.muted, size: 9 });

  return { bytes: await ctx.finish(), model };
}

export async function buildCrewSheetPdfBlob(args) {
  const { bytes, model } = await buildCrewSheetPdfBytes(args);
  return { blob: pdfBlobFromBytes(bytes), filename: crewSheetFilename(model), bytes, model };
}
