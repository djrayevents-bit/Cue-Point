/** Shared on-device PDF helpers. pdf-lib loads only when a PDF is requested. */

export const PAGE_W = 612;
export const PAGE_H = 792;
export const MARGIN = 48;
export const HAIR = { r: 0.83, g: 0.83, b: 0.85 };
export const FOOTER_RESERVE = 28;

export function hexRgb(hex) {
  const h = String(hex || "#6C4DF6").replace("#", "");
  const n = h.length === 3 ? h.split("").map((c) => c + c).join("") : h.padEnd(6, "0").slice(0, 6);
  return {
    r: (parseInt(n.slice(0, 2), 16) || 0) / 255,
    g: (parseInt(n.slice(2, 4), 16) || 0) / 255,
    b: (parseInt(n.slice(4, 6), 16) || 0) / 255,
  };
}

export async function loadPdfLib() {
  return import("pdf-lib");
}

export function winAnsi(text) {
  return String(text || "")
    .replace(/[−–—]/g, "-")
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/[^\x00-\xFF]/g, "");
}

export function wrapText(text, font, size, maxWidth) {
  const paragraphs = String(text || "").split(/\n/);
  const lines = [];
  for (const paragraph of paragraphs) {
    const words = paragraph.split(/\s+/).filter(Boolean);
    if (!words.length) {
      lines.push("");
      continue;
    }
    let current = "";
    for (const word of words) {
      const safeWord = winAnsi(word) || word.replace(/[^\x00-\xFF]/g, "");
      const next = current ? `${current} ${safeWord}` : safeWord;
      if (font.widthOfTextAtSize(next, size) <= maxWidth) current = next;
      else {
        if (current) lines.push(current);
        if (font.widthOfTextAtSize(safeWord, size) <= maxWidth) {
          current = safeWord;
        } else {
          let chunk = "";
          for (const ch of safeWord) {
            const trial = chunk + ch;
            if (font.widthOfTextAtSize(trial, size) <= maxWidth) chunk = trial;
            else {
              if (chunk) lines.push(chunk);
              chunk = ch;
            }
          }
          current = chunk;
        }
      }
    }
    if (current) lines.push(current);
  }
  return lines.length ? lines : [""];
}

export async function embedImage(pdfDoc, src) {
  const raw = String(src || "");
  if (!raw.startsWith("data:image/")) return null;
  try {
    const comma = raw.indexOf(",");
    const meta = raw.slice(0, comma);
    const b64 = raw.slice(comma + 1);
    const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    if (/image\/png/i.test(meta)) return pdfDoc.embedPng(bytes);
    if (/image\/jpe?g/i.test(meta)) return pdfDoc.embedJpg(bytes);
  } catch {
    return null;
  }
  return null;
}

export function pdfBytesToBase64(bytes) {
  let bin = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(bin);
}

export function pdfBlobFromBytes(bytes) {
  return new Blob([bytes], { type: "application/pdf" });
}

export function safePdfFilename(name, fallback = "CuePoint") {
  const cleaned = String(name || fallback).replace(/[^\w.-]+/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "");
  const base = cleaned || fallback;
  return base.toLowerCase().endsWith(".pdf") ? base : `${base}.pdf`;
}

export function formatPdfDate(value) {
  if (!value) return "";
  const raw = String(value).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(raw)) {
    try {
      return new Date(`${raw.slice(0, 10)}T00:00:00`).toLocaleDateString("en-US", {
        month: "long", day: "numeric", year: "numeric",
      });
    } catch { /* fall through */ }
  }
  return raw;
}

export function businessDisplayName(profile = {}) {
  return profile.businessName || profile.documentBusinessName || profile.djName || "Business";
}

export function businessContactLine(profile = {}) {
  return [profile.documentAddress || profile.address, profile.phone, profile.email, profile.website]
    .filter(Boolean)
    .join("  |  ");
}

/**
 * Letter-size document with invoice-style header, wrapping, and page breaks.
 * Call finish() to stamp page numbers and save.
 */
export async function createPdfDocument({ profile = {}, pageNumbers = true } = {}) {
  const { PDFDocument, StandardFonts, rgb } = await loadPdfLib();
  const pdfDoc = await PDFDocument.create();
  const fonts = {
    serif: await pdfDoc.embedFont(StandardFonts.TimesRoman),
    serifBold: await pdfDoc.embedFont(StandardFonts.TimesRomanBold),
    sans: await pdfDoc.embedFont(StandardFonts.Helvetica),
    sansBold: await pdfDoc.embedFont(StandardFonts.HelveticaBold),
  };
  const accent = hexRgb(profile.brandColor);
  const colors = {
    ink: rgb(0.09, 0.09, 0.11),
    muted: rgb(0.44, 0.44, 0.48),
    hair: rgb(HAIR.r, HAIR.g, HAIR.b),
    accent: rgb(accent.r, accent.g, accent.b),
    white: rgb(1, 1, 1),
    draft: rgb(0.72, 0.18, 0.18),
  };

  let page = pdfDoc.addPage([PAGE_W, PAGE_H]);
  let y = PAGE_H - MARGIN;
  const bottom = MARGIN + (pageNumbers ? FOOTER_RESERVE : 0);

  const ctx = {
    pdfDoc,
    fonts,
    colors,
    profile,
    pageNumbers,
    get page() { return page; },
    get y() { return y; },
    set y(next) { y = next; },
    contentWidth: PAGE_W - MARGIN * 2,
    bottom,
  };

  ctx.draw = (text, x, yy, font, size, color = colors.ink) => {
    page.drawText(winAnsi(text), { x, y: yy, size, font, color });
  };

  ctx.newPage = () => {
    page = pdfDoc.addPage([PAGE_W, PAGE_H]);
    y = PAGE_H - MARGIN;
  };

  ctx.ensure = (need) => {
    if (y - need >= bottom) return;
    ctx.newPage();
  };

  ctx.hairline = (yy = y) => {
    page.drawLine({
      start: { x: MARGIN, y: yy },
      end: { x: PAGE_W - MARGIN, y: yy },
      thickness: 0.6,
      color: colors.hair,
    });
  };

  ctx.drawHeader = async ({ title, subtitle, copyLabel } = {}) => {
    const logo = await embedImage(pdfDoc, profile.logoPhoto);
    if (logo) {
      const h = 42;
      const w = Math.min(120, (logo.width / logo.height) * h);
      page.drawImage(logo, { x: (PAGE_W - w) / 2, y: y - h, width: w, height: h });
      y -= h + 12;
    }

    const bizName = businessDisplayName(profile);
    const nameW = fonts.serifBold.widthOfTextAtSize(winAnsi(bizName), 20);
    ctx.draw(bizName, (PAGE_W - nameW) / 2, y - 4, fonts.serifBold, 20);
    y -= 22;

    const contact = businessContactLine(profile);
    if (contact) {
      const lines = wrapText(contact, fonts.sans, 9, PAGE_W - MARGIN * 2);
      for (const line of lines) {
        const w = fonts.sans.widthOfTextAtSize(winAnsi(line), 9);
        ctx.draw(line, (PAGE_W - w) / 2, y, fonts.sans, 9, colors.muted);
        y -= 12;
      }
    }

    y -= 10;
    page.drawLine({ start: { x: MARGIN, y }, end: { x: PAGE_W - MARGIN, y }, thickness: 1.2, color: colors.ink });
    y -= 28;
    if (title) {
      const titleW = fonts.serifBold.widthOfTextAtSize(winAnsi(title), 18);
      ctx.draw(title, (PAGE_W - titleW) / 2, y, fonts.serifBold, 18);
      y -= 22;
    }
    if (subtitle) {
      const lines = wrapText(subtitle, fonts.sans, 10, PAGE_W - MARGIN * 2);
      for (const line of lines) {
        const w = fonts.sans.widthOfTextAtSize(winAnsi(line), 10);
        ctx.draw(line, (PAGE_W - w) / 2, y, fonts.sans, 10, colors.muted);
        y -= 13;
      }
      y -= 6;
    }
    if (copyLabel) {
      const w = fonts.sansBold.widthOfTextAtSize(winAnsi(copyLabel), 9);
      ctx.draw(copyLabel, (PAGE_W - w) / 2, y, fonts.sansBold, 9, colors.accent);
      y -= 18;
    } else {
      y -= 6;
    }
  };

  ctx.sectionTitle = (label, { size } = {}) => {
    const fontSize = size || 11;
    ctx.ensure(fontSize + 18);
    ctx.draw(String(label || "").toUpperCase(), MARGIN, y, fonts.serifBold, fontSize);
    y -= 8;
    ctx.hairline(y);
    y -= 16;
  };

  ctx.paragraph = (text, { font, size = 10, color, indent = 0, leading } = {}) => {
    const useFont = font || fonts.sans;
    const useColor = color || colors.ink;
    const lineH = leading || size + 3;
    const lines = wrapText(text, useFont, size, ctx.contentWidth - indent);
    for (const line of lines) {
      ctx.ensure(lineH);
      if (line) ctx.draw(line, MARGIN + indent, y, useFont, size, useColor);
      y -= lineH;
    }
  };

  ctx.keyValue = (label, value) => {
    if (value == null || value === "") return;
    const labelText = String(label || "");
    const valueLines = wrapText(String(value), fonts.sans, 10, ctx.contentWidth - 130);
    const blockH = Math.max(14, valueLines.length * 13);
    ctx.ensure(blockH + 2);
    ctx.draw(labelText, MARGIN, y, fonts.sans, 10, colors.muted);
    valueLines.forEach((line, i) => ctx.draw(line, MARGIN + 130, y - i * 13, fonts.sans, 10));
    y -= blockH + 2;
  };

  ctx.bullet = (text, { indent = 12 } = {}) => {
    const lines = wrapText(text, fonts.sans, 10, ctx.contentWidth - indent - 10);
    lines.forEach((line, i) => {
      ctx.ensure(13);
      if (i === 0) ctx.draw("-", MARGIN + indent, y, fonts.sans, 10, colors.muted);
      ctx.draw(line, MARGIN + indent + 10, y, fonts.sans, 10);
      y -= 13;
    });
  };

  ctx.spacer = (n = 10) => {
    y -= n;
  };

  ctx.stampPageNumbers = () => {
    if (!pageNumbers) return;
    const pages = pdfDoc.getPages();
    const total = pages.length;
    pages.forEach((p, i) => {
      const label = `Page ${i + 1} of ${total}`;
      const w = fonts.sans.widthOfTextAtSize(label, 8);
      p.drawText(label, {
        x: (PAGE_W - w) / 2,
        y: 28,
        size: 8,
        font: fonts.sans,
        color: colors.muted,
      });
    });
  };

  ctx.finish = async () => {
    ctx.stampPageNumbers();
    return pdfDoc.save();
  };

  return ctx;
}
