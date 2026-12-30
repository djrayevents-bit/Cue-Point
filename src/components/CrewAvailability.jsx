import { useMemo, useState } from "react";
import { BRAND_FONT, LIGHT_THEME } from "../brand";
import {
  TIME_OFF_PENDING,
  applyTimeOffDecision,
  assignmentStatusForDate,
  availabilityForStaff,
  businessLabel,
  ownerTimeOffEntry,
  pendingTimeOffRequests,
  todayYmd,
  usualBusinessIdFor,
  weekdayLabel,
} from "../crewCore";
import {
  crewAccessUrl,
  ensureCrewAccessToken,
  persistCrewAccessTokens,
  revokeCrewAccessToken,
} from "../crewTokens";
import { DJ_RAY_BUSINESS_ID, RENTALS_BUSINESS_ID } from "../businesses";

const C = LIGHT_THEME;

const STATUS_STYLE = {
  available: { bg: "#E8F8EF", color: C.green, label: "Free" },
  off: { bg: "#FEE2E2", color: C.red, label: "Off" },
  pending: { bg: "#FEF3C7", color: C.yellow, label: "Pending" },
  booked: { bg: "#EFEBFF", color: C.accent, label: "Booked" },
};

export default function CrewAvailabilityPage({
  staff = [],
  setStaff,
  events = [],
  rentals = [],
  businesses = [],
  crewAvailability = {},
  setCrewAvailability,
  crewAccessTokens = {},
  setCrewAccessTokens,
  crewInbox = {},
  setCrewInbox,
  staffList = staff,
}) {
  const [announceTitle, setAnnounceTitle] = useState("");
  const [announceBody, setAnnounceBody] = useState("");
  const [replyDrafts, setReplyDrafts] = useState({});
  const today = new Date();
  const [viewDate, setViewDate] = useState(new Date(today.getFullYear(), today.getMonth(), 1));
  const [selectedId, setSelectedId] = useState(staff[0]?.id || null);
  const [toast, setToast] = useState("");
  const [rangeStart, setRangeStart] = useState("");
  const [rangeEnd, setRangeEnd] = useState("");
  const [rangeNote, setRangeNote] = useState("");
  const [weekday, setWeekday] = useState("1");
  const [decisionNote, setDecisionNote] = useState("");

  const year = viewDate.getFullYear();
  const month = viewDate.getMonth();
  const firstDay = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const cells = [];
  for (let i = 0; i < firstDay; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) cells.push(d);

  const selected = (staff || []).find((s) => String(s.id) === String(selectedId)) || staff[0] || null;
  const pending = pendingTimeOffRequests(crewAvailability, staff);
  const selectedRow = selected ? availabilityForStaff(crewAvailability, selected.id) : null;

  const flash = (msg) => {
    setToast(msg);
    setTimeout(() => setToast(""), 2200);
  };

  const saveAvailability = (next) => setCrewAvailability?.(next);

  const addOwnerOff = (recurring) => {
    if (!selected) return;
    const entry = ownerTimeOffEntry({
      start: rangeStart,
      end: rangeEnd || rangeStart,
      note: rangeNote,
      weekday: Number(weekday),
      recurring,
    });
    if (!recurring && !entry.start) return;
    const row = availabilityForStaff(crewAvailability, selected.id);
    saveAvailability({
      ...crewAvailability,
      [String(selected.id)]: recurring
        ? { ...row, recurringOff: [...row.recurringOff, entry] }
        : { ...row, unavailable: [...row.unavailable, entry] },
    });
    setRangeStart("");
    setRangeEnd("");
    setRangeNote("");
    flash("Time off saved as approved");
  };

  const decide = (staffId, entryId, approve) => {
    saveAvailability(applyTimeOffDecision(crewAvailability, staffId, entryId, { approve, note: decisionNote }));
    setDecisionNote("");
    flash(approve ? "Time off approved" : "Time off denied");
  };

  const copyLink = async (member) => {
    const minted = ensureCrewAccessToken(crewAccessTokens, member.id);
    if (minted.created) {
      setCrewAccessTokens?.(minted.tokens);
      await persistCrewAccessTokens(minted.tokens, crewAccessTokens);
    }
    const url = crewAccessUrl(minted.entry.token);
    try { await navigator.clipboard.writeText(url); } catch { /* ignore */ }
    flash("Crew link copied");
  };

  const revokeLink = async (member) => {
    const next = revokeCrewAccessToken(crewAccessTokens, member.id);
    setCrewAccessTokens?.(next);
    await persistCrewAccessTokens(next, crewAccessTokens);
    flash("Crew link revoked");
  };

  const monthLabel = viewDate.toLocaleString("default", { month: "long", year: "numeric" });

  const grid = useMemo(() => staff || [], [staff]);

  return (
    <div style={{ fontFamily: BRAND_FONT }}>
      {toast && <div style={{ marginBottom: 12, fontWeight: 700, color: C.green }}>{toast}</div>}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12, flexWrap: "wrap", marginBottom: 18 }}>
        <div>
          <h2 style={{ fontSize: 32, fontWeight: 800, letterSpacing: "-0.03em", margin: "0 0 4px" }}>Crew availability</h2>
          <p style={{ color: C.muted, fontSize: 13, margin: 0 }}>Who is free, off, pending, or booked across both businesses. Crew requests stay pending until you approve them.</p>
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          <button type="button" onClick={() => setViewDate(new Date(year, month - 1, 1))} style={ghostBtn()}>‹</button>
          <div style={{ fontWeight: 800, minWidth: 140, textAlign: "center", paddingTop: 8 }}>{monthLabel}</div>
          <button type="button" onClick={() => setViewDate(new Date(year, month + 1, 1))} style={ghostBtn()}>›</button>
        </div>
      </div>

      <div style={{ background: C.surfaceAlt, border: `1px solid ${C.border}`, borderRadius: 16, padding: 16, marginBottom: 16 }}>
        <div style={{ fontWeight: 800, marginBottom: 8 }}>Crew announcements</div>
        <input value={announceTitle} onChange={(e) => setAnnounceTitle(e.target.value)} placeholder="Title" style={{ ...field(), marginBottom: 8 }} />
        <textarea value={announceBody} onChange={(e) => setAnnounceBody(e.target.value)} placeholder="Message for crew" rows={2} style={{ ...field(), marginBottom: 8, resize: "vertical" }} />
        <button type="button" onClick={() => {
          if (!announceBody.trim()) return;
          const next = {
            ...(crewInbox || {}),
            announcements: [{ id: `ann-${Date.now()}`, title: announceTitle || "Announcement", body: announceBody, at: new Date().toISOString(), readBy: [] }, ...((crewInbox && crewInbox.announcements) || [])],
            threads: (crewInbox && crewInbox.threads) || {},
          };
          setCrewInbox?.(next);
          setAnnounceTitle("");
          setAnnounceBody("");
          flash("Announcement posted");
        }} style={primaryBtn()}>Post announcement</button>
        {staffList.map((member) => {
          const thread = (crewInbox?.threads && (crewInbox.threads[member.id] || crewInbox.threads[String(member.id)])) || [];
          const unread = thread.filter((m) => m.from === "crew" && !m.read).length;
          if (!thread.length) return null;
          return (
            <div key={member.id} style={{ marginTop: 12, borderTop: `1px solid ${C.border}`, paddingTop: 10 }}>
              <div style={{ fontWeight: 700 }}>{member.name}{unread ? ` · ${unread} new` : ""}</div>
              {thread.slice(-4).map((msg) => <div key={msg.id} style={{ fontSize: 13, color: C.muted }}>{msg.from === "crew" ? "Crew" : "You"}: {msg.body}</div>)}
              <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
                <input value={replyDrafts[member.id] || ""} onChange={(e) => setReplyDrafts((prev) => ({ ...prev, [member.id]: e.target.value }))} placeholder="Reply" style={field()} />
                <button type="button" onClick={() => {
                  const body = String(replyDrafts[member.id] || "").trim();
                  if (!body) return;
                  const threads = { ...((crewInbox && crewInbox.threads) || {}) };
                  threads[String(member.id)] = [...(threads[String(member.id)] || threads[member.id] || []), { id: `msg-${Date.now()}`, from: "owner", body, at: new Date().toISOString(), read: false }];
                  setCrewInbox?.({ ...(crewInbox || {}), announcements: (crewInbox && crewInbox.announcements) || [], threads });
                  setReplyDrafts((prev) => ({ ...prev, [member.id]: "" }));
                }} style={primaryBtn()}>Send</button>
              </div>
            </div>
          );
        })}
      </div>

      {pending.length > 0 && (
        <div style={{ background: C.surfaceAlt, border: `1px solid ${C.border}`, borderRadius: 16, padding: 16, marginBottom: 16 }}>
          <div style={{ fontWeight: 800, marginBottom: 8 }}>Pending time-off requests</div>
          <input value={decisionNote} onChange={(e) => setDecisionNote(e.target.value)} placeholder="Optional note for approve or deny" style={field()} />
          {pending.map((row) => (
            <div key={`${row.staffId}-${row.entry.id}`} style={{ display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap", padding: "10px 0", borderTop: `1px solid ${C.border}` }}>
              <div>
                <div style={{ fontWeight: 700 }}>{row.staffName}</div>
                <div style={{ fontSize: 12, color: C.muted }}>
                  {row.kind === "recurring" ? `Every ${weekdayLabel(row.entry.weekday)}` : `${row.entry.start}${row.entry.end !== row.entry.start ? ` → ${row.entry.end}` : ""}`}
                  {row.entry.note ? ` · ${row.entry.note}` : ""}
                </div>
              </div>
              <div style={{ display: "flex", gap: 8 }}>
                <button type="button" onClick={() => decide(row.staffId, row.entry.id, true)} style={primaryBtn()}>Approve</button>
                <button type="button" onClick={() => decide(row.staffId, row.entry.id, false)} style={ghostBtn()}>Deny</button>
              </div>
            </div>
          ))}
        </div>
      )}

      <div style={{ overflowX: "auto", background: C.surfaceAlt, border: `1px solid ${C.border}`, borderRadius: 16, padding: 12, marginBottom: 16 }}>
        <div style={{ display: "grid", gridTemplateColumns: `140px repeat(${daysInMonth}, minmax(28px, 1fr))`, gap: 4, minWidth: 720 }}>
          <div />
          {Array.from({ length: daysInMonth }, (_, i) => (
            <div key={i} style={{ fontSize: 10, fontWeight: 800, color: C.muted, textAlign: "center" }}>{i + 1}</div>
          ))}
          {grid.map((member) => (
            <div key={member.id} style={{ display: "contents" }}>
              <button type="button" onClick={() => setSelectedId(member.id)} style={{ textAlign: "left", border: "none", background: String(selected?.id) === String(member.id) ? C.accentSoft : "transparent", borderRadius: 8, padding: "6px 8px", fontWeight: 700, fontSize: 12, cursor: "pointer", fontFamily: BRAND_FONT }}>
                {member.name}
                <div style={{ fontSize: 10, color: C.muted, fontWeight: 600 }}>{businessLabel(usualBusinessIdFor(member, availabilityForStaff(crewAvailability, member.id)), businesses) || "Usual business not set"}</div>
              </button>
              {Array.from({ length: daysInMonth }, (_, i) => {
                const date = `${year}-${String(month + 1).padStart(2, "0")}-${String(i + 1).padStart(2, "0")}`;
                const snap = assignmentStatusForDate({
                  staffId: member.id, date, availability: crewAvailability, staff, events, rentals, businesses,
                });
                const style = STATUS_STYLE[snap.status] || STATUS_STYLE.available;
                return (
                  <div key={date} title={`${member.name} · ${style.label}`} style={{ height: 28, borderRadius: 6, background: style.bg, color: style.color, fontSize: 9, fontWeight: 800, display: "flex", alignItems: "center", justifyContent: "center" }}>
                    {style.label[0]}
                  </div>
                );
              })}
            </div>
          ))}
        </div>
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginTop: 10, fontSize: 11, color: C.muted }}>
          {Object.values(STATUS_STYLE).map((s) => (
            <span key={s.label}><span style={{ display: "inline-block", width: 10, height: 10, borderRadius: 3, background: s.bg, marginRight: 4 }} />{s.label}</span>
          ))}
        </div>
      </div>

      {selected && selectedRow && (
        <div style={{ background: C.surfaceAlt, border: `1px solid ${C.border}`, borderRadius: 16, padding: 16 }}>
          <div style={{ fontWeight: 800, fontSize: 16, marginBottom: 8 }}>{selected.name}</div>
          <label style={{ fontSize: 12, fontWeight: 700, color: C.muted }}>Usually works for</label>
          <select
            value={usualBusinessIdFor(selected, selectedRow) || ""}
            onChange={(e) => {
              const usualBusinessId = e.target.value;
              setStaff?.((prev) => (prev || []).map((s) => String(s.id) === String(selected.id) ? { ...s, usualBusinessId } : s));
              saveAvailability({
                ...crewAvailability,
                [String(selected.id)]: { ...selectedRow, usualBusinessId },
              });
            }}
            style={{ ...field(), margin: "6px 0 12px" }}
          >
            <option value="">Not set</option>
            <option value={DJ_RAY_BUSINESS_ID}>DJ Ray Events</option>
            <option value={RENTALS_BUSINESS_ID}>Rentals & Productions</option>
            {(businesses || []).filter((b) => b.id !== DJ_RAY_BUSINESS_ID && b.id !== RENTALS_BUSINESS_ID).map((b) => (
              <option key={b.id} value={b.id}>{b.name}</option>
            ))}
          </select>

          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 14 }}>
            <button type="button" onClick={() => copyLink(selected)} style={primaryBtn()}>Copy private link</button>
            <button type="button" onClick={() => revokeLink(selected)} style={ghostBtn()}>Revoke link</button>
          </div>

          <div style={{ fontWeight: 800, marginBottom: 8 }}>Add approved time off</div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginBottom: 8 }}>
            <input type="date" value={rangeStart} onChange={(e) => setRangeStart(e.target.value)} style={field()} />
            <input type="date" value={rangeEnd} onChange={(e) => setRangeEnd(e.target.value)} style={field()} />
          </div>
          <input value={rangeNote} onChange={(e) => setRangeNote(e.target.value)} placeholder="Note" style={{ ...field(), marginBottom: 8 }} />
          <button type="button" onClick={() => addOwnerOff(false)} style={{ ...primaryBtn(), marginBottom: 10 }}>Save dates as approved</button>
          <div style={{ display: "flex", gap: 8, marginBottom: 14 }}>
            <select value={weekday} onChange={(e) => setWeekday(e.target.value)} style={field()}>
              {[0, 1, 2, 3, 4, 5, 6].map((d) => <option key={d} value={d}>{weekdayLabel(d)}</option>)}
            </select>
            <button type="button" onClick={() => addOwnerOff(true)} style={ghostBtn()}>Add weekly day off</button>
          </div>

          <div style={{ fontWeight: 800, marginBottom: 8 }}>Time off on file</div>
          {[...selectedRow.unavailable.map((e) => ({ ...e, kind: "range" })), ...selectedRow.recurringOff.map((e) => ({ ...e, kind: "recurring" }))].map((entry) => (
            <div key={entry.id} style={{ display: "flex", justifyContent: "space-between", gap: 8, padding: "8px 0", borderTop: `1px solid ${C.border}` }}>
              <div>
                <div style={{ fontWeight: 700, fontSize: 13 }}>
                  {entry.kind === "recurring" ? `Every ${weekdayLabel(entry.weekday)}` : `${entry.start}${entry.end !== entry.start ? ` → ${entry.end}` : ""}`}
                </div>
                <div style={{ fontSize: 12, color: entry.status === TIME_OFF_PENDING ? C.yellow : entry.status === "denied" ? C.red : C.green, fontWeight: 800 }}>
                  {entry.status === TIME_OFF_PENDING ? "Requested" : entry.status === "denied" ? "Denied" : "Approved"}
                  {entry.note ? ` · ${entry.note}` : ""}
                </div>
              </div>
              {entry.status === TIME_OFF_PENDING && (
                <div style={{ display: "flex", gap: 6 }}>
                  <button type="button" onClick={() => decide(selected.id, entry.id, true)} style={primaryBtn()}>Approve</button>
                  <button type="button" onClick={() => decide(selected.id, entry.id, false)} style={ghostBtn()}>Deny</button>
                </div>
              )}
            </div>
          ))}
          <div style={{ fontSize: 11, color: C.muted, marginTop: 8 }}>Today is {todayYmd()}.</div>
        </div>
      )}
    </div>
  );
}

function field() {
  return { width: "100%", boxSizing: "border-box", border: `1px solid ${C.border}`, borderRadius: 12, padding: "10px 12px", fontFamily: BRAND_FONT, fontSize: 13 };
}
function primaryBtn() {
  return { border: "none", background: C.accent, color: "#fff", borderRadius: 999, padding: "8px 14px", fontWeight: 800, cursor: "pointer", fontFamily: BRAND_FONT, minHeight: 40 };
}
function ghostBtn() {
  return { border: `1px solid ${C.border}`, background: C.surface, borderRadius: 999, padding: "8px 14px", fontWeight: 800, cursor: "pointer", fontFamily: BRAND_FONT, minHeight: 40 };
}
