const assert = require("assert");
const {
  applyPortalHandoffSignature,
  pathBelongsToRental,
  publicHandoffsForRental,
  isHandoffSigned,
} = require("./rentalHandoff");

assert.strictEqual(pathBelongsToRental("user-1/44/checkout/p1.jpg", "user-1", "44"), true);
assert.strictEqual(pathBelongsToRental("user-1/99/checkout/p1.jpg", "user-1", "44"), false);
assert.strictEqual(pathBelongsToRental("user-2/44/checkout/p1.jpg", "user-1", "44"), false);
assert.strictEqual(pathBelongsToRental("user-1/44/checkout/../secret.jpg", "user-1", "44"), false);
assert.strictEqual(pathBelongsToRental("user-1/44/other/p1.jpg", "user-1", "44"), false);

const rental = {
  id: 44,
  client: "Ada",
  handoffs: {
    checkout: {
      kind: "checkout",
      items: [{ itemId: "spk", name: "Speaker", qtyOut: 2, condition: "good", notes: "" }],
      photos: [{ id: "p1", path: "user-1/44/checkout/p1.jpg", takenAt: "2026-12-20T18:00:00.000Z" }],
      signature: null,
    },
  },
};

const pub = publicHandoffsForRental(rental, { p1: "https://signed.example/p1" });
assert.strictEqual(pub.checkout.photos[0].url, "https://signed.example/p1");
assert.strictEqual(pub.checkout.photos[0].path, undefined);
assert.strictEqual(pub.checkin, null);

const missing = applyPortalHandoffSignature(rental, {
  kind: "checkin",
  signerName: "Ada",
  signatureData: "data:image/png;base64,iVBORw0KGgo=",
});
assert.strictEqual(missing.ok, false);

const signed = applyPortalHandoffSignature(rental, {
  kind: "checkout",
  signerName: "  Ada Renter  ",
  signatureData: "data:image/png;base64,iVBORw0KGgo=",
});
assert.strictEqual(signed.ok, true);
assert.strictEqual(signed.handoff.signature.signerName, "Ada Renter");
assert.strictEqual(signed.handoff.signature.signedVia, "portal");
assert.ok(isHandoffSigned(signed.handoff));

const frozen = applyPortalHandoffSignature(signed.rental, {
  kind: "checkout",
  signerName: "Hacker",
  signatureData: "data:image/png;base64,iVBORw0KGgo=",
});
assert.strictEqual(frozen.alreadySigned, true);
assert.strictEqual(frozen.handoff.signature.signerName, "Ada Renter");

const badSig = applyPortalHandoffSignature(rental, {
  kind: "checkout",
  signerName: "Ada",
  signatureData: "<script>alert(1)</script>",
});
assert.strictEqual(badSig.ok, false);

console.log("rentalHandoff.test.js: all passed");
