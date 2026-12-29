/** Private wardrobe photo cache + Supabase Storage helpers. */

import { supabase } from "./supabase";
import { MAX_CUTOUT_BYTES } from "./wardrobePhotoProcess.js";

export const WARDROBE_BUCKET = "wardrobe-photos";
const DB_NAME = "cuepoint-wardrobe-photos";
const STORE = "cutouts";

const openDb = () => new Promise((resolve, reject) => {
  if (typeof indexedDB === "undefined") {
    reject(new Error("Photo cache is not available."));
    return;
  }
  const req = indexedDB.open(DB_NAME, 1);
  req.onupgradeneeded = () => {
    const db = req.result;
    if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
  };
  req.onsuccess = () => resolve(req.result);
  req.onerror = () => reject(req.error || new Error("Could not open photo cache."));
});

export const cacheWardrobePhoto = async (itemId, blob) => {
  const db = await openDb();
  await new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).put(blob, String(itemId));
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
};

export const readCachedWardrobePhoto = async (itemId) => {
  try {
    const db = await openDb();
    const blob = await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, "readonly");
      const req = tx.objectStore(STORE).get(String(itemId));
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return blob || null;
  } catch {
    return null;
  }
};

export const deleteCachedWardrobePhoto = async (itemId) => {
  try {
    const db = await openDb();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, "readwrite");
      tx.objectStore(STORE).delete(String(itemId));
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    /* ignore */
  }
};

const currentUserId = async () => {
  const { data: { session } } = await supabase.auth.getSession();
  return session?.user?.id || "";
};

export const wardrobePhotoPath = (userId, itemId, ext = "png") =>
  `${userId}/${String(itemId)}.${ext}`;

export const uploadWardrobeCutout = async (itemId, blob) => {
  if (!blob) throw new Error("Missing photo.");
  if (blob.size > MAX_CUTOUT_BYTES) throw new Error("Processed photo is too large.");
  const type = blob.type || "image/png";
  if (!["image/png", "image/webp", "image/jpeg", "image/jpg"].includes(type)) {
    throw new Error("Processed photo must be PNG, WebP, or JPEG.");
  }
  await cacheWardrobePhoto(itemId, blob);
  const userId = await currentUserId();
  if (!userId) return { path: "", cached: true, uploaded: false };
  const ext = type === "image/webp" ? "webp" : (type === "image/jpeg" || type === "image/jpg") ? "jpg" : "png";
  const path = wardrobePhotoPath(userId, itemId, ext);
  const { error } = await supabase.storage.from(WARDROBE_BUCKET).upload(path, blob, {
    upsert: true,
    contentType: type,
    cacheControl: "3600",
  });
  if (error) {
    return { path: "", cached: true, uploaded: false, error: error.message };
  }
  return { path, cached: true, uploaded: true };
};

export const resolveWardrobePhotoUrl = async (item) => {
  if (!item?.id) return "";
  const cached = await readCachedWardrobePhoto(item.id);
  if (cached) return URL.createObjectURL(cached);
  if (!item.photoPath) return "";
  const { data, error } = await supabase.storage.from(WARDROBE_BUCKET).download(item.photoPath);
  if (error || !data) return "";
  await cacheWardrobePhoto(item.id, data);
  return URL.createObjectURL(data);
};

export const deleteWardrobePhoto = async (item) => {
  if (item?.id != null) await deleteCachedWardrobePhoto(item.id);
  if (!item?.photoPath) return;
  await supabase.storage.from(WARDROBE_BUCKET).remove([item.photoPath]);
};
