import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  getMorphKey, getTileBoxes, getMorphRegions, getMorphPlan, withFlight, DIFF_REGION,
} from "../gh44-omnia/mods/gh44-desk/model/morph.js";
import { getCanvasTree, replaceCanvas, getRegionBoxes, getGridIslandId, TILES_LINK_PX } from "../gh44-omnia/mods/gh44-desk/model/deskLayout.js";
import { getFlightBox } from "../gh44-omnia/mods/gh44-desk/model/motion.js";

const LAYOUT = JSON.parse(readFileSync(new URL("../gh44-omnia/layouts/gh44-desk.json", import.meta.url), "utf8"));
// The lead t1 with two children.
const team = [{ id: "t1", lead: null }, { id: "t2", lead: "t1" }, { id: "t3", lead: "t1" }];
const tab = (extra = {}) => ({ id: "team:t1", kind: "team", root: "t1", focus: "t1", layout: "stage", ...extra });
const WINDOW = { width: 1440, height: 922 };

/** @param {{ tab: any, team?: any[], isRightOpen?: boolean }} wish */
const regionsOf = ({ tab: t, team: m = team, isRightOpen = true }) => {
  const layout = replaceCanvas({ layout: LAYOUT, canvas: getCanvasTree({ tab: t, team: m, isRightOpen }), isRightOpen });
  return getMorphRegions({ boxes: getRegionBoxes({ layout, ...WINDOW }), tab: t, team: m, isRightOpen });
};
const names = (list) => list.map((r) => r.name);

test("the morph key changes with the tab, the stage member, the layout and the diff, not with the team", () => {
  const base = getMorphKey({ tab: tab(), team });
  assert.notEqual(getMorphKey({ tab: tab({ focus: "t2" }), team }), base);
  assert.notEqual(getMorphKey({ tab: tab({ layout: "grid" }), team }), base);
  assert.notEqual(getMorphKey({ tab: tab({ diff: { path: "a.js" } }), team }), base);
  assert.notEqual(getMorphKey({ tab: tab({ id: "team:t9", root: "t9" }), team: [{ id: "t9" }] }), base);
  assert.equal(getMorphKey({ tab: tab(), team: [...team, { id: "t4", lead: "t1" }] }), base);
  // A focus that left the team counts as the lead (getStageFocus).
  assert.equal(getMorphKey({ tab: tab({ focus: "gone" }), team }), base);
  assert.equal(getMorphKey({ tab: null, team: [] }), "none");
  assert.equal(getMorphKey({ tab: { id: "shell:t80", kind: "shell", term: "t80" }, team: [] }), "shell|shell:t80");
});

test("tile boxes: equal tiles 8px apart after the band, 20px when linked", () => {
  const strip = getTileBoxes({ block: { x: 0, y: 500, width: 808, height: 120 }, count: 2, orientation: "strip" });
  assert.deepEqual(strip, [{ x: 0, y: 508, width: 400, height: 112 }, { x: 408, y: 508, width: 400, height: 112 }]);
  const linked = getTileBoxes({ block: { x: 0, y: 500, width: 808, height: 132 }, count: 2, orientation: "strip", isLinked: true });
  assert.equal(linked[0].y, 500 + 8 + TILES_LINK_PX);
  assert.equal(linked[0].height, 112);
  const column = getTileBoxes({ block: { x: 600, y: 40, width: 280, height: 208 }, count: 3, orientation: "column" });
  assert.deepEqual(column.map((b) => [b.x, b.y, b.width, b.height]), [[608, 40, 272, 64], [608, 112, 272, 64], [608, 184, 272, 64]]);
  assert.deepEqual(getTileBoxes({ block: { x: 0, y: 0, width: 10, height: 10 }, count: 0, orientation: "strip" }), []);
});

test("regions on Stage: the stage member on the stage island, the others on their tiles in tree order", () => {
  const regions = regionsOf({ tab: tab({ focus: "t2" }) });
  assert.deepEqual(names(regions), ["t2", "t1", "t3"]);
  assert.equal(regions[0].isStage, true);
  assert.equal(regions[1].box.y, regions[2].box.y);
  assert.ok(regions[1].box.x < regions[2].box.x);
  assert.ok(regions[1].box.y > regions[0].box.y + regions[0].box.height);
});

test("regions with a diff: the diff on the stage, the whole team on the tiles", () => {
  const regions = regionsOf({ tab: tab({ diff: { path: "bin/omnia-task" } }) });
  assert.deepEqual(names(regions), [DIFF_REGION, "t1", "t2", "t3"]);
  assert.equal(regions[0].kind, "diff");
  assert.equal(regions[0].id, "bin/omnia-task");
});

test("regions in Grid, Focus, a shell tab and the empty desk", () => {
  const grid = regionsOf({ tab: tab({ layout: "grid" }) });
  assert.deepEqual(names(grid), ["t1", "t2", "t3"]);
  assert.ok(grid.every((r) => !r.isStage));
  assert.deepEqual(names(regionsOf({ tab: tab({ layout: "focus", focus: "t3" }) })), ["t3"]);
  const shell = regionsOf({ tab: { id: "shell:t80", kind: "shell", term: "t80" }, team: [] });
  assert.deepEqual(shell.map((r) => [r.name, r.kind, r.id]), [["shell:t80", "shell", "t80"]]);
  assert.deepEqual(regionsOf({ tab: null, team: [] }), []);
});

test("a tile click: the new member flies from its tile to the stage, on top; the old one to its tile", () => {
  const before = regionsOf({ tab: tab({ focus: "t1" }) });
  const after = regionsOf({ tab: tab({ focus: "t2" }) });
  const plan = getMorphPlan({ before, after });
  assert.ok(plan.every((g) => g.ghost === "move"));
  const t2 = plan.at(-1);
  assert.equal(t2.name, "t2");
  assert.equal(t2.isStage, true);
  assert.deepEqual(t2.from, before.find((r) => r.name === "t2").box);
  assert.deepEqual(t2.to, after.find((r) => r.name === "t2").box);
  const t1 = plan.find((g) => g.name === "t1");
  assert.deepEqual(t1.from, before.find((r) => r.name === "t1").box);
  assert.equal(t1.isStage, false);
});

test("a tab switch: the old tab's regions fade out over the new ones fading in", () => {
  const before = regionsOf({ tab: tab() });
  const other = [{ id: "t9", lead: null }];
  const after = regionsOf({ tab: tab({ id: "team:t9", root: "t9", focus: "t9" }), team: other });
  const plan = getMorphPlan({ before, after });
  assert.deepEqual(plan.map((g) => [g.ghost, g.name]), [["enter", "t9"], ["exit", "t1"], ["exit", "t2"], ["exit", "t3"]]);
  assert.ok(plan.every((g) => g.from === g.to || JSON.stringify(g.from) === JSON.stringify(g.to)));
});

test("Stage to Grid: every member moves to its island; nothing in place draws a ghost", () => {
  const before = regionsOf({ tab: tab() });
  const after = regionsOf({ tab: tab({ layout: "grid" }) });
  const plan = getMorphPlan({ before, after });
  assert.deepEqual(plan.map((g) => g.name).sort(), ["t1", "t2", "t3"]);
  const t3 = plan.find((g) => g.name === "t3");
  assert.equal(t3.to.width, after.find((r) => r.name === "t3").box.width);
  assert.deepEqual(getMorphPlan({ before: after, after }), []);
});

test("opening a diff: the diff appears on the stage and the stage member joins the tiles", () => {
  const before = regionsOf({ tab: tab({ focus: "t2" }) });
  const after = regionsOf({ tab: tab({ focus: "t2", diff: { path: "a.js" } }) });
  const plan = getMorphPlan({ before, after });
  assert.equal(plan[0].ghost, "enter");
  assert.equal(plan[0].name, DIFF_REGION);
  const t2 = plan.find((g) => g.name === "t2");
  assert.equal(t2.ghost, "move");
  assert.equal(t2.isStage, false);
});

test("a morph that cuts in starts its moving regions where the running ghosts are", () => {
  const before = regionsOf({ tab: tab({ focus: "t1" }) });
  const after = regionsOf({ tab: tab({ focus: "t2" }) });
  const flight = { ghosts: getMorphPlan({ before, after }), at: 1000, duration: 260 };
  const mid = withFlight({ regions: after, flight, now: 1130 });
  const g = flight.ghosts.find((x) => x.name === "t2");
  assert.deepEqual(mid.find((r) => r.name === "t2").box, getFlightBox({ from: g.from, to: g.to, elapsed: 130, duration: 260 }));
  // Landed, or no flight: the regions as they are.
  assert.deepEqual(withFlight({ regions: after, flight, now: 2000 }), after);
  assert.deepEqual(withFlight({ regions: after, flight: null, now: 0 }), after);
});

test("grid islands are found by their island id", () => {
  const layout = replaceCanvas({ layout: LAYOUT, canvas: getCanvasTree({ tab: tab({ layout: "grid" }), team, isRightOpen: false }), isRightOpen: false });
  const boxes = getRegionBoxes({ layout, ...WINDOW });
  const regions = getMorphRegions({ boxes, tab: tab({ layout: "grid" }), team, isRightOpen: false });
  assert.deepEqual(regions.map((r) => r.box), ["t1", "t2", "t3"].map((id) => boxes[getGridIslandId(id)]));
});

import { getMorphSlowFactor, MORPH_SLOW_MS, MORPH_SLOW_MAX } from "../gh44-omnia/mods/gh44-desk/model/morph.js";

test("the render check's slow factor holds for a minute and stays within bounds", () => {
  assert.equal(getMorphSlowFactor({ slow: null, now: 0 }), 1);
  assert.equal(getMorphSlowFactor({ slow: { factor: 20, at: 1000 }, now: 2000 }), 20);
  assert.equal(getMorphSlowFactor({ slow: { factor: 20, at: 1000 }, now: 1000 + MORPH_SLOW_MS + 1 }), 1);
  assert.equal(getMorphSlowFactor({ slow: { factor: 500, at: 0 }, now: 0 }), MORPH_SLOW_MAX);
  assert.equal(getMorphSlowFactor({ slow: { factor: 0.1, at: 0 }, now: 0 }), 1);
  assert.equal(getMorphSlowFactor({ slow: { factor: "x", at: 0 }, now: 0 }), 1);
});
