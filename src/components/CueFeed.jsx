import { useEffect, useMemo, useState } from "react";
import { BRAND_ACCENT, BRAND_ACCENT_SOFT, BRAND_FONT, BRAND_RADIUS, LIGHT_THEME } from "../brand";
import { cueInboxRequest } from "../cueInboxApi";

const C = LIGHT_THEME;

const KIND_LABEL = {
  lead_followup: "New inquiry",
  lead_nudge: "Quiet lead",
  invoice_reminder: "Past due",
  gig_reminder: "Gig reminder",
  meeting_reminder: "Meeting reminder",
  rental_reminder: "Rental reminder",
  crew_timeoff: "Crew time off",
  crew_declined: "Crew declined",
  crew_unconfirmed: "Crew unconfirmed",
  crew_pickup: "Crew pickup",
  crew_swap: "Crew swap",
};

const btn = (variant) => ({
  fontFamily: BRAND_FONT,
  cursor: "pointer",
  border: variant === "primary" ? "none" : `1px solid ${C.border}`,
  borderRadius: BRAND_RADIUS.pill,
  fontWeight: 700,
  fontSize: 13,
  padding: "10px 16px",
  minHeight: 44,
  background: variant === "primary" ? BRAND_ACCENT : variant === "danger" ? C.surfaceAlt : C.surfaceAlt,
  color: variant === "primary" ? "#fff" : variant === "danger" ? C.red : C.text,
});

function BriefCard({ brief }) {
  if (!brief?.text) return null;
  const summary = brief.summary || {};
  return (
    <div
      style={{
        background: C.surface,
        border: `1px solid ${C.border}`,
        borderRadius: BRAND_RADIUS.card,
        padding: 18,
        marginBottom: 16,
        boxShadow: "0 1px 3px rgba(22,22,26,0.04)",
      }}
    >
      <div style={{ fontSize: 11, fontWeight: 800, letterSpacing: "0.12em", textTransform: "uppercase", color: BRAND_ACCENT, marginBottom: 6 }}>
        Morning brief
      </div>
      <div style={{ fontSize: 20, fontWeight: 800, letterSpacing: "-0.03em", color: C.text, marginBottom: 8 }}>
        {brief.subject || "Today with Cue"}
      </div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 12 }}>
        {[
          [`${summary.events || 0} ${(summary.events || 0) === 1 ? "gig" : "gigs"}`, summary.events],
          [`${summary.meetings || 0} ${(summary.meetings || 0) === 1 ? "meeting" : "meetings"}`, summary.meetings],
          [`${summary.dueInvoices || 0} due`, summary.dueInvoices],
          [`${summary.draftedEmails || 0} ${(summary.draftedEmails || 0) === 1 ? "draft" : "drafts"}`, summary.draftedEmails],
        ].map(([label]) => (
          <span
            key={label}
            style={{
              fontSize: 12,
              fontWeight: 700,
              color: C.text,
              background: BRAND_ACCENT_SOFT,
              borderRadius: BRAND_RADIUS.pill,
              padding: "6px 10px",
            }}
          >
            {label}
          </span>
        ))}
      </div>
      <pre
        style={{
          margin: 0,
          whiteSpace: "pre-wrap",
          fontFamily: BRAND_FONT,
          fontSize: 14,
          lineHeight: 1.55,
          color: C.text,
        }}
      >
        {brief.text}
      </pre>
    </div>
  );
}

function SuggestionCard({ item, busy, onApprove, onDismiss, onSaveEdit }) {
  const [editing, setEditing] = useState(false);
  const [subject, setSubject] = useState(item.draftSubject || "");
  const [body, setBody] = useState(item.draftBody || "");
  const [note, setNote] = useState("");

  useEffect(() => {
    setSubject(item.draftSubject || "");
    setBody(item.draftBody || "");
  }, [item.draftSubject, item.draftBody]);

  return (
    <div
      style={{
        background: C.surface,
        border: `1px solid ${C.border}`,
        borderRadius: BRAND_RADIUS.card,
        padding: 18,
        marginBottom: 12,
      }}
    >
      <div style={{ display: "flex", justifyContent: "space-between", gap: 8, marginBottom: 8, flexWrap: "wrap" }}>
        <span
          style={{
            fontSize: 11,
            fontWeight: 800,
            letterSpacing: "0.08em",
            textTransform: "uppercase",
            color: BRAND_ACCENT,
            background: BRAND_ACCENT_SOFT,
            borderRadius: BRAND_RADIUS.pill,
            padding: "4px 10px",
          }}
        >
          {KIND_LABEL[item.kind] || "Cue"}
        </span>
        {item.recipientEmail ? (
          <span style={{ fontSize: 12, color: C.muted }}>{item.recipientEmail}</span>
        ) : (
          <span style={{ fontSize: 12, color: C.muted }}>Owner reminder</span>
        )}
      </div>
      <div style={{ fontSize: 17, fontWeight: 800, color: C.text, marginBottom: 6 }}>{item.title}</div>
      <div style={{ fontSize: 14, color: C.muted, lineHeight: 1.5, marginBottom: 12 }}>{item.prompt}</div>

      {item.kind === "crew_timeoff" && (
        <input
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="Optional note for approve or deny"
          style={{
            width: "100%",
            boxSizing: "border-box",
            marginBottom: 12,
            border: `1px solid ${C.border}`,
            borderRadius: 12,
            padding: "10px 12px",
            fontFamily: BRAND_FONT,
            fontSize: 14,
          }}
        />
      )}

      {item.sendsClientEmail && (
        <div style={{ background: C.surfaceAlt, border: `1px solid ${C.border}`, borderRadius: 14, padding: 12, marginBottom: 12 }}>
          {editing ? (
            <>
              <label style={{ fontSize: 11, fontWeight: 700, color: C.muted, display: "block", marginBottom: 6 }}>Subject</label>
              <input
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                style={{
                  width: "100%",
                  boxSizing: "border-box",
                  marginBottom: 10,
                  border: `1px solid ${C.border}`,
                  borderRadius: 12,
                  padding: "10px 12px",
                  fontFamily: BRAND_FONT,
                  fontSize: 14,
                }}
              />
              <label style={{ fontSize: 11, fontWeight: 700, color: C.muted, display: "block", marginBottom: 6 }}>Email</label>
              <textarea
                value={body}
                onChange={(e) => setBody(e.target.value)}
                rows={8}
                style={{
                  width: "100%",
                  boxSizing: "border-box",
                  border: `1px solid ${C.border}`,
                  borderRadius: 12,
                  padding: "10px 12px",
                  fontFamily: BRAND_FONT,
                  fontSize: 14,
                  resize: "vertical",
                }}
              />
            </>
          ) : (
            <>
              <div style={{ fontSize: 13, fontWeight: 700, color: C.text, marginBottom: 6 }}>{item.draftSubject}</div>
              <div style={{ fontSize: 13, color: C.muted, whiteSpace: "pre-wrap", lineHeight: 1.5 }}>{item.draftBody}</div>
            </>
          )}
        </div>
      )}

      <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
        <button
          type="button"
          disabled={busy}
          onClick={() => onApprove(item, editing ? { subject, body } : (item.kind === "crew_timeoff" ? { note } : null))}
          style={btn("primary")}
        >
          {item.sendsClientEmail ? "Approve & send" : item.kind === "crew_timeoff" ? "Approve time off" : "Approve"}
        </button>
        {item.sendsClientEmail && (
          <button
            type="button"
            disabled={busy}
            onClick={async () => {
              if (editing) {
                await onSaveEdit(item, { subject, body });
                setEditing(false);
              } else {
                setEditing(true);
              }
            }}
            style={btn("ghost")}
          >
            {editing ? "Save edit" : "Edit"}
          </button>
        )}
        <button type="button" disabled={busy} onClick={() => onDismiss(item, item.kind === "crew_timeoff" ? { note } : null)} style={btn("danger")}>
          {item.kind === "crew_timeoff" ? "Deny" : "Dismiss"}
        </button>
      </div>
      {item.sendsClientEmail && (
        <div style={{ fontSize: 12, color: C.muted, marginTop: 10 }}>
          Nothing is sent until you tap Approve & send.
        </div>
      )}
    </div>
  );
}

function CueOptOutReply({ onDone, onError }) {
  const [email, setEmail] = useState("");
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  return (
    <div style={{ background: C.surface, border: `1px solid ${C.border}`, borderRadius: BRAND_RADIUS.card, padding: 16, marginTop: 18 }}>
      <div style={{ fontWeight: 800, fontSize: 14, marginBottom: 6 }}>Record a STOP or unsubscribe reply</div>
      <div style={{ fontSize: 12, color: C.muted, marginBottom: 10, lineHeight: 1.45 }}>
        If a contact replies STOP or unsubscribe, paste it here. CuePoint will stop emailing them.
      </div>
      <input value={email} onChange={(e) => setEmail(e.target.value)} type="email" placeholder="Contact email" style={{ width: "100%", boxSizing: "border-box", marginBottom: 8, border: `1px solid ${C.border}`, borderRadius: 10, padding: "10px 12px", fontFamily: BRAND_FONT }} />
      <textarea value={body} onChange={(e) => setBody(e.target.value)} rows={2} placeholder="STOP or unsubscribe" style={{ width: "100%", boxSizing: "border-box", marginBottom: 8, border: `1px solid ${C.border}`, borderRadius: 10, padding: "10px 12px", fontFamily: BRAND_FONT, resize: "vertical" }} />
      {note ? <div style={{ fontSize: 12, fontWeight: 700, color: "#15803D", marginBottom: 8 }}>{note}</div> : null}
      <button
        type="button"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setNote("");
          try {
            const data = await cueInboxRequest({ cueAction: "ingestReply", fromEmail: email, body });
            setNote(data.note || "Contact opted out.");
            setEmail("");
            setBody("");
            onDone?.();
          } catch (err) {
            onError?.(err.message || "Could not save that opt-out");
          } finally {
            setBusy(false);
          }
        }}
        style={btn("primary")}
      >
        {busy ? "Saving…" : "Mark opted out"}
      </button>
    </div>
  );
}

export default function CueFeed() {
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState("");
  const [error, setError] = useState("");
  const [brief, setBrief] = useState(null);
  const [suggestions, setSuggestions] = useState([]);
  const [toast, setToast] = useState("");

  const pendingCount = suggestions.length;

  const load = async (generate = true, { silent = false } = {}) => {
    if (!silent) setLoading(true);
    setError("");
    try {
      const data = await cueInboxRequest({ cueAction: generate ? "generate" : "list" });
      setBrief(data.brief || null);
      setSuggestions(Array.isArray(data.suggestions) ? data.suggestions : []);
    } catch (err) {
      setError(err.message || "Could not load Cue");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load(true);
  }, []);

  const flash = (msg) => {
    setToast(msg);
    setTimeout(() => setToast(""), 2200);
  };

  const onApprove = async (item, edited) => {
    setBusyId(item.id);
    try {
      await cueInboxRequest({
        cueAction: "approve",
        id: item.id,
        ...(edited || {}),
      });
      flash(item.sendsClientEmail ? "Email sent" : item.kind === "crew_timeoff" ? "Time off approved" : "Reminder kept");
      await load(false, { silent: true });
    } catch (err) {
      setError(err.message || "Could not approve");
    } finally {
      setBusyId("");
    }
  };

  const onDismiss = async (item, extra) => {
    setBusyId(item.id);
    try {
      await cueInboxRequest({ cueAction: "dismiss", id: item.id, ...(extra || {}) });
      flash(item.kind === "crew_timeoff" ? "Time off denied" : "Dismissed");
      await load(false, { silent: true });
    } catch (err) {
      setError(err.message || "Could not dismiss");
    } finally {
      setBusyId("");
    }
  };

  const onSaveEdit = async (item, edited) => {
    setBusyId(item.id);
    try {
      await cueInboxRequest({ cueAction: "edit", id: item.id, ...edited });
      flash("Draft saved");
      await load(false, { silent: true });
    } catch (err) {
      setError(err.message || "Could not save edit");
    } finally {
      setBusyId("");
    }
  };

  const empty = useMemo(() => !loading && !suggestions.length, [loading, suggestions.length]);

  return (
    <div style={{ maxWidth: 720, margin: "0 auto", fontFamily: BRAND_FONT }}>
      <div style={{ marginBottom: 18 }}>
        <div style={{ fontSize: 32, fontWeight: 800, letterSpacing: "-0.03em", color: C.text, marginBottom: 4 }}>Cue</div>
        <div style={{ fontSize: 14, color: C.muted }}>
          Suggestions from your leads, invoices, and calendar. Client emails wait for your tap.
        </div>
      </div>

      {toast && (
        <div style={{ background: "#E8F8EF", color: "#15803D", borderRadius: 12, padding: "10px 14px", marginBottom: 12, fontWeight: 700, fontSize: 13 }}>
          {toast}
        </div>
      )}
      {error && (
        <div style={{ background: "#FEF2F2", color: "#B91C1C", borderRadius: 12, padding: "10px 14px", marginBottom: 12, fontSize: 13 }}>
          {error}
        </div>
      )}

      {loading ? (
        <div style={{ color: C.muted, fontSize: 14 }}>Looking through today's work…</div>
      ) : (
        <>
          <BriefCard brief={brief} />
          {empty ? (
            <div
              style={{
                background: C.surface,
                border: `1px solid ${C.border}`,
                borderRadius: BRAND_RADIUS.card,
                padding: 22,
              }}
            >
              <div style={{ fontWeight: 800, fontSize: 16, marginBottom: 6 }}>You're caught up</div>
              <div style={{ fontSize: 14, color: C.muted }}>Cue will put new follow-ups, reminders, and drafts here.</div>
            </div>
          ) : (
            suggestions.map((item) => (
              <SuggestionCard
                key={item.id}
                item={item}
                busy={busyId === item.id}
                onApprove={onApprove}
                onDismiss={onDismiss}
                onSaveEdit={onSaveEdit}
              />
            ))
          )}
          {pendingCount > 0 && (
            <div style={{ fontSize: 12, color: C.muted, marginTop: 8 }}>{pendingCount} waiting for you</div>
          )}
          <CueOptOutReply onDone={() => load(false, { silent: true })} onError={setError} />
        </>
      )}
    </div>
  );
}

export function CueDashboardCard({ setSection }) {
  const [count, setCount] = useState(null);

  useEffect(() => {
    let cancelled = false;
    cueInboxRequest({ cueAction: "count" })
      .then((data) => {
        if (!cancelled) setCount(Number(data.pending) || 0);
      })
      .catch(() => {
        if (!cancelled) setCount(null);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <button
      type="button"
      onClick={() => setSection?.("cue")}
      style={{
        width: "100%",
        textAlign: "left",
        cursor: "pointer",
        background: C.surface,
        border: `1px solid ${C.border}`,
        borderRadius: BRAND_RADIUS.card,
        padding: "14px 16px",
        marginBottom: 16,
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        gap: 12,
        fontFamily: BRAND_FONT,
      }}
    >
      <div>
        <div style={{ fontSize: 11, fontWeight: 800, letterSpacing: "0.12em", textTransform: "uppercase", color: BRAND_ACCENT, marginBottom: 4 }}>
          Cue
        </div>
        <div style={{ fontSize: 15, fontWeight: 800, color: C.text }}>
          {count == null ? "Open your assistant inbox" : count === 0 ? "No suggestions waiting" : `${count} suggestion${count === 1 ? "" : "s"} waiting`}
        </div>
        <div style={{ fontSize: 12, color: C.muted, marginTop: 2 }}>Approve, edit, or dismiss. Nothing sends without you.</div>
      </div>
      <span
        style={{
          minWidth: 28,
          height: 28,
          borderRadius: 999,
          background: count ? BRAND_ACCENT : BRAND_ACCENT_SOFT,
          color: count ? "#fff" : BRAND_ACCENT,
          display: "inline-flex",
          alignItems: "center",
          justifyContent: "center",
          fontSize: 12,
          fontWeight: 800,
          padding: "0 8px",
        }}
      >
        {count == null ? "→" : count}
      </span>
    </button>
  );
}
