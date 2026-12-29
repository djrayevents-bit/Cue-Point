/** Private rental handoff photo storage + client-side compression. */

import { supabase } from "./supabase";
import {
  ALLOWED_IMAGE_TYPES,
  MAX_STORED_BYTES,
  validateHandoffUpload,
} from "./rentalHandoff.js";

export const HANDOFF_BUCKET = "rental-handoff-photos";

const currentUserId = async () => {
  const { data: { session } } = await supabase.auth.getSession();
  return session?.user?.id || "";
};

export const handoffPhotoPath = (userId, rentalId, kind, photoId, ext = "jpg") =>
  `${userId}/${String(rentalId)}/${kind}/${String(photoId)}.${ext}`;

const loadImage = (file) => new Promise((resolve, reject) => {
  const url = URL.createObjectURL(file);
  const img = new Image();
  img.onload = () => {
    URL.revokeObjectURL(url);
    resolve(img);
  };
  img.onerror = () => {
    URL.revokeObjectURL(url);
    reject(new Error("Could not read that photo. Try a JPEG or PNG."));
  };
  img.src = url;
});

export const compressHandoffPhoto = async (file, { maxEdge = 1600, quality = 0.72 } = {}) => {
  const problem = validateHandoffUpload(file);
  if (problem) throw new Error(problem);
  const img = await loadImage(file);
  const scale = Math.min(1, maxEdge / Math.max(img.width || 1, img.height || 1));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round((img.width || 1) * scale));
  canvas.height = Math.max(1, Math.round((img.height || 1) * scale));
  const ctx = canvas.getContext("2d");
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise((resolve, reject) => {
    canvas.toBlob((next) => {
      if (!next) reject(new Error("Could not compress that photo."));
      else resolve(next);
    }, "image/jpeg", quality);
  });
  if (blob.size > MAX_STORED_BYTES) {
    const tighter = await new Promise((resolve, reject) => {
      canvas.toBlob((next) => {
        if (!next) reject(new Error("Could not compress that photo."));
        else resolve(next);
      }, "image/jpeg", 0.55);
    });
    if (tighter.size > MAX_STORED_BYTES) throw new Error("Photo is still too large after compression.");
    return tighter;
  }
  return blob;
};

export const blobToDataUrl = (blob) => new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(String(reader.result || ""));
  reader.onerror = () => reject(new Error("Could not read photo."));
  reader.readAsDataURL(blob);
});

export const uploadHandoffBlob = async ({ rentalId, kind, photoId, blob, contentType = "image/jpeg" }) => {
  if (!blob) throw new Error("Missing photo.");
  if (blob.size > MAX_STORED_BYTES) throw new Error("Photo is too large.");
  const type = contentType || blob.type || "image/jpeg";
  if (!ALLOWED_IMAGE_TYPES.includes(type) && type !== "image/jpeg") {
    throw new Error("Photo must be PNG, WebP, or JPEG.");
  }
  const userId = await currentUserId();
  const previewUrl = URL.createObjectURL(blob);
  if (!userId) {
    const dataUrl = await blobToDataUrl(blob);
    return { path: "", previewUrl, dataUrl, uploaded: false };
  }
  const ext = type === "image/png" ? "png" : type === "image/webp" ? "webp" : "jpg";
  const path = handoffPhotoPath(userId, rentalId, kind, photoId, ext);
  const { error } = await supabase.storage.from(HANDOFF_BUCKET).upload(path, blob, {
    upsert: false,
    contentType: type === "image/jpg" ? "image/jpeg" : type,
    cacheControl: "3600",
  });
  if (error) {
    const dataUrl = await blobToDataUrl(blob);
    return { path: "", previewUrl, dataUrl, uploaded: false, error: error.message };
  }
  return { path, previewUrl, uploaded: true };
};

export const resolveHandoffPhotoUrl = async (photo) => {
  if (photo?.previewUrl) return photo.previewUrl;
  if (photo?.dataUrl) return photo.dataUrl;
  if (!photo?.path) return "";
  const { data, error } = await supabase.storage.from(HANDOFF_BUCKET).download(photo.path);
  if (error || !data) return "";
  return URL.createObjectURL(data);
};

export const deleteHandoffPhoto = async (photo) => {
  if (photo?.previewUrl && String(photo.previewUrl).startsWith("blob:")) {
    try { URL.revokeObjectURL(photo.previewUrl); } catch { /* ignore */ }
  }
  if (!photo?.path) return;
  await supabase.storage.from(HANDOFF_BUCKET).remove([photo.path]);
};

export const dataUrlToBlob = (dataUrl) => {
  const raw = String(dataUrl || "");
  const match = raw.match(/^data:(image\/(?:png|jpeg|jpg|webp));base64,(.+)$/i);
  if (!match) return null;
  const mime = match[1].toLowerCase() === "image/jpg" ? "image/jpeg" : match[1].toLowerCase();
  const binary = atob(match[2]);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return new Blob([bytes], { type: mime });
};
