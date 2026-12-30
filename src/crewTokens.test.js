import {
  crewSheetExpiry,
  isCrewEntryActive,
  mintCrewAccessEntry,
  mintCrewSheetEntry,
} from "./crewTokens.js";

const assert = (cond, msg) => {
  if (!cond) throw new Error(msg);
};

const access = mintCrewAccessEntry({ staffId: "1" });
assert(access.token && access.token.length >= 20, "crew access token is unguessable length");
assert(isCrewEntryActive(access), "fresh access token is active");
assert(!isCrewEntryActive({ ...access, revokedAt: new Date().toISOString() }), "revoked access token is inactive");

const sheet = mintCrewSheetEntry({ kind: "event", jobId: 12, staffId: 1, jobDate: "2026-07-04" });
assert(sheet.token !== access.token, "sheet token is distinct");
assert(sheet.jobKey === "event:12", "sheet token is scoped to the job");
assert(sheet.staffId === "1", "sheet token is scoped to the person");
const exp = Date.parse(crewSheetExpiry("2026-07-04"));
assert(exp > Date.parse("2026-07-04T00:00:00"), "sheet expires after the job");
assert(exp < Date.parse("2026-07-10T00:00:00"), "sheet expires a few days after the job");

console.log("crewTokens.test.js OK");
