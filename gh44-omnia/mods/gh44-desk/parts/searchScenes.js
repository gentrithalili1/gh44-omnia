// Render-check scenes of the sidebar's filters (slice 2.7), spread into parts/scenes.js. All on the
// demo world: the comp's three tabs with Omnia redesign shown and the Sections sidebar, then a typed
// name, filter chips, a name with nothing found, or the Filters dropdown.
import { openTeam } from "../model/tabs.js";
import { getStoreDefault } from "../store.js";
import { closeRowMenu } from "../io/rowActions.js";
import { writeSelection } from "../io/tree.js";
import { NO_SELECTION } from "../model/treeNav.js";
import { NO_SEARCH } from "../model/search.js";

/** @typedef {import("./scenes.js").SceneTools} SceneTools */
/** @typedef {import("../model/search.js").SearchState} SearchState */

/** @type {SearchState["tokens"]} */
const MANY = [
  { field: "status", op: "is", value: "needs" }, { field: "status", op: "is", value: "working" }, { field: "status", op: "is", value: "blocked" },
  { field: "space", op: "is", value: "omnia" }, { field: "space", op: "is", value: "theme" }, { field: "machine", op: "is", value: "local" },
];

// ask: the menu to open (io/search.js focusSearch); isFocused false opens none.
/** @param {SceneTools} tools @param {{ search?: SearchState, side?: string, isFocused?: boolean, ask?: { field?: string, isChip?: boolean } }} [opts] */
const base = ({ run, writeStore }, { search = NO_SEARCH, side = "sections", isFocused = true, ask = {} } = {}) => {
  closeRowMenu();
  writeStore({ name: "collapsed", value: false });
  run("layout.select", { stack: "side", child: "sidebar" });
  run("layout.resize", { id: "side", px: 272 });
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
  // The dropdown opens as after ⌘K.
  writeStore({ name: "searchAsk", value: isFocused ? { at: Date.now(), isSelect: false, ...ask } : null });
};

// "theme": Agents 3 (State tokens' team, found by its space), Terminals (theme-watch), Start "theme".
/** @param {SceneTools} tools */
const searchText = (tools) => base(tools, { isFocused: false, search: { query: "theme", tokens: [] } });

// is:needs is:blocked -space:theme: "2 agents match" with Save as view's place, two agents.
/** @param {SceneTools} tools */
const searchTokens = (tools) => base(tools, {
  isFocused: false,
  search: {
    query: "",
    tokens: [{ field: "status", op: "is", value: "needs" }, { field: "status", op: "is", value: "blocked" }, { field: "space", op: "not", value: "theme" }],
  },
});

// Merged: the same chips, no Save as view.
/** @param {SceneTools} tools */
const searchTokensMerged = (tools) => base(tools, {
  isFocused: false,
  side: "merged",
  search: { query: "", tokens: [{ field: "status", op: "is", value: "working" }, { field: "space", op: "is", value: "theme" }] },
});

// An unfinished token that matches nothing: "Nothing matches …", what is: takes, Start "…".
/** @param {SceneTools} tools */
const searchUnknown = (tools) => base(tools, { isFocused: false, search: { query: "is:sleeping", tokens: [] } });

// The Filters dropdown with nothing on: Name contains has the keyboard.
/** @param {SceneTools} tools */
const searchFilterMenu = (tools) => base(tools, {});

// Its Status section open, two picked.
/** @param {SceneTools} tools */
const searchFilterValues = (tools) => base(tools, { ask: { field: "status" }, search: { query: "", tokens: MANY.slice(0, 2) } });

// A chip's own list: Space.
/** @param {SceneTools} tools */
const searchFilterSpaces = (tools) => base(tools, { ask: { field: "space", isChip: true }, search: { query: "", tokens: MANY } });

// More chips than fit: the line fades at its right edge.
/** @param {SceneTools} tools */
const searchChips = (tools) => base(tools, { isFocused: false, search: { query: "", tokens: MANY } });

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
  "search-filter-spaces-light": searchFilterSpaces,
  "search-filter-values-light": searchFilterValues,
  "search-chips": searchChips,
  "search-chips-light": searchChips,
};
