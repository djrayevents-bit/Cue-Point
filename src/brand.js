// CuePoint Brand & Style Guide — atmospheric light glass refresh.
// Palette, type, radius, and component tokens.

export const BRAND_FONT = "-apple-system, 'SF Pro Text', 'Segoe UI', system-ui, sans-serif";

export const BRAND_GRADIENT = "linear-gradient(135deg, #7B5CFF 0%, #5B7CFF 50%, #49A0FF 100%)";
export const BRAND_ACCENT = "#6C4DF6";
export const BRAND_ACCENT_SOFT = "#EFEBFF";
export const BRAND_INK = "#0F172A";

export const BRAND_RADIUS = {
  icon: 9,
  field: 16,
  card: 24,
  pill: 999,
};

export const GLASS_FILL = "rgba(255, 255, 255, 0.82)";
export const GLASS_FILL_STRONG = "rgba(255, 255, 255, 0.88)";
export const GLASS_BORDER = "1px solid rgba(15, 23, 42, 0.08)";
export const GLASS_BLUR = "blur(20px)";
export const GLASS_INSET = "inset 0 1px 0 rgba(255, 255, 255, 0.92)";

export const GLASS_SURFACE = {
  background: GLASS_FILL,
  backdropFilter: GLASS_BLUR,
  WebkitBackdropFilter: GLASS_BLUR,
  border: GLASS_BORDER,
  boxShadow: `${GLASS_INSET}, 0 8px 28px rgba(15, 23, 42, 0.06)`,
};

export const STAGE_BACKGROUND =
  "radial-gradient(ellipse 90% 55% at 50% -8%, rgba(255, 176, 112, 0.28), transparent 58%), radial-gradient(ellipse 55% 40% at 82% 8%, rgba(108, 77, 246, 0.16), transparent 52%), radial-gradient(ellipse 40% 30% at 12% 12%, rgba(91, 124, 255, 0.10), transparent 50%), linear-gradient(180deg, #FBF9F6 0%, #F7F7FA 48%, #F4F1EC 100%)";

export const BRAND_SHADOW = {
  quiet: GLASS_INSET,
  card: `${GLASS_INSET}, 0 8px 28px rgba(15, 23, 42, 0.06)`,
  glow: "0 8px 20px rgba(108, 77, 246, 0.22)",
};

export const TYPE = {
  display: { fontSize: "clamp(48px, 11vw, 72px)", fontWeight: 800, letterSpacing: "-0.05em", lineHeight: 0.92, fontVariantNumeric: "tabular-nums" },
  kicker: { fontSize: 14, fontWeight: 700, letterSpacing: "0.14em", textTransform: "uppercase" },
  pageTitle: { fontSize: 28, fontWeight: 800, letterSpacing: "-0.03em", lineHeight: 1.15 },
  sectionTitle: { fontSize: 28, fontWeight: 800, letterSpacing: "-0.03em", lineHeight: 1.15 },
  cardTitle: { fontSize: 16, fontWeight: 700, letterSpacing: "-0.02em" },
  body: { fontSize: 16, fontWeight: 400, lineHeight: 1.5 },
  desc: { fontSize: 16, fontWeight: 400, lineHeight: 1.5 },
  label: { fontSize: 14, fontWeight: 700, letterSpacing: "0.12em", textTransform: "uppercase" },
  small: { fontSize: 14, fontWeight: 600 },
  tableHead: { fontSize: 14, fontWeight: 700, letterSpacing: "0.12em", textTransform: "uppercase" },
};

export const LIGHT_THEME = {
  bg: "#F7F7FA",
  surface: GLASS_FILL,
  surfaceAlt: "rgba(15, 23, 42, 0.04)",
  surfaceHover: "rgba(15, 23, 42, 0.06)",
  border: "rgba(15, 23, 42, 0.08)",
  borderLight: "rgba(15, 23, 42, 0.06)",
  accent: BRAND_ACCENT,
  accentDim: BRAND_ACCENT_SOFT,
  accentGlow: "rgba(108, 77, 246, 0.22)",
  accentSoft: BRAND_ACCENT_SOFT,
  green: "#15803D",
  purple: "#6D28D9",
  orange: "#C2410C",
  yellow: "#A16207",
  red: "#B91C1C",
  pink: "#BE185D",
  info: "#0369A1",
  text: "#0F172A",
  muted: "#475569",
  mutedLight: "#475569",
  white: "#FFFFFF",
};

export const CATEGORY_TINTS = {
  events: { bg: "#FCE8F0", text: "#9D174D" },
  clients: { bg: "#E8F4FC", text: "#1D4ED8" },
  money: { bg: "#E8F8EF", text: "#166534" },
  contracts: { bg: "#EFEBFF", text: "#5B21B6" },
  planning: { bg: "#FFF4E8", text: "#C2410C" },
};
