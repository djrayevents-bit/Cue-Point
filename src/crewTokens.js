/** Owner-side minting and persistence for crew access and crew-sheet links. */

import { CREW_ACCESS_TTL_MS, CREW_SHEET_GRACE_DAYS, addDaysYmd, jobKey, ymd } from "./crewCore.js";

async function getSupabase() {
  const mod = await import("./supabase.js");
  return mod.supabase;
}

export const CREW_ACCESS_INDEX_PREFIX = "crewToken:";
export const CREW_SHEET_INDEX_PREFIX = "crewSheetToken:";

export function makeCrewSecretToken(byteLength = 18) {
  const n = Math.max(16, byteLength | 0);
  if (typeof crypto !== "undefined" && typeof crypto.getRandomValues === "function") {
    const bytes = new Uint8Array(n);
    crypto.getRandomValues(bytes);
    let bin = "";
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
  }
  throw new Error("This browser cannot create a secure crew link.");
}

export function crewAccessExpiry(now = Date.now()) {
  return new Date(now + CREW_ACCESS_TTL_MS).toISOString();
}

export function crewSheetExpiry(jobDate, now = Date.now()) {
  const end = addDaysYmd(ymd(jobDate) || new Date(now).toISOString().slice(0, 10), CREW_SHEET_GRACE_DAYS);
  return new Date(`${end}T23:59:59`).toISOString();
}

export function mintCrewAccessEntry(patch = {}) {
  return {
    token: makeCrewSecretToken(18),
    createdAt: new Date().toISOString(),
    expiresAt: crewAccessExpiry(),
    ...patch,
  };
}

export function mintCrewSheetEntry({ kind, jobId, staffId, jobDate, patch = {} } = {}) {
  return {
    token: makeCrewSecretToken(18),
    createdAt: new Date().toISOString(),
    expiresAt: crewSheetExpiry(jobDate),
    kind: kind === "rental" ? "rental" : "event",
    jobId: String(jobId),
    staffId: String(staffId),
    jobKey: jobKey(kind, jobId),
    ...patch,
  };
}

export function crewTokenString(entry) {
  if (!entry) return "";
  if (typeof entry === "string") return entry;
  return entry.token ? String(entry.token) : "";
}

export function isCrewEntryActive(entry, now = Date.now()) {
  if (!entry) return false;
  if (typeof entry === "string") return true;
  if (entry.revokedAt) return false;
  if (entry.expiresAt) {
    const exp = Date.parse(entry.expiresAt);
    if (Number.isFinite(exp) && exp < now) return false;
  }
  return !!entry.token;
}

export function crewAccessUrl(token) {
  return `${window.location.origin}/app/crew/${encodeURIComponent(String(token))}`;
}

export function crewSheetUrl(token) {
  return `${window.location.origin}/app/crew-sheet/${encodeURIComponent(String(token))}`;
}

async function persistIndexRows(supabase, userId, prefix, entries, previous = {}) {
  const ops = [];
  const nextTokens = new Set();
  for (const entry of Object.values(entries || {})) {
    const token = crewTokenString(entry);
    if (!token) continue;
    nextTokens.add(token);
    const value = typeof entry === "object" ? { ...entry } : { token };
    delete value.token;
    ops.push(supabase.from("user_data").upsert({
      user_id: userId,
      key: prefix + token,
      value,
      updated_at: new Date().toISOString(),
    }, { onConflict: "user_id,key" }));
  }
  for (const entry of Object.values(previous || {})) {
    const token = crewTokenString(entry);
    if (token && !nextTokens.has(token)) {
      ops.push(supabase.from("user_data").delete().eq("user_id", userId).eq("key", prefix + token));
    }
  }
  if (ops.length) await Promise.all(ops);
}

export async function persistCrewAccessTokens(tokens, previous = {}) {
  const supabase = await getSupabase();
  const { data: { session } } = await supabase.auth.getSession();
  if (!session?.user) return;
  const userId = session.user.id;
  const updated_at = new Date().toISOString();
  await supabase.from("user_data").upsert(
    { user_id: userId, key: "crewAccessTokens", value: tokens || {}, updated_at },
    { onConflict: "user_id,key" },
  );
  await persistIndexRows(supabase, userId, CREW_ACCESS_INDEX_PREFIX, tokens, previous);
}

export async function persistCrewSheetTokens(tokens, previous = {}) {
  const supabase = await getSupabase();
  const { data: { session } } = await supabase.auth.getSession();
  if (!session?.user) return;
  const userId = session.user.id;
  const updated_at = new Date().toISOString();
  await supabase.from("user_data").upsert(
    { user_id: userId, key: "crewSheetTokens", value: tokens || {}, updated_at },
    { onConflict: "user_id,key" },
  );
  await persistIndexRows(supabase, userId, CREW_SHEET_INDEX_PREFIX, tokens, previous);
}

export function ensureCrewAccessToken(tokens, staffId) {
  const map = { ...(tokens || {}) };
  const existing = map[staffId] || map[String(staffId)];
  if (isCrewEntryActive(existing)) return { tokens: map, entry: existing, created: false };
  const entry = mintCrewAccessEntry({ staffId: String(staffId) });
  map[String(staffId)] = entry;
  return { tokens: map, entry, created: true };
}

export function revokeCrewAccessToken(tokens, staffId) {
  const map = { ...(tokens || {}) };
  const existing = map[staffId] || map[String(staffId)];
  if (!existing) return map;
  map[String(staffId)] = {
    ...(typeof existing === "object" ? existing : { token: existing }),
    revokedAt: new Date().toISOString(),
  };
  return map;
}

export function sheetTokenKey(kind, jobId, staffId) {
  return `${jobKey(kind, jobId)}:${staffId}`;
}

export function ensureCrewSheetToken(tokens, { kind, jobId, staffId, jobDate }) {
  const map = { ...(tokens || {}) };
  const key = sheetTokenKey(kind, jobId, staffId);
  const existing = map[key];
  if (isCrewEntryActive(existing)) return { tokens: map, entry: existing, created: false };
  const entry = mintCrewSheetEntry({ kind, jobId, staffId, jobDate });
  map[key] = entry;
  return { tokens: map, entry, created: true };
}
