import { supabase } from "./supabase";
import { SCAN_SESSION_KEY, scanSessionActive } from "./equipmentScanSession";

export async function readUserDataKey(userId, key) {
  if (!userId || !key) return null;
  const { data, error } = await supabase
    .from("user_data")
    .select("value")
    .eq("user_id", userId)
    .eq("key", key)
    .maybeSingle();
  if (error) throw error;
  return data?.value ?? null;
}

export async function writeUserDataKey(userId, key, value) {
  if (!userId || !key) throw new Error("Sign in to save this scan.");
  const { error } = await supabase.from("user_data").upsert({
    user_id: userId,
    key,
    value,
    updated_at: new Date().toISOString(),
  }, { onConflict: "user_id,key" });
  if (error) throw error;
  return value;
}

export async function loadScanSession(userId) {
  const value = await readUserDataKey(userId, SCAN_SESSION_KEY);
  return scanSessionActive(value) ? value : null;
}

export async function saveScanSession(userId, session) {
  return writeUserDataKey(userId, SCAN_SESSION_KEY, session);
}

export async function clearScanSession(userId) {
  if (!userId) return;
  await supabase.from("user_data").delete().eq("user_id", userId).eq("key", SCAN_SESSION_KEY);
}
