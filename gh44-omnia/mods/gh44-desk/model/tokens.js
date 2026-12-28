// Pure, so tests/ can load it.
// Desk's design tokens: the gh44 palette for dark and light (02 §1.2, §1.3, vendored in
// comps/gh44.css), the --o-* roles from comps/shared/base.css, the blends from comps/b/desk.css,
// and the type, space, radius, motion and size scales (03 §4.17). The only file with hex in it:
// every color a part draws comes from getTokens({ appearance }).color.

export const APPEARANCES = ["dark", "light"];

export const PALETTE = {
  dark: {
    bg: "#101114",
    bgSubtle: "#17181C",
    surface: "#1D1F22",
    surfaceHover: "#24262B",
    surfaceActive: "#2B2D33",
    borderSubtle: "#232428",
    border: "#33353B",
    fgDisabled: "#55585F",
    fgFaint: "#5C5F66",
    fgSubtle: "#868A92",
    fgMuted: "#A8ABB2",
    fgCode: "#CCCED3",
    fg: "#DFE1E5",
    onSolid: "#FAF7F3",
    clay: "#C59172",
    claySolid: "#B64309",
    claySubtle: "#B643094D",
    ochre: "#D4B25E",
    ochreSolid: "#916913",
    ochreSubtle: "#9169134D",
    sage: "#9EBF7A",
    sageSolid: "#4C7B1D",
    sageSubtle: "#4C7B1D4D",
    seafoam: "#5CB8A2",
    seafoamSolid: "#157E77",
    seafoamSubtle: "#157E774D",
    sky: "#75ADDB",
    skySolid: "#0A6BA3",
    skySubtle: "#0A6BA34D",
    lavender: "#C1A0F4",
    lavenderSolid: "#744DB8",
    lavenderSubtle: "#744DB84D",
    rose: "#F08BA2",
    roseSolid: "#B73A68",
    roseSubtle: "#B73A684D",
    red: "#FD5D62",
    redSolid: "#D30A15",
    redSubtle: "#D30A154D",
    claude: "#D97757",
  },
  light: {
    bg: "#FAF7F3",
    bgSubtle: "#F2ECE5",
    surface: "#EAE2D9",
    surfaceHover: "#E2D8CD",
    surfaceActive: "#D9CDC0",
    borderSubtle: "#E4DAD0",
    border: "#D2C4B6",
    fgDisabled: "#B3ACA4",
    fgFaint: "#A39C94",
    fgSubtle: "#6E6A66",
    fgMuted: "#5F6269",
    fgCode: "#2B2D30",
    fg: "#2B2D30",
    onSolid: "#FAF7F3",
    clay: "#B64309",
    claySolid: "#B64309",
    claySubtle: "#B6430926",
    ochre: "#916913",
    ochreSolid: "#916913",
    ochreSubtle: "#91691326",
    sage: "#4C7B1D",
    sageSolid: "#4C7B1D",
    sageSubtle: "#4C7B1D26",
    seafoam: "#157E77",
    seafoamSolid: "#157E77",
    seafoamSubtle: "#157E7726",
    sky: "#0A6BA3",
    skySolid: "#0A6BA3",
    skySubtle: "#0A6BA326",
    lavender: "#744DB8",
    lavenderSolid: "#744DB8",
    lavenderSubtle: "#744DB826",
    rose: "#B73A68",
    roseSolid: "#B73A68",
    roseSubtle: "#B73A6826",
    red: "#D30A15",
    redSolid: "#D30A15",
    redSubtle: "#D30A1526",
    claude: "#D97757",
  },
};

// Space colors a space or a custom section can take (comps SECTION_COLORS).
export const SPACE_HUES = ["seafoam", "sky", "sage", "ochre", "clay", "rose", "lavender", "red"];

// Every color role and where it comes from: a palette name, or a blend of two palette names
// (`amount` of the first, like CSS color-mix in srgb), or a palette name over transparent
// (color-mix with transparent: the same color at that alpha). One entry per appearance when they differ.
/** @typedef {{ from: string } | { mix: [string, string], amount: number } | { alpha: string, amount: number }} RoleSource */
/** @type {Record<string, RoleSource | { dark: RoleSource, light: RoleSource }>} */
export const ROLES = {
  // Neutrals by job (03 §4.2, §4.17)
  chrome: { from: "bgSubtle" },
  island: { from: "bg" },
  islandBorder: { from: "borderSubtle" },
  surface: { from: "surface" },
  hover: { from: "surfaceHover" },
  selected: { from: "surfaceActive" },
  // An agent's or a terminal's row at rest in the sidebar: 30% of the selected fill (docs/redesign/spikes/agent-tint).
  rowRest: { mix: ["surfaceActive", "bgSubtle"], amount: 0.3 },
  // The sidebar's current row: a step past selected, so it stands out among tinted rows.
  rowCurrent: { dark: { mix: ["fgFaint", "border"], amount: 0.15 }, light: { mix: ["border", "surfaceActive"], amount: 0.6 } },
  // Small text on a row at rest: light needs a step more than textSubtle to stay readable on the tint.
  rowSubtle: { dark: { from: "fgSubtle" }, light: { from: "fgMuted" } },
  // A card in the right panel (a pull request): a step lighter than a sidebar row, as the panel behind it
  // is darker; under the pointer or the keyboard one more. rowCurrent stays the sidebar's.
  card: { from: "surfaceHover" },
  cardHover: { from: "surfaceActive" },
  // Its small text: light needs a step more than textMuted to stay readable on it.
  cardMuted: { dark: { from: "fgMuted" }, light: { mix: ["fgMuted", "fg"], amount: 0.65 } },
  multiSelected: { from: "lavenderSubtle" },
  hairline: { from: "borderSubtle" },
  border: { from: "border" },
  treeLine: { from: "border" },
  // Round 5 item 5: a lead's crown, gold as original Omnia's.
  crown: { from: "ochre" },
  // Claude's logo, its own color in both themes.
  claude: { from: "claude" },
  text: { from: "fg" },
  textCode: { from: "fgCode" },
  textMuted: { from: "fgMuted" },
  textSubtle: { from: "fgSubtle" },
  textFaint: { from: "fgFaint" },
  textDisabled: { from: "fgDisabled" },
  onSolid: { from: "onSolid" },
  // --o-* roles (base.css)
  action: { from: "lavender" },
  actionSolid: { from: "lavenderSolid" },
  actionSubtle: { from: "lavenderSubtle" },
  focus: { from: "lavender" },
  // A focus ring at rest: the focus color at no alpha, so the box keeps its size (gh44-agents' NO_RING).
  ringOff: { alpha: "lavender", amount: 0 },
  working: { from: "sky" },
  workingSubtle: { from: "skySubtle" },
  needs: { from: "ochre" },
  needsSubtle: { from: "ochreSubtle" },
  blocked: { from: "red" },
  blockedSubtle: { from: "redSubtle" },
  done: { from: "sage" },
  doneSubtle: { from: "sageSubtle" },
  idle: { from: "fgSubtle" },
  todo: { from: "fgFaint" },
  prompt: { from: "surface" },
  add: { from: "sage" },
  addSubtle: { from: "sageSubtle" },
  del: { from: "red" },
  delSubtle: { from: "redSubtle" },
  // Blends (desk.css)
  focusLine: { mix: ["lavender", "border"], amount: 0.55 },
  // An input or select while it has the keyboard: a neutral step past border, never the accent.
  fieldFocus: { mix: ["fgFaint", "border"], amount: 0.5 },
  needsLine: { mix: ["ochre", "border"], amount: 0.6 },
  blockedLine: { mix: ["red", "border"], amount: 0.6 },
  actionTint: { alpha: "lavender", amount: 0.16 },
  needsText: { dark: { from: "ochre" }, light: { mix: ["ochre", "fg"], amount: 0.6 } },
  blockedText: { mix: ["red", "fg"], amount: 0.7 },
  doneText: { dark: { from: "sage" }, light: { mix: ["sage", "fg"], amount: 0.5 } },
  workingText: { dark: { from: "sky" }, light: { mix: ["sky", "fg"], amount: 0.6 } },
  onActive: { dark: { from: "fgMuted" }, light: { from: "fg" } },
};

const FONT = { mono: "Lilex", sans: "IBM Plex Sans" };

// px (base.css): --o-xs .. --o-lg
export const TYPE = { xs: 11, sm: 12, base: 13, md: 15, lg: 18 };
// --s1 .. --s8
export const SPACE = { s1: 2, s2: 4, s3: 6, s4: 8, s5: 12, s6: 16, s7: 24, s8: 32 };
// --r-sm, --r-md, --r-lg (0.25, 0.375, 0.5 rem)
export const RADIUS = { sm: 4, md: 6, lg: 8 };

// 03 §4.17 and desk.css, in px at zoom 1.
export const SIZE = {
  sideW: 272,
  // The collapsed sidebar and the side stack's min in the layout: macOS's window buttons (to 68) fit in it.
  railW: 70,
  rightW: 344,
  gap: 8,
  islandRadius: 8,
  headH: 40,
  rowH: 28,
  ctlH: 28,
  ctlHSm: 24,
  tagH: 18,
  statusH: 28,
  tabMaxW: 220,
  iconLg: 16,
  icon: 14,
  iconSm: 12,
  iconXs: 10,
  glyph: 14,
  dot: 8,
  dotBadge: 6,
  spaceTile: 14,
  gutter: 8,
  gutterIsland: 16,
  indent: 18,
  switchW: 40,
  switchKnob: 20,
  switchPad: 2,
  ring: 2,
  chipH: 20,
  menuMinW: 228,
  menuMaxW: 320,
  dialogW: 760,
  viewDialogW: 520,
  settingsNavW: 180,
  canvasBreak: 900,
  trafficW: 76,
};

const HEX = /^#([0-9a-f]{6})([0-9a-f]{2})?$/i;

const toChannels = (hex) => {
  const m = HEX.exec(hex);
  if (!m) throw new Error(`not a hex color: ${hex}`);
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};

const toHex = (channels) => `#${channels.map((c) => Math.round(c).toString(16).padStart(2, "0")).join("").toUpperCase()}`;

// CSS color-mix(in srgb, a amount, b) for two opaque colors.
/** @param {{ a: string, b: string, amount: number }} params */
export const mixColors = ({ a, b, amount }) => {
  const ca = toChannels(a);
  const cb = toChannels(b);
  return toHex(ca.map((c, i) => c * amount + cb[i] * (1 - amount)));
};

// An opaque color at an alpha from 0 to 1, as #RRGGBBAA.
/** @param {{ color: string, amount: number }} params */
export const withAlpha = ({ color, amount }) => `${toHex(toChannels(color))}${Math.round(amount * 255).toString(16).padStart(2, "0").toUpperCase()}`;

/** @param {{ source: RoleSource, palette: Record<string, string> }} params */
const resolveSource = ({ source, palette }) => {
  if ("from" in source) {
    const value = palette[source.from];
    if (!value) throw new Error(`unknown palette name: ${source.from}`);
    return value;
  }
  if ("alpha" in source) {
    const value = palette[source.alpha];
    if (!value) throw new Error(`unknown palette name: ${source.alpha}`);
    return withAlpha({ color: value, amount: source.amount });
  }
  const [a, b] = source.mix;
  if (!palette[a] || !palette[b]) throw new Error(`unknown palette name in mix: ${a}, ${b}`);
  return mixColors({ a: palette[a], b: palette[b], amount: source.amount });
};

/** @param {{ role: string, appearance: string }} params */
export const getRoleSource = ({ role, appearance }) => {
  const entry = ROLES[role];
  if (!entry) throw new Error(`unknown role: ${role}`);
  return "dark" in entry ? entry[appearance === "light" ? "light" : "dark"] : entry;
};

/** @param {string | undefined | null} appearance */
const toAppearance = (appearance) => (appearance === "light" ? "light" : "dark");

const cache = new Map();

// Every token for one appearance. color holds each role plus the raw palette under color.palette.
/** @param {{ appearance?: string | null }} params */
export const getTokens = ({ appearance } = {}) => {
  const key = toAppearance(appearance);
  const hit = cache.get(key);
  if (hit) return hit;
  const palette = PALETTE[key];
  const color = Object.fromEntries(Object.keys(ROLES).map((role) => [role, resolveSource({ source: getRoleSource({ role, appearance: key }), palette })]));
  const tokens = Object.freeze({ appearance: key, color: Object.freeze({ ...color, palette }), font: FONT, type: TYPE, space: SPACE, radius: RADIUS, size: SIZE });
  cache.set(key, tokens);
  return tokens;
};

// A space's color and its subtle tint, by hue name; unknown hues fall back to the default seafoam.
/** @param {{ hue: string | null | undefined, appearance?: string | null }} params */
export const getSpaceColors = ({ hue, appearance }) => {
  const palette = PALETTE[toAppearance(appearance)];
  const name = SPACE_HUES.includes(hue ?? "") ? hue : SPACE_HUES[0];
  return { color: palette[name], subtle: palette[`${name}Subtle`] };
};

// The appearance Herdr shows now: settings().dark, else settings().appearance, else dark.
/** @param {Record<string, unknown> | null | undefined} settings */
export const getAppearance = (settings) => {
  if (typeof settings?.dark === "boolean") return settings.dark ? "dark" : "light";
  return toAppearance(typeof settings?.appearance === "string" ? settings.appearance : null);
};
