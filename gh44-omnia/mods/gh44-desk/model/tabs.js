// Pure, so tests/ can load it.
// Desk tabs (05 Q7, 03 §4.2): a tab is a team, stored in omnia.desk.tabs as
// { id, kind: "team" | "shell", root?, term?, focus?, layout, diff? }, the shown one's id in
// omnia.desk.active. Slice 1.2 opens a team's tab and puts a member on its stage; slice 1.3 adds
// closing, reordering and the tab row's info.

export const TAB_LAYOUTS = ["stage", "grid", "focus"];
export const DEFAULT_LAYOUT = "stage";

/**
 * @typedef {{ id: string, kind: "team" | "shell", root?: string, term?: string, focus?: string | null, layout: string, diff?: unknown }} DeskTab
 * @typedef {{ tabs: DeskTab[], active: string | null }} TabState
 */

// A team tab's id: one tab per team root.
/** @param {string} root */
export const getTeamTabId = (root) => `team:${root}`;

/** @param {TabState} state @returns {DeskTab | null} */
export const getActiveTab = ({ tabs, active }) => tabs.find((t) => t.id === active) ?? null;

// The member on the stage: the active team tab's focus, else its root.
/** @param {TabState} state @returns {string | null} */
export const getStageMember = (state) => {
  const tab = getActiveTab(state);
  if (!tab || tab.kind !== "team") return null;
  return tab.focus ?? tab.root ?? null;
};

// Open a team's tab, or show it when it is open, with `focus` on its stage (desk.js openAgent).
// A new tab goes right after the active one, so it opens next to what you were looking at.
/** @param {TabState & { root: string, focus?: string | null, layout?: string }} params @returns {TabState} */
export const openTeam = ({ tabs, active, root, focus = null, layout = DEFAULT_LAYOUT }) => {
  const id = getTeamTabId(root);
  const stage = focus ?? root;
  if (tabs.some((t) => t.id === id)) {
    return { tabs: tabs.map((t) => (t.id === id ? { ...t, focus: stage } : t)), active: id };
  }
  /** @type {DeskTab} */
  const tab = { id, kind: "team", root, focus: stage, layout: TAB_LAYOUTS.includes(layout) ? layout : DEFAULT_LAYOUT };
  const at = tabs.findIndex((t) => t.id === active);
  return { tabs: at < 0 ? [...tabs, tab] : [...tabs.slice(0, at + 1), tab, ...tabs.slice(at + 1)], active: id };
};
