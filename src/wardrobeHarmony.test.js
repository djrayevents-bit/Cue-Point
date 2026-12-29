import { scoreOutfitHarmony, suggestWardrobeSwaps } from "./wardrobeHarmony.js";
import { extractDominantColors, nameFromHex, normalizeHex } from "./wardrobeColors.js";
import { slotForItem, itemsForSlot } from "./wardrobeSlots.js";

const assert = (cond, msg) => {
  if (!cond) throw new Error(msg);
};

assert(normalizeHex("1b2a4a") === "#1B2A4A", "hex normalizes");
assert(nameFromHex("#1B2A4A") === "Navy", "navy is named");
assert(nameFromHex("#D2B48C") === "Tan", "tan is named");

const navyTan = scoreOutfitHarmony([
  { slot: "outer", item: { id: 1, name: "Navy jacket", color: "Navy", colors: [{ hex: "#1B2A4A", name: "Navy" }] } },
  { slot: "bottom", item: { id: 2, name: "Tan pants", color: "Tan", colors: [{ hex: "#D2B48C", name: "Tan" }] } },
]);
assert(navyTan.score >= 8, `navy + tan should score high, got ${navyTan.score}`);
assert(/complementary|neutral/i.test(navyTan.reason), `navy + tan reason should cite a rule, got ${navyTan.reason}`);

const clash = scoreOutfitHarmony([
  { slot: "top", item: { id: 3, name: "Red shirt", colors: [{ hex: "#C81E1E", name: "Red" }] } },
  { slot: "bottom", item: { id: 4, name: "Green pants", colors: [{ hex: "#1F9D4A", name: "Green" }] } },
]);
assert(clash.score <= navyTan.score, "clashing brights should not beat navy + tan");

const accent = scoreOutfitHarmony([
  { slot: "top", item: { id: 5, name: "White shirt", colors: [{ hex: "#F5F5F5", name: "White" }] } },
  { slot: "bottom", item: { id: 6, name: "Black pants", colors: [{ hex: "#1A1A1A", name: "Black" }] } },
  { slot: "accessory", item: { id: 7, name: "Burgundy tie", colors: [{ hex: "#6E1E2A", name: "Burgundy" }] } },
]);
assert(accent.score >= 7, `neutrals + accent should score well, got ${accent.score}`);
assert(/neutral|contrast|accent/i.test(accent.reason + accent.details.join(" ")), "accent look cites a rule");

const wardrobe = [
  { id: 1, name: "Navy jacket", status: "Clean & Ready", slot: "outer", colors: [{ hex: "#1B2A4A", name: "Navy" }] },
  { id: 2, name: "Red shirt", status: "Clean & Ready", slot: "top", colors: [{ hex: "#C81E1E", name: "Red" }] },
  { id: 8, name: "White shirt", status: "Clean & Ready", slot: "top", colors: [{ hex: "#F5F5F5", name: "White" }] },
  { id: 9, name: "Dirty white shirt", status: "Dirty", slot: "top", colors: [{ hex: "#F5F5F5", name: "White" }] },
  { id: 4, name: "Green pants", status: "Clean & Ready", slot: "bottom", colors: [{ hex: "#1F9D4A", name: "Green" }] },
  { id: 10, name: "Black pants", status: "Clean & Ready", slot: "bottom", colors: [{ hex: "#1A1A1A", name: "Black" }] },
];
const weak = [
  { slot: "top", item: wardrobe[1] },
  { slot: "bottom", item: wardrobe[4] },
];
const suggestion = suggestWardrobeSwaps(weak, wardrobe, { includeDirty: false, limit: 3 });
assert(suggestion.swaps.length >= 1, "should suggest a better swap from owned clothes");
assert(suggestion.swaps.every((s) => wardrobe.some((w) => w.id === s.toId)), "swaps stay inside the wardrobe");
assert(!suggestion.swaps.some((s) => s.toId === 9), "dirty items stay out unless toggled");

assert(slotForItem({ category: "Suit Jacket" }) === "outer", "jacket maps to outer");
assert(slotForItem({ category: "Dress Shirt" }) === "top", "shirt maps to top");
assert(itemsForSlot(wardrobe, "top").every((i) => i.status === "Clean & Ready"), "slot filter defaults to clean");
assert(itemsForSlot(wardrobe, "top", { includeDirty: true }).some((i) => i.id === 9), "dirty toggle includes dirty tops");

const pixels = {
  width: 2,
  height: 2,
  data: Uint8ClampedArray.from([
    27, 42, 74, 255,
    27, 42, 74, 255,
    27, 42, 74, 255,
    0, 0, 0, 0,
  ]),
};
const extracted = extractDominantColors(pixels, 2);
assert(extracted[0]?.name === "Navy", `dominant color should be navy, got ${extracted[0]?.name}`);

console.log("wardrobeHarmony.test.js OK");
