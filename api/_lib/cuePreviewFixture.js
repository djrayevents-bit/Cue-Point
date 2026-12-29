/**
 * Local Vite preview only. Never loaded by Vercel functions.
 * Serves fixture Cue inbox data so the feed can be exercised without production writes.
 */

const { generateCueSuggestions, buildDailyBrief, DEFAULT_SETTINGS } = require("./cueSuggestions");

function isPreviewEnabled() {
  return process.env.CUE_PREVIEW === "1";
}

const FIXTURE = {
  now: new Date("2026-12-29T15:00:00.000Z"),
  timeZone: "America/New_York",
  settings: { ...DEFAULT_SETTINGS },
  profile: { djName: "Ray", businessName: "DJ Ray Events", email: "hello@djray.test" },
  businesses: [
    { id: "biz_dj_ray", kind: "dj", name: "DJ Ray Events" },
    { id: "biz_rentals", kind: "rentals", name: "Rentals & Productions" },
  ],
  leads: [
    {
      id: 11,
      name: "Ava Chen",
      email: "ava@example.com",
      event: "Wedding",
      date: "2027-06-12",
      stage: "New Inquiry",
      createdAt: "2026-12-29",
      last: "Just now",
      businessId: "biz_dj_ray",
    },
    {
      id: 12,
      name: "Jordan Lee",
      email: "jordan@example.com",
      event: "Corporate Gala",
      stage: "Quoted",
      createdAt: "2026-12-20",
      lastContactDate: "2026-12-26",
      followUps: [{ date: "2026-12-26" }],
      businessId: "biz_dj_ray",
    },
  ],
  invoices: [
    {
      id: "INV-1",
      client: "Morgan Hale",
      email: "morgan@example.com",
      event: "Holiday Party",
      amount: 1800,
      paid: 600,
      due: "2026-12-20",
      status: "Overdue",
      businessId: "biz_dj_ray",
    },
  ],
  events: [
    {
      id: 90,
      name: "NYE Party",
      client: "Sam Ortiz",
      clientEmail: "sam@example.com",
      date: "2026-12-29",
      startTime: "20:00",
      venue: "The Hall",
      status: "Confirmed",
      businessId: "biz_dj_ray",
    },
  ],
  rentals: [
    {
      id: 5,
      eventName: "PA Package",
      client: "Kim",
      startDate: "2026-12-30",
      status: "Confirmed",
      businessId: "biz_rentals",
    },
  ],
  meetings: [
    {
      id: "m1",
      clientName: "Taylor Brooks",
      date: "2026-12-29",
      startTime: "11:00",
      status: "scheduled",
    },
  ],
  clients: [],
};

let store = null;

function seed() {
  const generated = generateCueSuggestions(FIXTURE);
  const suggestions = generated.map((row, i) => ({
    id: `00000000-0000-4000-8000-${String(i + 1).padStart(12, "0")}`,
    ...row,
    status: "pending",
  }));
  const brief = buildDailyBrief({ ...FIXTURE, suggestions });
  store = { suggestions, brief, settings: { ...DEFAULT_SETTINGS } };
}

function json(res, status, body) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json");
  res.end(JSON.stringify(body));
}

function readBody(req) {
  return new Promise((resolve) => {
    const chunks = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => {
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}"));
      } catch {
        resolve({});
      }
    });
  });
}

async function handlePreview(req, res) {
  if (req.method === "OPTIONS") {
    res.statusCode = 200;
    res.end();
    return;
  }
  if (!store) seed();
  const body = req.method === "POST" ? await readBody(req) : {};
  if (!body.cueInbox && !body.cueAction) {
    json(res, 400, { error: "Preview only handles Cue inbox actions" });
    return;
  }
  const action = body.cueAction || "list";
  if (action === "settings") return json(res, 200, { ok: true, settings: store.settings });
  if (action === "saveSettings") {
    store.settings = { ...store.settings, ...(body.settings || {}) };
    return json(res, 200, { ok: true, settings: store.settings });
  }
  if (action === "count") {
    return json(res, 200, { ok: true, pending: store.suggestions.filter((s) => s.status === "pending").length });
  }
  if (action === "dismiss" || action === "approve" || action === "edit") {
    const row = store.suggestions.find((s) => s.id === body.id);
    if (!row) return json(res, 404, { error: "Suggestion not found" });
    if (action === "edit") {
      row.draftSubject = body.subject || row.draftSubject;
      row.draftBody = body.body || row.draftBody;
    } else {
      row.status = action === "dismiss" ? "dismissed" : row.sendsClientEmail ? "sent" : "approved";
    }
    return json(res, 200, { ok: true, status: row.status, sent: action === "approve" && row.sendsClientEmail });
  }
  const pending = store.suggestions.filter((s) => s.status === "pending");
  return json(res, 200, {
    ok: true,
    settings: store.settings,
    brief: store.settings.dailyBrief ? store.brief : null,
    suggestions: pending,
    recent: store.suggestions.filter((s) => s.status !== "pending"),
  });
}

module.exports = { isPreviewEnabled, handlePreview, FIXTURE };
