#!/usr/bin/env node
/** Writes a mobile-width HTML preview of the Cue morning brief email. */
const fs = require("fs");
const path = require("path");
const { buildDailyBrief } = require("../api/_lib/cueSuggestions");
const { wrapOwnerEmailHtml } = require("../api/_lib/cueEmail");
const { FIXTURE } = require("../api/_lib/cuePreviewFixture");
const { generateCueSuggestions } = require("../api/_lib/cueSuggestions");

const suggestions = generateCueSuggestions(FIXTURE).map((row) => ({ ...row, status: "pending" }));
const brief = buildDailyBrief({ ...FIXTURE, suggestions });
const html = wrapOwnerEmailHtml({ title: "Morning brief", bodyText: brief.text });
const page = `<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${brief.subject}</title>
  <style>
    body { margin: 0; background: #F1F1F6; }
    .phone { width: 390px; margin: 0 auto; background: #fff; min-height: 100vh; padding: 20px 16px 32px; box-sizing: border-box; }
  </style>
</head>
<body>
  <div class="phone">${html}</div>
</body>
</html>`;

const out = process.argv[2] || path.join("/tmp", "cue-brief-preview.html");
fs.writeFileSync(out, page);
console.log(out);
