import {
  createMemoryStorage,
  createStoragePersist,
  storageFingerprint,
} from "./storagePersist.js";

const assert = (cond, msg) => {
  if (!cond) throw new Error(msg);
};

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

assert(storageFingerprint({ a: 1 }) === '{"a":1}', "fingerprint stringifies objects");
assert(storageFingerprint(undefined) === "", "undefined fingerprint is empty via JSON");

const storage = createMemoryStorage();
const persist = createStoragePersist({ storage, debounceMs: 30 });

persist.scheduleWrite("events", [{ id: 1, notes: "a" }]);
assert(storage.getItem("cuepoint_events") == null, "debounced write does not hit storage immediately");
assert(persist.readLatest("events")[0].notes === "a", "latest value is readable before flush");
assert(persist.hasPending("events"), "pending write is tracked");

persist.scheduleWrite("events", [{ id: 1, notes: "ab" }]);
persist.scheduleWrite("events", [{ id: 1, notes: "abc" }]);
assert(persist.readLatest("events")[0].notes === "abc", "rapid writes keep the newest draft");

await sleep(50);
assert(JSON.parse(storage.getItem("cuepoint_events"))[0].notes === "abc", "debounced write stores the latest array once");
assert(!persist.hasPending("events"), "pending clears after debounce");

persist.scheduleWrite("events", [{ id: 1, notes: "abcd" }]);
persist.flushAll();
assert(JSON.parse(storage.getItem("cuepoint_events"))[0].notes === "abcd", "flushAll writes pending values immediately");
assert(!persist.hasPending(), "flushAll clears every pending key");

const writesBefore = storage.getItem("cuepoint_events");
const scheduled = persist.scheduleWrite("events", [{ id: 1, notes: "abcd" }]);
assert(scheduled === false, "no-op schedule is skipped when fingerprint matches");
assert(storage.getItem("cuepoint_events") === writesBefore, "no-op write does not rewrite storage");

persist.hydrateLatest("clients", [{ id: 2 }]);
storage.setItem("cuepoint_clients", JSON.stringify([{ id: 2 }]));
assert(persist.readLatest("clients")[0].id === 2, "hydrateLatest seeds in-memory reads");

persist.scheduleWrite("notes", "hello");
persist.flushKey("notes");
assert(storage.getItem("cuepoint_notes") === '"hello"', "flushKey writes a single pending key");

persist.noteUserEdit();
assert(persist.isUserTypingRecently(1000), "recent edits count as typing");

console.log("storagePersist.test.js passed");
