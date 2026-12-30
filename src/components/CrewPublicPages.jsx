import { useEffect, useState } from "react";
import { BRAND_FONT, LIGHT_THEME } from "../brand";
import CuePointLogo from "./CuePointLogo";
import { formatClock, weekdayLabel } from "../crewCore";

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

const shell = {
  minHeight: "100vh",
  background: C.bg,
  fontFamily: BRAND_FONT,
  color: C.text,
  padding: "24px 16px 48px",
};

const card = {
  background: C.surfaceAlt,
  border: `1px solid ${C.border}`,
  borderRadius: 16,
  padding: 16,
  marginBottom: 14,
};

const field = {
  width: "100%",
  boxSizing: "border-box",
  border: `1px solid ${C.border}`,
  borderRadius: 12,
  padding: "10px 12px",
  fontFamily: BRAND_FONT,
  fontSize: 14,
};

function statusColor(status) {
  if (status === "approved" || status === "confirmed") return C.green;
  if (status === "denied" || status === "declined") return C.red;
  return C.yellow;
}

export function CrewAccessPage({ token }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [note, setNote] = useState("");
  const [weekday, setWeekday] = useState("1");
  const [jobNotes, setJobNotes] = useState({});

  const load = async () => {
    setError("");
    try {
      setData(await crewPost({ crew: true, token, action: "load" }));
    } catch (err) {
      setError(err.message || "This crew link is invalid or expired.");
    }
  };

  useEffect(() => { load(); }, [token]);

  const requestOff = async (recurring) => {
    setBusy(true);
    setError("");
    try {
      await crewPost({
        crew: true,
        token,
        action: "requestTimeOff",
        start,
        end: end || start,
        note,
        weekday: Number(weekday),
        recurring,
      });
      setStart("");
      setEnd("");
      setNote("");
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const respond = async (job, action) => {
    setBusy(true);
    setError("");
    try {
      await crewPost({
        crew: true,
        token,
        action,
        kind: job.kind,
        jobId: String(job.key || "").split(":")[1],
        note: jobNotes[job.key] || "",
      });
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  if (error && !data) {
    return (
      <div style={shell}>
        <CuePointLogo size={28} showText textSize={16} />
        <div style={{ ...card, marginTop: 20 }}>{error}</div>
      </div>
    );
  }

  return (
    <div style={shell}>
      <div style={{ maxWidth: 560, margin: "0 auto" }}>
        <CuePointLogo size={28} showText textSize={16} />
        <h1 style={{ fontSize: 28, fontWeight: 800, letterSpacing: "-0.03em", margin: "18px 0 6px" }}>
          {data?.firstName ? `Hi ${data.firstName}` : "Crew"}
        </h1>
        <div style={{ color: C.muted, fontSize: 14, marginBottom: 18 }}>
          {data?.role || "Crew"}{data?.usualBusinessName ? ` · Usually ${data.usualBusinessName}` : ""}
        </div>
        {error && <div style={{ ...card, color: C.red }}>{error}</div>}

        <div style={card}>
          <div style={{ fontWeight: 800, marginBottom: 10 }}>Upcoming jobs</div>
          {(data?.jobs || []).length === 0 ? (
            <div style={{ color: C.muted, fontSize: 13 }}>No upcoming assigned jobs.</div>
          ) : (data.jobs || []).map((job) => (
            <div key={job.key} style={{ borderTop: `1px solid ${C.border}`, padding: "12px 0" }}>
              <div style={{ fontWeight: 700 }}>{job.date || "Date TBD"} · {job.business}</div>
              <div style={{ fontSize: 13, color: C.muted, marginTop: 2 }}>
                {job.role}{job.callTime ? ` · Call ${formatClock(job.callTime)}` : ""}
              </div>
              <div style={{ fontSize: 12, fontWeight: 800, color: statusColor(job.confirmation?.status), marginTop: 6 }}>
                {job.confirmation?.status === "confirmed" ? "Confirmed" : job.confirmation?.status === "declined" ? "Declined" : "Waiting for your reply"}
              </div>
              {job.confirmation?.status === "pending" && (
                <>
                  <textarea
                    value={jobNotes[job.key] || ""}
                    onChange={(e) => setJobNotes((prev) => ({ ...prev, [job.key]: e.target.value }))}
                    placeholder="Optional note"
                    rows={2}
                    style={{ ...field, marginTop: 8, resize: "vertical" }}
                  />
                  <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
                    <button type="button" disabled={busy} onClick={() => respond(job, "confirm")} style={{ flex: 1, minHeight: 44, border: "none", borderRadius: 999, background: C.accent, color: "#fff", fontWeight: 800, fontFamily: BRAND_FONT }}>Confirm</button>
                    <button type="button" disabled={busy} onClick={() => respond(job, "decline")} style={{ flex: 1, minHeight: 44, border: `1px solid ${C.border}`, borderRadius: 999, background: C.surface, color: C.red, fontWeight: 800, fontFamily: BRAND_FONT }}>Decline</button>
                  </div>
                </>
              )}
            </div>
          ))}
        </div>

        <div style={card}>
          <div style={{ fontWeight: 800, marginBottom: 6 }}>Request time off</div>
          <div style={{ fontSize: 13, color: C.muted, marginBottom: 12 }}>
            Requests stay pending until the owner approves them. They do not count as off until then.
          </div>
          <label style={{ fontSize: 12, fontWeight: 700, color: C.muted }}>Start</label>
          <input type="date" value={start} onChange={(e) => setStart(e.target.value)} style={{ ...field, margin: "6px 0 10px" }} />
          <label style={{ fontSize: 12, fontWeight: 700, color: C.muted }}>End (optional)</label>
          <input type="date" value={end} onChange={(e) => setEnd(e.target.value)} style={{ ...field, margin: "6px 0 10px" }} />
          <textarea value={note} onChange={(e) => setNote(e.target.value)} placeholder="Optional note" rows={2} style={{ ...field, resize: "vertical", marginBottom: 10 }} />
          <button type="button" disabled={busy || !start} onClick={() => requestOff(false)} style={{ width: "100%", minHeight: 44, border: "none", borderRadius: 999, background: C.accent, color: "#fff", fontWeight: 800, fontFamily: BRAND_FONT, marginBottom: 12 }}>
            Request these dates
          </button>
          <label style={{ fontSize: 12, fontWeight: 700, color: C.muted }}>Or a weekly day off</label>
          <select value={weekday} onChange={(e) => setWeekday(e.target.value)} style={{ ...field, margin: "6px 0 10px" }}>
            {[0, 1, 2, 3, 4, 5, 6].map((d) => <option key={d} value={d}>{weekdayLabel(d)}</option>)}
          </select>
          <button type="button" disabled={busy} onClick={() => requestOff(true)} style={{ width: "100%", minHeight: 44, border: `1px solid ${C.border}`, borderRadius: 999, background: C.surface, fontWeight: 800, fontFamily: BRAND_FONT }}>
            Request this weekday off
          </button>
        </div>

        <div style={card}>
          <div style={{ fontWeight: 800, marginBottom: 10 }}>Your time off</div>
          {(data?.timeOff || []).length === 0 ? (
            <div style={{ color: C.muted, fontSize: 13 }}>No time off on file.</div>
          ) : (data.timeOff || []).map((entry) => (
            <div key={entry.id} style={{ padding: "8px 0", borderTop: `1px solid ${C.border}` }}>
              <div style={{ fontWeight: 700 }}>
                {entry.kind === "recurring" ? `Every ${weekdayLabel(entry.weekday)}` : `${entry.start}${entry.end && entry.end !== entry.start ? ` → ${entry.end}` : ""}`}
              </div>
              <div style={{ fontSize: 12, fontWeight: 800, color: statusColor(entry.status), marginTop: 2 }}>
                {entry.status === "approved" ? "Approved" : entry.status === "denied" ? "Denied" : "Requested — waiting for approval"}
              </div>
              {entry.note && <div style={{ fontSize: 12, color: C.muted }}>{entry.note}</div>}
              {entry.decisionNote && <div style={{ fontSize: 12, color: C.muted }}>Owner note: {entry.decisionNote}</div>}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function CrewSheetPage({ token }) {
  const [sheet, setSheet] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    crewPost({ crewSheet: true, token, action: "load" })
      .then((data) => setSheet(data.sheet || null))
      .catch((err) => setError(err.message || "This crew sheet is invalid or expired."));
  }, [token]);

  if (error) {
    return (
      <div style={shell}>
        <CuePointLogo size={28} showText textSize={16} />
        <div style={{ ...card, marginTop: 20 }}>{error === "Could not load this crew link" ? "Could not load this crew sheet" : error}</div>
      </div>
    );
  }
  if (!sheet) {
    return <div style={shell}><CuePointLogo size={28} showText textSize={16} /><div style={{ marginTop: 20, color: C.muted }}>Loading crew sheet…</div></div>;
  }

  return (
    <div style={shell}>
      <div style={{ maxWidth: 560, margin: "0 auto" }}>
        <CuePointLogo size={28} showText textSize={16} />
        <h1 style={{ fontSize: 28, fontWeight: 800, letterSpacing: "-0.03em", margin: "18px 0 6px" }}>Crew sheet</h1>
        <div style={{ color: C.muted, marginBottom: 16 }}>{sheet.crewFirstName} · {sheet.jobName}</div>
        <div style={card}>
          <Row label="Business" value={sheet.businessName} />
          <Row label="Job" value={sheet.jobName} />
          <Row label="Type" value={sheet.jobType} />
          <Row label="Date" value={[sheet.date, sheet.endDate && sheet.endDate !== sheet.date ? `to ${sheet.endDate}` : ""].filter(Boolean).join(" ")} />
          <Row label="Call time" value={formatClock(sheet.callTime) || sheet.callTime} />
          <Row label="Load-in" value={formatClock(sheet.loadIn) || sheet.loadIn} />
          <Row label="Role" value={sheet.role} />
          <Row label="Dress code" value={sheet.dressCode} />
        </div>
        <div style={card}>
          <div style={{ fontWeight: 800, marginBottom: 8 }}>Venue</div>
          <Row label="Name" value={sheet.venueName} />
          <Row label="Address" value={sheet.venueAddress} />
          {sheet.mapLink && <a href={sheet.mapLink} target="_blank" rel="noreferrer" style={{ color: C.accent, fontWeight: 700, fontSize: 13 }}>Open map</a>}
          {sheet.parkingNotes && <div style={{ marginTop: 8, fontSize: 13 }}>Parking: {sheet.parkingNotes}</div>}
          {sheet.loadInNotes && <div style={{ marginTop: 6, fontSize: 13 }}>Load-in: {sheet.loadInNotes}</div>}
        </div>
        <div style={card}>
          <div style={{ fontWeight: 800, marginBottom: 8 }}>Day-of contact</div>
          <div>{[sheet.dayOfContact?.name, sheet.dayOfContact?.phone].filter(Boolean).join(" · ")}</div>
          {sheet.clientDayOfContact && (
            <div style={{ marginTop: 6, fontSize: 13 }}>Client: {[sheet.clientDayOfContact.name, sheet.clientDayOfContact.phone].filter(Boolean).join(" · ")}</div>
          )}
        </div>
        <div style={card}>
          <div style={{ fontWeight: 800, marginBottom: 8 }}>Other crew</div>
          {(sheet.otherCrew || []).length === 0 ? <div style={{ color: C.muted, fontSize: 13 }}>No other crew listed.</div> : sheet.otherCrew.map((p, i) => (
            <div key={i} style={{ fontSize: 14, marginBottom: 4 }}>{[p.firstName, p.role, p.phone].filter(Boolean).join(" · ")}</div>
          ))}
        </div>
        {(sheet.gear || []).length > 0 && (
          <div style={card}>
            <div style={{ fontWeight: 800, marginBottom: 8 }}>Gear</div>
            {sheet.gear.map((item, i) => <div key={i}>{item.qty || 1} × {item.name}</div>)}
          </div>
        )}
        {sheet.pickupDropoff && (
          <div style={card}>
            <div style={{ fontWeight: 800, marginBottom: 8 }}>Pickup / drop-off</div>
            <Row label="Pickup" value={[sheet.pickupDropoff.pickupTime, sheet.pickupDropoff.pickupLocation].filter(Boolean).join(" · ")} />
            <Row label="Return" value={[sheet.pickupDropoff.returnTime, sheet.pickupDropoff.returnLocation].filter(Boolean).join(" · ")} />
          </div>
        )}
        {(sheet.timeline || []).length > 0 && (
          <div style={card}>
            <div style={{ fontWeight: 800, marginBottom: 8 }}>Run of show</div>
            {sheet.timeline.map((item, i) => <div key={i} style={{ marginBottom: 4 }}>{[item.time, item.label, item.note].filter(Boolean).join(" · ")}</div>)}
          </div>
        )}
        {sheet.musicNotes && (
          <div style={card}>
            <div style={{ fontWeight: 800, marginBottom: 8 }}>Music notes</div>
            <div style={{ whiteSpace: "pre-wrap", fontSize: 14 }}>{sheet.musicNotes}</div>
          </div>
        )}
        {sheet.ownPay != null && sheet.ownPay !== "" && (
          <div style={card}>
            <div style={{ fontWeight: 800, marginBottom: 8 }}>Your pay</div>
            <div>{typeof sheet.ownPay === "number" ? `$${sheet.ownPay.toLocaleString()}` : sheet.ownPay}</div>
          </div>
        )}
      </div>
    </div>
  );
}

function Row({ label, value }) {
  if (!value) return null;
  return (
    <div style={{ display: "flex", justifyContent: "space-between", gap: 12, padding: "6px 0", fontSize: 14 }}>
      <span style={{ color: C.muted }}>{label}</span>
      <span style={{ fontWeight: 700, textAlign: "right" }}>{value}</span>
    </div>
  );
}
