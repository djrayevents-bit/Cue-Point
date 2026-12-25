/** Owner/client helpers for portal message threads stored on events and rentals. */

export const PORTAL_MESSAGE_MAX_LEN = 2000;

export function portalMessageList(record) {
  return Array.isArray(record?.portalMessages) ? record.portalMessages : [];
}

export function unreadClientPortalMessages(record) {
  const seenAt = record?.portalMessagesSeenAt ? Date.parse(record.portalMessagesSeenAt) : 0;
  return portalMessageList(record).filter((msg) => {
    if (!msg || msg.sender !== "client") return false;
    const at = Date.parse(msg.createdAt || msg.at || "");
    if (!Number.isFinite(at)) return true;
    return !seenAt || at > seenAt;
  });
}

export function unreadClientPortalCount(record) {
  return unreadClientPortalMessages(record).length;
}

export function appendOwnerPortalMessage(record, text, now = new Date()) {
  const cleaned = String(text || "").trim().slice(0, PORTAL_MESSAGE_MAX_LEN);
  if (!cleaned) return record;
  const message = {
    id: `pm_${now.getTime()}_${Math.random().toString(36).slice(2, 8)}`,
    sender: "owner",
    text: cleaned,
    createdAt: now.toISOString(),
  };
  return {
    ...record,
    portalMessages: [...portalMessageList(record), message],
    portalMessagesSeenAt: now.toISOString(),
  };
}

export function markPortalMessagesSeen(record, now = new Date()) {
  if (!record) return record;
  return { ...record, portalMessagesSeenAt: now.toISOString() };
}
