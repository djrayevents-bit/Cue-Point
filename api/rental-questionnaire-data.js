/**
 * Rental client portal API (separate from event /api/portal-data).
 * Token index: rentalQToken:<token> / rentalQuestionnaireTokens blob.
 */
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

function sameRentalQ(rec, rentalId) {
  if (!isRentalInstance(rec)) return false;
  return String(rec.rentalId) === String(rentalId);
}

function linksToRental(rec, rentalId) {
  if (!rec) return false;
  if (rec.rentalId != null && String(rec.rentalId) === String(rentalId)) return true;
  return false;
}

function publicRental(rental) {
  if (!rental || typeof rental !== "object") return null;
  const venueFull = rental.venueFull || {};
  return {
    id: rental.id,
    name: rental.eventName || rental.name || rental.client || "Rental",
    eventName: rental.eventName || rental.name || "",
    client: rental.client || "",
    email: rental.email || "",
    phone: rental.phone || "",
    startDate: rental.startDate || "",
    endDate: rental.endDate || "",
    pickupTime: rental.pickupTime || "",
    returnTime: rental.returnTime || "",
    fulfillmentType: rental.fulfillmentType || "",
    returnPickupOption: rental.returnPickupOption || "",
    venue: venueFull.name || rental.venue || "",
    venueAddress: [venueFull.address, venueFull.city, venueFull.state, venueFull.zip].filter(Boolean).join(", "),
    venueRoom: venueFull.room || "",
    items: Array.isArray(rental.items)
      ? rental.items.map((it) => ({
          name: it.name || "Gear",
          qty: Number(it.qty) || 1,
          category: it.category || "Other",
        }))
      : [],
    invoiceId: rental.invoiceId || null,
    contractId: rental.contractId || null,
    depositHeld: rental.depositHeld ?? null,
  };
}

function publicContract(c) {
  if (!c) return null;
  return {
    id: c.id,
    name: c.name || "Rental agreement",
    status: c.status || "Draft",
    client: c.client || "",
    value: c.value ?? c.total ?? null,
    filledBody: c.filledBody || "",
    signed: c.signed || null,
    signedBy: c.signedBy || null,
    signedAt: c.signedAt || c.signedDate || null,
    signatureData: c.signatureData || null,
    djSigned: !!c.djSigned,
    djSignedBy: c.djSignedBy || null,
    headerConfig: c.headerConfig || null,
    rentalId: c.rentalId || null,
  };
}

function publicInvoice(inv) {
  if (!inv) return null;
  return {
    id: inv.id,
    status: inv.status || "Unpaid",
    amount: Number(inv.amount) || 0,
    depositAmount: Number(inv.depositAmount) || 0,
    depositPaid: Number(inv.depositPaid) || 0,
    balancePaid: Number(inv.balancePaid) || 0,
    paid: Number(inv.paid) || 0,
    due: inv.due || "",
    issued: inv.issued || "",
    event: inv.event || "",
    lineItems: Array.isArray(inv.lineItems)
      ? inv.lineItems.map((li) => ({
          description: li.description || "",
          qty: li.qty || 1,
          amount: Number(li.amount ?? ((li.rate || 0) * (li.qty || 1))) || 0,
          category: li.category || "",
        }))
      : [],
    rentalId: inv.rentalId || null,
  };
}

function applyClientSignature(contract, { signerName, signatureData, signedAt }) {
  const when = signedAt || new Date().toLocaleDateString("en-US", {
    month: "long", day: "numeric", year: "numeric",
  });
  const logEntry = {
    time: new Date().toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit" }),
    action: `Signed by ${signerName}`,
    color: "#16A34A",
  };
  return {
    ...contract,
    status: "Signed",
    signed: when,
    signedDate: when,
    signedAt: when,
    signedBy: signerName,
    signatureDrawn: true,
    ...(signatureData != null ? { signatureData } : {}),
    openLog: [...(Array.isArray(contract.openLog) ? contract.openLog : []), logEntry],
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
  if (await isRateLimited(`rental-portal:${ip}:${id}`, { limit: 60, windowMs: 60 * 1000 })) {
    return res.status(429).json({ error: "Too many requests. Please wait a moment." });
  }

  let access;
  try {
    access = await resolveRentalQAccess(supabase, rentalId, token);
  } catch (e) {
    console.error("Rental portal token resolve error:", e);
    return res.status(500).json({ error: "DB error" });
  }
  if (!access?.djUserId) return res.status(401).json({ error: "Invalid token" });
  const djUserId = access.djUserId;

  const readKeys = [
    "djProfile",
    "rentals",
    "questionnaireInstances",
    "customQuestionnaires",
    "contracts",
    "invoices",
  ];
  const { data: rows, error } = await supabase
    .from("user_data").select("key, value").eq("user_id", djUserId).in("key", readKeys);
  if (error) return res.status(500).json({ error: "DB error" });

  const blob = {};
  for (const r of (rows || [])) blob[r.key] = r.value;

  const arr = (x) => (Array.isArray(x) ? x : []);
  const thisRental = arr(blob.rentals).find((r) => String(r.id) === id) || null;
  const questionnaireInstances = arr(blob.questionnaireInstances).filter((q) => sameRentalQ(q, id));
  const contracts = arr(blob.contracts)
    .filter((c) => linksToRental(c, id) || (thisRental?.contractId != null && String(c.id) === String(thisRental.contractId)))
    .map(publicContract)
    .filter(Boolean);
  const invoices = arr(blob.invoices)
    .filter((inv) => linksToRental(inv, id) || (thisRental?.invoiceId != null && String(inv.id) === String(thisRental.invoiceId)))
    .map(publicInvoice)
    .filter(Boolean);

  const buildLoadPayload = () => ({
    djProfile: publicDjProfile(blob.djProfile),
    customQuestionnaires: blob.customQuestionnaires ?? [],
    rental: publicRental(thisRental),
    questionnaireInstances,
    contracts,
    invoices,
    portalSettings: {
      allowContract: true,
      allowQuestionnaire: true,
      allowPayments: false,
      welcomeMsg: "",
    },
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
      if (instanceId != null && String(q.id) === String(instanceId)) return sameRentalQ(q, id);
      return sameRentalQ(q, id);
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

  if (action === "signContract") {
    const contractId = req.body?.contractId;
    const signerName = String(req.body?.signerName || "").trim();
    const signatureData = req.body?.signatureData;
    const signedAt = req.body?.signedAt;
    if (!contractId || !signerName) {
      return res.status(400).json({ error: "Missing contractId or signerName" });
    }
    const existing = arr(blob.contracts);
    const idx = existing.findIndex((c) => String(c?.id) === String(contractId));
    if (idx < 0) return res.status(404).json({ error: "Contract not found" });
    const current = existing[idx];
    const belongs =
      linksToRental(current, id)
      || (thisRental?.contractId != null && String(current.id) === String(thisRental.contractId));
    if (!belongs) return res.status(403).json({ error: "Contract does not belong to this rental" });
    if (current.status === "Signed" && current.signedBy) {
      return res.status(200).json({ ok: true, contract: publicContract(current), alreadySigned: true });
    }
    const updated = applyClientSignature(current, { signerName, signatureData, signedAt });
    if (!updated.rentalId) updated.rentalId = id;
    const merged = existing.map((c, i) => (i === idx ? updated : c));
    const { error: writeErr } = await supabase.from("user_data").upsert(
      { user_id: djUserId, key: "contracts", value: merged, updated_at: new Date().toISOString() },
      { onConflict: "user_id,key" }
    );
    if (writeErr) return res.status(500).json({ error: writeErr.message });
    return res.status(200).json({ ok: true, contract: publicContract(updated) });
  }

  const { key, value } = req.body;
  if (!ALLOWED_WRITE_KEYS.includes(key)) {
    return res.status(403).json({ error: "Write not allowed for key: " + key });
  }

  const { data: cur, error: curErr } = await supabase
    .from("user_data").select("value").eq("user_id", djUserId).eq("key", key).maybeSingle();
  if (curErr) return res.status(500).json({ error: curErr.message });

  const existing = Array.isArray(cur?.value) ? cur.value : [];
  const others = existing.filter((r) => !sameRentalQ(r, id));
  const incoming = (Array.isArray(value) ? value : [])
    .filter((r) => sameRentalQ(r, id) || r?.rentalId == null)
    .map((r) => ({
      ...r,
      kind: "rental",
      rentalId: r?.rentalId ?? id,
    }));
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
