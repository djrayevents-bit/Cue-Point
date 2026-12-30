import { useMemo, useState } from "react";
import { BRAND_FONT, LIGHT_THEME } from "../brand";
import {
  CREW_LOCKED_FIELDS,
  CREW_VISIBILITY_TOGGLES,
  normalizeCrewVisibility,
} from "../crewVisibility";
import { CrewAccessPage } from "./CrewPublicPages";
import { publicCrewHomePayload, jobsForStaff } from "../crewCore";

const C = LIGHT_THEME;

export default function CrewVisibilitySettings({
  visibility,
  setVisibility,
  staff = [],
  setStaff,
  events = [],
  rentals = [],
  businesses = [],
  crewAvailability = {},
  crewConfirmations = {},
}) {
  const vis = normalizeCrewVisibility(visibility);
  const [previewId, setPreviewId] = useState(staff[0]?.id || "");
  const [showPreview, setShowPreview] = useState(false);

  const previewData = useMemo(() => {
    const member = (staff || []).find((s) => String(s.id) === String(previewId)) || staff[0];
    if (!member) return null;
    const jobs = jobsForStaff({ staffId: member.id, staff, events, rentals, businesses });
    return {
      ...publicCrewHomePayload({
        staffMember: member,
        availabilityRow: crewAvailability?.[member.id] || crewAvailability?.[String(member.id)] || {},
        jobs,
        confirmations: crewConfirmations,
        businesses,
      }),
      visibility: { ...vis, ...(member.crewVisibility || {}) },
      businesses: (businesses || []).map((b) => ({ id: b.id, name: b.name, brandColor: b.brandColor })),
      openJobs: [],
      requests: [],
      inbox: { announcements: [], messages: [] },
      unread: 0,
      hours: vis.hoursEarningsTab ? { entries: [], total: 0 } : null,
      waitingOn: [],
    };
  }, [previewId, staff, events, rentals, businesses, crewAvailability, crewConfirmations, vis]);

  const setKey = (key, value) => setVisibility?.({ ...vis, [key]: value });

  return (
    <div style={{ fontFamily: BRAND_FONT, marginTop: 18 }}>
      <div style={{ background: C.surfaceAlt, border: `1px solid ${C.border}`, borderRadius: 16, padding: 16 }}>
        <div style={{ fontWeight: 800, fontSize: 16, marginBottom: 4 }}>What crew can see</div>
        <div style={{ fontSize: 13, color: C.muted, marginBottom: 12 }}>
          These defaults apply to every crew member. You can override them per person or per job.
        </div>
        {["Job essentials", "Pay and tabs"].map((group) => (
          <div key={group} style={{ marginBottom: 12 }}>
            <div style={{ fontSize: 11, fontWeight: 800, color: C.muted, letterSpacing: "0.06em", textTransform: "uppercase", marginBottom: 8 }}>{group}</div>
            {CREW_VISIBILITY_TOGGLES.filter((row) => row.group === group).map((row) => (
              <label key={row.key} style={{ display: "flex", justifyContent: "space-between", gap: 12, alignItems: "center", padding: "8px 0", borderTop: `1px solid ${C.border}`, fontSize: 14 }}>
                <span>{row.label}</span>
                <input type="checkbox" checked={vis[row.key] === true} onChange={(e) => setKey(row.key, e.target.checked)} />
              </label>
            ))}
          </div>
        ))}
        <div style={{ fontSize: 11, fontWeight: 800, color: C.muted, letterSpacing: "0.06em", textTransform: "uppercase", margin: "8px 0" }}>Protected for client privacy</div>
        {CREW_LOCKED_FIELDS.map((row) => (
          <div key={row.key} style={{ display: "flex", justifyContent: "space-between", gap: 12, padding: "8px 0", borderTop: `1px solid ${C.border}`, color: "#9CA3AF", fontSize: 14, opacity: 0.85 }}>
            <span>🔒 {row.label}</span>
            <span style={{ fontSize: 12, fontWeight: 800 }}>protected for client privacy</span>
          </div>
        ))}
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 14 }}>
          <select value={previewId} onChange={(e) => setPreviewId(e.target.value)} style={{ border: `1px solid ${C.border}`, borderRadius: 10, padding: "8px 10px", fontFamily: BRAND_FONT }}>
            {(staff || []).map((member) => <option key={member.id} value={member.id}>{member.name}</option>)}
          </select>
          <button type="button" disabled={!previewData} onClick={() => setShowPreview(true)} style={{ border: "none", background: C.accent, color: "#fff", borderRadius: 999, padding: "8px 14px", fontWeight: 800, fontFamily: BRAND_FONT, cursor: previewData ? "pointer" : "not-allowed", opacity: previewData ? 1 : 0.5 }}>
            Preview as crew
          </button>
        </div>
      </div>
      {showPreview && previewData && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(15,15,20,0.45)", zIndex: 4000, overflow: "auto" }}>
          <div style={{ maxWidth: 430, margin: "24px auto", background: C.bg, borderRadius: 20, overflow: "hidden", maxHeight: "90vh", display: "flex", flexDirection: "column" }}>
            <div style={{ display: "flex", justifyContent: "space-between", padding: 12 }}>
              <div style={{ fontWeight: 800 }}>Preview as crew</div>
              <button type="button" onClick={() => setShowPreview(false)} style={{ border: "none", background: "transparent", fontWeight: 800, cursor: "pointer" }}>Close</button>
            </div>
            <div style={{ overflow: "auto", flex: 1 }}>
              <CrewAccessPage previewData={previewData} />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export function CrewMemberVisibilityOverride({ member, setStaff }) {
  const vis = member?.crewVisibility || {};
  return (
    <div style={{ marginTop: 12 }}>
      <div style={{ fontSize: 12, fontWeight: 800, color: C.muted, marginBottom: 6 }}>Override what this person can see</div>
      {CREW_VISIBILITY_TOGGLES.map((row) => (
        <label key={row.key} style={{ display: "flex", justifyContent: "space-between", fontSize: 13, padding: "4px 0" }}>
          <span>{row.label}</span>
          <select
            value={vis[row.key] === true ? "on" : vis[row.key] === false ? "off" : "default"}
            onChange={(e) => {
              const next = { ...vis };
              if (e.target.value === "default") delete next[row.key];
              else next[row.key] = e.target.value === "on";
              setStaff?.((prev) => (prev || []).map((s) => String(s.id) === String(member.id) ? { ...s, crewVisibility: next } : s));
            }}
          >
            <option value="default">Use default</option>
            <option value="on">On</option>
            <option value="off">Off</option>
          </select>
        </label>
      ))}
    </div>
  );
}
