import { describeColor, scoreOutfitHarmony, suggestWardrobeSwaps } from "./wardrobeHarmony.js";
import { extractDominantColors, nameFromHex, normalizeHex } from "./wardrobeColors.js";
import { slotForItem, itemsForSlot } from "./wardrobeSlots.js";

const assert = (cond, msg) => {
  if (!cond) throw new Error(msg);
};

const piece = (slot, id, name, hex, colorName, status = "Clean & Ready") => ({
  slot,
  item: { id, name, status, slot, colors: [{ hex, name: colorName }] },
});

assert(normalizeHex("1b2a4a") === "#1B2A4A", "hex normalizes");
assert(nameFromHex("#1B2A4A") === "Navy", "navy is named");
assert(nameFromHex("#D2B48C") === "Tan", "tan is named");
assert(describeColor("#1B2A4A", "Navy").neutral, "navy is a neutral");
assert(describeColor("#D2B48C", "Tan").neutral, "tan is a neutral");
assert(describeColor("#4A6A8A", "Denim").neutral, "denim is a neutral");
assert(describeColor("#1A1A1A", "Black").neutral, "black is a neutral");
assert(describeColor("#F5F5F5", "White").neutral, "white is a neutral");
assert(describeColor("#808080", "Gray").neutral, "gray is a neutral");
assert(!describeColor("#1F9D4A", "Green").neutral, "bright green is not a neutral");
assert(!describeColor("#C81E1E", "Red").neutral, "bright red is not a neutral");

const navyTanWhite = scoreOutfitHarmony([
  piece("outer", 1, "Navy jacket", "#1B2A4A", "Navy"),
  piece("top", 2, "White shirt", "#F5F5F5", "White"),
  piece("bottom", 3, "Tan pants", "#D2B48C", "Tan"),
]);
assert(navyTanWhite.score >= 8, `navy + tan + white should score high, got ${navyTanWhite.score}`);
assert(/navy|tan|neutral|complementary/i.test(navyTanWhite.reason), `navy/tan/white reason, got ${navyTanWhite.reason}`);
assert(navyTanWhite.colors.length === 3, "navy/tan/white scores every piece");

const allNeutral = scoreOutfitHarmony([
  piece("outer", 4, "Charcoal jacket", "#36454F", "Charcoal"),
  piece("top", 5, "White shirt", "#F5F5F5", "White"),
  piece("bottom", 6, "Gray pants", "#808080", "Gray"),
  piece("shoes", 7, "Black shoes", "#1A1A1A", "Black"),
]);
assert(allNeutral.score >= 7, `all-neutral should score good, got ${allNeutral.score}`);
assert(/neutral/i.test(allNeutral.reason), `all-neutral reason, got ${allNeutral.reason}`);

const clash = scoreOutfitHarmony([
  piece("top", 8, "Red shirt", "#C81E1E", "Red"),
  piece("bottom", 9, "Green pants", "#1F9D4A", "Green"),
]);
assert(clash.score <= 5, `saturated red + green should score low, got ${clash.score}`);
assert(/green/i.test(clash.reason) && /red/i.test(clash.reason), `clash reason must mention both pieces, got ${clash.reason}`);
assert(/weakest|clash/i.test(clash.reason), "clash reason explains the weakest pairing");

const screenshotLook = scoreOutfitHarmony([
  piece("outer", 10, "Navy tuxedo jacket", "#1B2A4A", "Navy"),
  piece("top", 11, "Red stage shirt", "#C81E1E", "Red"),
  piece("bottom", 12, "Green rehearsal pants", "#1F9D4A", "Green"),
  piece("shoes", 13, "Black dress shoes", "#1A1A1A", "Black"),
  piece("accessory", 14, "Burgundy tie", "#6E1E2A", "Burgundy"),
]);
assert(screenshotLook.score >= 2 && screenshotLook.score <= 6, `green pants + red/burgundy should be low-to-mid, got ${screenshotLook.score}`);
assert(/green/i.test(screenshotLook.reason), `reason must mention the green pants clash, got ${screenshotLook.reason}`);
assert(screenshotLook.colors.length === 5, "screenshot outfit scores every piece");
assert(screenshotLook.colors.find((c) => c.slot === "bottom")?.weight > screenshotLook.colors.find((c) => c.slot === "accessory")?.weight, "bottoms weigh more than accessories");

const wardrobe = [
  { id: 1, name: "Navy jacket", status: "Clean & Ready", slot: "outer", colors: [{ hex: "#1B2A4A", name: "Navy" }] },
  { id: 2, name: "Red shirt", status: "Clean & Ready", slot: "top", colors: [{ hex: "#C81E1E", name: "Red" }] },
  { id: 8, name: "White shirt", status: "Clean & Ready", slot: "top", colors: [{ hex: "#F5F5F5", name: "White" }] },
  { id: 9, name: "Dirty white shirt", status: "Dirty", slot: "top", colors: [{ hex: "#F5F5F5", name: "White" }] },
  { id: 4, name: "Green pants", status: "Clean & Ready", slot: "bottom", colors: [{ hex: "#1F9D4A", name: "Green" }] },
  { id: 10, name: "Black pants", status: "Clean & Ready", slot: "bottom", colors: [{ hex: "#1A1A1A", name: "Black" }] },
  { id: 11, name: "Tan pants", status: "Clean & Ready", slot: "bottom", colors: [{ hex: "#D2B48C", name: "Tan" }] },
  { id: 14, name: "Burgundy tie", status: "Clean & Ready", slot: "accessory", colors: [{ hex: "#6E1E2A", name: "Burgundy" }] },
];
const weak = [
  { slot: "top", item: wardrobe[1] },
  { slot: "bottom", item: wardrobe[4] },
];
const suggestion = suggestWardrobeSwaps(weak, wardrobe, { includeDirty: false, limit: 3 });
assert(suggestion.current.score <= 5, "red + green starts low");
assert(suggestion.swaps.length >= 1, "should suggest a better swap from owned clothes");
assert(suggestion.swaps.every((s) => wardrobe.some((w) => w.id === s.toId)), "swaps stay inside the wardrobe");
assert(!suggestion.swaps.some((s) => s.toId === 9), "dirty items stay out unless toggled");

const screenshotPieces = [
  piece("outer", 1, "Navy jacket", "#1B2A4A", "Navy"),
  piece("top", 2, "Red shirt", "#C81E1E", "Red"),
  piece("bottom", 4, "Green pants", "#1F9D4A", "Green"),
  piece("accessory", 14, "Burgundy tie", "#6E1E2A", "Burgundy"),
];
const screenshotSwaps = suggestWardrobeSwaps(screenshotPieces, wardrobe, { includeDirty: false, limit: 3 });
assert(screenshotSwaps.swaps.length >= 1, "green pants look should get a swap suggestion");
assert(screenshotSwaps.swaps.some((s) => s.toId === 10 || s.toId === 11 || s.toId === 8), "swap should move off the clashing green or red");
assert(screenshotSwaps.swaps.every((s) => s.reason && !/weakest pairing/i.test(s.reason)), "swap reasons must not repeat the weakest-pairing problem");
const tanSwap = screenshotSwaps.swaps.find((s) => s.toId === 11);
assert(tanSwap, "tan trousers should be suggested for the green-pants clash");
assert(/tan pants/i.test(tanSwap.reason), `tan swap should name the piece, got ${tanSwap.reason}`);
assert(/neutral|accent|60-30-10|complementary|clash/i.test(tanSwap.reason), `tan swap should explain why it helps, got ${tanSwap.reason}`);
const whiteSwap = screenshotSwaps.swaps.find((s) => s.toId === 8);
if (whiteSwap) {
  assert(!/weakest pairing/i.test(whiteSwap.reason), `white shirt swap must explain the help, got ${whiteSwap.reason}`);
  assert(/white shirt|neutral|accent|saturated|clash/i.test(whiteSwap.reason), `white shirt swap should say why it helps, got ${whiteSwap.reason}`);
}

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
