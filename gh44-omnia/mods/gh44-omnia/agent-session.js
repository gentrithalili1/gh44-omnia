// Agent session settings: how Claude Code draws the conversation in a Herdr pane. Omnia's ⚙ › Agent
// session writes them to hub/agent-session.json; the gh44-conversation Claude Code mod reads them.
// Pure: this file is the master, claude-mods/gh44-conversation/hooks/agent-session.js a copy
// (node tools/sync-shared.mjs copies it, tests/agent-session.test.js checks the copy matches).

export const SETTINGS_FILE_NAME = "agent-session.json";
export const SETTINGS_VERSION = 1;

/** @typedef {"neutral" | "slate" | "accent" | "orange" | "amber" | "green" | "teal" | "blue" | "violet" | "pink"} ColorId */
/** @typedef {"none" | "faint" | "soft" | "accent"} BackgroundId */
/**
 * @typedef {{
 *   prompt: string, color: ColorId, promptBg: BackgroundId, promptEdge: "off" | "on",
 *   reply: string, replyColor: ColorId, tint: BackgroundId, replyEdge: "off" | "on", divider: "full" | "short" | "center", time: "inline" | "right",
 *   chip: "single" | "status", chipColor: ColorId,
 *   agents: PlaceId, agentsTone: ToneId, notices: PlaceId, noticesTone: ToneId, toolFirst: "plain" | "marker" | "hidden",
 *   promptGap: number, gap: number,
 * }} AgentSessionSettings
 */
/** @typedef {"band" | "strip" | "top" | "hidden"} PlaceId */
/** @typedef {"normal" | "dim" | "faint"} ToneId */
/** @typedef {"quiet" | "balanced" | "clear"} PresetId */
/** @typedef {{ value: string | number, label: string, glyph?: string, hex?: string }} SettingOption */
/**
 * @typedef {{
 *   key: keyof AgentSessionSettings, label: string, options: SettingOption[], colorKey?: keyof AgentSessionSettings, colorWhen?: string,
 *   isMarker?: boolean, unit?: string, help?: string, offWhen?: { key: keyof AgentSessionSettings, value: string },
 * }} SettingRow
 */

/** @type {SettingOption[]} */
export const PALETTE = [
  { value: "neutral", label: "Neutral", hex: "#d4d4d4" },
  { value: "slate", label: "Slate", hex: "#8f9bb3" },
  { value: "accent", label: "Theme accent", hex: "#d77757" },
  { value: "orange", label: "Orange", hex: "#f28c45" },
  { value: "amber", label: "Amber", hex: "#e5b14b" },
  { value: "green", label: "Green", hex: "#62c27a" },
  { value: "teal", label: "Teal", hex: "#4fc1c9" },
  { value: "blue", label: "Blue", hex: "#6fa8f7" },
  { value: "violet", label: "Violet", hex: "#a993f5" },
  { value: "pink", label: "Pink", hex: "#ee7fb0" },
];

/** @type {SettingOption[]} */
export const PROMPT_MARKERS = [
  { value: "chevron", label: "Chevron", glyph: "❯" },
  { value: "angle", label: "Angle", glyph: "›" },
  { value: "heavy", label: "Heavy angle", glyph: "❱" },
  { value: "guillemet", label: "Guillemet", glyph: "»" },
  { value: "bracket", label: "Bracket", glyph: "⟩" },
  { value: "triangle", label: "Triangle", glyph: "▶" },
  { value: "small-triangle", label: "Small triangle", glyph: "▸" },
  { value: "play", label: "Play", glyph: "⏵" },
  { value: "bar", label: "Bar", glyph: "┃" },
  { value: "block", label: "Half block", glyph: "▌" },
  { value: "ascii", label: "ASCII", glyph: ">" },
];

// The Omnia Pilot of the decision page is a picture; a terminal row is text, so it is left out.
/** @type {SettingOption[]} */
export const REPLY_MARKERS = [
  { value: "dot", label: "Dot", glyph: "●" },
  { value: "record", label: "Record", glyph: "⏺" },
  { value: "fisheye", label: "Fisheye", glyph: "◉" },
  { value: "ring", label: "Ring", glyph: "○" },
  { value: "diamond", label: "Diamond", glyph: "◆" },
  { value: "hollow-diamond", label: "Hollow diamond", glyph: "◇" },
  { value: "square", label: "Small square", glyph: "▪" },
  { value: "spark", label: "Spark", glyph: "✻" },
  { value: "corner", label: "Corner", glyph: "⎿" },
  { value: "play", label: "Play", glyph: "⏵" },
];

/** @type {SettingOption[]} */
const BACKGROUNDS = [
  { value: "none", label: "None" },
  { value: "faint", label: "Faint" },
  { value: "soft", label: "Soft" },
  { value: "accent", label: "Accent tint" },
];
/** @type {SettingOption[]} */
const ON_OFF = [{ value: "off", label: "Off" }, { value: "on", label: "On" }];
/** @param {number} n */
const LINES_UNIT = "lines";
// Spacing is whole rows: a terminal row can't be split without half-block glyphs.
const MAX_LINES = 3;
/** @type {SettingOption[]} */
const LINE_OPTIONS = Array.from({ length: MAX_LINES + 1 }, (_, n) => ({ value: n, label: String(n) }));

// Rows from someone other than the person and the reply: where they sit, and how far they step back.
/** @type {SettingOption[]} */
const PLACES = [
  { value: "band", label: "Speaker band" },
  { value: "strip", label: "Event strip" },
  { value: "top", label: "Top of reply" },
  { value: "hidden", label: "Hidden" },
];
/** @type {SettingOption[]} */
const TONES = [{ value: "normal", label: "Normal" }, { value: "dim", label: "Dim" }, { value: "faint", label: "Faint" }];

/** @type {{ name: string, rows: SettingRow[] }[]} */
export const SETTING_GROUPS = [
  { name: "Prompt", rows: [
    { key: "prompt", label: "Marker", options: PROMPT_MARKERS, colorKey: "color", isMarker: true },
    { key: "promptBg", label: "Background", options: BACKGROUNDS },
    { key: "promptEdge", label: "Edge", options: ON_OFF },
  ] },
  { name: "Reply", rows: [
    { key: "reply", label: "Marker", options: REPLY_MARKERS, colorKey: "replyColor", isMarker: true },
    { key: "tint", label: "Background", options: BACKGROUNDS },
    { key: "replyEdge", label: "Edge", options: ON_OFF },
    { key: "divider", label: "Divider", options: [{ value: "full", label: "Full" }, { value: "short", label: "Short" }, { value: "center", label: "Centered" }] },
    { key: "time", label: "Time", options: [{ value: "inline", label: "Inline" }, { value: "right", label: "Right" }] },
  ] },
  { name: "Child messages", rows: [
    { key: "chip", label: "Chip", options: [{ value: "single", label: "One color" }, { value: "status", label: "By status" }], colorKey: "chipColor", colorWhen: "single" },
  ] },
  { name: "Other rows", rows: [
    { key: "agents", label: "Agent messages", help: "Child reports, lead, peer and teammate messages", options: PLACES },
    { key: "agentsTone", label: "Tone", options: TONES, offWhen: { key: "agents", value: "hidden" } },
    { key: "notices", label: "Notices", help: "Background commands, task notifications", options: PLACES },
    { key: "noticesTone", label: "Tone", options: TONES, offWhen: { key: "notices", value: "hidden" } },
    { key: "toolFirst", label: "Tool-first reply", help: "A reply that opens with a tool summary", options: [
      { value: "plain", label: "No marker" }, { value: "marker", label: "Dim marker" }, { value: "hidden", label: "Hide summaries" },
    ] },
  ] },
  { name: "Spacing", rows: [
    { key: "promptGap", label: "Prompt to reply", options: LINE_OPTIONS, unit: LINES_UNIT },
    { key: "gap", label: "Between turns", options: LINE_OPTIONS, unit: LINES_UNIT },
  ] },
];
const ROWS = SETTING_GROUPS.flatMap((g) => g.rows);

/** @type {Record<PresetId, { name: string, settings: AgentSessionSettings }>} */
export const PRESETS = {
  quiet: { name: "Quiet", settings: {
    tint: "none", promptBg: "none", promptEdge: "off", divider: "short", time: "inline", prompt: "chevron", color: "accent", chip: "single", chipColor: "teal",
    reply: "dot", replyColor: "neutral", replyEdge: "off", agents: "band", agentsTone: "dim", notices: "hidden", noticesTone: "faint", toolFirst: "plain", promptGap: 1, gap: 2,
  } },
  balanced: { name: "Balanced", settings: {
    tint: "faint", promptBg: "soft", promptEdge: "on", divider: "full", time: "inline", prompt: "chevron", color: "accent", chip: "status", chipColor: "teal",
    reply: "dot", replyColor: "slate", replyEdge: "on", agents: "top", agentsTone: "dim", notices: "top", noticesTone: "dim", toolFirst: "marker", promptGap: 1, gap: 1,
  } },
  clear: { name: "Clear", settings: {
    tint: "soft", promptBg: "accent", promptEdge: "off", divider: "center", time: "right", prompt: "block", color: "blue", chip: "status", chipColor: "teal",
    reply: "diamond", replyColor: "violet", replyEdge: "off", agents: "band", agentsTone: "normal", notices: "top", noticesTone: "dim", toolFirst: "marker", promptGap: 1, gap: 1,
  } },
};
/** @type {PresetId[]} */
export const PRESET_IDS = ["quiet", "balanced", "clear"];
export const DEFAULT_PRESET = "balanced";
/** @type {(keyof AgentSessionSettings)[]} */
const SETTING_KEYS = [...ROWS.map((r) => r.key), ...ROWS.flatMap((r) => (r.colorKey ? [r.colorKey] : []))];

/** @returns {AgentSessionSettings} */
export const getDefaultSettings = () => ({ ...PRESETS[DEFAULT_PRESET].settings });

// A row is off while another setting makes it moot: a tone while its rows are hidden.
/** @param {{ settings: AgentSessionSettings, row: SettingRow }} params */
export const isRowOff = ({ settings, row }) => Boolean(row.offWhen) && settings[row.offWhen.key] === row.offWhen.value;

// A color key counts only while its row shows the color: chipColor only while the chip uses one color.
/** @param {{ settings: AgentSessionSettings, row: SettingRow }} params */
export const isColorShown = ({ settings, row }) => Boolean(row.colorKey) && (!row.colorWhen || settings[row.key] === row.colorWhen);

/** @param {{ settings: AgentSessionSettings, key: keyof AgentSessionSettings }} params */
const isActive = ({ settings, key }) => {
  const row = ROWS.find((r) => r.colorKey === key);
  return !row || isColorShown({ settings, row });
};

/** @param {AgentSessionSettings} settings @returns {PresetId | "custom"} */
export const getPresetId = (settings) => PRESET_IDS.find((id) => SETTING_KEYS.every((key) => !isActive({ settings, key }) || PRESETS[id].settings[key] === settings[key])) ?? "custom";

/** @param {unknown} value @param {keyof AgentSessionSettings} key */
const isValid = (value, key) => {
  const row = ROWS.find((r) => r.key === key);
  const options = row ? row.options : PALETTE;
  return options.some((o) => o.value === value);
};

// Keeps every known key with a valid value; anything else falls back to the default.
/** @param {unknown} saved @returns {AgentSessionSettings} */
export const sanitizeSettings = (saved) => {
  const defaults = getDefaultSettings();
  const from = saved && typeof saved === "object" ? /** @type {Record<string, unknown>} */ (saved) : {};
  return /** @type {AgentSessionSettings} */ (Object.fromEntries(SETTING_KEYS.map((key) => {
    const value = toWholeLines({ key, value: from[key] });
    return [key, isValid(value, key) ? value : defaults[key]];
  })));
};

// A spacing saved in half rows, before spacing was whole rows, rounds up.
/** @param {{ key: keyof AgentSessionSettings, value: unknown }} params */
const toWholeLines = ({ key, value }) => (typeof value === "number" && ROWS.find((r) => r.key === key)?.unit === LINES_UNIT ? Math.ceil(value) : value);


/** @param {{ settings: AgentSessionSettings, key: keyof AgentSessionSettings, value: unknown }} params @returns {AgentSessionSettings} */
export const setSetting = ({ settings, key, value }) => (isValid(value, key) ? { ...settings, [key]: value } : settings);

/** @param {PresetId} id @returns {AgentSessionSettings} */
export const getPresetSettings = (id) => ({ ...PRESETS[id].settings });

/** @param {string} appHome */
export const getSettingsPath = (appHome) => `${appHome}/hub/${SETTINGS_FILE_NAME}`;

// The file: { "version": 1, "settings": { ... } }. Unreadable or missing reads as the defaults.
/** @param {string | null | undefined} text @returns {AgentSessionSettings} */
export const parseSettingsFile = (text) => {
  if (!text) return getDefaultSettings();
  try {
    const parsed = JSON.parse(text);
    return sanitizeSettings(parsed && typeof parsed === "object" ? parsed.settings : null);
  } catch {
    return getDefaultSettings();
  }
};

/** @param {AgentSessionSettings} settings */
export const formatSettingsFile = (settings) => `${JSON.stringify({ version: SETTINGS_VERSION, settings: sanitizeSettings(settings) }, null, 2)}\n`;

/** @param {{ options: SettingOption[], value: unknown }} params */
export const getOption = ({ options, value }) => options.find((o) => o.value === value) ?? options[0];
/** @param {unknown} value */
export const getColorHex = (value) => /** @type {string} */ (getOption({ options: PALETTE, value }).hex);

// Band colors, tuned for a dark terminal (#101114 to #151515).
// The design page's neutral grays, one pair for both bands: prompt and reply differ by marker, edge
// and accent tint.
const BAND_GRAYS = { faint: "#18191b", soft: "#1e2023" };
const ACCENT_BASE = "#141414";
const PROMPT_ACCENT_SHARE = 0.17;
const REPLY_ACCENT_SHARE = 0.07;

// color mixed into base by share (0..1), as CSS color-mix in srgb.
/** @param {{ color: string, base: string, share: number }} params */
export const mixColors = ({ color, base, share }) => {
  /** @param {string} hex */
  const channels = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const a = channels(color);
  const b = channels(base);
  return `#${a.map((c, i) => Math.round(c * share + b[i] * (1 - share)).toString(16).padStart(2, "0")).join("")}`;
};

/** @param {{ background: BackgroundId, fixed: { faint: string, soft: string }, color: ColorId, share: number }} params @returns {string | null} */
const getBand = ({ background, fixed, color, share }) => {
  switch (background) {
    case "none": return null;
    case "faint": return fixed.faint;
    case "soft": return fixed.soft;
    case "accent": return mixColors({ color: getColorHex(color), base: ACCENT_BASE, share });
    default: {
      /** @type {never} */
      const unknown = background;
      return unknown;
    }
  }
};

/** @param {AgentSessionSettings} s @returns {string | null} */
export const getPromptBackground = (s) => getBand({ background: s.promptBg, fixed: BAND_GRAYS, color: s.color, share: PROMPT_ACCENT_SHARE });
/** @param {AgentSessionSettings} s @returns {string | null} */
export const getReplyBackground = (s) => getBand({ background: s.tint, fixed: BAND_GRAYS, color: s.replyColor, share: REPLY_ACCENT_SHARE });

// How far an agent message or a notice steps back from the prompt and the reply: its words, the
// sender's name, its marker, and the tint of a speaker band and of an event strip (null: none).
/** @typedef {{ text: string, from: string, marker: string, band: string | null, strip: string | null, glyph: string | null }} ToneColors */
/** @type {Record<ToneId, ToneColors>} */
const TONE_COLORS = {
  normal: { text: "#c8c8c8", from: "#e0e0e0", marker: "#8b93a0", band: "#1c1d21", strip: "#17181b", glyph: null },
  dim: { text: "#8c8f96", from: "#a9adb5", marker: "#5c5f66", band: "#161719", strip: "#141517", glyph: null },
  faint: { text: "#5c5f66", from: "#70747c", marker: "#4a4d54", band: null, strip: null, glyph: "·" },
};
/** @param {ToneId} tone @returns {ToneColors} */
export const getToneColors = (tone) => TONE_COLORS[tone] ?? TONE_COLORS.normal;

// A chip in a tone: Normal as it is, Dim mixed toward the background, Faint as colored words alone.
const CHIP_DIM_SHARE = 0.55;
/** @param {{ tone: ToneId, background: string, text: string }} params @returns {{ background: string | null, text: string }} */
export const getToneChip = ({ tone, background, text }) => {
  switch (tone) {
    case "normal": return { background, text };
    case "dim": return { background: mixColors({ color: background, base: ACCENT_BASE, share: CHIP_DIM_SHARE }), text };
    case "faint": return { background: null, text: mixColors({ color: background, base: ACCENT_BASE, share: CHIP_DIM_SHARE }) };
    default: {
      /** @type {never} */
      const unknown = tone;
      return unknown;
    }
  }
};
