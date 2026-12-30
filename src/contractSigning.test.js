import {
  applyOwnerSignature,
  canSendContract,
  canShowContractOnPortal,
  clientSignReadiness,
  hashContractSnapshot,
  hasFirstAndLastName,
  invalidateOwnerSignature,
  namesMatch,
  ownerHasSigned,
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

const draft = {
  id: "c1",
  name: "Agreement",
  client: "Ada Lovelace",
  filledBody: "Terms A",
  status: "Draft",
  businessId: "biz_dj_ray",
};
assert(!canSendContract(draft), "unsigned draft cannot be sent");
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

const signed = reconcileOwnerSignature(draft, { businesses, partner: false });
assert(ownerHasSigned(signed), "owner auto-sign applies saved signature");
assert(canSendContract(signed), "owner-signed contract can be sent");
assert(signed.ownerSignature.role === "owner", "owner signature role is owner");
assert(signed.ownerSignature.snapshotHash === hashContractSnapshot(signed), "owner hash matches snapshot");

const partnered = reconcileOwnerSignature(draft, { businesses, partner: true });
assert(!partnered.djSigned && !partnered.ownerSignature, "partner logins never auto-sign as the owner");

const edited = reconcileOwnerSignature({ ...signed, filledBody: "Terms B" }, { businesses, partner: false, previous: signed });
assert(edited.filledBody === "Terms B", "edited terms are kept");
assert(edited.ownerSignature.snapshotHash === hashContractSnapshot(edited), "owner signature is re-applied after edit");
assert(edited.ownerSignature.snapshotHash !== signed.ownerSignature.snapshotHash, "edit produces a new snapshot hash");

const invalidated = invalidateOwnerSignature(signed);
assert(!ownerHasSigned(invalidated), "invalidated owner signature cannot send");

const hashA = hashContractSnapshot(draft);
const hashB = hashContractSnapshot({ ...draft, filledBody: "Terms A" });
assert(hashA === hashB, "same snapshot hashes the same");
assert(hashA !== hashContractSnapshot({ ...draft, filledBody: "Changed" }), "changed terms change the hash");
assert(sha256Hex("abc") === "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad", "sha256 matches the known test vector");

const noSetup = reconcileOwnerSignature(draft, { businesses: [{ id: "biz_dj_ray" }], partner: false });
assert(!canSendContract(noSetup), "missing owner signature setup blocks send");

const applied = applyOwnerSignature(draft, businesses[0].ownerSignature, { signedAt: "2026-12-30T15:00:00.000Z" });
assert(applied.djSignedBy.includes("Raymond Owner"), "owner display name includes typed legal name");

console.log("contractSigning.test.js: all passed");
