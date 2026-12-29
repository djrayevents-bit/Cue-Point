import { defaultQuickTextRecipient, eventClientEmail } from "./quickTextRecipient.js";

const assert = (cond, msg) => {
  if (!cond) throw new Error(msg);
};

const options = [
  { email: "ava@example.com", label: "Ava Chen" },
  { email: "jordan@example.com", label: "Jordan Lee" },
];

assert(defaultQuickTextRecipient(null, options) === "", "no event leaves recipient blank");
assert(defaultQuickTextRecipient({ id: 1, client: "Northwind" }, options) === "", "event without email leaves recipient blank");
assert(eventClientEmail({ clientEmail: "ava@example.com" }) === "ava@example.com", "reads event clientEmail");
assert(
  defaultQuickTextRecipient({ clientEmail: "ava@example.com" }, options) === "ava@example.com",
  "event with client email prefills that recipient",
);
assert(
  defaultQuickTextRecipient({ email: "jordan@example.com" }, options) === "jordan@example.com",
  "event contact email can prefill",
);
assert(
  defaultQuickTextRecipient({ contacts: [{ email: "pat@example.com" }] }, options) === "pat@example.com",
  "first event contact email can prefill",
);
assert(
  defaultQuickTextRecipient(
    { clientId: 1, clientEmail: "old@example.com", date: "2099-01-01", status: "Confirmed" },
    [{ email: "new@example.com", label: "Ava Chen" }],
    [{ id: 1, email: "new@example.com" }],
  ) === "new@example.com",
  "upcoming events prefer the live client email",
);

console.log("quickTextRecipient tests passed");
