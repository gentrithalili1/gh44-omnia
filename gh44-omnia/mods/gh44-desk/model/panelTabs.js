// Pure, so tests/ can load it.
// The tabs of the right panel: each has an icon in the tab row, a switch in Settings › Panel tabs and a
// part that draws it (parts/panelParts.js). A new tab is one entry here and one part there. At most
// one tab is open (omnia.desk.panel, null: the panel is closed).

/** @typedef {{ id: string, name: string, icon: string, description: string, part: string, isOnByDefault: boolean }} PanelTab */

/** @type {PanelTab[]} */
export const PANEL_TABS = [
  { id: "github", name: "GitHub", icon: "github", description: "Pull requests of the active space’s repo, by who has to act", part: "github", isOnByDefault: true },
];

/** @param {unknown} id @returns {PanelTab | null} */
export const getPanelTab = (id) => PANEL_TABS.find((t) => t.id === id) ?? null;

const SETTING_PREFIX = "panel:";

// A tab's switch in Desk's settings (model/settings.js).
/** @param {string} tab */
export const getPanelSettingKey = (tab) => `${SETTING_PREFIX}${tab}`;

/** @returns {Record<string, boolean>} */
export const getPanelSettingDefaults = () => Object.fromEntries(PANEL_TABS.map((t) => [getPanelSettingKey(t.id), t.isOnByDefault]));

// Is a tab's switch on? `settings` is the stored value, whole or not; an unknown tab is off.
/** @param {{ settings: unknown, tab: string }} params */
export const isPanelTabOn = ({ settings, tab }) => {
  const entry = getPanelTab(tab);
  if (!entry) return false;
  const value = /** @type {Record<string, unknown> | null | undefined} */ (settings)?.[getPanelSettingKey(tab)];
  return typeof value === "boolean" ? value : entry.isOnByDefault;
};

// The tabs with an icon in the tab row.
/** @param {{ settings: unknown }} params */
export const getShownPanelTabs = ({ settings }) => PANEL_TABS.filter((t) => isPanelTabOn({ settings, tab: t.id }));

// The open tab, or null: closed, or its switch is off.
/** @param {{ panel: unknown, settings: unknown }} params @returns {PanelTab | null} */
export const getOpenPanelTab = ({ panel, settings }) => getShownPanelTabs({ settings }).find((t) => t.id === panel) ?? null;

// The open tab's id after a click on `tab`'s icon or panel:<tab>: the open one closes, another
// takes its place, one that is switched off changes nothing.
/** @param {{ panel: unknown, settings: unknown, tab: string | null }} params @returns {string | null} */
export const getNextPanel = ({ panel, settings, tab }) => {
  const open = getOpenPanelTab({ panel, settings })?.id ?? null;
  if (tab === null || !isPanelTabOn({ settings, tab })) return open;
  return open === tab ? null : tab;
};

// A tab's count in omnia.desk.panelCounts, 0 for anything that is not a count.
/** @param {{ counts: unknown, tab: string }} params */
export const getPanelCount = ({ counts, tab }) => {
  const n = /** @type {Record<string, unknown> | null | undefined} */ (counts)?.[tab];
  return typeof n === "number" && Number.isInteger(n) && n > 0 ? n : 0;
};

// The icon's tooltip and name: "GitHub", "GitHub, 7 need you".
/** @param {{ tab: PanelTab, count: number }} params */
export const getPanelTabLabel = ({ tab, count }) => (count > 0 ? `${tab.name}, ${count} ${count === 1 ? "needs" : "need"} you` : tab.name);
