/** Optional cloud rows for wardrobe photos/outfits. Missing tables are ignored until the owner runs the SQL. */

import { supabase } from "./supabase";

const currentUserId = async () => {
  const { data: { session } } = await supabase.auth.getSession();
  return session?.user?.id || "";
};

export const upsertWardrobePhotoRow = async ({ itemId, path, mimeType, byteSize, colors }) => {
  const userId = await currentUserId();
  if (!userId || !path) return;
  try {
    await supabase.from("wardrobe_item_photos").upsert({
      user_id: userId,
      item_id: String(itemId),
      storage_path: path,
      mime_type: mimeType || "image/png",
      byte_size: byteSize || 0,
      colors: colors || [],
      updated_at: new Date().toISOString(),
    }, { onConflict: "user_id,item_id" });
  } catch {
    /* table may not exist until the owner applies the migration */
  }
};

export const upsertWardrobeOutfitRow = async (outfit) => {
  const userId = await currentUserId();
  if (!userId || !outfit?.id) return;
  try {
    await supabase.from("wardrobe_outfits").upsert({
      id: outfit.cloudId || undefined,
      user_id: userId,
      name: outfit.name,
      slots: outfit.slots || {},
      event_id: outfit.eventId ? String(outfit.eventId) : null,
      updated_at: new Date().toISOString(),
    });
  } catch {
    /* table may not exist until the owner applies the migration */
  }
};

export const deleteWardrobeOutfitRow = async (outfit) => {
  const userId = await currentUserId();
  if (!userId || !outfit?.cloudId) return;
  try {
    await supabase.from("wardrobe_outfits").delete().eq("user_id", userId).eq("id", outfit.cloudId);
  } catch {
    /* ignore */
  }
};
