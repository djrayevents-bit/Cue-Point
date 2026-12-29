/** Deterministic outfit color-harmony scoring (CommonJS for API handlers). */

const NAMED_COLORS = [
  { name: "Black", hex: "#1A1A1A" },
  { name: "Charcoal", hex: "#36454F" },
  { name: "Gray", hex: "#808080" },
  { name: "White", hex: "#F5F5F5" },
  { name: "Ivory", hex: "#FFFFF0" },
  { name: "Cream", hex: "#FFFDD0" },
  { name: "Beige", hex: "#D8C3A5" },
  { name: "Tan", hex: "#D2B48C" },
  { name: "Camel", hex: "#C19A6B" },
  { name: "Khaki", hex: "#C3B091" },
  { name: "Brown", hex: "#6F4E37" },
  { name: "Navy", hex: "#1B2A4A" },
  { name: "Denim", hex: "#4A6A8A" },
  { name: "Blue", hex: "#2F5DAA" },
  { name: "Teal", hex: "#2A6F6F" },
  { name: "Green", hex: "#2E7D4F" },
  { name: "Olive", hex: "#6B6B3A" },
  { name: "Gold", hex: "#C5A046" },
  { name: "Burgundy", hex: "#6E1E2A" },
  { name: "Red", hex: "#B42318" },
  { name: "Purple", hex: "#6B3FA0" },
];

function normalizeHex(value) {
  const raw = String(value || "").trim();
  const m = raw.match(/^#?([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (!m) return "";
  let h = m[1];
  if (h.length === 3) h = h.split("").map((c) => c + c).join("");
  return `#${h.toUpperCase()}`;
}

function hexToRgb(hex) {
  const n = normalizeHex(hex);
  if (!n) return null;
  return {
    r: parseInt(n.slice(1, 3), 16),
    g: parseInt(n.slice(3, 5), 16),
    b: parseInt(n.slice(5, 7), 16),
  };
}

function rgbToHsl(r, g, b) {
  const rr = r / 255;
  const gg = g / 255;
  const bb = b / 255;
  const max = Math.max(rr, gg, bb);
  const min = Math.min(rr, gg, bb);
  const l = (max + min) / 2;
  const d = max - min;
  let h = 0;
  let s = 0;
  if (d !== 0) {
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case rr: h = ((gg - bb) / d + (gg < bb ? 6 : 0)) / 6; break;
      case gg: h = ((bb - rr) / d + 2) / 6; break;
      default: h = ((rr - gg) / d + 4) / 6; break;
    }
  }
  return { h: h * 360, s, l };
}

function nameFromHex(hex) {
  const rgb = hexToRgb(hex);
  if (!rgb) return "Unknown";
  let best = NAMED_COLORS[0];
  let bestD = Infinity;
  for (const named of NAMED_COLORS) {
    const other = hexToRgb(named.hex);
    const d = (rgb.r - other.r) ** 2 + (rgb.g - other.g) ** 2 + (rgb.b - other.b) ** 2;
    if (d < bestD) {
      bestD = d;
      best = named;
    }
  }
  return best.name;
}

function parseColorInput(value) {
  const hex = normalizeHex(value);
  if (hex) return { hex, name: nameFromHex(hex) };
  const label = String(value || "").trim();
  if (!label) return null;
  const named = NAMED_COLORS.find((c) => c.name.toLowerCase() === label.toLowerCase());
  if (named) return { hex: named.hex, name: named.name };
  const fuzzy = NAMED_COLORS.find((c) => label.toLowerCase().includes(c.name.toLowerCase()));
  if (fuzzy) return { hex: fuzzy.hex, name: fuzzy.name };
  return { hex: "#808080", name: label };
}

function colorsFromItem(item) {
  if (Array.isArray(item?.colors) && item.colors.length) {
    return item.colors
      .map((c) => {
        const hex = normalizeHex(c?.hex) || parseColorInput(c?.name || c)?.hex;
        if (!hex) return null;
        return { hex, name: String(c?.name || nameFromHex(hex)).trim() || nameFromHex(hex) };
      })
      .filter(Boolean);
  }
  const parsed = parseColorInput(item?.color);
  return parsed ? [parsed] : [];
}

const SLOT_WEIGHT = {
  outer: 0.26,
  top: 0.28,
  bottom: 0.26,
  shoes: 0.12,
  accessory: 0.08,
};

const hueDelta = (a, b) => {
  const d = Math.abs(a - b) % 360;
  return d > 180 ? 360 - d : d;
};

const isWarmHue = (h) => h <= 70 || h >= 330;
const isCoolHue = (h) => h >= 160 && h <= 280;

const NEUTRAL_NAME = /black|white|ivory|cream|gray|grey|charcoal|silver|navy|beige|tan|camel|khaki|denim|stone|taupe|chocolate|brown/;

const describeColor = (hex, name) => {
  const n = normalizeHex(hex);
  const rgb = hexToRgb(n);
  if (!rgb) return null;
  const hsl = rgbToHsl(rgb.r, rgb.g, rgb.b);
  const label = String(name || nameFromHex(n)).trim() || nameFromHex(n);
  const lower = label.toLowerCase();
  const namedNeutral = NEUTRAL_NAME.test(lower);
  const denimBlue = hsl.h >= 200 && hsl.h <= 230 && hsl.s >= 0.18 && hsl.s <= 0.55 && hsl.l >= 0.22 && hsl.l <= 0.55;
  const fashionNeutral =
    namedNeutral
    || denimBlue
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
    saturated: !fashionNeutral && hsl.s >= 0.38,
    warm: !fashionNeutral && isWarmHue(hsl.h),
    cool: !fashionNeutral && isCoolHue(hsl.h),
  };
};

const pieceWeight = (slot) => SLOT_WEIGHT[slot] || 0.12;

const outfitPieces = (pieces = []) => {
  const colors = [];
  const missing = [];
  (pieces || []).forEach((piece) => {
    const item = piece.item || piece;
    const slot = piece.slot || item?.slot || "";
    const itemColors = colorsFromItem(item);
    const primary = itemColors[0];
    const described = primary ? describeColor(primary.hex, primary.name) : null;
    if (!described) {
      missing.push({ slot, itemName: item?.name || "", itemId: item?.id ?? null });
      return;
    }
    colors.push({
      ...described,
      slot,
      weight: pieceWeight(slot),
      itemId: item?.id ?? piece.id ?? null,
      itemName: item?.name || piece.name || "",
    });
  });
  return { colors, missing };
};

const pairKind = (a, b) => {
  if (a.neutral && b.neutral) return "neutral-pair";
  if (a.neutral || b.neutral) return "neutral-accent";
  const d = hueDelta(a.h, b.h);
  if (d >= 150 && d <= 210) return "complementary";
  if (d <= 35) return "analogous";
  if (d >= 110 && d <= 130 && !(a.saturated && b.saturated)) return "triadic-leg";
  if (a.saturated && b.saturated && d >= 50) return "clash";
  if (d >= 70 && d <= 145) return "clash";
  return "other";
};

const pairArea = (a, b) => (a.weight + b.weight) / 2;

const evaluatePair = (a, b) => {
  const kind = pairKind(a, b);
  const area = pairArea(a, b);
  const large = a.weight >= 0.2 && b.weight >= 0.2;
  if (kind === "neutral-pair") {
    return {
      kind,
      delta: 0.55 * area,
      weak: false,
      reason: `${a.name} and ${b.name} are both neutrals, so they sit quietly together.`,
    };
  }
  if (kind === "neutral-accent") {
    const accent = a.neutral ? b : a;
    const neutral = a.neutral ? a : b;
    return {
      kind,
      delta: 0.7 * area,
      weak: false,
      reason: `${neutral.name} is a neutral base for the ${accent.name} accent.`,
    };
  }
  if (kind === "complementary") {
    return {
      kind,
      delta: 0.9 * area,
      weak: false,
      reason: `${a.name} + ${b.name} is a classic complementary pairing.`,
    };
  }
  if (kind === "analogous") {
    return {
      kind,
      delta: 0.45 * area,
      weak: false,
      reason: `${a.name} and ${b.name} sit close on the wheel, so they read as analogous colors.`,
    };
  }
  if (kind === "clash") {
    const penalty = (large ? 2.4 : 1.3) * (0.7 + area);
    return {
      kind,
      delta: -penalty,
      weak: true,
      reason: `${a.name} and ${b.name} are saturated hues that clash; the ${slotLabel(a)} and ${slotLabel(b)} fight for attention.`,
    };
  }
  return {
    kind,
    delta: -0.35 * area,
    weak: true,
    reason: `${a.name} and ${b.name} do not form a clear complementary, analogous, or neutral pairing.`,
  };
};

const slotLabel = (piece) => {
  if (piece.slot === "outer") return "outer layer";
  if (piece.slot === "top") return "top";
  if (piece.slot === "bottom") return "bottom";
  if (piece.slot === "shoes") return "shoes";
  if (piece.slot === "accessory") return "accessory";
  return piece.itemName || "piece";
};

const coverageByName = (colors) => {
  const totals = new Map();
  let weightSum = 0;
  colors.forEach((c) => {
    weightSum += c.weight;
    totals.set(c.name, (totals.get(c.name) || 0) + c.weight);
  });
  return [...totals.entries()]
    .map(([name, w]) => ({ name, share: weightSum ? w / weightSum : 0 }))
    .sort((a, b) => b.share - a.share);
};

/**
 * Score an outfit 1–10. Every piece is included and weighted by visual area.
 * The reason always explains the weakest pairing.
 */
const scoreOutfitHarmony = (pieces = []) => {
  const { colors, missing } = outfitPieces(pieces);
  if (!colors.length) {
    return {
      score: 5,
      rule: "missing-color",
      reason: "Add a color or photo to each piece so the look can be scored.",
      details: [],
      weakest: null,
    };
  }

  let score = 7;
  const details = [];
  const pairs = [];
  for (let i = 0; i < colors.length; i += 1) {
    for (let j = i + 1; j < colors.length; j += 1) {
      const evaluated = evaluatePair(colors[i], colors[j]);
      pairs.push({ ...evaluated, a: colors[i], b: colors[j] });
      score += evaluated.delta;
      details.push(evaluated.reason);
    }
  }

  const chromatics = colors.filter((c) => !c.neutral);
  const neutrals = colors.filter((c) => c.neutral);
  const largeChromatics = chromatics.filter((c) => c.weight >= 0.2);
  const chromaticFamilies = [...new Set(chromatics.map((c) => c.name))];

  if (neutrals.length && chromatics.length === 1) {
    score += 0.8;
    details.push(`${neutrals[0].name} plus one ${chromatics[0].name} accent follows neutrals-plus-one-accent.`);
  } else if (neutrals.length >= 2 && chromatics.length === 0) {
    score += 0.9;
    details.push("An all-neutral outfit is easy to wear and keeps contrast in the values.");
  }

  if (largeChromatics.length >= 2) {
    score -= 1.6;
    details.push("Two large saturated pieces compete instead of following 60-30-10.");
  } else if (chromaticFamilies.length >= 3) {
    score -= 1.3;
    details.push("Too many competing accents break the 60-30-10 rule.");
  }

  const coverage = coverageByName(colors);
  if (coverage.length >= 2) {
    const primary = coverage[0].share;
    const secondary = coverage[1].share;
    const accent = coverage[2]?.share || 0;
    if (primary >= 0.45 && primary <= 0.7 && secondary >= 0.2 && secondary <= 0.4 && accent <= 0.18) {
      score += 0.6;
      details.push(`The ${coverage[0].name} / ${coverage[1].name} split is close to the 60-30-10 rule.`);
    }
  }

  const lights = colors.map((c) => c.l);
  const contrast = Math.max(...lights) - Math.min(...lights);
  if (contrast >= 0.28) {
    score += 0.35;
    details.push("Light and dark pieces give the outfit contrast and value balance.");
  } else if (contrast < 0.12 && colors.length >= 2) {
    score -= 0.8;
    details.push("The pieces are too close in value, so the look can feel flat.");
  }

  const warm = chromatics.filter((c) => c.warm).length;
  const cool = chromatics.filter((c) => c.cool).length;
  if (warm >= 2 && cool >= 2) {
    score -= 0.6;
    details.push("Warm and cool accents are competing equally.");
  }

  const navyTan = colors.some((c) => /navy/i.test(c.name)) && colors.some((c) => /tan|camel|khaki|beige|denim/i.test(c.name));
  if (navyTan && largeChromatics.length === 0) {
    score += 0.5;
    details.push("Navy + tan is a classic complementary pairing.");
  }

  if (missing.length) {
    score -= 0.4 * missing.length;
    details.push(`Add a color for ${missing.map((m) => m.itemName || m.slot).join(", ")} so every piece is scored.`);
  }

  pairs.sort((a, b) => a.delta - b.delta);
  const weakest = pairs[0] || null;
  const clash = pairs.find((p) => p.kind === "clash");
  const reasonPair = clash || weakest;

  score = Math.max(1, Math.min(10, Math.round(score)));

  let rule = "balanced";
  let reason = "The colors sit in a workable range with no strong clash.";
  if (reasonPair) {
    rule = reasonPair.kind === "clash" ? "hue-clash"
      : reasonPair.kind === "complementary" ? "complementary"
      : reasonPair.kind === "analogous" ? "analogous"
      : reasonPair.kind === "neutral-pair" ? "neutral-pairing"
      : reasonPair.kind === "neutral-accent" ? "neutrals-plus-one-accent"
      : "weakest-pairing";
    reason = reasonPair.weak
      ? `Weakest pairing: ${reasonPair.reason}`
      : reasonPair.reason;
  }
  if (neutrals.length >= 2 && chromatics.length === 0 && !reasonPair?.weak) {
    rule = "neutral-pairing";
    reason = `${coverage[0]?.name || "Neutral"} and ${coverage[1]?.name || "neutral"} make an all-neutral outfit with easy contrast.`;
  }
  if (navyTan && largeChromatics.length === 0 && score >= 8) {
    rule = "complementary";
    reason = "Navy + tan is a classic complementary pairing.";
  }

  return {
    score,
    rule,
    reason,
    details,
    weakest: reasonPair
      ? { kind: reasonPair.kind, reason: reasonPair.reason, a: reasonPair.a?.name, b: reasonPair.b?.name }
      : null,
    colors: colors.map((c) => ({ hex: c.hex, name: c.name, slot: c.slot, weight: c.weight })),
  };
};

const clonePieces = (pieces) => (pieces || []).map((p) => ({ ...p, item: p.item }));

const chromaticNamesFromScore = (scored) => {
  const names = [];
  (scored?.colors || []).forEach((c) => {
    const described = describeColor(c.hex, c.name);
    if (described && !described.neutral && !names.includes(described.name)) names.push(described.name);
  });
  return names;
};

const explainSwapHelp = (beforePieces, afterPieces, swapItem) => {
  const before = scoreOutfitHarmony(beforePieces);
  const after = scoreOutfitHarmony(afterPieces);
  const name = swapItem?.name || "This piece";
  const afterChromatics = chromaticNamesFromScore(after);
  const beforeClash = before.weakest?.kind === "clash";
  const afterClash = after.weakest?.kind === "clash";
  const names = (after.colors || []).map((c) => c.name);
  const navyTan = names.some((n) => /navy/i.test(n)) && names.some((n) => /tan|camel|khaki|beige|denim/i.test(n));

  if (beforeClash && !afterClash && afterChromatics.length <= 1) {
    const accent = afterChromatics[0] || "accent";
    return `${name}: neutral base lets the ${accent.toLowerCase()} be the single accent, 60-30-10.`;
  }
  if (beforeClash && !afterClash && navyTan) {
    return `${name}: navy + tan is a classic complementary pairing, and the clash is gone.`;
  }
  if (beforeClash && !afterClash) {
    return `${name} removes the ${before.weakest.a} and ${before.weakest.b} clash, so the look reads cleaner.`;
  }
  if (beforeClash && after.score > before.score) {
    return `${name} drops one competing saturated piece, so fewer accents fight for attention.`;
  }
  if (navyTan && after.score > before.score) {
    return `${name}: navy + tan is a classic complementary pairing.`;
  }
  if (afterChromatics.length <= 1 && after.score > before.score) {
    return `${name} settles the palette around one accent, closer to 60-30-10.`;
  }
  return `${name} raises the look from ${before.score} to ${after.score} by balancing the colors.`;
};

/**
 * Suggest 1–3 swaps from the owner's wardrobe that raise the harmony score.
 */
const suggestWardrobeSwaps = (pieces = [], wardrobe = [], { includeDirty = false, limit = 3 } = {}) => {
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
          reason: explainSwapHelp(pieces, next, item),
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
                  { slot: pieces[i].slot, fromId: pieces[i].item?.id ?? null, fromName: pieces[i].item?.name || "", toId: a.id, toName: a.name, score: scored.score, reason: explainSwapHelp(pieces, next, a), gain: scored.score - current.score },
                  { slot: pieces[j].slot, fromId: pieces[j].item?.id ?? null, fromName: pieces[j].item?.name || "", toId: b.id, toName: b.name, score: scored.score, reason: explainSwapHelp(pieces, next, b), gain: scored.score - current.score },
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
    lookFor = "a neutral navy, tan, cream, gray, or denim piece to settle the palette";
  }

  return { current, swaps, lookFor };
};

module.exports = {
  scoreOutfitHarmony,
  suggestWardrobeSwaps,
  colorsFromItem,
  normalizeHex,
  describeColor,
  explainSwapHelp,
};
