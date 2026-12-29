import { buildInvoicePdfBytes, invoicePdfFilename } from "./invoicePdf.js";

const assert = (cond, msg) => {
  if (!cond) throw new Error(msg);
};

const invoice = {
  id: "INV-TEST",
  number: "DJR-0001",
  client: "Ada Client",
  email: "ada@example.com",
  event: "Garden wedding",
  eventDate: "2026-06-01",
  issued: "Dec 29, 2026",
  due: "2026-06-01",
  notes: "Thank you.",
  terms: "Due on Receipt",
  amount: 1070,
  subtotal: 1000,
  taxAmount: 70,
  taxLabel: "Sales tax",
  lineItems: [
    { description: "PA rental · 2 days", qty: 1, rate: 800, amount: 700, discAmt: 100 },
    { description: "Delivery", qty: 1, rate: 300, amount: 300 },
  ],
  payments: [{ id: "p1", amount: 200, date: "Dec 1, 2026", method: "Venmo", note: "Deposit" }],
};

const bytes = await buildInvoicePdfBytes({
  invoice,
  profile: {
    businessName: "DJ Ray Events",
    email: "dj@example.com",
    phone: "401-555-0100",
    venmo: "",
    instagram: "@djrays",
    brandColor: "#6C4DF6",
  },
  paymentMethods: ["Venmo", "Cash", "Check"],
});

assert(bytes && bytes.length > 500, "PDF bytes are generated");
assert(String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3]) === "%PDF", "output is a PDF");
assert(invoicePdfFilename(invoice) === "Invoice-DJR-0001.pdf", "filename uses the business invoice number");

console.log("invoicePdf.test.js passed");
