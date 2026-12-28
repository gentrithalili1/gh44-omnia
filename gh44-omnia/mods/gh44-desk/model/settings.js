// Pure, so tests/ can load it.
// Settings (slice 6.2, desk.js openSettings, 03 §2.7 and §4.12): the values and their defaults, the
// sections and rows the dialog draws (copy verbatim from the comp), and the choices the rest of
// Desk makes from them: what the desk shows at start, the appearance in
// settings.json, the astronaut icon for a state.

import { GITHUB_TYPES } from "./githubTypes.js";
import { PANEL_TABS, getPanelSettingDefaults, getPanelSettingKey, isPanelTabOn } from "./panelTabs.js";

// Every setting and its default. `side` lives in its own store (omnia.desk.side, the sidebar head
// writes it too) and `theme` in Herdr's settings.json (appearance); the dialog shows both here.
export const SETTINGS_DEFAULTS = Object.freeze({
  openAtStart: "last",
  defaultType: "agent",
  defaultCheckout: "new",
  renameWithHaiku: true,
  icons: "logos",
  // The GitHub tab shows the active agent's repo; off, the picked one stays.
  githubFollow: true,
  // One switch per tab of the right panel ("panel:github").
  ...getPanelSettingDefaults(),
});

/** @typedef {typeof SETTINGS_DEFAULTS} DeskSettings */
/** @typedef {keyof DeskSettings} SettingKey */
/** @typedef {{ value: string, label: string }} SettingOption */

// The options of every select, in the comp's order and words.
/** @type {Record<string, SettingOption[]>} */
export const SETTING_OPTIONS = {
  openAtStart: [{ value: "last", label: "Tabs from last time" }, { value: "needs", label: "Needs you first" }],
  side: [{ value: "sections", label: "Sections" }, { value: "merged", label: "Merged" }],
  defaultType: [{ value: "agent", label: "Agent" }, { value: "lead", label: "Lead" }],
  defaultCheckout: [{ value: "new", label: "+ new worktree" }, { value: "current", label: "Current checkout" }],
  theme: [{ value: "dark", label: "Dark" }, { value: "light", label: "Light" }],
  icons: [{ value: "logos", label: "Logos" }, { value: "glyphs", label: "Minimalist" }, { value: "astronauts", label: "Astronauts" }],
};

const SWITCH_KEYS = ["renameWithHaiku", "githubFollow", ...PANEL_TABS.map((t) => getPanelSettingKey(t.id))];

// A stored settings value made whole: every known key with a valid value (the default otherwise),
// unknown keys dropped. Older stores (the comp's four keys) keep what they had.
/** @param {unknown} stored @returns {DeskSettings} */
export const sanitizeSettings = (stored) => {
  const raw = stored && typeof stored === "object" && !Array.isArray(stored) ? /** @type {Record<string, unknown>} */ (stored) : {};
  /** @type {Record<string, unknown>} */
  const out = {};
  for (const [key, initial] of Object.entries(SETTINGS_DEFAULTS)) {
    const value = raw[key];
    if (typeof initial === "boolean") {
      out[key] = typeof value === "boolean" ? value : initial;
      continue;
    }
    const options = SETTING_OPTIONS[key] ?? [];
    out[key] = typeof value === "string" && options.some((o) => o.value === value) ? value : initial;
  }
  return /** @type {DeskSettings} */ (out);
};

// One change: the whole settings value after it, or null when the key or value is not valid
// (nothing to write).
/** @param {{ settings: unknown, key: string, value: unknown }} params @returns {DeskSettings | null} */
export const setSetting = ({ settings, key, value }) => {
  if (!(key in SETTINGS_DEFAULTS)) return null;
  const current = sanitizeSettings(settings);
  const next = sanitizeSettings({ ...current, [key]: value });
  return /** @type {Record<string, unknown>} */ (next)[key] === value ? next : null;
};

/** @param {string} key */
export const isSwitchKey = (key) => SWITCH_KEYS.includes(key);

// ── The dialog ──

export const SETTINGS_COPY = {
  title: "Settings",
  saved: "Saved as you change them",
  close: "Close settings",
  reset: "Reset skills to defaults",
};

/** @typedef {"general" | "sidebar" | "panel" | "github" | "newwork" | "keyboard" | "appearance"} SettingsTab */

// The nav, in the comp's order. Factory has no entry: it stays hidden until it ships (03 §4.13, round 3).
/** @type {{ id: SettingsTab, label: string }[]} */
export const SETTINGS_NAV = [
  { id: "general", label: "General" },
  { id: "sidebar", label: "Sidebar" },
  { id: "panel", label: "Panel tabs" },
  { id: "github", label: "GitHub" },
  { id: "newwork", label: "New work" },
  { id: "keyboard", label: "Keyboard" },
  { id: "appearance", label: "Appearance" },
];

// The first time it opens on General (round 8 removed Desk's one row, Layout for new tabs).
export const DEFAULT_SETTINGS_TAB = "general";

/** @param {unknown} tab @returns {SettingsTab} */
export const toSettingsTab = (tab) => /** @type {SettingsTab} */ (SETTINGS_NAV.some((n) => n.id === tab) ? tab : DEFAULT_SETTINGS_TAB);

// The sections shown now: a panel tab's own (same id as the tab) only while its switch is on.
/** @param {{ settings: unknown }} params */
export const getShownNav = ({ settings }) => SETTINGS_NAV.filter((n) => !PANEL_TABS.some((t) => t.id === n.id) || isPanelTabOn({ settings, tab: n.id }));

// The section to draw: Panel tabs, with the switch, in place of one that is hidden.
/** @param {{ tab: unknown, settings: unknown }} params @returns {SettingsTab} */
export const getShownSettingsTab = ({ tab, settings }) => {
  const id = toSettingsTab(tab);
  return getShownNav({ settings }).some((n) => n.id === id) ? id : "panel";
};

// Settings › Keyboard: read-only, the comp's list (Q16: editing stays in keys.json).
export const KEYBOARD_ROWS = [
  ["⌘K", "Search the sidebar"],
  ["⌘⇧N", "New work"],
  ["⌘1 – ⌘9", "Tab n"],
  ["⌥← ⌥→", "Previous / next team member"],
  ["⌥↑ ⌥↓", "Previous / next agent in the sidebar"],
  ["⌘⇧A", "Open the oldest wait, then the next"],
  ["⌘D ⌘⇧D", "Split the pane right / down; in a team tab, New sub agent"],
  ["⌘, ⌘⌥,", "Herdr settings / Desk settings"],
  ["⌘B", "Collapse the sidebar"],
  ["⌥1 – ⌥9", "Agents view: by space, by status, custom views"],
  ["↑ ↓ ← →", "Move and fold in the sidebar"],
  ["F2", "Rename the agent"],
  ["⇧F10", "Row actions"],
  ["⌥↑ ⌥↓ on a row", "Move its team to the section above or below"],
  ["⌘-click ⇧-click", "Select several agents"],
  ["esc", "Close one layer"],
].map(([keys, label]) => ({ keys, label }));

/**
 * A row of a section: a label, a description (may be empty), its control and, on a panel tab or a PR
 * type, its icon (tone: its color role). offDescription: a switch's description while it is off.
 * @typedef {{ key: string, label: string, description: string, offDescription?: string, icon?: string, tone?: string,
 *   control: { kind: "select", options: SettingOption[] } | { kind: "switch" } | { kind: "kbd", keys: string } | { kind: "folder" } | { kind: "skill", typeId: import("./githubTypes.js").GithubTypeId } }} SettingRow
 */

/** @param {string} key @param {string} label @param {string} description @returns {SettingRow} */
const selectRow = (key, label, description) => ({ key, label, description, control: { kind: "select", options: SETTING_OPTIONS[key] } });
/** @param {string} key @param {string} label @param {string} description @returns {SettingRow} */
const switchRow = (key, label, description) => ({ key, label, description, control: { kind: "switch" } });

// Each section's heading and rows (desk.js openSettings, copy verbatim). group: a second card under
// them, with its own heading and a line under it.
/** @type {Record<SettingsTab, { title: string, rows: SettingRow[], group?: { title: string, description: string, rows: SettingRow[] } }>} */
export const SETTINGS_SECTIONS = {
  general: {
    title: "General",
    rows: [
      selectRow("openAtStart", "Open at start", "What the desk shows when Omnia opens"),
    ],
  },
  sidebar: {
    title: "Sidebar",
    rows: [
      selectRow("side", "Layout", "Sections: Spaces, Agents and Terminals. Merged: one tree of spaces, each with its agents and terminals"),
    ],
  },
  panel: {
    title: "Panel tabs",
    rows: PANEL_TABS.map((t) => ({ ...switchRow(getPanelSettingKey(t.id), t.name, t.description), icon: t.icon })),
  },
  github: {
    title: "GitHub",
    rows: [
      { ...switchRow("githubFollow", "Follow the active agent", "Switching agent loads its repo."), offDescription: "The repo you picked stays until you pick another." },
    ],
    // Each PR type's skill (io/github.js keeps them, not Desk's settings).
    group: {
      title: "Skills",
      description: "The skill each type of PR runs from its button",
      rows: GITHUB_TYPES.map((t) => ({ key: `github:${t.id}`, label: t.label, description: "", icon: t.icon, tone: t.tone, control: { kind: "skill", typeId: t.id } })),
    },
  },
  newwork: {
    title: "New work",
    rows: [
      selectRow("defaultType", "Default type", "What ↵ starts from New work"),
      selectRow("defaultCheckout", "Default checkout", "Where a new agent works"),
      // Lives in hub/new-agent.json (the New agent box and omnia-work read it), not in Desk's settings.
      { key: "reposFolder", label: "Repos folder", description: "Where New work lists repos, and Auto picks one", control: { kind: "folder" } },
      switchRow("renameWithHaiku", "Rename with Haiku", "Names a new agent from its prompt a few seconds after start"),
    ],
  },
  keyboard: {
    title: "Keyboard",
    rows: KEYBOARD_ROWS.map((k) => ({ key: `kbd:${k.keys}`, label: k.label, description: "", control: { kind: "kbd", keys: k.keys } })),
  },
  appearance: {
    title: "Appearance",
    rows: [
      selectRow("theme", "Theme", "GH44 dark or light"),
      selectRow("icons", "Agent icons", "Each agent's logo with its status beside it, rings, or the astronaut set"),
    ],
  },
};

/** @param {SettingsTab} tab @returns {SettingRow[]} */
export const getSectionRows = (tab) => [...SETTINGS_SECTIONS[tab].rows, ...(SETTINGS_SECTIONS[tab].group?.rows ?? [])];

// The line under a row's label; a switch may say something else while it is off.
/** @param {{ row: SettingRow, value: unknown }} params */
export const getRowDescription = ({ row, value }) => (value === false && row.offDescription ? row.offDescription : row.description);

// What a row's control shows: the settings value, or the two that live elsewhere.
/** @param {{ key: string, settings: DeskSettings, side: unknown, appearance: "dark" | "light" }} params @returns {string | boolean | null} */
export const getRowValue = ({ key, settings, side, appearance }) => {
  if (key === "side") return side === "merged" ? "merged" : "sections";
  if (key === "theme") return appearance;
  return key in settings ? /** @type {Record<string, string | boolean>} */ (settings)[key] : null;
};

// ── Choices the desk makes from settings ──

/** @typedef {{ kind: "restore" } | { kind: "attention", id: string }} StartPlan */

// What the desk shows when Omnia opens: the tabs from last time, or the oldest wait on the stage
// (`attention` is getAttention's list, oldest first). With nothing waiting it keeps the tabs.
/** @param {{ settings: unknown, attention: { id: string }[] }} params @returns {StartPlan} */
export const getOpenAtStart = ({ settings, attention }) => {
  const { openAtStart } = sanitizeSettings(settings);
  switch (openAtStart) {
    case "last":
      return { kind: "restore" };
    case "needs":
      return attention.length > 0 ? { kind: "attention", id: attention[0].id } : { kind: "restore" };
    default:
      throw new Error(`unknown openAtStart: ${openAtStart}`);
  }
};

// ── Theme (Q23): Herdr's appearance in settings.json ──

const APPEARANCE_FIELD = /("appearance"\s*:\s*)"(?:light|dark)"/;

// settings.json's text with `appearance` set, changing only that value when it is there (the rest
// of the file keeps its shape); null when the text is not a JSON object.
/** @param {{ text: string | null, appearance: "dark" | "light" }} params @returns {string | null} */
export const setAppearanceText = ({ text, appearance }) => {
  const source = text && text.trim() ? text : "{}";
  /** @type {unknown} */
  let parsed;
  try {
    parsed = JSON.parse(source);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
  if (APPEARANCE_FIELD.test(source)) return source.replace(APPEARANCE_FIELD, `$1"${appearance}"`);
  return `${JSON.stringify({ ...parsed, appearance }, null, 2)}\n`;
};

// ── Astronaut icons (Q24, A18): lib/agents/crew.js's states and roles from Desk's ──

/** @typedef {"idle" | "working" | "needs" | "done" | "error" | "closed"} CrewState */

// A Desk state's astronaut, or null for a state that is not an agent's (a plan step's todo).
/** @param {string} state @returns {CrewState | null} */
export const getCrewState = (state) => {
  switch (state) {
    case "working":
    case "quiet":
      return "working";
    case "needs":
      return "needs";
    case "blocked":
      return "error";
    case "done":
      return "done";
    case "idle":
      return "idle";
    default:
      return null;
  }
};

/** @param {unknown} settings */
export const isAstronauts = (settings) => sanitizeSettings(settings).icons === "astronauts";

// The agent's own logo with its state beside it (model/logos.js), in place of a state icon.
/** @param {unknown} settings */
export const isLogos = (settings) => sanitizeSettings(settings).icons === "logos";
