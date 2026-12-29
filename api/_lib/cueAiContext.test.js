const assert = require("assert");
const {
  minimizeEventForAi,
  minimizeLeadForAi,
  minimizeLeadsForAi,
  wantsContactDetails,
} = require("./cueAiContext");

const event = {
  id: 12,
  name: "Smith Wedding",
  client: "Ada",
  clientEmail: "ada@example.com",
  clientPhone: "4015550100",
  date: "2026-06-01",
  notes: "Internal",
  contacts: [{ first: "Ada", last: "Smith", email: "ada@example.com", phone: "4015550100", relationship: "Client" }],
  cost: 400,
  gearIds: ["g1"],
};

const chat = minimizeEventForAi(event, { intent: "chat", message: "What time does this start?" });
assert.strictEqual(chat.clientEmail, undefined);
assert.strictEqual(chat.contacts[0].email, undefined);
assert.strictEqual(chat.cost, undefined);
assert.strictEqual(chat.gearIds, undefined);
assert.strictEqual(chat.name, "Smith Wedding");

const mail = minimizeEventForAi(event, { intent: "lead_email", message: "Draft a reply" });
assert.strictEqual(mail.clientEmail, "ada@example.com");
assert.strictEqual(mail.contacts[0].phone, "4015550100");

assert.strictEqual(wantsContactDetails("chat", "What is their phone number?"), true);

const lead = minimizeLeadForAi(
  { id: 3, name: "Ada", email: "ada@example.com", phone: "401", stage: "New Inquiry", budget: 1000 },
  { intent: "chat", message: "How many leads?" }
);
assert.strictEqual(lead.email, undefined);
assert.strictEqual(lead.name, "Ada");

const leads = minimizeLeadsForAi(
  [
    { id: 1, name: "A", stage: "Lost", email: "a@example.com" },
    { id: 2, name: "B", stage: "New Inquiry", email: "b@example.com" },
  ],
  { intent: "chat", message: "pipeline" }
);
assert.strictEqual(leads.length, 1);
assert.strictEqual(leads[0].email, undefined);

console.log("cueAiContext.test.js OK");
