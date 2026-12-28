import {
  createDraftCommitController,
  flushAllDraftCommits,
  pendingDraftFlushCount,
  registerDraftFlush,
} from "./draftCommit.js";

const assert = (cond, msg) => {
  if (!cond) throw new Error(msg);
};

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

let committed = "start";
const commits = [];
const controller = createDraftCommitController({
  getCommitted: () => committed,
  commit: (value) => {
    committed = value;
    commits.push(value);
  },
  delayMs: 25,
});

assert(pendingDraftFlushCount() >= 1, "controller registers a global flush");
controller.setDraft("s");
controller.setDraft("sp");
controller.setDraft("spe");
assert(controller.getDraft() === "spe", "draft updates immediately while typing");
assert(committed === "start", "parent commit is delayed while typing");

await sleep(40);
assert(committed === "spe", "debounced commit writes the latest draft");
assert(commits.length === 1, "rapid typing commits once");

controller.setDraft("speed");
controller.flush();
assert(committed === "speed", "explicit flush commits without waiting");

controller.setDraft("speed!");
flushAllDraftCommits();
assert(committed === "speed!", "global flush commits pending drafts");

controller.syncFromCommitted("remote");
assert(controller.getDraft() === "remote", "clean drafts accept remote committed values");

controller.setDraft("local");
controller.syncFromCommitted("remote-2");
assert(controller.getDraft() === "local", "dirty drafts ignore remote sync until flush");
controller.flush();

controller.dispose();

let flushed = 0;
const unregister = registerDraftFlush(() => { flushed += 1; });
flushAllDraftCommits();
assert(flushed === 1, "registered flushers run");
unregister();
flushAllDraftCommits();
assert(flushed === 1, "unregistered flushers do not run");

console.log("draftCommit.test.js passed");
