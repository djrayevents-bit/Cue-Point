import { buildPhoneNotifications } from "./phoneNotifications.js";

const assert = (cond, msg) => {
  if (!cond) throw new Error(msg);
};

const cards = buildPhoneNotifications({
  events: [
    {
      id: 11,
      name: "Chen Wedding",
      client: "Ava Chen",
      portalMessages: [
        { id: "m1", sender: "client", text: "Can we add a ceremony mic?", createdAt: "2026-12-25T15:00:00.000Z" },
      ],
    },
    {
      id: 12,
      name: "Seen thread",
      portalMessages: [
        { id: "m2", sender: "client", text: "Thanks", createdAt: "2026-12-24T15:00:00.000Z" },
      ],
      portalMessagesSeenAt: "2026-12-25T16:00:00.000Z",
    },
  ],
  rentals: [
    {
      id: 21,
      eventName: "Backyard PA",
      client: "Kim",
      portalMessages: [
        { id: "m3", sender: "client", text: "What time is pickup?", createdAt: "2026-12-25T12:00:00.000Z" },
      ],
    },
  ],
  partnerRequests: [
    { id: "p1", status: "submitted", event_name: "Partner Gala", client_name: "Lee", event_date: "2026-12-31", created_at: "2026-12-25T09:00:00.000Z" },
    { id: "p2", status: "pending_partner_approval", event_name: "Owner Send", created_at: "2026-12-25T08:00:00.000Z" },
    { id: "p3", status: "accepted", event_name: "Already added" },
  ],
});

const message = cards.find((card) => card.id === "portal-msg-event-11");
assert(message, "unread event portal message becomes an alert");
assert(message.eventTab === "Messages" && message.eventId === 11, "message alert opens the event Messages tab");
assert(!cards.find((card) => card.id === "portal-msg-event-12"), "seen threads stay off Alerts");

const rentalMsg = cards.find((card) => card.id === "portal-msg-rental-21");
assert(rentalMsg?.section === "rentals" && rentalMsg.rentalId === 21, "rental messages open the rental thread");

const submitted = cards.find((card) => card.id === "partner-p1");
assert(submitted?.section === "partner", "submitted partner requests open Partner desk");
assert(cards.find((card) => card.id === "partner-p2")?.title === "Waiting on partner approval", "pending partner approval stays visible");
assert(!cards.find((card) => card.id === "partner-p3"), "accepted partner requests clear");

console.log("phoneNotifications tests passed");
