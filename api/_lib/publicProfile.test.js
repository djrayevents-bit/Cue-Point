const assert = require("assert");
const {
  publicProfile,
  publicPortalEvent,
  publicPortalContract,
  publicPortalInvoice,
  publicPortalTimeline,
  publicPortalRequest,
  publicQuestionnaireInstance,
  publicBookingPackage,
  publicBookingAddOn,
} = require("./publicProfile");

const photoEvent = publicPortalEvent({ id: 1, portalHeroPhoto: "data:image/jpeg;base64,abc", notes: "secret" });
assert(photoEvent.portalHeroPhoto === "data:image/jpeg;base64,abc", "portal hero photo is returned to this event portal");
assert(!publicPortalEvent({ id: 1, portalHeroPhoto: "https://example.com/x.jpg" }).portalHeroPhoto, "non data-url photos stay off the portal");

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
  music: {
    mustPlay: "September",
    sections: [{
      id: "a",
      name: "First Dance",
      type: "special",
      notes: "Spotlight",
      songLimit: 1,
      song: { title: "At Last", artist: "Etta", addedBy: "client", bpm: 90 },
    }],
  },
  venueFull: { name: "Hall", address: "1 Main", secretCode: "nope" },
  selectedAddonsData: [{ id: "ao1", name: "Extra Hour", qty: 1, price: 200, cost: 40 }],
  portalPayOptions: [{ id: "venmo", label: "Venmo", detail: "@ray", secret: "nope" }],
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
assert.strictEqual(event.music.sections[0].notes, "Spotlight");
assert.strictEqual(event.music.sections[0].song.addedBy, "client");
assert.strictEqual(event.music.sections[0].song.bpm, undefined);
assert.strictEqual(event.selectedAddonsData[0].cost, undefined);
assert.strictEqual(event.portalPayOptions[0].secret, undefined);

const profile = publicProfile({
  businessName: "Rentals & Productions",
  bgPhoto: "data:image/png;base64,abc",
  fullName: "Ray",
  taxId: "secret",
});
assert.strictEqual(profile.bgPhoto, "data:image/png;base64,abc");
assert.strictEqual(profile.fullName, "Ray");
assert.strictEqual(profile.taxId, undefined);

const contract = publicPortalContract({
  id: "c1",
  name: "Agreement",
  filledBody: "Terms",
  internalNotes: "secret",
  status: "Awaiting Signature",
  event: "Smith Wedding",
  eventDate: "2026-06-01",
});
assert.strictEqual(contract.filledBody, "Terms");
assert.strictEqual(contract.internalNotes, undefined);
assert.strictEqual(contract.event, "Smith Wedding");
assert.strictEqual(contract.eventDate, "2026-06-01");
assert.strictEqual(publicPortalContract({ id: "draft", status: "Draft", filledBody: "Secret draft" }), null, "unsent draft contracts stay off the portal");
assert.strictEqual(publicPortalContract({
  id: "signed",
  status: "Signed",
  filledBody: "Changed later",
  signedSnapshot: { filledBody: "Original signed terms", signedBy: "Ada" },
}).filledBody, "Original signed terms", "portal contract uses the signed snapshot");

const invoice = publicPortalInvoice({
  id: "i1",
  amount: 2500,
  internalMemo: "secret",
  lineItems: [{ description: "DJ", qty: 1, rate: 2500 }],
});
assert.strictEqual(invoice.amount, 2500);
assert.strictEqual(invoice.internalMemo, undefined);
assert.strictEqual(publicPortalInvoice({ id: "draft", status: "Draft", amount: 10 }), null, "draft invoices stay off the portal");

const timeline = publicPortalTimeline([{
  id: "m1",
  time: "17:00",
  event: "Guest arrival",
  note: "Background music",
  staffPay: 200,
  playlistSongs: [{ title: "Lovely Day", addedBy: "client", internal: true }],
  clientComments: [{ id: "c1", text: "Can we start later?", from: "client", staffNote: "nope" }],
}]);
assert.strictEqual(timeline[0].note, "Background music");
assert.strictEqual(timeline[0].staffPay, undefined);
assert.strictEqual(timeline[0].playlistSongs[0].addedBy, "client");
assert.strictEqual(timeline[0].playlistSongs[0].internal, undefined);
assert.strictEqual(timeline[0].clientComments[0].staffNote, undefined);

const request = publicPortalRequest({
  id: 1,
  eventId: 12,
  song: "September",
  type: "must_play",
  internalFlag: true,
});
assert.strictEqual(request.song, "September");
assert.strictEqual(request.internalFlag, undefined);

const instance = publicQuestionnaireInstance({
  id: "q1",
  eventId: 12,
  shareToken: "secret-share",
  recipientEmail: "hidden@example.com",
  questions: [{ id: "qq1", q: "Arrival?", type: "text", section: "Timing" }],
  answers: { qq1: { answer: "5pm" } },
});
assert.strictEqual(instance.shareToken, undefined);
assert.strictEqual(instance.recipientEmail, undefined);
assert.strictEqual(instance.questions[0].q, "Arrival?");

const pkg = publicBookingPackage({
  id: 1,
  name: "Gold",
  price: 1800,
  equipmentIds: ["g1"],
  cost: 200,
});
assert.strictEqual(pkg.name, "Gold");
assert.strictEqual(pkg.equipmentIds, undefined);
assert.strictEqual(pkg.cost, undefined);

const addon = publicBookingAddOn({ id: "ao1", name: "Extra Hour", price: 200, maxQty: 1, cost: 20 });
assert.strictEqual(addon.maxQty, 1);
assert.strictEqual(addon.cost, undefined);

const portalContacts = publicPortalEvent({
  id: 13,
  name: "Contact visibility",
  contacts: [
    { first: "Ada", last: "Client", email: "ada@example.com", phone: "4015550100" },
    { first: "Pat", last: "Planner", email: "pat@example.com", phone: "4015550199" },
    { first: "Sam", last: "Shown", email: "sam@example.com", phone: "4015550111", showOnPortal: true },
  ],
});
assert.strictEqual(portalContacts.contacts[0].email, "ada@example.com", "main client stays visible");
assert.strictEqual(portalContacts.contacts[1].email, "", "additional contacts hide email by default");
assert.strictEqual(portalContacts.contacts[1].phone, "", "additional contacts hide phone by default");
assert.strictEqual(portalContacts.contacts[2].email, "sam@example.com", "owner can show an additional contact");

console.log("publicProfile.test.js: all passed");
