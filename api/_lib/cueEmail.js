/**
 * Cue client + owner email HTML. All interpolated values are escaped.
 */

const { escHtml, textToEmailHtml } = require("./emailHtml");

function canSpamFooter({ brand, recipientEmail, ownerEmail }) {
  const biz = brand?.businessName || "DJ Ray Events";
  const address = brand?.address || "";
  const reply = brand?.email || ownerEmail || "";
  const lines = [
    `This message was sent by ${biz}${reply ? ` (${reply})` : ""}.`,
    address ? address : "",
    recipientEmail
      ? `You received this because you contacted ${biz} or have an open booking. Reply STOP or "unsubscribe" and we will not email you again.`
      : `This is an owner notice from CuePoint for ${biz}.`,
  ].filter(Boolean);
  return lines.join("\n");
}

function wrapClientEmailHtml({ bodyText, brand, recipientEmail, ownerEmail }) {
  const footer = canSpamFooter({ brand, recipientEmail, ownerEmail });
  const color = /^#[0-9A-Fa-f]{6}$/.test(String(brand?.brandColor || ""))
    ? brand.brandColor
    : "#6C4DF6";
  const biz = escHtml(brand?.businessName || "DJ Ray Events");
  return (
    `<div style="font-family:system-ui,-apple-system,sans-serif;max-width:560px;margin:0 auto;color:#16161A">` +
    `<div style="height:4px;background:${escHtml(color)};border-radius:4px;margin-bottom:18px"></div>` +
    `<div style="font-size:13px;font-weight:800;letter-spacing:0.08em;text-transform:uppercase;color:${escHtml(color)};margin-bottom:14px">${biz}</div>` +
    textToEmailHtml(bodyText) +
    `<hr style="border:none;border-top:1px solid #E6E6EE;margin:22px 0 12px" />` +
    `<div style="font-size:12px;line-height:1.55;color:#6B6B76;white-space:pre-wrap">${escHtml(footer)}</div>` +
    `</div>`
  );
}

function wrapOwnerEmailHtml({ title, bodyText }) {
  return (
    `<div style="font-family:system-ui,-apple-system,sans-serif;max-width:560px;margin:0 auto;color:#16161A">` +
    `<div style="font-size:12px;font-weight:800;letter-spacing:0.12em;text-transform:uppercase;color:#6C4DF6;margin-bottom:8px">Cue</div>` +
    `<h1 style="font-size:22px;margin:0 0 14px">${escHtml(title || "Cue")}</h1>` +
    textToEmailHtml(bodyText) +
    `<p style="font-size:12px;color:#6B6B76;margin-top:20px">Open CuePoint → Cue to approve, edit, or dismiss drafts. Nothing is sent to a client until you tap Approve.</p>` +
    `</div>`
  );
}

function sanitizeDraftSubject(s) {
  return String(s || "")
    .replace(/[\r\n]+/g, " ")
    .trim()
    .slice(0, 200);
}

function sanitizeDraftBody(s) {
  return String(s || "").replace(/\u0000/g, "").trim().slice(0, 8000);
}

function isValidEmail(s) {
  const e = String(s || "").trim();
  return e.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);
}

module.exports = {
  canSpamFooter,
  wrapClientEmailHtml,
  wrapOwnerEmailHtml,
  sanitizeDraftSubject,
  sanitizeDraftBody,
  isValidEmail,
};
