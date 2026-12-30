import { useState } from "react";
import { BRAND_FONT, LIGHT_THEME } from "../brand";
import {
  confirmationFor,
  eventAssignedStaffIds,
  jobCrewConflicts,
  jobKey,
  rentalCrewStaffIds,
  sheetSettingsFor,
} from "../crewCore";
import {
  crewSheetUrl,
  ensureCrewSheetToken,
  persistCrewSheetTokens,
} from "../crewTokens";
import { buildCrewSheetPdfBlob } from "../crewPdf";
import { exportPdfBlob } from "../pdfShare";
import { emailOptedOut } from "../contactPrivacy";
import { CREW_VISIBILITY_TOGGLES, resolveCrewVisibility } from "../crewVisibility";

const C = LIGHT_THEME;

export default function CrewJobPanel({
  kind = "event",
  job,
  staff = [],
  events = [],
  rentals = [],
  availability = {},
  confirmations = {},
  setConfirmations,
  sheetSettings = {},
  setSheetSettings,
  sheetTokens = {},
  setSheetTokens,
  businesses = [],
  profile = {},
  equipment = [],
  timelines = {},
  payroll = [],
  crewVisibility = {},
  crewOpenJobs = {},
  setCrewOpenJobs,
  crewNote = "",
  setCrewNote,
}) {
  const [toast, setToast] = useState("");
  const [busy, setBusy] = useState("");
  if (!job) return null;
  const key = jobKey(kind, job.id);
  const ids = kind === "rental" ? rentalCrewStaffIds(job) : eventAssignedStaffIds(job, staff);
  const members = ids.map((id) => (staff || []).find((s) => String(s.id) === String(id))).filter(Boolean);
  const settings = sheetSettingsFor(sheetSettings, key);
  const vis = resolveCrewVisibility({ globalVisibility: crewVisibility, jobSettings: settings });
  const openRow = crewOpenJobs?.[key] || {};
  const conflicts = jobCrewConflicts({ kind, job, staff, events, rentals, availability, businesses });
  const jobDate = kind === "rental" ? job.startDate : job.date;

  const flash = (msg) => {
    setToast(msg);
    setTimeout(() => setToast(""), 2200);
  };

  const patchSettings = (patch) => {
    const next = {
      ...(sheetSettings || {}),
      [key]: { ...settings, ...patch, showPay: patch.showPay || settings.showPay },
    };
    setSheetSettings?.(next);
  };

  const sendSheet = async (member) => {
    setBusy(String(member.id));
    try {
      const minted = ensureCrewSheetToken(sheetTokens, { kind, jobId: job.id, staffId: member.id, jobDate });
      if (minted.created) {
        setSheetTokens?.(minted.tokens);
        await persistCrewSheetTokens(minted.tokens, sheetTokens);
      }
      const url = crewSheetUrl(minted.entry.token);
      try { await navigator.clipboard.writeText(url); } catch { /* ignore */ }
      flash("Crew sheet link copied");
      return url;
    } catch (err) {
      flash(err.message || "Could not make that link");
      return "";
    } finally {
      setBusy("");
    }
  };

  const emailSheet = async (member) => {
    if (!member.email) {
      flash("This crew member has no email");
      return;
    }
    if (emailOptedOut(member)) {
      flash("This crew member opted out of email");
      return;
    }
    const url = await sendSheet(member);
    if (!url) return;
    try {
      const { data: { session } } = await (await import("../supabase.js")).supabase.auth.getSession();
      const res = await fetch("/api/send-email", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${session?.access_token || ""}`,
        },
        body: JSON.stringify({
          to: member.email,
          subject: `Crew sheet: ${job.name || job.eventName || "your job"}`,
          text: `Here is your private crew sheet:\n${url}\n\nThis link expires a few days after the job.`,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Could not send email");
      flash("Crew sheet emailed");
    } catch (err) {
      flash(err.message || "Link copied. Email was not sent.");
    }
  };

  const downloadPdf = async (member) => {
    setBusy(`pdf-${member.id}`);
    try {
      const { blob, filename } = await buildCrewSheetPdfBlob({
        kind,
        job,
        staffMember: member,
        staff,
        equipment,
        timelines,
        businesses,
        profile,
        payroll,
        settings,
        crewVisibility,
      });
      await exportPdfBlob(blob, filename, { dialogTitle: "Share crew sheet" });
    } catch (err) {
      flash(err.message || "Could not make that PDF");
    } finally {
      setBusy("");
    }
  };

  return (
    <div style={{ background: C.surfaceAlt, border: `1px solid ${C.border}`, borderRadius: 16, padding: 16, marginTop: 16, fontFamily: BRAND_FONT }}>
      <div style={{ fontWeight: 800, fontSize: 15, marginBottom: 6 }}>Crew confirmations & sheets</div>
      <div style={{ fontSize: 12, color: C.muted, marginBottom: 12 }}>
        Crew reply from their private link. Sheets hide pay, client contacts, and internal notes unless you turn those on.
      </div>
      {toast && <div style={{ fontSize: 12, fontWeight: 700, color: C.green, marginBottom: 8 }}>{toast}</div>}
      {conflicts.length > 0 && (
        <div style={{ background: "#FEF2F2", borderRadius: 12, padding: 10, marginBottom: 12 }}>
          {conflicts.map((row) => (
            <div key={row.staffId} style={{ fontSize: 12, color: C.red, marginBottom: 4 }}>
              {row.name}: {row.warnings.map((w) => w.message).join(" · ")}
            </div>
          ))}
        </div>
      )}
      <label style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 13, marginBottom: 8 }}>
        <input type="checkbox" checked={openRow.open === true} onChange={(e) => setCrewOpenJobs?.({ ...(crewOpenJobs || {}), [key]: { ...(openRow || {}), open: e.target.checked } })} />
        Open this job to crew
      </label>
      <label style={{ display: "block", fontSize: 12, fontWeight: 700, color: C.muted, marginBottom: 6 }}>Note from owner for crew</label>
      <input value={crewNote || job.crewNote || ""} onChange={(e) => setCrewNote?.(e.target.value)} placeholder="Shown on the crew sheet if owner notes are on" style={{ width: "100%", boxSizing: "border-box", border: `1px solid ${C.border}`, borderRadius: 10, padding: "8px 10px", marginBottom: 10, fontFamily: BRAND_FONT }} />
      <div style={{ fontSize: 12, fontWeight: 800, color: C.muted, marginBottom: 6 }}>What crew can see on this job</div>
      {CREW_VISIBILITY_TOGGLES.filter((row) => row.group === "Job essentials" || row.key === "ownPay").map((row) => (
        <label key={row.key} style={{ display: "flex", justifyContent: "space-between", gap: 8, fontSize: 13, marginBottom: 6 }}>
          <span>{row.label}</span>
          <input
            type="checkbox"
            checked={vis[row.key] === true}
            onChange={(e) => patchSettings({
              visibility: { ...(settings.visibility || {}), [row.key]: e.target.checked },
              shareClientContact: row.key === "clientDayOfContact" ? e.target.checked : settings.shareClientContact,
              shareCrewPhones: row.key === "otherCrewPhones" ? e.target.checked : settings.shareCrewPhones,
            })}
          />
        </label>
      ))}
      {members.length === 0 ? (
        <div style={{ fontSize: 13, color: C.muted }}>No staff assigned yet.</div>
      ) : members.map((member) => {
        const conf = confirmationFor(confirmations, key, member.id);
        const showPay = settings.showPay?.[member.id] === true || settings.showPay?.[String(member.id)] === true;
        return (
          <div key={member.id} style={{ borderTop: `1px solid ${C.border}`, padding: "12px 0" }}>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
              <div>
                <div style={{ fontWeight: 700 }}>{member.name}</div>
                <div style={{ fontSize: 12, fontWeight: 800, color: conf.status === "confirmed" ? C.green : conf.status === "declined" ? C.red : C.yellow }}>
                  {conf.status === "confirmed" ? "Confirmed" : conf.status === "declined" ? "Declined" : "Pending"}
                  {conf.note ? ` · ${conf.note}` : ""}
                </div>
              </div>
              <label style={{ fontSize: 12, display: "flex", gap: 6, alignItems: "center" }}>
                <input
                  type="checkbox"
                  checked={showPay}
                  onChange={(e) => patchSettings({ showPay: { ...settings.showPay, [member.id]: e.target.checked } })}
                />
                Show their pay
              </label>
            </div>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 8 }}>
              <button type="button" disabled={!!busy} onClick={() => sendSheet(member)} style={btn()}>Send crew sheet</button>
              <button type="button" disabled={!!busy} onClick={() => emailSheet(member)} style={btn()}>Email link</button>
              <button type="button" disabled={!!busy} onClick={() => downloadPdf(member)} style={btn()}>Crew sheet PDF</button>
            </div>
          </div>
        );
      })}
    </div>
  );
}

function btn() {
  return {
    border: `1px solid ${C.border}`,
    background: C.surface,
    borderRadius: 999,
    padding: "8px 12px",
    fontWeight: 700,
    fontSize: 12,
    cursor: "pointer",
    fontFamily: BRAND_FONT,
  };
}
