/** Public invoice shaping and live-balance helpers for portals and Cue. */

const VOID_STATUS = "Void";
const DRAFT_STATUS = "Draft";

function moneyNum(n) {
  const v = Number(n);
  return Number.isFinite(v) ? v : 0;
}

function invoiceLineAmount(li) {
  if (li?.amount != null && li.amount !== "" && Number.isFinite(Number(li.amount))) {
    return Number(li.amount) || 0;
  }
  return (Number(li?.qty) || 1) * (Number(li?.rate) || 0);
}

function paymentsFromInvoice(inv) {
  if (Array.isArray(inv?.payments) && inv.payments.length) {
    return inv.payments
      .map((p) => ({
        amount: moneyNum(p?.amount),
        date: p?.date || "",
        method: p?.method || "",
        note: p?.note || "",
      }))
      .filter((p) => p.amount > 0);
  }
  const rows = [];
  if (moneyNum(inv?.depositPaid) > 0) {
    rows.push({
      amount: moneyNum(inv.depositPaid),
      date: inv.depositPaidDate || "",
      method: inv.depositPayMethod || "",
      note: "Deposit",
    });
  }
  if (moneyNum(inv?.balancePaid) > 0) {
    rows.push({
      amount: moneyNum(inv.balancePaid),
      date: inv.balancePaidDate || "",
      method: inv.balancePayMethod || "",
      note: "Balance",
    });
  }
  if (!rows.length && moneyNum(inv?.paid) > 0) {
    rows.push({ amount: moneyNum(inv.paid), date: inv.paidDate || "", method: "", note: "Payment" });
  }
  return rows;
}

function invoicePaidAmount(inv) {
  if (!inv || inv.status === VOID_STATUS) return 0;
  const payments = paymentsFromInvoice(inv);
  if (payments.length) return payments.reduce((s, p) => s + p.amount, 0);
  return moneyNum(inv.paid);
}

function invoiceTotal(inv) {
  if (inv?.amount != null && inv.amount !== "" && Number.isFinite(Number(inv.amount))) {
    return Number(inv.amount) || 0;
  }
  if (Array.isArray(inv?.lineItems) && inv.lineItems.length) {
    return inv.lineItems.reduce((sum, li) => sum + invoiceLineAmount(li), 0);
  }
  return 0;
}

function invoiceBalance(inv) {
  if (!inv || inv.status === VOID_STATUS || inv.status === DRAFT_STATUS) return 0;
  return Math.max(0, invoiceTotal(inv) - invoicePaidAmount(inv));
}

function isClientVisibleInvoice(inv) {
  if (!inv || typeof inv !== "object") return false;
  const status = String(inv.status || "");
  if (status === DRAFT_STATUS) return false;
  if (inv.draftKind === "handoff-damage" && inv.damageApproved !== true && status === DRAFT_STATUS) return false;
  return true;
}

function publicPayments(inv) {
  return paymentsFromInvoice(inv).map((p) => ({
    amount: p.amount,
    date: p.date || "",
    method: p.method || "",
    note: p.note || "",
  }));
}

function publicPortalInvoice(inv) {
  if (!isClientVisibleInvoice(inv)) return null;
  const payments = publicPayments(inv);
  return {
    id: inv.id,
    number: inv.number || inv.invoiceNumber || inv.id,
    status: inv.status || "Unpaid",
    amount: invoiceTotal(inv),
    subtotal: inv.subtotal != null ? Number(inv.subtotal) || 0 : undefined,
    taxAmount: Number(inv.taxAmount) || 0,
    taxRate: Number(inv.taxRate) || 0,
    taxLabel: inv.taxLabel || "",
    depositAmount: Number(inv.depositAmount) || 0,
    depositPaid: Number(inv.depositPaid) || 0,
    balancePaid: Number(inv.balancePaid) || 0,
    paid: invoicePaidAmount(inv),
    payments,
    due: inv.due || "",
    issued: inv.issued || "",
    paidDate: inv.paidDate || null,
    depositPaidDate: inv.depositPaidDate || null,
    balancePaidDate: inv.balancePaidDate || null,
    depositPayMethod: inv.depositPayMethod || null,
    balancePayMethod: inv.balancePayMethod || null,
    event: inv.event || inv.eventName || "",
    eventId: inv.eventId || null,
    rentalId: inv.rentalId || null,
    notes: typeof inv.notes === "string" ? inv.notes : "",
    terms: inv.terms || "",
    client: inv.client || "",
    email: inv.email || "",
    businessId: inv.businessId || null,
    lineItems: Array.isArray(inv.lineItems)
      ? inv.lineItems.map((li) => ({
          description: li.description || "",
          qty: li.qty || 1,
          rate: li.rate,
          amount: invoiceLineAmount(li),
          category: li.category || "",
          taxable: li.taxable !== false,
          discAmt: Number(li.discAmt) || 0,
        }))
      : [],
  };
}

module.exports = {
  VOID_STATUS,
  DRAFT_STATUS,
  invoicePaidAmount,
  invoiceTotal,
  invoiceBalance,
  isClientVisibleInvoice,
  publicPortalInvoice,
  paymentsFromInvoice,
};
