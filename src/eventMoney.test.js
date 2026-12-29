import { invoiceLineAmount, invoicePaidAmount, invoiceTotalAmount } from "./eventMoney.js";

const assert = (cond, msg) => {
  if (!cond) throw new Error(msg);
};

assert(invoicePaidAmount({ depositPaid: 100, balancePaid: 50, paid: 150 }) === 150, "paid field is not added on top of deposit and balance");
assert(invoicePaidAmount({ paid: 80 }) === 80, "legacy paid-only invoices still count");
assert(invoicePaidAmount({ payments: [{ amount: 40 }, { amount: 15 }], depositPaid: 999 }) === 55, "payment history wins over legacy deposit fields");
assert(invoiceLineAmount({ qty: 2, rate: 40, amount: 60 }) === 60, "discounted line amount wins over qty times rate");
assert(invoiceLineAmount({ qty: 2, rate: 40 }) === 80, "plain lines still use qty times rate");
assert(invoiceTotalAmount({ amount: 900, lineItems: [{ qty: 1, rate: 1000 }] }) === 900, "stored invoice amount wins over undiscounted lines");
assert(invoiceTotalAmount({ lineItems: [{ qty: 1, rate: 200, amount: 150 }] }) === 150, "line amounts are used when invoice.amount is missing");

console.log("eventMoney tests passed");
