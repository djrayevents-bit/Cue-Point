/** Invoice numbering, payments, tax, voiding, dates, and display helpers. */

import { DJ_RAY_BUSINESS_ID, RENTALS_BUSINESS_ID } from "./businesses.js";

export const INVOICE_TZ = "America/New_York";
export const VOID_STATUS = "Void";
export const DRAFT_STATUS = "Draft";

const moneyNum = (n) => {
  const v = Number(n);
  return Number.isFinite(v) ? v : 0;
};

export function nyTodayYmd(now = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: INVOICE_TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now instanceof Date ? now : new Date(now));
  const get = (t) => parts.find((p) => p.type === t)?.value;
  return `${get("year")}-${get("month")}-${get("day")}`;
}

export function addDaysYmd(ymd, days) {
  const raw = String(ymd || "").slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) return nyTodayYmd();
  const [y, m, d] = raw.split("-").map(Number);
  const utc = Date.UTC(y, m - 1, d + (Number(days) || 0));
  const dt = new Date(utc);
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(dt.getUTCDate()).padStart(2, "0");
  return `${yy}-${mm}-${dd}`;
}

export function dueDateForTerms(terms, fromYmd = nyTodayYmd()) {
  const t = String(terms || "Due on Receipt");
  if (t === "Due on Receipt") return fromYmd;
  const days = parseInt(t.replace(/Net\s+/i, ""), 10);
  return addDaysYmd(fromYmd, Number.isFinite(days) ? days : 30);
}

export function issuedLabelNy(now = new Date()) {
  return now.toLocaleDateString("en-US", {
    timeZone: INVOICE_TZ,
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

export function invoicePrefixForBusiness(businessId, business) {
  const id = String(businessId || business?.id || DJ_RAY_BUSINESS_ID);
  if (id === DJ_RAY_BUSINESS_ID) return "DJR";
  if (id === RENTALS_BUSINESS_ID) return "RP";
  const name = String(business?.name || business?.documentBusinessName || "").replace(/[^A-Za-z0-9]/g, "");
  if (name.length >= 2) return name.slice(0, 3).toUpperCase();
  return "INV";
}

export function formatInvoiceNumber(invoiceOrId) {
  if (invoiceOrId && typeof invoiceOrId === "object") {
    const numbered = String(invoiceOrId.number || invoiceOrId.invoiceNumber || "").trim();
    if (numbered) return numbered;
    return formatInvoiceNumber(invoiceOrId.id);
  }
  const s = String(invoiceOrId || "").trim();
  if (!s) return "—";
  if (/^(DJR|RP|[A-Z]{2,4})-\d{3,}$/i.test(s)) return s.toUpperCase();
  const m = s.match(/^INV-(\d{10,})(?:-([A-Z]+))?$/i);
  if (m) return `INV-${m[1].slice(-6)}${m[2] ? `-${m[2]}` : ""}`.toUpperCase();
  return s;
}

export function parseSequentialNumber(value, prefix) {
  const s = String(value || "").trim().toUpperCase();
  const p = String(prefix || "").trim().toUpperCase();
  if (!p) return 0;
  const m = s.match(new RegExp(`^${p}-(\\d+)$`));
  return m ? Number(m[1]) || 0 : 0;
}

export function nextLocalInvoiceNumber(invoices, businessId, business, counters = {}) {
  const prefix = invoicePrefixForBusiness(businessId, business);
  let max = Number(counters?.[businessId] || counters?.[String(businessId)] || 0) || 0;
  for (const inv of invoices || []) {
    const n = parseSequentialNumber(inv?.number || inv?.invoiceNumber, prefix);
    if (n > max) max = n;
  }
  const next = max + 1;
  return {
    number: `${prefix}-${String(next).padStart(4, "0")}`,
    seq: next,
    prefix,
    counters: { ...(counters || {}), [businessId]: next },
  };
}

export function makeInvoiceId() {
  try {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
      return "INV-" + crypto.randomUUID().replace(/-/g, "").slice(0, 10).toUpperCase();
    }
  } catch { /* fall through */ }
  return `INV-${Date.now()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
}

export function invoiceLineAmount(li) {
  if (li?.amount != null && li.amount !== "" && Number.isFinite(Number(li.amount))) {
    return Number(li.amount) || 0;
  }
  return (Number(li?.qty) || 1) * (Number(li?.rate) || 0);
}

export function migrateInvoicePayments(inv) {
  if (!inv || typeof inv !== "object") return inv;
  if (Array.isArray(inv.payments) && inv.payments.length) {
    return syncLegacyPaymentFields({ ...inv, payments: inv.payments.map(normalizePayment).filter(Boolean) });
  }
  const payments = [];
  const dep = moneyNum(inv.depositPaid);
  const bal = moneyNum(inv.balancePaid);
  if (dep > 0) {
    payments.push(normalizePayment({
      id: `${inv.id || "inv"}-dep`,
      amount: dep,
      date: inv.depositPaidDate || inv.issued || "",
      method: inv.depositPayMethod || "",
      note: "Deposit",
      kind: "deposit",
    }));
  }
  if (bal > 0) {
    payments.push(normalizePayment({
      id: `${inv.id || "inv"}-bal`,
      amount: bal,
      date: inv.balancePaidDate || inv.paidDate || inv.issued || "",
      method: inv.balancePayMethod || "",
      note: "Balance",
      kind: "balance",
    }));
  }
  if (!payments.length && moneyNum(inv.paid) > 0) {
    payments.push(normalizePayment({
      id: `${inv.id || "inv"}-paid`,
      amount: moneyNum(inv.paid),
      date: inv.paidDate || inv.issued || "",
      method: inv.payMethod || "",
      note: "Payment",
    }));
  }
  return syncLegacyPaymentFields({ ...inv, payments });
}

export function normalizePayment(row) {
  if (!row || typeof row !== "object") return null;
  const amount = moneyNum(row.amount);
  if (amount <= 0) return null;
  return {
    id: String(row.id || `pay_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`),
    amount,
    date: String(row.date || "").slice(0, 40),
    method: String(row.method || "").slice(0, 40),
    note: String(row.note || "").slice(0, 200),
    kind: row.kind === "deposit" || row.kind === "balance" ? row.kind : "",
  };
}

export function invoicePayments(inv) {
  return migrateInvoicePayments(inv).payments || [];
}

export function invoicePaidAmount(inv) {
  if (!inv) return 0;
  if (inv.status === VOID_STATUS) return 0;
  const payments = Array.isArray(inv.payments) && inv.payments.length
    ? inv.payments
    : invoicePayments(inv);
  if (payments.length) return payments.reduce((s, p) => s + moneyNum(p.amount), 0);
  const dep = moneyNum(inv.depositPaid);
  const bal = moneyNum(inv.balancePaid);
  if (dep || bal) return dep + bal;
  return moneyNum(inv.paid);
}

export function invoiceSubtotal(inv) {
  if (Array.isArray(inv?.lineItems) && inv.lineItems.length) {
    return inv.lineItems.reduce((sum, li) => sum + invoiceLineAmount(li), 0);
  }
  if (inv?.subtotal != null && Number.isFinite(Number(inv.subtotal))) return Number(inv.subtotal) || 0;
  return moneyNum(inv?.amount);
}

export function businessTaxSettings(business) {
  const enabled = business?.salesTaxEnabled === true;
  const rate = Math.max(0, Number(business?.salesTaxRate) || 0);
  const label = String(business?.salesTaxLabel || "Sales tax").trim() || "Sales tax";
  return { enabled, rate, label };
}

export function invoiceTaxAmount(inv, business) {
  const tax = businessTaxSettings(business || inv?.taxSettings);
  if (!tax.enabled || tax.rate <= 0) return 0;
  const lines = Array.isArray(inv?.lineItems) ? inv.lineItems : [];
  const taxable = lines.reduce((sum, li) => {
    if (li?.taxable === false) return sum;
    const amt = invoiceLineAmount(li);
    return amt > 0 ? sum + amt : sum;
  }, 0);
  return Math.round(taxable * tax.rate) / 100;
}

export function invoiceGrandTotal(inv, business) {
  const sub = invoiceSubtotal(inv);
  const tax = inv?.taxAmount != null && inv.taxAmount !== "" && Number.isFinite(Number(inv.taxAmount))
    ? Number(inv.taxAmount) || 0
    : invoiceTaxAmount(inv, business);
  if (inv?.amount != null && inv.amount !== "" && Number.isFinite(Number(inv.amount)) && !inv?.lineItems?.length) {
    return Number(inv.amount) || 0;
  }
  return Math.round((sub + tax) * 100) / 100;
}

export function invoiceBalanceDue(inv, business) {
  if (!inv || inv.status === VOID_STATUS) return 0;
  return Math.max(0, invoiceGrandTotal(inv, business) - invoicePaidAmount(inv));
}

export function syncLegacyPaymentFields(inv) {
  const payments = Array.isArray(inv.payments) ? inv.payments : [];
  const totalPaid = payments.reduce((s, p) => s + moneyNum(p.amount), 0);
  const depAmt = moneyNum(inv.depositAmount);
  let depositPaid = 0;
  let balancePaid = 0;
  let depositPaidDate = null;
  let balancePaidDate = null;
  let depositPayMethod = null;
  let balancePayMethod = null;
  for (const p of payments) {
    if (p.kind === "deposit" || (depAmt > 0 && depositPaid < depAmt && p.kind !== "balance")) {
      const take = depAmt > 0 ? Math.min(p.amount, Math.max(0, depAmt - depositPaid)) : p.amount;
      depositPaid += take;
      const rest = p.amount - take;
      if (take > 0) {
        depositPaidDate = p.date || depositPaidDate;
        depositPayMethod = p.method || depositPayMethod;
      }
      if (rest > 0) {
        balancePaid += rest;
        balancePaidDate = p.date || balancePaidDate;
        balancePayMethod = p.method || balancePayMethod;
      }
    } else {
      balancePaid += p.amount;
      balancePaidDate = p.date || balancePaidDate;
      balancePayMethod = p.method || balancePayMethod;
    }
  }
  return {
    ...inv,
    payments,
    paid: totalPaid,
    depositPaid,
    balancePaid,
    depositPaidDate,
    balancePaidDate,
    depositPayMethod,
    balancePayMethod,
  };
}

export function invoiceStatusFromPayments(inv, business) {
  if (inv?.status === VOID_STATUS) return VOID_STATUS;
  if (inv?.status === DRAFT_STATUS) return DRAFT_STATUS;
  const total = invoiceGrandTotal(inv, business);
  const paid = invoicePaidAmount(inv);
  const depAmt = moneyNum(inv?.depositAmount);
  if (total > 0 && paid >= total) return "Paid";
  if (depAmt > 0 && paid >= depAmt) return "Deposit Paid";
  if (paid > 0) return "Partial";
  return inv?.status === "Overdue" ? "Overdue" : "Unpaid";
}

export function appendInvoicePayment(inv, { amount, date, method, note, kind } = {}, business) {
  const migrated = migrateInvoicePayments(inv);
  const payment = normalizePayment({
    id: `pay_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    amount,
    date: date || issuedLabelNy(),
    method,
    note,
    kind,
  });
  if (!payment) return migrated;
  const next = syncLegacyPaymentFields({
    ...migrated,
    payments: [...(migrated.payments || []), payment],
  });
  next.status = invoiceStatusFromPayments(next, business);
  if (next.status === "Paid") next.paidDate = payment.date;
  return next;
}

export function applyInvoiceTotals(inv, business) {
  const migrated = migrateInvoicePayments(inv);
  const subtotal = invoiceSubtotal(migrated);
  const tax = businessTaxSettings(business);
  const taxAmount = invoiceTaxAmount({ ...migrated, taxSettings: tax }, business);
  const amount = Math.round((subtotal + taxAmount) * 100) / 100;
  const next = {
    ...migrated,
    subtotal,
    taxAmount,
    taxRate: tax.enabled ? tax.rate : 0,
    taxLabel: tax.enabled ? tax.label : "",
    amount,
  };
  if (next.status !== VOID_STATUS && next.status !== DRAFT_STATUS) {
    next.status = invoiceStatusFromPayments(next, business);
  }
  return next;
}

export function canHardDeleteInvoice(inv) {
  return String(inv?.status || "") === DRAFT_STATUS;
}

export function canVoidInvoice(inv) {
  const status = String(inv?.status || "");
  return status !== DRAFT_STATUS && status !== VOID_STATUS;
}

export function voidInvoice(inv, reason, when = new Date()) {
  const migrated = migrateInvoicePayments(inv);
  return {
    ...migrated,
    status: VOID_STATUS,
    voidReason: String(reason || "").trim().slice(0, 400) || "Voided",
    voidedAt: when.toISOString(),
    issuedSnapshot: migrated.issuedSnapshot || snapshotInvoice(migrated),
  };
}

export function snapshotInvoice(inv) {
  if (!inv) return null;
  return {
    capturedAt: new Date().toISOString(),
    number: formatInvoiceNumber(inv),
    client: inv.client || "",
    email: inv.email || "",
    event: inv.event || "",
    amount: inv.amount,
    subtotal: inv.subtotal,
    taxAmount: inv.taxAmount,
    lineItems: Array.isArray(inv.lineItems) ? inv.lineItems.map((li) => ({ ...li })) : [],
    notes: inv.notes || "",
    due: inv.due || "",
    issued: inv.issued || "",
    payments: invoicePayments(inv),
    status: inv.status || "",
  };
}

export function appendInvoiceEditHistory(inv, summary) {
  const history = Array.isArray(inv?.editHistory) ? inv.editHistory : [];
  return {
    ...inv,
    editHistory: [
      ...history,
      { at: new Date().toISOString(), summary: String(summary || "Invoice edited").slice(0, 240) },
    ].slice(-40),
  };
}

export function markInvoiceIssued(inv) {
  const next = migrateInvoicePayments(inv);
  return {
    ...next,
    issuedSnapshot: next.issuedSnapshot || snapshotInvoice(next),
    issuedAt: next.issuedAt || new Date().toISOString(),
  };
}

export function unlinkInvoicesForDeletedEvent(invoices, eventId) {
  return (invoices || []).flatMap((inv) => {
    if (String(inv?.eventId) !== String(eventId) && String(inv?.linkedEventId) !== String(eventId)) return [inv];
    const status = String(inv.status || "");
    const paid = invoicePaidAmount(inv) > 0;
    const sent = status && status !== DRAFT_STATUS;
    if (!paid && !sent) return [];
    return [{
      ...inv,
      eventId: null,
      linkedEventId: null,
      eventDeleted: true,
      eventDeletedAt: new Date().toISOString(),
      event: inv.event || "Deleted event",
    }];
  });
}

export function isClientVisibleInvoice(inv) {
  if (!inv) return false;
  const status = String(inv.status || "");
  if (status === DRAFT_STATUS) return false;
  if (inv.draftKind === "handoff-damage" && status === DRAFT_STATUS) return false;
  if (inv.draftKind === "handoff-damage" && !inv.damageApproved && status !== "Unpaid" && status !== "Paid" && status !== "Partial" && status !== "Deposit Paid" && status !== "Overdue" && status !== VOID_STATUS) {
    return false;
  }
  return true;
}

export function isUnapprovedDamageInvoice(inv) {
  return inv?.draftKind === "handoff-damage" && inv?.damageApproved !== true && String(inv?.status || "") === DRAFT_STATUS;
}

export function rentalInvoiceNotes(templateNotes) {
  return String(templateNotes || "").trim();
}

export function formatPayMethodLine(method, profile = {}) {
  const label = typeof method === "string" ? method : (method?.label || method?.name || method?.id || "");
  if (/^check$/i.test(label)) {
    const biz = profile.businessName || profile.djName || "the business";
    return `Check · payable to ${biz}`;
  }
  if (/^venmo$/i.test(label)) {
    const handle = String(profile.venmo || "").trim();
    if (!handle) return "";
    return `Venmo · ${handle.startsWith("@") ? handle : handle}`;
  }
  return label;
}

export function paymentMethodLines(methods, profile) {
  return (methods || []).map((m) => formatPayMethodLine(m, profile)).filter(Boolean);
}

export function discountNotesForLines(lineItems) {
  const notes = [];
  for (const li of lineItems || []) {
    if (li?.discAmt > 0) {
      notes.push(`${li.description || "Line"}: discount $${Number(li.discAmt).toFixed(2)}`);
    }
    if (li?.category === "Discount" || Number(li?.amount) < 0) {
      notes.push(`${li.description || "Discount"}: ${Number(li.amount || li.rate || 0).toFixed(2)}`);
    }
  }
  return notes;
}

export function migrateInvoiceRecord(inv, businesses = []) {
  if (!inv) return inv;
  let next = migrateInvoicePayments(inv);
  const biz = (businesses || []).find((b) => String(b.id) === String(next.businessId));
  next = applyInvoiceTotals(next, biz);
  if (!next.number && next.invoiceNumber) next.number = next.invoiceNumber;
  return next;
}

export function stampInvoiceNumber(inv, { invoices, businesses, counters } = {}) {
  if (inv?.number) return { invoice: inv, counters: counters || {} };
  const businessId = inv?.businessId || DJ_RAY_BUSINESS_ID;
  const business = (businesses || []).find((b) => String(b.id) === String(businessId));
  const allocated = nextLocalInvoiceNumber(invoices, businessId, business, counters);
  return {
    invoice: { ...inv, number: allocated.number, invoiceNumber: allocated.number },
    counters: allocated.counters,
  };
}
