const assert = require("assert");
const {
  generateCueSuggestions,
  buildDailyBrief,
  normalizeSettings,
  DEFAULT_SETTINGS,
} = require("./cueSuggestions");
const { wrapClientEmailHtml, canSpamFooter } = require("./cueEmail");

const now = new Date("2026-12-29T15:00:00.000Z"); // 10:00 America/New_York
const tz = "America/New_York";

const base = {
  now,
  timeZone: tz,
  settings: { ...DEFAULT_SETTINGS },
  businesses: [
    { id: "biz_dj_ray", kind: "dj", name: "DJ Ray Events", email: "hello@djray.test" },
    { id: "biz_rentals", kind: "rentals", name: "Rentals & Productions" },
  ],
  profile: { djName: "Ray", businessName: "DJ Ray Events", email: "hello@djray.test" },
  clients: [],
  existingKeys: [],
};

{
  const settings = normalizeSettings({ dailyBrief: false, extra: true });
  assert.strictEqual(settings.dailyBrief, false);
  assert.strictEqual(settings.leadFollowup, true);
  assert.strictEqual(settings.extra, undefined);
}

{
  const rows = generateCueSuggestions({
    ...base,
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
    ],
    invoices: [],
    events: [],
    rentals: [],
    meetings: [],
  });
  assert.strictEqual(rows.length, 1);
  assert.strictEqual(rows[0].kind, "lead_followup");
  assert.strictEqual(rows[0].dedupeKey, "lead_followup:11");
  assert.ok(rows[0].sendsClientEmail);
  assert.ok(rows[0].draftBody.includes("Ava"));
}

{
  const rows = generateCueSuggestions({
    ...base,
    leads: [
      {
        id: 12,
        name: "Ava Chen",
        email: "ava@example.com",
        event: "Wedding",
        stage: "Quoted",
        createdAt: "2026-12-20",
        lastContactDate: "2026-12-26",
        followUps: [{ date: "2026-12-26" }],
      },
    ],
    invoices: [],
    events: [],
    rentals: [],
    meetings: [],
  });
  assert.strictEqual(rows.length, 1);
  assert.strictEqual(rows[0].kind, "lead_nudge");
  assert.ok(rows[0].prompt.includes("3 days") || rows[0].payload.quietDays === 3);
}

{
  const rows = generateCueSuggestions({
    ...base,
    leads: [
      { id: 1, name: "Booked", email: "b@example.com", stage: "Booked", createdAt: "2026-12-01" },
      { id: 2, name: "Lost", email: "l@example.com", stage: "Lost", createdAt: "2026-12-01" },
      { id: 3, name: "NoEmail", stage: "New Inquiry", createdAt: "2026-12-29" },
    ],
    invoices: [],
    events: [],
    rentals: [],
    meetings: [],
  });
  assert.strictEqual(rows.length, 0);
}

{
  const rows = generateCueSuggestions({
    ...base,
    existingKeys: ["lead_followup:11"],
    leads: [
      {
        id: 11,
        name: "Ava Chen",
        email: "ava@example.com",
        stage: "New Inquiry",
        createdAt: "2026-12-29",
        last: "Just now",
      },
    ],
    invoices: [],
    events: [],
    rentals: [],
    meetings: [],
  });
  assert.strictEqual(rows.length, 0, "existing/dismissed keys are not regenerated");
}

{
  const rows = generateCueSuggestions({
    ...base,
    settings: { ...DEFAULT_SETTINGS, leadFollowup: false, leadNudge: false },
    leads: [
      {
        id: 11,
        name: "Ava Chen",
        email: "ava@example.com",
        stage: "New Inquiry",
        createdAt: "2026-12-29",
        last: "Just now",
      },
    ],
    invoices: [],
    events: [],
    rentals: [],
    meetings: [],
  });
  assert.strictEqual(rows.length, 0, "disabled lead types produce nothing");
}

{
  const rows = generateCueSuggestions({
    ...base,
    leads: [],
    invoices: [
      {
        id: "INV-1",
        client: "Jordan Lee",
        email: "jordan@example.com",
        event: "Corporate Gala",
        amount: 1200,
        paid: 200,
        due: "2026-12-20",
        status: "Overdue",
        businessId: "biz_dj_ray",
      },
      {
        id: "INV-2",
        client: "Paid Client",
        email: "paid@example.com",
        amount: 500,
        paid: 500,
        due: "2026-12-01",
        status: "Paid",
      },
    ],
    events: [],
    rentals: [],
    meetings: [],
  });
  assert.strictEqual(rows.length, 1);
  assert.strictEqual(rows[0].kind, "invoice_reminder");
  assert.ok(rows[0].draftSubject.includes("$1,000") || rows[0].payload.balance === 1000);
}

{
  const rows = generateCueSuggestions({
    ...base,
    leads: [],
    invoices: [],
    events: [
      {
        id: 90,
        name: "NYE Party",
        client: "Sam",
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
        clientName: "Taylor",
        date: "2026-12-29",
        startTime: "11:00",
        status: "scheduled",
      },
      { id: "m2", clientName: "Gone", date: "2026-12-29", status: "cancelled" },
    ],
  });
  const kinds = rows.map((r) => r.kind).sort();
  assert.deepStrictEqual(kinds, ["gig_reminder", "meeting_reminder", "rental_reminder"]);
  assert.ok(rows.every((r) => r.sendsClientEmail === false));
}

{
  const brief = buildDailyBrief({
    now,
    timeZone: tz,
    profile: { djName: "Ray" },
    events: [{ id: 1, name: "NYE Party", date: "2026-12-29", startTime: "20:00", venue: "Hall" }],
    meetings: [],
    rentals: [],
    invoices: [{ id: "INV-1", client: "Jordan", amount: 400, paid: 0, due: "2026-12-20", status: "Overdue" }],
    leads: [{ id: 1, stage: "New Inquiry" }],
    suggestions: [{ status: "pending", sendsClientEmail: true, title: "New inquiry from Ava" }],
  });
  assert.ok(brief.subject.includes("2026-12-29"));
  assert.ok(brief.text.includes("NYE Party"));
  assert.ok(brief.text.includes("Jordan"));
  assert.ok(brief.text.includes("New inquiry from Ava"));
  assert.ok(brief.text.includes("Nothing is sent to a client until you tap Approve"));
  assert.strictEqual(brief.summary.events, 1);
  assert.strictEqual(brief.summary.draftedEmails, 1);
}

{
  const html = wrapClientEmailHtml({
    bodyText: "Hi <script>alert(1)</script>",
    brand: { businessName: "DJ Ray Events", brandColor: "#6C4DF6", address: "1 Main St" },
    recipientEmail: "ava@example.com",
  });
  assert.ok(!html.includes("<script>"));
  assert.ok(html.includes("&lt;script&gt;"));
  assert.ok(html.includes("unsubscribe"));
  const footer = canSpamFooter({
    brand: { businessName: "DJ Ray Events", address: "1 Main St" },
    recipientEmail: "ava@example.com",
  });
  assert.ok(footer.includes("DJ Ray Events"));
  assert.ok(footer.includes("1 Main St"));
}

{
  const rows = generateCueSuggestions({
    ...base,
    staff: [{ id: 7, name: "Alex Rivera" }],
    crewAvailability: {
      7: {
        unavailable: [{ id: "off-1", start: "2026-12-31", end: "2026-12-31", status: "pending", source: "crew", note: "Family" }],
        recurringOff: [],
      },
    },
    events: [{
      id: 44,
      name: "NYE Wedding",
      date: "2026-12-31",
      status: "Confirmed",
      assignedStaffIds: [7],
    }],
    crewConfirmations: {
      "event:44": { 7: { status: "declined", note: "Sick" } },
    },
  });
  assert.ok(rows.some((r) => r.kind === "crew_timeoff" && /Alex Rivera/.test(r.title)), "pending crew time off appears in Cue");
  assert.ok(rows.some((r) => r.kind === "crew_declined"), "crew declines appear in Cue");
  assert.ok(rows.every((r) => r.kind !== "crew_timeoff" || r.sendsClientEmail === false), "crew time off never auto-sends");
}

{
  const rows = generateCueSuggestions({
    ...base,
    staff: [{ id: 7, name: "Alex Rivera" }],
    events: [{
      id: 45,
      name: "Soon Gig",
      date: "2026-12-31",
      status: "Confirmed",
      assignedStaffIds: [7],
    }],
    crewConfirmations: {},
  });
  assert.ok(rows.some((r) => r.kind === "crew_unconfirmed"), "unconfirmed crew 3 days before a job appear in Cue");
}

console.log("cueSuggestions.test.js OK");
