/** Default Quick Texts email recipient. Stay blank unless the selected event has a client email. */

import { liveEmailForOpenRecord } from "./clientDirectory.js";

export function eventClientEmail(event, clients = []) {
  if (!event) return "";
  const live = liveEmailForOpenRecord(event, clients, { kind: "event" });
  if (live.includes("@")) return live;
  const direct = String(event.clientEmail || event.email || "").trim();
  if (direct.includes("@")) return direct;
  const contact = (event.contacts || []).map((c) => String(c?.email || "").trim()).find((e) => e.includes("@"));
  return contact || "";
}

export function defaultQuickTextRecipient(event, recipientOptions = [], clients = []) {
  const email = eventClientEmail(event, clients);
  if (!email) return "";
  const match = (recipientOptions || []).find(
    (row) => String(row?.email || "").trim().toLowerCase() === email.toLowerCase(),
  );
  return match?.email || email;
}
