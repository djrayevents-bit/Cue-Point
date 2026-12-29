import {
  addDaysYmd,
  appendInvoicePayment,
  canHardDeleteInvoice,
  dueDateForTerms,
  formatInvoiceNumber,
  formatPayMethodLine,
  invoiceBalanceDue,
  invoicePaidAmount,
  isClientVisibleInvoice,
  migrateInvoicePayments,
  nextLocalInvoiceNumber,
  nyTodayYmd,
  rentalInvoiceNotes,
  unlinkInvoicesForDeletedEvent,
  voidInvoice,
} from "./invoiceCore.js";
import { DJ_RAY_BUSINESS_ID, RENTALS_BUSINESS_ID } from "./businesses.js";

const assert = (cond, msg) => {
  if (!cond) throw new Error(msg);
};

const migrated = migrateInvoicePayments({
  id: "INV-1",
  depositPaid: 100,
  depositPaidDate: "Jan 1, 2026",
  depositPayMethod: "Venmo",
  balancePaid: 50,
  balancePaidDate: "Jan 8, 2026",
  paid: 150,
});
assert(migrated.payments.length === 2, "legacy deposit and balance become two payments");
assert(invoicePaidAmount(migrated) === 150, "migrated payments keep the paid total");

const afterSecond = appendInvoicePayment(migrated, { amount: 25, date: "Jan 9, 2026", method: "Cash", note: "Partial" });
assert(afterSecond.payments.length === 3, "a second partial payment is appended");
assert(invoicePaidAmount(afterSecond) === 175, "second payment does not overwrite the first");
assert(afterSecond.payments[0].amount === 100, "first deposit payment stays");

assert(formatInvoiceNumber({ id: "INV-ABCDEF1234", number: "DJR-0007" }) === "DJR-0007", "business number wins");
assert(formatInvoiceNumber("INV-ABCDEF1234") === "INV-ABCDEF1234" || formatInvoiceNumber("DJR-0001") === "DJR-0001", "plain ids still display");

const dj = nextLocalInvoiceNumber([], DJ_RAY_BUSINESS_ID, { id: DJ_RAY_BUSINESS_ID });
const rp = nextLocalInvoiceNumber([{ number: "RP-0003", businessId: RENTALS_BUSINESS_ID }], RENTALS_BUSINESS_ID, { id: RENTALS_BUSINESS_ID });
assert(dj.number === "DJR-0001", "DJ Ray numbering starts at DJR-0001");
assert(rp.number === "RP-0004", "rentals numbering continues from existing RP numbers");

assert(dueDateForTerms("Due on Receipt", "2026-12-29") === "2026-12-29", "due on receipt uses the NY local date");
assert(addDaysYmd("2026-12-29", 15) === "2027-01-13", "net terms add days on the calendar date");
assert(/^\d{4}-\d{2}-\d{2}$/.test(nyTodayYmd()), "NY today is a YMD date");

assert(formatPayMethodLine("Venmo", { instagram: "@djrays" }) === "", "missing Venmo handle omits the Venmo line");
assert(formatPayMethodLine("Venmo", { venmo: "@rayevents" }) === "Venmo · @rayevents", "Venmo uses the Venmo handle only");

assert(canHardDeleteInvoice({ status: "Draft" }), "drafts can still be deleted");
assert(!canHardDeleteInvoice({ status: "Unpaid" }), "sent invoices cannot be hard-deleted");
const voided = voidInvoice({ id: "INV-2", status: "Paid", amount: 10, payments: [{ id: "p", amount: 10 }] }, "Duplicate");
assert(voided.status === "Void" && voided.voidReason === "Duplicate", "void keeps the invoice with a reason");

const kept = unlinkInvoicesForDeletedEvent([
  { id: "a", eventId: 9, status: "Paid", paid: 10 },
  { id: "b", eventId: 9, status: "Draft" },
  { id: "c", eventId: 8, status: "Unpaid" },
], 9);
assert(kept.length === 2, "deleting an event drops only that event's drafts");
assert(kept.find((i) => i.id === "a")?.eventDeleted === true, "paid invoices stay and are unlinked");
assert(kept.find((i) => i.id === "c")?.eventId === 8, "other events keep their invoices");

assert(!isClientVisibleInvoice({ status: "Draft" }), "clients never see drafts");
assert(!isClientVisibleInvoice({ status: "Draft", draftKind: "handoff-damage" }), "unapproved damage drafts stay hidden");
assert(isClientVisibleInvoice({ status: "Unpaid" }), "sent invoices are visible");

assert(rentalInvoiceNotes("Pay on pickup") === "Pay on pickup", "template notes stay");
assert(invoiceBalanceDue({ amount: 100, payments: [{ amount: 40 }], status: "Partial" }) === 60, "balance uses payment history");

console.log("invoiceCore.test.js passed");
