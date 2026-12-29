import { supabase } from "./supabase";

export async function requestWardrobeStyleRating(payload) {
  const { data: { session } } = await supabase.auth.getSession();
  const headers = {
    "Content-Type": "application/json",
    ...(session?.access_token ? { Authorization: `Bearer ${session.access_token}` } : {}),
  };
  const res = await fetch("/api/cue/chat", {
    method: "POST",
    headers,
    body: JSON.stringify({ wardrobeStyle: true, ...payload }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(typeof data.error === "string" ? data.error : `Style rating failed (${res.status})`);
    err.status = res.status;
    throw err;
  }
  return data;
}
