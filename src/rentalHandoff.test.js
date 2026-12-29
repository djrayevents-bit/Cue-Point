import {
  CHECKIN_ACK,
  CHECKOUT_ACK,
  applyHandoffSignature,
  buildDamageDraftInvoice,
  compareHandoffs,
  conditionSummary,
  emptyHandoff,
  getHandoff,
  handoffHasIssues,
  isHandoffSigned,
  lateDays,
  validateHandoffUpload,
  withHandoff,
} from "./rentalHandoff.js";

const assert = (cond, msg) => {
  if (!cond) throw new Error(msg);
};

const rental = {
  id: 44,
  eventName: "Patio party",
  client: "Ada Renter",
  email: "ada@example.com",
  endDate: "2026-12-20",
  items: [
    { equipmentId: "spk", name: "Speaker", qty: 2 },
    { equipmentId: "mic", name: "Mic", qty: 1 },
  ],
};

assert(validateHandoffUpload({ type: "image/jpeg", size: 1200 }) === "", "jpeg accepted");
assert(validateHandoffUpload({ type: "application/pdf", size: 1200 }).includes("JPEG"), "pdf rejected");
assert(validateHandoffUpload({ type: "image/png", size: 9 * 1024 * 1024 }).includes("8 MB"), "oversize rejected");

const checkout = emptyHandoff(rental, "checkout");
assert(checkout.items.length === 2, "checkout lists rental items");
assert(checkout.items[0].qtyOut === 2, "qty out defaults from rental");
assert(checkout.items[0].condition === "good", "condition defaults to good");

checkout.items[0].condition = "scuffed";
checkout.items[0].notes = "small mark";
const rentalWithCheckout = withHandoff(rental, "checkout", checkout);
const checkin = emptyHandoff(rentalWithCheckout, "checkin");
assert(checkin.items[0].condition === "scuffed", "check-in starts from checkout condition");
assert(checkin.items[0].qtyBack === 2, "check-in qty back starts from qty out");
checkin.items[0].qtyBack = 1;
checkin.items[0].condition = "damaged";
checkin.items[1].condition = "missing";
checkin.items[1].qtyBack = 0;

const diffs = compareHandoffs(checkout, checkin);
assert(diffs[0].qtyShort === 1, "short quantity is highlighted");
assert(diffs[0].damaged === true, "damaged return is flagged");
assert(diffs[1].missing === true, "missing item is flagged");
assert(handoffHasIssues(diffs) === true, "issues detected");
assert(conditionSummary(checkout).includes("Scuffed"), "summary uses condition labels");

const signed = applyHandoffSignature(checkout, {
  signerName: "Ada Renter",
  signatureData: "data:image/png;base64,aaa",
  signedAt: "2026-12-20T18:00:00.000Z",
});
assert(signed.ok, "first signature saves");
assert(signed.handoff.signature.acknowledgment === CHECKOUT_ACK, "checkout acknowledgment");
const again = applyHandoffSignature(signed.handoff, {
  signerName: "Someone Else",
  signatureData: "data:image/png;base64,bbb",
});
assert(!again.ok, "signature cannot be altered after saving");
assert(isHandoffSigned(signed.handoff), "signed helper");

const returnSign = applyHandoffSignature(checkin, {
  signerName: "Ada Renter",
  signatureData: "data:image/png;base64,ccc",
});
assert(returnSign.handoff.signature.acknowledgment === CHECKIN_ACK, "return acknowledgment");

assert(lateDays(rental, "2026-12-20T12:00:00") === 0, "on-time return is not late");
assert(lateDays(rental, "2026-12-22T12:00:00") >= 1, "late return counts days");

const draft = buildDamageDraftInvoice({
  rental,
  checkout,
  checkin,
  makeId: () => "INV-DRAFT1",
  returnedAt: "2026-12-22T12:00:00",
});
assert(draft.status === "Draft", "damage charge stays a draft");
assert(draft.lineItems.some((li) => /Missing/.test(li.description)), "missing line drafted");
assert(draft.lineItems.some((li) => /Damage/.test(li.description)), "damage line drafted");
assert(draft.lineItems.some((li) => /Late/.test(li.description)), "late line drafted");
assert(draft.amount === 0, "draft is not auto-charged");

const stored = withHandoff(rental, "checkout", signed.handoff);
assert(stored.handoffs.checkout.signature.signerName === "Ada Renter", "handoff attaches to rental");
assert(getHandoff(stored, "checkout").items[0].condition === "scuffed", "saved condition reloads");

console.log("rentalHandoff.test.js: all passed");
