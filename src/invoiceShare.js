/** Download or share an invoice PDF. Native iOS uses Capacitor after a rebuild. */

import { isNativeApp } from "./native.js";
import { invoicePdfFilename } from "./invoicePdf.js";

function isAppleMobile() {
  if (typeof navigator === "undefined") return false;
  return /iPhone|iPad|iPod/i.test(navigator.userAgent || "");
}

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.rel = "noopener";
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

async function shareNative(blob, filename) {
  const { Filesystem, Directory } = await import("@capacitor/filesystem");
  const { Share } = await import("@capacitor/share");
  const buffer = await blob.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  let bin = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  const path = `invoices/${filename}`;
  await Filesystem.writeFile({
    path,
    data: btoa(bin),
    directory: Directory.Cache,
    recursive: true,
  });
  const { uri } = await Filesystem.getUri({ path, directory: Directory.Cache });
  await Share.share({
    title: filename,
    url: uri,
    dialogTitle: "Share invoice",
  });
  return { ok: true, method: "capacitor" };
}

async function shareWeb(blob, filename) {
  const file = new File([blob], filename, { type: "application/pdf" });
  if (navigator.canShare && navigator.canShare({ files: [file] }) && navigator.share) {
    await navigator.share({ files: [file], title: filename });
    return { ok: true, method: "web-share" };
  }
  const url = URL.createObjectURL(blob);
  window.open(url, "_blank", "noopener,noreferrer");
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  return { ok: true, method: "open" };
}

export async function exportInvoicePdf(blob, invoice) {
  const filename = invoicePdfFilename(invoice);
  if (isNativeApp()) {
    try {
      return await shareNative(blob, filename);
    } catch (err) {
      console.warn("Native invoice share failed, falling back", err);
    }
  }
  if (isAppleMobile()) {
    try {
      return await shareWeb(blob, filename);
    } catch (err) {
      if (err?.name === "AbortError") return { ok: false, cancelled: true };
    }
  }
  downloadBlob(blob, filename);
  return { ok: true, method: "download" };
}
