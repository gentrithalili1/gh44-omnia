// Round 6 item 5: the sidebar's sections dock as gh44-omnia's lists do (r6-sections-dock.png). The
// tree splits into panes, one per section; the last open one takes the free height, so folded
// sections after it sit at the bottom; open sections before it get a fair part of the room.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  getSidebarTree, getDeskTerminals, getTreePanes, getPaneSpot, getPaneBoxes, getPaneAt, getPaneHeights, FOLD, TREE_PANE, PANE_KEYS,
} from "../gh44-omnia/mods/gh44-desk/model/sidebar.js";
import { getRowBox } from "../gh44-omnia/mods/gh44-desk/model/treeNav.js";
import { getDeskWorld } from "../gh44-omnia/mods/gh44-desk/model/world.js";
import { getDemoInput, getDemoSidebar } from "../gh44-omnia/mods/gh44-desk/model/demo.js";

const NOW = Date.parse("2026-12-20T12:00:00Z");

/** @param {{ side?: string, fold?: Record<string, boolean> }} [params] */
const treeOf = ({ side = "sections", fold = {} } = {}) => {
  const input = getDemoInput({ now: NOW });
  const extras = getDemoSidebar({ started: null });
  return getSidebarTree({
    side, world: getDeskWorld(input), terminals: getDeskTerminals(input), ports: extras.ports, closed: extras.closed, git: extras.git,
    fold: { [FOLD.closed]: true, ...fold }, lens: "spaces", views: [],
  });
};

test("Sections: a pane per section, its rows under it, the last open one marked", () => {
  const panes = getTreePanes(treeOf({ fold: { [FOLD.spaces]: true, [FOLD.terms]: true } }));
  assert.deepEqual(panes.map((p) => p.key), ["sec-spaces", "sec-agents", "sec-terms"]);
  assert.deepEqual(panes.map((p) => p.isOpen), [false, true, false]);
  assert.deepEqual(panes.map((p) => p.isLastOpen), [false, true, false], "Agents takes the height: Terminals docks under it");
  assert.equal(panes[0].rows.length, 0);
  assert.equal(panes[2].rows.length, 0);
  assert.ok(panes[1].rows.length > 0 && panes[1].rows.every((r) => r.kind !== "section"));
  assert.ok(panes.every((p) => PANE_KEYS.includes(p.key)), "every pane has a scroll handle made in init");
});

test("Sections: with every section folded none takes the height, so the heads stack on top", () => {
  const panes = getTreePanes(treeOf({ fold: { [FOLD.spaces]: true, [FOLD.agents]: true, [FOLD.terms]: true } }));
  assert.deepEqual(panes.map((p) => p.isLastOpen), [false, false, false]);
});

test("Merged and a search are one pane without a head", () => {
  const panes = getTreePanes(treeOf({ side: "merged" }));
  assert.equal(panes.length, 1);
  assert.equal(panes[0].key, TREE_PANE);
  assert.equal(panes[0].head, null);
  assert.ok(PANE_KEYS.includes(TREE_PANE));
});

test("a row's spot: its pane and index among the pane's scroll children; a head is -1", () => {
  const rows = treeOf();
  const panes = getTreePanes(rows);
  const agents = panes[1];
  assert.deepEqual(getPaneSpot({ panes, key: "sec-agents" }), { pane: agents, at: -1 });
  const third = agents.rows[2];
  assert.equal(getPaneSpot({ panes, key: third.key })?.at, 2);
  assert.equal(getPaneSpot({ panes, key: "gone" }), null);
});

test("pane boxes run down the tree; the point picks the pane it falls in, else the nearest", () => {
  const panes = getTreePanes(treeOf({ fold: { [FOLD.spaces]: true, [FOLD.terms]: true } }));
  const heights = { "sec-spaces": 30, "sec-agents": 30, "sec-terms": 30 };
  const boxes = getPaneBoxes({ panes, paneH: { "sec-spaces": 30, "sec-agents": 500, "sec-terms": 30 }, heights, padTop: 4 });
  assert.deepEqual(boxes, [
    { key: "sec-spaces", top: 4, bodyTop: 34, bottom: 34 },
    { key: "sec-agents", top: 34, bodyTop: 64, bottom: 534 },
    { key: "sec-terms", top: 534, bodyTop: 564, bottom: 564 },
  ]);
  assert.equal(getPaneAt({ boxes, y: 200 })?.key, "sec-agents");
  assert.equal(getPaneAt({ boxes, y: 0 })?.key, "sec-spaces");
  assert.equal(getPaneAt({ boxes, y: 900 })?.key, "sec-terms");
  assert.equal(getPaneAt({ boxes: [], y: 10 }), null);
});

// Three heads of 30, rows of 20 each: Spaces 3 rows (60), Agents 30 rows (600), Terminals 2 rows (40).
const SIZED = (() => {
  const rows = treeOf();
  const panes = getTreePanes(rows).map((p) => ({ ...p, rows: p.rows.slice(0, { "sec-spaces": 3, "sec-agents": 30, "sec-terms": 2 }[p.key]) }));
  const heights = Object.fromEntries(panes.flatMap((p) => [[p.head?.key ?? "", 30], ...p.rows.map((r) => [r.key, 20])]));
  return { panes, heights };
})();

test("the split: short sections show whole, the long one gets the rest; the last open is left to flex", () => {
  const { panes, heights } = SIZED;
  // 90 of heads, 60 + 40 of short rows: Agents gets 500 - 90 - 100 = 310 (its head on top).
  const out = getPaneHeights({ panes, heights, pads: {}, avail: 500, rowH: 28 });
  assert.deepEqual(out, { "sec-spaces": 90, "sec-agents": 340 });
});

test("the split: when nothing fits, the open sections share evenly", () => {
  const { panes, heights } = SIZED;
  // Room 150 - 90 = 60 for three: 20 each, less than any section's rows.
  const out = getPaneHeights({ panes, heights, pads: {}, avail: 150, rowH: 28 });
  assert.deepEqual(out, { "sec-spaces": 50, "sec-agents": 50 });
});

test("the split: unmeasured rows count rowH, pads add to a section, and no tree height gives nothing", () => {
  const { panes } = SIZED;
  const out = getPaneHeights({ panes, heights: {}, pads: { "sec-spaces": 4 }, avail: 2000, rowH: 28 });
  assert.equal(out["sec-spaces"], 28 + 3 * 28 + 4);
  assert.equal(getPaneHeights({ panes, heights: {}, pads: {}, avail: 0, rowH: 28 })["sec-spaces"], undefined);
});

test("a row's box adds where its pane's scroll area starts (before)", () => {
  const rows = [{ kind: "empty", key: "a", depth: 0, text: "a" }, { kind: "empty", key: "b", depth: 0, text: "b" }];
  const base = { rows, key: "b", heights: { a: 20, b: 20 }, origin: { x: 0, y: 100 }, padTop: 0, padX: 8, indent: 18, width: 240, scrollY: 0, zoom: 1 };
  assert.equal(getRowBox(/** @type {any} */ (base))?.top, 120);
  assert.equal(getRowBox(/** @type {any} */ ({ ...base, before: 64 }))?.top, 184);
});
