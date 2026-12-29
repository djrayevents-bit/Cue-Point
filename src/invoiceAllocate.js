/** Allocate a per-business invoice number. Uses the DB counter when the migration is applied. */

import { supabase } from "./supabase.js";
import { invoicePrefixForBusiness, nextLocalInvoiceNumber } from "./invoiceCore.js";

export async function allocateInvoiceNumber({ invoices, businessId, business, counters }) {
  const prefix = invoicePrefixForBusiness(businessId, business);
  try {
    const { data, error } = await supabase.rpc("next_invoice_number", {
      p_business_id: String(businessId || ""),
      p_prefix: prefix,
    });
    if (!error && typeof data === "string" && data.trim()) {
      return { number: data.trim(), counters: counters || {}, source: "db" };
    }
  } catch {
    /* migration may not be applied yet */
  }
  const local = nextLocalInvoiceNumber(invoices, businessId, business, counters);
  return { number: local.number, counters: local.counters, source: "local" };
}
