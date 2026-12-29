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
  { name: "Blue", hex: "#2F5DAA" },
  { name: "Teal", hex: "#2A6F6F" },
  { name: "Green", hex: "#2E7D4F" },
  { name: "Olive", hex: "#6B6B3A" },
  { name: "Gold", hex: "#C5A046" },
  { name: "Burgundy", hex: "#6E1E2A" },
  { name: "Red", hex: "#B42318" },
  { name: "Purple", hex: "#6B3FA0" },
];

const SLOT_WEIGHT = { outer: 0.28, top: 0.3, bottom: 0.24, shoes: 0.1, accessory: 0.08 };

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

function hueDelta(a, b) {
  const d = Math.abs(a - b) % 360;
  return d > 180 ? 360 - d : d;
}

function describeColor(hex, name) {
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
    warm: !fashionNeutral && (hsl.h <= 70 || hsl.h >= 330),
    cool: !fashionNeutral && hsl.h >= 160 && hsl.h <= 280,
  };
}

function outfitColors(pieces = []) {
  const colors = [];
  (pieces || []).forEach((piece) => {
    const itemColors = colorsFromItem(piece.item || piece);
    const primary = itemColors[0];
    if (!primary) return;
    const described = describeColor(primary.hex, primary.name);
    if (!described) return;
    colors.push({
      ...described,
      slot: piece.slot || "",
      itemId: piece.item?.id ?? piece.id ?? null,
    });
  });
  return colors;
}

function scoreOutfitHarmony(pieces = []) {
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
    hits.push({
      rule: "neutral-pairing",
      weight: 2.5,
      reason: `${uniqueNames.slice(0, 2).join(" + ")} is a classic neutral pairing with easy contrast.`,
    });
  }

  for (let i = 0; i < chromatics.length; i += 1) {
    for (let j = i + 1; j < chromatics.length; j += 1) {
      const a = chromatics[i];
      const b = chromatics[j];
      if (a.neutral || b.neutral) continue;
      const d = hueDelta(a.h, b.h);
      if (d >= 150 && d <= 210) {
        score += 1.6;
        hits.push({ rule: "complementary", weight: 3, reason: `${a.name} + ${b.name} is a classic complementary pairing.` });
      } else if (d <= 40) {
        score += 1.2;
        hits.push({ rule: "analogous", weight: 2.4, reason: `${a.name} and ${b.name} sit close on the wheel, so they read as analogous colors.` });
      } else if (d >= 70 && d <= 110) {
        score -= 1.8;
        hits.push({ rule: "hue-clash", weight: 2.8, reason: `${a.name} and ${b.name} sit in a tense hue gap and can clash without a neutral buffer.` });
      }
    }
  }

  const lights = colors.map((c) => c.l);
  const contrast = Math.max(...lights) - Math.min(...lights);
  if (contrast >= 0.28) {
    score += 0.8;
    hits.push({ rule: "value-contrast", weight: 1.6, reason: "Light and dark pieces give the outfit contrast and value balance." });
  } else if (contrast < 0.12 && colors.length >= 2) {
    score -= 1.1;
    hits.push({ rule: "flat-value", weight: 1.8, reason: "The pieces are too close in value, so the look can feel flat." });
  }

  const coverageMap = new Map();
  let weightSum = 0;
  colors.forEach((c) => {
    const w = SLOT_WEIGHT[c.slot] || 0.12;
    weightSum += w;
    coverageMap.set(c.name, (coverageMap.get(c.name) || 0) + w);
  });
  const coverage = [...coverageMap.entries()]
    .map(([name, w]) => ({ name, share: weightSum ? w / weightSum : 0 }))
    .sort((a, b) => b.share - a.share);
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
    hits.push({ rule: "too-many-colors", weight: 2, reason: "Too many competing colors make the outfit harder to read." });
  }

  const navyTan = uniqueNames.some((n) => /navy/i.test(n)) && uniqueNames.some((n) => /tan|camel|khaki|beige/i.test(n));
  if (navyTan) {
    score += 0.6;
    hits.push({ rule: "complementary", weight: 3.2, reason: "Navy + tan is a classic complementary pairing." });
  }

  score = Math.max(1, Math.min(10, Math.round(score)));
  hits.sort((a, b) => b.weight - a.weight);
  const top = hits[0] || { rule: "balanced", reason: "The colors sit in a workable range with no strong clash." };
  return {
    score,
    rule: top.rule,
    reason: top.reason,
    details: hits.map((h) => h.reason),
    colors: colors.map((c) => ({ hex: c.hex, name: c.name, slot: c.slot })),
  };
}

function suggestWardrobeSwaps(pieces = [], wardrobe = [], { includeDirty = false, limit = 3 } = {}) {
  const current = scoreOutfitHarmony(pieces);
  const occupied = new Set((pieces || []).map((p) => String(p.item?.id)));
  const candidates = [];
  (pieces || []).forEach((piece, index) => {
    (wardrobe || []).forEach((item) => {
      if (!item || occupied.has(String(item.id))) return;
      if (!includeDirty && String(item.status || "Clean & Ready") !== "Clean & Ready") return;
      const next = pieces.map((p) => ({ ...p, item: p.item }));
      next[index] = { ...piece, item };
      const scored = scoreOutfitHarmony(next);
      if (scored.score > current.score) {
        candidates.push({
          slot: piece.slot,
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
  const swaps = [];
  const seen = new Set();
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
        (wardrobe || []).forEach((a) => {
          (wardrobe || []).forEach((b) => {
            if (!a || !b || String(a.id) === String(b.id)) return;
            if (occupied.has(String(a.id)) || occupied.has(String(b.id))) return;
            if (!includeDirty && (String(a.status || "Clean & Ready") !== "Clean & Ready" || String(b.status || "Clean & Ready") !== "Clean & Ready")) return;
            if (pieces[i].slot && a.slot && a.slot !== pieces[i].slot) return;
            if (pieces[j].slot && b.slot && b.slot !== pieces[j].slot) return;
            const next = pieces.map((p) => ({ ...p, item: p.item }));
            next[i] = { ...pieces[i], item: a };
            next[j] = { ...pieces[j], item: b };
            const scored = scoreOutfitHarmony(next);
            if (scored.score > current.score && (!bestPair || scored.score > bestPair.score)) {
              bestPair = {
                score: scored.score,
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
    lookFor = "a neutral navy, tan, cream, or charcoal piece to settle the palette";
  }
  return { current, swaps, lookFor };
}

module.exports = {
  scoreOutfitHarmony,
  suggestWardrobeSwaps,
  colorsFromItem,
  normalizeHex,
};
