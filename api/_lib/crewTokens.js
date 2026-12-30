/** Crew access and crew-sheet token resolution. Index keys: crewToken: / crewSheetToken: */

const CREW_ACCESS_PREFIX = "crewToken:";
const CREW_SHEET_PREFIX = "crewSheetToken:";

function tokenActive(value, now = Date.now()) {
  if (!value || typeof value !== "object") return false;
  if (value.revokedAt) return false;
  if (value.expiresAt) {
    const exp = Date.parse(value.expiresAt);
    if (Number.isFinite(exp) && exp < now) return false;
  }
  return true;
}

async function resolveIndexedToken(supabase, prefix, token) {
  if (!token) return null;
  const { data: row, error } = await supabase
    .from("user_data")
    .select("user_id, value")
    .eq("key", prefix + String(token))
    .maybeSingle();
  if (error) throw error;
  if (!row?.user_id) return null;
  if (!tokenActive(row.value)) return null;
  return { djUserId: row.user_id, value: row.value || {} };
}

async function resolveCrewAccess(supabase, token) {
  return resolveIndexedToken(supabase, CREW_ACCESS_PREFIX, token);
}

async function resolveCrewSheet(supabase, token) {
  return resolveIndexedToken(supabase, CREW_SHEET_PREFIX, token);
}

module.exports = {
  CREW_ACCESS_PREFIX,
  CREW_SHEET_PREFIX,
  tokenActive,
  resolveCrewAccess,
  resolveCrewSheet,
};
