import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  getCanvasTree, getCanvasShape, getShapeKey, replaceCanvas, findNode,
  getStackSelections, getNestingDepth, HOST_ARG_MAX_DEPTH,
  NODE, getStageFocus, isAgentOnStage, getStageTerminal, TAB_CONTENT, canDeskWriteLayout, DESK_LAYOUT,
  getRightNode, isRightShown, withRight,
} from "../gh44-omnia/mods/gh44-desk/model/deskLayout.js";
import { getTokens } from "../gh44-omnia/mods/gh44-desk/model/tokens.js";

const LAYOUT = JSON.parse(readFileSync(new URL("../gh44-omnia/layouts/gh44-desk.json", import.meta.url), "utf8"));
const team = [{ id: "t1" }, { id: "t2" }, { id: "t3" }];
const tab = (extra = {}) => ({ id: "team:t1", kind: "team", root: "t1", focus: "t1", ...extra });
/** @param {any} tree */
const shown = (tree) => tree.children.filter((c) => !c.hidden).map((c) => c.id);

test("round 6: Stage is the tab's own panes, no card, no head above them and no tiles", () => {
  const tree = getCanvasTree({ tab: tab({ focus: "t2" }), team });
  assert.equal(tree.id, "canvas");
  assert.equal(tree.type, "column");
  assert.deepEqual(shown(tree), ["stage-body"]);
  assert.equal(tree.border, undefined);
  assert.equal(findNode(tree, "stagehead").hidden, true);
  assert.equal(findNode(tree, "tiles"), null);
  assert.equal(findNode(tree, "stage-isl"), null);
});

test("round 6: every pane of the tab block has its own Desk head, a lone pane too", () => {
  const term = findNode(getCanvasTree({ tab: tab(), team }), "term");
  assert.deepEqual(term.content, TAB_CONTENT);
  assert.equal(TAB_CONTENT.tab, "active");
  // The header's content names no part: main.js picks panehead from its { pane } props.
  assert.deepEqual(TAB_CONTENT.pane.header, { content: { mod: "gh44-desk" }, height: 40 });
  assert.equal(TAB_CONTENT.pane.lone, true);
  assert.deepEqual(findNode(getCanvasTree({ tab: tab(), team }), "stage-body").children.map((c) => c.id), ["term", "solo"]);
});

test("a paneless stage member keeps the agent block in a card; the switch is a rewrite (round 4)", () => {
  const paned = getCanvasTree({ tab: tab(), team });
  const paneless = getCanvasTree({ tab: tab(), team, isStageInTab: false });
  assert.deepEqual(findNode(paneless, "solo").content, { agent: "focused" });
  assert.deepEqual(findNode(paneless, "term").content, TAB_CONTENT);
  assert.equal(findNode(paneless, "stage-body").active, "solo");
  assert.deepEqual(shown(paneless), ["stagehead", "stage-body"]);
  assert.notEqual(getShapeKey(paned), getShapeKey(paneless));
  assert.equal(isAgentOnStage(paneless), true);
  assert.equal(isAgentOnStage(paned), true);
});

test("no tab: the empty desk shows and the stage body stays in the tree, hidden (06 change 37)", () => {
  const tree = getCanvasTree({ tab: null, team: [] });
  assert.deepEqual(shown(tree), ["empty"]);
  assert.equal(findNode(tree, "stage-body").hidden, true);
  assert.equal(tree.border, undefined);
  assert.deepEqual(findNode(tree, "empty").content.props, { part: "empty" });
  assert.equal(getCanvasShape({ tab: { id: "shell:t9", kind: "shell" }, team: [] }).shape, "empty");
});

test("a shell tab: its panes with their heads, or a paneless terminal in a card, demo mode drawing the comp's shell", () => {
  const shell = { id: "shell:t9", kind: "shell", term: "t9" };
  assert.deepEqual(getCanvasShape({ tab: shell, team: [] }), { shape: "shell" });
  // A paned shell shows its Herdr tab; a paneless one its own terminal block.
  const paned = getCanvasTree({ tab: shell, team: [] });
  assert.deepEqual(findNode(paned, "term").content, TAB_CONTENT);
  assert.deepEqual(shown(paned), ["stage-body"]);
  const live = getCanvasTree({ tab: shell, team: [], isStageInTab: false });
  assert.deepEqual(shown(live), ["stagehead", "stage-body"]);
  assert.deepEqual(findNode(live, "solo").content, { terminal: "t9" });
  assert.equal(findNode(live, "stage-body").active, "solo");
  assert.equal(getStageTerminal(live), "t9");
  assert.equal(isAgentOnStage(live), false);
  const demo = getCanvasTree({ tab: shell, team: [], isDemo: true });
  assert.deepEqual(findNode(demo, "solo").content, { mod: "gh44-desk", props: { part: "shell", term: "t9" } });
  assert.equal(getStageTerminal(demo), null);
  // Another terminal or a team tab is a rewrite.
  const other = getCanvasTree({ tab: { ...shell, id: "shell:t8", term: "t8" }, team: [], isStageInTab: false });
  const teamTree = getCanvasTree({ tab: tab(), team });
  assert.notEqual(getShapeKey(live), getShapeKey(other));
  assert.notEqual(getShapeKey(live), getShapeKey(teamTree));
  assert.deepEqual(getCanvasTree({ tab: shell, team: [], isStageInTab: false }), live);
  assert.ok(getNestingDepth({ layout: replaceCanvas({ layout: LAYOUT, canvas: live }) }) <= HOST_ARG_MAX_DEPTH);
});

test("the stage shows its agent with a team tab, not with no tab", () => {
  assert.equal(isAgentOnStage(getCanvasTree({ tab: tab(), team })), true);
  assert.equal(isAgentOnStage(getCanvasTree({ tab: null, team: [] })), false);
  assert.equal(getStageTerminal(getCanvasTree({ tab: tab(), team })), null);
});

test("round 8: one team layout: the same canvas whatever the team's size, and a stored layout (Focus, Grid) is not read", () => {
  const key = (t, members = team) => getShapeKey(getCanvasTree({ tab: t, team: members }));
  assert.equal(key(tab(), [{ id: "t1" }]), key(tab()));
  assert.equal(key(tab({ layout: "focus" })), key(tab()));
  assert.equal(key(tab({ layout: "grid" })), key(tab()));
  assert.deepEqual(getCanvasShape({ tab: tab({ layout: "focus" }), team }), { shape: "stage" });
});

test("the shape key does not change with the stage member, the team order or the terminal's stage body read back", () => {
  const key = (t, extra = {}) => getShapeKey(getCanvasTree({ tab: t, team, ...extra }));
  const base = key(tab({ focus: "t2" }));
  assert.equal(key(tab({ focus: "t3" })), base);
  assert.equal(key(tab()), base);
  assert.equal(getShapeKey(getCanvasTree({ tab: tab({ focus: "t2" }), team: [...team].reverse() })), base);
  // A paneless stage member makes the stage a card: a rewrite.
  assert.notEqual(key(tab(), { isStageInTab: false }), base);
  // A focus that left the team falls back to the lead, as desk.js does.
  assert.equal(getStageFocus({ tab: tab({ focus: "t9" }), team }), "t1");
});

test("the shape key changes with a card's appearance and no tab", () => {
  const key = ({ t = tab(), members = team, appearance = "dark", isStageInTab = true } = {}) => getShapeKey(
    getCanvasTree({ tab: t, team: members, appearance, isStageInTab }),
  );
  const base = key();
  assert.notEqual(key({ t: null, members: [] }), base);
  assert.notEqual(key({ appearance: "light", isStageInTab: false }), key({ isStageInTab: false }));
});

test("a card's line is the focus line of its appearance", () => {
  const card = getCanvasTree({ tab: tab(), team, isStageInTab: false });
  assert.equal(card.radius, 8);
  assert.equal(card.border.color, getTokens({ appearance: "dark" }).color.focusLine);
  assert.deepEqual(findNode(card, "stagehead").content, { mod: "gh44-desk", props: { part: "stagehead" } });
  const light = getCanvasTree({ tab: tab(), team, isStageInTab: false, appearance: "light" });
  assert.equal(light.border.color, getTokens({ appearance: "light" }).color.focusLine);
});

test("the key of a tree read back with Herdr's extra fields matches the key written", () => {
  const canvas = getCanvasTree({ tab: tab(), team });
  const readBack = JSON.parse(JSON.stringify(canvas));
  readBack.gap = 0;
  findNode(readBack, "stage-body").active = "solo";
  findNode(readBack, "stage-body").size = { weight: 2 };
  findNode(readBack, "empty").hidden = true;
  readBack.children[1].hidden = false;
  assert.equal(getShapeKey(readBack), getShapeKey(canvas));
});

test("replacing the canvas keeps the rest of the layout", () => {
  const canvas = getCanvasTree({ tab: tab(), team, isStageInTab: false });
  const next = replaceCanvas({ layout: LAYOUT, canvas });
  assert.equal(findNode(next, "stagehead").hidden, false);
  assert.equal(findNode(LAYOUT, "stagehead").hidden, true, "the layout passed in is not changed");
  assert.deepEqual(findNode(next, "sidebar"), findNode(LAYOUT, "sidebar"));
  assert.deepEqual(next.floating, LAYOUT.floating);
  assert.equal(next.toast, "gh44-toasts");
  assert.deepEqual(findNode(next, "right"), findNode(LAYOUT, "right"));
  assert.equal(replaceCanvas({ layout: { id: "root", type: "row", children: [] }, canvas }), null);
});

test("the right panel opens and closes in the tree, keeping its width, the canvas and the side", () => {
  assert.deepEqual(findNode(LAYOUT, "right"), getRightNode({ isOpen: false }), "the file's block is the one the conductor adds");
  assert.equal(isRightShown(LAYOUT), false);
  const dragged = structuredClone(LAYOUT);
  findNode(dragged, "right").size = { px: 420 };
  const open = withRight({ layout: dragged, isOpen: true });
  assert.equal(isRightShown(open), true);
  assert.equal(isRightShown(dragged), false, "the layout passed in is not changed");
  assert.deepEqual(findNode(open, "right").size, { px: 420 });
  assert.deepEqual(findNode(open, "canvas"), findNode(LAYOUT, "canvas"));
  assert.deepEqual(findNode(open, "side"), findNode(LAYOUT, "side"));
  assert.deepEqual(withRight({ layout: open, isOpen: false }), dragged);
  const boxes = getRegionBoxes({ layout: open, width: 1440, height: 922 });
  assert.equal(boxes.right.width, 420);
  assert.equal(boxes.canvas.width, 1167 - 16 - 420 - 9);
});

test("a layout from before the right panel gets its block, last in the desk row", () => {
  const old = structuredClone(LAYOUT);
  const desk = findNode(old, "desk");
  desk.children = desk.children.filter((c) => c.id !== "right");
  assert.equal(isRightShown(old), false);
  const next = withRight({ layout: old, isOpen: true });
  assert.deepEqual(findNode(next, "desk").children.map((c) => c.id), ["canvas", "right"]);
  assert.deepEqual(findNode(next, "right"), getRightNode({ isOpen: true }));
  assert.ok(getNestingDepth({ layout: next }) <= HOST_ARG_MAX_DEPTH);
  assert.deepEqual(withRight({ layout: old, isOpen: false }), LAYOUT);
});

test("the layout file's canvas holds the nodes the conductor writes", () => {
  const ids = new Set(findNode(LAYOUT, "canvas").children.map((c) => c.id));
  for (const id of [NODE.stageHead, NODE.stageBody, NODE.empty]) assert.ok(ids.has(id), id);
  // Round 6: the file opens on the team's panes, the shape the conductor writes for a team tab.
  assert.deepEqual(findNode(LAYOUT, "canvas"), getCanvasTree({ tab: tab(), team }));
});

const bigTeam = [{ id: "t1", lead: null }, { id: "t3", lead: "t1" }, { id: "t2", lead: "t1" }, { id: "t4", lead: "t2" }, { id: "t5", lead: "t1" }];

test("a big team: the tab's panes", () => {
  const tree = getCanvasTree({ tab: tab(), team: bigTeam });
  assert.deepEqual(shown(tree), ["stage-body"]);
  assert.equal(tree.type, "column");
});

test("nesting depth: every canvas fits a host argument, so layout.set writes it", () => {
  assert.equal(getNestingDepth({ a: [{ b: 1 }] }), 3);
  assert.equal(getNestingDepth("x"), 0);
  const depth = (t, isStageInTab = true) => getNestingDepth({ layout: replaceCanvas({ layout: LAYOUT, canvas: getCanvasTree({ tab: t, team: bigTeam, isStageInTab }) }) });
  // Round 5: the pane frame's border and focus objects live in the Pane gaps option, so the tab
  // block's pane is flat and the stage goes through layout.set (about 30 ms, not 107). Round 6:
  // the pane header fits too (its content names no part), as does the paneless card.
  assert.ok(depth(tab()) <= HOST_ARG_MAX_DEPTH);
  assert.ok(depth(tab(), false) <= HOST_ARG_MAX_DEPTH);
});

test("every Pane gaps choice makes real gaps: an unseen frame the focus line takes, and no off (round 8)", () => {
  const gaps = LAYOUT.options.pane_gaps;
  for (const { value } of gaps.choices) {
    const pane = gaps.set[value]?.term?.content?.pane;
    // Round 8: each pane a window of its own on the chrome, no frame but the keyboard's focus line.
    // The frame is there unseen at the focus line's width, so focus never resizes a pane: in the
    // gaps' chrome, not clear, which would show the pane's dark base as a ring around a pane that
    // paints chrome (the team's lines: a band or the spine).
    assert.deepEqual(pane?.border, { width: 1, color: "chrome" }, value);
    assert.ok(Number(pane?.gap) >= 4, value);
    assert.deepEqual(pane?.focus, { width: 1, color: "ansi5" }, value);
    // Rounded by the frame's own radius, not corners: each pane block carries its own radius and
    // border (omnia-pane outline), which turns corners off, and the focus line then drew square.
    assert.ok(Number(pane?.radius) > 0, value);
    assert.equal(pane?.corners, undefined, value);
  }
});

import { getRegionBoxes } from "../gh44-omnia/mods/gh44-desk/model/deskLayout.js";

test("region boxes lay the Desk layout out over the window: side, tab row, canvas, status", () => {
  const canvas = getCanvasTree({ tab: tab({ focus: "t2" }), team });
  const layout = replaceCanvas({ layout: LAYOUT, canvas });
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
  // The right panel is closed: the canvas takes the desk row inside its 8px padding.
  assert.equal(boxes.right, undefined);
  assert.equal(boxes.canvas.width, 1167 - 16);
  // Round 6: the team's panes take the whole canvas; no head above them, no tiles, no empty desk.
  assert.equal(boxes["stage-body"].height, 850);
  assert.equal(boxes.stagehead, undefined);
  assert.equal(boxes.tiles, undefined);
  assert.equal(boxes.empty, undefined);
  assert.ok(boxes.term);
  // A paneless card: inside its 1px border, the head, then the body.
  const card = getRegionBoxes({ layout: replaceCanvas({ layout: LAYOUT, canvas: getCanvasTree({ tab: tab(), team, isStageInTab: false }) }), width: 1440, height: 922 });
  assert.deepEqual(card.stagehead, { x: 282, y: 41, width: card.canvas.width - 2, height: 40 });
  assert.ok(card.solo);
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

test("round 6: every Pane gaps choice patches a tab block, on every stage (a paneless agent, a shell)", () => {
  // Herdr refuses an option's content.pane on a node that is not a tab block, and every write fails.
  const gaps = LAYOUT.options.pane_gaps;
  const shell = { id: "shell:t9", kind: "shell", term: "t9" };
  const canvases = {
    stage: getCanvasTree({ tab: tab(), team }),
    paneless: getCanvasTree({ tab: tab(), team, isStageInTab: false }),
    shell: getCanvasTree({ tab: shell, team: [], isStageInTab: false }),
    demoShell: getCanvasTree({ tab: shell, team: [], isDemo: true }),
    empty: getCanvasTree({ tab: null, team: [] }),
  };
  assert.deepEqual(gaps.choices.map((c) => c.value), ["4", "8", "12"]);
  assert.equal(gaps.default, "8");
  for (const { value } of gaps.choices) {
    for (const [name, canvas] of Object.entries(canvases)) {
      const layout = replaceCanvas({ layout: LAYOUT, canvas });
      for (const [id, patch] of Object.entries(gaps.set[value] ?? {})) {
        if (!patch.content?.pane) continue;
        const node = findNode(layout, id);
        if (!node) continue;
        assert.equal(node.content?.tab, "active", `pane_gaps ${value}, ${name}: node ${id} is not a tab block`);
      }
    }
  }
});

test("round 6: a paneless stage selects its solo block, a paned one the tab block", () => {
  const paneless = getCanvasTree({ tab: tab(), team, isStageInTab: false });
  assert.deepEqual(getStackSelections(paneless), [{ stack: "stage-body", child: "solo" }]);
  assert.deepEqual(getStackSelections(getCanvasTree({ tab: tab(), team })), [{ stack: "stage-body", child: "term" }]);
  // Read back from Herdr without `active`: the first child, the tab block.
  const canvas = getCanvasTree({ tab: tab(), team });
  delete findNode(canvas, NODE.stageBody).active;
  assert.deepEqual(getStackSelections(canvas), [{ stack: "stage-body", child: "term" }]);
});

test("Desk writes the layout only while gh44-desk shows: never into gh44-omnia, even when layout() still has the canvas", () => {
  assert.equal(DESK_LAYOUT, "gh44-desk");
  assert.equal(canDeskWriteLayout({ name: "gh44-desk", layout: LAYOUT }), true);
  // Right after a switch away, layout() can still show Desk's tree: writing it put Desk into gh44-omnia.json,
  // where the layout:gh44-desk keys (⌘⇧N and the rest) never apply.
  assert.equal(canDeskWriteLayout({ name: "gh44-omnia", layout: LAYOUT }), false);
  assert.equal(canDeskWriteLayout({ name: null, layout: LAYOUT }), false);
  assert.equal(canDeskWriteLayout({ name: "gh44-desk", layout: { id: "root", type: "row", children: [] } }), false);
});
