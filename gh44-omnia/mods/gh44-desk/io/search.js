// The sidebar search's shared state (slice 2.7, F38 F39; desk.js addToken, openFilter, clearSearch):
// the typed text and the filter chips live in omnia.desk.search, so the tab row's ⌥↑ ⌥↓ step
// through the same rows the sidebar shows (model/sidebar.js getSidebarTree). ⌘K, the rail's search
// and a picked filter expand the sidebar and ask its field for the keyboard (omnia.desk.searchAsk;
// the sidebar focuses it, since only the part holding the field can). Thin: rules are model/rules.js.
import { checking } from "herdr";
import { readSearch, NO_SEARCH } from "../model/search.js";
import { addToken } from "../model/rules.js";
import { readStore, writeStore } from "./shared.js";
import { setCollapsed } from "./side.js";

/** @typedef {import("../model/search.js").SearchState} SearchState */
/** @typedef {import("../model/rules.js").Rule} Rule */

/** @returns {SearchState} */
export const readSearchState = () => readSearch(readStore("search"));

/** @param {SearchState} state */
export const writeSearchState = (state) => writeStore({ name: "search", value: { query: state.query, tokens: state.tokens } });

// esc, ↵ that opened a result, "Start '…' as new work" (desk.js clearSearchState).
export const clearSearch = () => writeSearchState(NO_SEARCH);

// ⌘K and the rail's search (desk.js mod+k, data-rail="search"): the sidebar expands and its field
// takes the keyboard, its text selected when isSelect.
/** @param {{ isSelect?: boolean }} [params] */
export const focusSearch = ({ isSelect = false } = {}) => {
  if (checking()) return;
  setCollapsed({ isCollapsed: false });
  writeStore({ name: "searchAsk", value: { at: Date.now(), isSelect } });
};

// A rule picked in the funnel's two-step picker becomes a chip (desk.js addToken): the sidebar
// expands and the field keeps the keyboard.
/** @param {Rule} rule */
export const addFilter = (rule) => {
  const state = readSearchState();
  writeSearchState({ query: state.query, tokens: addToken({ tokens: state.tokens, rule }) });
  focusSearch();
};
