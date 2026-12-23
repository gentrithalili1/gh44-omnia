import { test } from "node:test";
import assert from "node:assert/strict";
import {
  getTreeItems, getRowName, getRowFoldKey, getTreeStop, stepTree, getRightMove, getLeftMove, getTypeAheadKey, isTypeAheadKey,
  readSelection, toggleSelected, selectRange, getSelBar, getSelectableRows, getSelectionMenuKey, parseSelectionMenuValue, getPinAll, getSectionMove, getSelMove, getRowBox, NO_SELECTION, TREE_COPY,
} from "../gh44-omnia/mods/gh44-desk/model/treeNav.js";
import { getSectionsTree, getMergedTree, getDeskTerminals, FOLD } from "../gh44-omnia/mods/gh44-desk/model/sidebar.js";
import { getRowAgentIds } from "../gh44-omnia/mods/gh44-desk/model/nav.js";
import { getDeskWorld } from "../gh44-omnia/mods/gh44-desk/model/world.js";
import { getDemoInput, getDemoSidebar } from "../gh44-omnia/mods/gh44-desk/model/demo.js";
import { getStoreDefault } from "../gh44-omnia/mods/gh44-desk/store.js";
import { openTeam } from "../gh44-omnia/mods/gh44-desk/model/tabs.js";

const NOW = 1_800_000_000_000;

// The comp's default scene: demo world, default folds, Omnia redesign on the stage.
const demo = ({ fold = getStoreDefault("fold"), isMerged = false } = {}) => {
  const input = getDemoInput({ now: NOW });
  const world = getDeskWorld(input);
  const extras = getDemoSidebar();
  const tab = openTeam({ tabs: [], active: null, root: "t41", focus: "t41" }).tabs[0];
  const tree = isMerged ? getMergedTree : getSectionsTree;
  return { world, rows: tree({ world, terminals: getDeskTerminals(input), ports: extras.ports, closed: extras.closed, git: extras.git, fold, tab, unseen: null }) };
};

test("every row a person can act on is a tree item; empty hints are not", () => {
  const { rows } = demo();
  const items = getTreeItems(rows);
  assert.equal(items.length, rows.length);
  const empty = { kind: "empty", key: "empty-x", depth: 0, text: "No agents yet." };
  assert.deepEqual(getTreeItems([empty, ...rows]).map((r) => r.key), items.map((r) => r.key));
  assert.equal(getRowName(empty), "");
});

test("type-ahead names are the row's own words, lower case", () => {
  const { rows } = demo();
  const byKey = (key) => rows.find((r) => r.key === key);
  assert.equal(getRowName(byKey("sec-agents")), "agents");
  assert.equal(getRowName(byKey("as-omnia")), "gh44-omnia");
  assert.equal(getRowName(byKey("ag-t43")), "2 · clean-view");
  assert.equal(getRowName(byKey("term-t80")), "omnia-decision");
});

test("fold keys: heads, a lead with a team; a child has none", () => {
  const { rows } = demo();
  const byKey = (key) => rows.find((r) => r.key === key);
  assert.equal(getRowFoldKey(byKey("sec-spaces")), FOLD.spaces);
  assert.equal(getRowFoldKey(byKey("ag-t41")), FOLD.lead("t41"));
  assert.equal(getRowFoldKey(byKey("ag-t42")), null);
  assert.equal(getRowFoldKey(byKey("term-t80")), null);
});

test("the stop: kept while its row shows, else the stage member's row, else the first item", () => {
  const { rows } = demo();
  assert.equal(getTreeStop({ rows, stop: "ag-t53" }), "ag-t53");
  assert.equal(getTreeStop({ rows, stop: null }), "ag-t41");
  assert.equal(getTreeStop({ rows, stop: "ag-gone" }), "ag-t41");
  const noCurrent = rows.map((r) => (r.kind === "agent" ? { ...r, isCurrent: false } : r));
  assert.equal(getTreeStop({ rows: noCurrent, stop: null }), "sec-spaces");
  assert.equal(getTreeStop({ rows: [], stop: "x" }), null);
});

test("↑ ↓ step one item and stay at the ends; Home and End jump", () => {
  const { rows } = demo();
  assert.equal(stepTree({ rows, key: "ag-t41", step: "next" }), "ag-t42");
  assert.equal(stepTree({ rows, key: "ag-t41", step: "prev" }), "as-omnia");
  assert.equal(stepTree({ rows, key: "sec-spaces", step: "prev" }), null);
  assert.equal(stepTree({ rows, key: "term-t81", step: "next" }), null);
  assert.equal(stepTree({ rows, key: "ag-t46", step: "home" }), "sec-spaces");
  assert.equal(stepTree({ rows, key: "ag-t46", step: "end" }), "term-t81");
  // From a key that no longer shows: ↓ to the first, ↑ to the last.
  assert.equal(stepTree({ rows, key: "gone", step: "next" }), "sec-spaces");
  assert.equal(stepTree({ rows, key: "gone", step: "prev" }), "term-t81");
  assert.equal(stepTree({ rows: [], key: null, step: "next" }), null);
  assert.throws(() => stepTree({ rows, key: null, step: "sideways" }), /unknown tree step/);
});

test("→ unfolds a folded row, else moves down", () => {
  const { rows } = demo();
  assert.deepEqual(getRightMove({ rows, key: "sec-spaces" }), { kind: "unfold", foldKey: FOLD.spaces });
  assert.deepEqual(getRightMove({ rows, key: "ag-t41" }), { kind: "go", key: "ag-t42" });
  assert.deepEqual(getRightMove({ rows, key: "ag-t42" }), { kind: "go", key: "ag-t43" });
  assert.deepEqual(getRightMove({ rows, key: "term-t81" }), { kind: "none" });
  assert.deepEqual(getRightMove({ rows, key: "gone" }), { kind: "none" });
  const folded = demo({ fold: { ...getStoreDefault("fold"), [FOLD.lead("t41")]: true } }).rows;
  assert.deepEqual(getRightMove({ rows: folded, key: "ag-t41" }), { kind: "unfold", foldKey: FOLD.lead("t41") });
});

test("← folds an open row, a child goes to its lead, others to the head above", () => {
  const { rows } = demo();
  assert.deepEqual(getLeftMove({ rows, key: "ag-t41" }), { kind: "fold", foldKey: FOLD.lead("t41") });
  assert.deepEqual(getLeftMove({ rows, key: "ag-t44" }), { kind: "go", key: "ag-t41" });
  assert.deepEqual(getLeftMove({ rows, key: "ag-t46" }), { kind: "go", key: "as-omnia" });
  assert.deepEqual(getLeftMove({ rows, key: "as-omnia" }), { kind: "fold", foldKey: FOLD.agentSpace("omnia") });
  assert.deepEqual(getLeftMove({ rows, key: "term-t80" }), { kind: "go", key: "tm-omnia" });
  // A folded head goes up to the head above it; the first section has nowhere to go.
  assert.deepEqual(getLeftMove({ rows, key: "sec-spaces" }), { kind: "none" });
  const folded = demo({ fold: { ...getStoreDefault("fold"), [FOLD.lead("t41")]: true } }).rows;
  assert.deepEqual(getLeftMove({ rows: folded, key: "ag-t41" }), { kind: "go", key: "as-omnia" });
  assert.deepEqual(getLeftMove({ rows, key: "gone" }), { kind: "none" });
});

test("← on a worktree goes to its space", () => {
  const { rows } = demo({ fold: { ...getStoreDefault("fold"), [FOLD.spaces]: false } });
  const wt = rows.find((r) => r.kind === "worktree");
  assert.ok(wt, "the demo has a space with worktrees");
  const move = getLeftMove({ rows, key: wt.key });
  assert.equal(move.kind, "go");
  const target = rows.find((r) => r.key === /** @type {any} */ (move).key);
  assert.equal(target.kind, "space");
  assert.equal(target.space, wt.space);
});

test("← on a flat row whose lead shows elsewhere goes to that lead's row", () => {
  const rows = [
    { kind: "stateGroup", key: "st-needs", depth: 0, name: "Needs you", foldKey: "st:needs", isOpen: true },
    { kind: "agent", key: "st-needs-t43", depth: 1, id: "t43", lead: "t41", label: "2 · clean-view", foldKey: null, isOpen: false },
    { kind: "stateGroup", key: "st-working", depth: 0, name: "Working", foldKey: "st:working", isOpen: true },
    { kind: "agent", key: "st-working-t41", depth: 1, id: "t41", lead: null, label: "Omnia redesign", foldKey: null, isOpen: false },
  ];
  assert.deepEqual(getLeftMove({ rows, key: "st-needs-t43" }), { kind: "go", key: "st-working-t41" });
  assert.deepEqual(getLeftMove({ rows, key: "st-working-t41" }), { kind: "go", key: "st-working" });
});

test("type-ahead: one letter finds the next match, more letters stay on a match, wrapping", () => {
  const { rows } = demo();
  assert.equal(getTypeAheadKey({ rows, key: "ag-t41", buffer: "s" }), "ag-t51");
  assert.equal(getTypeAheadKey({ rows, key: "ag-t51", buffer: "s" }), "sec-spaces");
  assert.equal(getTypeAheadKey({ rows, key: "ag-t51", buffer: "st" }), "ag-t51");
  assert.equal(getTypeAheadKey({ rows, key: "ag-t41", buffer: "2" }), "ag-t43");
  assert.equal(getTypeAheadKey({ rows, key: "ag-t43", buffer: "2" }), "ag-t53");
  assert.equal(getTypeAheadKey({ rows, key: "ag-t41", buffer: "OMNIA-D" }), "term-t80");
  assert.equal(getTypeAheadKey({ rows, key: "ag-t41", buffer: "zz" }), null);
  assert.equal(getTypeAheadKey({ rows, key: "ag-t41", buffer: "" }), null);
});

test("only plain visible characters feed type-ahead", () => {
  const none = { platform: false, control: false, alt: false };
  assert.equal(isTypeAheadKey({ keyChar: "a", modifiers: none }), true);
  assert.equal(isTypeAheadKey({ keyChar: "A", modifiers: { ...none, shift: true } }), true);
  assert.equal(isTypeAheadKey({ keyChar: "3", modifiers: none }), true);
  assert.equal(isTypeAheadKey({ keyChar: " ", modifiers: none }), false);
  assert.equal(isTypeAheadKey({ keyChar: "a", modifiers: { ...none, platform: true } }), false);
  assert.equal(isTypeAheadKey({ keyChar: "a", modifiers: { ...none, control: true } }), false);
  assert.equal(isTypeAheadKey({ keyChar: "a", modifiers: { ...none, alt: true } }), false);
  assert.equal(isTypeAheadKey({ keyChar: undefined, modifiers: none }), false);
  assert.equal(isTypeAheadKey({ keyChar: "ab", modifiers: none }), false);
});

test("the stored selection keeps live agents only, once each", () => {
  assert.deepEqual(readSelection({ sel: null, liveIds: ["t1"] }), NO_SELECTION);
  assert.deepEqual(readSelection({ sel: "junk", liveIds: ["t1"] }), NO_SELECTION);
  assert.deepEqual(readSelection({ sel: { ids: ["t1", "t2", "t1", 3], anchor: "t2" }, liveIds: ["t1", "t3"] }), { ids: ["t1"], anchor: null });
  assert.deepEqual(readSelection({ sel: { ids: ["t3"], anchor: "t3" }, liveIds: ["t1", "t3"] }), { ids: ["t3"], anchor: "t3" });
});

test("⌘-click and Space toggle an agent and make it the anchor", () => {
  let sel = toggleSelected({ sel: NO_SELECTION, id: "t42" });
  assert.deepEqual(sel, { ids: ["t42"], anchor: "t42" });
  sel = toggleSelected({ sel, id: "t44" });
  assert.deepEqual(sel, { ids: ["t42", "t44"], anchor: "t44" });
  sel = toggleSelected({ sel, id: "t42" });
  assert.deepEqual(sel, { ids: ["t44"], anchor: "t42" });
});

test("⇧-click adds the visible agent rows from the anchor, either way; no anchor toggles", () => {
  const { rows } = demo();
  const visibleIds = getRowAgentIds({ rows });
  const start = toggleSelected({ sel: NO_SELECTION, id: "t42" });
  assert.deepEqual(selectRange({ sel: start, visibleIds, id: "t45", current: null }).ids, ["t42", "t43", "t44", "t45"]);
  assert.deepEqual(selectRange({ sel: start, visibleIds, id: "t41", current: null }).ids, ["t42", "t41"]);
  assert.equal(selectRange({ sel: start, visibleIds, id: "t45", current: null }).anchor, "t42");
  // The anchor no longer shows (folded away): ⇧-click toggles like ⌘-click.
  assert.deepEqual(selectRange({ sel: { ids: ["t99"], anchor: "t99" }, visibleIds, id: "t43", current: null }), { ids: ["t99", "t43"], anchor: "t43" });
  assert.deepEqual(selectRange({ sel: NO_SELECTION, visibleIds, id: "t43", current: null }), { ids: ["t43"], anchor: "t43" });
});

test("⇧-click with nothing selected ranges from the open agent, so click then ⇧-click selects both", () => {
  const { rows } = demo();
  const visibleIds = getRowAgentIds({ rows });
  const sel = selectRange({ sel: NO_SELECTION, visibleIds, id: "t44", current: "t42" });
  assert.deepEqual(sel, { ids: ["t42", "t43", "t44"], anchor: "t42" });
  assert.equal(getSelBar({ count: sel.ids.length, side: "merged" }).isShown, true);
  // The next ⇧-click keeps the first anchor, whatever is open by then.
  assert.deepEqual(selectRange({ sel, visibleIds, id: "t45", current: "t41" }).ids, ["t42", "t43", "t44", "t45"]);
  // An anchor left by a ⌘-click that was taken back gives way to the open agent.
  assert.deepEqual(selectRange({ sel: { ids: [], anchor: "t45" }, visibleIds, id: "t43", current: "t42" }).ids, ["t42", "t43"]);
  // The open agent is folded away or not listed: only the clicked one.
  assert.deepEqual(selectRange({ sel: NO_SELECTION, visibleIds, id: "t43", current: "t99" }), { ids: ["t43"], anchor: "t43" });
});

test("the selection bar shows from two agents; Move is not in Merged", () => {
  assert.deepEqual(getSelBar({ count: 1, side: "sections" }), { isShown: false, text: "1 selected", hasMove: true, hasPin: true });
  assert.deepEqual(getSelBar({ count: 3, side: "sections" }), { isShown: true, text: "3 selected", hasMove: true, hasPin: true });
  assert.deepEqual(getSelBar({ count: 2, side: "merged" }), { isShown: true, text: "2 selected", hasMove: false, hasPin: true });
});

test("terminals select too, in row order; with one selected the bar offers only Close", () => {
  const rows = [{ kind: "group", key: "g" }, { kind: "agent", key: "a1", id: "t1" }, { kind: "terminal", key: "b2", id: "t2" }, { kind: "closed", key: "c3", id: "t3" }, { kind: "agent", key: "a4", id: "t4" }];
  const visibleIds = getSelectableRows({ rows }).map((r) => r.id);
  assert.deepEqual(visibleIds, ["t1", "t2", "t4"]);
  assert.deepEqual(selectRange({ sel: NO_SELECTION, visibleIds, id: "t4", current: "t1" }).ids, ["t1", "t2", "t4"]);
  assert.deepEqual(getSelBar({ count: 3, side: "sections", terminalCount: 1 }), { isShown: true, text: "3 selected", hasMove: false, hasPin: false });
});

test("a pinned agent's two rows: ⇧-click selects only between the clicked row and the nearest copy", () => {
  const visibleIds = ["pin", "x", "term", "y", "pin", "z"];
  assert.deepEqual(selectRange({ sel: NO_SELECTION, visibleIds, id: "z", current: "pin", at: 5 }).ids, ["pin", "z"]);
  assert.deepEqual(selectRange({ sel: NO_SELECTION, visibleIds, id: "x", current: "pin", at: 1 }).ids, ["pin", "x"]);
  // The clicked row itself is one of the two: its own place counts, not the first copy's.
  assert.deepEqual(selectRange({ sel: NO_SELECTION, visibleIds, id: "pin", current: "z", at: 4 }).ids, ["pin", "z"]);
});

test("a right-click on one of several selected rows opens the selection's menu, elsewhere the row's own", () => {
  const ids = ["t1", "box/t2"];
  assert.equal(getSelectionMenuKey({ menuKey: "agent:t1", ids }), "selection:t1,box/t2");
  assert.equal(getSelectionMenuKey({ menuKey: "term:box/t2", ids }), "selection:t1,box/t2");
  assert.deepEqual(parseSelectionMenuValue("t1,box/t2"), ids);
  assert.equal(getSelectionMenuKey({ menuKey: "agent:t9", ids }), "agent:t9");
  assert.equal(getSelectionMenuKey({ menuKey: "space:t1", ids }), "space:t1");
  // One selected row is just that row.
  assert.equal(getSelectionMenuKey({ menuKey: "agent:t1", ids: ["t1"] }), "agent:t1");
});

test("Pin on the bar pins all unless every one is pinned", () => {
  const members = [{ id: "a", isPinned: true }, { id: "b", isPinned: false }, { id: "c", isPinned: true }];
  assert.equal(getPinAll({ ids: ["a", "b"], members }), true);
  assert.equal(getPinAll({ ids: ["a", "c"], members }), false);
  assert.equal(getPinAll({ ids: ["gone"], members }), true);
});

test("⌥↑ ⌥↓ explain custom views until 2.8; Merged does nothing", () => {
  assert.deepEqual(getSectionMove({ side: "merged", lens: "spaces" }), { kind: "none" });
  assert.deepEqual(getSectionMove({ side: "sections", lens: "spaces" }), { kind: "toast", text: TREE_COPY.noSections });
  assert.deepEqual(getSectionMove({ side: "sections", lens: "status" }), { kind: "toast", text: TREE_COPY.noSections });
  assert.deepEqual(getSectionMove({ side: "sections", lens: "lead" }), { kind: "toast", text: TREE_COPY.noSections });
  assert.deepEqual(getSectionMove({ side: "sections", lens: "v1", viewIds: [] }), { kind: "toast", text: TREE_COPY.noSections });
  assert.deepEqual(getSectionMove({ side: "sections", lens: "v1", viewIds: ["v1"] }), { kind: "move" });
  assert.equal(TREE_COPY.noSections, "Teams move between sections in a custom view. Pick one with ⌥4.");
});

test("Move on the bar asks for a custom view first", () => {
  assert.deepEqual(getSelMove({}), { kind: "toast", text: "Make a custom view first." });
  assert.deepEqual(getSelMove({ viewIds: ["v1"] }), { kind: "menu" });
});

test("a row's window box adds the cells above it, minus the scroll, at the zoom", () => {
  const { rows } = demo({ isMerged: true });
  const heights = Object.fromEntries(rows.map((r) => [r.key, 25]));
  const at = rows.findIndex((r) => r.key === "ag-t43");
  const box = getRowBox({
    rows, key: "ag-t43", heights, origin: { x: 0, y: 100 }, padTop: 12, padX: 8, indent: 18, width: 240, scrollY: 10, zoom: 0.5,
  });
  assert.deepEqual(box, { left: (8 + 18) * 0.5, top: 100 + (12 - 10) * 0.5 + at * 25, width: 240 - 13 - 4, height: 25 });
  assert.equal(getRowBox({ rows, key: "gone", heights, origin: { x: 0, y: 0 }, padTop: 0, padX: 0, indent: 18, width: 100, scrollY: 0, zoom: 1 }), null);
});

test("Merged rows walk the same way: groups, teams, terminals", () => {
  const { rows } = demo({ isMerged: true });
  assert.equal(stepTree({ rows, key: "sp-omnia", step: "next" }), "ag-t41");
  assert.deepEqual(getLeftMove({ rows, key: "term-t80" }), { kind: "go", key: "sp-omnia" });
});
