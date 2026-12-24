import { supabase } from "./supabase";
import {
  DEFAULT_PUBLIC_CONTACT,
  PUBLIC_CONTACT_KEY,
  normalizePublicContact,
  publicContactFromRpc,
} from "./equipmentPublicContact";

export async function fetchPublicTagContact(tagId) {
  const id = String(tagId || "").trim().toLowerCase();
  if (!/^[a-z0-9]{10}$/.test(id)) return null;
  const { data, error } = await supabase.rpc("get_equipment_tag_contact", { p_tag_id: id });
  if (error) throw error;
  const row = Array.isArray(data) ? data[0] : data;
  if (!row) return null;
  return publicContactFromRpc(row);
}

export async function loadOwnerPublicContact(userId) {
  if (!userId) return { ...DEFAULT_PUBLIC_CONTACT };
  const { data } = await supabase
    .from("user_data")
    .select("value")
    .eq("user_id", userId)
    .eq("key", PUBLIC_CONTACT_KEY)
    .maybeSingle();
  if (data?.value) return normalizePublicContact(data.value);
  const table = await supabase
    .from("equipment_public_contact")
    .select("business_name, phone, email, message, logo_url, show_item_label")
    .eq("user_id", userId)
    .maybeSingle();
  if (table.data) return normalizePublicContact(table.data);
  return { ...DEFAULT_PUBLIC_CONTACT };
}

export async function saveOwnerPublicContact(userId, contact) {
  if (!userId) throw new Error("Sign in to save the public contact page.");
  const next = normalizePublicContact(contact);
  const updated_at = new Date().toISOString();
  const { error: dataError } = await supabase.from("user_data").upsert({
    user_id: userId,
    key: PUBLIC_CONTACT_KEY,
    value: next,
    updated_at,
  }, { onConflict: "user_id,key" });
  if (dataError) throw dataError;
  const { error: tableError } = await supabase.from("equipment_public_contact").upsert({
    user_id: userId,
    business_name: next.businessName,
    phone: next.phone,
    email: next.email,
    message: next.message,
    logo_url: next.logoUrl,
    show_item_label: next.showItemLabel,
    updated_at,
  }, { onConflict: "user_id" });
  if (tableError && !/does not exist|schema cache|Could not find/i.test(tableError.message || "")) {
    throw tableError;
  }
  return next;
}

export async function saveTagPublicLabel(userId, tagId, { publicLabel = "", showLabel = false } = {}) {
  if (!userId || !/^[a-z0-9]{10}$/.test(String(tagId || ""))) return;
  const { error } = await supabase.from("equipment_tag_public").upsert({
    tag_id: tagId,
    user_id: userId,
    public_label: String(publicLabel || "").trim().slice(0, 80),
    show_label: Boolean(showLabel),
    updated_at: new Date().toISOString(),
  }, { onConflict: "tag_id" });
  if (error && !/does not exist|schema cache|Could not find/i.test(error.message || "")) {
    throw error;
  }
}
