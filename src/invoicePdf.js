/** On-device invoice PDF. pdf-lib is loaded only when a PDF is requested. */

import {
  discountNotesForLines,
  formatInvoiceNumber,
  invoiceBalanceDue,
  invoiceGrandTotal,
  invoiceLineAmount,
  invoicePayments,
  invoiceSubtotal,
  paymentMethodLines,
} from "./invoiceCore.js";

const PAGE_W = 612;
const PAGE_H = 792;
const MARGIN = 48;
const HAIR = { r: 0.83, g: 0.83, b: 0.85 };

const money = (n) =>
  `$${Number(n || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

function hexRgb(hex) {
  const h = String(hex || "#6C4DF6").replace("#", "");
  const n = h.length === 3 ? h.split("").map((c) => c + c).join("") : h.padEnd(6, "0").slice(0, 6);
  return {
    r: (parseInt(n.slice(0, 2), 16) || 0) / 255,
    g: (parseInt(n.slice(2, 4), 16) || 0) / 255,
    b: (parseInt(n.slice(4, 6), 16) || 0) / 255,
  };
}

async function loadPdfLib() {
  return import("pdf-lib");
}

function wrapText(text, font, size, maxWidth) {
  const words = String(text || "").split(/\s+/).filter(Boolean);
  const lines = [];
  let current = "";
  for (const word of words) {
    const next = current ? `${current} ${word}` : word;
    if (font.widthOfTextAtSize(next.replace(/[^\x00-\xFF]/g, ""), size) <= maxWidth) current = next;
    else {
      if (current) lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines.length ? lines : [""];
}

async function embedLogo(pdfDoc, logoPhoto) {
  const src = String(logoPhoto || "");
  if (!src.startsWith("data:image/")) return null;
  try {
    const comma = src.indexOf(",");
    const meta = src.slice(0, comma);
    const b64 = src.slice(comma + 1);
    const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    if (/image\/png/i.test(meta)) return pdfDoc.embedPng(bytes);
    if (/image\/jpe?g/i.test(meta)) return pdfDoc.embedJpg(bytes);
  } catch {
    return null;
  }
  return null;
}

export function invoicePdfFilename(invoice) {
  const num = formatInvoiceNumber(invoice).replace(/[^\w.-]+/g, "-");
  return `Invoice-${num || "CuePoint"}.pdf`;
}

export async function buildInvoicePdfBytes({
  invoice,
  profile = {},
  paymentMethods = [],
  event = null,
} = {}) {
  const { PDFDocument, StandardFonts, rgb } = await loadPdfLib();
  const pdfDoc = await PDFDocument.create();
  const serif = await pdfDoc.embedFont(StandardFonts.TimesRoman);
  const serifBold = await pdfDoc.embedFont(StandardFonts.TimesRomanBold);
  const sans = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const sansBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

  const ink = rgb(0.09, 0.09, 0.11);
  const muted = rgb(0.44, 0.44, 0.48);
  const accent = hexRgb(profile.brandColor);
  const accentRgb = rgb(accent.r, accent.g, accent.b);

  let page = pdfDoc.addPage([PAGE_W, PAGE_H]);
  let y = PAGE_H - MARGIN;

  const ensure = (need) => {
    if (y - need >= MARGIN) return;
    page = pdfDoc.addPage([PAGE_W, PAGE_H]);
    y = PAGE_H - MARGIN;
  };

  const winAnsi = (text) => String(text || "")
    .replace(/[−–—]/g, "-")
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/[^\x00-\xFF]/g, "");
  const draw = (text, x, yy, font, size, color = ink) => {
    page.drawText(winAnsi(text), { x, y: yy, size, font, color });
  };

  const logo = await embedLogo(pdfDoc, profile.logoPhoto);
  if (logo) {
    const h = 42;
    const w = Math.min(120, (logo.width / logo.height) * h);
    page.drawImage(logo, { x: (PAGE_W - w) / 2, y: y - h, width: w, height: h });
    y -= h + 12;
  }

  const bizName = profile.businessName || profile.documentBusinessName || profile.djName || "Business";
  const nameW = serifBold.widthOfTextAtSize(bizName, 20);
  draw(bizName, (PAGE_W - nameW) / 2, y - 4, serifBold, 20);
  y -= 22;

  const contact = [profile.documentAddress || profile.address, profile.phone, profile.email, profile.website]
    .filter(Boolean)
    .join("  |  ");
  if (contact) {
    const lines = wrapText(contact, sans, 9, PAGE_W - MARGIN * 2);
    for (const line of lines) {
      const w = sans.widthOfTextAtSize(line, 9);
      draw(line, (PAGE_W - w) / 2, y, sans, 9, muted);
      y -= 12;
    }
  }

  y -= 10;
  page.drawLine({ start: { x: MARGIN, y }, end: { x: PAGE_W - MARGIN, y }, thickness: 1.2, color: ink });
  y -= 28;
  const title = "INVOICE";
  const titleW = serifBold.widthOfTextAtSize(title, 18);
  draw(title, (PAGE_W - titleW) / 2, y, serifBold, 18);
  y -= 28;

  const invoiceNo = formatInvoiceNumber(invoice);
  const issued = invoice.issued || "";
  const due = invoice.due || "Upon receipt";
  draw("BILL TO", MARGIN, y, sansBold, 9, accentRgb);
  y -= 16;
  draw(invoice.client || "—", MARGIN, y, serifBold, 13);
  y -= 14;
  if (invoice.email) {
    draw(invoice.email, MARGIN, y, sans, 10, muted);
    y -= 14;
  }

  const metaX = 340;
  let metaY = y + 44;
  const meta = [
    ["Invoice no.", invoiceNo],
    ["Issued", issued],
    ["Due", due],
  ];
  for (const [label, value] of meta) {
    draw(label, metaX, metaY, sans, 10, muted);
    const vw = serifBold.widthOfTextAtSize(String(value), 10);
    draw(String(value), PAGE_W - MARGIN - vw, metaY, serifBold, 10);
    metaY -= 16;
  }
  y = Math.min(y, metaY) - 12;

  const eventName = invoice.event || event?.name || "";
  const eventDate = invoice.eventDate || event?.date || "";
  if (eventName || eventDate) {
    ensure(48);
    draw("EVENT", MARGIN, y, serifBold, 11);
    y -= 16;
    draw(eventName || "—", MARGIN, y, serifBold, 11);
    y -= 14;
    if (eventDate) {
      draw(String(eventDate), MARGIN, y, sans, 10, muted);
      y -= 14;
    }
    y -= 8;
  }

  const lines = invoice.lineItems?.length
    ? invoice.lineItems
    : [{ description: "Services", qty: 1, rate: invoice.amount, amount: invoice.amount }];

  ensure(36);
  draw("SERVICES", MARGIN, y, serifBold, 11);
  y -= 8;
  page.drawLine({ start: { x: MARGIN, y }, end: { x: PAGE_W - MARGIN, y }, thickness: 0.6, color: rgb(HAIR.r, HAIR.g, HAIR.b) });
  y -= 16;
  draw("DESCRIPTION", MARGIN, y, sansBold, 8, muted);
  draw("QTY", 360, y, sansBold, 8, muted);
  draw("RATE", 410, y, sansBold, 8, muted);
  draw("AMOUNT", 500, y, sansBold, 8, muted);
  y -= 8;
  page.drawLine({ start: { x: MARGIN, y }, end: { x: PAGE_W - MARGIN, y }, thickness: 0.6, color: rgb(HAIR.r, HAIR.g, HAIR.b) });
  y -= 16;

  for (const li of lines) {
    const descLines = wrapText(li.description || "Item", serif, 11, 290);
    const rowH = Math.max(18, descLines.length * 13 + 6);
    ensure(rowH + 4);
    descLines.forEach((line, i) => draw(line, MARGIN, y - i * 13, serif, 11));
    draw(String(li.qty || 1), 360, y, sans, 10, muted);
    draw(money(li.rate), 410, y, sans, 10, muted);
    const amt = money(invoiceLineAmount(li));
    draw(amt, PAGE_W - MARGIN - sansBold.widthOfTextAtSize(amt, 10), y, sansBold, 10);
    y -= rowH;
    page.drawLine({ start: { x: MARGIN, y: y + 8 }, end: { x: PAGE_W - MARGIN, y: y + 8 }, thickness: 0.4, color: rgb(HAIR.r, HAIR.g, HAIR.b) });
  }

  const discountNotes = discountNotesForLines(lines);
  if (discountNotes.length) {
    ensure(16 + discountNotes.length * 12);
    y -= 6;
    draw("Discounts and overrides", MARGIN, y, sansBold, 9, muted);
    y -= 12;
    for (const note of discountNotes) {
      draw(note, MARGIN, y, sans, 9, muted);
      y -= 12;
    }
  }

  const subtotal = invoice.subtotal != null ? Number(invoice.subtotal) : invoiceSubtotal(invoice);
  const taxAmount = Number(invoice.taxAmount) || 0;
  const total = invoiceGrandTotal(invoice);
  const payments = invoicePayments(invoice);
  const balance = invoiceBalanceDue(invoice);
  const totalsNeed = 28 + (taxAmount > 0 ? 16 : 0) + payments.length * 16 + 28;
  ensure(totalsNeed + 8);
  y -= 10;
  const totalsX = 340;
  const row = (label, value, bold = false) => {
    draw(label, totalsX, y, bold ? sansBold : sans, 10, bold ? ink : muted);
    const font = bold ? sansBold : sans;
    draw(value, PAGE_W - MARGIN - font.widthOfTextAtSize(value, bold ? 12 : 10), y, font, bold ? 12 : 10);
    y -= 16;
  };
  row("Subtotal", money(subtotal));
  if (taxAmount > 0) row(invoice.taxLabel || "Sales tax", money(taxAmount));
  for (const p of payments) {
    const label = [p.note || "Payment", p.date, p.method].filter(Boolean).join(" · ");
    row(label, `- ${money(p.amount)}`);
  }
  y -= 4;
  row("Balance due", money(balance), true);

  const payLines = paymentMethodLines(paymentMethods.length ? paymentMethods : ["Venmo", "Zelle", "Cash", "Check"], profile);
  const notes = String(invoice.notes || "").trim()
    || "Balance is due on or before the event date.";
  const terms = String(invoice.terms || profile.paymentTerms || "").trim();
  ensure(90);
  y -= 18;
  draw("PAYMENT METHODS", MARGIN, y, serifBold, 11);
  draw("NOTES", 330, y, serifBold, 11);
  y -= 16;
  const left = payLines.length ? payLines : ["Contact the business for payment options."];
  const right = wrapText([terms, notes].filter(Boolean).join("\n"), sans, 9, 230);
  const block = Math.max(left.length, right.length);
  for (let i = 0; i < block; i++) {
    ensure(14);
    if (left[i]) draw(left[i], MARGIN, y, sans, 9, muted);
    if (right[i]) draw(right[i], 330, y, sans, 9, muted);
    y -= 13;
  }

  ensure(28);
  y -= 16;
  page.drawLine({ start: { x: MARGIN, y }, end: { x: PAGE_W - MARGIN, y }, thickness: 0.6, color: rgb(HAIR.r, HAIR.g, HAIR.b) });
  y -= 18;
  const thanks = `Thank you for choosing ${String(bizName).replace(/\s+LLC$/i, "").trim() || bizName}.`;
  const tw = serif.widthOfTextAtSize(thanks, 11);
  draw(thanks, (PAGE_W - tw) / 2, y, serif, 11, muted);

  return pdfDoc.save();
}

export async function buildInvoicePdfBlob(opts) {
  const bytes = await buildInvoicePdfBytes(opts);
  return new Blob([bytes], { type: "application/pdf" });
}

export async function invoicePdfBase64(opts) {
  const bytes = await buildInvoicePdfBytes(opts);
  let bin = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(bin);
}
