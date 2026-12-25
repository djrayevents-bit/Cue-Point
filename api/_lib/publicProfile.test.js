const assert = require("assert");
const { publicPortalEvent, publicPortalContract, publicPortalInvoice } = require("./publicProfile");

const event = publicPortalEvent({
  id: 12,
  name: "Smith Wedding",
  client: "Ada",
  date: "2026-06-01",
  notes: "Do not tell the client",
  assignedStaffIds: ["s1"],
  gearIds: ["g1"],
  totalFee: 2500,
  cost: 400,
  profit: 2100,
  music: { mustPlay: "September", sections: [{ id: "a", name: "First Dance", type: "special", song: { title: "At Last", artist: "Etta" } }] },
  venueFull: { name: "Hall", address: "1 Main", secretCode: "nope" },
});

assert.strictEqual(event.name, "Smith Wedding");
assert.strictEqual(event.totalFee, 2500);
assert.strictEqual(event.notes, undefined);
assert.strictEqual(event.assignedStaffIds, undefined);
assert.strictEqual(event.gearIds, undefined);
assert.strictEqual(event.cost, undefined);
assert.strictEqual(event.profit, undefined);
assert.strictEqual(event.venueFull.secretCode, undefined);
assert.strictEqual(event.music.mustPlay, "September");

const contract = publicPortalContract({
  id: "c1",
  name: "Agreement",
  filledBody: "Terms",
  internalNotes: "secret",
  status: "Awaiting Signature",
});
assert.strictEqual(contract.filledBody, "Terms");
assert.strictEqual(contract.internalNotes, undefined);

const invoice = publicPortalInvoice({
  id: "i1",
  amount: 2500,
  internalMemo: "secret",
  lineItems: [{ description: "DJ", qty: 1, rate: 2500 }],
});
assert.strictEqual(invoice.amount, 2500);
assert.strictEqual(invoice.internalMemo, undefined);

console.log("publicProfile.test.js: all passed");
