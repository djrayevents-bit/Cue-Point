/** Hero countdown / fallback metric for home, dashboard, and client portals. */

const padTime = (value) => {
  const raw = String(value || "").trim();
  if (!raw) return "";
  const match = raw.match(/^(\d{1,2}):(\d{2})/);
  if (!match) return raw;
  let hour = Number(match[1]);
  const minute = match[2];
  const suffix = hour >= 12 ? "PM" : "AM";
  hour = hour % 12 || 12;
  return `${hour}:${minute} ${suffix}`;
};

export function eventStartDate(event) {
  if (!event?.date) return null;
  const day = String(event.date).slice(0, 10);
  const time = String(event.startTime || event.pickupTime || "18:00").slice(0, 5);
  const stamp = new Date(`${day}T${time.length === 5 ? time : "18:00"}:00`);
  return Number.isNaN(stamp.getTime()) ? new Date(`${day}T00:00:00`) : stamp;
}

export function formatHeroCountdown(event, now = new Date()) {
  const start = eventStartDate(event);
  if (!start) return null;
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const eventDay = new Date(start.getFullYear(), start.getMonth(), start.getDate());
  const dayDiff = Math.round((eventDay - today) / 86400000);
  const timeLabel = padTime(event.startTime || event.pickupTime);

  if (dayDiff === 0) {
    const evening = start.getHours() >= 17;
    const word = evening ? "Tonight" : "Today";
    return {
      kind: "today",
      lead: word,
      unit: timeLabel ? `· ${timeLabel}` : "",
      trail: "",
      trailUnit: "",
      caption: event.name || event.client || "Upcoming event",
    };
  }

  const ms = Math.max(0, start.getTime() - now.getTime());
  const totalHours = Math.floor(ms / 3600000);
  const days = Math.floor(totalHours / 24);
  const hours = totalHours % 24;

  if (days <= 0) {
    return {
      kind: "hours",
      lead: String(Math.max(1, hours || 1)),
      unit: "h",
      trail: "",
      trailUnit: "",
      caption: event.name || event.client || "Upcoming event",
    };
  }

  return {
    kind: "countdown",
    lead: String(days),
    unit: "d",
    trail: hours > 0 ? String(hours) : "",
    trailUnit: hours > 0 ? "h" : "",
    caption: event.name || event.client || "Upcoming event",
  };
}

export function fallbackHeroMetric({ remainingEvents = 0, rentalCount = 0, activeCount = 0 } = {}) {
  if (remainingEvents > 0) {
    return {
      kind: "count",
      lead: String(remainingEvents),
      unit: remainingEvents === 1 ? "gig" : "gigs",
      trail: "",
      trailUnit: "",
      caption: "Still ahead this year",
    };
  }
  if (rentalCount > 0) {
    return {
      kind: "count",
      lead: String(rentalCount),
      unit: rentalCount === 1 ? "rental" : "rentals",
      trail: "",
      trailUnit: "",
      caption: "Open rentals",
    };
  }
  if (activeCount > 0) {
    return {
      kind: "count",
      lead: String(activeCount),
      unit: "live",
      trail: "",
      trailUnit: "",
      caption: "Active right now",
    };
  }
  return {
    kind: "empty",
    lead: "0",
    unit: "gigs",
    trail: "",
    trailUnit: "",
    caption: "Add the next event when you are ready",
  };
}

export function resolveHeroMetric({ nextEvent, remainingEvents, rentalCount, activeCount, now } = {}) {
  return formatHeroCountdown(nextEvent, now) || fallbackHeroMetric({ remainingEvents, rentalCount, activeCount });
}
