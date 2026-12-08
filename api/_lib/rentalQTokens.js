/**
 * Rental questionnaire token resolution (separate from event portalTokens).
 *
 * Index row key: rentalQToken:<token>
 * Index value: { rentalId, expiresAt?, revokedAt? }
 * Blob key: rentalQuestionnaireTokens
 * Blob value: { [rentalId]: { token, createdAt, expiresAt?, revokedAt? } | string }
 */

const RENTAL_Q_TOKEN_PREFIX = "rentalQToken:";

function rentalQTokenKey(token) {
  return RENTAL_Q_TOKEN_PREFIX + String(token);
}

function tokenStringFromEntry(entry) {
  if (entry == null) return null;
  if (typeof entry === "string") return entry;
  if (typeof entry === "object" && entry.token) return String(entry.token);
  return null;
}

function entryMatchesToken(entry, token) {
  const s = tokenStringFromEntry(entry);
  return !!s && s === String(token);
}

function isEntryActive(entry, now = Date.now()) {
  if (!entry) return false;
  if (typeof entry === "string") return true;
  if (entry.revokedAt) return false;
  if (entry.expiresAt) {
    const exp = Date.parse(entry.expiresAt);
    if (Number.isFinite(exp) && exp < now) return false;
  }
  return !!entry.token;
}

function indexValueActive(value, rentalId, now = Date.now()) {
  if (!value || typeof value !== "object") return false;
  if (String(value.rentalId) !== String(rentalId)) return false;
  if (value.revokedAt) return false;
  if (value.expiresAt) {
    const exp = Date.parse(value.expiresAt);
    if (Number.isFinite(exp) && exp < now) return false;
  }
  return true;
}

/**
 * Resolve rental questionnaire (rentalId, token) → { djUserId } or null.
 */
async function resolveRentalQAccess(supabase, rentalId, token) {
  if (rentalId == null || rentalId === "" || !token) return null;
  const id = String(rentalId);
  const key = rentalQTokenKey(token);
  const now = Date.now();

  const { data: row, error } = await supabase
    .from("user_data")
    .select("user_id, value")
    .eq("key", key)
    .maybeSingle();

  if (!error && row?.user_id) {
    if (!indexValueActive(row.value, id, now)) return null;
    return { djUserId: row.user_id };
  }

  // Legacy fallback: scan rentalQuestionnaireTokens blobs once, then backfill index
  const { data: tokenRows, error: tokErr } = await supabase
    .from("user_data")
    .select("user_id, value")
    .eq("key", "rentalQuestionnaireTokens");
  if (tokErr) throw tokErr;

  for (const r of tokenRows || []) {
    const map = r.value && typeof r.value === "object" ? r.value : {};
    const entry = map[id] ?? map[rentalId] ?? map[String(rentalId)];
    if (!entryMatchesToken(entry, token)) continue;
    if (!isEntryActive(entry, now)) return null;

    const expiresAt =
      typeof entry === "object" && entry.expiresAt ? entry.expiresAt : null;

    await supabase.from("user_data").upsert(
      {
        user_id: r.user_id,
        key,
        value: {
          rentalId: id,
          ...(expiresAt ? { expiresAt } : {}),
        },
        updated_at: new Date().toISOString(),
      },
      { onConflict: "user_id,key" }
    );
    return { djUserId: r.user_id };
  }

  return null;
}

module.exports = {
  RENTAL_Q_TOKEN_PREFIX,
  rentalQTokenKey,
  tokenStringFromEntry,
  isEntryActive,
  resolveRentalQAccess,
};
