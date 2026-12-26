/** Registry so in-progress field drafts flush before navigation, hide, or sign-out. */

const flushers = new Set();

export function registerDraftFlush(flush) {
  if (typeof flush !== "function") return () => {};
  flushers.add(flush);
  return () => { flushers.delete(flush); };
}

export function flushAllDraftCommits() {
  [...flushers].forEach((flush) => {
    try { flush(); } catch { /* keep flushing the rest */ }
  });
}

export function pendingDraftFlushCount() {
  return flushers.size;
}

export function createDraftCommitController({
  getCommitted,
  commit,
  delayMs = 320,
  setTimeoutFn = setTimeout,
  clearTimeoutFn = clearTimeout,
} = {}) {
  let draft = getCommitted ? getCommitted() : "";
  let timer = null;
  let dirty = false;

  const clearTimer = () => {
    if (timer != null) {
      clearTimeoutFn(timer);
      timer = null;
    }
  };

  const flush = () => {
    clearTimer();
    if (!dirty) return draft;
    dirty = false;
    const committed = getCommitted ? getCommitted() : undefined;
    if (committed !== draft) commit?.(draft);
    return draft;
  };

  const setDraft = (next) => {
    draft = next;
    dirty = true;
    clearTimer();
    timer = setTimeoutFn(() => {
      timer = null;
      flush();
    }, delayMs);
    return draft;
  };

  const syncFromCommitted = (value) => {
    if (dirty) return draft;
    draft = value;
    return draft;
  };

  const unregister = registerDraftFlush(flush);

  return {
    getDraft: () => draft,
    setDraft,
    flush,
    syncFromCommitted,
    dispose: () => {
      flush();
      unregister();
    },
  };
}
