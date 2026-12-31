/** Event information, timeline, contract, music, and packet PDFs. */

import {
  COPY_CLIENT,
  buildContractModels,
  buildEventInfoModel,
  buildMusicModel,
  buildPacketModels,
  buildTimelineModel,
  eventPdfFilename,
} from "./eventPdfData.js";
import { dedupePacketModels } from "./pdfDedupe.js";
import { detailsFieldValues, fillDetailsText, packetDrawOrder, resolveDetailsTemplate, visibleTemplateSections } from "./eventDetailsTemplates.js";
import { brandingProfileForRecord } from "./businesses.js";
import {
  auditLine,
  isLegacyClientSignature,
  isLegacyOwnerSignature,
} from "./contractSigning.js";
import {
  MARGIN,
  PAGE_W,
  createPdfDocument,
  embedImage,
  pdfBlobFromBytes,
  wrapText,
} from "./pdfToolkit.js";

function copyLabel(audience) {
  return audience === COPY_CLIENT ? "Client copy" : "My copy";
}

function subtitleFor(event) {
  return [event?.name, event?.date].filter(Boolean).join("  ·  ");
}

function drawInfoSection(ctx, model, section) {
  const title = section?.label || section?.id;
  const large = section?.emphasis === "large" || (section?.id === "event" && model.coupleNamesLarge) || (section?.id === "contacts" && model.coupleNamesLarge);
  const heading = (label) => ctx.sectionTitle(label, large ? { size: 14 } : undefined);
  if (section?.id === "event") {
    heading(title);
    if (model.coupleNamesLarge || large) ctx.paragraph(model.client || model.eventName, { font: ctx.fonts.sansBold, size: 18 });
    ctx.keyValue("Event", model.eventName);
    ctx.keyValue("Client", model.client);
    ctx.keyValue("Date", [model.date, model.endDate && model.endDate !== model.date ? `to ${model.endDate}` : ""].filter(Boolean).join(" "));
    ctx.keyValue("Times", [model.timeRange, model.setupTime ? `Load-in ${model.setupTime}` : ""].filter(Boolean).join(" · "));
    ctx.keyValue("Type", model.type);
    ctx.keyValue("Status", model.status);
    ctx.keyValue("Guests", model.guests);
    ctx.spacer(8);
    return;
  }
  if (section?.id === "contacts") {
    heading(title);
    if (model.coupleNamesLarge || large) ctx.paragraph(model.client, { font: ctx.fonts.sansBold, size: 18 });
    if (!model.contacts.length) ctx.paragraph("No contacts listed.", { color: ctx.colors.muted });
    for (const c of model.contacts) {
      ctx.paragraph([c.name, c.relationship].filter(Boolean).join(" · "), { font: ctx.fonts.sansBold, size: large ? 13 : 11 });
      const bits = [c.email, c.phone].filter(Boolean).join("  ·  ");
      if (bits) ctx.paragraph(bits, { color: ctx.colors.muted, size: 10 });
      ctx.spacer(4);
    }
    ctx.spacer(6);
    return;
  }
  if (section?.id === "venue") {
    heading(title);
    ctx.keyValue("Venue", model.venue);
    ctx.keyValue("Address", model.venueAddress);
    ctx.keyValue("Room", model.venueRoom);
    ctx.keyValue("Contact", model.venueContact);
    ctx.keyValue("Phone", model.venuePhone);
    ctx.keyValue("Email", model.venueEmail);
    if (model.loadIn) ctx.keyValue("Load-in", model.loadIn);
    if (model.wifi) ctx.keyValue("Wi-Fi", model.wifi);
    if (model.venueNotes) {
      ctx.spacer(4);
      ctx.paragraph(model.venueNotes, { size: 10 });
    }
    ctx.spacer(8);
    return;
  }
  if (section?.id === "package") {
    heading(title);
    ctx.keyValue("Package", model.packageName || "—");
    if (model.fee) ctx.keyValue("Fee", model.fee);
    if (model.deposit) ctx.keyValue("Deposit", model.deposit);
    for (const line of model.packageIncludes) ctx.bullet(line);
    for (const addon of model.addons) {
      ctx.bullet([addon.name, addon.qty > 1 ? `x${addon.qty}` : "", addon.price].filter(Boolean).join(" · "));
    }
    ctx.spacer(8);
    return;
  }
  if (section?.id === "equipment") {
    if (!model.equipment.length) return;
    heading(title);
    for (const item of model.equipment) {
      ctx.bullet([item.name, item.category, item.qty > 1 ? `x${item.qty}` : "", item.cost, item.notes].filter(Boolean).join(" · "));
    }
    ctx.spacer(8);
    return;
  }
  if (section?.id === "staff") {
    if (model.staff.length) {
      heading(title);
      for (const member of model.staff) {
        ctx.paragraph([member.name, member.role].filter(Boolean).join(" · "), { font: ctx.fonts.sansBold, size: 11 });
        const bits = [member.phone, member.email, member.rate, member.notes].filter(Boolean).join("  ·  ");
        if (bits) ctx.paragraph(bits, { color: ctx.colors.muted, size: 10 });
        ctx.spacer(4);
      }
      ctx.spacer(6);
    }
    if (model.vendors.length) {
      ctx.sectionTitle("Vendors");
      for (const v of model.vendors) {
        ctx.paragraph([v.name, v.company, v.role].filter(Boolean).join(" · "), { font: ctx.fonts.sansBold, size: 11 });
        const bits = [v.phone, v.email, v.notes].filter(Boolean).join("  ·  ");
        if (bits) ctx.paragraph(bits, { color: ctx.colors.muted, size: 10 });
        ctx.spacer(4);
      }
      ctx.spacer(6);
    }
    return;
  }
  if (section?.id === "notes") {
    if (model.notes) {
      ctx.sectionTitle("Internal notes");
      ctx.paragraph(model.notes);
      ctx.spacer(6);
    }
    if (model.nightOfBrief) {
      ctx.sectionTitle("Night-of brief");
      ctx.paragraph(model.nightOfBrief);
      ctx.spacer(6);
    }
    if (model.partnerNotes) {
      ctx.sectionTitle("Partner notes");
      ctx.paragraph(model.partnerNotes);
    }
    return;
  }
  if (section?.id === "music" && model.musicSummary) {
    heading(title);
    if (model.musicSummary.firstDance) ctx.keyValue("First dance", model.musicSummary.firstDance);
    if (model.musicSummary.lastDance) ctx.keyValue("Last dance", model.musicSummary.lastDance);
    ctx.spacer(8);
    return;
  }
  if (section?.id === "timeline" && model.timelineSummary) {
    heading(title);
    for (const item of (model.timelineSummary.items || []).slice(0, 12)) {
      ctx.bullet([item.time, item.title].filter(Boolean).join(" · "));
    }
    ctx.spacer(8);
  }
}

async function drawInfoBody(ctx, model, { includePlanning = false } = {}) {
  const template = model.detailsTemplate || resolveDetailsTemplate({ event: { type: model.type } });
  model.coupleNamesLarge = !!template.coupleNamesLarge;
  if (Array.isArray(template.blocks) && template.blocks.length) {
    const values = detailsFieldValues({
      name: model.eventName,
      client: model.client,
      date: model.date,
      startTime: model.timeRange,
      venue: model.venue,
      package: model.packageName,
      contacts: model.contacts,
      music: { mustPlay: model.mustPlay },
    }, { timeline: model.timelineSummary?.items || model.items || [], crew: (model.staff || []).map((row) => row.name || row).join(", ") });
    const sizes = { S: 10, M: 12, L: 16, XL: 22 };
    for (const block of template.blocks) {
      const text = fillDetailsText(block.kind === "columns" ? `${block.text}\n${block.right}` : block.text, values);
      if (!text.trim()) continue;
      ctx.paragraph(text, { font: block.bold || block.kind === "heading" ? ctx.fonts.sansBold : ctx.fonts.sans, size: sizes[block.size] || 12 });
      ctx.spacer(6);
    }
    return;
  }
  const sections = visibleTemplateSections(template).filter((section) => includePlanning || (section.id !== "music" && section.id !== "timeline"));
  for (const section of sections) drawInfoSection(ctx, model, section);
}

async function drawTimelineBody(ctx, model) {
  if (!model.items.length) {
    ctx.paragraph("No timeline moments yet.", { color: ctx.colors.muted });
    return;
  }
  for (const item of model.items) {
    const head = [item.time || "—", item.title].filter(Boolean).join("   ");
    const extra = [item.duration, item.responsible].filter(Boolean).join(" · ");
    const songLines = item.songs || [];
    const noteLines = item.note ? wrapText(item.note, ctx.fonts.sans, 10, ctx.contentWidth) : [];
    const need = 18 + (extra ? 13 : 0) + songLines.length * 13 + noteLines.length * 13 + 10;
    ctx.ensure(Math.min(need, 80));
    ctx.paragraph(head, { font: ctx.fonts.sansBold, size: 11 });
    if (extra) ctx.paragraph(extra, { color: ctx.colors.muted, size: 9 });
    for (const song of songLines) ctx.bullet(song);
    if (item.note) ctx.paragraph(item.note, { size: 10 });
    if (item.staffPay) ctx.paragraph(`Staff pay: ${item.staffPay}`, { color: ctx.colors.muted, size: 9 });
    ctx.spacer(8);
  }
  if (model.scripts?.length) {
    ctx.sectionTitle("MC scripts");
    for (const script of model.scripts) {
      ctx.paragraph(script.label, { font: ctx.fonts.sansBold, size: 11 });
      ctx.paragraph(script.text);
      ctx.spacer(6);
    }
  }
}

async function drawContractBody(ctx, model) {
  if (model.watermark) {
    ctx.ensure(22);
    const w = ctx.fonts.sansBold.widthOfTextAtSize(model.watermark, 12);
    ctx.draw(model.watermark, (PAGE_W - w) / 2, ctx.y, ctx.fonts.sansBold, 12, ctx.colors.draft);
    ctx.y -= 22;
  } else {
    ctx.paragraph("SIGNED", { font: ctx.fonts.sansBold, size: 11, color: ctx.colors.accent });
    ctx.spacer(6);
  }

  ctx.sectionTitle("Parties");
  ctx.keyValue("Client", model.client);
  ctx.keyValue("Client email", model.email);
  ctx.keyValue("Provider", ctx.profile.fullName || ctx.profile.djName || ctx.profile.businessName);
  ctx.keyValue("Business", ctx.profile.businessName || ctx.profile.djName);
  ctx.keyValue("Event", model.event);
  ctx.keyValue("Event date", model.eventDate);
  if (model.valueLabel) ctx.keyValue("Value", model.valueLabel);
  ctx.spacer(8);

  ctx.sectionTitle("Terms");
  const body = String(model.filledBody || "").trim() || "No contract terms saved.";
  ctx.paragraph(body, { font: ctx.fonts.serif, size: 11, leading: 15 });
  ctx.spacer(12);

  ctx.sectionTitle("Signatures");
  const clientCopy = model.audience === "client";
  const ownerSig = model.ownerSignature;
  const clientSig = model.clientSignature;
  if (model.djSigned || ownerSig?.typedName) {
    ctx.paragraph(ownerSig?.typedName || model.djSignedBy || "Owner", { font: ctx.fonts.serif, size: 16 });
    ctx.keyValue("Owner", [ownerSig?.typedName || model.djSignedBy, ownerSig?.title].filter(Boolean).join(", "));
    ctx.keyValue("Owner signed", ownerSig?.signedAtDisplay || model.djSignedDate);
    const ownerAudit = auditLine(ownerSig, { clientCopy, legacy: isLegacyOwnerSignature(model) });
    if (ownerAudit) ctx.paragraph(ownerAudit, { color: ctx.colors.muted, size: 9 });
  } else {
    ctx.paragraph("Owner signature: awaiting signature", { color: ctx.colors.muted });
  }
  ctx.spacer(8);
  if (model.signed) {
    ctx.paragraph(clientSig?.typedName || model.signedBy || model.client, { font: ctx.fonts.serif, size: 16 });
    ctx.keyValue("Client signer", clientSig?.typedName || model.signedBy || model.client);
    ctx.keyValue("Signed", clientSig?.signedAtDisplay || model.signedAt);
    const clientAudit = auditLine(clientSig, { clientCopy, legacy: isLegacyClientSignature(model) });
    if (clientAudit) ctx.paragraph(clientAudit, { color: ctx.colors.muted, size: 9 });
    if (model.signatureData) {
      const img = await embedImage(ctx.pdfDoc, model.signatureData);
      if (img) {
        const h = 48;
        const w = Math.min(180, (img.width / img.height) * h);
        ctx.ensure(h + 12);
        ctx.page.drawImage(img, { x: MARGIN, y: ctx.y - h, width: w, height: h });
        ctx.y -= h + 12;
      }
    }
  } else {
    ctx.paragraph("Client signature: awaiting signature", { color: ctx.colors.muted });
  }
}

async function drawMusicBody(ctx, model) {
  const flags = [
    model.ceremony ? "Ceremony" : "",
    model.cocktailHour ? "Cocktail hour" : "",
    model.reception ? "Reception" : "",
    model.afterParty ? "After party" : "",
  ].filter(Boolean);
  if (flags.length) {
    ctx.sectionTitle("Coverage");
    ctx.paragraph(flags.join(" · "));
    ctx.spacer(8);
  }

  ctx.sectionTitle("Special dances and moments");
  ctx.keyValue("First dance", model.firstDance);
  ctx.keyValue("Last dance", model.lastDance);
  ctx.keyValue("Opening announcement", model.openingAnnouncement);
  if (!model.firstDance && !model.lastDance && !model.openingAnnouncement && !model.moments.some((m) => m.mode === "special")) {
    ctx.paragraph("No special dances listed.", { color: ctx.colors.muted });
  }
  ctx.spacer(8);

  if (model.genres.length) {
    ctx.sectionTitle("Genre preferences");
    ctx.paragraph(model.genres.join(", "));
    ctx.spacer(8);
  }

  ctx.sectionTitle("Must play");
  if (!model.mustPlay.length) ctx.paragraph("None listed.", { color: ctx.colors.muted });
  for (const song of model.mustPlay) ctx.bullet(song);
  ctx.spacer(8);

  ctx.sectionTitle("Do not play");
  if (!model.doNotPlay.length) ctx.paragraph("None listed.", { color: ctx.colors.muted });
  for (const song of model.doNotPlay) ctx.bullet(song);
  ctx.spacer(8);

  if (model.playIfPossible.length) {
    ctx.sectionTitle("Play if possible");
    for (const song of model.playIfPossible) ctx.bullet(song);
    ctx.spacer(8);
  }

  if (model.playlistUrl) {
    ctx.sectionTitle("Playlist link");
    ctx.paragraph(model.playlistUrl);
    ctx.spacer(8);
  }

  if (model.moments.length) {
    ctx.sectionTitle("Music by moment");
    for (const moment of model.moments) {
      ctx.ensure(28);
      ctx.paragraph([moment.time, moment.title].filter(Boolean).join("   "), { font: ctx.fonts.sansBold, size: 11 });
      if (!moment.songs.length) ctx.paragraph(moment.mode === "special" ? "Song not chosen yet." : "No songs yet.", { color: ctx.colors.muted, size: 10 });
      for (const song of moment.songs) ctx.bullet(song);
      if (moment.note) ctx.paragraph(moment.note, { size: 10, color: ctx.colors.muted });
      ctx.spacer(6);
    }
  }

  if (model.questionnaire.length) {
    ctx.sectionTitle("Questionnaire music answers");
    for (const row of model.questionnaire) {
      ctx.paragraph(row.label, { font: ctx.fonts.sansBold, size: 10 });
      ctx.paragraph(row.value);
      ctx.spacer(4);
    }
  }

  if (model.specialRequests) {
    ctx.sectionTitle("Special requests");
    ctx.paragraph(model.specialRequests);
    ctx.spacer(6);
  }
  if (model.notes) {
    ctx.sectionTitle("Internal music notes");
    ctx.paragraph(model.notes);
  }
}

async function drawCover(ctx, packet) {
  await ctx.drawHeader({
    title: "EVENT PACKET",
    subtitle: subtitleFor({ name: packet.eventName, date: packet.date }),
    copyLabel: packet.copyLabel,
  });
  ctx.sectionTitle("Contents");
  packet.contents.forEach((line, i) => ctx.bullet(`${i + 1}. ${line}`));
  ctx.spacer(16);
  ctx.paragraph("This packet combines the event information, timeline, contract, and music documents.", {
    color: ctx.colors.muted,
    size: 10,
  });
}

async function startSection(ctx, title, event, audience) {
  ctx.newPage();
  await ctx.drawHeader({
    title,
    subtitle: subtitleFor(event),
    copyLabel: copyLabel(audience),
  });
}

export async function buildEventInfoPdfBytes(args) {
  const model = buildEventInfoModel(args);
  model.detailsTemplate = resolveDetailsTemplate(args);
  model.coupleNamesLarge = !!model.detailsTemplate.coupleNamesLarge;
  model.musicSummary = buildMusicModel(args);
  model.timelineSummary = buildTimelineModel(args);
  const ctx = await createPdfDocument({ profile: args.profile || {}, pageNumbers: true });
  await ctx.drawHeader({ title: "EVENT INFORMATION", subtitle: subtitleFor(args.event), copyLabel: model.copyLabel });
  await drawInfoBody(ctx, model, { includePlanning: true });
  return ctx.finish();
}

export async function buildTimelinePdfBytes(args) {
  const model = buildTimelineModel(args);
  const ctx = await createPdfDocument({ profile: args.profile || {}, pageNumbers: true });
  await ctx.drawHeader({ title: "TIMELINE", subtitle: subtitleFor(args.event), copyLabel: model.copyLabel });
  await drawTimelineBody(ctx, model);
  return ctx.finish();
}

export async function buildContractPdfBytes(args) {
  const models = buildContractModels(args);
  const ctx = await createPdfDocument({ profile: args.profile || {}, pageNumbers: true });
  if (!models.length) {
    await ctx.drawHeader({ title: "CONTRACT", subtitle: subtitleFor(args.event), copyLabel: copyLabel(args.audience) });
    ctx.paragraph("No contract is available for this copy.", { color: ctx.colors.muted });
    return ctx.finish();
  }
  for (let i = 0; i < models.length; i++) {
    if (i > 0) ctx.newPage();
    await ctx.drawHeader({
      title: "CONTRACT",
      subtitle: subtitleFor(args.event),
      copyLabel: models[i].copyLabel,
    });
    await drawContractBody(ctx, models[i]);
  }
  return ctx.finish();
}

export async function buildMusicPdfBytes(args) {
  const model = buildMusicModel(args);
  const ctx = await createPdfDocument({ profile: args.profile || {}, pageNumbers: true });
  await ctx.drawHeader({ title: "MUSIC", subtitle: subtitleFor(args.event), copyLabel: model.copyLabel });
  await drawMusicBody(ctx, model);
  return ctx.finish();
}

export async function buildEventPacketPdfBytes(args) {
  const packet = dedupePacketModels(buildPacketModels(args));
  const template = resolveDetailsTemplate(args);
  packet.info.detailsTemplate = template;
  packet.info.coupleNamesLarge = !!template.coupleNamesLarge;
  const ctx = await createPdfDocument({ profile: args.profile || {}, pageNumbers: true });
  await drawCover(ctx, packet);
  let infoOpen = false;
  for (const step of packetDrawOrder(template)) {
    if (step.kind === "info") {
      if (!infoOpen) {
        await startSection(ctx, "EVENT INFORMATION", args.event, args.audience);
        infoOpen = true;
      }
      drawInfoSection(ctx, packet.info, step.section);
      continue;
    }
    infoOpen = false;
    if (step.kind === "timeline") {
      await startSection(ctx, "TIMELINE", args.event, args.audience);
      await drawTimelineBody(ctx, packet.timeline);
    } else if (step.kind === "music") {
      await startSection(ctx, "MUSIC", args.event, args.audience);
      await drawMusicBody(ctx, packet.music);
    } else if (step.kind === "contract") {
      if (!packet.contracts.length) {
        await startSection(ctx, "CONTRACT", args.event, args.audience);
        ctx.paragraph("No contract is available for this copy.", { color: ctx.colors.muted });
      } else {
        for (const contract of packet.contracts) {
          await startSection(ctx, "CONTRACT", args.event, args.audience);
          await drawContractBody(ctx, contract);
        }
      }
    }
  }
  return ctx.finish();
}

const BUILDERS = {
  info: buildEventInfoPdfBytes,
  timeline: buildTimelinePdfBytes,
  contract: buildContractPdfBytes,
  music: buildMusicPdfBytes,
  packet: buildEventPacketPdfBytes,
};

export function brandingForEventPdf(profile, businesses, event) {
  return brandingProfileForRecord(profile, businesses, event);
}

export async function buildEventPdfBlob(kind, args) {
  const build = BUILDERS[kind];
  if (!build) throw new Error("Unknown PDF type");
  const bytes = await build(args);
  return {
    blob: pdfBlobFromBytes(bytes),
    filename: eventPdfFilename(kind, args.event, args.audience),
    bytes,
  };
}
