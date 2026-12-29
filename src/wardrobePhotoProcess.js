/** Client-side clothing cutout + color extraction. Lazy-load this module from the wardrobe UI. */

import { extractDominantColors } from "./wardrobeColors.js";

export const MAX_UPLOAD_BYTES = 8 * 1024 * 1024;
export const MAX_CUTOUT_BYTES = 2 * 1024 * 1024;
export const ALLOWED_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp", "image/jpg"];

export const validateWardrobeUpload = (file) => {
  if (!file) return "Choose a photo first.";
  const type = String(file.type || "").toLowerCase();
  if (type && !ALLOWED_IMAGE_TYPES.includes(type) && !type.startsWith("image/")) {
    return "Use a JPEG, PNG, or WebP photo.";
  }
  if (file.size > MAX_UPLOAD_BYTES) return "Photos must be 8 MB or smaller.";
  return "";
};

const loadImage = (file) => new Promise((resolve, reject) => {
  const url = URL.createObjectURL(file);
  const img = new Image();
  img.onload = () => {
    URL.revokeObjectURL(url);
    resolve(img);
  };
  img.onerror = () => {
    URL.revokeObjectURL(url);
    reject(new Error("Could not read that photo. Try a JPEG or PNG."));
  };
  img.src = url;
});

const drawFitted = (img, maxEdge = 900) => {
  const scale = Math.min(1, maxEdge / Math.max(img.width, img.height));
  const w = Math.max(1, Math.round(img.width * scale));
  const h = Math.max(1, Math.round(img.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  ctx.drawImage(img, 0, 0, w, h);
  return { canvas, ctx, w, h };
};

const colorDist = (data, i, bg) => {
  const dr = data[i] - bg.r;
  const dg = data[i + 1] - bg.g;
  const db = data[i + 2] - bg.b;
  return Math.sqrt(dr * dr + dg * dg + db * db);
};

const samplePatch = (data, w, h, cx, cy, radius = 6) => {
  let r = 0;
  let g = 0;
  let b = 0;
  let n = 0;
  for (let y = Math.max(0, cy - radius); y <= Math.min(h - 1, cy + radius); y += 1) {
    for (let x = Math.max(0, cx - radius); x <= Math.min(w - 1, cx + radius); x += 1) {
      const i = (y * w + x) * 4;
      r += data[i];
      g += data[i + 1];
      b += data[i + 2];
      n += 1;
    }
  }
  return { r: r / n, g: g / n, b: b / n };
};

const estimateBackground = (data, w, h) => {
  const samples = [
    samplePatch(data, w, h, 4, 4),
    samplePatch(data, w, h, w - 5, 4),
    samplePatch(data, w, h, 4, h - 5),
    samplePatch(data, w, h, w - 5, h - 5),
    samplePatch(data, w, h, Math.floor(w / 2), 4),
    samplePatch(data, w, h, Math.floor(w / 2), h - 5),
  ];
  const median = (key) => {
    const vals = samples.map((s) => s[key]).sort((a, b) => a - b);
    return vals[Math.floor(vals.length / 2)];
  };
  return { r: median("r"), g: median("g"), b: median("b") };
};

const floodBackground = (data, w, h, bg, threshold) => {
  const seen = new Uint8Array(w * h);
  const stack = [];
  const push = (x, y) => {
    if (x < 0 || y < 0 || x >= w || y >= h) return;
    const idx = y * w + x;
    if (seen[idx]) return;
    seen[idx] = 1;
    stack.push(idx);
  };
  for (let x = 0; x < w; x += 1) {
    push(x, 0);
    push(x, h - 1);
  }
  for (let y = 0; y < h; y += 1) {
    push(0, y);
    push(w - 1, y);
  }
  while (stack.length) {
    const idx = stack.pop();
    const i = idx * 4;
    if (colorDist(data, i, bg) > threshold) continue;
    data[i + 3] = 0;
    const x = idx % w;
    const y = (idx - x) / w;
    push(x + 1, y);
    push(x - 1, y);
    push(x, y + 1);
    push(x, y - 1);
  }
};

const featherEdges = (data, w, h) => {
  const alpha = new Uint8ClampedArray(w * h);
  for (let i = 0; i < w * h; i += 1) alpha[i] = data[i * 4 + 3];
  for (let y = 1; y < h - 1; y += 1) {
    for (let x = 1; x < w - 1; x += 1) {
      const idx = y * w + x;
      if (alpha[idx] === 0) continue;
      let zeros = 0;
      for (let oy = -1; oy <= 1; oy += 1) {
        for (let ox = -1; ox <= 1; ox += 1) {
          if (alpha[(y + oy) * w + (x + ox)] === 0) zeros += 1;
        }
      }
      if (zeros) data[idx * 4 + 3] = Math.max(40, 255 - zeros * 22);
    }
  }
};

const opaqueRatio = (data) => {
  let opaque = 0;
  let total = 0;
  for (let i = 3; i < data.length; i += 16) {
    total += 1;
    if (data[i] > 40) opaque += 1;
  }
  return total ? opaque / total : 0;
};

export const PRODUCT_CARD_BG = "#F3F4F6";

const placeOnProductCard = (source) => {
  const pad = 36;
  const width = Math.max(480, source.width + pad * 2);
  const height = Math.max(600, source.height + pad * 2);
  const card = document.createElement("canvas");
  card.width = width;
  card.height = height;
  const ctx = card.getContext("2d");
  ctx.fillStyle = PRODUCT_CARD_BG;
  ctx.fillRect(0, 0, width, height);
  const scale = Math.min((width - pad * 2) / source.width, (height - pad * 2) / source.height);
  const dw = Math.round(source.width * scale);
  const dh = Math.round(source.height * scale);
  ctx.drawImage(source, Math.round((width - dw) / 2), Math.round((height - dh) / 2), dw, dh);
  return card;
};

const canvasToBlob = (canvas, type = "image/png", quality = 0.92) => new Promise((resolve, reject) => {
  canvas.toBlob((blob) => {
    if (!blob) reject(new Error("Could not encode the cutout."));
    else resolve(blob);
  }, type, quality);
});

const cropToOpaque = (source, pad = 12) => {
  const ctx = source.getContext("2d", { willReadFrequently: true });
  const { width, height } = source;
  const data = ctx.getImageData(0, 0, width, height).data;
  let minX = width;
  let minY = height;
  let maxX = 0;
  let maxY = 0;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (data[(y * width + x) * 4 + 3] < 40) continue;
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
    }
  }
  if (maxX <= minX || maxY <= minY) return source;
  minX = Math.max(0, minX - pad);
  minY = Math.max(0, minY - pad);
  maxX = Math.min(width - 1, maxX + pad);
  maxY = Math.min(height - 1, maxY + pad);
  const cropped = document.createElement("canvas");
  cropped.width = maxX - minX + 1;
  cropped.height = maxY - minY + 1;
  cropped.getContext("2d").drawImage(source, minX, minY, cropped.width, cropped.height, 0, 0, cropped.width, cropped.height);
  return cropped;
};

/**
 * Remove a plain/near-plain background in the browser and extract dominant colors.
 * Returns { blob, previewUrl, colors, usedCutout, warning }.
 */
export const processWardrobePhoto = async (file) => {
  const invalid = validateWardrobeUpload(file);
  if (invalid) throw new Error(invalid);
  const img = await loadImage(file);
  const { canvas, ctx, w, h } = drawFitted(img);
  const image = ctx.getImageData(0, 0, w, h);
  const bg = estimateBackground(image.data, w, h);
  floodBackground(image.data, w, h, bg, 52);
  featherEdges(image.data, w, h);
  const kept = opaqueRatio(image.data);
  let usedCutout = true;
  let warning = "";
  if (kept < 0.015 || kept > 0.97) {
    usedCutout = false;
    warning = "The background was too busy to cut out cleanly, so the original photo was kept. A plain wall or floor works best.";
    const fresh = ctx.getImageData(0, 0, w, h);
    ctx.putImageData(fresh, 0, 0);
  } else {
    ctx.putImageData(image, 0, 0);
  }
  const cropped = usedCutout ? cropToOpaque(canvas) : canvas;
  const output = usedCutout ? placeOnProductCard(cropped) : cropped;
  const colorSource = usedCutout ? cropped : output;
  const colorCtx = colorSource.getContext("2d", { willReadFrequently: true });
  const colors = extractDominantColors(colorCtx.getImageData(0, 0, colorSource.width, colorSource.height), 3);
  let blob = await canvasToBlob(output, "image/jpeg", 0.9);
  if (blob.size > MAX_CUTOUT_BYTES) {
    blob = await canvasToBlob(output, "image/webp", 0.86);
  }
  if (blob.size > MAX_CUTOUT_BYTES) {
    throw new Error("The processed photo is still too large. Try a closer crop.");
  }
  return {
    blob,
    previewUrl: URL.createObjectURL(blob),
    colors,
    usedCutout,
    warning,
    width: output.width,
    height: output.height,
  };
};

export const extractColorsFromBlob = async (blob) => {
  const file = blob instanceof File ? blob : new File([blob], "item.jpg", { type: blob.type || "image/jpeg" });
  const img = await loadImage(file);
  const { canvas, ctx, w, h } = drawFitted(img, 480);
  return extractDominantColors(ctx.getImageData(0, 0, w, h), 3);
};
