import { useMemo, useState } from "react";
import { BRAND_FONT, LIGHT_THEME } from "../brand";
import {
  applyTimeOffDecision,
  assignmentWarnings,
  confirmationFor,
  eventAssignedStaffIds,
  jobKey,
  pendingTimeOffRequests,
  rentalCrewStaffIds,
  staffCallTime,
  staffWrapTime,
  todayYmd,
  usualBusinessIdFor,
  ymd,
} from "../crewCore";
import { DJ_RAY_BUSINESS_ID, RENTALS_BUSINESS_ID, recordBusinessId } from "../businesses";
import { crewAccessUrl, ensureCrewAccessToken, persistCrewAccessTokens } from "../crewTokens";

const C = LIGHT_THEME;
const DJ = "#6C4DF6";
const RENT = "#2563EB";

function addDays(iso, n) {
  const d = new Date(`${iso}T12:00:00`);
  d.setDate(d.getDate() + n);
  return ymd(d);
}
function weekStart(iso) {
  const d = new Date(`${iso}T12:00:00`);
  return addDays(iso, -d.getDay());
}
function clock(value) {
  const raw = String(value || "");
  if (!raw) return "";
  const m = raw.match(/^(\d{1,2}):(\d{2})/);
  if (!m) return raw;
  let h = Number(m[1]);
  const ap = h >= 12 ? "PM" : "AM";
  h = h % 12 || 12;
  return `${h}:${m[2]} ${ap}`;
}

export default function CrewAvailabilityPage({
  staff = [],
  events = [],
  rentals = [],
  setEvents,
  setRentals,
  businesses = [],
  crewAvailability = {},
  setCrewAvailability,
  crewConfirmations = {},
  crewRequests = [],
  setCrewRequests,
  crewInbox = {},
  setCrewInbox,
  crewAccessTokens = {},
  setCrewAccessTokens,
}) {
  const [anchor, setAnchor] = useState(todayYmd());
  const [biz, setBiz] = useState("all");
  const [role, setRole] = useState("all");
  const [query, setQuery] = useState("");
  const [conflictsOnly, setConflictsOnly] = useState(false);
  const [selected, setSelected] = useState(null);
  const [dragCrew, setDragCrew] = useState(null);
  const [pending, setPending] = useState(null);
  const [panel, setPanel] = useState("schedule");
  const [chatId, setChatId] = useState(staff[0]?.id || null);
  const [draft, setDraft] = useState("");
  const [blast, setBlast] = useState("");
  const [audience, setAudience] = useState("all");
  const [customIds, setCustomIds] = useState([]);
  const [sendOpen, setSendOpen] = useState(false);
  const [toast, setToast] = useState("");

  const start = weekStart(anchor);
  const days = Array.from({ length: 7 }, (_, i) => addDays(start, i));

  const jobs = useMemo(() => {
    const rows = [];
    for (const ev of events || []) {
      if (!ev || ev.status === "Cancelled" || ev.status === "Lost") continue;
      const date = ymd(ev.date);
      if (!date) continue;
      const ids = eventAssignedStaffIds(ev, staff);
      rows.push({
        kind: "event",
        id: ev.id,
        key: jobKey("event", ev.id),
        title: ev.name || ev.client || "Event",
        date,
        call: staffCallTime(null, ev) || ev.startTime || "",
        end: ev.endTime || "",
        venue: ev.venue || "",
        businessId: recordBusinessId(ev) || ev.businessId || DJ_RAY_BUSINESS_ID,
        staffIds: ids,
      });
    }
    for (const rental of rentals || []) {
      if (!rental || rental.status === "Cancelled") continue;
      const date = ymd(rental.startDate);
      if (!date) continue;
      rows.push({
        kind: "rental",
        id: rental.id,
        key: jobKey("rental", rental.id),
        title: rental.eventName || rental.name || "Rental",
        date,
        call: rental.pickupTime || "",
        end: rental.returnTime || "",
        venue: rental.venue || rental.address || "",
        businessId: recordBusinessId(rental) || rental.businessId || RENTALS_BUSINESS_ID,
        staffIds: rentalCrewStaffIds(rental),
      });
    }
    return rows;
  }, [events, rentals, staff]);

  const weekJobs = jobs.filter((job) => days.includes(job.date) && (biz === "all" || job.businessId === biz));
  const roles = [...new Set((staff || []).map((s) => s.role).filter(Boolean))];
  const visibleCrew = (staff || []).filter((member) => {
    if (query && !String(member.name || "").toLowerCase().includes(query.toLowerCase())) return false;
    if (role !== "all" && member.role !== role) return false;
    if (conflictsOnly) {
      const hit = weekJobs.some((job) => job.staffIds.includes(String(member.id)) && warningsFor(member.id, job).length);
      if (!hit) return false;
    }
    return true;
  });

  function warningsFor(staffId, job) {
    const member = (staff || []).find((s) => String(s.id) === String(staffId));
    const result = assignmentWarnings({
      staffId,
      date: job.date,
      callTime: job.kind === "event" ? staffCallTime(member, events.find((e) => String(e.id) === String(job.id))) : job.call,
      wrapTime: job.kind === "event" ? staffWrapTime(member, events.find((e) => String(e.id) === String(job.id))) : job.end,
      availability: crewAvailability,
      staff,
      events,
      rentals,
      businesses,
      excludeJobKey: job.staffIds.includes(String(staffId)) ? job.key : null,
    });
    return result.warnings || [];
  }

  function assign(job, staffId, override) {
    const warns = warningsFor(staffId, job);
    if (warns.length && !override) {
      setPending({ job, staffId, warns });
      return;
    }
    if (job.kind === "event") {
      setEvents?.((prev) => (prev || []).map((ev) => {
        if (String(ev.id) !== String(job.id)) return ev;
        const ids = [...new Set([...(ev.assignedStaffIds || []).map(String), String(staffId)])];
        return { ...ev, assignedStaffIds: ids };
      }));
    } else {
      setRentals?.((prev) => (prev || []).map((rental) => {
        if (String(rental.id) !== String(job.id)) return rental;
        const crew = [...(rental.crew || [])];
        if (!crew.some((row) => String(row.staffId) === String(staffId))) crew.push({ staffId, name: (staff || []).find((s) => String(s.id) === String(staffId))?.name || "" });
        return { ...rental, crew };
      }));
    }
    setPending(null);
    setToast("Assigned. They can confirm from their crew link.");
  }

  function unassign(job, staffId) {
    if (job.kind === "event") {
      setEvents?.((prev) => (prev || []).map((ev) => String(ev.id) === String(job.id)
        ? { ...ev, assignedStaffIds: (ev.assignedStaffIds || []).filter((id) => String(id) !== String(staffId)) }
        : ev));
    } else {
      setRentals?.((prev) => (prev || []).map((rental) => String(rental.id) === String(job.id)
        ? { ...rental, crew: (rental.crew || []).filter((row) => String(row.staffId) !== String(staffId)) }
        : rental));
    }
  }

  const pendingOff = pendingTimeOffRequests(crewAvailability, staff);
  const pendingSwaps = (crewRequests || []).filter((row) => row.status === "pending" || !row.status);
  const openJobs = weekJobs.filter((job) => job.staffIds.length === 0);

  const threads = crewInbox?.threads || {};
  const announcements = Array.isArray(crewInbox?.announcements) ? crewInbox.announcements : [];
  const unread = (staff || []).reduce((n, member) => n + ((threads[member.id] || threads[String(member.id)] || []).filter((m) => m.from === "crew" && !m.read).length), 0);

  function sendChat(staffId, text) {
    if (!text.trim()) return;
    const key = String(staffId);
    const nextThreads = { ...threads, [key]: [...(threads[key] || threads[staffId] || []), { id: `msg-${Date.now()}`, from: "owner", body: text.trim(), at: new Date().toISOString(), read: false }] };
    setCrewInbox?.({ ...(crewInbox || {}), threads: nextThreads, announcements });
    setDraft("");
  }

  function blastRecipients() {
    if (audience === "all") return staff;
    if (audience === "business") return staff.filter((s) => usualBusinessIdFor(s, crewAvailability[s.id] || crewAvailability[String(s.id)]) === biz || s.usualBusinessId === DJ_RAY_BUSINESS_ID);
    if (audience === "role") return staff.filter((s) => s.role === role || role === "all");
    if (audience === "day") return staff.filter((s) => weekJobs.some((job) => job.date === anchor && job.staffIds.includes(String(s.id))));
    if (audience === "job" && selected) return staff.filter((s) => selected.staffIds.includes(String(s.id)));
    return staff.filter((s) => customIds.includes(String(s.id)));
  }

  function sendBlast() {
    const people = blastRecipients();
    if (!blast.trim() || !people.length) return;
    const row = {
      id: `blast-${Date.now()}`,
      title: "Crew message",
      body: blast.trim(),
      at: new Date().toISOString(),
      audience,
      recipientIds: people.map((s) => String(s.id)),
      readBy: [],
    };
    setCrewInbox?.({ ...(crewInbox || {}), threads, announcements: [row, ...announcements] });
    setBlast("");
    setToast(`Sent to ${people.length} crew.`);
  }

  const selectedJob = selected;
  const bizColor = (id) => (id === RENTALS_BUSINESS_ID ? RENT : DJ);

  return (
    <div style={{ fontFamily: BRAND_FONT, color: C.text }}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap", marginBottom: 12 }}>
        <div>
          <div style={{ fontSize: 28, fontWeight: 800 }}>Crew scheduling</div>
          <div style={{ fontSize: 13, color: C.muted }}>Week of {start}</div>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button type="button" onClick={() => setPanel(panel === "requests" ? "schedule" : "requests")} style={ghost()}>Requests {pendingOff.length + pendingSwaps.length ? `(${pendingOff.length + pendingSwaps.length})` : ""}</button>
          <button type="button" onClick={() => setPanel("messages")} style={ghost()}>Messages {unread ? `(${unread})` : ""}</button>
          <button type="button" onClick={() => setSendOpen(true)} style={primary()}>Send schedule</button>
        </div>
      </div>
      {toast ? <div style={{ background: C.text, color: "#fff", borderRadius: 12, padding: "8px 12px", marginBottom: 10 }}>{toast}</div> : null}

      {panel === "messages" ? (
        <div>
          <button type="button" onClick={() => setPanel("schedule")} style={ghost()}>Back to schedule</button>
          <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginTop: 12 }}>
            <div style={{ flex: "1 1 240px", background: "#fff", border: `1px solid ${C.border}`, borderRadius: 16, padding: 10 }}>
              {(staff || []).map((member) => (
                <button key={member.id} type="button" onClick={() => setChatId(member.id)} style={{ display: "block", width: "100%", textAlign: "left", border: "none", background: String(chatId) === String(member.id) ? C.accentSoft : "transparent", borderRadius: 10, padding: 8, cursor: "pointer", fontFamily: BRAND_FONT }}>
                  <b>{member.name}</b>
                  <div style={{ fontSize: 12, color: C.muted }}>{member.role || "Crew"}</div>
                </button>
              ))}
            </div>
            <div style={{ flex: "2 1 320px", background: "#fff", border: `1px solid ${C.border}`, borderRadius: 16, padding: 12 }}>
              <div style={{ fontWeight: 800, marginBottom: 8 }}>{(staff || []).find((s) => String(s.id) === String(chatId))?.name || "Conversation"}</div>
              {((threads[chatId] || threads[String(chatId)] || [])).map((msg) => (
                <div key={msg.id} style={{ marginBottom: 8, textAlign: msg.from === "owner" ? "right" : "left" }}>
                  <div style={{ display: "inline-block", background: msg.from === "owner" ? DJ : C.bg, color: msg.from === "owner" ? "#fff" : C.text, borderRadius: 12, padding: "8px 10px", maxWidth: "85%" }}>{msg.body}</div>
                </div>
              ))}
              <textarea value={draft} onChange={(e) => setDraft(e.target.value)} rows={2} placeholder="Message this crew member" style={field()} />
              <button type="button" onClick={() => sendChat(chatId, draft)} style={{ ...primary(), marginTop: 8 }}>Send</button>
            </div>
            <div style={{ flex: "1 1 280px", background: "#fff", border: `1px solid ${C.border}`, borderRadius: 16, padding: 12 }}>
              <div style={{ fontWeight: 800, marginBottom: 8 }}>Blast message</div>
              <select value={audience} onChange={(e) => setAudience(e.target.value)} style={field()}>
                <option value="all">Everyone</option>
                <option value="business">Business</option>
                <option value="role">Role</option>
                <option value="day">This day</option>
                <option value="job">Selected job</option>
                <option value="custom">Custom</option>
              </select>
              {audience === "custom" ? (staff || []).map((member) => (
                <label key={member.id} style={{ display: "block", fontSize: 13 }}>
                  <input type="checkbox" checked={customIds.includes(String(member.id))} onChange={() => setCustomIds((ids) => ids.includes(String(member.id)) ? ids.filter((id) => id !== String(member.id)) : [...ids, String(member.id)])} /> {member.name}
                </label>
              )) : null}
              <textarea value={blast} onChange={(e) => setBlast(e.target.value)} rows={3} style={{ ...field(), marginTop: 8 }} />
              <button type="button" onClick={sendBlast} style={{ ...primary(), marginTop: 8 }}>Send blast</button>
              {announcements.map((row) => (
                <div key={row.id} style={{ borderTop: `1px solid ${C.border}`, marginTop: 8, paddingTop: 8, fontSize: 13 }}>
                  <div>{row.body}</div>
                  <div style={{ color: C.muted }}>Read by {(row.readBy || []).length} of {(row.recipientIds || staff).length}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      ) : (
        <>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 10 }}>
            <button type="button" onClick={() => setAnchor(addDays(anchor, -7))} style={ghost()}>‹</button>
            <button type="button" onClick={() => setAnchor(todayYmd())} style={ghost()}>This week</button>
            <button type="button" onClick={() => setAnchor(addDays(anchor, 7))} style={ghost()}>›</button>
            <select value={biz} onChange={(e) => setBiz(e.target.value)} style={field()}>
              <option value="all">All businesses</option>
              <option value={DJ_RAY_BUSINESS_ID}>DJ Ray Events</option>
              <option value={RENTALS_BUSINESS_ID}>Rentals & Productions</option>
            </select>
            <select value={role} onChange={(e) => setRole(e.target.value)} style={field()}>
              <option value="all">All roles</option>
              {roles.map((r) => <option key={r} value={r}>{r}</option>)}
            </select>
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search crew" style={field()} />
            <button type="button" onClick={() => setConflictsOnly((v) => !v)} style={conflictsOnly ? primary() : ghost()}>Only conflicts</button>
          </div>

          {pending ? (
            <div style={{ background: "#FFF4E5", borderRadius: 12, padding: 12, marginBottom: 10 }}>
              <b>Warning before assigning</b>
              {pending.warns.map((w) => <div key={w.message || w.text}>⚠ {w.message || w.text}</div>)}
              <button type="button" onClick={() => setPending(null)} style={ghost()}>Cancel</button>
              <button type="button" onClick={() => assign(pending.job, pending.staffId, true)} style={primary()}>Assign anyway</button>
            </div>
          ) : null}

          <div style={{ display: "flex", gap: 12, alignItems: "flex-start", flexWrap: "wrap" }}>
            <div style={{ flex: "1 1 640px", overflowX: "auto", background: "#fff", border: `1px solid ${C.border}`, borderRadius: 16 }}>
              <div style={{ display: "grid", gridTemplateColumns: `150px repeat(7, minmax(120px, 1fr))`, minWidth: 980 }}>
                <div style={{ padding: 8, fontWeight: 800, fontSize: 11, color: C.muted }}>CREW</div>
                {days.map((day) => <div key={day} style={{ padding: 8, textAlign: "center", fontWeight: 800, borderLeft: `1px solid ${C.border}` }}>{day.slice(5)}</div>)}
                <div style={{ padding: 8, background: "#FAFAFC", fontWeight: 800 }}>Open jobs</div>
                {days.map((day) => (
                  <div key={`open-${day}`} onDragOver={(e) => e.preventDefault()} style={{ padding: 6, background: "#FAFAFC", borderLeft: `1px solid ${C.border}`, minHeight: 48 }}>
                    {openJobs.filter((job) => job.date === day).map((job) => (
                      <button key={job.key} type="button" onClick={() => setSelected(job)} onDrop={(e) => { e.preventDefault(); if (dragCrew) assign(job, dragCrew, false); }} style={{ display: "block", width: "100%", textAlign: "left", border: `1.5px dashed ${bizColor(job.businessId)}`, borderRadius: 10, padding: 6, marginBottom: 4, background: "#fff", cursor: "pointer", fontFamily: BRAND_FONT }}>
                        <div style={{ fontSize: 11, fontWeight: 800, color: bizColor(job.businessId) }}>{clock(job.call)}</div>
                        <div style={{ fontSize: 12, fontWeight: 800 }}>{job.title}</div>
                      </button>
                    ))}
                  </div>
                ))}
                {visibleCrew.map((member) => (
                  <div key={member.id} style={{ display: "contents" }}>
                    <div draggable onDragStart={() => setDragCrew(member.id)} style={{ padding: 8, borderTop: `1px solid ${C.border}`, cursor: "grab" }}>
                      <div style={{ fontWeight: 800, fontSize: 13 }}>{member.name}</div>
                      <div style={{ fontSize: 11, color: C.muted }}>{member.role || "Crew"}</div>
                      <button type="button" onClick={async () => {
                        const minted = ensureCrewAccessToken(crewAccessTokens, member.id);
                        setCrewAccessTokens?.(minted.tokens);
                        await persistCrewAccessTokens?.(minted.tokens, crewAccessTokens);
                        const url = crewAccessUrl(minted.entry?.token);
                        if (url) navigator.clipboard?.writeText(url);
                        setToast("Private crew link copied.");
                      }} style={{ ...ghost(), marginTop: 4, padding: "4px 8px", minHeight: 28, fontSize: 11 }}>Copy link</button>
                    </div>
                    {days.map((day) => {
                      const mine = weekJobs.filter((job) => job.date === day && job.staffIds.includes(String(member.id)));
                      return (
                        <div key={member.id + day} style={{ padding: 6, borderTop: `1px solid ${C.border}`, borderLeft: `1px solid ${C.border}`, minHeight: 64 }}>
                          {mine.map((job) => {
                            const conf = confirmationFor(crewConfirmations, job.key, member.id);
                            const warns = warningsFor(member.id, job);
                            return (
                              <button key={job.key} type="button" onClick={() => setSelected(job)} style={{ display: "block", width: "100%", textAlign: "left", border: "none", borderLeft: `4px solid ${bizColor(job.businessId)}`, background: job.businessId === RENTALS_BUSINESS_ID ? "#E8F4FC" : "#EFEBFF", borderRadius: 10, padding: 6, marginBottom: 4, cursor: "pointer", fontFamily: BRAND_FONT }}>
                                <div style={{ fontSize: 11, fontWeight: 800 }}>{clock(job.call)} · {conf.status === "confirmed" ? "✓" : conf.status === "declined" ? "✕" : "●"}</div>
                                <div style={{ fontSize: 12, fontWeight: 800 }}>{job.title}</div>
                                {warns[0] ? <div style={{ fontSize: 10, color: C.red, fontWeight: 800 }}>⚠ {warns[0].message}</div> : null}
                              </button>
                            );
                          })}
                        </div>
                      );
                    })}
                  </div>
                ))}
                <div style={{ padding: 8, background: "#FAFAFC", fontWeight: 800, fontSize: 11 }}>DAY TOTALS</div>
                {days.map((day) => {
                  const dayJobs = weekJobs.filter((job) => job.date === day);
                  const booked = new Set(dayJobs.flatMap((job) => job.staffIds)).size;
                  const open = dayJobs.filter((job) => !job.staffIds.length).length;
                  return <div key={`tot-${day}`} style={{ padding: 8, background: "#FAFAFC", borderLeft: `1px solid ${C.border}`, fontSize: 11, color: C.muted }}>{dayJobs.length} jobs · {booked} crew · {open} open</div>;
                })}
              </div>
            </div>
            <div style={{ flex: "1 1 260px", display: "flex", flexDirection: "column", gap: 12 }}>
              {selectedJob ? (
                <div style={{ background: "#fff", border: `1.5px solid ${DJ}`, borderRadius: 16, padding: 12 }}>
                  <div style={{ fontWeight: 900 }}>{selectedJob.title}</div>
                  <div style={{ fontSize: 12, color: C.muted }}>{selectedJob.date} · {clock(selectedJob.call)} · {selectedJob.venue}</div>
                  {(selectedJob.staffIds.length ? selectedJob.staffIds : []).map((id) => {
                    const member = staff.find((s) => String(s.id) === String(id));
                    return (
                      <div key={id} style={{ display: "flex", justifyContent: "space-between", gap: 8, padding: "6px 0" }}>
                        <span>{member?.name || "Crew"}</span>
                        <button type="button" onClick={() => unassign(selectedJob, id)} style={ghost()}>Remove</button>
                      </div>
                    );
                  })}
                  <select defaultValue="" onChange={(e) => { if (e.target.value) assign(selectedJob, e.target.value, false); }} style={{ ...field(), marginTop: 8 }}>
                    <option value="">Assign crew</option>
                    {staff.map((member) => <option key={member.id} value={member.id}>{member.name}</option>)}
                  </select>
                  <button type="button" onClick={() => { setAudience("job"); setPanel("messages"); setBlast(`Reminder for ${selectedJob.title} on ${selectedJob.date}.`); }} style={{ ...primary(), width: "100%", marginTop: 8 }}>Message this crew</button>
                </div>
              ) : null}
              <div style={{ background: "#fff", border: `1px solid ${C.border}`, borderRadius: 16, padding: 12 }}>
                <div style={{ fontWeight: 900, marginBottom: 8 }}>Requests</div>
                {pendingOff.map((row) => (
                  <div key={row.entry.id} style={{ marginBottom: 8 }}>
                    <div style={{ fontWeight: 800, fontSize: 13 }}>{row.staffName}</div>
                    <div style={{ fontSize: 12, color: C.muted }}>{row.entry.start} · {row.entry.note || "Time off"}</div>
                    <button type="button" onClick={() => setCrewAvailability?.(applyTimeOffDecision(crewAvailability, row.staffId, row.entry.id, { approve: true }))} style={ghost()}>Approve</button>
                    <button type="button" onClick={() => setCrewAvailability?.(applyTimeOffDecision(crewAvailability, row.staffId, row.entry.id, { approve: false }))} style={ghost()}>Deny</button>
                  </div>
                ))}
                {pendingSwaps.map((row) => (
                  <div key={row.id} style={{ fontSize: 13, marginBottom: 8 }}>
                    {row.staffName || "Crew"} · {row.kind || row.type || "Request"} · {row.note || row.reason || ""}
                    <button type="button" onClick={() => setCrewRequests?.((prev) => (prev || []).map((item) => item.id === row.id ? { ...item, status: "approved" } : item))} style={ghost()}>Approve</button>
                    <button type="button" onClick={() => setCrewRequests?.((prev) => (prev || []).map((item) => item.id === row.id ? { ...item, status: "denied" } : item))} style={ghost()}>Deny</button>
                  </div>
                ))}
                {!pendingOff.length && !pendingSwaps.length ? <div style={{ fontSize: 12, color: C.muted }}>No requests waiting.</div> : null}
              </div>
            </div>
          </div>
        </>
      )}

      {sendOpen ? (
        <div style={{ background: "#fff", border: `1.5px solid ${DJ}`, borderRadius: 16, padding: 14, marginTop: 12 }}>
          <div style={{ fontWeight: 900, marginBottom: 8 }}>Send schedule preview</div>
          {staff.filter((member) => weekJobs.some((job) => job.staffIds.includes(String(member.id)))).map((member) => (
            <div key={member.id} style={{ fontSize: 13, marginBottom: 6 }}>
              <b>{member.name}</b>
              {weekJobs.filter((job) => job.staffIds.includes(String(member.id))).map((job) => <div key={job.key}>{job.date} · {clock(job.call)} · {job.title}</div>)}
            </div>
          ))}
          <button type="button" onClick={() => {
            const announcementsNext = [...announcements];
            for (const member of staff) {
              const mine = weekJobs.filter((job) => job.staffIds.includes(String(member.id)));
              if (!mine.length) continue;
              announcementsNext.unshift({
                id: `sched-${member.id}-${Date.now()}`,
                title: "Your schedule",
                body: mine.map((job) => `${job.date} ${clock(job.call)} ${job.title}`).join("\n"),
                at: new Date().toISOString(),
                recipientIds: [String(member.id)],
                readBy: [],
              });
            }
            setCrewInbox?.({ ...(crewInbox || {}), threads, announcements: announcementsNext });
            setSendOpen(false);
            setToast("Schedule posted to crew inboxes.");
          }} style={primary()}>Send to crew</button>
          <button type="button" onClick={() => setSendOpen(false)} style={ghost()}>Close</button>
        </div>
      ) : null}
    </div>
  );
}

function field() {
  return { border: `1px solid ${C.border}`, borderRadius: 12, padding: "8px 10px", fontFamily: BRAND_FONT, fontSize: 13, background: "#fff" };
}
function primary() {
  return { border: "none", background: C.accent, color: "#fff", borderRadius: 999, padding: "8px 14px", fontWeight: 800, cursor: "pointer", fontFamily: BRAND_FONT };
}
function ghost() {
  return { border: `1px solid ${C.border}`, background: "#fff", borderRadius: 999, padding: "8px 12px", fontWeight: 800, cursor: "pointer", fontFamily: BRAND_FONT, marginRight: 6 };
}
