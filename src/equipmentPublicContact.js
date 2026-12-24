export const PUBLIC_CONTACT_KEY = "equipmentPublicContact";

export const DEFAULT_PUBLIC_CONTACT = {
  businessName: "DJ Ray Events",
  phone: "",
  email: "",
  message: "If found, please contact us.",
  logoUrl: "",
  showItemLabel: false,
};

export function normalizePublicContact(value) {
  const row = value && typeof value === "object" ? value : {};
  return {
    businessName: String(row.businessName || row.business_name || DEFAULT_PUBLIC_CONTACT.businessName).trim() || DEFAULT_PUBLIC_CONTACT.businessName,
    phone: String(row.phone || "").trim(),
    email: String(row.email || "").trim(),
    message: String(row.message || DEFAULT_PUBLIC_CONTACT.message).trim() || DEFAULT_PUBLIC_CONTACT.message,
    logoUrl: String(row.logoUrl || row.logo_url || "").trim(),
    showItemLabel: Boolean(row.showItemLabel ?? row.show_item_label),
  };
}

export function publicContactFromRpc(row) {
  if (!row) return { ...DEFAULT_PUBLIC_CONTACT, itemLabel: "" };
  return {
    ...normalizePublicContact(row),
    itemLabel: String(row.item_label || row.itemLabel || "").trim(),
  };
}
