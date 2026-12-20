// Render-check scenes of the faster views (slice 2.10, 04 V2 V3 V4), spread into parts/scenes.js.
// All on the demo world: the comp's three tabs with Omnia redesign shown and the Sections sidebar,
// then a filtered search with Save as view, the view it makes being named, a quick view with its
// Keep / Discard bar, a row dragged onto the Agents header, and the view that drop makes.
import { openTeam } from "../model/tabs.js";
import { getStoreDefault } from "../store.js";
import { closeRowMenu } from "../io/rowActions.js";
import { writeSelection } from "../io/tree.js";
import { NO_SELECTION } from "../model/treeNav.js";
import { NO_SEARCH } from "../model/search.js";
import { closeViewEditor, saveSearchAsView, openQuickView, keepQuickView } from "../io/views.js";
import { runDrop } from "../io/drop.js";
import { readStore } from "../io/shared.js";

/** @typedef {import("./scenes.js").SceneTools} SceneTools */
/** @typedef {import("../model/search.js").SearchState} SearchState */

// The comp's V2 example: needs you or blocked, not in gh44-theme.
const NEEDS_NOT_THEME = {
  query: "",
  tokens: [
    { field: /** @type {const} */ ("status"), op: /** @type {const} */ ("is"), value: "needs" },
    { field: /** @type {const} */ ("status"), op: /** @type {const} */ ("is"), value: "blocked" },
    { field: /** @type {const} */ ("space"), op: /** @type {const} */ ("not"), value: "theme" },
  ],
};

// The name field as a scene shows it: drawn, not focused (parts/sidebar.js syncViewName).
/** @param {SceneTools} tools */
const holdNaming = ({ writeStore }) => {
  const naming = /** @type {{ id: string, at: number } | null} */ (readStore("namingView"));
  if (naming) writeStore({ name: "namingView", value: { ...naming, isScene: true } });
};

/** @param {SceneTools} tools @param {{ search?: SearchState, lens?: string, drag?: Record<string, unknown> | null }} [opts] */
const base = ({ run, writeStore }, { search = NO_SEARCH, lens = "spaces", drag = null } = {}) => {
  closeRowMenu();
  closeViewEditor();
  writeStore({ name: "collapsed", value: false });
  writeStore({ name: "right", value: "overview" });
  run("layout.select", { stack: "side", child: "sidebar" });
  run("layout.resize", { id: "side", px: 272 });
  run("layout.show", { id: "right" });
  run("layout.select", { stack: "stage-body", child: "term" });
  const state = ["t41", "t51", "t61"].reduce((s, root) => openTeam({ ...s, root }), { tabs: /** @type {any[]} */ ([]), active: null });
  writeStore({ name: "fold", value: getStoreDefault("fold") });
  writeStore({ name: "tabs", value: state.tabs });
  writeStore({ name: "active", value: "team:t41" });
  writeStore({ name: "toasts", value: [] });
  writeStore({ name: "side", value: "sections" });
  writeStore({ name: "seenDemo", value: null });
  writeStore({ name: "menuDemo", value: {} });
  writeStore({ name: "renaming", value: null });
  writeStore({ name: "searchAsk", value: null });
  writeSelection(NO_SELECTION);
  writeStore({ name: "viewsDemo", value: { views: null, member: {} } });
  writeStore({ name: "dropDemo", value: getStoreDefault("dropDemo") });
  writeStore({ name: "quick", value: null });
  writeStore({ name: "namingView", value: null });
  writeStore({ name: "search", value: search });
  writeStore({ name: "lens", value: lens });
  writeStore({ name: "drag", value: drag ? { kind: "agent", isScene: true, at: Date.now(), ...drag } : null });
};

// V2: is:needs is:blocked -space:theme, "2 agents match" and Save as view.
/** @param {SceneTools} tools */
const saveAsView = (tools) => base(tools, { search: NEEDS_NOT_THEME });

// Save as view clicked: the search is gone, the new view shows, its name is a field in the Agents
// header, the toast has Undo.
/** @param {SceneTools} tools */
const saveAsViewNamed = (tools) => {
  base(tools, { search: NEEDS_NOT_THEME });
  saveSearchAsView();
  holdNaming(tools);
};

// V3: Quick view of Omnia redesign's team, the dashed bar with Discard and Keep, its rows without a head.
/** @param {SceneTools} tools */
const quickView = (tools) => {
  base(tools);
  openQuickView({ scope: "team", id: "t41" });
};

// Quick view of the gh44-omnia space: both its teams.
/** @param {SceneTools} tools */
const quickViewSpace = (tools) => {
  base(tools);
  openQuickView({ scope: "space", id: "omnia" });
};

// Keep: the bar goes, the view is saved (⌥4 after This week), the toast says so.
/** @param {SceneTools} tools */
const quickViewKept = (tools) => {
  base(tools);
  openQuickView({ scope: "team", id: "t41" });
  keepQuickView();
};

// V4: fix new-agent focus dragged onto the Agents header: "+ New view" lit, the hint names the view.
/** @param {SceneTools} tools */
const dragNewView = (tools) => base(tools, { drag: { id: "t46", over: "sec-agents", x: 120, y: 62 } });

// The same drag, still over the list: the dashed "+ New view" waits on the header.
/** @param {SceneTools} tools */
const dragNewViewWaiting = (tools) => base(tools, { drag: { id: "t43", over: "ag-t46", x: 140, y: 230 } });

// The drop ran: a view named after Omnia redesign, its team in it, the name field, the toast.
/** @param {SceneTools} tools */
const newViewDrop = (tools) => {
  base(tools);
  void runDrop({ action: { kind: "newView", id: "t43" } }).then(() => holdNaming(tools));
};

/** @type {Record<string, (tools: SceneTools) => void>} */
export const VIEW_FAST_SCENES = {
  "save-as-view": saveAsView,
  "save-as-view-light": saveAsView,
  "save-as-view-named": saveAsViewNamed,
  "quick-view": quickView,
  "quick-view-light": quickView,
  "quick-view-space": quickViewSpace,
  "quick-view-kept": quickViewKept,
  "drag-newview": dragNewView,
  "drag-newview-light": dragNewView,
  "drag-newview-waiting": dragNewViewWaiting,
  "newview-drop": newViewDrop,
};
