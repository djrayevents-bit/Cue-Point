import {
  applyOwnerSignature,
  canSendContract,
  canShowContractOnPortal,
  clientSignReadiness,
  hashContractSnapshot,
  hasFirstAndLastName,
  invalidateOwnerSignature,
  namesMatch,
  ownerFacingStatusLabel,
  ownerHasSigned,
  ownerSignReadiness,
  reconcileOwnerSignature,
  sha256Hex,
} from "./contractSigning.js";

const assert = (cond, msg) => {
  if (!cond) throw new Error(msg);
};

assert(hasFirstAndLastName("Ada Lovelace"), "first and last name is accepted");
assert(!hasFirstAndLastName("Ada"), "single name is rejected");
assert(!hasFirstAndLastName("  "), "blank name is rejected");

assert(namesMatch("Ada Lovelace", "ada  lovelace"), "match ignores case and extra spaces");
assert(namesMatch("Ada Lovelace", "Ada  Lovelace!"), "match ignores punctuation");
assert(namesMatch("José Núñez", "Jose Nunez"), "match ignores accents");
assert(!namesMatch("Ada Lovelace", "Alan Turing"), "different names do not match");

const ready = clientSignReadiness({
  typedName: "Ada Lovelace",
  expectedName: "Ada Lovelace",
  consent: true,
  confirmMismatch: false,
});
assert(ready.ok, "matching name with consent can sign");

const mismatch = clientSignReadiness({
  typedName: "Grace Hopper",
  expectedName: "Ada Lovelace",
  consent: true,
  confirmMismatch: false,
});
assert(!mismatch.ok && mismatch.mismatch, "mismatch requires confirmation");

const confirmed = clientSignReadiness({
  typedName: "Grace Hopper",
  expectedName: "Ada Lovelace",
  consent: true,
  confirmMismatch: true,
});
assert(confirmed.ok, "confirmed mismatch can still sign");

const noConsent = clientSignReadiness({
  typedName: "Ada Lovelace",
  expectedName: "Ada Lovelace",
  consent: false,
  confirmMismatch: false,
});
assert(!noConsent.ok, "consent is required");

const ownerReady = ownerSignReadiness({
  typedName: "Raymond Owner",
  expectedName: "Raymond Owner",
  consent: true,
  confirmMismatch: false,
});
assert(ownerReady.ok, "owner matching name with consent can sign");

const ownerMismatch = ownerSignReadiness({
  typedName: "Ray Other",
  expectedName: "Raymond Owner",
  consent: true,
  confirmMismatch: false,
});
assert(!ownerMismatch.ok && ownerMismatch.mismatch, "owner mismatch requires confirmation");

const draft = {
  id: "c1",
  name: "Agreement",
  client: "Ada Lovelace",
  filledBody: "Terms A",
  status: "Draft",
  businessId: "biz_dj_ray",
};
assert(!canSendContract(draft), "unsigned draft cannot be sent");
assert(ownerFacingStatusLabel(draft) === "Awaiting your signature", "new contracts wait for the owner");
assert(canShowContractOnPortal({ ...draft, status: "Awaiting Signature", sent: "today" }), "legacy sent contracts stay visible");
assert(!canShowContractOnPortal({ ...draft, status: "Awaiting Signature", sent: "today", requireOwnerSignature: true }), "new unsigned sent contracts stay off the portal");

const businesses = [{
  id: "biz_dj_ray",
  ownerSignature: {
    legalName: "Raymond Owner",
    title: "Owner, DJ Ray Events",
    consentedAt: "2026-12-01T12:00:00.000Z",
    consentVersion: "esign-ueta-v1",
  },
}];

const reconciled = reconcileOwnerSignature(draft, { businesses, partner: false });
assert(!ownerHasSigned(reconciled), "saving a contract does not auto-apply the saved owner signature");
assert(!canSendContract(reconciled), "unsigned contract still cannot be sent");
assert(reconciled.requireOwnerSignature, "new contracts require a formal owner signature");
assert(ownerFacingStatusLabel(reconciled) === "Awaiting your signature", "status stays awaiting the owner");

const partnered = reconcileOwnerSignature(draft, { businesses, partner: true });
assert(!partnered.djSigned && !partnered.ownerSignature, "partner logins never sign as the owner");

const signed = applyOwnerSignature(draft, businesses[0].ownerSignature, {
  signedAt: "2026-12-30T15:00:00.000Z",
  ip: "203.0.113.10",
  userAgent: "CuePointTest",
  autoApplied: false,
});
assert(ownerHasSigned(signed), "formal owner signature is recorded");
assert(canSendContract(signed), "owner-signed contract can be sent");
assert(signed.ownerSignature.role === "owner", "owner signature role is owner");
assert(signed.ownerSignature.autoApplied === false, "formal sign is not marked auto-applied");
assert(signed.ownerSignature.snapshotHash === hashContractSnapshot(signed), "owner hash matches snapshot");
assert(signed.djSignedBy.includes("Raymond Owner"), "owner display name includes typed legal name");
assert(ownerFacingStatusLabel({ ...signed, status: "Awaiting Signature" }) === "Awaiting client signature", "after owner signs, client is next");

const edited = reconcileOwnerSignature({ ...signed, filledBody: "Terms B" }, { businesses, partner: false, previous: signed });
assert(edited.filledBody === "Terms B", "edited terms are kept");
assert(!ownerHasSigned(edited), "editing terms voids the owner signature");
assert(!edited.ownerSignature, "voided owner signature is cleared");
assert(!canSendContract(edited), "edited contract cannot be sent until the owner signs again");

const invalidated = invalidateOwnerSignature(signed);
assert(!ownerHasSigned(invalidated), "invalidated owner signature cannot send");

const hashA = hashContractSnapshot(draft);
const hashB = hashContractSnapshot({ ...draft, filledBody: "Terms A" });
assert(hashA === hashB, "same snapshot hashes the same");
assert(hashA !== hashContractSnapshot({ ...draft, filledBody: "Changed" }), "changed terms change the hash");
assert(sha256Hex("abc") === "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad", "sha256 matches the known test vector");

const legacy = { ...draft, djSigned: true, djSignedBy: "Raymond Owner", status: "Awaiting Signature" };
assert(ownerHasSigned(legacy), "legacy owner marks still count as signed");
const legacyEdited = reconcileOwnerSignature({ ...legacy, filledBody: "Terms B" }, { previous: legacy });
assert(!ownerHasSigned(legacyEdited), "editing a legacy signed contract requires a new owner signature");

const kept = reconcileOwnerSignature(signed, { previous: signed });
assert(ownerHasSigned(kept), "existing typed owner signatures stay valid when terms are unchanged");

console.log("contractSigning.test.js: all passed");
