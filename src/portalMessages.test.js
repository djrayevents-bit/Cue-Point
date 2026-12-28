import {
  appendOwnerPortalMessage,
  markPortalMessagesSeen,
  unreadClientPortalCount,
} from "./portalMessages.js";

const assert = (cond, msg) => {
  if (!cond) throw new Error(msg);
};

const event = {
  id: 1,
  portalMessages: [
    { id: "a", sender: "client", text: "Hi", createdAt: "2026-12-25T10:00:00.000Z" },
    { id: "b", sender: "owner", text: "Hello", createdAt: "2026-12-25T10:05:00.000Z" },
    { id: "c", sender: "client", text: "Thanks", createdAt: "2026-12-25T11:00:00.000Z" },
  ],
};

assert(unreadClientPortalCount(event) === 2, "unseen client messages count");
assert(unreadClientPortalCount({ ...event, portalMessagesSeenAt: "2026-12-25T10:30:00.000Z" }) === 1, "seen stamp hides older client messages");
assert(unreadClientPortalCount({ ...event, portalMessagesSeenAt: "2026-12-25T12:00:00.000Z" }) === 0, "later seen stamp clears badge");

const replied = appendOwnerPortalMessage(event, "  On it  ", new Date("2026-12-25T12:00:00.000Z"));
assert(replied.portalMessages.length === 4, "owner reply appends");
assert(replied.portalMessages[3].sender === "owner", "owner sender");
assert(replied.portalMessages[3].text === "On it", "owner text trimmed");
assert(unreadClientPortalCount(replied) === 0, "reply marks thread seen");

const seen = markPortalMessagesSeen(event, new Date("2026-12-25T12:00:00.000Z"));
assert(unreadClientPortalCount(seen) === 0, "opening the thread clears unread");

console.log("portalMessages tests passed");
