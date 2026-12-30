import { LIGHT_THEME } from "../brand";
import { assignmentWarnings } from "../crewCore";

const C = LIGHT_THEME;

const LEVEL_COLOR = {
  off: C.red,
  booked: C.orange,
  overlap: C.red,
  turnaround: C.orange,
  pending: C.yellow,
  available: C.green,
};

export function crewStatusLabel(status) {
  if (status === "off") return "Marked off";
  if (status === "booked") return "Already booked";
  if (status === "pending") return "Time off requested";
  return "Available";
}

export default function CrewAssignHint({
  member,
  date,
  callTime,
  wrapTime,
  availability,
  staff,
  events,
  rentals,
  businesses,
  excludeJobKey,
}) {
  if (!member || !date) return null;
  const snap = assignmentWarnings({
    staffId: member.id,
    date,
    callTime,
    wrapTime,
    availability,
    staff,
    events,
    rentals,
    businesses,
    excludeJobKey,
  });
  const color = LEVEL_COLOR[snap.status] || C.muted;
  return (
    <div style={{ marginTop: 6 }}>
      <div style={{ fontSize: 11, fontWeight: 800, color }}>{crewStatusLabel(snap.status)}</div>
      {snap.warnings.map((warn) => (
        <div key={warn.message} style={{ fontSize: 11, color: LEVEL_COLOR[warn.level] || C.muted, marginTop: 2, lineHeight: 1.35 }}>
          {warn.message}
        </div>
      ))}
    </div>
  );
}

export function confirmCrewOverride(member, snap) {
  if (!snap?.warnings?.length) return true;
  const lines = snap.warnings.map((w) => `• ${w.message}`).join("\n");
  return window.confirm(
    `${member?.name || "This person"} has a crew warning for this date:\n\n${lines}\n\nAssign anyway?`,
  );
}
