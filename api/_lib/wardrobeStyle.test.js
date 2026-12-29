const { scoreOutfitHarmony, suggestWardrobeSwaps } = require("./wardrobeHarmony");
const { isWardrobeStyleRequest, resolvePieces, filterAiSwaps } = require("./wardrobeStyle");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");

const assert = (cond, msg) => {
  if (!cond) throw new Error(msg);
};

assert(isWardrobeStyleRequest({ body: { wardrobeStyle: true } }), "detects wardrobe style action");
assert(!isWardrobeStyleRequest({ body: { message: "hi" } }), "ignores normal chat");

const wardrobe = [
  { id: 1, name: "Navy jacket", status: "Clean & Ready", slot: "outer", colors: [{ hex: "#1B2A4A", name: "Navy" }] },
  { id: 2, name: "Tan pants", status: "Clean & Ready", slot: "bottom", colors: [{ hex: "#D2B48C", name: "Tan" }] },
  { id: 3, name: "Stolen look", status: "Clean & Ready", slot: "top", colors: [{ hex: "#C81E1E", name: "Red" }] },
];

const pieces = resolvePieces(
  [{ slot: "outer", itemId: 1 }, { slot: "bottom", itemId: 2 }, { slot: "top", itemId: 999 }],
  wardrobe,
);
assert(pieces.length === 2, "drops items the owner does not have");

const scored = scoreOutfitHarmony(pieces);
assert(scored.score >= 8, "server scorer agrees navy + tan is strong");
assert(/navy \+ tan/i.test(scored.reason) || /complementary|neutral/i.test(scored.reason), "reason cites the pairing");

const swaps = filterAiSwaps(
  [{ toId: 3, slot: "top" }, { toId: 404, slot: "shoes" }, { toId: 1, slot: "outer" }],
  wardrobe,
  [1, 2],
);
assert(swaps.length === 1 && swaps[0].toId === 3, "AI swaps must be unused owned items");

const suggestion = suggestWardrobeSwaps(
  [
    { slot: "top", item: { id: 8, name: "Red", status: "Clean & Ready", colors: [{ hex: "#C81E1E", name: "Red" }] } },
    { slot: "bottom", item: { id: 9, name: "Green", status: "Clean & Ready", colors: [{ hex: "#1F9D4A", name: "Green" }] } },
  ],
  [
    { id: 8, name: "Red", status: "Clean & Ready", slot: "top", colors: [{ hex: "#C81E1E", name: "Red" }] },
    { id: 9, name: "Green", status: "Clean & Ready", slot: "bottom", colors: [{ hex: "#1F9D4A", name: "Green" }] },
    { id: 10, name: "White shirt", status: "Clean & Ready", slot: "top", colors: [{ hex: "#F5F5F5", name: "White" }] },
  ],
);
assert(suggestion.swaps.some((s) => s.toId === 10), "suggests owned white shirt over clash");
assert(suggestion.swaps.every((s) => s.reason && !/weakest pairing/i.test(s.reason)), "swap reasons explain the improvement");
assert(/white shirt/i.test(suggestion.swaps.find((s) => s.toId === 10).reason), "white shirt swap names the piece");

const chat = readFileSync(join(__dirname, "../cue/chat.js"), "utf8");
assert(chat.includes("isWardrobeStyleRequest"), "chat handler routes wardrobe style");
assert(chat.includes("handleWardrobeStyle"), "chat handler calls wardrobe style");

const apiFiles = require("node:fs").readdirSync(join(__dirname, "..")).filter((f) => f.endsWith(".js"));
assert(!apiFiles.includes("wardrobe-style.js"), "must not add a new Vercel function file");

console.log("wardrobeStyle.test.js OK");
