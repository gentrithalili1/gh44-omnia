// Pure, so tests/ can load it.
// Settings (slice 6.2, desk.js openSettings, 03 §2.7 and §4.12): the values and their defaults, the
// sections and rows the dialog draws (copy verbatim from the comp), and the choices the rest of
// Desk makes from them: the mode an agent opens in, what the desk shows at start, whether closing
// a tab asks to stop its team, the appearance in settings.json, the astronaut icon for a state.

/** @typedef {import("./world.js").DeskMember} DeskMember */

// Every setting and its default. `side` lives in its own store (omnia.desk.side, the sidebar head
// writes it too) and `theme` in Herdr's settings.json (appearance); the dialog shows both here.
export const SETTINGS_DEFAULTS = Object.freeze({
  openAtStart: "last",
  closeLeadTab: "keep",
  peek: true,
  unseenDots: true,
  defaultType: "agent",
  defaultCheckout: "new",
  renameWithHaiku: true,
  startMode: "last",
  defaultView: "term",
  reports: true,
  icons: "glyphs",
});

/** @typedef {typeof SETTINGS_DEFAULTS} DeskSettings */
/** @typedef {keyof DeskSettings} SettingKey */
/** @typedef {{ value: string, label: string }} SettingOption */

// The options of every select, in the comp's order and words.
/** @type {Record<string, SettingOption[]>} */
export const SETTING_OPTIONS = {
  openAtStart: [{ value: "last", label: "Tabs from last time" }, { value: "needs", label: "Needs you first" }],
  closeLeadTab: [{ value: "keep", label: "Keep agents running" }, { value: "ask", label: "Ask to stop the team" }],
  side: [{ value: "sections", label: "Sections" }, { value: "merged", label: "Merged" }],
  defaultType: [{ value: "agent", label: "Agent" }, { value: "lead", label: "Lead" }],
  defaultCheckout: [{ value: "new", label: "+ new worktree" }, { value: "current", label: "Current checkout" }],
  startMode: [{ value: "last", label: "Last used" }, { value: "term", label: "Terminal" }, { value: "clean", label: "Clean" }],
  defaultView: [{ value: "term", label: "Terminal" }, { value: "clean", label: "Clean" }],
  theme: [{ value: "dark", label: "Dark" }, { value: "light", label: "Light" }],
  icons: [{ value: "glyphs", label: "Minimalist" }, { value: "astronauts", label: "Astronauts" }],
};

const SWITCH_KEYS = /** @type {const} */ (["peek", "unseenDots", "renameWithHaiku", "reports"]);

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
export const isSwitchKey = (key) => /** @type {readonly string[]} */ (SWITCH_KEYS).includes(key);

// ── The dialog ──

export const SETTINGS_COPY = {
  title: "Settings",
  saved: "Saved as you change them",
  close: "Close settings",
};

/** @typedef {"general" | "sidebar" | "newwork" | "terminal" | "keyboard" | "appearance"} SettingsTab */

// The nav, in the comp's order. Factory has no entry: it stays hidden until it ships (03 §4.13, round 3).
/** @type {{ id: SettingsTab, label: string }[]} */
export const SETTINGS_NAV = [
  { id: "general", label: "General" },
  { id: "sidebar", label: "Sidebar" },
  { id: "newwork", label: "New work" },
  { id: "terminal", label: "Terminal and clean" },
  { id: "keyboard", label: "Keyboard" },
  { id: "appearance", label: "Appearance" },
];

// The first time it opens on General (round 8 removed Desk's one row, Layout for new tabs).
export const DEFAULT_SETTINGS_TAB = "general";

/** @param {unknown} tab @returns {SettingsTab} */
export const toSettingsTab = (tab) => /** @type {SettingsTab} */ (SETTINGS_NAV.some((n) => n.id === tab) ? tab : DEFAULT_SETTINGS_TAB);

// Settings › Keyboard: read-only, the comp's list (Q16: editing stays in keys.json).
export const KEYBOARD_ROWS = [
  ["⌘K", "Search the sidebar"],
  ["⌘⇧N", "New work"],
  ["⌘\\", "Terminal / Clean for the focused member"],
  ["⌘1 – ⌘9", "Tab n"],
  ["⌥← ⌥→", "Previous / next team member"],
  ["⌥↑ ⌥↓", "Previous / next agent in the sidebar"],
  ["⌘⇧O ⌘⇧G", "Overview / Changes"],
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
 * A row of a section: a label, a description (may be empty) and its control.
 * @typedef {{ key: string, label: string, description: string,
 *   control: { kind: "select", options: SettingOption[] } | { kind: "switch" } | { kind: "kbd", keys: string } | { kind: "folder" } }} SettingRow
 */

/** @param {string} key @param {string} label @param {string} description @returns {SettingRow} */
const selectRow = (key, label, description) => ({ key, label, description, control: { kind: "select", options: SETTING_OPTIONS[key] } });
/** @param {string} key @param {string} label @param {string} description @returns {SettingRow} */
const switchRow = (key, label, description) => ({ key, label, description, control: { kind: "switch" } });

// Each section's heading and rows (desk.js openSettings, copy verbatim).
/** @type {Record<SettingsTab, { title: string, rows: SettingRow[] }>} */
export const SETTINGS_SECTIONS = {
  general: {
    title: "General",
    rows: [
      selectRow("openAtStart", "Open at start", "What the desk shows when Omnia opens"),
      selectRow("closeLeadTab", "Closing a lead's tab", "The team keeps running; the tab only leaves the desk"),
    ],
  },
  sidebar: {
    title: "Sidebar",
    rows: [
      selectRow("side", "Layout", "Sections: Spaces, Agents and Terminals. Merged: one tree of spaces, each with its agents and terminals"),
      switchRow("peek", "Peek on hover", "Hover an agent to see its last lines without opening it"),
      switchRow("unseenDots", "Not seen dots", "Mark agents that finished or replied since you last had them on the stage"),
    ],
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
  terminal: {
    title: "Terminal and clean",
    rows: [
      selectRow("startMode", "Start mode", "For an agent you open for the first time"),
      selectRow("defaultView", "Default view", "How a new agent pane opens: top agent, lead or sub agent"),
      switchRow("reports", "Child reports in clean mode", "Show a lead's child reports as one line"),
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
      selectRow("icons", "Agent icons", "Minimalist rings, or the astronaut set"),
    ],
  },
};

// What a row's control shows: the settings value, or the two that live elsewhere.
/** @param {{ key: string, settings: DeskSettings, side: unknown, appearance: "dark" | "light" }} params @returns {string | boolean | null} */
export const getRowValue = ({ key, settings, side, appearance }) => {
  if (key === "side") return side === "merged" ? "merged" : "sections";
  if (key === "theme") return appearance;
  return key in settings ? /** @type {Record<string, string | boolean>} */ (settings)[key] : null;
};

// ── Choices the desk makes from settings ──

// The mode an agent opens in the first time (desk.js startMode): the last mode picked, or the setting.
/** @param {{ settings: unknown, lastMode: unknown }} params @returns {"term" | "clean"} */
export const getStartMode = ({ settings, lastMode }) => {
  const { startMode } = sanitizeSettings(settings);
  if (startMode === "term" || startMode === "clean") return startMode;
  return lastMode === "clean" ? "clean" : "term";
};

// The mode to record for an agent put on the stage: none when it already has one.
/** @param {{ modes: unknown, id: string, settings: unknown, lastMode: unknown }} params @returns {Record<string, string> | null} */
export const getModesWithStart = ({ modes, id, settings, lastMode }) => {
  const known = modes && typeof modes === "object" ? /** @type {Record<string, string>} */ (modes) : {};
  if (known[id]) return null;
  return { ...known, [id]: getStartMode({ settings, lastMode }) };
};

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

// Closing a team tab: should Desk ask to stop the team? Only with "Ask to stop the team", and only
// for a lead that still has agents under it (a lone agent's tab just closes).
/** @param {{ settings: unknown, root: DeskMember | null, members: DeskMember[] }} params */
export const shouldAskToStop = ({ settings, root, members }) => {
  if (sanitizeSettings(settings).closeLeadTab !== "ask" || !root) return false;
  return members.some((m) => m.id !== root.id && m.root === root.id);
};

export const STOP_COPY = {
  /** @param {string} name */
  title: (name) => `Stop ${name}'s team?`,
  /** @param {{ name: string, n: number }} params */
  text: ({ name, n }) => `The tab left the desk. ${name} and its ${n === 1 ? "agent" : `${n} agents`} keep running unless you stop them.`,
  keep: "Keep running",
  stop: "Stop the team",
  /** @param {string} name */
  stopped: (name) => `Stopped ${name}'s team.`,
  /** @param {{ name: string, reason: string }} params */
  failed: ({ name, reason }) => `Could not stop ${name}'s team: ${reason}`,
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
