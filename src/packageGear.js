/** Package → event gear assignment helpers shared by new events and lead convert. */

export const packageGearIds = (pkg) => (pkg?.equipmentIds || []).map((id) => String(id)).filter(Boolean);

export const packageForEvent = (ev, packages) => {
  const list = packages || [];
  if (ev?.packageId != null && ev.packageId !== "") {
    const byId = list.find((row) => String(row.id) === String(ev.packageId));
    if (byId) return byId;
  }
  if (ev?.package) return list.find((row) => row.name === ev.package) || null;
  return null;
};

export const withPackageGear = (ev, packages) => {
  const ids = packageGearIds(packageForEvent(ev, packages));
  if (!ids.length) return ev;
  const gearIds = [...(ev.gearIds || [])];
  ids.forEach((id) => { if (!gearIds.some((row) => String(row) === id)) gearIds.push(id); });
  return { ...ev, gearIds };
};

export const assignGearIdsToEquipment = (equipment, eventId, gearIds) => {
  const ids = new Set((gearIds || []).map((id) => String(id)));
  return (equipment || []).map((item) => {
    if (!ids.has(String(item.id))) return item;
    const assigned = item.assignedEventIds || [];
    if (assigned.some((id) => String(id) === String(eventId))) return item;
    return {
      ...item,
      assignedEventIds: [...assigned, eventId],
      eventDetails: { ...(item.eventDetails || {}), [eventId]: { ...(item.eventDetails?.[eventId] || {}), qty: 1 } },
    };
  });
};
