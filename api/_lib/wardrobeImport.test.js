const { isPrivateIp, parseHttpsUrl } = require("./ssrf");
const { isWardrobeImportRequest, parseProductHtml, sniffImageType } = require("./wardrobeImport");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");

const assert = (cond, msg) => {
  if (!cond) throw new Error(msg);
};

assert(isPrivateIp("127.0.0.1"), "loopback is private");
assert(isPrivateIp("10.0.0.8"), "rfc1918 is private");
assert(isPrivateIp("192.168.1.9"), "lan is private");
assert(isPrivateIp("169.254.1.1"), "link-local is private");
assert(isPrivateIp("::1"), "ipv6 loopback is private");
assert(!isPrivateIp("8.8.8.8"), "public dns is allowed");

let blocked = false;
try { parseHttpsUrl("http://example.com/blazer"); } catch { blocked = true; }
assert(blocked, "http links are rejected");
blocked = false;
try { parseHttpsUrl("https://127.0.0.1/secret"); } catch { blocked = true; }
assert(blocked, "literal loopback is rejected");
blocked = false;
try { parseHttpsUrl("https://localhost/admin"); } catch { blocked = true; }
assert(blocked, "localhost is rejected");
assert(parseHttpsUrl("https://example.com/products/blazer").hostname === "example.com", "https product url parses");

const html = `
<html><head>
<title>Charcoal Wool Blazer</title>
<meta property="og:title" content="Polo-style Charcoal Blazer" />
<meta property="og:image" content="https://cdn.example.com/blazer-1.jpg" />
<script type="application/ld+json">
{"@type":"Product","name":"Charcoal Wool Blazer","brand":{"@type":"Brand","name":"Sample Tailor"},"color":"Charcoal","image":["https://cdn.example.com/blazer-1.jpg","https://cdn.example.com/blazer-2.jpg"]}
</script>
</head></html>`;
const parsed = parseProductHtml(html, "https://shop.example.com/blazer");
assert(parsed.name.includes("Charcoal"), "reads product name");
assert(parsed.brand === "Sample Tailor", "reads brand");
assert(parsed.color === "Charcoal", "reads retailer color");
assert(parsed.images.length === 2, "collects multiple product images");

const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
assert(sniffImageType(jpeg, "image/jpeg") === "image/jpeg", "accepts jpeg");
assert(!sniffImageType(Buffer.from("not-an-image"), "text/html"), "rejects non-images");

assert(isWardrobeImportRequest({ body: { wardrobeImport: true } }), "detects import action");
const chat = readFileSync(join(__dirname, "../cue/chat.js"), "utf8");
assert(chat.includes("isWardrobeImportRequest"), "chat handler routes wardrobe import");
assert(chat.includes("handleWardrobeImport"), "chat handler calls wardrobe import");
const apiFiles = require("node:fs").readdirSync(join(__dirname, "..")).filter((f) => f.endsWith(".js"));
assert(!apiFiles.includes("wardrobe-import.js"), "must not add a new Vercel function file");

console.log("wardrobeImport.test.js OK");
