const { createClient } = require("@supabase/supabase-js");
const { resolveRentalQAccess } = require("./_lib/rentalQTokens");
const { isRateLimited, clientIp } = require("./_lib/rateLimit");
const { applyCors } = require("./_lib/cors");

const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY
);

const ALLOWED_WRITE_KEYS = ["questionnaireInstances"];

const PUBLIC_DJ_PROFILE_FIELDS = [
  "brandColor",
  "businessName",
  "djName",
  "logoPhoto",
  "city",
  "market",
  "location",
  "phone",
  "email",
  "website",
];

function publicDjProfile(profile) {
  if (!profile || typeof profile !== "object") return {};
  const out = {};
  for (const key of PUBLIC_DJ_PROFILE_FIELDS) {
    if (profile[key] != null && profile[key] !== "") out[key] = profile[key];
  }
  return out;
}

function isRentalInstance(q) {
  return !!(q && (q.kind === "rental" || (q.rentalId != null && q.rentalId !== "")));
}

function sameRental(rec, rentalId) {
  if (!isRentalInstance(rec)) return false;
  return String(rec.rentalId) === String(rentalId);
}

function publicRental(rental) {
  if (!rental || typeof rental !== "object") return null;
  return {
    id: rental.id,
    name: rental.eventName || rental.name || rental.client || "Rental",
    eventName: rental.eventName || rental.name || "",
    client: rental.client || "",
    startDate: rental.startDate || "",
    endDate: rental.endDate || "",
    pickupTime: rental.pickupTime || "",
    returnTime: rental.returnTime || "",
    venue: rental.venueFull?.name || rental.venue || "",
    fulfillmentType: rental.fulfillmentType || "",
  };
}

module.exports = async function handler(req, res) {
  applyCors(req, res, { methods: "POST, OPTIONS", headers: "Content-Type" });
  if (req.method === "OPTIONS") return res.status(200).end();
  if (req.method === "GET") {
    return res.status(405).json({ error: "Use POST with token in body" });
  }
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const rentalId = req.body?.rentalId;
  const token = req.body?.token;
  if (!rentalId || !token) return res.status(400).json({ error: "Missing params" });
  const id = String(rentalId);

  const ip = clientIp(req);
  if (await isRateLimited(`rental-q:${ip}:${id}`, { limit: 60, windowMs: 60 * 1000 })) {
    return res.status(429).json({ error: "Too many requests. Please wait a moment." });
  }

  let access;
  try {
    access = await resolveRentalQAccess(supabase, rentalId, token);
  } catch (e) {
    console.error("Rental Q token resolve error:", e);
    return res.status(500).json({ error: "DB error" });
  }
  if (!access?.djUserId) return res.status(401).json({ error: "Invalid token" });
  const djUserId = access.djUserId;

  const readKeys = [
    "djProfile",
    "rentals",
    "questionnaireInstances",
    "customQuestionnaires",
  ];
  const { data: rows, error } = await supabase
    .from("user_data").select("key, value").eq("user_id", djUserId).in("key", readKeys);
  if (error) return res.status(500).json({ error: "DB error" });

  const blob = {};
  for (const r of (rows || [])) blob[r.key] = r.value;

  const arr = (x) => (Array.isArray(x) ? x : []);
  const thisRental = arr(blob.rentals).find((r) => String(r.id) === id) || null;
  const questionnaireInstances = arr(blob.questionnaireInstances).filter((q) => sameRental(q, id));

  const buildLoadPayload = () => ({
    djProfile: publicDjProfile(blob.djProfile),
    customQuestionnaires: blob.customQuestionnaires ?? [],
    rental: publicRental(thisRental),
    questionnaireInstances,
  });

  const { action } = req.body || {};

  if (!action || action === "load") {
    return res.status(200).json(buildLoadPayload());
  }

  if (action === "submitAnswers") {
    const answers = req.body?.answers;
    const instanceId = req.body?.instanceId;
    if (!answers || typeof answers !== "object") {
      return res.status(400).json({ error: "Missing answers" });
    }
    const existing = arr(blob.questionnaireInstances);
    const idx = existing.findIndex((q) => {
      if (instanceId != null && String(q.id) === String(instanceId)) return sameRental(q, id);
      return sameRental(q, id);
    });
    if (idx < 0) return res.status(404).json({ error: "Questionnaire not found" });

    const current = existing[idx];
    const updated = {
      ...current,
      kind: "rental",
      rentalId: id,
      answers: { ...(current.answers || {}), ...answers },
      status: "Completed",
      submittedAt: new Date().toISOString(),
    };
    const merged = existing.map((q, i) => (i === idx ? updated : q));
    const { error: writeErr } = await supabase.from("user_data").upsert(
      { user_id: djUserId, key: "questionnaireInstances", value: merged, updated_at: new Date().toISOString() },
      { onConflict: "user_id,key" }
    );
    if (writeErr) return res.status(500).json({ error: writeErr.message });
    return res.status(200).json({ ok: true, instance: updated });
  }

  const { key, value } = req.body;
  if (!ALLOWED_WRITE_KEYS.includes(key)) {
    return res.status(403).json({ error: "Write not allowed for key: " + key });
  }

  const { data: cur, error: curErr } = await supabase
    .from("user_data").select("value").eq("user_id", djUserId).eq("key", key).maybeSingle();
  if (curErr) return res.status(500).json({ error: curErr.message });

  const existing = Array.isArray(cur?.value) ? cur.value : [];
  const others = existing.filter((r) => !sameRental(r, id));
  const incoming = (Array.isArray(value) ? value : [])
    .filter((r) => sameRental(r, id) || r?.rentalId == null)
    .map((r) => ({
      ...r,
      kind: "rental",
      rentalId: r?.rentalId ?? id,
      eventId: r?.eventId ?? undefined,
    }));
  // Drop accidental eventId on rental rows so event portal never picks them up
  const cleaned = incoming.map((r) => {
    const next = { ...r, kind: "rental", rentalId: id };
    if (next.eventId != null && String(next.eventId) === id) delete next.eventId;
    return next;
  });
  const merged = [...others, ...cleaned];

  const { error: writeErr } = await supabase.from("user_data").upsert(
    { user_id: djUserId, key, value: merged, updated_at: new Date().toISOString() },
    { onConflict: "user_id,key" }
  );
  if (writeErr) return res.status(500).json({ error: writeErr.message });
  return res.status(200).json({ ok: true });
};
