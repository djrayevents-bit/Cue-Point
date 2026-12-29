/**
 * Import a retailer product page into the owner's wardrobe.
 * Invoked from /api/cue/chat when wardrobeImport is set (Hobby function cap).
 */

const { isRateLimited } = require("./rateLimit");
const { safeFetch, parseHttpsUrl } = require("./ssrf");

const WINDOW_MS = 60 * 1000;
const MAX_REQUESTS = 8;
const MAX_HTML_BYTES = 1_500_000;
const MAX_IMAGE_BYTES = 2_000_000;
const IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp", "image/jpg"]);
const BUCKET = "wardrobe-photos";

function isWardrobeImportRequest(req) {
  const body = req?.body || {};
  if (body.wardrobeImport === true) return true;
  if (body.wardrobeImport && typeof body.wardrobeImport === "object") return true;
  return false;
}

function decodeEntities(value) {
  return String(value || "")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">");
}

function attr(tag, name) {
  const re = new RegExp(`${name}\\s*=\\s*["']([^"']+)["']`, "i");
  const m = String(tag || "").match(re);
  return m ? decodeEntities(m[1]).trim() : "";
}

function absolutize(base, value) {
  try {
    return new URL(value, base).toString();
  } catch {
    return "";
  }
}

function uniqueHttps(urls, base) {
  const out = [];
  const seen = new Set();
  (urls || []).forEach((raw) => {
    const abs = absolutize(base, raw);
    if (!abs) return;
    try {
      parseHttpsUrl(abs);
    } catch {
      return;
    }
    if (seen.has(abs)) return;
    seen.add(abs);
    out.push(abs);
  });
  return out.slice(0, 8);
}

function collectJsonLd(html) {
  const blocks = [];
  const re = /<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let match;
  while ((match = re.exec(html))) {
    try {
      blocks.push(JSON.parse(match[1]));
    } catch {
      /* ignore broken JSON-LD */
    }
  }
  return blocks;
}

function walkJson(node, visit) {
  if (!node) return;
  if (Array.isArray(node)) {
    node.forEach((child) => walkJson(child, visit));
    return;
  }
  if (typeof node !== "object") return;
  visit(node);
  Object.values(node).forEach((child) => walkJson(child, visit));
}

function imagesFromJson(value) {
  if (!value) return [];
  if (typeof value === "string") return [value];
  if (Array.isArray(value)) return value.flatMap(imagesFromJson);
  if (typeof value === "object") return imagesFromJson(value.url || value.contentUrl || value.src);
  return [];
}

function parseProductHtml(html, pageUrl) {
  const text = String(html || "");
  const meta = {};
  const metaRe = /<meta\b[^>]*>/gi;
  let tag;
  while ((tag = metaRe.exec(text))) {
    const key = (attr(tag[0], "property") || attr(tag[0], "name")).toLowerCase();
    const content = attr(tag[0], "content");
    if (key && content && !meta[key]) meta[key] = content;
  }

  const images = [];
  const colors = [];
  let name = meta["og:title"] || meta["twitter:title"] || "";
  let brand = meta["product:brand"] || meta["og:brand"] || "";
  let color = meta["product:color"] || "";

  if (meta["og:image"]) images.push(meta["og:image"]);
  if (meta["og:image:url"]) images.push(meta["og:image:url"]);
  if (meta["twitter:image"]) images.push(meta["twitter:image"]);

  collectJsonLd(text).forEach((block) => {
    walkJson(block, (node) => {
      const type = String(node["@type"] || "").toLowerCase();
      if (type.includes("product") || node.image || node.offers) {
        if (!name && node.name) name = String(node.name);
        if (!brand && node.brand) brand = typeof node.brand === "string" ? node.brand : String(node.brand.name || "");
        if (node.color) colors.push(String(node.color));
        images.push(...imagesFromJson(node.image));
      }
      if (node.hasVariant) {
        walkJson(node.hasVariant, (variant) => {
          if (variant.color) colors.push(String(variant.color));
          images.push(...imagesFromJson(variant.image));
        });
      }
    });
  });

  if (color) colors.unshift(color);
  const titleMatch = text.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  if (!name && titleMatch) name = decodeEntities(titleMatch[1]).replace(/\s+/g, " ").trim();

  const uniqueColors = [...new Set(colors.map((c) => c.trim()).filter(Boolean))].slice(0, 8);
  return {
    name: String(name || "").slice(0, 120),
    brand: String(brand || "").slice(0, 80),
    color: uniqueColors[0] || "",
    colors: uniqueColors,
    images: uniqueHttps(images, pageUrl),
    sourceUrl: pageUrl,
  };
}

function sniffImageType(buf, headerType) {
  const header = String(headerType || "").split(";")[0].trim().toLowerCase();
  if (IMAGE_TYPES.has(header)) return header === "image/jpg" ? "image/jpeg" : header;
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "image/jpeg";
  if (buf.length >= 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return "image/png";
  if (buf.length >= 12 && buf.slice(0, 4).toString() === "RIFF" && buf.slice(8, 12).toString() === "WEBP") return "image/webp";
  return "";
}

async function previewProduct(url) {
  const page = await safeFetch(url, {
    timeoutMs: 8000,
    maxBytes: MAX_HTML_BYTES,
    accept: "text/html,application/xhtml+xml",
  });
  const type = String(page.headers.get("content-type") || "").toLowerCase();
  if (type && !type.includes("html") && !type.includes("xml") && !type.includes("text/plain")) {
    throw new Error("That link is not a product page.");
  }
  const parsed = parseProductHtml(page.body.toString("utf8"), page.url);
  if (!parsed.images.length) throw new Error("No product photos were found on that page.");
  return parsed;
}

async function fetchProductImage(imageUrl) {
  const file = await safeFetch(imageUrl, {
    timeoutMs: 8000,
    maxBytes: MAX_IMAGE_BYTES,
    accept: "image/jpeg,image/png,image/webp,image/*",
  });
  const mime = sniffImageType(file.body, file.headers.get("content-type"));
  if (!mime) throw new Error("The product photo was not a JPEG, PNG, or WebP image.");
  return { mime, bytes: file.body, sourceUrl: file.url };
}

async function handleWardrobeImport(req, res, { user, supabase }) {
  if (await isRateLimited(`wardrobe-import:${user.id}`, { limit: MAX_REQUESTS, windowMs: WINDOW_MS })) {
    return res.status(429).json({ error: "Too many product imports. Please wait a moment." });
  }

  const body = req.body || {};
  const action = String(body.action || body.wardrobeImport?.action || "preview");
  try {
    if (action === "preview") {
      const url = String(body.url || body.wardrobeImport?.url || "");
      const product = await previewProduct(url);
      return res.status(200).json(product);
    }

    if (action === "saveImage") {
      const imageUrl = String(body.imageUrl || "");
      const itemId = String(body.itemId || "").replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 80);
      if (!itemId) return res.status(400).json({ error: "Missing item id." });
      const image = await fetchProductImage(imageUrl);
      const ext = image.mime === "image/png" ? "png" : image.mime === "image/webp" ? "webp" : "jpg";
      const path = `${user.id}/${itemId}.${ext}`;
      const { error } = await supabase.storage.from(BUCKET).upload(path, image.bytes, {
        upsert: true,
        contentType: image.mime,
        cacheControl: "3600",
      });
      return res.status(200).json({
        path: error ? "" : path,
        uploaded: !error,
        mime: image.mime,
        bytes: image.bytes.length,
        imageBase64: image.bytes.toString("base64"),
        storageError: error ? error.message : "",
      });
    }

    return res.status(400).json({ error: "Unknown wardrobe import action." });
  } catch (err) {
    return res.status(400).json({ error: err.message || "Could not import that product." });
  }
}

module.exports = {
  isWardrobeImportRequest,
  handleWardrobeImport,
  parseProductHtml,
  sniffImageType,
};
