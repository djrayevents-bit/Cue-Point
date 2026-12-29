import { supabase } from "./supabase";

async function authHeaders() {
  const { data: { session } } = await supabase.auth.getSession();
  return {
    "Content-Type": "application/json",
    ...(session?.access_token ? { Authorization: `Bearer ${session.access_token}` } : {}),
  };
}

export async function cueInboxRequest(payload) {
  const headers = await authHeaders();
  if (!headers.Authorization && !import.meta.env.DEV) {
    const err = new Error("Not signed in");
    err.code = "NO_SESSION";
    throw err;
  }
  const res = await fetch("/api/cue/chat", {
    method: "POST",
    headers,
    body: JSON.stringify({ cueInbox: true, ...payload }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(typeof data.error === "string" ? data.error : `Cue request failed (${res.status})`);
    err.code = data.code;
    err.status = res.status;
    throw err;
  }
  return data;
}

export const DEFAULT_CUE_SETTINGS = {
  dailyBrief: true,
  leadFollowup: true,
  leadNudge: true,
  invoiceReminder: true,
  gigReminder: true,
  meetingReminder: true,
  rentalReminder: true,
};

export const CUE_SETTING_ROWS = [
  { key: "dailyBrief", label: "Morning brief", desc: "Daily email and the brief at the top of Cue." },
  { key: "leadFollowup", label: "New inquiry follow-ups", desc: "Offer to email a new lead." },
  { key: "leadNudge", label: "Quiet lead nudges", desc: "Offer a nudge after about 2 days with no reply." },
  { key: "invoiceReminder", label: "Past-due reminders", desc: "Offer reminder emails for overdue invoices and balances." },
  { key: "gigReminder", label: "Gig reminders", desc: "Owner reminders before today's and tomorrow's gigs." },
  { key: "meetingReminder", label: "Meeting reminders", desc: "Owner reminders before meetings." },
  { key: "rentalReminder", label: "Rental reminders", desc: "Owner reminders before rental start dates." },
];
