import {
  honestBookingIntro,
  honestBookingStats,
  honestBookingTestimonial,
  isPlaceholderBookingStat,
  isPlaceholderTestimonial,
} from "./publicCopy.js";

const assert = (cond, msg) => {
  if (!cond) throw new Error(msg);
};

assert(isPlaceholderBookingStat({ value: "300+", label: "Weddings played" }), "placeholder weddings stat");
assert(isPlaceholderBookingStat({ value: "5.0", label: "140 five-star reviews" }), "placeholder rating stat");
assert(!isPlaceholderBookingStat({ value: "42", label: "Rhode Island events" }), "owner-entered stat kept");

const stats = honestBookingStats([
  { value: "300+", label: "Weddings played" },
  { value: "15 yrs", label: "Behind the decks" },
  { value: "5.0", label: "140 five-star reviews" },
]);
assert(stats.length === 0, "default placeholder stats are removed");

const kept = honestBookingStats([{ value: "12", label: "Years serving Rhode Island" }]);
assert(kept.length === 1 && kept[0].value === "12", "real stats stay");

assert(isPlaceholderTestimonial('"Alex read the room perfectly — the dance floor never emptied. Booking was effortless." — Happy clients'), "anonymous quote");
assert(honestBookingTestimonial("Happy clients") === "", "placeholder testimonial stripped");
assert(honestBookingTestimonial('"Clear communication from the first call." — Jordan P.') !== "", "named quote kept");

const intro = honestBookingIntro({
  intro: "",
  bio: "Alex brings 15 years of reading dance floors — and a booking process that replies in 24 hours.",
  firstName: "Alex",
});
assert(!/15 years/i.test(intro) && !/24 hours/i.test(intro), "placeholder bio replaced");
assert(/estimates until Alex confirms/i.test(intro), "honest estimate language");

console.log("publicCopy.test.js OK");
