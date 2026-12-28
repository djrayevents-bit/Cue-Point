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

function isOwnerUser(user) {
  return appRole(user) === "superadmin";
}

function rejectPartner(res, user) {
  if (!isPartnerUser(user)) return false;
  res.status(403).json({ error: "This account cannot use that CuePoint tool." });
  return true;
}

/** Private OS: only the owner (superadmin) may use CRM APIs. */
function rejectUnlessOwner(res, user) {
  if (rejectPartner(res, user)) return true;
  const { isPrivateOs } = require("./privateOs");
  if (!isPrivateOs()) return false;
  if (isOwnerUser(user)) return false;
  res.status(403).json({ error: "This account cannot use that CuePoint tool." });
  return true;
}

module.exports = { appRole, isPartnerUser, isOwnerUser, rejectPartner, rejectUnlessOwner };
