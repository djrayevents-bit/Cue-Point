/** Deterministic outfit color-harmony scoring based on classic color theory. */

import { colorsFromItem, hexToRgb, nameFromHex, normalizeHex, rgbToHsl } from "./wardrobeColors.js";

const SLOT_WEIGHT = {
  outer: 0.28,
  top: 0.30,
  bottom: 0.24,
  shoes: 0.10,
  accessory: 0.08,
};

const hueDelta = (a, b) => {
  const d = Math.abs(a - b) % 360;
  return d > 180 ? 360 - d : d;
};

const isWarmHue = (h) => h <= 70 || h >= 330;
const isCoolHue = (h) => h >= 160 && h <= 280;

export const describeColor = (hex, name) => {
  const n = normalizeHex(hex);
  const rgb = hexToRgb(n);
  if (!rgb) return null;
  const hsl = rgbToHsl(rgb.r, rgb.g, rgb.b);
  const label = String(name || nameFromHex(n)).trim() || nameFromHex(n);
  const lower = label.toLowerCase();
  const fashionNeutral =
    /black|white|ivory|cream|gray|grey|charcoal|silver|navy|beige|tan|camel|khaki|brown|chocolate|olive/.test(lower)
    || hsl.s < 0.16
    || hsl.l < 0.08
    || hsl.l > 0.93
    || (hsl.h >= 200 && hsl.h <= 250 && hsl.l < 0.32 && hsl.s < 0.7)
    || (hsl.h >= 25 && hsl.h <= 50 && hsl.s < 0.48 && hsl.l > 0.38 && hsl.l < 0.82);
  return {
    hex: n,
    name: label,
    h: hsl.h,
    s: hsl.s,
    l: hsl.l,
    neutral: fashionNeutral,
    warm: !fashionNeutral && isWarmHue(hsl.h),
    cool: !fashionNeutral && isCoolHue(hsl.h),
  };
};

const outfitColors = (pieces = []) => {
  const colors = [];
  (pieces || []).forEach((piece) => {
    const itemColors = colorsFromItem(piece.item || piece);
    const primary = itemColors[0];
    if (!primary) return;
    const described = describeColor(primary.hex, primary.name);
    if (!described) return;
    colors.push({
      ...described,
      slot: piece.slot || piece.item?.slot || "",
      itemId: piece.item?.id ?? piece.id ?? null,
      itemName: piece.item?.name || piece.name || "",
    });
  });
  return colors;
};

const pairKind = (a, b) => {
  if (a.neutral && b.neutral) return "neutral-pair";
  if (a.neutral || b.neutral) return "neutral-accent";
  const d = hueDelta(a.h, b.h);
  if (d >= 150 && d <= 210) return "complementary";
  if (d <= 40) return "analogous";
  if (d >= 110 && d <= 130) return "triadic-leg";
  if (d >= 70 && d <= 110) return "clash";
  return "other";
};

const coverageByName = (colors) => {
  const totals = new Map();
  let weightSum = 0;
  colors.forEach((c) => {
    const w = SLOT_WEIGHT[c.slot] || 0.12;
    weightSum += w;
    totals.set(c.name, (totals.get(c.name) || 0) + w);
  });
  const ranked = [...totals.entries()]
    .map(([name, w]) => ({ name, share: weightSum ? w / weightSum : 0 }))
    .sort((a, b) => b.share - a.share);
  return ranked;
};

/**
 * Score an outfit 1–10 with a plain-English reason that cites the rule used.
 * pieces: [{ slot, item }] or items with color fields.
 */
export const scoreOutfitHarmony = (pieces = []) => {
  const colors = outfitColors(pieces);
  if (!colors.length) {
    return {
      score: 5,
      rule: "missing-color",
      reason: "Add a color or photo to each piece so the look can be scored.",
      details: [],
    };
  }

  let score = 6;
  const hits = [];
  const chromatics = colors.filter((c) => !c.neutral);
  const neutrals = colors.filter((c) => c.neutral);
  const uniqueNames = [...new Set(colors.map((c) => c.name))];

  if (neutrals.length >= 1 && chromatics.length === 1) {
    score += 2.2;
    hits.push({
      rule: "neutrals-plus-one-accent",
      weight: 3,
      reason: `${neutrals[0].name} plus ${chromatics[0].name} is a neutrals-plus-one-accent look.`,
    });
  } else if (neutrals.length >= 2 && chromatics.length === 0) {
    score += 1.8;
    const pair = uniqueNames.slice(0, 2).join(" + ");
    hits.push({
      rule: "neutral-pairing",
      weight: 2.5,
      reason: `${pair} is a classic neutral pairing with easy contrast.`,
    });
  }

  for (let i = 0; i < chromatics.length; i += 1) {
    for (let j = i + 1; j < chromatics.length; j += 1) {
      const a = chromatics[i];
      const b = chromatics[j];
      const kind = pairKind(a, b);
      if (kind === "complementary") {
        score += 1.6;
        hits.push({
          rule: "complementary",
          weight: 3,
          reason: `${a.name} + ${b.name} is a classic complementary pairing.`,
        });
      } else if (kind === "analogous") {
        score += 1.2;
        hits.push({
          rule: "analogous",
          weight: 2.4,
          reason: `${a.name} and ${b.name} sit close on the wheel, so they read as analogous colors.`,
        });
      } else if (kind === "clash") {
        score -= 1.8;
        hits.push({
          rule: "hue-clash",
          weight: 2.8,
          reason: `${a.name} and ${b.name} sit in a tense hue gap and can clash without a neutral buffer.`,
        });
      }
    }
  }

  if (chromatics.length >= 3) {
    const hues = chromatics.map((c) => c.h).sort((a, b) => a - b);
    const d1 = hueDelta(hues[0], hues[1]);
    const d2 = hueDelta(hues[1], hues[2] ?? hues[0]);
    if (d1 >= 100 && d1 <= 140 && d2 >= 100 && d2 <= 140) {
      score += 1.1;
      hits.push({
        rule: "triadic",
        weight: 2.2,
        reason: `${chromatics.map((c) => c.name).slice(0, 3).join(", ")} form a triadic set.`,
      });
    }
  }

  const lights = colors.map((c) => c.l);
  const contrast = Math.max(...lights) - Math.min(...lights);
  if (contrast >= 0.28) {
    score += 0.8;
    hits.push({
      rule: "value-contrast",
      weight: 1.6,
      reason: "Light and dark pieces give the outfit contrast and value balance.",
    });
  } else if (contrast < 0.12 && colors.length >= 2) {
    score -= 1.1;
    hits.push({
      rule: "flat-value",
      weight: 1.8,
      reason: "The pieces are too close in value, so the look can feel flat.",
    });
  }

  const warm = chromatics.filter((c) => c.warm).length;
  const cool = chromatics.filter((c) => c.cool).length;
  if (warm && cool && Math.min(warm, cool) === 1 && Math.max(warm, cool) >= 1) {
    score += 0.3;
    hits.push({
      rule: "warm-cool",
      weight: 1.2,
      reason: "A warm/cool mix can work when one temperature leads and the other accents.",
    });
  } else if (warm >= 2 && cool >= 2) {
    score -= 0.8;
    hits.push({
      rule: "warm-cool-fight",
      weight: 1.7,
      reason: "Warm and cool colors are competing equally, which weakens the look.",
    });
  }

  const coverage = coverageByName(colors);
  if (coverage.length >= 2) {
    const primary = coverage[0].share;
    const secondary = coverage[1].share;
    const accent = coverage[2]?.share || 0;
    if (primary >= 0.45 && primary <= 0.7 && secondary >= 0.2 && secondary <= 0.4 && accent <= 0.18) {
      score += 0.7;
      hits.push({
        rule: "60-30-10",
        weight: 1.5,
        reason: `The ${coverage[0].name} / ${coverage[1].name} split is close to the 60-30-10 rule.`,
      });
    }
  }

  const chromaticNames = [...new Set(chromatics.map((c) => c.name))];
  if (chromaticNames.length >= 4 || uniqueNames.length >= 6) {
    score -= 1.2;
    hits.push({
      rule: "too-many-colors",
      weight: 2,
      reason: "Too many competing colors make the outfit harder to read.",
    });
  }

  const navyTan = uniqueNames.some((n) => /navy/i.test(n)) && uniqueNames.some((n) => /tan|camel|khaki|beige/i.test(n));
  if (navyTan) {
    score += 0.6;
    hits.push({
      rule: "complementary",
      weight: 3.2,
      reason: "Navy + tan is a classic complementary pairing.",
    });
  }

  score = Math.max(1, Math.min(10, Math.round(score)));
  hits.sort((a, b) => b.weight - a.weight);
  const top = hits[0] || {
    rule: "balanced",
    reason: "The colors sit in a workable range with no strong clash.",
  };

  return {
    score,
    rule: top.rule,
    reason: top.reason,
    details: hits.map((h) => h.reason),
    colors: colors.map((c) => ({ hex: c.hex, name: c.name, slot: c.slot })),
  };
};

const clonePieces = (pieces) => (pieces || []).map((p) => ({ ...p, item: p.item }));

/**
 * Suggest 1–3 swaps from the owner's wardrobe that raise the harmony score.
 */
export const suggestWardrobeSwaps = (pieces = [], wardrobe = [], { includeDirty = false, limit = 3 } = {}) => {
  const current = scoreOutfitHarmony(pieces);
  const occupied = new Set((pieces || []).map((p) => String(p.item?.id)));
  const candidates = [];

  (pieces || []).forEach((piece, index) => {
    const slot = piece.slot;
    (wardrobe || []).forEach((item) => {
      if (!item || occupied.has(String(item.id))) return;
      if (!includeDirty && String(item.status || "Clean & Ready") !== "Clean & Ready") return;
      const itemSlot = item.slot || "";
      if (slot && itemSlot && itemSlot !== slot) return;
      const next = clonePieces(pieces);
      next[index] = { ...piece, item };
      const scored = scoreOutfitHarmony(next);
      if (scored.score > current.score) {
        candidates.push({
          slot,
          fromId: piece.item?.id ?? null,
          fromName: piece.item?.name || "",
          toId: item.id,
          toName: item.name,
          score: scored.score,
          reason: scored.reason,
          gain: scored.score - current.score,
        });
      }
    });
  });

  candidates.sort((a, b) => b.gain - a.gain || b.score - a.score);
  const seen = new Set();
  const swaps = [];
  for (const swap of candidates) {
    const key = `${swap.slot}:${swap.toId}`;
    if (seen.has(key)) continue;
    seen.add(key);
    swaps.push(swap);
    if (swaps.length >= limit) break;
  }

  if (!swaps.length && (pieces || []).length >= 2) {
    let bestPair = null;
    for (let i = 0; i < pieces.length; i += 1) {
      for (let j = i + 1; j < pieces.length; j += 1) {
        const left = (wardrobe || []).filter((item) => {
          if (!item || occupied.has(String(item.id))) return false;
          if (!includeDirty && String(item.status || "Clean & Ready") !== "Clean & Ready") return false;
          const itemSlot = item.slot || "";
          return !pieces[i].slot || !itemSlot || itemSlot === pieces[i].slot;
        });
        const right = (wardrobe || []).filter((item) => {
          if (!item || occupied.has(String(item.id))) return false;
          if (!includeDirty && String(item.status || "Clean & Ready") !== "Clean & Ready") return false;
          const itemSlot = item.slot || "";
          return !pieces[j].slot || !itemSlot || itemSlot === pieces[j].slot;
        });
        left.forEach((a) => {
          right.forEach((b) => {
            if (String(a.id) === String(b.id)) return;
            const next = clonePieces(pieces);
            next[i] = { ...pieces[i], item: a };
            next[j] = { ...pieces[j], item: b };
            const scored = scoreOutfitHarmony(next);
            if (scored.score > current.score && (!bestPair || scored.score > bestPair.score)) {
              bestPair = {
                score: scored.score,
                reason: scored.reason,
                swaps: [
                  { slot: pieces[i].slot, fromId: pieces[i].item?.id ?? null, fromName: pieces[i].item?.name || "", toId: a.id, toName: a.name, score: scored.score, reason: scored.reason, gain: scored.score - current.score },
                  { slot: pieces[j].slot, fromId: pieces[j].item?.id ?? null, fromName: pieces[j].item?.name || "", toId: b.id, toName: b.name, score: scored.score, reason: scored.reason, gain: scored.score - current.score },
                ],
              };
            }
          });
        });
      }
    }
    if (bestPair) swaps.push(...bestPair.swaps.slice(0, limit));
  }

  let lookFor = "";
  if (!swaps.length && current.score < 8) {
    const colors = outfitColors(pieces);
    const accent = colors.find((c) => !c.neutral);
    lookFor = accent
      ? `a neutral ${accent.warm ? "cool gray or navy" : "tan or cream"} piece to settle the palette`
      : "one accent color, such as burgundy, forest, or gold";
  }

  return { current, swaps, lookFor };
};
