const assert = require("assert");
const {
  invoiceBalance,
  invoicePaidAmount,
  isClientVisibleInvoice,
  publicPortalInvoice,
} = require("./invoicePublic");

assert.strictEqual(isClientVisibleInvoice({ status: "Draft" }), false);
assert.strictEqual(isClientVisibleInvoice({ status: "Draft", draftKind: "handoff-damage" }), false);
assert.strictEqual(isClientVisibleInvoice({ status: "Unpaid" }), true);

const pub = publicPortalInvoice({
  id: "INV-1",
  number: "RP-0002",
  status: "Partial",
  amount: 200,
  notes: "Pay on pickup",
  internalNotes: "secret",
  payments: [
    { amount: 50, date: "Dec 1", method: "Cash", note: "Deposit" },
    { amount: 25, date: "Dec 8", method: "Venmo", note: "Partial" },
  ],
  lineItems: [{ description: "Speaker", qty: 1, rate: 200, amount: 180, discAmt: 20 }],
});
assert.strictEqual(pub.number, "RP-0002");
assert.strictEqual(pub.paid, 75);
assert.strictEqual(pub.internalNotes, undefined);
assert.strictEqual(pub.payments.length, 2);
assert.strictEqual(publicPortalInvoice({ status: "Draft", amount: 10 }), null);

assert.strictEqual(invoicePaidAmount({ depositPaid: 40, balancePaid: 10 }), 50);
assert.strictEqual(invoiceBalance({ status: "Overdue", amount: 100, payments: [{ amount: 100 }] }), 0);
assert.strictEqual(invoiceBalance({ status: "Paid", amount: 100, paid: 0 }), 100);
assert.strictEqual(invoiceBalance({ status: "Void", amount: 100, paid: 0 }), 0);

console.log("invoicePublic.test.js: all passed");
