const { createClient } = require("@supabase/supabase-js");
const { resolvePortalAccess } = require("./_lib/portalTokens");
const { applyCors } = require("./_lib/cors");
const { isRateLimited, clientIp } = require("./_lib/rateLimit");

const WINDOW_MS = 60 * 1000;
const MAX_REQUESTS = 20;

async function resolveAuth(req, supabase) {
  const authHeader = req.headers.authorization;
  if (authHeader?.startsWith("Bearer ")) {
    const accessToken = authHeader.split(" ")[1];
    const { data: { user }, error } = await supabase.auth.getUser(accessToken);
    if (!error && user) {
      return { ok: true, rateKey: `user:${user.id}` };
    }
  }

  // Portal capability tokens must travel in POST body (not query/Referer).
  if (req.method !== "POST") {
    return { ok: false, status: 401, error: "Unauthorized" };
  }

  const eventId = req.body?.eventId;
  const portalToken = req.body?.token;
  if (!eventId || !portalToken) {
    return { ok: false, status: 401, error: "Unauthorized" };
  }

  let access;
  try {
    access = await resolvePortalAccess(supabase, eventId, portalToken);
  } catch (e) {
    console.error("Portal token resolve error:", e);
    return { ok: false, status: 500, error: "DB error" };
  }
  if (!access?.djUserId) {
    return { ok: false, status: 401, error: "Invalid portal token" };
  }

  return { ok: true, rateKey: `portal:${String(eventId)}` };
}

async function searchSpotify(q) {
  const clientId = process.env.SPOTIFY_CLIENT_ID;
  const clientSecret = process.env.SPOTIFY_CLIENT_SECRET;
  if (!clientId || !clientSecret) {
    return { status: 500, error: "Spotify credentials not configured" };
  }

  const tokenRes = await fetch("https://accounts.spotify.com/api/token", {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      Authorization: "Basic " + Buffer.from(`${clientId}:${clientSecret}`).toString("base64"),
    },
    body: "grant_type=client_credentials",
  });
  const tokenData = await tokenRes.json();
  if (!tokenData.access_token) {
    return { status: 500, error: "Failed to get Spotify token" };
  }

  const searchRes = await fetch(
    `https://api.spotify.com/v1/search?q=${encodeURIComponent(q)}&type=track&limit=10&market=US`,
    { headers: { Authorization: `Bearer ${tokenData.access_token}` } }
  );
  const searchData = await searchRes.json();

  const tracks = (searchData.tracks?.items || []).map((t) => ({
    id: t.id,
    title: t.name,
    artist: t.artists.map((a) => a.name).join(", "),
    album: t.album.name,
    albumArt: t.album.images?.[1]?.url || t.album.images?.[0]?.url || null,
    previewUrl: t.preview_url,
    spotifyUrl: t.external_urls?.spotify || null,
    durationMs: t.duration_ms,
  }));

  return { status: 200, tracks };
}

module.exports = async (req, res) => {
  applyCors(req, res, {
    methods: "GET, POST, OPTIONS",
    headers: "Content-Type, Authorization",
  });
  if (req.method === "OPTIONS") return res.status(200).end();

  // GET: Bearer session only (no portal token in query string).
  // POST: Bearer or portal token in JSON body.
  if (req.method !== "GET" && req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  if (req.method === "GET" && (req.query?.token || req.query?.eventId)) {
    return res.status(405).json({
      error: "Use POST with token in body for portal Spotify search",
      code: "PORTAL_TOKEN_POST_REQUIRED",
    });
  }

  const supabase = createClient(
    process.env.SUPABASE_URL,
    process.env.SUPABASE_SERVICE_ROLE_KEY
  );

  const auth = await resolveAuth(req, supabase);
  if (!auth.ok) return res.status(auth.status).json({ error: auth.error });

  const ip = clientIp(req);
  if (await isRateLimited(`spotify:${auth.rateKey}:${ip}`, { limit: MAX_REQUESTS, windowMs: WINDOW_MS })) {
    return res.status(429).json({ error: "Too many requests. Please wait a moment." });
  }

  const q = req.method === "POST" ? (req.body?.q ?? req.query?.q) : req.query?.q;
  if (!q || !String(q).trim()) return res.status(400).json({ error: "Query required" });

  try {
    const result = await searchSpotify(String(q).trim().slice(0, 200));
    if (result.error) return res.status(result.status).json({ error: result.error });
    return res.status(200).json({ tracks: result.tracks });
  } catch (err) {
    console.error("Spotify search error:", err.message);
    return res.status(500).json({ error: "Search failed" });
  }
};
