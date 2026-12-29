import { supabase } from "./supabase";
import { ownerEventFromPartnerRequest, snapshotFromOwnerEvent } from "./partnerAccess";
import { createSharedPostgresSubscription } from "./realtimeChannel";

const TABLE = "partner_event_requests";

export async function listPartnerRequests() {
  const { data, error } = await supabase
    .from(TABLE)
    .select("*")
    .order("updated_at", { ascending: false });
  if (error) throw error;
  return data || [];
}

export async function submitPartnerEvent(fields) {
  const payload = {
    event_name: String(fields.event_name || "").trim(),
    client_name: String(fields.client_name || "").trim(),
    client_email: String(fields.client_email || "").trim(),
    client_phone: String(fields.client_phone || "").trim(),
    event_date: fields.event_date || null,
    start_time: String(fields.start_time || "").trim(),
    end_time: String(fields.end_time || "").trim(),
    venue: String(fields.venue || "").trim(),
    event_type: String(fields.event_type || "").trim(),
    guest_count: fields.guest_count === "" || fields.guest_count == null ? null : Number(fields.guest_count),
    notes: String(fields.notes || "").trim(),
    source: "partner_submit",
    status: "submitted",
  };
  const { data, error } = await supabase.from(TABLE).insert(payload).select("*").single();
  if (error) throw error;
  return data;
}

export async function decidePartnerRequest(id, { status, comment }) {
  const patch = {
    status,
    partner_comment: String(comment || "").trim() || null,
  };
  const { data, error } = await supabase.from(TABLE).update(patch).eq("id", id).select("*").single();
  if (error) throw error;
  return data;
}

export async function sendOwnerEventForApproval(event, ownerComment, share) {
  const snap = snapshotFromOwnerEvent(event, share);
  if (!snap?.event_name) throw new Error("Pick an event to send.");
  const existing = await supabase
    .from(TABLE)
    .select("id, status")
    .eq("owner_event_id", snap.owner_event_id)
    .eq("source", "owner_request")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (existing.error) throw existing.error;

  const payload = {
    ...snap,
    source: "owner_request",
    status: "pending_partner_approval",
    owner_comment: String(ownerComment || "").trim() || null,
  };

  const reusable = existing.data?.status === "pending_partner_approval" || existing.data?.status === "changes_requested";
  if (existing.data?.id && reusable) {
    const { data, error } = await supabase
      .from(TABLE)
      .update(payload)
      .eq("id", existing.data.id)
      .select("*")
      .single();
    if (error) throw error;
    return data;
  }

  const { data, error } = await supabase.from(TABLE).insert(payload).select("*").single();
  if (error) throw error;
  return data;
}

export async function acceptPartnerSubmission(row, setEvents) {
  const event = ownerEventFromPartnerRequest(row);
  const { data, error } = await supabase
    .from(TABLE)
    .update({ status: "accepted", owner_event_id: event.id })
    .eq("id", row.id)
    .eq("status", "submitted")
    .select("*")
    .single();
  if (error) throw error;
  if (typeof setEvents === "function") {
    setEvents((prev) => {
      const list = Array.isArray(prev) ? prev : [];
      if (list.some((ev) => String(ev.partnerRequestId) === String(row.id) || String(ev.id) === String(event.id))) {
        return list;
      }
      return [event, ...list];
    });
  }
  return { request: data, event };
}

export async function listAllowlistedPartners() {
  const { data, error } = await supabase.rpc("cuepoint_owner_list_partners");
  if (error) throw error;
  return data || [];
}

export async function addAllowlistedPartner(email) {
  const { error } = await supabase.rpc("cuepoint_owner_add_partner", {
    p_email: email,
    p_note: "Business partner",
  });
  if (error) throw error;
}

let subscribeSharedPartnerRequests = null;

function getSharedPartnerRequestsSubscription() {
  if (!subscribeSharedPartnerRequests) {
    subscribeSharedPartnerRequests = createSharedPostgresSubscription(supabase, {
      name: "partner-event-requests",
      table: TABLE,
      event: "*",
      schema: "public",
    });
  }
  return subscribeSharedPartnerRequests;
}

export function subscribePartnerRequests(onChange) {
  return getSharedPartnerRequestsSubscription()(() => {
    onChange?.();
  });
}

async function authHeaders() {
  const { data: { session } } = await supabase.auth.getSession();
  return {
    "Content-Type": "application/json",
    ...(session?.access_token ? { Authorization: `Bearer ${session.access_token}` } : {}),
  };
}

export async function notifyPartnerDesk({ toOwner, toPartnerEmail, subject, html }) {
  try {
    const headers = await authHeaders();
    if (!headers.Authorization) return;
    const body = toOwner
      ? { notifyAdmin: true, subject, html }
      : { to: toPartnerEmail, subject, html };
    if (!toOwner && !toPartnerEmail) return;
    await fetch("/api/send-email", { method: "POST", headers, body: JSON.stringify(body) });
  } catch {
    /* in-app status is the source of truth */
  }
}
