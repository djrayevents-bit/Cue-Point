/**
 * Partner accounts are limited event collaborators.
 * Role lives in app_metadata (not user-editable user_metadata).
 */

function appRole(user) {
  return String(user?.app_metadata?.role || "").trim().toLowerCase();
}

function isPartnerUser(user) {
  return appRole(user) === "partner";
}

function rejectPartner(res, user) {
  if (!isPartnerUser(user)) return false;
  res.status(403).json({ error: "This account cannot use that CuePoint tool." });
  return true;
}

module.exports = { appRole, isPartnerUser, rejectPartner };
