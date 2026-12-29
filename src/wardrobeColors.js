/** Dominant-color extraction and friendly color names for wardrobe photos. */

export const NAMED_COLORS = [
  { name: "Black", hex: "#1A1A1A" },
  { name: "Charcoal", hex: "#36454F" },
  { name: "Gray", hex: "#808080" },
  { name: "Silver", hex: "#C0C0C0" },
  { name: "White", hex: "#F5F5F5" },
  { name: "Ivory", hex: "#FFFFF0" },
  { name: "Cream", hex: "#FFFDD0" },
  { name: "Beige", hex: "#D8C3A5" },
  { name: "Tan", hex: "#D2B48C" },
  { name: "Camel", hex: "#C19A6B" },
  { name: "Khaki", hex: "#C3B091" },
  { name: "Brown", hex: "#6F4E37" },
  { name: "Chocolate", hex: "#3D2314" },
  { name: "Navy", hex: "#1B2A4A" },
  { name: "Denim", hex: "#4A6A8A" },
  { name: "Blue", hex: "#2F5DAA" },
  { name: "Royal Blue", hex: "#2B4C9B" },
  { name: "Sky Blue", hex: "#7EB6D9" },
  { name: "Teal", hex: "#2A6F6F" },
  { name: "Green", hex: "#2E7D4F" },
  { name: "Olive", hex: "#6B6B3A" },
  { name: "Forest", hex: "#1F4D32" },
  { name: "Mint", hex: "#98D4BB" },
  { name: "Yellow", hex: "#E6C200" },
  { name: "Gold", hex: "#C5A046" },
  { name: "Mustard", hex: "#C4A035" },
  { name: "Orange", hex: "#E07A2F" },
  { name: "Rust", hex: "#B7410E" },
  { name: "Red", hex: "#B42318" },
  { name: "Burgundy", hex: "#6E1E2A" },
  { name: "Wine", hex: "#722F37" },
  { name: "Pink", hex: "#D46A8A" },
  { name: "Blush", hex: "#E8B4B8" },
  { name: "Purple", hex: "#6B3FA0" },
  { name: "Lavender", hex: "#B7A6D9" },
  { name: "Plum", hex: "#5C2A4A" },
];

export const normalizeHex = (value) => {
  const raw = String(value || "").trim();
  const m = raw.match(/^#?([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (!m) return "";
  let h = m[1];
  if (h.length === 3) h = h.split("").map((c) => c + c).join("");
  return `#${h.toUpperCase()}`;
};

export const hexToRgb = (hex) => {
  const n = normalizeHex(hex);
  if (!n) return null;
  return {
    r: parseInt(n.slice(1, 3), 16),
    g: parseInt(n.slice(3, 5), 16),
    b: parseInt(n.slice(5, 7), 16),
  };
};

export const rgbToHex = (r, g, b) => {
  const to = (v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0");
  return `#${to(r)}${to(g)}${to(b)}`.toUpperCase();
};

export const rgbToHsl = (r, g, b) => {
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
};

const dist2 = (a, b) => {
  const dr = a.r - b.r;
  const dg = a.g - b.g;
  const db = a.b - b.b;
  return dr * dr + dg * dg + db * db;
};

export const nameFromHex = (hex) => {
  const rgb = hexToRgb(hex);
  if (!rgb) return "Unknown";
  let best = NAMED_COLORS[0];
  let bestD = Infinity;
  for (const named of NAMED_COLORS) {
    const other = hexToRgb(named.hex);
    const d = dist2(rgb, other);
    if (d < bestD) {
      bestD = d;
      best = named;
    }
  }
  return best.name;
};

export const parseColorInput = (value) => {
  const hex = normalizeHex(value);
  if (hex) return { hex, name: nameFromHex(hex) };
  const label = String(value || "").trim();
  if (!label) return null;
  const named = NAMED_COLORS.find((c) => c.name.toLowerCase() === label.toLowerCase());
  if (named) return { hex: named.hex, name: named.name };
  const fuzzy = NAMED_COLORS.find((c) => label.toLowerCase().includes(c.name.toLowerCase()));
  if (fuzzy) return { hex: fuzzy.hex, name: fuzzy.name };
  return { hex: "#808080", name: label };
};

const quantKey = (r, g, b) => `${r >> 4},${g >> 4},${b >> 4}`;

/**
 * Extract up to `limit` dominant colors from ImageData, ignoring transparent pixels.
 * Returns [{ hex, name, ratio }].
 */
export const extractDominantColors = (imageData, limit = 3) => {
  if (!imageData?.data || !imageData.width || !imageData.height) return [];
  const { data, width, height } = imageData;
  const buckets = new Map();
  const step = Math.max(1, Math.floor(Math.sqrt((width * height) / 8000)));
  let counted = 0;
  for (let y = 0; y < height; y += step) {
    for (let x = 0; x < width; x += step) {
      const i = (y * width + x) * 4;
      const a = data[i + 3];
      if (a < 140) continue;
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      const key = quantKey(r, g, b);
      const bucket = buckets.get(key) || { r: 0, g: 0, b: 0, n: 0 };
      bucket.r += r;
      bucket.g += g;
      bucket.b += b;
      bucket.n += 1;
      buckets.set(key, bucket);
      counted += 1;
    }
  }
  if (!counted) return [];
  const ranked = [...buckets.values()]
    .map((b) => ({
      r: b.r / b.n,
      g: b.g / b.n,
      b: b.b / b.n,
      n: b.n,
    }))
    .sort((a, b) => b.n - a.n);

  const picked = [];
  for (const c of ranked) {
    if (picked.length >= limit) break;
    const tooClose = picked.some((p) => dist2(p, c) < 900);
    if (tooClose) continue;
    const hex = rgbToHex(c.r, c.g, c.b);
    picked.push({ hex, name: nameFromHex(hex), ratio: c.n / counted, r: c.r, g: c.g, b: c.b });
  }
  return picked.map(({ hex, name, ratio }) => ({ hex, name, ratio }));
};

export const colorsFromItem = (item) => {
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
};
