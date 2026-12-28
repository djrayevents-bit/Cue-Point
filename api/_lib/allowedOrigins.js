/** Shared browser origins allowed to call CuePoint APIs (CORS). */
const ALL = [
  "https://cuepointplanning.com",
  "https://www.cuepointplanning.com",
  "http://localhost:5173",
  "http://localhost:5174",
  "http://localhost:5175",
  "http://localhost:5176",
  "http://127.0.0.1:5173",
  "http://127.0.0.1:5199",
  // Capacitor native shells (iOS / Android WebView)
  "capacitor://localhost",
  "ionic://localhost",
  "http://localhost",
  "https://localhost",
];

const production = process.env.VERCEL_ENV === "production";
module.exports = new Set(
  production
    ? ALL.filter((origin) =>
      origin.startsWith("https://cuepointplanning.com")
      || origin.startsWith("https://www.cuepointplanning.com")
      || origin.startsWith("capacitor://")
      || origin.startsWith("ionic://")
      || origin === "https://localhost"
    )
    : ALL
);
