/** Download or share an invoice PDF. Native iOS uses Capacitor after a rebuild. */

import { invoicePdfFilename } from "./invoicePdf.js";
import { exportPdfBlob } from "./pdfShare.js";

export async function exportInvoicePdf(blob, invoice) {
  return exportPdfBlob(blob, invoicePdfFilename(invoice), { dialogTitle: "Share invoice" });
}
