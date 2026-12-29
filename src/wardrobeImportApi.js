import { supabase } from "./supabase";

async function postImport(payload) {
  const { data: { session } } = await supabase.auth.getSession();
  const headers = {
    "Content-Type": "application/json",
    ...(session?.access_token ? { Authorization: `Bearer ${session.access_token}` } : {}),
  };
  const res = await fetch("/api/cue/chat", {
    method: "POST",
    headers,
    body: JSON.stringify({ wardrobeImport: true, ...payload }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(typeof data.error === "string" ? data.error : `Product import failed (${res.status})`);
    err.status = res.status;
    throw err;
  }
  return data;
}

export const previewWardrobeProduct = (url) => postImport({ action: "preview", url });

export const saveWardrobeProductImage = (itemId, imageUrl) =>
  postImport({ action: "saveImage", itemId, imageUrl });

export const blobFromBase64 = (b64, mime) => {
  const bin = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  return new Blob([bin], { type: mime || "image/jpeg" });
};
