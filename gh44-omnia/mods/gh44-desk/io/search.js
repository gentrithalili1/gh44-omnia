// The sidebar's filters, shared (slice 2.7, F38 F39): the typed name and the rules live in
// omnia.desk.search, so the tab row's ⌥↑ ⌥↓ step through the same rows the sidebar shows
// (model/sidebar.js getSidebarTree). ⌘K, the rail's search and New view from a filter expand the
// sidebar and ask it to open its Filters dropdown (omnia.desk.searchAsk; parts/sideFilters.js opens
// it, since only the part holding the field can give it the keyboard). Thin: rules are model/rules.js.
import { checking } from "herdr";
import { readSearch, isSearching, NO_SEARCH } from "../model/search.js";
import { withoutFilterFolds } from "../model/sidebar.js";
import { readStore, writeStore } from "./shared.js";
import { setCollapsed } from "./side.js";

/** @typedef {import("../model/search.js").SearchState} SearchState */

/** @returns {SearchState} */
export const readSearchState = () => readSearch(readStore("search"));

// With the last filter goes what was folded while it was on.
/** @param {SearchState} state */
export const writeSearchState = (state) => {
  writeStore({ name: "search", value: { query: state.query, tokens: state.tokens } });
  if (isSearching(state)) return;
  const fold = /** @type {Record<string, boolean>} */ (readStore("fold") ?? {});
  const kept = withoutFilterFolds(fold);
  if (kept !== fold) writeStore({ name: "fold", value: kept });
};

// Clear filters, ↵ that opened a result, "Start '…' as new work".
export const clearSearch = () => writeSearchState(NO_SEARCH);

// ⌘K and the rail's search: the sidebar expands and its Filters dropdown opens on Name contains, its
// text selected when isSelect. field: a filter's section opens instead; isChip: that filter's own chip.
/** @param {{ isSelect?: boolean, field?: string | null, isChip?: boolean }} [params] */
export const focusSearch = ({ isSelect = false, field = null, isChip = false } = {}) => {
  if (checking()) return;
  setCollapsed({ isCollapsed: false });
  writeStore({ name: "searchAsk", value: { at: Date.now(), isSelect, field, isChip } });
};
