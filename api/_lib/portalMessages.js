/** Client-safe portal message helpers. No extra Vercel function. */

const PORTAL_MESSAGE_MAX_LEN = 2000;
const PORTAL_MESSAGE_THREAD_CAP = 200;
const PORTAL_MESSAGE_SENDERS = new Set(["client", "owner"]);

function sanitizePortalMessageText(raw) {
  const text = String(raw == null ? "" : raw)
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
    .trim();
  if (!text) return { ok: false, error: "Message cannot be empty" };
  if (text.length > PORTAL_MESSAGE_MAX_LEN) {
    return { ok: false, error: `Message must be ${PORTAL_MESSAGE_MAX_LEN} characters or fewer` };
  }
  return { ok: true, value: text };
}

function publicPortalMessage(msg) {
  if (!msg || typeof msg !== "object") return null;
  const text = String(msg.text || "").trim();
  if (!text) return null;
  const sender = PORTAL_MESSAGE_SENDERS.has(msg.sender) ? msg.sender : (msg.from === "client" ? "client" : "owner");
  return {
    id: msg.id != null && msg.id !== "" ? String(msg.id) : "",
    sender,
    text: text.slice(0, PORTAL_MESSAGE_MAX_LEN),
    createdAt: msg.createdAt || msg.at || "",
  };
}

function publicPortalMessages(list) {
  return (Array.isArray(list) ? list : []).map(publicPortalMessage).filter((row) => row && row.id);
}

function appendPortalMessage(list, { sender, text, now = new Date() } = {}) {
  const check = sanitizePortalMessageText(text);
  if (!check.ok) return check;
  if (!PORTAL_MESSAGE_SENDERS.has(sender)) {
    return { ok: false, error: "Invalid sender" };
  }
  const createdAt = now.toISOString();
  const message = {
    id: `pm_${now.getTime()}_${Math.random().toString(36).slice(2, 8)}`,
    sender,
    text: check.value,
    createdAt,
  };
  const next = [...(Array.isArray(list) ? list : []), message];
  return {
    ok: true,
    message,
    messages: next.length > PORTAL_MESSAGE_THREAD_CAP ? next.slice(-PORTAL_MESSAGE_THREAD_CAP) : next,
  };
}

module.exports = {
  PORTAL_MESSAGE_MAX_LEN,
  PORTAL_MESSAGE_THREAD_CAP,
  sanitizePortalMessageText,
  publicPortalMessage,
  publicPortalMessages,
  appendPortalMessage,
};
