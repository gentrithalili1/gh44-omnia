// Render-check scenes of the sidebar search (slice 2.7), spread into parts/scenes.js. All on the
// demo world: the comp's three tabs with Omnia redesign shown and the Sections sidebar, then a typed
// search, filter chips, a search with nothing found, or the funnel's picker.
import { openTeam } from "../model/tabs.js";
import { getStoreDefault } from "../store.js";
import { closeRowMenu, openRowMenu } from "../io/rowActions.js";
import { writeSelection } from "../io/tree.js";
import { NO_SELECTION } from "../model/treeNav.js";
import { NO_SEARCH } from "../model/search.js";

/** @typedef {import("./scenes.js").SceneTools} SceneTools */
/** @typedef {import("../model/search.js").SearchState} SearchState */

// Where the funnel's picker opens, in window px of the scratch window (1280 × 820 at zoom 0.8889):
// 4px under the funnel, left edges lined up (desk.js rulePicker at #filterBtn).
const FILTER_SPOT = { x: 211, y: 66 };

/** @param {SceneTools} tools @param {{ search?: SearchState, side?: string, isFocused?: boolean }} [opts] */
const base = ({ run, writeStore }, { search = NO_SEARCH, side = "sections", isFocused = true } = {}) => {
  closeRowMenu();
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
  writeStore({ name: "side", value: side });
  writeStore({ name: "lens", value: "spaces" });
  writeStore({ name: "seenDemo", value: null });
  writeStore({ name: "menuDemo", value: {} });
  writeStore({ name: "renaming", value: null });
  writeSelection(NO_SELECTION);
  writeStore({ name: "search", value: search });
  // The field takes the keyboard as after ⌘K: its focus line shows, ⌘K hides.
  writeStore({ name: "searchAsk", value: isFocused ? { at: Date.now(), isSelect: false } : null });
};

// "theme": Agents 3 (State tokens' team, found by its space), Terminals (theme-watch), Start "theme".
/** @param {SceneTools} tools */
const searchText = (tools) => base(tools, { search: { query: "theme", tokens: [] } });

// is:needs is:blocked -space:theme: "2 agents match" with Save as view's place, two agents.
/** @param {SceneTools} tools */
const searchTokens = (tools) => base(tools, {
  search: {
    query: "",
    tokens: [{ field: "status", op: "is", value: "needs" }, { field: "status", op: "is", value: "blocked" }, { field: "space", op: "not", value: "theme" }],
  },
});

// Merged: the same chips, no Save as view.
/** @param {SceneTools} tools */
const searchTokensMerged = (tools) => base(tools, {
  side: "merged",
  search: { query: "", tokens: [{ field: "status", op: "is", value: "working" }, { field: "space", op: "is", value: "theme" }] },
});

// An unfinished token that matches nothing: "Nothing matches …", what is: takes, Start "…".
/** @param {SceneTools} tools */
const searchUnknown = (tools) => base(tools, { search: { query: "is:sleeping", tokens: [] } });

// The funnel's first step (Filter by: Status, Space, Lead, Machine), the field idle.
/** @param {SceneTools} tools */
const searchFilterMenu = (tools) => {
  base(tools, { isFocused: false });
  openRowMenu({ menuKey: "filter:pick", spot: FILTER_SPOT });
};

// Its second step for Status: glyphs, the not-seen dot, the tokens as hints.
/** @param {SceneTools} tools */
const searchFilterValues = (tools) => {
  base(tools, { isFocused: false });
  openRowMenu({ menuKey: "filter:status", spot: FILTER_SPOT });
};

// Its second step for Space: the spaces' color dots.
/** @param {SceneTools} tools */
const searchFilterSpaces = (tools) => {
  base(tools, { isFocused: false });
  openRowMenu({ menuKey: "filter:space", spot: FILTER_SPOT });
};

/** @type {Record<string, (tools: SceneTools) => void>} */
export const SEARCH_SCENES = {
  "search-text": searchText,
  "search-text-light": searchText,
  "search-tokens": searchTokens,
  "search-tokens-light": searchTokens,
  "search-tokens-merged": searchTokensMerged,
  "search-unknown": searchUnknown,
  "search-filter-menu": searchFilterMenu,
  "search-filter-values": searchFilterValues,
  "search-filter-spaces": searchFilterSpaces,
};
