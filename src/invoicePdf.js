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
import {
  MARGIN,
  PAGE_W,
  businessDisplayName,
  createPdfDocument,
  pdfBlobFromBytes,
  pdfBytesToBase64,
  wrapText,
} from "./pdfToolkit.js";

const money = (n) =>
  `$${Number(n || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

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
  const ctx = await createPdfDocument({ profile, pageNumbers: false });
  const { fonts, colors } = ctx;
  const draw = (...args) => ctx.draw(...args);
  const ensure = (need) => ctx.ensure(need);

  await ctx.drawHeader({ title: "INVOICE" });

  const invoiceNo = formatInvoiceNumber(invoice);
  const issued = invoice.issued || "";
  const due = invoice.due || "Upon receipt";
  draw("BILL TO", MARGIN, ctx.y, fonts.sansBold, 9, colors.accent);
  ctx.y -= 16;
  draw(invoice.client || "—", MARGIN, ctx.y, fonts.serifBold, 13);
  ctx.y -= 14;
  if (invoice.email) {
    draw(invoice.email, MARGIN, ctx.y, fonts.sans, 10, colors.muted);
    ctx.y -= 14;
  }

  const metaX = 340;
  let metaY = ctx.y + 44;
  const meta = [
    ["Invoice no.", invoiceNo],
    ["Issued", issued],
    ["Due", due],
  ];
  for (const [label, value] of meta) {
    draw(label, metaX, metaY, fonts.sans, 10, colors.muted);
    const vw = fonts.serifBold.widthOfTextAtSize(String(value), 10);
    draw(String(value), PAGE_W - MARGIN - vw, metaY, fonts.serifBold, 10);
    metaY -= 16;
  }
  ctx.y = Math.min(ctx.y, metaY) - 12;

  const eventName = invoice.event || event?.name || "";
  const eventDate = invoice.eventDate || event?.date || "";
  if (eventName || eventDate) {
    ensure(48);
    draw("EVENT", MARGIN, ctx.y, fonts.serifBold, 11);
    ctx.y -= 16;
    draw(eventName || "—", MARGIN, ctx.y, fonts.serifBold, 11);
    ctx.y -= 14;
    if (eventDate) {
      draw(String(eventDate), MARGIN, ctx.y, fonts.sans, 10, colors.muted);
      ctx.y -= 14;
    }
    ctx.y -= 8;
  }

  const lines = invoice.lineItems?.length
    ? invoice.lineItems
    : [{ description: "Services", qty: 1, rate: invoice.amount, amount: invoice.amount }];

  ensure(36);
  draw("SERVICES", MARGIN, ctx.y, fonts.serifBold, 11);
  ctx.y -= 8;
  ctx.hairline(ctx.y);
  ctx.y -= 16;
  draw("DESCRIPTION", MARGIN, ctx.y, fonts.sansBold, 8, colors.muted);
  draw("QTY", 360, ctx.y, fonts.sansBold, 8, colors.muted);
  draw("RATE", 410, ctx.y, fonts.sansBold, 8, colors.muted);
  draw("AMOUNT", 500, ctx.y, fonts.sansBold, 8, colors.muted);
  ctx.y -= 8;
  ctx.hairline(ctx.y);
  ctx.y -= 16;

  for (const li of lines) {
    const descLines = wrapText(li.description || "Item", fonts.serif, 11, 290);
    const rowH = Math.max(18, descLines.length * 13 + 6);
    ensure(rowH + 4);
    descLines.forEach((line, i) => draw(line, MARGIN, ctx.y - i * 13, fonts.serif, 11));
    draw(String(li.qty || 1), 360, ctx.y, fonts.sans, 10, colors.muted);
    draw(money(li.rate), 410, ctx.y, fonts.sans, 10, colors.muted);
    const amt = money(invoiceLineAmount(li));
    draw(amt, PAGE_W - MARGIN - fonts.sansBold.widthOfTextAtSize(amt, 10), ctx.y, fonts.sansBold, 10);
    ctx.y -= rowH;
    ctx.page.drawLine({
      start: { x: MARGIN, y: ctx.y + 8 },
      end: { x: PAGE_W - MARGIN, y: ctx.y + 8 },
      thickness: 0.4,
      color: colors.hair,
    });
  }

  const discountNotes = discountNotesForLines(lines);
  if (discountNotes.length) {
    ensure(16 + discountNotes.length * 12);
    ctx.y -= 6;
    draw("Discounts and overrides", MARGIN, ctx.y, fonts.sansBold, 9, colors.muted);
    ctx.y -= 12;
    for (const note of discountNotes) {
      draw(note, MARGIN, ctx.y, fonts.sans, 9, colors.muted);
      ctx.y -= 12;
    }
  }

  const subtotal = invoice.subtotal != null ? Number(invoice.subtotal) : invoiceSubtotal(invoice);
  const taxAmount = Number(invoice.taxAmount) || 0;
  const payments = invoicePayments(invoice);
  const balance = invoiceBalanceDue(invoice);
  const totalsNeed = 28 + (taxAmount > 0 ? 16 : 0) + payments.length * 16 + 28;
  ensure(totalsNeed + 8);
  ctx.y -= 10;
  const totalsX = 340;
  const row = (label, value, bold = false) => {
    draw(label, totalsX, ctx.y, bold ? fonts.sansBold : fonts.sans, 10, bold ? colors.ink : colors.muted);
    const font = bold ? fonts.sansBold : fonts.sans;
    draw(value, PAGE_W - MARGIN - font.widthOfTextAtSize(value, bold ? 12 : 10), ctx.y, font, bold ? 12 : 10);
    ctx.y -= 16;
  };
  row("Subtotal", money(subtotal));
  if (taxAmount > 0) row(invoice.taxLabel || "Sales tax", money(taxAmount));
  for (const p of payments) {
    const label = [p.note || "Payment", p.date, p.method].filter(Boolean).join(" · ");
    row(label, `- ${money(p.amount)}`);
  }
  ctx.y -= 4;
  row("Balance due", money(balance), true);

  const payLines = paymentMethodLines(paymentMethods.length ? paymentMethods : ["Venmo", "Zelle", "Cash", "Check"], profile);
  const notes = String(invoice.notes || "").trim()
    || "Balance is due on or before the event date.";
  const terms = String(invoice.terms || profile.paymentTerms || "").trim();
  ensure(90);
  ctx.y -= 18;
  draw("PAYMENT METHODS", MARGIN, ctx.y, fonts.serifBold, 11);
  draw("NOTES", 330, ctx.y, fonts.serifBold, 11);
  ctx.y -= 16;
  const left = payLines.length ? payLines : ["Contact the business for payment options."];
  const right = wrapText([terms, notes].filter(Boolean).join("\n"), fonts.sans, 9, 230);
  const block = Math.max(left.length, right.length);
  for (let i = 0; i < block; i++) {
    ensure(14);
    if (left[i]) draw(left[i], MARGIN, ctx.y, fonts.sans, 9, colors.muted);
    if (right[i]) draw(right[i], 330, ctx.y, fonts.sans, 9, colors.muted);
    ctx.y -= 13;
  }

  ensure(28);
  ctx.y -= 16;
  ctx.hairline(ctx.y);
  ctx.y -= 18;
  const bizName = businessDisplayName(profile);
  const thanks = `Thank you for choosing ${String(bizName).replace(/\s+LLC$/i, "").trim() || bizName}.`;
  const tw = fonts.serif.widthOfTextAtSize(thanks, 11);
  draw(thanks, (PAGE_W - tw) / 2, ctx.y, fonts.serif, 11, colors.muted);

  return ctx.finish();
}

export async function buildInvoicePdfBlob(opts) {
  const bytes = await buildInvoicePdfBytes(opts);
  return pdfBlobFromBytes(bytes);
}

export async function invoicePdfBase64(opts) {
  const bytes = await buildInvoicePdfBytes(opts);
  return pdfBytesToBase64(bytes);
}
