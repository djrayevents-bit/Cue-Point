// CuePoint Brand & Style Guide — atmospheric glass refresh.
// Palette, type, radius, and component tokens.

export const BRAND_FONT = "-apple-system, 'SF Pro Text', 'Segoe UI', system-ui, sans-serif";

export const BRAND_GRADIENT = "linear-gradient(135deg, #7B5CFF 0%, #5B7CFF 50%, #49A0FF 100%)";
export const BRAND_ACCENT = "#8B74FF";
export const BRAND_ACCENT_SOFT = "rgba(139, 116, 255, 0.18)";
export const BRAND_INK = "#F4F5F8";

export const BRAND_RADIUS = {
  icon: 9,
  field: 16,
  card: 24,
  pill: 999,
};

export const GLASS_FILL = "rgba(12, 14, 24, 0.78)";
export const GLASS_FILL_STRONG = "rgba(10, 12, 22, 0.78)";
export const GLASS_BORDER = "1px solid rgba(255, 255, 255, 0.12)";
export const GLASS_BLUR = "blur(20px)";
export const GLASS_INSET = "inset 0 1px 0 rgba(255, 168, 92, 0.28)";

export const GLASS_SURFACE = {
  background: GLASS_FILL,
  backdropFilter: GLASS_BLUR,
  WebkitBackdropFilter: GLASS_BLUR,
  border: GLASS_BORDER,
  boxShadow: `${GLASS_INSET}, 0 16px 40px rgba(0, 0, 0, 0.28)`,
};

export const STAGE_BACKGROUND =
  "radial-gradient(ellipse 90% 55% at 50% 108%, rgba(255, 140, 70, 0.34), transparent 58%), radial-gradient(ellipse 55% 40% at 78% 12%, rgba(108, 77, 246, 0.28), transparent 52%), radial-gradient(ellipse 40% 30% at 12% 18%, rgba(73, 160, 255, 0.12), transparent 50%), linear-gradient(180deg, #070814 0%, #101226 46%, #1a1220 100%)";

export const BRAND_SHADOW = {
  quiet: GLASS_INSET,
  card: `${GLASS_INSET}, 0 16px 40px rgba(0, 0, 0, 0.28)`,
  glow: "0 8px 20px rgba(139, 116, 255, 0.28)",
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
  bg: "#07080F",
  surface: GLASS_FILL,
  surfaceAlt: "rgba(255, 255, 255, 0.06)",
  surfaceHover: "rgba(255, 255, 255, 0.10)",
  border: "rgba(255, 255, 255, 0.12)",
  borderLight: "rgba(255, 255, 255, 0.08)",
  accent: BRAND_ACCENT,
  accentDim: BRAND_ACCENT_SOFT,
  accentGlow: "rgba(139, 116, 255, 0.28)",
  accentSoft: BRAND_ACCENT_SOFT,
  green: "#4ADE80",
  purple: "#C4B5FD",
  orange: "#FB923C",
  yellow: "#FBBF24",
  red: "#F87171",
  pink: "#F9A8D4",
  info: "#7DD3FC",
  text: "#F4F5F8",
  muted: "#C5C7D1",
  mutedLight: "#A8AAB8",
  white: "#FFFFFF",
};

export const CATEGORY_TINTS = {
  events: { bg: "rgba(249, 168, 212, 0.16)", text: "#F9A8D4" },
  clients: { bg: "rgba(125, 211, 252, 0.16)", text: "#7DD3FC" },
  money: { bg: "rgba(74, 222, 128, 0.16)", text: "#4ADE80" },
  contracts: { bg: "rgba(139, 116, 255, 0.18)", text: "#C4B5FD" },
  planning: { bg: "rgba(251, 146, 60, 0.16)", text: "#FB923C" },
};
