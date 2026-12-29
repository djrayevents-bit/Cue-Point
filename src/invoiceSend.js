/** Owner-triggered invoice and receipt emails. Never sends automatically. */

import { formatInvoiceNumber, invoiceBalanceDue, invoicePaidAmount } from "./invoiceCore.js";
import { invoicePdfBase64, invoicePdfFilename } from "./invoicePdf.js";

const esc = (s) => String(s ?? "")
  .replace(/&/g, "&amp;")
  .replace(/</g, "&lt;")
  .replace(/>/g, "&gt;")
  .replace(/"/g, "&quot;");

export async function sendInvoiceEmail({
  invoice,
  profile,
  paymentMethods,
  event,
  portalUrl,
  sendClientEmail,
  setEmailSendLog,
  kind = "invoice",
}) {
  const to = String(invoice?.email || invoice?.clientEmail || "").trim();
  if (!to) return { ok: false, error: "Add a client email before sending." };
  const number = formatInvoiceNumber(invoice);
  const biz = profile?.businessName || profile?.djName || "CuePoint";
  const isReceipt = kind === "receipt";
  const subject = isReceipt
    ? `Receipt for invoice ${number}`
    : `Invoice ${number} from ${biz}`;
  const balance = invoiceBalanceDue(invoice);
  const paid = invoicePaidAmount(invoice);
  const lines = [
    `<p>Hi ${esc(invoice.client || "there")},</p>`,
    isReceipt
      ? `<p>Thank you — we recorded ${esc(`$${paid.toLocaleString()}`)} toward invoice ${esc(number)}.</p>`
      : `<p>Invoice ${esc(number)} from ${esc(biz)} is ready.</p>`,
    `<p>Balance due: <strong>$${balance.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong></p>`,
    portalUrl ? `<p><a href="${esc(portalUrl)}">View this invoice in your client portal</a></p>` : "",
    `<p>${esc(biz)}</p>`,
  ].filter(Boolean).join("");

  let attachment = null;
  try {
    const content = await invoicePdfBase64({ invoice, profile, paymentMethods, event });
    attachment = { filename: invoicePdfFilename(invoice), content };
  } catch (err) {
    console.warn("Invoice PDF attachment skipped", err);
  }

  return sendClientEmail({
    to,
    subject,
    html: lines,
    text: `${isReceipt ? "Receipt" : "Invoice"} ${number}. Balance due $${balance.toFixed(2)}.${portalUrl ? ` Portal: ${portalUrl}` : ""}`,
    context: { kind: isReceipt ? "invoice_receipt" : "invoice_send", invoiceId: invoice.id },
    setEmailSendLog,
    businessId: invoice.businessId,
    attachment,
  });
}
