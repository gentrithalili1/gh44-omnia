import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  getCanvasTree, getCanvasShape, getShapeKey, getStageBodyChild, getTileOrientation, replaceCanvas, findNode, isRightShown,
  getGridColumns, getGridRows, getTeamOrder, getStackSelections, getNextLayout, getMaximizeLayout, getGridIslandId, getNestingDepth, HOST_ARG_MAX_DEPTH,
  TILES_STRIP_PX, TILES_COLUMN_PX, TILES_LINK_PX, NODE, getTilesBlockPx, getStageFocus, isAgentOnStage, getStageTerminal,
  isAgentDrawn, TAB_CONTENT,
} from "../gh44-omnia/mods/gh44-desk/model/deskLayout.js";
import { getTokens } from "../gh44-omnia/mods/gh44-desk/model/tokens.js";

const LAYOUT = JSON.parse(readFileSync(new URL("../gh44-omnia/layouts/gh44-desk.json", import.meta.url), "utf8"));
const team = [{ id: "t1" }, { id: "t2" }, { id: "t3" }];
const tab = (extra = {}) => ({ id: "team:t1", kind: "team", root: "t1", focus: "t1", layout: "stage", ...extra });
/** @param {any} tree */
const shown = (tree) => tree.children.filter((c) => !c.hidden).map((c) => c.id);

test("stage with the right island open: the stage over a 120px tiles strip", () => {
  const tree = getCanvasTree({ tab: tab({ focus: "t2" }), team, isRightOpen: true });
  assert.equal(tree.id, "canvas");
  assert.equal(tree.type, "column");
  assert.deepEqual(shown(tree), ["stage-isl", "tiles"]);
  const tiles = findNode(tree, "tiles");
  assert.equal(tiles.size.px, TILES_STRIP_PX);
  assert.equal(TILES_STRIP_PX, 120);
  assert.deepEqual(tiles.content, { mod: "gh44-desk", props: { part: "tiles" } });
});

test("stage with the right island closed: the stage beside a 272px tiles column plus its gap", () => {
  const tree = getCanvasTree({ tab: tab({ focus: "t2" }), team, isRightOpen: false });
  assert.equal(tree.type, "row");
  assert.deepEqual(shown(tree), ["stage-isl", "tiles"]);
  assert.equal(findNode(tree, "tiles").size.px, TILES_COLUMN_PX);
  assert.equal(TILES_COLUMN_PX, 280);
});

test("the stage island keeps Herdr's tab block with no pane header, the clean and diff blocks and its one head (rounds 4, 5)", () => {
  const isl = findNode(getCanvasTree({ tab: tab(), team, isRightOpen: true }), "stage-isl");
  assert.equal(isl.radius, 8);
  assert.deepEqual(findNode(isl, "term").content, TAB_CONTENT);
  assert.equal(TAB_CONTENT.tab, "active");
  // Round 5: the stage head is the card's only header; panes get the frame only.
  assert.equal("header" in TAB_CONTENT.pane, false);
  assert.equal(TAB_CONTENT.pane.lone, false);
  assert.deepEqual(findNode(isl, "stagehead").content, { mod: "gh44-desk", props: { part: "stagehead" } });
  assert.deepEqual(findNode(isl, "stage-body").children.map((c) => c.id), ["term", "clean", "diff"]);
  assert.equal(isl.border.color, getTokens({ appearance: "dark" }).color.focusLine);
});

test("a paneless stage member keeps the agent block; the switch is a rewrite (round 4)", () => {
  const paned = getCanvasTree({ tab: tab(), team, isRightOpen: true });
  const paneless = getCanvasTree({ tab: tab(), team, isRightOpen: true, isStageInTab: false });
  assert.deepEqual(findNode(paneless, "term").content, { agent: "focused" });
  assert.notEqual(getShapeKey({ canvas: paned, isRightOpen: true }), getShapeKey({ canvas: paneless, isRightOpen: true }));
  assert.equal(isAgentOnStage(paneless), true);
  assert.equal(isAgentOnStage(paned), true);
});

test("the stage island's line follows the appearance", () => {
  const light = findNode(getCanvasTree({ tab: tab(), team, isRightOpen: true, appearance: "light" }), "stage-isl");
  assert.equal(light.border.color, getTokens({ appearance: "light" }).color.focusLine);
});

test("no tab: the empty desk shows and the stage island stays in the tree, hidden (06 change 37)", () => {
  const tree = getCanvasTree({ tab: null, team: [], isRightOpen: true });
  assert.deepEqual(shown(tree), ["empty"]);
  assert.equal(findNode(tree, "stage-isl").hidden, true);
  assert.deepEqual(findNode(tree, "empty").content.props, { part: "tiles", empty: true });
  assert.equal(getCanvasShape({ tab: { id: "shell:t9", kind: "shell" }, team: [], isRightOpen: true }).shape, "empty");
});

test("a shell tab: the stage alone with the terminal in its term block, demo mode drawing the comp's shell", () => {
  const shell = { id: "shell:t9", kind: "shell", term: "t9", layout: "focus" };
  assert.deepEqual(getCanvasShape({ tab: shell, team: [], isRightOpen: true }), { shape: "shell", orientation: null, hasTiles: false, isLinked: false, columns: 0 });
  // A paned shell shows its Herdr tab; a paneless one its own terminal block.
  assert.deepEqual(findNode(getCanvasTree({ tab: shell, team: [], isRightOpen: true }), "term").content, TAB_CONTENT);
  const live = getCanvasTree({ tab: shell, team: [], isRightOpen: true, isStageInTab: false });
  assert.deepEqual(shown(live), ["stage-isl"]);
  assert.deepEqual(findNode(live, "term").content, { terminal: "t9" });
  assert.equal(findNode(live, "stage-body").active, "term");
  assert.equal(getStageTerminal(live), "t9");
  assert.equal(isAgentOnStage(live), false);
  const demo = getCanvasTree({ tab: shell, team: [], isRightOpen: false, isDemo: true });
  assert.deepEqual(findNode(demo, "term").content, { mod: "gh44-desk", props: { part: "shell", term: "t9" } });
  assert.equal(getStageTerminal(demo), null);
  // Another terminal or a team tab is a rewrite; the right island alone keeps the canvas the same.
  const other = getCanvasTree({ tab: { ...shell, id: "shell:t8", term: "t8" }, team: [], isRightOpen: true, isStageInTab: false });
  const teamTree = getCanvasTree({ tab: tab({ layout: "focus" }), team, isRightOpen: true });
  assert.notEqual(getShapeKey({ canvas: live, isRightOpen: true }), getShapeKey({ canvas: other, isRightOpen: true }));
  assert.notEqual(getShapeKey({ canvas: live, isRightOpen: true }), getShapeKey({ canvas: teamTree, isRightOpen: true }));
  assert.deepEqual(getCanvasTree({ tab: shell, team: [], isRightOpen: false, isStageInTab: false }), live);
  assert.ok(getNestingDepth({ layout: replaceCanvas({ layout: LAYOUT, canvas: live, isRightOpen: true }) }) <= HOST_ARG_MAX_DEPTH);
});

test("the stage shows its agent on Stage and Focus, not in Grid or with no tab", () => {
  assert.equal(isAgentOnStage(getCanvasTree({ tab: tab(), team, isRightOpen: true })), true);
  assert.equal(isAgentOnStage(getCanvasTree({ tab: tab({ layout: "focus" }), team, isRightOpen: true })), true);
  assert.equal(isAgentOnStage(getCanvasTree({ tab: tab({ layout: "grid" }), team, isRightOpen: true })), false);
  assert.equal(isAgentOnStage(getCanvasTree({ tab: null, team: [], isRightOpen: true })), false);
  assert.equal(getStageTerminal(getCanvasTree({ tab: tab(), team, isRightOpen: true })), null);
});

test("the stage's agent block is drawn only while the stage body shows the terminal (slice 4.1)", () => {
  assert.equal(isAgentDrawn(getCanvasTree({ tab: tab(), team, isRightOpen: true })), true);
  assert.equal(isAgentDrawn(getCanvasTree({ tab: tab(), team, isRightOpen: true, stageBody: "clean" })), false);
  assert.equal(isAgentDrawn(getCanvasTree({ tab: tab(), team, isRightOpen: true, stageBody: "diff" })), false);
  assert.equal(isAgentDrawn(getCanvasTree({ tab: tab({ layout: "grid" }), team, isRightOpen: true })), false);
  // Read back from Herdr without `active`: the first child, the terminal.
  const canvas = getCanvasTree({ tab: tab(), team, isRightOpen: true });
  delete findNode(canvas, NODE.stageBody).active;
  assert.equal(isAgentDrawn(canvas), true);
});

test("a lone agent has no tiles, and Focus shows the stage alone", () => {
  assert.deepEqual(shown(getCanvasTree({ tab: tab(), team: [{ id: "t1" }], isRightOpen: true })), ["stage-isl"]);
  assert.deepEqual(shown(getCanvasTree({ tab: tab({ layout: "focus" }), team, isRightOpen: false })), ["stage-isl"]);
});

test("tiles sit under the stage with the right island open, beside it when closed (Q28)", () => {
  assert.equal(getTileOrientation({ isRightOpen: true }), "strip");
  assert.equal(getTileOrientation({ isRightOpen: false }), "column");
});

test("an unknown tab layout throws", () => {
  assert.throws(() => getCanvasShape({ tab: tab({ layout: "mosaic" }), team, isRightOpen: true }), /unknown tab layout/);
});

test("the shape key does not change with the stage member among the children, the stage body or the team order", () => {
  const key = (t, extra = {}) => getShapeKey({ canvas: getCanvasTree({ tab: t, team, isRightOpen: true, ...extra }), isRightOpen: true });
  const base = key(tab({ focus: "t2" }));
  assert.equal(key(tab({ focus: "t3" })), base);
  assert.equal(key(tab({ focus: "t3" }), { stageBody: "clean" }), base);
  assert.equal(getShapeKey({ canvas: getCanvasTree({ tab: tab({ focus: "t2" }), team: [...team].reverse(), isRightOpen: true }), isRightOpen: true }), base);
  // The lead on the stage links the tiles (slice 3.4): that one is a rewrite.
  assert.notEqual(key(tab()), base);
});

test("the lead on the stage links the tiles: 12px more for the guide lines in both orientations (3.4)", () => {
  assert.equal(TILES_LINK_PX, 12);
  assert.equal(findNode(getCanvasTree({ tab: tab(), team, isRightOpen: true }), "tiles").size.px, 132);
  assert.equal(findNode(getCanvasTree({ tab: tab(), team, isRightOpen: false }), "tiles").size.px, 292);
  assert.equal(getTilesBlockPx({ orientation: "strip" }), 120);
  assert.equal(getTilesBlockPx({ orientation: "column", isLinked: true }), 292);
  assert.equal(getCanvasShape({ tab: tab(), team, isRightOpen: true }).isLinked, true);
  // A focus that left the team falls back to the lead, as desk.js does.
  assert.equal(getStageFocus({ tab: tab({ focus: "t9" }), team }), "t1");
  assert.equal(getCanvasShape({ tab: tab({ focus: "t9" }), team, isRightOpen: true }).isLinked, true);
});

test("no guide lines with a child on the stage, a diff, in Grid or Focus, or with no tiles (3.4)", () => {
  const linked = (t, members = team) => getCanvasShape({ tab: t, team: members, isRightOpen: true }).isLinked;
  assert.equal(linked(tab({ focus: "t2" })), false);
  assert.equal(linked(tab({ diff: { path: "a.js" } })), false);
  assert.equal(linked(tab({ layout: "grid" })), false);
  assert.equal(linked(tab({ layout: "focus" })), false);
  assert.equal(linked(tab(), [{ id: "t1" }]), false);
  assert.equal(linked(null, []), false);
});

test("a hovered owner turns its island's line lavender: the stage member's, or its grid island (3.4)", () => {
  const { color } = getTokens({ appearance: "dark" });
  const stageLine = (t, hl) => findNode(getCanvasTree({ tab: t, team, isRightOpen: true, hl }), "stage-isl").border.color;
  assert.equal(stageLine(tab(), "t1"), color.focus);
  assert.equal(stageLine(tab(), "t2"), color.focusLine);
  assert.equal(stageLine(tab({ focus: "t2" }), "t2"), color.focus);
  assert.equal(stageLine(tab({ diff: { path: "a.js" } }), "t1"), color.focusLine);
  const grid = getCanvasTree({ tab: tab({ layout: "grid" }), team, isRightOpen: true, hl: "t3" });
  assert.equal(findNode(grid, getGridIslandId("t3")).border.color, color.focus);
  assert.equal(findNode(grid, getGridIslandId("t1")).border.color, color.focusLine);
  assert.equal(findNode(grid, getGridIslandId("t2")).border.color, color.islandBorder);
  // A lit island is a rewrite, an owner off the canvas is not.
  const key = (hl) => getShapeKey({ canvas: getCanvasTree({ tab: tab(), team, isRightOpen: true, hl }), isRightOpen: true });
  assert.notEqual(key("t1"), key(null));
  assert.equal(key("t2"), key(null));
});

test("the shape key changes with the right island, the layout, the team size and the appearance", () => {
  const key = ({ t = tab(), members = team, isRightOpen = true, appearance = "dark" } = {}) => getShapeKey({
    canvas: getCanvasTree({ tab: t, team: members, isRightOpen, appearance }), isRightOpen,
  });
  const base = key();
  assert.notEqual(key({ isRightOpen: false }), base);
  assert.notEqual(key({ t: tab({ layout: "focus" }) }), base);
  assert.notEqual(key({ members: [{ id: "t1" }] }), base);
  assert.notEqual(key({ t: null, members: [] }), base);
  assert.notEqual(key({ appearance: "light" }), base);
});

test("the key of a tree read back with Herdr's extra fields matches the key written", () => {
  const canvas = getCanvasTree({ tab: tab(), team, isRightOpen: true });
  const readBack = JSON.parse(JSON.stringify(canvas));
  readBack.gap = 0;
  findNode(readBack, "stage-body").active = "clean";
  findNode(readBack, "stage-isl").size = { weight: 2 };
  findNode(readBack, "tiles").hidden = undefined;
  findNode(readBack, "empty").hidden = true;
  readBack.children[1].hidden = false;
  assert.equal(getShapeKey({ canvas: readBack, isRightOpen: true }), getShapeKey({ canvas, isRightOpen: true }));
});

test("the stage body shows the diff, else the member's clean view, else its terminal", () => {
  assert.equal(getStageBodyChild({ tab: tab() }), NODE.term);
  assert.equal(getStageBodyChild({ tab: tab({ focus: "t2" }), modes: { t2: "clean" } }), NODE.clean);
  assert.equal(getStageBodyChild({ tab: tab({ focus: "t2" }), modes: { t1: "clean" } }), NODE.term);
  assert.equal(getStageBodyChild({ tab: tab({ diff: { path: "a.js" } }), modes: { t1: "clean" } }), NODE.diff);
  assert.equal(getStageBodyChild({ tab: null }), NODE.term);
});

test("replacing the canvas keeps the rest of the layout and sets the right island", () => {
  const canvas = getCanvasTree({ tab: tab(), team, isRightOpen: false });
  const next = replaceCanvas({ layout: LAYOUT, canvas, isRightOpen: false });
  assert.equal(findNode(next, "canvas").type, "row");
  assert.equal(findNode(next, "right").hidden, true);
  assert.equal(isRightShown(next), false);
  assert.deepEqual(findNode(next, "sidebar"), findNode(LAYOUT, "sidebar"));
  assert.deepEqual(findNode(next, "toast"), findNode(LAYOUT, "toast"));
  assert.equal(findNode(LAYOUT, "canvas").type, "column", "the layout passed in is not changed");
  assert.equal(isRightShown(replaceCanvas({ layout: LAYOUT, canvas, isRightOpen: true })), true);
  assert.equal(replaceCanvas({ layout: { id: "root", type: "row", children: [] }, canvas, isRightOpen: true }), null);
});

test("the layout file's canvas holds the nodes the conductor writes", () => {
  const ids = new Set(findNode(LAYOUT, "canvas").children.map((c) => c.id));
  for (const id of [NODE.stageIsland, NODE.tiles, NODE.empty]) assert.ok(ids.has(id), id);
});

// Slice 3.2: Grid and Focus.
const bigTeam = [{ id: "t1", lead: null }, { id: "t3", lead: "t1" }, { id: "t2", lead: "t1" }, { id: "t4", lead: "t2" }, { id: "t5", lead: "t1" }];
/** @param {any} tree */
const rows = (tree) => tree.children.filter((c) => !c.hidden && c.id.startsWith("grid-row-"));
/** @param {any} row */
const cells = (row) => row.children.map((c) => c.id);

test("grid columns: 2 beside the right island, 3 without it", () => {
  assert.equal(getGridColumns({ isRightOpen: true }), 2);
  assert.equal(getGridColumns({ isRightOpen: false }), 3);
  assert.equal(getCanvasShape({ tab: tab({ layout: "grid" }), team, isRightOpen: true }).columns, 2);
  assert.equal(getCanvasShape({ tab: tab({ layout: "grid" }), team, isRightOpen: false }).columns, 3);
  assert.equal(getCanvasShape({ tab: tab({ layout: "grid" }), team, isRightOpen: false }).hasTiles, false);
});

test("grid rows: one row stretches, later rows keep the column width with fillers", () => {
  assert.deepEqual(getGridRows({ cells: ["a", "b"], columns: 3 }), [{ cells: ["a", "b"], fillers: 0 }]);
  assert.deepEqual(getGridRows({ cells: ["a", "b", "c", "d", "e"], columns: 2 }), [
    { cells: ["a", "b"], fillers: 0 }, { cells: ["c", "d"], fillers: 0 }, { cells: ["e"], fillers: 1 },
  ]);
  assert.deepEqual(getGridRows({ cells: ["a", "b", "c", "d"], columns: 3 }), [{ cells: ["a", "b", "c"], fillers: 0 }, { cells: ["d"], fillers: 2 }]);
  assert.deepEqual(getGridRows({ cells: [], columns: 2 }), []);
});

test("the team in tree order: the lead, then each child followed by its own children", () => {
  assert.deepEqual(getTeamOrder({ team: bigTeam, root: "t1" }), ["t1", "t3", "t2", "t4", "t5"]);
  assert.deepEqual(getTeamOrder({ team: [{ id: "t9" }, { id: "t1" }], root: "t1" }), ["t1", "t9"], "a member the tree misses comes last");
});

test("grid, right island open: every member an island in 2 columns, the stage island hidden", () => {
  const tree = getCanvasTree({ tab: tab({ layout: "grid" }), team: bigTeam, isRightOpen: true, isDemo: false });
  assert.equal(tree.type, "column");
  assert.equal(tree.gap, 8);
  assert.deepEqual(rows(tree).map(cells), [["grid-t1", "grid-t3"], ["grid-t2", "grid-t4"], ["grid-t5", "grid-fill-2-0"]]);
  assert.equal(findNode(tree, "stage-isl").hidden, true);
  assert.equal(findNode(tree, "tiles").hidden, true);
  assert.equal(findNode(tree, "empty").hidden, true);
});

test("grid, right island closed: 3 columns", () => {
  const tree = getCanvasTree({ tab: tab({ layout: "grid" }), team: bigTeam, isRightOpen: false });
  assert.deepEqual(rows(tree).map(cells), [["grid-t1", "grid-t3", "grid-t2"], ["grid-t4", "grid-t5", "grid-fill-1-0"]]);
});

test("a grid island: head, then the member's terminal and clean view; the focused one has the focus line", () => {
  const tree = getCanvasTree({ tab: tab({ layout: "grid", focus: "t2" }), team: bigTeam, isRightOpen: true, modes: { t3: "clean" } });
  const isl = findNode(tree, getGridIslandId("t2"));
  assert.equal(isl.radius, 8);
  assert.equal(isl.border.color, getTokens({ appearance: "dark" }).color.focusLine);
  assert.equal(findNode(tree, "grid-t1").border.color, getTokens({ appearance: "dark" }).color.islandBorder);
  assert.deepEqual(findNode(isl, "grid-t2-head").content, { mod: "gh44-desk", props: { part: "gridhead", member: "t2" } });
  assert.equal(findNode(isl, "grid-t2-head").size.px, 40);
  assert.deepEqual(findNode(isl, "grid-t2-term").content, { terminal: "t2" });
  assert.deepEqual(findNode(isl, "grid-t2-clean").content, { mod: "gh44-desk", props: { part: "clean", member: "t2" } });
  assert.equal(findNode(isl, "grid-t2-body").active, "grid-t2-term");
  assert.equal(findNode(tree, "grid-t3-body").active, "grid-t3-clean");
});

test("demo grid islands draw the comp's session, never a terminal block (demo ids can match real terminals)", () => {
  const tree = getCanvasTree({ tab: tab({ layout: "grid" }), team: bigTeam, isRightOpen: true, isDemo: true });
  assert.deepEqual(findNode(tree, "grid-t4-term").content, { mod: "gh44-desk", props: { part: "term", member: "t4" } });
  assert.ok(!JSON.stringify(tree).includes('"terminal"'));
});

test("grid with a diff: the stage island (showing the diff) is the first cell and no member has the focus line", () => {
  const tree = getCanvasTree({ tab: tab({ layout: "grid", diff: { path: "a.js" } }), team: bigTeam, isRightOpen: true, stageBody: "diff" });
  assert.deepEqual(cells(rows(tree)[0]), ["stage-isl", "grid-t1"]);
  assert.equal(findNode(tree, "stage-isl").hidden, false);
  assert.equal(findNode(tree, "stage-body").active, "diff");
  assert.equal(tree.children.filter((c) => c.id === "stage-isl").length, 0, "the stage island sits in a row, not twice");
  const line = getTokens({ appearance: "dark" }).color.islandBorder;
  for (const m of bigTeam) assert.equal(findNode(tree, getGridIslandId(m.id)).border.color, line);
});

test("grid: a lone member gets one island", () => {
  const tree = getCanvasTree({ tab: tab({ layout: "grid" }), team: [{ id: "t1" }], isRightOpen: true });
  assert.deepEqual(rows(tree).map(cells), [["grid-t1"]]);
});

test("the grid's shape key: the focus and the right island change it, modes and Herdr's read-back do not", () => {
  const key = ({ focus = "t1", isRightOpen = true, modes = {} } = {}) => getShapeKey({
    canvas: getCanvasTree({ tab: tab({ layout: "grid", focus }), team: bigTeam, isRightOpen, modes }), isRightOpen,
  });
  const base = key();
  assert.notEqual(key({ focus: "t2" }), base, "the focus line moves, so Grid rewrites");
  assert.notEqual(key({ isRightOpen: false }), base);
  assert.equal(key({ modes: { t2: "clean" } }), base, "a mode is a layout.select, not a rewrite");
  const canvas = getCanvasTree({ tab: tab({ layout: "grid" }), team: bigTeam, isRightOpen: true });
  const readBack = JSON.parse(JSON.stringify(canvas));
  findNode(readBack, "grid-row-0").gap = 4;
  findNode(readBack, "grid-t1-body").active = "grid-t1-clean";
  assert.equal(getShapeKey({ canvas: readBack, isRightOpen: true }), getShapeKey({ canvas, isRightOpen: true }));
  assert.notEqual(key(), getShapeKey({ canvas: getCanvasTree({ tab: tab(), team: bigTeam, isRightOpen: true }), isRightOpen: true }), "Stage and Grid differ");
});

test("stack selections: the stage body, and each grid island's terminal or clean view", () => {
  const canvas = getCanvasTree({ tab: tab({ layout: "grid" }), team: bigTeam.slice(0, 2), isRightOpen: true });
  assert.deepEqual(getStackSelections({ canvas, stageBody: "term", modes: { t3: "clean" } }), [
    { stack: "stage-body", child: "term" },
    { stack: "grid-t1-body", child: "grid-t1-term" },
    { stack: "grid-t3-body", child: "grid-t3-clean" },
  ]);
  assert.deepEqual(getStackSelections({ canvas: getCanvasTree({ tab: tab(), team, isRightOpen: true }), stageBody: "clean" }), [{ stack: "stage-body", child: "clean" }]);
});

test("Focus: the stage alone, whatever the right island", () => {
  for (const isRightOpen of [true, false]) {
    const tree = getCanvasTree({ tab: tab({ layout: "focus" }), team: bigTeam, isRightOpen });
    assert.deepEqual(shown(tree), ["stage-isl"]);
    assert.equal(tree.type, "column");
  }
});

test("⌘⇧L cycles Stage, Grid, Focus, round", () => {
  assert.equal(getNextLayout("stage"), "grid");
  assert.equal(getNextLayout("grid"), "focus");
  assert.equal(getNextLayout("focus"), "stage");
  assert.equal(getNextLayout(undefined), "grid");
});

test("⤢ goes to Focus and back to the layout before it", () => {
  assert.equal(getMaximizeLayout({ layout: "stage" }), "focus");
  assert.equal(getMaximizeLayout({ layout: "grid", prevLayout: "stage" }), "focus");
  assert.equal(getMaximizeLayout({ layout: "focus", prevLayout: "grid" }), "grid");
  assert.equal(getMaximizeLayout({ layout: "focus", prevLayout: "focus" }), "stage");
  assert.equal(getMaximizeLayout({ layout: "focus" }), "stage");
});

test("nesting depth: Stage and Focus fit a host argument (layout.set), Grid needs the file write", () => {
  assert.equal(getNestingDepth({ a: [{ b: 1 }] }), 3);
  assert.equal(getNestingDepth("x"), 0);
  const depth = (t, isStageInTab = true) => getNestingDepth({ layout: replaceCanvas({ layout: LAYOUT, canvas: getCanvasTree({ tab: t, team: bigTeam, isRightOpen: true, isStageInTab }), isRightOpen: true }) });
  // Round 5: the pane frame's border and focus objects live in the Pane gaps option, so the tab
  // block's pane is flat and Stage and Focus go through layout.set (about 30 ms, not 107).
  assert.ok(depth(tab()) <= HOST_ARG_MAX_DEPTH);
  assert.ok(depth(tab({ layout: "focus" })) <= HOST_ARG_MAX_DEPTH);
  assert.ok(depth(tab(), false) <= HOST_ARG_MAX_DEPTH);
  assert.ok(depth(tab({ layout: "grid" })) > HOST_ARG_MAX_DEPTH);
});

test("every Pane gaps choice draws the stage's pane frame: border and focus line", () => {
  const gaps = LAYOUT.options.pane_gaps;
  for (const { value } of gaps.choices) {
    const pane = gaps.set[value]?.term?.content?.pane;
    assert.ok(pane?.border?.width === 1, value);
    assert.deepEqual(pane?.focus, { width: 1, color: "ansi5" }, value);
  }
});

import { getRegionBoxes } from "../gh44-omnia/mods/gh44-desk/model/deskLayout.js";

test("region boxes lay the Desk layout out over the window: side, tab row, canvas, right, status", () => {
  const canvas = getCanvasTree({ tab: tab({ focus: "t2" }), team, isRightOpen: true });
  const layout = replaceCanvas({ layout: LAYOUT, canvas, isRightOpen: true });
  const boxes = getRegionBoxes({ layout, width: 1440, height: 922 });
  assert.deepEqual(boxes.side, { x: 0, y: 0, width: 272, height: 922 });
  // The side stack shows the sidebar, not the rail.
  assert.ok(boxes.sidebar);
  assert.equal(boxes.rail, undefined);
  // 1px divider after the side; the desk row pads 8px left and right.
  assert.deepEqual(boxes.tabrow, { x: 273, y: 0, width: 1167, height: 40 });
  assert.deepEqual(boxes.status, { x: 273, y: 890, width: 1167, height: 32 });
  assert.deepEqual(boxes.desk, { x: 273, y: 40, width: 1167, height: 850 });
  assert.equal(boxes.canvas.x, 281);
  assert.equal(boxes.right.width, 344);
  // Canvas, gap 8 plus the row's 1px divider, right island, 8px padding.
  assert.equal(boxes.canvas.width + 9 + boxes.right.width, 1167 - 16);
  // The stage over the 120px tiles strip; the hidden empty desk has no box.
  assert.equal(boxes.tiles.height, TILES_STRIP_PX);
  assert.equal(boxes["stage-isl"].height + TILES_STRIP_PX, 850);
  assert.equal(boxes.empty, undefined);
  // Inside the stage island's 1px border: the head, then the body showing the terminal.
  assert.deepEqual(boxes.stagehead, { x: 282, y: 41, width: boxes.canvas.width - 2, height: 40 });
  assert.ok(boxes.term);
  assert.equal(boxes.clean, undefined);
});

test("region boxes: the right island closed puts the tiles column beside the stage, Grid gives each island a box", () => {
  const closed = replaceCanvas({ layout: LAYOUT, canvas: getCanvasTree({ tab: tab({ focus: "t2" }), team, isRightOpen: false }), isRightOpen: false });
  const a = getRegionBoxes({ layout: closed, width: 1440, height: 922 });
  assert.equal(a.right, undefined);
  assert.equal(a.tiles.width, TILES_COLUMN_PX);
  assert.equal(a["stage-isl"].x + a["stage-isl"].width, a.tiles.x);
  const grid = replaceCanvas({ layout: LAYOUT, canvas: getCanvasTree({ tab: tab({ layout: "grid" }), team, isRightOpen: true }), isRightOpen: true });
  const b = getRegionBoxes({ layout: grid, width: 1440, height: 922 });
  assert.equal(b["stage-isl"], undefined);
  const [g1, g2, g3] = ["t1", "t2", "t3"].map((id) => b[getGridIslandId(id)]);
  // Two columns beside the right island: t1 and t2 side by side, t3 under t1 at the column width.
  assert.equal(g1.y, g2.y);
  assert.equal(g2.x, g1.x + g1.width + 8);
  assert.equal(g3.x, g1.x);
  assert.equal(g3.width, g1.width);
  assert.equal(g3.y, g1.y + g1.height + 8);
});

test("region boxes read padding as one number or [vertical, horizontal] and weights as shares", () => {
  const boxes = getRegionBoxes({
    layout: { id: "r", type: "row", padding: 10, gap: 4, children: [
      { id: "a", type: "block", size: { px: 100 } },
      { id: "b", type: "column", size: { weight: 1 }, padding: [2, 6], children: [{ id: "b1", type: "block" }] },
      { id: "c", type: "block", size: { weight: 3 } },
      { id: "d", type: "block", hidden: true },
    ] },
    width: 528,
    height: 120,
  });
  assert.deepEqual(boxes.a, { x: 10, y: 10, width: 100, height: 100 });
  // 528 - 20 padding - 100 - 2 gaps of 4 = 400, shared 1:3.
  assert.deepEqual(boxes.b, { x: 114, y: 10, width: 100, height: 100 });
  assert.deepEqual(boxes.b1, { x: 120, y: 12, width: 88, height: 96 });
  assert.deepEqual(boxes.c, { x: 218, y: 10, width: 300, height: 100 });
  assert.equal(boxes.d, undefined);
});
