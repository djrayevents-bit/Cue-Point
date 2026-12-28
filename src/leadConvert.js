/** Build a booked event from a lead, keeping venue, times, and package. */

import { DJ_RAY_BUSINESS_ID } from "./businesses.js";
import { packageForEvent, withPackageGear } from "./packageGear.js";

const firstText = (...values) => {
  for (const value of values) {
    const text = String(value ?? "").trim();
    if (text) return text;
  }
  return "";
};

export function leadPackageName(lead) {
  return firstText(lead?.selectedPackage, lead?.package, lead?.packageName);
}

export function resolveLeadPackage(lead, packages, override = {}) {
  const list = packages || [];
  const packageId = override.packageId ?? lead?.packageId ?? "";
  const packageName = firstText(override.package, leadPackageName(lead));
  return packageForEvent({ packageId, package: packageName }, list);
}

export function leadConvertDraft(lead = {}, packages = []) {
  const pkg = resolveLeadPackage(lead, packages);
  return {
    name: firstText(`${lead.name || ""} ${lead.event || ""}`.trim(), lead.name, "New event"),
    client: lead.name || "",
    date: lead.date || lead.eventDate || "",
    type: lead.eventType || lead.event || "Other",
    status: "Confirmed",
    venue: firstText(lead.venue, lead.venueName, lead.location),
    startTime: firstText(lead.startTime, lead.start_time, lead.eventTime),
    endTime: firstText(lead.endTime, lead.end_time),
    totalFee: String(lead.budget || pkg?.price || ""),
    depositAmount: "",
    notes: lead.note || lead.notes || "",
    package: pkg?.name || leadPackageName(lead),
    packageId: pkg?.id ?? lead.packageId ?? "",
  };
}

export function buildConvertedEvent({
  lead,
  draft,
  packages = [],
  clientId,
  eventId,
} = {}) {
  const pkg = resolveLeadPackage(lead, packages, draft || {});
  const firstName = String(lead?.name || "").split(" ")[0];
  const lastName = String(lead?.name || "").split(" ").slice(1).join(" ");
  const event = {
    id: eventId,
    name: draft?.name,
    businessId: lead?.businessId || DJ_RAY_BUSINESS_ID,
    client: draft?.client,
    clientId,
    date: draft?.date,
    type: draft?.type,
    status: draft?.status || "Confirmed",
    totalFee: Number(draft?.totalFee) || Number(lead?.budget) || 0,
    depositAmount: Number(draft?.depositAmount) || 0,
    venue: firstText(draft?.venue, lead?.venue, lead?.venueName, lead?.location),
    startTime: firstText(draft?.startTime, lead?.startTime, lead?.start_time, lead?.eventTime),
    endTime: firstText(draft?.endTime, lead?.endTime, lead?.end_time),
    notes: draft?.notes || lead?.note || "",
    package: pkg?.name || firstText(draft?.package, leadPackageName(lead)),
    packageId: pkg?.id ?? draft?.packageId ?? lead?.packageId ?? "",
    music: {},
    contacts: lead?.email ? [{ first: firstName, last: lastName, email: lead.email, phone: lead.phone || "" }] : [],
  };
  return withPackageGear(event, packages);
}
