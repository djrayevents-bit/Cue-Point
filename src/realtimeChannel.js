/**
 * Safe Supabase Realtime helpers.
 *
 * supabase.channel(topic) returns the existing instance while that topic is
 * still registered. postgres_changes / presence listeners cannot be added after
 * subscribe(), so a second mount or a remount that races async removeChannel()
 * throws: cannot add `postgres_changes` callbacks for realtime:<topic> after `subscribe()`.
 *
 * Unique per-subscribe names avoid topic reuse. Shared subscriptions fan one
 * channel out to every listener and tear it down only when the last one leaves.
 */

let channelSeq = 0;

export function uniqueChannelName(base) {
  channelSeq += 1;
  const rand = typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  return `${String(base || "realtime")}:${channelSeq}:${rand}`;
}

function postgresSpec({ event = "*", schema = "public", table, filter } = {}) {
  const spec = { event, schema, table };
  if (filter) spec.filter = filter;
  return spec;
}

export function subscribePostgresChanges(client, options = {}) {
  const {
    name,
    table,
    schema = "public",
    event = "*",
    filter,
    changes,
    onPayload,
    onStatus,
  } = options;

  const bindings = Array.isArray(changes) && changes.length
    ? changes
    : [{ event, schema, table, filter, onPayload }];

  const channelName = uniqueChannelName(name || table || "realtime");
  let channel = client.channel(channelName);
  for (const binding of bindings) {
    channel = channel.on("postgres_changes", postgresSpec(binding), (payload) => {
      (binding.onPayload || onPayload)?.(payload);
    });
  }
  channel.subscribe((status, err) => {
    onStatus?.(status, err);
  });

  let closed = false;
  return () => {
    if (closed) return;
    closed = true;
    try {
      client.removeChannel(channel);
    } catch {
      /* already removed */
    }
  };
}

export function createSharedPostgresSubscription(client, options = {}) {
  const listeners = new Map();
  let nextId = 1;
  let stop = null;

  const fanOut = (payload) => {
    for (const listener of [...listeners.values()]) {
      try {
        listener(payload);
      } catch (err) {
        console.error("[realtime] listener failed", err);
      }
    }
  };

  const start = () => {
    const changes = Array.isArray(options.changes) && options.changes.length
      ? options.changes.map((binding) => ({ ...binding, onPayload: fanOut }))
      : undefined;
    stop = subscribePostgresChanges(client, {
      ...options,
      changes,
      onPayload: fanOut,
    });
  };

  return function subscribe(onChange) {
    const id = nextId;
    nextId += 1;
    listeners.set(id, typeof onChange === "function" ? onChange : () => {});
    if (!stop) start();

    let active = true;
    return () => {
      if (!active) return;
      active = false;
      listeners.delete(id);
      if (listeners.size === 0 && stop) {
        const teardown = stop;
        stop = null;
        teardown();
      }
    };
  };
}
