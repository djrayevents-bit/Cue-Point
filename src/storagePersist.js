/** Debounced localStorage writes with an in-memory latest value and guaranteed flush. */

export const LOCAL_WRITE_DEBOUNCE_MS = 280;
export const TYPING_IDLE_MS = 1400;

export const storageFingerprint = (value) => {
  try {
    const raw = JSON.stringify(value);
    return raw === undefined ? "" : raw;
  } catch {
    return "";
  }
};

export function createMemoryStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => { map.set(key, String(value)); },
    removeItem: (key) => { map.delete(key); },
  };
}

export function createStoragePersist({
  storage,
  prefix = "cuepoint_",
  debounceMs = LOCAL_WRITE_DEBOUNCE_MS,
  setTimeoutFn = setTimeout,
  clearTimeoutFn = clearTimeout,
} = {}) {
  if (!storage) throw new Error("storage is required");

  const pending = new Map();
  const latest = new Map();
  const lastWrittenFp = new Map();
  let lastUserEditAt = 0;

  const storageKey = (key) => prefix + key;

  const noteUserEdit = () => {
    lastUserEditAt = Date.now();
  };

  const isUserTypingRecently = (idleMs = TYPING_IDLE_MS) => (
    lastUserEditAt > 0 && (Date.now() - lastUserEditAt) < idleMs
  );

  const readStored = (key) => {
    try {
      const raw = storage.getItem(storageKey(key));
      if (raw == null) return undefined;
      return JSON.parse(raw);
    } catch {
      return undefined;
    }
  };

  const writeNow = (key, value) => {
    const fp = storageFingerprint(value);
    latest.set(key, value);
    if (lastWrittenFp.get(key) === fp) {
      pending.delete(key);
      return false;
    }
    try {
      storage.setItem(storageKey(key), fp);
      lastWrittenFp.set(key, fp);
      pending.delete(key);
      return true;
    } catch {
      return false;
    }
  };

  const rememberLatest = (key, value) => {
    latest.set(key, value);
    const fp = storageFingerprint(value);
    if (!lastWrittenFp.has(key)) {
      const stored = storage.getItem(storageKey(key));
      if (stored != null) lastWrittenFp.set(key, stored);
    }
    return fp;
  };

  const scheduleWrite = (key, value) => {
    noteUserEdit();
    const fp = rememberLatest(key, value);
    const existing = pending.get(key);
    if (existing) clearTimeoutFn(existing.timer);
    if (lastWrittenFp.get(key) === fp && !existing) {
      pending.delete(key);
      return false;
    }
    const timer = setTimeoutFn(() => {
      const job = pending.get(key);
      if (!job) return;
      writeNow(key, job.value);
    }, debounceMs);
    pending.set(key, { value, timer, fingerprint: fp });
    return true;
  };

  const flushKey = (key) => {
    const job = pending.get(key);
    if (!job) {
      if (latest.has(key)) return latest.get(key);
      return readStored(key);
    }
    clearTimeoutFn(job.timer);
    writeNow(key, job.value);
    return job.value;
  };

  const flushAll = () => {
    [...pending.keys()].forEach((key) => flushKey(key));
  };

  const readLatest = (key, fallback) => {
    if (pending.has(key)) return pending.get(key).value;
    if (latest.has(key)) return latest.get(key);
    const stored = readStored(key);
    return stored === undefined ? fallback : stored;
  };

  const hydrateLatest = (key, value) => {
    latest.set(key, value);
    lastWrittenFp.set(key, storageFingerprint(value));
    const job = pending.get(key);
    if (job) {
      clearTimeoutFn(job.timer);
      pending.delete(key);
    }
  };

  const pendingKeys = () => [...pending.keys()];

  const hasPending = (key) => (key == null ? pending.size > 0 : pending.has(key));

  return {
    scheduleWrite,
    flushKey,
    flushAll,
    readLatest,
    hydrateLatest,
    pendingKeys,
    hasPending,
    noteUserEdit,
    isUserTypingRecently,
    writeNow,
  };
}

const browserStorage = typeof localStorage !== "undefined" ? localStorage : createMemoryStorage();

export const appStoragePersist = createStoragePersist({ storage: browserStorage });

export const scheduleLocalStorageWrite = (key, value) => appStoragePersist.scheduleWrite(key, value);
export const flushLocalStorageKey = (key) => appStoragePersist.flushKey(key);
export const flushAllLocalStorageWrites = () => appStoragePersist.flushAll();
export const readLatestStorageValue = (key, fallback) => appStoragePersist.readLatest(key, fallback);
export const hydrateLatestStorageValue = (key, value) => appStoragePersist.hydrateLatest(key, value);
export const noteUserEdit = () => appStoragePersist.noteUserEdit();
export const isUserTypingRecently = (idleMs) => appStoragePersist.isUserTypingRecently(idleMs);
export const hasPendingLocalWrites = () => appStoragePersist.hasPending();
