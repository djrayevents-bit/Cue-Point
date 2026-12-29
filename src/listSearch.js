/** Shared list/search matchers for events, rentals, equipment, invoices, and ⌘K. */

const norm = (value) => String(value ?? "").trim().toLowerCase();

export function matchesQuery(query, fields) {
  const q = norm(query);
  if (!q) return true;
  return (fields || []).some((field) => norm(field).includes(q));
}

export function eventSearchFields(ev) {
  const vendorBits = (ev?.vendors || []).flatMap((v) => [v?.name, v?.company, v?.role, v?.type, v?.phone, v?.email, v?.notes]);
  return [
    ev?.name, ev?.client, ev?.venue, ev?.type, ev?.eventType, ev?.city, ev?.location, ev?.status, ev?.date,
    ev?.venueFull?.contact, ev?.venueFull?.phone, ev?.venueFull?.email, ev?.venueFull?.contactEmail,
    ...vendorBits,
  ];
}

export function rentalSearchFields(rental) {
  return [
    rental?.eventName,
    rental?.name,
    rental?.client,
    rental?.email,
    rental?.phone,
    rental?.venue,
    rental?.venueFull?.name,
    rental?.status,
    rental?.startDate,
    rental?.endDate,
  ];
}

export function equipmentSearchFields(item) {
  return [item?.name, item?.category, item?.notes, item?.serial, item?.tagId, item?.nfcId, item?.location, item?.businessTag];
}

export function invoiceSearchFields(inv) {
  return [inv?.client, inv?.event, inv?.id, inv?.number, inv?.invoiceNumber, inv?.status, inv?.email, inv?.eventDate];
}

export function rentalStatusBucket(rental, todayISO) {
  const status = String(rental?.status || "");
  if (status === "Returned") return "Returned";
  if (status === "Cancelled") return "Cancelled";
  const start = rental?.startDate || "";
  const end = rental?.endDate || start;
  if (start && end && todayISO && start <= todayISO && todayISO <= end) return "Out";
  if (!start || (todayISO && start >= todayISO)) return "Upcoming";
  return "Upcoming";
}

export function rentalMatchesStatusFilter(rental, filter, todayISO) {
  if (!filter || filter === "All") return true;
  return rentalStatusBucket(rental, todayISO) === filter;
}

export function filterByQuery(rows, query, fieldsFor) {
  return (rows || []).filter((row) => matchesQuery(query, fieldsFor(row)));
}
