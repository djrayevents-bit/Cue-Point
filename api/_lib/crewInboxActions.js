/** Apply Cue inbox approve/deny to crew time-off stored in user_data. */

function normalizeStatus(value, source) {
  const raw = String(value || "").trim().toLowerCase();
  if (raw === "pending" || raw === "approved" || raw === "denied") return raw;
  return source === "crew" ? "pending" : "approved";
}

function decideEntry(entry, approve, note) {
  return {
    ...(entry || {}),
    status: approve ? "approved" : "denied",
    decidedAt: new Date().toISOString(),
    decisionNote: String(note || "").slice(0, 400),
  };
}

async function applyCrewTimeOffDecision(supabase, userId, row, { approve, note } = {}) {
  const staffId = row?.payload?.staffId || row?.entity_id;
  const entryId = row?.payload?.entryId;
  if (!staffId || !entryId) throw new Error("Time-off request is missing crew details");

  const { data, error } = await supabase
    .from("user_data")
    .select("value")
    .eq("user_id", userId)
    .eq("key", "crewAvailability")
    .maybeSingle();
  if (error) throw new Error("Could not load crew availability");

  const store = data?.value && typeof data.value === "object" ? { ...data.value } : {};
  const current = store[staffId] || store[String(staffId)] || { unavailable: [], recurringOff: [] };
  const patch = (list) => (Array.isArray(list) ? list : []).map((entry) => (
    String(entry?.id) === String(entryId) ? decideEntry(entry, approve, note) : entry
  ));
  store[String(staffId)] = {
    ...current,
    unavailable: patch(current.unavailable),
    recurringOff: patch(current.recurringOff),
  };

  const { error: saveErr } = await supabase.from("user_data").upsert(
    { user_id: userId, key: "crewAvailability", value: store, updated_at: new Date().toISOString() },
    { onConflict: "user_id,key" },
  );
  if (saveErr) throw new Error("Could not save the time-off decision");
  return store;
}

async function applyCrewRequestDecision(supabase, userId, row, { approve, note } = {}) {
  const requestId = row?.payload?.requestId;
  if (!requestId) throw new Error("Crew request is missing");
  const { data, error } = await supabase
    .from("user_data")
    .select("key, value")
    .eq("user_id", userId)
    .in("key", ["crewRequests", "events", "rentals", "crewOpenJobs"]);
  if (error) throw new Error("Could not load crew requests");
  const blobs = {};
  for (const item of data || []) blobs[item.key] = item.value;
  const requests = Array.isArray(blobs.crewRequests) ? blobs.crewRequests.map((item) => (
    String(item.id) === String(requestId)
      ? { ...item, status: approve ? "approved" : "denied", decisionNote: String(note || "").slice(0, 400), decidedAt: new Date().toISOString() }
      : item
  )) : [];
  const decided = requests.find((item) => String(item.id) === String(requestId));
  const now = new Date().toISOString();
  const writes = [
    supabase.from("user_data").upsert({ user_id: userId, key: "crewRequests", value: requests, updated_at: now }, { onConflict: "user_id,key" }),
  ];
  if (approve && decided?.type === "pickup") {
    const kind = decided.kind === "rental" ? "rental" : "event";
    const listKey = kind === "rental" ? "rentals" : "events";
    const list = Array.isArray(blobs[listKey]) ? blobs[listKey].map((job) => {
      if (String(job.id) !== String(decided.jobId)) return job;
      if (kind === "rental") {
        const crew = Array.isArray(job.crew) ? [...job.crew] : [];
        if (!crew.some((c) => String(c.staffId) === String(decided.staffId))) {
          crew.push({ id: `staff-${decided.staffId}`, staffId: decided.staffId, name: "", dropoff: true, pickup: true });
        }
        return { ...job, crew };
      }
      const ids = [...new Set([...(job.assignedStaffIds || []).map(String), String(decided.staffId)])];
      return { ...job, assignedStaffIds: ids };
    }) : [];
    writes.push(supabase.from("user_data").upsert({ user_id: userId, key: listKey, value: list, updated_at: now }, { onConflict: "user_id,key" }));
    const open = { ...(blobs.crewOpenJobs || {}) };
    if (open[decided.jobKey]) open[decided.jobKey] = { ...open[decided.jobKey], open: false };
    writes.push(supabase.from("user_data").upsert({ user_id: userId, key: "crewOpenJobs", value: open, updated_at: now }, { onConflict: "user_id,key" }));
  }
  if (approve && (decided?.type === "swap" || decided?.type === "offer")) {
    const kind = decided.kind === "rental" ? "rental" : "event";
    const listKey = kind === "rental" ? "rentals" : "events";
    const list = Array.isArray(blobs[listKey]) ? blobs[listKey].map((job) => {
      if (String(job.id) !== String(decided.jobId)) return job;
      if (kind === "rental") {
        return { ...job, crew: (job.crew || []).filter((c) => String(c.staffId) !== String(decided.staffId)) };
      }
      return { ...job, assignedStaffIds: (job.assignedStaffIds || []).filter((id) => String(id) !== String(decided.staffId)) };
    }) : [];
    writes.push(supabase.from("user_data").upsert({ user_id: userId, key: listKey, value: list, updated_at: now }, { onConflict: "user_id,key" }));
    const open = { ...(blobs.crewOpenJobs || {}), [decided.jobKey]: { open: true, note: "Opened after a crew swap request" } };
    writes.push(supabase.from("user_data").upsert({ user_id: userId, key: "crewOpenJobs", value: open, updated_at: now }, { onConflict: "user_id,key" }));
  }
  const results = await Promise.all(writes);
  if (results.some((r) => r.error)) throw new Error("Could not save the crew request decision");
  return requests;
}

module.exports = { applyCrewTimeOffDecision, applyCrewRequestDecision, normalizeStatus };
