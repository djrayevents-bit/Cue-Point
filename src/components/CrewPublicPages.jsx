import { useEffect, useMemo, useState } from "react";
import {
  BRAND_ACCENT,
  BRAND_ACCENT_SOFT,
  BRAND_FONT,
  BRAND_GRADIENT,
  BRAND_RADIUS,
  BRAND_SHADOW,
  LIGHT_THEME,
} from "../brand";
import CuePointLogo, { CueMark } from "./CuePointLogo";
import { formatClock, weekdayLabel } from "../crewCore";
import { CREW_VISIBILITY_DEFAULTS } from "../crewVisibility";

const C = LIGHT_THEME;

async function crewPost(body) {
  const res = await fetch("/api/portal-data", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || (body.crewSheet ? "Could not load this crew sheet" : "Could not load this crew link"));
  return data;
}

const page = {
  minHeight: "100vh",
  background: C.bg,
  fontFamily: BRAND_FONT,
  color: C.text,
  paddingBottom: 88,
};

const card = {
  background: C.surfaceAlt,
  borderRadius: BRAND_RADIUS.card,
  boxShadow: BRAND_SHADOW.card,
  padding: 16,
  marginBottom: 12,
};

const field = {
  width: "100%",
  boxSizing: "border-box",
  border: `1px solid ${C.border}`,
  borderRadius: BRAND_RADIUS.field,
  padding: "12px 14px",
  fontFamily: BRAND_FONT,
  fontSize: 15,
};

function visOf(data) {
  return { ...CREW_VISIBILITY_DEFAULTS, ...(data?.visibility || {}) };
}

function statusColor(status) {
  if (status === "approved" || status === "confirmed") return C.green;
  if (status === "denied" || status === "declined") return C.red;
  return C.yellow;
}

function businessColor(data, businessId) {
  const match = (data?.businesses || []).find((b) => String(b.id) === String(businessId));
  return match?.brandColor || BRAND_ACCENT;
}

export function CrewAccessPage({ token, previewData = null }) {
  return <CrewApp token={token} previewData={previewData} />;
}

export function CrewSheetPage({ token, previewSheet = null, initialSheet = null }) {
  const [sheet, setSheet] = useState(previewSheet || initialSheet);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const [toast, setToast] = useState("");

  useEffect(() => {
    if (previewSheet || initialSheet) return undefined;
    crewPost({ crewSheet: true, token, action: "load" })
      .then((data) => setSheet(data.sheet || null))
      .catch((err) => setError(err.message || "This crew sheet is invalid or expired."));
    return undefined;
  }, [token, previewSheet, initialSheet]);

  const request = async (action) => {
    try {
      await crewPost({ crewSheet: true, token, action, note });
      setToast("Request sent. It waits for owner approval.");
    } catch (err) {
      setToast(err.message);
    }
  };

  if (error) {
    return (
      <div style={{ ...page, padding: 20 }}>
        <CuePointLogo size={28} showText textSize={16} />
        <div style={{ ...card, marginTop: 20 }}>{error === "Could not load this crew link" ? "Could not load this crew sheet" : error}</div>
      </div>
    );
  }
  if (!sheet) {
    return <div style={{ ...page, padding: 20 }}><CuePointLogo size={28} showText textSize={16} /><div style={{ marginTop: 20, color: C.muted }}>Loading crew sheet…</div></div>;
  }

  return (
    <div style={page}>
      <div style={{ maxWidth: 430, margin: "0 auto", padding: "16px 16px 24px" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 14 }}>
          <CueMark size={28} />
          <div>
            <div style={{ fontWeight: 800, fontSize: 18 }}>Crew sheet</div>
            <div style={{ fontSize: 13, color: C.muted }}>{sheet.crewFirstName} · {sheet.jobName}</div>
          </div>
        </div>
        {toast && <div style={{ ...card, color: C.green, fontWeight: 700 }}>{toast}</div>}
        <div style={{ ...card, background: BRAND_GRADIENT, color: "#fff", boxShadow: BRAND_SHADOW.glow }}>
          <div style={{ fontSize: 12, fontWeight: 800, letterSpacing: "0.08em", textTransform: "uppercase", opacity: 0.85 }}>{sheet.businessName}</div>
          <div style={{ fontSize: 24, fontWeight: 800, margin: "6px 0" }}>{sheet.jobName}</div>
          <div style={{ fontSize: 14 }}>{[sheet.date, sheet.role].filter(Boolean).join(" · ")}</div>
        </div>
        <div style={card}>
          <Info label="Call time" value={formatClock(sheet.callTime) || sheet.callTime} />
          <Info label="Load-in" value={formatClock(sheet.loadIn) || sheet.loadIn} />
          <Info label="End time" value={formatClock(sheet.wrapTime) || sheet.wrapTime} />
          <Info label="Dress code" value={sheet.dressCode} />
          {sheet.ownPay != null && sheet.ownPay !== "" && <Info label="Your pay" value={typeof sheet.ownPay === "number" ? `$${sheet.ownPay.toLocaleString()}` : sheet.ownPay} />}
        </div>
        {(sheet.venueName || sheet.venueAddress) && (
          <div style={card}>
            <div style={{ fontWeight: 800, marginBottom: 8 }}>Venue</div>
            <div style={{ fontWeight: 700 }}>{sheet.venueName}</div>
            {sheet.venueAddress && <div style={{ color: C.muted, fontSize: 14, marginTop: 4 }}>{sheet.venueAddress}</div>}
            {sheet.mapLink && <a href={sheet.mapLink} target="_blank" rel="noreferrer" style={{ display: "inline-block", marginTop: 10, color: BRAND_ACCENT, fontWeight: 800 }}>Open in Maps</a>}
            {sheet.parkingNotes && <div style={{ marginTop: 8, fontSize: 14 }}>Parking: {sheet.parkingNotes}</div>}
            {sheet.loadInNotes && <div style={{ marginTop: 6, fontSize: 14 }}>Load-in: {sheet.loadInNotes}</div>}
          </div>
        )}
        {sheet.dayOfContact && (
          <div style={card}>
            <div style={{ fontWeight: 800, marginBottom: 8 }}>Day-of contact</div>
            <div>{sheet.dayOfContact.name}</div>
            {sheet.dayOfContact.phone && (
              <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
                <a href={`tel:${sheet.dayOfContact.phone}`} style={pill(true)}>Call</a>
                <a href={`sms:${sheet.dayOfContact.phone}`} style={pill(false)}>Message</a>
              </div>
            )}
            {sheet.clientDayOfContact && (
              <div style={{ marginTop: 10, fontSize: 14 }}>Client: {[sheet.clientDayOfContact.name, sheet.clientDayOfContact.phone].filter(Boolean).join(" · ")}</div>
            )}
          </div>
        )}
        {(sheet.otherCrew || []).length > 0 && (
          <div style={card}>
            <div style={{ fontWeight: 800, marginBottom: 8 }}>Other crew</div>
            {sheet.otherCrew.map((p, i) => <div key={i} style={{ marginBottom: 4 }}>{[p.firstName, p.role, p.phone].filter(Boolean).join(" · ")}</div>)}
          </div>
        )}
        {(sheet.gear || []).length > 0 && (
          <div style={card}>
            <div style={{ fontWeight: 800, marginBottom: 8 }}>Gear</div>
            {sheet.gear.map((item, i) => <div key={i}>{item.qty || 1} × {item.name}</div>)}
          </div>
        )}
        {sheet.pickupDropoff && (
          <div style={card}>
            <div style={{ fontWeight: 800, marginBottom: 8 }}>Pickup / drop-off</div>
            <Info label="Pickup" value={[sheet.pickupDropoff.pickupTime, sheet.pickupDropoff.pickupLocation].filter(Boolean).join(" · ")} />
            <Info label="Return" value={[sheet.pickupDropoff.returnTime, sheet.pickupDropoff.returnLocation].filter(Boolean).join(" · ")} />
          </div>
        )}
        {(sheet.timeline || []).length > 0 && (
          <div style={card}>
            <div style={{ fontWeight: 800, marginBottom: 8 }}>Timeline</div>
            {sheet.timeline.map((item, i) => <div key={i} style={{ marginBottom: 4 }}>{[item.time, item.label, item.note].filter(Boolean).join(" · ")}</div>)}
          </div>
        )}
        {sheet.musicNotes && (
          <div style={card}>
            <div style={{ fontWeight: 800, marginBottom: 8 }}>Music notes</div>
            <div style={{ whiteSpace: "pre-wrap" }}>{sheet.musicNotes}</div>
          </div>
        )}
        {sheet.ownerNote && (
          <div style={card}>
            <div style={{ fontWeight: 800, marginBottom: 8 }}>Note from owner</div>
            <div>{sheet.ownerNote}</div>
          </div>
        )}
        {sheet.visibility?.swaps !== false && !previewSheet && token && (
          <div style={card}>
            <div style={{ fontWeight: 800, marginBottom: 8 }}>Need a swap?</div>
            <textarea value={note} onChange={(e) => setNote(e.target.value)} placeholder="Optional note" rows={2} style={{ ...field, resize: "vertical", marginBottom: 8 }} />
            <div style={{ display: "flex", gap: 8 }}>
              <button type="button" onClick={() => request("requestSwap")} style={pill(true)}>Request swap</button>
              <button type="button" onClick={() => request("offerJob")} style={pill(false)}>Offer to others</button>
            </div>
          </div>
        )}
        <div style={{ fontSize: 12, color: C.muted, textAlign: "center", padding: "8px 12px 20px" }}>
          This sheet never includes client payments, contracts, or pricing.
        </div>
      </div>
    </div>
  );
}

function CrewApp({ token, previewData }) {
  const preview = !!previewData;
  const [data, setData] = useState(previewData);
  const [error, setError] = useState("");
  const [tab, setTab] = useState("jobs");
  const [morePage, setMorePage] = useState("");
  const [sheet, setSheet] = useState(null);
  const [busy, setBusy] = useState(false);
  const vis = visOf(data);

  const load = async () => {
    if (previewData) {
      setData(previewData);
      return;
    }
    setError("");
    try {
      setData(await crewPost({ crew: true, token, action: "load" }));
    } catch (err) {
      setError(err.message || "This crew link is invalid or expired.");
    }
  };

  useEffect(() => { load(); }, [token, previewData]);

  const act = async (body) => {
    if (previewData) return;
    setBusy(true);
    try {
      await crewPost({ crew: true, token, ...body });
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  if (error && !data) {
    return (
      <div style={{ ...page, padding: 20 }}>
        <CuePointLogo size={28} showText textSize={16} />
        <div style={{ ...card, marginTop: 20 }}>{error}</div>
      </div>
    );
  }

  if (sheet) {
    return (
      <div>
        <button type="button" onClick={() => setSheet(null)} style={{ position: "fixed", top: 12, left: 12, zIndex: 5, ...pill(false) }}>Back</button>
        <CrewSheetPage token={token} initialSheet={sheet} />
      </div>
    );
  }

  const tabs = [
    { id: "jobs", label: "My Jobs" },
    vis.scheduleTab ? { id: "schedule", label: "Schedule" } : null,
    vis.openJobsTab ? { id: "open", label: "Open" } : null,
    vis.inboxMessages ? { id: "inbox", label: "Inbox" } : null,
    { id: "more", label: "More" },
  ].filter(Boolean);

  return (
    <div style={{ ...page, paddingBottom: preview ? 12 : 88, minHeight: preview ? "auto" : "100vh" }}>
      <div style={{ maxWidth: 430, margin: "0 auto", padding: "14px 16px 12px" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <CueMark size={28} />
            <div style={{ fontWeight: 800 }}>Crew</div>
          </div>
          <button type="button" onClick={() => { setTab("inbox"); act({ action: "markRead" }); }} style={{ border: "none", background: "transparent", position: "relative", cursor: "pointer" }}>
            <span style={{ fontSize: 20 }}>🔔</span>
            {data?.unread > 0 && <span style={{ position: "absolute", top: -2, right: -4, width: 8, height: 8, borderRadius: 99, background: C.red }} />}
          </button>
        </div>
        {error && <div style={{ ...card, color: C.red }}>{error}</div>}
        {tab === "jobs" && <MyJobs data={data} busy={busy} act={act} onOpenSheet={async (job) => {
          if (previewData) return;
          try {
            const res = await crewPost({ crew: true, token, action: "loadSheet", kind: job.kind, jobId: job.id });
            setSheet(res.sheet);
          } catch (err) { setError(err.message); }
        }} />}
        {tab === "schedule" && vis.scheduleTab && <ScheduleTab data={data} />}
        {tab === "open" && vis.openJobsTab && <OpenTab data={data} busy={busy} act={act} />}
        {tab === "inbox" && vis.inboxMessages && <InboxTab data={data} busy={busy} act={act} />}
        {tab === "more" && <MoreTab data={data} vis={vis} morePage={morePage} setMorePage={setMorePage} busy={busy} act={act} />}
      </div>
      <nav style={{
        position: preview ? "sticky" : "fixed", left: 0, right: 0, bottom: 0, background: C.surfaceAlt,
        borderTop: `1px solid ${C.border}`, display: "flex", justifyContent: "space-around",
        padding: "8px 6px calc(8px + env(safe-area-inset-bottom))",
      }}>
        {tabs.map((item) => (
          <button key={item.id} type="button" onClick={() => { setTab(item.id); setMorePage(""); }} style={{
            border: "none", background: "transparent", color: tab === item.id ? BRAND_ACCENT : C.muted,
            fontWeight: 800, fontSize: 11, fontFamily: BRAND_FONT, minWidth: 56, cursor: "pointer",
          }}>
            {item.label}
          </button>
        ))}
      </nav>
    </div>
  );
}

function MyJobs({ data, busy, act, onOpenSheet }) {
  const jobs = data?.jobs || [];
  const next = jobs[0];
  const [declineKey, setDeclineKey] = useState("");
  const [reason, setReason] = useState("");
  return (
    <div>
      <div style={{ fontSize: 28, fontWeight: 800, letterSpacing: "-0.03em", marginBottom: 4 }}>
        {data?.firstName ? `Hi ${data.firstName}` : "Hi"}
      </div>
      <div style={{ color: C.muted, marginBottom: 14 }}>{data?.role || "Crew"}{data?.usualBusinessName ? ` · ${data.usualBusinessName}` : ""}</div>
      {next ? (
        <div style={{ ...card, background: BRAND_GRADIENT, color: "#fff", boxShadow: BRAND_SHADOW.glow }}>
          <div style={{ display: "inline-block", background: "rgba(255,255,255,0.18)", borderRadius: 999, padding: "4px 10px", fontSize: 11, fontWeight: 800 }}>{next.business}</div>
          <div style={{ fontSize: 22, fontWeight: 800, margin: "10px 0 4px" }}>{next.name || next.date}</div>
          <div style={{ fontSize: 14, opacity: 0.95 }}>{[next.role, next.callTime ? `Call ${formatClock(next.callTime)}` : "", next.venue].filter(Boolean).join(" · ")}</div>
          {next.confirmation?.status === "pending" && (
            <div style={{ display: "flex", gap: 8, marginTop: 14 }}>
              <button type="button" disabled={busy} onClick={() => act({ action: "confirm", kind: next.kind, jobId: next.id })} style={{ ...pill(true), background: "#fff", color: BRAND_ACCENT }}>Confirm</button>
              <button type="button" disabled={busy} onClick={() => setDeclineKey(next.key)} style={{ ...pill(false), background: "transparent", color: "#fff", borderColor: "rgba(255,255,255,0.5)" }}>Decline</button>
            </div>
          )}
          {declineKey === next.key && (
            <div style={{ marginTop: 10 }}>
              <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Optional reason" style={{ ...field, marginBottom: 8 }} />
              <button type="button" disabled={busy} onClick={() => act({ action: "decline", kind: next.kind, jobId: next.id, note: reason })} style={{ ...pill(true), background: "#fff", color: C.red }}>Send decline</button>
            </div>
          )}
          <button type="button" onClick={() => onOpenSheet(next)} style={{ marginTop: 12, ...pill(false), background: "rgba(255,255,255,0.16)", color: "#fff", border: "none" }}>Open crew sheet</button>
        </div>
      ) : (
        <div style={card}>No upcoming jobs.</div>
      )}
      <div style={{ fontWeight: 800, margin: "8px 0" }}>Upcoming</div>
      {jobs.slice(1).map((job) => (
        <button key={job.key} type="button" onClick={() => onOpenSheet(job)} style={{ ...card, width: "100%", textAlign: "left", border: "none", cursor: "pointer" }}>
          <div style={{ fontWeight: 800 }}>{job.name || job.date}</div>
          <div style={{ fontSize: 13, color: C.muted }}>{[job.date, job.business, job.role, job.callTime ? formatClock(job.callTime) : ""].filter(Boolean).join(" · ")}</div>
        </button>
      ))}
      {(data?.waitingOn || []).length > 0 && (
        <>
          <div style={{ fontWeight: 800, margin: "8px 0" }}>Waiting on</div>
          {data.waitingOn.map((row) => <div key={row.id} style={card}>{row.label}</div>)}
        </>
      )}
    </div>
  );
}

function ScheduleTab({ data }) {
  const today = new Date();
  const [mode, setMode] = useState("week");
  const [cursor, setCursor] = useState(new Date(today.getFullYear(), today.getMonth(), today.getDate()));
  const [selected, setSelected] = useState("");
  const jobs = data?.jobs || [];
  const timeOff = data?.timeOff || [];
  const days = useMemo(() => {
    if (mode === "week") {
      const start = new Date(cursor);
      start.setDate(cursor.getDate() - cursor.getDay());
      return Array.from({ length: 7 }, (_, i) => {
        const d = new Date(start);
        d.setDate(start.getDate() + i);
        return d;
      });
    }
    const first = new Date(cursor.getFullYear(), cursor.getMonth(), 1);
    const pad = first.getDay();
    const count = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 0).getDate();
    return [
      ...Array.from({ length: pad }, () => null),
      ...Array.from({ length: count }, (_, i) => new Date(cursor.getFullYear(), cursor.getMonth(), i + 1)),
    ];
  }, [mode, cursor]);
  const iso = (d) => d ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}` : "";
  const dayJobs = jobs.filter((j) => selected && selected >= j.date && selected <= (j.endDate || j.date));
  const offOn = (date) => timeOff.some((e) => e.status === "approved" && (e.kind === "recurring" ? new Date(`${date}T12:00:00`).getDay() === e.weekday : date >= e.start && date <= (e.end || e.start)));

  return (
    <div>
      <div style={{ display: "flex", gap: 8, marginBottom: 12 }}>
        <button type="button" onClick={() => setMode("week")} style={pill(mode === "week")}>Week</button>
        <button type="button" onClick={() => setMode("month")} style={pill(mode === "month")}>Month</button>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)", gap: 4 }}>
        {days.map((d, i) => {
          const date = iso(d);
          const marks = jobs.filter((j) => date && date >= j.date && date <= (j.endDate || j.date));
          return (
            <button key={i} type="button" disabled={!d} onClick={() => setSelected(date)} style={{
              minHeight: 52, border: "none", borderRadius: 12, background: selected === date ? BRAND_ACCENT_SOFT : C.surfaceAlt,
              fontFamily: BRAND_FONT, cursor: d ? "pointer" : "default",
            }}>
              <div style={{ fontWeight: 800, fontSize: 12 }}>{d ? d.getDate() : ""}</div>
              <div style={{ display: "flex", justifyContent: "center", gap: 2, marginTop: 4 }}>
                {marks.slice(0, 3).map((j) => <span key={j.key} style={{ width: 6, height: 6, borderRadius: 99, background: businessColor(data, j.businessId) }} />)}
                {date && offOn(date) && <span style={{ width: 6, height: 6, borderRadius: 99, background: C.red }} />}
              </div>
            </button>
          );
        })}
      </div>
      {selected && (
        <div style={{ marginTop: 12 }}>
          {offOn(selected) && <div style={card}>Time off</div>}
          {dayJobs.length === 0 ? <div style={card}>No jobs this day.</div> : dayJobs.map((job) => (
            <div key={job.key} style={card}>
              <div style={{ fontWeight: 800 }}>{job.name || job.date}</div>
              <div style={{ fontSize: 13, color: C.muted }}>{[job.business, job.role, job.callTime ? formatClock(job.callTime) : ""].filter(Boolean).join(" · ")}</div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function OpenTab({ data, busy, act }) {
  return (
    <div>
      <div style={{ fontWeight: 800, fontSize: 22, marginBottom: 12 }}>Open jobs</div>
      {(data?.openJobs || []).length === 0 ? <div style={card}>No open jobs right now.</div> : data.openJobs.map((job) => (
        <div key={job.key} style={card}>
          <div style={{ fontWeight: 800 }}>{job.name}</div>
          <div style={{ fontSize: 13, color: C.muted, marginBottom: 8 }}>{[job.date, job.venue, job.callTime ? formatClock(job.callTime) : ""].filter(Boolean).join(" · ")}</div>
          {job.note && <div style={{ fontSize: 13, marginBottom: 8 }}>{job.note}</div>}
          <button type="button" disabled={busy} onClick={() => act({ action: "requestPickup", kind: job.kind, jobId: job.id })} style={pill(true)}>Request to pick up</button>
        </div>
      ))}
      <div style={{ fontWeight: 800, margin: "12px 0 8px" }}>My requests</div>
      {(data?.requests || []).length === 0 ? <div style={card}>No requests yet.</div> : data.requests.map((row) => (
        <div key={row.id} style={card}>{row.type} · {row.status}{row.note ? ` · ${row.note}` : ""}</div>
      ))}
    </div>
  );
}

function InboxTab({ data, busy, act }) {
  const [reply, setReply] = useState("");
  return (
    <div>
      <div style={{ fontWeight: 800, fontSize: 22, marginBottom: 12 }}>Inbox</div>
      {(data?.inbox?.announcements || []).map((row) => (
        <div key={row.id} style={card}>
          <div style={{ fontWeight: 800 }}>{row.title}{!row.read ? " · New" : ""}</div>
          <div style={{ marginTop: 6 }}>{row.body}</div>
        </div>
      ))}
      {(data?.inbox?.messages || []).map((row) => (
        <div key={row.id} style={{ ...card, background: row.from === "crew" ? BRAND_ACCENT_SOFT : C.surfaceAlt }}>
          <div style={{ fontSize: 12, color: C.muted }}>{row.from === "crew" ? "You" : "Owner"}{row.from === "owner" && !row.read ? " · Unread" : ""}</div>
          <div>{row.body}</div>
        </div>
      ))}
      <textarea value={reply} onChange={(e) => setReply(e.target.value)} placeholder="Reply to the owner" rows={3} style={{ ...field, resize: "vertical", marginBottom: 8 }} />
      <button type="button" disabled={busy || !reply.trim()} onClick={() => { act({ action: "reply", body: reply }); setReply(""); }} style={pill(true)}>Send reply</button>
    </div>
  );
}

function MoreTab({ data, vis, morePage, setMorePage, busy, act }) {
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [reason, setReason] = useState("");
  if (morePage === "availability") {
    return (
      <div>
        <button type="button" onClick={() => setMorePage("")} style={pill(false)}>Back</button>
        <div style={{ fontWeight: 800, fontSize: 22, margin: "12px 0" }}>Availability & time off</div>
        <div style={card}>
          <div style={{ fontWeight: 800, marginBottom: 8 }}>Weekly days off</div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            {[0, 1, 2, 3, 4, 5, 6].map((d) => (
              <button key={d} type="button" disabled={busy} onClick={() => act({ action: "requestTimeOff", recurring: true, weekday: d, note: reason })} style={pill(false)}>{weekdayLabel(d)}</button>
            ))}
          </div>
        </div>
        <div style={card}>
          <div style={{ fontWeight: 800, marginBottom: 8 }}>Request time off</div>
          <input type="date" value={start} onChange={(e) => setStart(e.target.value)} style={{ ...field, marginBottom: 8 }} />
          <input type="date" value={end} onChange={(e) => setEnd(e.target.value)} style={{ ...field, marginBottom: 8 }} />
          <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Reason" style={{ ...field, marginBottom: 8 }} />
          <button type="button" disabled={busy || !start} onClick={() => act({ action: "requestTimeOff", start, end: end || start, note: reason })} style={pill(true)}>Send request</button>
        </div>
        {(data?.timeOff || []).map((entry) => (
          <div key={entry.id} style={card}>
            <div style={{ fontWeight: 800 }}>{entry.kind === "recurring" ? `Every ${weekdayLabel(entry.weekday)}` : `${entry.start}${entry.end && entry.end !== entry.start ? ` → ${entry.end}` : ""}`}</div>
            <div style={{ color: statusColor(entry.status), fontWeight: 800, fontSize: 13 }}>{entry.status === "approved" ? "Approved" : entry.status === "denied" ? "Denied" : "Pending"}</div>
          </div>
        ))}
      </div>
    );
  }
  if (morePage === "hours" && vis.hoursEarningsTab) {
    return (
      <div>
        <button type="button" onClick={() => setMorePage("")} style={pill(false)}>Back</button>
        <div style={{ fontWeight: 800, fontSize: 22, margin: "12px 0" }}>Hours & earnings</div>
        <div style={card}>Total: ${Number(data?.hours?.total || 0).toLocaleString()}</div>
        {(data?.hours?.entries || []).map((row, i) => <div key={i} style={card}>{row.date} · ${row.amount} {row.eventName}</div>)}
      </div>
    );
  }
  if (morePage === "requests") {
    return (
      <div>
        <button type="button" onClick={() => setMorePage("")} style={pill(false)}>Back</button>
        <div style={{ fontWeight: 800, fontSize: 22, margin: "12px 0" }}>My requests</div>
        {(data?.requests || []).map((row) => <div key={row.id} style={card}>{row.type} · {row.status}</div>)}
      </div>
    );
  }
  if (morePage === "notifications") {
    return (
      <div>
        <button type="button" onClick={() => setMorePage("")} style={pill(false)}>Back</button>
        <div style={{ fontWeight: 800, fontSize: 22, margin: "12px 0" }}>Notifications</div>
        {(data?.waitingOn || []).map((row) => <div key={row.id} style={card}>{row.label}</div>)}
      </div>
    );
  }
  return (
    <div>
      <div style={card}>
        <div style={{ fontWeight: 800, fontSize: 20 }}>{data?.name}</div>
        <div style={{ color: C.muted }}>{data?.role}{data?.usualBusinessName ? ` · ${data.usualBusinessName}` : ""}</div>
      </div>
      {[
        ["availability", "Availability & time off"],
        vis.hoursEarningsTab ? ["hours", "Hours & earnings"] : null,
        ["notifications", "Notifications"],
        ["requests", "My requests"],
      ].filter(Boolean).map(([id, label]) => (
        <button key={id} type="button" onClick={() => setMorePage(id)} style={{ ...card, width: "100%", textAlign: "left", border: "none", cursor: "pointer", fontWeight: 800 }}>{label}</button>
      ))}
    </div>
  );
}

function Info({ label, value }) {
  if (!value) return null;
  return (
    <div style={{ display: "flex", justifyContent: "space-between", gap: 12, padding: "6px 0" }}>
      <span style={{ color: C.muted }}>{label}</span>
      <span style={{ fontWeight: 700, textAlign: "right" }}>{value}</span>
    </div>
  );
}

function pill(primary) {
  return {
    border: primary ? "none" : `1px solid ${C.border}`,
    background: primary ? BRAND_ACCENT : C.surfaceAlt,
    color: primary ? "#fff" : C.text,
    borderRadius: 999,
    padding: "10px 14px",
    fontWeight: 800,
    fontFamily: BRAND_FONT,
    cursor: "pointer",
    textDecoration: "none",
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
  };
}
