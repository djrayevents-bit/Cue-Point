import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const assert = (cond, msg) => {
  if (!cond) throw new Error(msg);
};

const src = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "cueInboxApi.js"), "utf8");
assert(src.includes("dailyBrief: true"), "morning brief defaults on");
assert(src.includes('key: "leadFollowup"'), "settings include lead follow-ups");
assert(src.includes('key: "invoiceReminder"'), "settings include past-due reminders");
assert(src.includes('key: "gigReminder"'), "settings include gig reminders");
assert(src.includes('cueInbox: true'), "inbox calls reuse /api/cue/chat");

console.log("cueInboxApi.test.js OK");
