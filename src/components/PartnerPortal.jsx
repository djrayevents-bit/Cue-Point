import { useEffect, useMemo, useState } from "react";
import CuePointLogo from "./CuePointLogo";
import { BRAND_ACCENT, BRAND_ACCENT_SOFT, BRAND_FONT, BRAND_GRADIENT, BRAND_INK, LIGHT_THEME } from "../brand";
import { FormConsent, PublicLegalFooter, useDocumentTitle } from "./PublicLegal";
import {
  DEFAULT_PARTNER_SHARE,
  ownerWaitingCount,
  partnerSharePreview,
  partnerStatusLabel,
  partnerStatusTone,
  partnerWaitingCount,
} from "../partnerAccess";
import {
  acceptPartnerSubmission,
  addAllowlistedPartner,
  decidePartnerRequest,
  listAllowlistedPartners,
  listPartnerRequests,
  notifyPartnerDesk,
  sendOwnerEventForApproval,
  submitPartnerEvent,
  subscribePartnerRequests,
} from "../partnerEventsApi";

const C = LIGHT_THEME;

const fieldStyle = {
  width: "100%",
  boxSizing: "border-box",
  border: `1px solid ${C.border}`,
  borderRadius: 14,
  padding: "12px 14px",
  fontSize: 15,
  fontFamily: BRAND_FONT,
  color: BRAND_INK,
  background: "#fff",
};

const labelStyle = {
  display: "block",
  fontSize: 11,
  fontWeight: 800,
  letterSpacing: "0.14em",
  textTransform: "uppercase",
  color: C.muted,
  marginBottom: 6,
};

const EVENT_TYPES = ["Wedding", "Corporate", "Birthday", "Quinceañera", "Private Party", "School Event", "Rental", "Production", "Other"];

function useNarrow(breakpoint = 640) {
  const read = () => (typeof window !== "undefined" ? window.innerWidth <= breakpoint : false);
  const [narrow, setNarrow] = useState(read);
  useEffect(() => {
    if (typeof window === "undefined") return undefined;
    const onChange = () => setNarrow(read());
    onChange();
    window.addEventListener("resize", onChange);
    return () => window.removeEventListener("resize", onChange);
  }, [breakpoint]);
  return narrow;
}

export function PartnerSharePreview({ event, share, onShareChange }) {
  const preview = partnerSharePreview(event, share);
  if (!event || !preview) return null;
  const toggle = (key) => onShareChange?.({ ...share, [key]: !share?.[key] });
  const row = (label, value) => (
    <div style={{ display: "flex", justifyContent: "space-between", gap: 12, fontSize: 13, padding: "4px 0" }}>
      <span style={{ color: C.muted }}>{label}</span>
      <span style={{ fontWeight: 700, color: C.text, textAlign: "right" }}>{value || "Not shared"}</span>
    </div>
  );
  return (
    <div style={{ background: "#F8F7FC", border: `1px solid ${C.border}`, borderRadius: 14, padding: 12, display: "grid", gap: 8 }}>
      <div style={{ fontWeight: 800, fontSize: 13 }}>What the partner will see</div>
      {row("Event", preview.event_name)}
      {row("Client", preview.client_name)}
      {row("Date", preview.event_date)}
      {row("Venue", preview.venue)}
      {row("Client email", preview.client_email)}
      {row("Client phone", preview.client_phone)}
      {row("Internal notes", preview.notes)}
      <label style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 13, fontWeight: 600 }}>
        <input type="checkbox" checked={!!share?.shareClientEmail} onChange={() => toggle("shareClientEmail")} />
        Share client email
      </label>
      <label style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 13, fontWeight: 600 }}>
        <input type="checkbox" checked={!!share?.shareClientPhone} onChange={() => toggle("shareClientPhone")} />
        Share client phone
      </label>
      <label style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 13, fontWeight: 600 }}>
        <input type="checkbox" checked={!!share?.shareInternalNotes} onChange={() => toggle("shareInternalNotes")} />
        Share internal notes
      </label>
      <div style={{ fontSize: 12, color: C.muted, lineHeight: 1.45 }}>
        Email, phone, and internal notes stay hidden unless you tick them.
      </div>
    </div>
  );
}

function StatusPill({ status }) {
  const tone = partnerStatusTone(status);
  return (
    <span style={{
      display: "inline-flex", alignItems: "center", borderRadius: 999,
      padding: "4px 10px", fontSize: 12, fontWeight: 800,
      background: tone.bg, color: tone.color,
    }}>
      {partnerStatusLabel(status)}
    </span>
  );
}

function WaitingBanner({ count, text }) {
  if (!count) return null;
  return (
    <div style={{
      background: BRAND_ACCENT_SOFT, color: BRAND_ACCENT, borderRadius: 16,
      padding: "12px 14px", fontWeight: 800, fontSize: 14, marginBottom: 16,
    }}>
      {count} {text}
    </div>
  );
}

function RequestCard({ row, children }) {
  return (
    <div style={{
      background: "#fff", border: `1px solid ${C.border}`, borderRadius: 20,
      padding: 16, boxShadow: "0 8px 24px rgba(22,22,26,0.04)",
    }}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 10, alignItems: "flex-start", marginBottom: 8 }}>
        <div>
          <div style={{ fontWeight: 800, fontSize: 17, color: C.text }}>{row.event_name}</div>
          <div style={{ fontSize: 13, color: C.muted, marginTop: 3 }}>
            {[row.client_name, row.event_date, row.venue].filter(Boolean).join(" · ") || "Details pending"}
          </div>
        </div>
        <StatusPill status={row.status} />
      </div>
      <div style={{ display: "grid", gap: 4, fontSize: 13, color: C.text, marginBottom: 10 }}>
        {row.event_type ? <div><strong>Type:</strong> {row.event_type}</div> : null}
        {row.start_time || row.end_time ? <div><strong>Time:</strong> {[row.start_time, row.end_time].filter(Boolean).join(" – ")}</div> : null}
        {row.guest_count ? <div><strong>Guests:</strong> {row.guest_count}</div> : null}
        {row.client_email ? <div><strong>Client email:</strong> {row.client_email}</div> : null}
        {row.client_phone ? <div><strong>Client phone:</strong> {row.client_phone}</div> : null}
        {row.notes ? <div><strong>Notes:</strong> {row.notes}</div> : null}
        {row.owner_comment ? <div><strong>Owner note:</strong> {row.owner_comment}</div> : null}
        {row.partner_comment ? <div><strong>Partner comment:</strong> {row.partner_comment}</div> : null}
      </div>
      {children}
    </div>
  );
}

function PartnerSubmitForm({ onSubmit, busy }) {
  const narrow = useNarrow();
  const [consent, setConsent] = useState(false);
  const [form, setForm] = useState({
    event_name: "", client_name: "", client_email: "", client_phone: "",
    event_date: "", start_time: "", end_time: "", venue: "", event_type: "Wedding",
    guest_count: "", notes: "",
  });
  const set = (key) => (e) => setForm((prev) => ({ ...prev, [key]: e.target.value }));

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (!consent) return;
        onSubmit(form);
      }}
      style={{ display: "grid", gap: 12 }}
    >
      <div>
        <label htmlFor="partner-event-name" style={labelStyle}>Event name</label>
        <input id="partner-event-name" required value={form.event_name} onChange={set("event_name")} style={fieldStyle} placeholder="Smith wedding" />
      </div>
      <div style={{ display: "grid", gridTemplateColumns: narrow ? "1fr" : "1fr 1fr", gap: 10 }}>
        <div>
          <label htmlFor="partner-client-name" style={labelStyle}>Client</label>
          <input id="partner-client-name" required value={form.client_name} onChange={set("client_name")} style={fieldStyle} />
        </div>
        <div>
          <label htmlFor="partner-event-date" style={labelStyle}>Date</label>
          <input id="partner-event-date" required type="date" value={form.event_date} onChange={set("event_date")} style={fieldStyle} />
        </div>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: narrow ? "1fr" : "1fr 1fr", gap: 10 }}>
        <div>
          <label htmlFor="partner-client-email" style={labelStyle}>Client email</label>
          <input id="partner-client-email" type="email" value={form.client_email} onChange={set("client_email")} style={fieldStyle} />
        </div>
        <div>
          <label htmlFor="partner-client-phone" style={labelStyle}>Client phone</label>
          <input id="partner-client-phone" value={form.client_phone} onChange={set("client_phone")} style={fieldStyle} />
        </div>
      </div>
      <div>
        <label htmlFor="partner-venue" style={labelStyle}>Venue</label>
        <input id="partner-venue" value={form.venue} onChange={set("venue")} style={fieldStyle} placeholder="Venue name and city" />
      </div>
      <div style={{ display: "grid", gridTemplateColumns: narrow ? "1fr" : "1fr 1fr 1fr", gap: 10 }}>
        <div>
          <label htmlFor="partner-event-type" style={labelStyle}>Type</label>
          <select id="partner-event-type" value={form.event_type} onChange={set("event_type")} style={fieldStyle}>
            {EVENT_TYPES.map((t) => <option key={t}>{t}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="partner-start" style={labelStyle}>Start</label>
          <input id="partner-start" value={form.start_time} onChange={set("start_time")} style={fieldStyle} placeholder="4:00 PM" />
        </div>
        <div>
          <label htmlFor="partner-end" style={labelStyle}>End</label>
          <input id="partner-end" value={form.end_time} onChange={set("end_time")} style={fieldStyle} placeholder="10:00 PM" />
        </div>
      </div>
      <div>
        <label htmlFor="partner-guests" style={labelStyle}>Guest count</label>
        <input id="partner-guests" type="number" min="0" value={form.guest_count} onChange={set("guest_count")} style={fieldStyle} />
      </div>
      <div>
        <label htmlFor="partner-notes" style={labelStyle}>Notes</label>
        <textarea id="partner-notes" value={form.notes} onChange={set("notes")} rows={4} style={{ ...fieldStyle, resize: "vertical" }} />
      </div>
      <FormConsent id="partner-consent" checked={consent} onChange={setConsent} />
      <button
        type="submit"
        disabled={busy || !consent}
        style={{
          border: "none", borderRadius: 14, padding: "13px 16px", color: "#fff",
          background: BRAND_GRADIENT, fontWeight: 800, fontSize: 15, cursor: "pointer",
          fontFamily: BRAND_FONT,
        }}
      >
        {busy ? "Sending…" : "Send event to owner"}
      </button>
    </form>
  );
}

export function PartnerApp({ user, onSignOut }) {
  const [rows, setRows] = useState([]);
  const [tab, setTab] = useState("inbox");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [commentById, setCommentById] = useState({});
  const waiting = partnerWaitingCount(rows);
  useDocumentTitle("Partner desk — Cue-Point");

  const load = async () => {
    try {
      setRows(await listPartnerRequests());
      setError("");
    } catch (e) {
      setError(e.message || "Could not load partner events. Ask the owner to apply the partner SQL.");
    }
  };

  useEffect(() => {
    load();
    return subscribePartnerRequests(load);
  }, []);

  const decide = async (row, status) => {
    const comment = String(commentById[row.id] || "").trim();
    if (status === "changes_requested" && !comment) {
      setError("Add a comment before requesting changes.");
      return;
    }
    setBusy(true);
    try {
      await decidePartnerRequest(row.id, { status, comment });
      await notifyPartnerDesk({
        toOwner: true,
        subject: status === "approved"
          ? `[CuePoint] Partner approved — ${row.event_name}`
          : `[CuePoint] Partner requested changes — ${row.event_name}`,
        html: `<p>The partner marked <strong>${row.event_name}</strong> as ${partnerStatusLabel(status)}.</p>`,
      });
      await load();
    } catch (e) {
      setError(e.message || "Could not save that decision.");
    } finally {
      setBusy(false);
    }
  };

  const submit = async (form) => {
    setBusy(true);
    try {
      const created = await submitPartnerEvent(form);
      await notifyPartnerDesk({
        toOwner: true,
        subject: `[CuePoint] Partner submitted — ${created.event_name}`,
        html: `<p>A partner submitted <strong>${created.event_name}</strong> for you to review.</p>`,
      });
      setTab("inbox");
      await load();
    } catch (e) {
      setError(e.message || "Could not submit that event.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div style={{ minHeight: "100vh", background: C.bg, fontFamily: BRAND_FONT, color: C.text }}>
      <header style={{
        display: "flex", justifyContent: "space-between", alignItems: "center",
        padding: "16px 18px", background: "#fff", borderBottom: `1px solid ${C.border}`,
        position: "sticky", top: 0, zIndex: 5,
      }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <CuePointLogo size={28} />
          <div>
            <div style={{ fontWeight: 800 }}>Partner desk</div>
            <div style={{ fontSize: 12, color: C.muted }}>{user?.email || "Partner"}</div>
          </div>
        </div>
        <button type="button" onClick={onSignOut} style={{
          border: `1px solid ${C.border}`, background: "#fff", borderRadius: 12,
          padding: "8px 12px", fontWeight: 700, cursor: "pointer", fontFamily: BRAND_FONT,
        }}>Sign out</button>
      </header>

      <main style={{ maxWidth: 720, margin: "0 auto", padding: "18px 16px 40px" }}>
        <WaitingBanner count={waiting} text={waiting === 1 ? "event is waiting on your approval" : "events are waiting on your approval"} />
        {error ? <div style={{ color: "#B91C1C", marginBottom: 12, fontWeight: 700 }}>{error}</div> : null}

        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginBottom: 16 }}>
          {[
            { id: "inbox", label: waiting ? `Inbox (${waiting})` : "Inbox" },
            { id: "new", label: "Submit event" },
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              style={{
                border: "none", borderRadius: 14, padding: "12px 10px", fontWeight: 800,
                cursor: "pointer", fontFamily: BRAND_FONT,
                background: tab === item.id ? BRAND_ACCENT : "#fff",
                color: tab === item.id ? "#fff" : C.muted,
              }}
            >
              {item.label}
            </button>
          ))}
        </div>

        {tab === "new" ? (
          <div style={{ background: "#fff", borderRadius: 20, padding: 16, border: `1px solid ${C.border}` }}>
            <div style={{ fontWeight: 800, fontSize: 20, marginBottom: 6 }}>Submit an event</div>
            <p style={{ color: C.muted, fontSize: 14, marginTop: 0 }}>
              Send the client, date, venue, and notes. The owner handles contracts, money, and planning.
            </p>
            <PartnerSubmitForm onSubmit={submit} busy={busy} />
          </div>
        ) : (
          <div style={{ display: "grid", gap: 12 }}>
            {rows.length === 0 ? (
              <div style={{ background: "#fff", borderRadius: 20, padding: 20, color: C.muted }}>
                No events yet. Submit one, or wait for the owner to send an event for approval.
              </div>
            ) : rows.map((row) => (
              <RequestCard key={row.id} row={row}>
                {row.status === "pending_partner_approval" ? (
                  <div style={{ display: "grid", gap: 8 }}>
                    <textarea
                      value={commentById[row.id] || ""}
                      onChange={(e) => setCommentById((prev) => ({ ...prev, [row.id]: e.target.value }))}
                      placeholder="Comment required if you request changes"
                      rows={3}
                      style={{ ...fieldStyle, resize: "vertical" }}
                    />
                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                      <button type="button" disabled={busy} onClick={() => decide(row, "approved")} style={{
                        border: "none", borderRadius: 12, padding: "11px 12px", background: "#16A34A",
                        color: "#fff", fontWeight: 800, cursor: "pointer", fontFamily: BRAND_FONT,
                      }}>Approve</button>
                      <button type="button" disabled={busy || !(commentById[row.id] || "").trim()} onClick={() => decide(row, "changes_requested")} style={{
                        border: "none", borderRadius: 12, padding: "11px 12px", background: "#F59E0B",
                        color: "#fff", fontWeight: 800, cursor: "pointer", fontFamily: BRAND_FONT,
                      }}>Request changes</button>
                    </div>
                  </div>
                ) : null}
              </RequestCard>
            ))}
          </div>
        )}
        <PublicLegalFooter businessName="DJ Ray Events" extra="Partner desk" />
      </main>
    </div>
  );
}

export function OwnerPartnerDesk({ events, setEvents, setActiveBusinessId, onOpenEventDetail, onAcceptedEvent }) {
  const [rows, setRows] = useState([]);
  const [partners, setPartners] = useState([]);
  const [email, setEmail] = useState("");
  const [eventId, setEventId] = useState("");
  const [ownerComment, setOwnerComment] = useState("");
  const [partnerShare, setPartnerShare] = useState({ ...DEFAULT_PARTNER_SHARE });
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const [busy, setBusy] = useState(false);
  const waiting = ownerWaitingCount(rows);
  const eventOptions = useMemo(
    () => (events || []).slice().sort((a, b) => String(a.date || "").localeCompare(String(b.date || ""))),
    [events]
  );
  const partnerEmailFor = (row) => row?.partner_email || partners[0]?.email || "";

  const load = async () => {
    try {
      const [nextRows, nextPartners] = await Promise.all([
        listPartnerRequests(),
        listAllowlistedPartners().catch(() => []),
      ]);
      setRows(nextRows);
      setPartners(nextPartners);
      setError("");
    } catch (e) {
      setError(e.message || "Could not load the partner desk. Apply supabase/partner-access.sql first.");
    }
  };

  useEffect(() => {
    load();
    return subscribePartnerRequests(load);
  }, []);

  const addPartner = async (e) => {
    e.preventDefault();
    setBusy(true);
    setInfo("");
    try {
      await addAllowlistedPartner(email);
      setEmail("");
      setInfo("Partner email saved. They can sign in on the CuePoint login screen with that address.");
      await load();
    } catch (err) {
      setError(err.message || "Could not add that email.");
    } finally {
      setBusy(false);
    }
  };

  const sendForApproval = async (e) => {
    e.preventDefault();
    const ev = eventOptions.find((item) => String(item.id) === String(eventId));
    if (!ev) {
      setError("Pick an event to send.");
      return;
    }
    setBusy(true);
    try {
      const sent = await sendOwnerEventForApproval(ev, ownerComment, partnerShare);
      const toPartnerEmail = partnerEmailFor(sent);
      if (toPartnerEmail) {
        await notifyPartnerDesk({
          toPartnerEmail,
          subject: `[CuePoint] Please approve — ${sent.event_name}`,
          html: `<p>An event is waiting on your approval: <strong>${sent.event_name}</strong>.</p>`,
        });
      }
      setOwnerComment("");
      setInfo("Sent to the partner for approval.");
      await load();
    } catch (err) {
      setError(err.message || "Could not send that event.");
    } finally {
      setBusy(false);
    }
  };

  const accept = async (row) => {
    setBusy(true);
    try {
      const accepted = await acceptPartnerSubmission(row, setEvents);
      const toPartnerEmail = partnerEmailFor(accepted.request || row);
      if (toPartnerEmail) {
        await notifyPartnerDesk({
          toPartnerEmail,
          subject: `[CuePoint] Event received — ${row.event_name}`,
          html: `<p>The owner added <strong>${row.event_name}</strong> to the event list.</p>`,
        });
      }
      if (accepted.event?.businessId && typeof setActiveBusinessId === "function") {
        setActiveBusinessId(accepted.event.businessId);
      }
      setInfo("Added to Events. You can keep planning from there.");
      await load();
      if (typeof onAcceptedEvent === "function") onAcceptedEvent(accepted.event, row);
      if (accepted.event?.id && typeof onOpenEventDetail === "function") {
        onOpenEventDetail(accepted.event.id);
      }
    } catch (err) {
      setError(err.message || "Could not add that event.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <div style={{ marginBottom: 18 }}>
        <h2 style={{ fontSize: 32, fontWeight: 800, letterSpacing: "-0.03em", margin: "0 0 6px" }}>Partner desk</h2>
        <p style={{ color: C.muted, margin: 0, fontSize: 14 }}>
          Review partner submissions, send events for approval, and keep the partner login limited.
        </p>
      </div>

      <WaitingBanner count={waiting} text={waiting === 1 ? "item is waiting on you" : "items are waiting on you"} />
      {error ? <div style={{ color: "#B91C1C", fontWeight: 700, marginBottom: 12 }}>{error}</div> : null}
      {info ? <div style={{ color: "#15803D", fontWeight: 700, marginBottom: 12 }}>{info}</div> : null}

      <div style={{ display: "grid", gap: 16 }}>
        <section style={{ background: "#fff", border: `1px solid ${C.border}`, borderRadius: 20, padding: 16 }}>
          <div style={{ fontWeight: 800, marginBottom: 8 }}>Partner login</div>
          <p style={{ color: C.muted, fontSize: 13, marginTop: 0 }}>
            Public signup stays closed. Add the partner’s real email here after the SQL is applied. Do not invent an address.
          </p>
          {partners.length ? (
            <div style={{ fontSize: 14, marginBottom: 10 }}>
              Allowed: {partners.map((p) => `${p.email}${p.has_account ? "" : " (not signed in yet)"}`).join(", ")}
            </div>
          ) : (
            <div style={{ fontSize: 14, marginBottom: 10, color: C.muted }}>No partner email on the allowlist yet.</div>
          )}
          <form onSubmit={addPartner} style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <label htmlFor="partner-desk-email" style={{ ...labelStyle, width: "100%" }}>Partner email</label>
            <input
              id="partner-desk-email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="PARTNER_EMAIL_HERE"
              style={{ ...fieldStyle, flex: 1, minWidth: 220 }}
            />
            <button type="submit" disabled={busy} style={{
              border: "none", borderRadius: 14, padding: "12px 16px", background: BRAND_ACCENT,
              color: "#fff", fontWeight: 800, cursor: "pointer", fontFamily: BRAND_FONT,
            }}>Allow partner</button>
          </form>
        </section>

        <section style={{ background: "#fff", border: `1px solid ${C.border}`, borderRadius: 20, padding: 16 }}>
          <div style={{ fontWeight: 800, marginBottom: 8 }}>Send an event for approval</div>
          <form onSubmit={sendForApproval} style={{ display: "grid", gap: 10 }}>
            <label htmlFor="partner-desk-event" style={labelStyle}>Event</label>
            <select id="partner-desk-event" value={eventId} onChange={(e) => { setEventId(e.target.value); setPartnerShare({ ...DEFAULT_PARTNER_SHARE }); }} style={fieldStyle} required>
              <option value="">Choose an event</option>
              {eventOptions.map((ev) => (
                <option key={ev.id} value={ev.id}>
                  {[ev.name, ev.date, ev.client].filter(Boolean).join(" · ")}
                </option>
              ))}
            </select>
            {eventId ? (
              <PartnerSharePreview
                event={eventOptions.find((item) => String(item.id) === String(eventId))}
                share={partnerShare}
                onShareChange={setPartnerShare}
              />
            ) : null}
            <label htmlFor="partner-desk-note" style={labelStyle}>Note for the partner (optional)</label>
            <textarea
              id="partner-desk-note"
              value={ownerComment}
              onChange={(e) => setOwnerComment(e.target.value)}
              placeholder="Optional note for the partner"
              rows={3}
              style={{ ...fieldStyle, resize: "vertical" }}
            />
            <button type="submit" disabled={busy} style={{
              border: "none", borderRadius: 14, padding: "12px 16px", background: BRAND_GRADIENT,
              color: "#fff", fontWeight: 800, cursor: "pointer", fontFamily: BRAND_FONT,
            }}>Send for partner approval</button>
          </form>
        </section>

        <section style={{ display: "grid", gap: 12 }}>
          {rows.length === 0 ? (
            <div style={{ background: "#fff", borderRadius: 20, padding: 18, color: C.muted, border: `1px solid ${C.border}` }}>
              No partner activity yet.
            </div>
          ) : rows.map((row) => (
            <RequestCard key={row.id} row={row}>
              {row.source === "partner_submit" && row.status === "submitted" ? (
                <button type="button" disabled={busy} onClick={() => accept(row)} style={{
                  border: "none", borderRadius: 12, padding: "11px 12px", background: BRAND_ACCENT,
                  color: "#fff", fontWeight: 800, cursor: "pointer", fontFamily: BRAND_FONT,
                }}>Add to Events</button>
              ) : null}
              {row.source === "owner_request" && row.status === "changes_requested" && row.owner_event_id ? (
                <button type="button" disabled={busy} onClick={async () => {
                  const ev = eventOptions.find((item) => String(item.id) === String(row.owner_event_id));
                  if (!ev) {
                    setError("That event is no longer in your event list.");
                    return;
                  }
                  setEventId(String(ev.id));
                  setBusy(true);
                  try {
                    const sent = await sendOwnerEventForApproval(ev, ownerComment || row.owner_comment || "", partnerShare);
                    const toPartnerEmail = partnerEmailFor(sent);
                    if (toPartnerEmail) {
                      await notifyPartnerDesk({
                        toPartnerEmail,
                        subject: `[CuePoint] Please approve — ${sent.event_name}`,
                        html: `<p>An updated event is waiting on your approval: <strong>${sent.event_name}</strong>.</p>`,
                      });
                    }
                    setInfo("Resent to the partner for approval.");
                    await load();
                  } catch (err) {
                    setError(err.message || "Could not resend that event.");
                  } finally {
                    setBusy(false);
                  }
                }} style={{
                  border: "none", borderRadius: 12, padding: "11px 12px", background: BRAND_ACCENT,
                  color: "#fff", fontWeight: 800, cursor: "pointer", fontFamily: BRAND_FONT,
                }}>Resend for approval</button>
              ) : null}
            </RequestCard>
          ))}
        </section>
      </div>
    </div>
  );
}

export function useOwnerPartnerWaiting() {
  const [count, setCount] = useState(0);
  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        const rows = await listPartnerRequests();
        if (!cancelled) setCount(ownerWaitingCount(rows));
      } catch {
        if (!cancelled) setCount(0);
      }
    };
    load();
    const unsub = subscribePartnerRequests(load);
    return () => {
      cancelled = true;
      unsub?.();
    };
  }, []);
  return count;
}
