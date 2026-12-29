/** Client helpers for the limited partner login. Role comes from app_metadata only. */

export const PARTNER_ROLE = "partner";
export const OWNER_EMAIL = "djrayevents@gmail.com";

export function userRole(user) {
  return String(user?.app_metadata?.role || "").trim().toLowerCase();
}

export function isPartnerUser(user) {
  return userRole(user) === PARTNER_ROLE;
}

export function isOwnerUser(user) {
  if (!user) return false;
  if (userRole(user) === "superadmin") return true;
  return String(user.email || "").trim().toLowerCase() === OWNER_EMAIL;
}

export const PARTNER_STATUS_LABELS = {
  submitted: "Waiting on owner",
  pending_partner_approval: "Pending partner approval",
  approved: "Approved",
  changes_requested: "Changes requested",
  accepted: "Added to events",
};

export function partnerStatusLabel(status) {
  return PARTNER_STATUS_LABELS[status] || status || "Unknown";
}

export function partnerStatusTone(status) {
  if (status === "approved" || status === "accepted") return { bg: "#E8F8EF", color: "#15803D" };
  if (status === "changes_requested") return { bg: "#FEF3C7", color: "#B45309" };
  if (status === "pending_partner_approval" || status === "submitted") return { bg: "#EFEBFF", color: "#6C4DF6" };
  return { bg: "#F3F4F6", color: "#4B5563" };
}

export function ownerWaitingCount(rows) {
  return (rows || []).filter((r) => r.status === "submitted" || r.status === "changes_requested").length;
}

export function partnerWaitingCount(rows) {
  return (rows || []).filter((r) => r.status === "pending_partner_approval").length;
}

export const DEFAULT_PARTNER_SHARE = {
  shareClientEmail: false,
  shareClientPhone: false,
  shareInternalNotes: false,
};

export function snapshotFromOwnerEvent(ev, share = DEFAULT_PARTNER_SHARE) {
  if (!ev) return null;
  const opts = { ...DEFAULT_PARTNER_SHARE, ...(share || {}) };
  return {
    owner_event_id: ev.id != null ? String(ev.id) : null,
    event_name: ev.name || ev.eventName || "Untitled event",
    client_name: ev.client || "",
    client_email: opts.shareClientEmail ? (ev.clientEmail || ev.email || "") : "",
    client_phone: opts.shareClientPhone ? (ev.clientPhone || ev.phone || "") : "",
    event_date: ev.date || null,
    start_time: ev.startTime || "",
    end_time: ev.endTime || "",
    venue: ev.venue || ev.venueFull?.name || "",
    event_type: ev.type || ev.eventType || "",
    guest_count: Number(ev.guests) || null,
    notes: opts.shareInternalNotes ? (ev.notes || ev.eventNotes || "") : "",
  };
}

export function partnerSharePreview(ev, share = DEFAULT_PARTNER_SHARE) {
  const snap = snapshotFromOwnerEvent(ev, share);
  if (!snap) return null;
  return {
    event_name: snap.event_name,
    client_name: snap.client_name,
    client_email: snap.client_email,
    client_phone: snap.client_phone,
    event_date: snap.event_date,
    start_time: snap.start_time,
    end_time: snap.end_time,
    venue: snap.venue,
    event_type: snap.event_type,
    guest_count: snap.guest_count,
    notes: snap.notes,
  };
}

const RENTAL_PARTNER_TYPES = new Set(["rental", "production", "gear rental", "rentals"]);

export function partnerRequestBusinessId(row) {
  const type = String(row?.event_type || "").trim().toLowerCase();
  if (RENTAL_PARTNER_TYPES.has(type)) return "biz_rentals";
  return "biz_dj_ray";
}

export function ownerEventFromPartnerRequest(row) {
  const id = `evt_partner_${row.id}`;
  return {
    id,
    name: row.event_name || "Partner event",
    client: row.client_name || "",
    clientEmail: row.client_email || "",
    clientPhone: row.client_phone || "",
    date: row.event_date || "",
    startTime: row.start_time || "TBD",
    endTime: row.end_time || "TBD",
    venue: row.venue || "",
    type: row.event_type || "Other",
    guests: Number(row.guest_count) || 0,
    notes: row.notes || "",
    status: "Inquiry",
    contract: "Not Sent",
    deposit: "Pending",
    source: "Partner submission",
    partnerRequestId: row.id,
    businessId: partnerRequestBusinessId(row),
  };
}
