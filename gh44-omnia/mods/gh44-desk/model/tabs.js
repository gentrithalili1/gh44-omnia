// Pure, so tests/ can load it.
// Desk tabs (05 Q7, 03 §4.2): a tab is a team, stored in omnia.desk.tabs as
// { id, kind: "team" | "shell", root?, term?, focus? }, the shown one's id in
// omnia.desk.active. Slice 1.2 opens a team's tab and puts a member on its stage; slice 1.3 adds
// closing, reordering and the tab row's info; slice 3.6 opens plain terminals as shell tabs.
import { STATE_RANK } from "./states.js";

// Round 8: one team layout (the lead on top, its sub agents in a row under it; a full-screen pane
// is Herdr's zoom). Tabs stored with a `layout` (Stage, Focus, Grid) keep it unread.

/**
 * @typedef {{ id: string, kind: "team" | "shell", root?: string, term?: string, focus?: string | null }} DeskTab
 * @typedef {{ tabs: DeskTab[], active: string | null }} TabState
 */

// A team tab's id: one tab per team root.
/** @param {string} root */
export const getTeamTabId = (root) => `team:${root}`;

// A shell tab's id: one tab per plain terminal (slice 3.6).
/** @param {string} term */
export const getShellTabId = (term) => `shell:${term}`;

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
// A new tab goes at the end of the row, beside the +.
/** @param {TabState & { root: string, focus?: string | null }} params @returns {TabState} */
export const openTeam = ({ tabs, root, focus = null }) => {
  const id = getTeamTabId(root);
  const stage = focus ?? root;
  if (tabs.some((t) => t.id === id)) {
    return { tabs: tabs.map((t) => (t.id === id ? { ...t, focus: stage } : t)), active: id };
  }
  /** @type {DeskTab} */
  const tab = { id, kind: "team", root, focus: stage };
  return { tabs: [...tabs, tab], active: id };
};

// Open a plain terminal's shell tab, or show it when it is open (desk.js openShell): a new one goes
// at the end, as a team's does.
/** @param {TabState & { term: string }} params @returns {TabState} */
export const openShell = ({ tabs, term }) => {
  const id = getShellTabId(term);
  if (tabs.some((t) => t.id === id)) return { tabs, active: id };
  /** @type {DeskTab} */
  const tab = { id, kind: "shell", term };
  return { tabs: [...tabs, tab], active: id };
};

// The shown shell tab's terminal, else null.
/** @param {TabState} state @returns {string | null} */
export const getShellTerm = (state) => {
  const tab = getActiveTab(state);
  return tab?.kind === "shell" ? tab.term ?? null : null;
};

// The space a tab sits in: its team root's, or its terminal's. null when neither is known.
/**
 * @param {{ tab: DeskTab, members: { id: string, space: string | null }[], terminals: { id: string, space: string | null }[] }} params
 * @returns {string | null}
 */
export const getTabSpace = ({ tab, members, terminals }) => {
  const list = tab.kind === "team" ? members : terminals;
  const id = tab.kind === "team" ? tab.root : tab.term;
  return list.find((x) => x.id === id)?.space ?? null;
};

// The tabs the row draws and ⌘n counts, as stock Herdr: only the shown space's. That is the shown
// tab's space, else the one Herdr shows (`fallback`). The shown tab always stays in the row. The
// store keeps every space's tabs, so never write this list back.
/** @param {TabState & { spaceOf: (tab: DeskTab) => string | null, fallback: string | null }} params @returns {DeskTab[]} */
export const getSpaceTabs = ({ tabs, active, spaceOf, fallback }) => {
  const shown = getActiveTab({ tabs, active });
  const space = (shown ? spaceOf(shown) : null) ?? fallback;
  return tabs.filter((t) => t.id === active || (space !== null && spaceOf(t) === space));
};

// Close a tab (desk.js closeTab). When it was the shown one, its right neighbour in its space shows,
// else its left one there; its space's last tab gives way to a neighbour of another space.
// `closed` keeps what Undo needs to put it back where it was.
/** @param {TabState & { id: string, spaceOf?: (tab: DeskTab) => string | null }} params @returns {TabState & { closed: { tab: DeskTab, index: number } | null }} */
export const closeTab = ({ tabs, active, id, spaceOf = () => null }) => {
  const index = tabs.findIndex((t) => t.id === id);
  if (index < 0) return { tabs, active, closed: null };
  const rest = [...tabs.slice(0, index), ...tabs.slice(index + 1)];
  const space = spaceOf(tabs[index]);
  /** @param {DeskTab} t */
  const isNear = (t) => spaceOf(t) === space;
  const neighbour = rest.slice(index).find(isNear) ?? rest.slice(0, index).reverse().find(isNear) ?? rest[index] ?? rest[index - 1] ?? null;
  const next = active === id ? neighbour?.id ?? null : active;
  return { tabs: rest, active: next, closed: { tab: tabs[index], index } };
};

// A confirmed Close ends agents or terminals (`gone`): the tabs of teams whose lead ends, and shell
// tabs whose terminal ends, go at once, each as closeTab would close it, so the shown tab's
// neighbour shows before Herdr ends the panes. A shown member that ends gives the stage to its lead.
/** @param {TabState & { gone: string[], spaceOf?: (tab: DeskTab) => string | null }} params @returns {TabState} */
export const dropEndedTabs = ({ tabs, active, gone, spaceOf }) => {
  const ended = new Set(gone);
  /** @param {DeskTab} t */
  const isEnded = (t) => ended.has((t.kind === "team" ? t.root : t.term) ?? "");
  /** @type {TabState} */
  let state = { tabs, active };
  for (const tab of tabs.filter(isEnded)) {
    const next = closeTab({ ...state, id: tab.id, spaceOf });
    state = { tabs: next.tabs, active: next.active };
  }
  return { tabs: state.tabs.map((t) => (t.kind === "team" && ended.has(t.focus ?? "") ? { ...t, focus: t.root } : t)), active: state.active };
};

// Holding a tab's × this long ends what it shows, instead of only closing the tab.
export const TAB_HOLD_MS = 300;

// The ×'s tooltip: what a click does, and what a hold ends.
/** @param {{ kind: "team" | "shell", title: string, count: number | null }} info */
export const getTabCloseTip = ({ kind, title, count }) => {
  const ends = kind === "shell" ? "the terminal" : count === null ? "the agent" : `all ${count} agents`;
  return `Close tab ${title} (hold to end ${ends})`;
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

// The tab ⌘n shows: n counts from 1.
/** @param {{ tabs: DeskTab[], n: number }} params */
export const getTabAt = ({ tabs, n }) => tabs[n - 1] ?? null;

/**
 * @typedef {{ id: string, root: string, name: string, state: string, logo?: import("./logos.js").DeskLogo }} TabMember
 */

// The tabs that still hold something: a team tab whose root is no longer a team root (closed, or
// moved under a lead) drops out, a stage member that left the team falls back to the root, and
// when the shown tab dropped out its right neighbour shows, else its left one. Shell tabs stay
// while their terminal lives (terminalIds null: not known, keep them). Round 8 item 4: a shell tab
// whose terminal is an agent now (Desk followed it while its program was starting, before it
// reported as an agent) is that agent's team tab, or goes when its team has one already, so no
// tab named "terminal" that shows nothing of its own stays behind. Read-only: the stored tabs
// stay as they were, so a world that is still loading takes nothing away.
/** @param {TabState & { members: TabMember[], terminalIds?: string[] | null }} params @returns {TabState} */
export const getLiveTabs = ({ tabs: stored, active: storedActive, members, terminalIds = null }) => {
  const roots = new Set(members.filter((m) => m.root === m.id).map((m) => m.id));
  const rootOf = new Map(members.map((m) => [m.id, m.root]));
  const terminalSet = terminalIds ? new Set(terminalIds) : null;
  /** @param {DeskTab} t @returns {DeskTab} */
  const asTeam = (t) => {
    const root = t.kind === "shell" ? rootOf.get(t.term ?? "") : undefined;
    return root === undefined ? t : { id: getTeamTabId(root), kind: "team", root, focus: t.term ?? root };
  };
  const named = stored.map(asTeam);
  const tabs = named.filter((t, i) => named.findIndex((u) => u.id === t.id) === i);
  const active = storedActive === null ? null : named[stored.findIndex((t) => t.id === storedActive)]?.id ?? storedActive;
  /** @param {DeskTab} t */
  const isLive = (t) => (t.kind === "team" ? roots.has(t.root ?? "") : !terminalSet || terminalSet.has(t.term ?? ""));
  const live = tabs.filter(isLive).map((t) => (t.kind === "team" && rootOf.get(t.focus ?? "") !== t.root ? { ...t, focus: t.root } : t));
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
 * @returns {{ kind: "team" | "shell", title: string, state: string | null, count: number | null, logo?: import("./logos.js").DeskLogo }}
 */
export const getTabInfo = ({ tab, members, terminals = [] }) => {
  if (tab.kind === "shell") {
    const t = terminals.find((x) => x.address === tab.term);
    return { kind: "shell", title: t?.name || "terminal", state: null, count: null };
  }
  const team = members.filter((m) => m.root === tab.root);
  const root = team.find((m) => m.id === tab.root);
  const worst = team.reduce((/** @type {TabMember | null} */ w, m) => (!w || STATE_RANK[m.state] < STATE_RANK[w.state] ? m : w), null);
  return { kind: "team", title: root?.name ?? "closed", state: worst?.state ?? null, count: team.length > 1 ? team.length : null, ...(root?.logo ? { logo: root.logo } : {}) };
};
