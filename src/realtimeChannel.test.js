import { readFileSync } from "node:fs";
import {
  createSharedPostgresSubscription,
  subscribePostgresChanges,
  uniqueChannelName,
} from "./realtimeChannel.js";

const assert = (cond, msg) => {
  if (!cond) throw new Error(msg);
};

function createMockSupabase({ delayRemoval = false } = {}) {
  const channels = [];
  const pendingRemovals = [];

  const topicFor = (name) => (String(name).startsWith("realtime:") ? String(name) : `realtime:${name}`);

  const client = {
    channels,
    channel(name) {
      const topic = topicFor(name);
      const existing = channels.find((c) => c.topic === topic);
      if (existing) return existing;
      const ch = {
        topic,
        state: "closed",
        bindings: [],
        on(type, filter, callback) {
          if (this.state === "joined" || this.state === "joining") {
            throw new Error(`cannot add \`${type}\` callbacks for ${this.topic} after \`subscribe()\`.`);
          }
          this.bindings.push({ type, filter, callback });
          return this;
        },
        subscribe(cb) {
          this.state = "joining";
          this.state = "joined";
          cb?.("SUBSCRIBED");
          return this;
        },
        emit(payload) {
          for (const binding of this.bindings) {
            const wanted = binding.filter?.event;
            if (!wanted || wanted === "*" || wanted === payload.eventType) binding.callback(payload);
          }
        },
      };
      channels.push(ch);
      return ch;
    },
    removeChannel(channel) {
      const finish = () => {
        channel.state = "closed";
        const idx = channels.indexOf(channel);
        if (idx >= 0) channels.splice(idx, 1);
      };
      channel.state = "leaving";
      if (delayRemoval) {
        pendingRemovals.push(finish);
        return Promise.resolve("ok");
      }
      finish();
      return Promise.resolve("ok");
    },
    flushRemovals() {
      while (pendingRemovals.length) pendingRemovals.shift()();
    },
  };
  return client;
}

function subscribeStatic(client, topic, onChange) {
  const channel = client
    .channel(topic)
    .on("postgres_changes", { event: "*", schema: "public", table: "partner_event_requests" }, () => {
      onChange?.();
    })
    .subscribe();
  return () => {
    client.removeChannel(channel);
  };
}

// Reproduce the production crash: a second subscriber on the same static topic
// after subscribe() throws, which is what #partner hit on desktop.
{
  const client = createMockSupabase();
  subscribeStatic(client, "partner-event-requests", () => {});
  let threw = null;
  try {
    subscribeStatic(client, "partner-event-requests", () => {});
  } catch (err) {
    threw = err;
  }
  assert(threw, "static topic reuse throws after subscribe()");
  assert(
    String(threw.message).includes("cannot add `postgres_changes` callbacks for realtime:partner-event-requests after `subscribe()`."),
    "crash message matches the live Partner Desk error"
  );
}

{
  const a = uniqueChannelName("partner-event-requests");
  const b = uniqueChannelName("partner-event-requests");
  assert(a !== b, "uniqueChannelName never repeats");
  assert(a.startsWith("partner-event-requests:"), "unique names keep the base topic prefix");
}

{
  const client = createMockSupabase({ delayRemoval: true });
  const seen = [];
  const stop = subscribePostgresChanges(client, {
    name: "user-data:abc",
    changes: [
      { event: "INSERT", schema: "public", table: "user_data", onPayload: (payload) => seen.push(payload.eventType) },
      { event: "UPDATE", schema: "public", table: "user_data", onPayload: (payload) => seen.push(payload.eventType) },
    ],
  });
  assert(client.channels.length === 1, "one channel is registered");
  assert(client.channels[0].topic !== "realtime:user-data:abc", "user-data channel name is unique per subscribe");
  client.channels[0].emit({ eventType: "INSERT" });
  client.channels[0].emit({ eventType: "UPDATE" });
  assert(seen.join(",") === "INSERT,UPDATE", "both postgres_changes bindings fire");

  stop();
  assert(client.channels.length === 1, "async removeChannel leaves the old topic registered until leave completes");

  const stopAgain = subscribePostgresChanges(client, {
    name: "user-data:abc",
    table: "user_data",
    onPayload: () => {},
  });
  assert(client.channels.length === 2, "remount creates a fresh unique channel instead of reusing the leaving one");
  stopAgain();
  client.flushRemovals();
  assert(client.channels.length === 0, "teardown removes every channel after leave completes");
}

{
  const client = createMockSupabase({ delayRemoval: true });
  const subscribePartner = createSharedPostgresSubscription(client, {
    name: "partner-event-requests",
    table: "partner_event_requests",
    event: "*",
    schema: "public",
  });
  let deskLoads = 0;
  let badgeLoads = 0;
  let partnerLoads = 0;

  const unsubDesk = subscribePartner(() => { deskLoads += 1; });
  const unsubBadge = subscribePartner(() => { badgeLoads += 1; });
  const unsubPartnerApp = subscribePartner(() => { partnerLoads += 1; });

  assert(client.channels.length === 1, "Partner Desk, sidebar badge, and PartnerApp share one channel");
  client.channels[0].emit({ eventType: "*" });
  assert(deskLoads === 1 && badgeLoads === 1 && partnerLoads === 1, "every Partner listener reloads on a change");

  unsubDesk();
  assert(client.channels.length === 1, "unmounting Partner Desk keeps the shared channel for remaining listeners");
  client.channels[0].emit({ eventType: "*" });
  assert(deskLoads === 1 && badgeLoads === 2 && partnerLoads === 2, "remaining listeners still receive updates");

  unsubBadge();
  unsubPartnerApp();
  assert(client.channels.length === 1, "last unsubscribe starts async teardown");
  client.flushRemovals();
  assert(client.channels.length === 0, "last unsubscribe removes the shared channel");

  const unsubRemount = subscribePartner(() => { deskLoads += 1; });
  assert(client.channels.length === 1, "remounting Partner Desk after teardown opens a new channel");
  unsubRemount();
  client.flushRemovals();
}

{
  const client = createMockSupabase({ delayRemoval: true });
  const subscribeShared = createSharedPostgresSubscription(client, {
    name: "partner-event-requests",
    table: "partner_event_requests",
  });
  const first = subscribeShared(() => {});
  first();
  const second = subscribeShared(() => {});
  assert(client.channels.length === 2, "resubscribe during async teardown uses a new unique topic");
  second();
  client.flushRemovals();
  assert(client.channels.length === 0, "both the leaving and replacement channels are removed");
}

{
  const partnerSrc = readFileSync(new URL("./partnerEventsApi.js", import.meta.url), "utf8");
  const appSrc = readFileSync(new URL("./App.jsx", import.meta.url), "utf8");
  assert(!partnerSrc.includes('.channel("partner-event-requests")'), "Partner Desk no longer opens a static realtime topic");
  assert(!appSrc.includes(".channel(`user-data:"), "user-data sync no longer opens a reusable realtime topic");
  assert(!appSrc.includes("supabase.channel("), "App.jsx has no remaining supabase.channel calls");
  assert(!partnerSrc.includes("supabase.channel("), "partnerEventsApi has no remaining supabase.channel calls");
}

console.log("realtimeChannel tests passed");
