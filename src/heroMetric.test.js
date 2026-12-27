import assert from "node:assert/strict";
import { fallbackHeroMetric, formatHeroCountdown, resolveHeroMetric } from "./heroMetric.js";

const now = new Date("2026-12-27T10:00:00");

{
  const metric = formatHeroCountdown({
    name: "Rivera Wedding",
    date: "2026-12-30",
    startTime: "18:00",
  }, now);
  assert.equal(metric.kind, "countdown");
  assert.equal(metric.lead, "3");
  assert.equal(metric.unit, "d");
  assert.equal(metric.trail, "8");
  assert.equal(metric.trailUnit, "h");
}

{
  const metric = formatHeroCountdown({
    name: "Tonight Gig",
    date: "2026-12-27",
    startTime: "18:00",
  }, now);
  assert.equal(metric.kind, "today");
  assert.equal(metric.lead, "Tonight");
  assert.equal(metric.unit, "· 6:00 PM");
}

{
  const metric = resolveHeroMetric({ remainingEvents: 4, now });
  assert.equal(metric.lead, "4");
  assert.equal(metric.unit, "gigs");
}

{
  const metric = fallbackHeroMetric({ rentalCount: 1 });
  assert.equal(metric.unit, "rental");
}

console.log("heroMetric tests passed");
