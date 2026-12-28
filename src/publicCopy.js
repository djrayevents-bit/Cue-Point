/** Honest public booking-page copy. Placeholder stats and anonymous quotes are never shown. */

export const PLACEHOLDER_BOOKING_STATS = [
  { value: "300+", label: "Weddings played" },
  { value: "15 yrs", label: "Behind the decks" },
  { value: "5.0", label: "140 five-star reviews" },
  { value: "5.0 ", label: "140 five-star reviews" },
];

const PLACEHOLDER_STAT_LABELS = new Set([
  "weddings played",
  "behind the decks",
  "140 five-star reviews",
  "five-star reviews",
]);

const PLACEHOLDER_TESTIMONIAL_MARKERS = [
  "happy clients",
  "verified client",
  "read the room perfectly",
  "dance floor never emptied",
  "booking was effortless",
];

export function isPlaceholderBookingStat(stat) {
  const value = String(stat?.value || "").trim();
  const label = String(stat?.label || "").trim().toLowerCase();
  if (!value && !label) return true;
  if (PLACEHOLDER_STAT_LABELS.has(label)) return true;
  return PLACEHOLDER_BOOKING_STATS.some(
    (row) => row.value.trim() === value && row.label.trim().toLowerCase() === label
  );
}

export function honestBookingStats(stats) {
  const rows = Array.isArray(stats) ? stats : [];
  return rows
    .filter((row) => row && (String(row.value || "").trim() || String(row.label || "").trim()))
    .filter((row) => !isPlaceholderBookingStat(row))
    .slice(0, 3);
}

export function isPlaceholderTestimonial(text) {
  const raw = String(text || "").trim().toLowerCase();
  if (!raw) return true;
  return PLACEHOLDER_TESTIMONIAL_MARKERS.some((marker) => raw.includes(marker));
}

export function honestBookingIntro({ intro, bio, firstName }) {
  const custom = String(intro || bio || "").trim();
  if (custom && !/15 years of reading dance floors/i.test(custom) && !/replies in 24 hours/i.test(custom)) {
    return custom;
  }
  const name = String(firstName || "us").trim() || "us";
  return `Send ${name} a booking request with your event details. Package prices on this page are estimates until ${name} confirms availability and a written quote.`;
}

export function honestBookingTestimonial(text) {
  const raw = String(text || "").trim();
  if (!raw || isPlaceholderTestimonial(raw)) return "";
  return raw;
}
