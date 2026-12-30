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

module.exports = { applyCrewTimeOffDecision, normalizeStatus };
