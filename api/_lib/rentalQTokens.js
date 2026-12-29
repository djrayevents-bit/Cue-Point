/**
 * Rental questionnaire token resolution (separate from event portalTokens).
 *
 * Index-only lookup (O(1)). No full-table scan of rentalQuestionnaireTokens —
 * that path was an unauthenticated DoS / rate-limit bypass vector (Strix).
 *
 * Index row key: rentalQToken:<token>
 * Index value: { rentalId, expiresAt?, revokedAt? }
 * Blob key (DJ app writes both blob + index): rentalQuestionnaireTokens
 */

const RENTAL_Q_TOKEN_PREFIX = "rentalQToken:";
const RENTAL_FORM_TOKEN_PREFIX = "rentalFormToken:";

function rentalQTokenKey(token) {
  return RENTAL_Q_TOKEN_PREFIX + String(token);
}

function rentalFormTokenKey(token) {
  return RENTAL_FORM_TOKEN_PREFIX + String(token);
}

function tokenStringFromEntry(entry) {
  if (entry == null) return null;
  if (typeof entry === "string") return entry;
  if (typeof entry === "object" && entry.token) return String(entry.token);
  return null;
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
 * Index lookup only — callers must rate-limit by token before invoking.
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

  if (error || !row?.user_id) return null;
  if (!indexValueActive(row.value, id, now)) return null;
  if (row.value && typeof row.value === "object" && !row.value.expiresAt && !row.value.revokedAt) {
    const expiresAt = new Date(now + 90 * 24 * 60 * 60 * 1000).toISOString();
    await supabase.from("user_data").upsert(
      {
        user_id: row.user_id,
        key,
        value: { ...row.value, rentalId: id, expiresAt },
        updated_at: new Date().toISOString(),
      },
      { onConflict: "user_id,key" }
    );
  }
  return { djUserId: row.user_id, scope: row.value?.scope === "form" ? "form" : "portal" };
}

async function resolveRentalFormAccess(supabase, rentalId, token) {
  if (rentalId == null || rentalId === "" || !token) return null;
  const id = String(rentalId);
  const key = rentalFormTokenKey(token);
  const now = Date.now();

  const { data: row, error } = await supabase
    .from("user_data")
    .select("user_id, value")
    .eq("key", key)
    .maybeSingle();

  if (error || !row?.user_id) return null;
  if (!indexValueActive(row.value, id, now)) return null;
  return { djUserId: row.user_id, scope: "form" };
}

async function resolveRentalAccess(supabase, rentalId, token) {
  const portal = await resolveRentalQAccess(supabase, rentalId, token);
  if (portal?.djUserId) return portal;
  return resolveRentalFormAccess(supabase, rentalId, token);
}

module.exports = {
  RENTAL_Q_TOKEN_PREFIX,
  RENTAL_FORM_TOKEN_PREFIX,
  rentalQTokenKey,
  rentalFormTokenKey,
  tokenStringFromEntry,
  isEntryActive,
  resolveRentalQAccess,
  resolveRentalFormAccess,
  resolveRentalAccess,
};
