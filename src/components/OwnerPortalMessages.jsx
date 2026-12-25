import { useEffect, useMemo, useState } from "react";
import {
  appendOwnerPortalMessage,
  markPortalMessagesSeen,
  portalMessageList,
  unreadClientPortalCount,
} from "../portalMessages";

const fmt = (iso) => {
  try {
    return new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  } catch {
    return "";
  }
};

export function OwnerPortalMessages({ record, clientLabel = "Client", onSave, C }) {
  const [draft, setDraft] = useState("");
  const messages = portalMessageList(record);
  const unread = unreadClientPortalCount(record);

  useEffect(() => {
    if (!record || !unread) return;
    onSave?.(markPortalMessagesSeen(record));
  }, [record?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const send = () => {
    const text = String(draft || "").trim();
    if (!text || !record) return;
    onSave?.(appendOwnerPortalMessage(record, text));
    setDraft("");
  };

  return (
    <div style={{ background: C.surface, border: `1px solid ${C.border}`, borderRadius: 16, overflow: "hidden" }}>
      <div style={{ padding: "14px 16px", borderBottom: `1px solid ${C.border}`, display: "flex", justifyContent: "space-between", gap: 12, alignItems: "center" }}>
        <div>
          <div style={{ fontWeight: 800, fontSize: 15 }}>Portal messages</div>
          <div style={{ fontSize: 12, color: C.muted, marginTop: 2 }}>
            {clientLabel} can write from the client portal. Replies show up the next time they open the link.
          </div>
        </div>
        {unread > 0 && (
          <span style={{ background: "#FEE2E2", color: "#B91C1C", borderRadius: 999, padding: "4px 10px", fontSize: 12, fontWeight: 800 }}>
            {unread} new
          </span>
        )}
      </div>
      <div style={{ padding: 16, display: "flex", flexDirection: "column", gap: 12, minHeight: 220, background: C.bg || "#F7F7F9" }}>
        {messages.length === 0 ? (
          <div style={{ color: C.muted, fontSize: 13 }}>No portal messages yet.</div>
        ) : messages.map((msg) => {
          const mine = msg.sender === "owner";
          return (
            <div key={msg.id} style={{ alignSelf: mine ? "flex-end" : "flex-start", maxWidth: "82%" }}>
              <div style={{
                background: mine ? C.accent : C.surface,
                color: mine ? "#fff" : C.text,
                border: mine ? "none" : `1px solid ${C.border}`,
                borderRadius: mine ? "16px 16px 4px 16px" : "16px 16px 16px 4px",
                padding: "10px 12px",
                fontSize: 14,
                lineHeight: 1.45,
                whiteSpace: "pre-wrap",
              }}>{msg.text}</div>
              <div style={{ fontSize: 11, color: C.muted, marginTop: 4, textAlign: mine ? "right" : "left" }}>
                {mine ? "You" : clientLabel} · {fmt(msg.createdAt || msg.at)}
              </div>
            </div>
          );
        })}
      </div>
      <div style={{ padding: 12, borderTop: `1px solid ${C.border}`, display: "flex", gap: 8 }}>
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value.slice(0, 2000))}
          onKeyDown={(e) => { if (e.key === "Enter") send(); }}
          placeholder={`Reply to ${clientLabel}…`}
          style={{
            flex: 1, background: C.surfaceAlt, border: `1px solid ${C.border}`, borderRadius: 12,
            padding: "10px 12px", fontSize: 14, fontFamily: "inherit", outline: "none", color: C.text,
          }}
        />
        <button type="button" onClick={send} style={{
          border: "none", borderRadius: 12, padding: "10px 14px", background: C.accent, color: "#fff",
          fontWeight: 800, cursor: "pointer", fontFamily: "inherit",
        }}>Send</button>
      </div>
    </div>
  );
}

export function PortalMessageInbox({ records, kind = "event", onOpen, C }) {
  const rows = useMemo(() => (records || [])
    .map((record) => ({ record, unread: unreadClientPortalCount(record) }))
    .filter((row) => row.unread > 0)
    .sort((a, b) => b.unread - a.unread), [records]);

  if (!rows.length) return null;
  return (
    <div style={{ background: C.surface, border: `1px solid ${C.border}`, borderRadius: 16, padding: 16, marginBottom: 20 }}>
      <div style={{ fontWeight: 800, fontSize: 14, marginBottom: 12 }}>Unread portal messages</div>
      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        {rows.map(({ record, unread }) => (
          <button
            key={`${kind}-${record.id}`}
            type="button"
            onClick={() => onOpen?.(record)}
            style={{
              display: "flex", justifyContent: "space-between", gap: 12, alignItems: "center",
              background: C.bg, border: `1px solid ${C.border}`, borderRadius: 10, padding: "10px 14px",
              cursor: "pointer", fontFamily: "inherit", textAlign: "left",
            }}
          >
            <div>
              <div style={{ fontWeight: 700, fontSize: 13, color: C.text }}>{record.name || record.eventName || record.client || "Client"}</div>
              <div style={{ fontSize: 12, color: C.muted }}>{record.client || ""}</div>
            </div>
            <span style={{ background: "#FEE2E2", color: "#B91C1C", borderRadius: 999, padding: "3px 8px", fontSize: 12, fontWeight: 800 }}>
              {unread} new
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}
