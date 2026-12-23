// Pure, so tests/ can load it.
// The sidebar as a keyboard tree (04 ★4, desk.js treeKey) and its multi-select (★5, desk.js
// selectRow, renderSelBar, selAction). The tree walks the flat row list of model/sidebar.js: every
// row a person can act on is an item (section, machine and group heads, spaces, worktrees, agents,
// terminals, closed rows); empty hints are not. One Tab stop: the keyboard's item is a row key.
import { isMerged, BUILT_IN_LENSES } from "./sidebar.js";
import { parseMenuKey } from "./menus.js";

/** @typedef {import("./sidebar.js").SidebarRow} SidebarRow */

// The row kinds the keyboard lands on (desk.js TREE_ITEMS: .sec-t, .grp-h, .row, .closed-row,
// .start-row). Search's "n agents match" and its Agents and Terminals heads are not buttons.
const TREE_KINDS = ["section", "machine", "space", "worktree", "group", "stateGroup", "agent", "terminal", "closed", "start", "viewSection", "rest"];
// Heads a ← climbs to (desk.js: ".grp-h, .sec-t").
const HEAD_KINDS = ["section", "machine", "group", "stateGroup", "viewSection"];
// Type-ahead forgets what was typed after this long (desk.js typeTimer).
export const TYPE_AHEAD_MS = 700;
// The selection bar and menu show from this many selected rows (desk.js renderSelBar).
const SEL_BAR_MIN = 2;
// The rows a ⌘-click or ⇧-click selects.
const SELECTABLE_KINDS = ["agent", "terminal"];
const ID_SEP = ",";

// Copy from comps/b/desk.js, verbatim.
export const TREE_COPY = {
  /** @param {number} n */
  selected: (n) => `${n} selected`,
  move: "Move",
  pin: "Pin",
  close: "Close",
  clear: "Clear selection",
  clearTip: "Clear  esc",
  noView: "Make a custom view first.",
  noSections: "Teams move between sections in a custom view. Pick one with ⌥4.",
  treeLabel: "Agents and terminals",
};

/** @param {SidebarRow} r */
const isItem = (r) => TREE_KINDS.includes(r.kind);

/** @param {SidebarRow[]} rows @returns {SidebarRow[]} */
export const getTreeItems = (rows) => rows.filter(isItem);

// The name type-ahead matches (desk.js: the row's .name, .g-name or first span), lower case.
/** @param {SidebarRow} r @returns {string} */
export const getRowName = (r) => {
  switch (r.kind) {
    case "section":
      return r.title.toLowerCase();
    case "agent":
      return r.label.toLowerCase();
    case "worktree":
      return r.branch.toLowerCase();
    case "machine":
    case "space":
    case "group":
    case "stateGroup":
    case "terminal":
    case "closed":
    case "viewSection":
      return r.name.toLowerCase();
    case "start":
    case "rest":
      return r.text.toLowerCase();
    case "empty":
    case "resultHead":
    case "resultGroup":
    case "quickBar":
      return "";
    default:
      throw new Error(`unknown sidebar row ${JSON.stringify(r)}`);
  }
};

// The fold a row's ← and → work on: a section, machine, group or status head, a lead with its
// team, a space with its worktrees. Null for a row that folds nothing.
/** @param {SidebarRow} r @returns {string | null} */
export const getRowFoldKey = (r) => ("foldKey" in r && typeof r.foldKey === "string" && r.foldKey ? r.foldKey : null);

/** @param {SidebarRow} r */
const isRowOpen = (r) => ("isOpen" in r ? Boolean(r.isOpen) : false);

// Where the keyboard is: the stop kept from last time if its row still shows, else the stage
// member's row, else the shell tab's terminal, else the first item (desk.js renderTree).
/** @param {{ rows: SidebarRow[], stop: string | null }} params @returns {string | null} */
export const getTreeStop = ({ rows, stop }) => {
  const items = getTreeItems(rows);
  if (stop && items.some((r) => r.key === stop)) return stop;
  const current = items.find((r) => (r.kind === "agent" || r.kind === "terminal") && r.isCurrent);
  return (current ?? items[0])?.key ?? null;
};

// ↑ ↓ Home End (desk.js treeKey): the item above or below, the first or the last. Null at an end:
// the keyboard stays where it is.
/** @param {{ rows: SidebarRow[], key: string | null, step: "next" | "prev" | "home" | "end" }} params @returns {string | null} */
export const stepTree = ({ rows, key, step }) => {
  const items = getTreeItems(rows);
  if (items.length === 0) return null;
  const at = items.findIndex((r) => r.key === key);
  switch (step) {
    case "home":
      return items[0].key;
    case "end":
      return items[items.length - 1].key;
    case "next":
      return at < 0 ? items[0].key : items[at + 1]?.key ?? null;
    case "prev":
      return at < 0 ? items[items.length - 1].key : items[at - 1]?.key ?? null;
    default:
      throw new Error(`unknown tree step ${step}`);
  }
};

/**
 * What ← or → does.
 * @typedef {{ kind: "fold", foldKey: string } | { kind: "unfold", foldKey: string } | { kind: "go", key: string } | { kind: "none" }} TreeMove
 */

// → (desk.js): a folded row unfolds; otherwise the keyboard goes one item down.
/** @param {{ rows: SidebarRow[], key: string | null }} params @returns {TreeMove} */
export const getRightMove = ({ rows, key }) => {
  const row = getTreeItems(rows).find((r) => r.key === key);
  if (!row) return { kind: "none" };
  const foldKey = getRowFoldKey(row);
  if (foldKey && !isRowOpen(row)) return { kind: "unfold", foldKey };
  const next = stepTree({ rows, key, step: "next" });
  return next ? { kind: "go", key: next } : { kind: "none" };
};

// ← (desk.js): an open row folds; a child goes to its lead's row (the nearest above, else any);
// a worktree to its space; anything else to the head above it.
/** @param {{ rows: SidebarRow[], key: string | null }} params @returns {TreeMove} */
export const getLeftMove = ({ rows, key }) => {
  const items = getTreeItems(rows);
  const at = items.findIndex((r) => r.key === key);
  if (at < 0) return { kind: "none" };
  const row = items[at];
  const foldKey = getRowFoldKey(row);
  if (foldKey && isRowOpen(row)) return { kind: "fold", foldKey };
  const above = items.slice(0, at).reverse();
  if (row.kind === "agent" && row.lead) {
    const lead = row.lead;
    const parent = above.find((r) => r.kind === "agent" && r.id === lead) ?? items.find((r) => r.kind === "agent" && r.id === lead);
    if (parent) return { kind: "go", key: parent.key };
  }
  if (row.kind === "worktree") {
    const space = above.find((r) => r.kind === "space" && r.space === row.space);
    if (space) return { kind: "go", key: space.key };
  }
  // A nested section climbs to the section it sits in (slice 2.8).
  if (row.kind === "viewSection" && row.depth > 0) {
    const parent = above.find((r) => r.kind === "viewSection" && r.depth < row.depth);
    if (parent) return { kind: "go", key: parent.key };
  }
  const head = above.find((r) => HEAD_KINDS.includes(r.kind));
  return head ? { kind: "go", key: head.key } : { kind: "none" };
};

// Type-ahead (desk.js): the next item whose name starts with what was typed, from the item after
// the keyboard's for one letter, from the keyboard's own for more (so "cl" stays on "clean-view"),
// wrapping around. Null when none does.
/** @param {{ rows: SidebarRow[], key: string | null, buffer: string }} params @returns {string | null} */
export const getTypeAheadKey = ({ rows, key, buffer }) => {
  const items = getTreeItems(rows);
  const typed = buffer.toLowerCase();
  if (items.length === 0 || !typed) return null;
  const at = Math.max(0, items.findIndex((r) => r.key === key));
  const start = typed.length > 1 ? at : at + 1;
  for (let k = 0; k < items.length; k += 1) {
    const r = items[(start + k) % items.length];
    if (getRowName(r).startsWith(typed)) return r.key;
  }
  return null;
};

// A typed key adds to the buffer when it is one visible character with no ⌘, ctrl or ⌥.
/** @param {{ keyChar: string | null | undefined, modifiers: { platform?: boolean, control?: boolean, alt?: boolean } }} params */
export const isTypeAheadKey = ({ keyChar, modifiers }) => typeof keyChar === "string" && keyChar.length === 1 && /\S/.test(keyChar)
  && !modifiers.platform && !modifiers.control && !modifiers.alt;

// ── Multi-select (★5) ──

/** @typedef {{ ids: string[], anchor: string | null }} TreeSelection */

/** @type {TreeSelection} */
export const NO_SELECTION = { ids: [], anchor: null };

// The stored selection as a clean value, kept to agents and terminals that still exist.
/** @param {{ sel: unknown, liveIds: string[] }} params @returns {TreeSelection} */
export const readSelection = ({ sel, liveIds }) => {
  const raw = /** @type {Partial<TreeSelection> | null} */ (sel && typeof sel === "object" ? sel : null);
  const live = new Set(liveIds);
  const ids = Array.isArray(raw?.ids) ? [...new Set(raw.ids.filter((id) => typeof id === "string" && live.has(id)))] : [];
  const anchor = typeof raw?.anchor === "string" && live.has(raw.anchor) ? raw.anchor : null;
  return { ids, anchor };
};

// ⌘-click or Space: the row joins or leaves the selection and becomes the anchor.
/** @param {{ sel: TreeSelection, id: string }} params @returns {TreeSelection} */
export const toggleSelected = ({ sel, id }) => ({
  ids: sel.ids.includes(id) ? sel.ids.filter((x) => x !== id) : [...sel.ids, id],
  anchor: id,
});

// ⇧-click (desk.js selectRow): every visible agent and terminal row from the anchor to this one joins the
// selection. With nothing selected yet the anchor is the open row (current), so click, then
// ⇧-click selects both and all between. Without an anchor that still shows, it toggles like ⌘-click.
// A pinned agent has two rows: visibleIds lists both, at says which row was clicked, and the range
// starts at the anchor's row nearest to it, so nothing outside the two is selected.
/** @param {{ sel: TreeSelection, visibleIds: string[], id: string, current: string | null, at?: number }} params @returns {TreeSelection} */
export const selectRange = ({ sel, visibleIds, id, current, at: to = visibleIds.indexOf(id) }) => {
  const anchor = sel.ids.length === 0 ? current ?? sel.anchor : sel.anchor;
  const from = visibleIds.reduce((best, x, i) => (x === anchor && (best < 0 || Math.abs(i - to) < Math.abs(best - to)) ? i : best), -1);
  if (from < 0 || to < 0) return toggleSelected({ sel, id });
  const range = visibleIds.slice(Math.min(from, to), Math.max(from, to) + 1);
  return { ids: [...new Set([...sel.ids, ...range])], anchor };
};

// What a click can select, top to bottom: the agent and terminal rows that show, by row (a pinned
// agent has two).
/** @param {{ rows: { kind: string, key: string, id?: string }[] }} params @returns {{ key: string, id: string }[]} */
export const getSelectableRows = ({ rows }) => rows.flatMap((r) => (SELECTABLE_KINDS.includes(r.kind) && r.id ? [{ key: r.key, id: r.id }] : []));

// The bar under the tree (desk.js renderSelBar): from two rows. Move is view-related, so not in
// Merged; terminals neither move nor pin, so with one selected only Close is left.
/** @param {{ count: number, side: string, terminalCount?: number }} params */
export const getSelBar = ({ count, side, terminalCount = 0 }) => ({
  isShown: count >= SEL_BAR_MIN,
  text: TREE_COPY.selected(count),
  hasMove: terminalCount === 0 && !isMerged(side),
  hasPin: terminalCount === 0,
});

// A right-click (or ⇧F10) on one of several selected rows opens the selection's menu; on any other
// row, its own. menuKey: the row's, `agent:<id>` or `term:<id>`.
/** @param {{ menuKey: string, ids: string[] }} params */
export const getSelectionMenuKey = ({ menuKey, ids }) => {
  const { kind, value } = parseMenuKey(menuKey);
  const isSelected = (kind === "agent" || kind === "term") && ids.includes(value);
  return isSelected && ids.length >= SEL_BAR_MIN ? `selection:${ids.join(ID_SEP)}` : menuKey;
};

// The ids of a `selection:` menu key's value.
/** @param {string} value @returns {string[]} */
export const parseSelectionMenuValue = (value) => value.split(ID_SEP).filter((id) => id !== "");

// Pin on the bar (desk.js togglePin): pins all unless every one is pinned already, then unpins.
/** @param {{ ids: string[], members: { id: string, isPinned?: boolean }[] }} params */
export const getPinAll = ({ ids, members }) => {
  const byId = new Map(members.map((m) => [m.id, m]));
  return ids.some((id) => !byId.get(id)?.isPinned);
};

// The custom views a lens can be; the built-in lenses are not views.
/** @param {string} lens */
const isCustomLens = (lens) => !BUILT_IN_LENSES.includes(lens);

// ⌥↑ ⌥↓ on a row (desk.js moveBetweenSections): Merged does nothing; By space and By status
// explain where teams move; a custom view moves the team (io/tree.js, model/views.js getSectionStep).
/** @param {{ side: string, lens: string, viewIds?: string[] }} params @returns {{ kind: "none" } | { kind: "toast", text: string } | { kind: "move" }} */
export const getSectionMove = ({ side, lens, viewIds = [] }) => {
  if (isMerged(side)) return { kind: "none" };
  if (!isCustomLens(lens) || !viewIds.includes(lens)) return { kind: "toast", text: TREE_COPY.noSections };
  return { kind: "move" };
};

// Move on the selection bar (desk.js selAction move): a menu of sections, or a toast with no view.
/** @param {{ viewIds?: string[] }} params @returns {{ kind: "toast", text: string } | { kind: "menu" }} */
export const getSelMove = ({ viewIds = [] }) => (viewIds.length === 0 ? { kind: "toast", text: TREE_COPY.noView } : { kind: "menu" });

// ── Where a row sits, for a menu the keyboard opens (⇧F10) ──

// A row's window box from the tree's origin, the cells' heights (window px, from on_size_change),
// the scroll offset and zoom: the menu opens under it (model/menus.js getMenuSpot). Null when the
// row is not in the list. Round 6 item 5: rows are one pane's (model/sidebar.js getTreePanes) and
// before is where that pane's scroll area starts down the tree, in window px.
/**
 * @param {{ rows: SidebarRow[], key: string, heights: Record<string, number>, origin: { x: number, y: number }, padTop: number,
 *   padX: number, indent: number, width: number, scrollY: number, zoom: number, before?: number }} params
 * @returns {{ left: number, top: number, width: number, height: number } | null}
 */
export const getRowBox = ({ rows, key, heights, origin, padTop, padX, indent, width, scrollY, zoom, before = 0 }) => {
  const at = rows.findIndex((r) => r.key === key);
  if (at < 0) return null;
  const above = rows.slice(0, at).reduce((sum, r) => sum + (heights[r.key] ?? 0), 0);
  const row = rows[at];
  // Round 5 item 5: a row on tree lines starts at its guide's inset.
  const left = origin.x + (padX + (row.guide?.inset ?? row.depth * indent)) * zoom;
  return {
    left,
    top: origin.y + (padTop - scrollY) * zoom + before + above,
    width: Math.max(0, width - (left - origin.x) - padX * zoom),
    height: heights[key] ?? 0,
  };
};
