// Pure, so tests/ can load it.
// Desk tabs (05 Q7, 03 §4.2): a tab is a team, stored in omnia.desk.tabs as
// { id, kind: "team" | "shell", root?, term?, focus?, layout, diff? }, the shown one's id in
// omnia.desk.active. Slice 1.2 opens a team's tab and puts a member on its stage; slice 1.3 adds
// closing, reordering and the tab row's info; slice 3.6 opens plain terminals as shell tabs.
import { STATE_RANK } from "./states.js";

// Round 7 removed Grid: a tab stored on it shows the default (getLiveTabs).
export const TAB_LAYOUTS = ["stage", "focus"];
export const DEFAULT_LAYOUT = "stage";

/**
 * @typedef {{ id: string, kind: "team" | "shell", root?: string, term?: string, focus?: string | null, layout: string, prevLayout?: string, diff?: unknown }} DeskTab
 * @typedef {{ tabs: DeskTab[], active: string | null }} TabState
 */

// A team tab's id: one tab per team root.
/** @param {string} root */
export const getTeamTabId = (root) => `team:${root}`;

// A shell tab's id: one tab per plain terminal (slice 3.6).
/** @param {string} term */
export const getShellTabId = (term) => `shell:${term}`;
// A shell tab shows its terminal alone (desk.js renderCanvas: data-layout "focus"); it has no layouts to pick.
export const SHELL_LAYOUT = "focus";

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

// Open a plain terminal's shell tab, or show it when it is open (desk.js openShell): a new one goes
// right after the active tab, as a team's does.
/** @param {TabState & { term: string }} params @returns {TabState} */
export const openShell = ({ tabs, active, term }) => {
  const id = getShellTabId(term);
  if (tabs.some((t) => t.id === id)) return { tabs, active: id };
  /** @type {DeskTab} */
  const tab = { id, kind: "shell", term, layout: SHELL_LAYOUT };
  const at = tabs.findIndex((t) => t.id === active);
  return { tabs: at < 0 ? [...tabs, tab] : [...tabs.slice(0, at + 1), tab, ...tabs.slice(at + 1)], active: id };
};

// The shown shell tab's terminal, else null.
/** @param {TabState} state @returns {string | null} */
export const getShellTerm = (state) => {
  const tab = getActiveTab(state);
  return tab?.kind === "shell" ? tab.term ?? null : null;
};

// Close a tab (desk.js closeTab). When it was the shown one, its right neighbour shows, else its
// left one. `closed` keeps what Undo needs to put it back where it was.
/** @param {TabState & { id: string }} params @returns {TabState & { closed: { tab: DeskTab, index: number } | null }} */
export const closeTab = ({ tabs, active, id }) => {
  const index = tabs.findIndex((t) => t.id === id);
  if (index < 0) return { tabs, active, closed: null };
  const rest = [...tabs.slice(0, index), ...tabs.slice(index + 1)];
  const next = active === id ? (rest[index] ?? rest[index - 1] ?? null)?.id ?? null : active;
  return { tabs: rest, active: next, closed: { tab: tabs[index], index } };
};

// Undo a close: the tab goes back at its old place (or the end) and shows.
/** @param {TabState & { tab: DeskTab, index: number }} params @returns {TabState} */
export const restoreTab = ({ tabs, active: _active, tab, index }) => {
  if (tabs.some((t) => t.id === tab.id)) return { tabs, active: tab.id };
  const at = Math.max(0, Math.min(index, tabs.length));
  return { tabs: [...tabs.slice(0, at), tab, ...tabs.slice(at)], active: tab.id };
};

// Move a tab to `index` in the new order (drag to reorder, slice 2.9). Unknown ids change nothing.
/** @param {{ tabs: DeskTab[], id: string, index: number }} params @returns {DeskTab[]} */
export const reorderTab = ({ tabs, id, index }) => {
  const from = tabs.findIndex((t) => t.id === id);
  if (from < 0) return tabs;
  const rest = [...tabs.slice(0, from), ...tabs.slice(from + 1)];
  const at = Math.max(0, Math.min(index, rest.length));
  return [...rest.slice(0, at), tabs[from], ...rest.slice(at)];
};

// A team tab's layout (Stage, Focus); the one it leaves is kept for ⤢ (desk.js setLayout).
/** @param {{ tabs: DeskTab[], id: string, layout: string }} params @returns {DeskTab[]} */
export const setTabLayout = ({ tabs, id, layout }) => {
  if (!TAB_LAYOUTS.includes(layout)) throw new Error(`unknown tab layout: ${layout}`);
  return tabs.map((t) => (t.id === id && t.kind === "team" ? { ...t, prevLayout: t.layout, layout } : t));
};

// The tab ⌘n shows: n counts from 1.
/** @param {{ tabs: DeskTab[], n: number }} params */
export const getTabAt = ({ tabs, n }) => tabs[n - 1] ?? null;

/**
 * @typedef {{ id: string, root: string, name: string, state: string }} TabMember
 */

// The tabs that still hold something: a team tab whose root is no longer a team root (closed, or
// moved under a lead) drops out, a stage member that left the team falls back to the root, and
// when the shown tab dropped out its right neighbour shows, else its left one. Shell tabs stay
// while their terminal lives (terminalIds null: not known, keep them). A team tab on a layout Desk
// no longer has (Grid, before round 7) shows the default. Read-only: the stored tabs
// stay as they were, so a world that is still loading takes nothing away.
/** @param {TabState & { members: TabMember[], terminalIds?: string[] | null }} params @returns {TabState} */
export const getLiveTabs = ({ tabs, active, members, terminalIds = null }) => {
  const roots = new Set(members.filter((m) => m.root === m.id).map((m) => m.id));
  const rootOf = new Map(members.map((m) => [m.id, m.root]));
  const terminalSet = terminalIds ? new Set(terminalIds) : null;
  /** @param {DeskTab} t */
  const isLive = (t) => (t.kind === "team" ? roots.has(t.root ?? "") : !terminalSet || terminalSet.has(t.term ?? ""));
  /** @param {DeskTab} t @returns {DeskTab} */
  const withKnownLayout = (t) => (t.kind === "team" && !TAB_LAYOUTS.includes(t.layout) ? { ...t, layout: DEFAULT_LAYOUT } : t);
  const live = tabs.filter(isLive).map(withKnownLayout).map((t) => (t.kind === "team" && rootOf.get(t.focus ?? "") !== t.root ? { ...t, focus: t.root } : t));
  if (live.some((t) => t.id === active)) return { tabs: live, active };
  const at = tabs.findIndex((t) => t.id === active);
  if (at < 0) return { tabs: live, active: null };
  const right = tabs.slice(at + 1).find(isLive);
  const left = tabs.slice(0, at).reverse().find(isLive);
  return { tabs: live, active: (right ?? left)?.id ?? null };
};

// What a tab shows (desk.js tabInfo): the worst glyph of its team, the lead's name, and the member
// count when the team has more than one. A shell tab shows its terminal's name.
/**
 * @param {{ tab: DeskTab, members: TabMember[], terminals?: { address: string, name?: string | null }[] }} params
 * @returns {{ kind: "team" | "shell", title: string, state: string | null, count: number | null }}
 */
export const getTabInfo = ({ tab, members, terminals = [] }) => {
  if (tab.kind === "shell") {
    const t = terminals.find((x) => x.address === tab.term);
    return { kind: "shell", title: t?.name || "terminal", state: null, count: null };
  }
  const team = members.filter((m) => m.root === tab.root);
  const root = team.find((m) => m.id === tab.root);
  const worst = team.reduce((/** @type {TabMember | null} */ w, m) => (!w || STATE_RANK[m.state] < STATE_RANK[w.state] ? m : w), null);
  return { kind: "team", title: root?.name ?? "closed", state: worst?.state ?? null, count: team.length > 1 ? team.length : null };
};
