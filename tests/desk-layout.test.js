import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  getCanvasTree, getCanvasShape, getShapeKey, getStageBodyChild, getTileOrientation, replaceCanvas, findNode, isRightShown,
  TILES_STRIP_PX, TILES_COLUMN_PX, NODE,
} from "../gh44-omnia/mods/gh44-desk/model/deskLayout.js";
import { getTokens } from "../gh44-omnia/mods/gh44-desk/model/tokens.js";

const LAYOUT = JSON.parse(readFileSync(new URL("../gh44-omnia/layouts/gh44-desk.json", import.meta.url), "utf8"));
const team = [{ id: "t1" }, { id: "t2" }, { id: "t3" }];
const tab = (extra = {}) => ({ id: "team:t1", kind: "team", root: "t1", focus: "t1", layout: "stage", ...extra });
/** @param {any} tree */
const shown = (tree) => tree.children.filter((c) => !c.hidden).map((c) => c.id);

test("stage with the right island open: the stage over a 120px tiles strip", () => {
  const tree = getCanvasTree({ tab: tab(), team, isRightOpen: true });
  assert.equal(tree.id, "canvas");
  assert.equal(tree.type, "column");
  assert.deepEqual(shown(tree), ["stage-isl", "tiles"]);
  const tiles = findNode(tree, "tiles");
  assert.equal(tiles.size.px, TILES_STRIP_PX);
  assert.equal(TILES_STRIP_PX, 120);
  assert.deepEqual(tiles.content, { mod: "gh44-desk", props: { part: "tiles" } });
});

test("stage with the right island closed: the stage beside a 272px tiles column plus its gap", () => {
  const tree = getCanvasTree({ tab: tab(), team, isRightOpen: false });
  assert.equal(tree.type, "row");
  assert.deepEqual(shown(tree), ["stage-isl", "tiles"]);
  assert.equal(findNode(tree, "tiles").size.px, TILES_COLUMN_PX);
  assert.equal(TILES_COLUMN_PX, 280);
});

test("the stage island keeps the agent block, the clean and diff blocks and its head", () => {
  const isl = findNode(getCanvasTree({ tab: tab(), team, isRightOpen: true }), "stage-isl");
  assert.equal(isl.radius, 8);
  assert.deepEqual(findNode(isl, "term").content, { agent: "focused" });
  assert.deepEqual(findNode(isl, "stagehead").content, { mod: "gh44-desk", props: { part: "stagehead" } });
  assert.deepEqual(findNode(isl, "stage-body").children.map((c) => c.id), ["term", "clean", "diff"]);
  assert.equal(isl.border.color, getTokens({ appearance: "dark" }).color.focusLine);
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
  assert.equal(getCanvasShape({ tab: { id: "shell:t9", kind: "shell", term: "t9" }, team: [], isRightOpen: true }).shape, "empty");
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

test("the shape key does not change with the stage member, the stage body or the team order", () => {
  const key = (t, extra = {}) => getShapeKey({ canvas: getCanvasTree({ tab: t, team, isRightOpen: true, ...extra }), isRightOpen: true });
  const base = key(tab());
  assert.equal(key(tab({ focus: "t2" })), base);
  assert.equal(key(tab({ focus: "t3" }), { stageBody: "clean" }), base);
  assert.equal(getShapeKey({ canvas: getCanvasTree({ tab: tab(), team: [...team].reverse(), isRightOpen: true }), isRightOpen: true }), base);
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
