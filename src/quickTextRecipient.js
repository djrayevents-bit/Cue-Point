/** Default Quick Texts email recipient. Stay blank unless the selected event has a client email. */

export function eventClientEmail(event) {
  if (!event) return "";
  const direct = String(event.clientEmail || event.email || "").trim();
  if (direct.includes("@")) return direct;
  const contact = (event.contacts || []).map((c) => String(c?.email || "").trim()).find((e) => e.includes("@"));
  return contact || "";
}

export function defaultQuickTextRecipient(event, recipientOptions = []) {
  const email = eventClientEmail(event);
  if (!email) return "";
  const match = (recipientOptions || []).find(
    (row) => String(row?.email || "").trim().toLowerCase() === email.toLowerCase(),
  );
  return match?.email || email;
}
