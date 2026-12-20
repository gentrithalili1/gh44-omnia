import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  SLIDE, getCompEase, getSlideAt, isSlideActive, withSlideRest, getSideSlide, getRightOpenStart, getRightCloseStart, getSpacerAt,
  getSideContentWidth, isRightLaidOpen,
} from "../gh44-omnia/mods/gh44-desk/model/slide.js";
import { findNode, getRegionBoxes } from "../gh44-omnia/mods/gh44-desk/model/deskLayout.js";

const LAYOUT = JSON.parse(readFileSync(new URL("../gh44-omnia/layouts/gh44-desk.json", import.meta.url), "utf8"));
const SIZE = { width: 1440, height: 922 };
/** @param {any} layout @param {string} id @param {(n: any) => any} patch */
const patch = (layout, id, fn) => JSON.parse(JSON.stringify(layout), function (_k, v) {
  return v && typeof v === "object" && v.id === id ? fn(v) : v;
});
const boxesOf = (layout) => getRegionBoxes({ layout, ...SIZE });

test("the comp's ease runs ahead early and lands exactly on its ends", () => {
  assert.equal(getCompEase(0), 0);
  assert.equal(getCompEase(1), 1);
  assert.equal(getCompEase(-1), 0);
  assert.equal(getCompEase(2), 1);
  // cubic-bezier(0.2, 0, 0, 1) is past 80% of the way at half time and rises the whole way.
  assert.ok(getCompEase(0.5) > 0.8);
  let last = 0;
  for (let i = 1; i <= 50; i += 1) {
    const y = getCompEase(i / 50);
    assert.ok(y >= last, `rises at ${i}`);
    last = y;
  }
});

test("a slide's value: whole px on the curve, its end at its duration, at once without one", () => {
  assert.equal(SLIDE.ms, 180);
  assert.equal(getSlideAt({ from: 272, to: 56, elapsed: 0 }), 272);
  assert.equal(getSlideAt({ from: 272, to: 56, elapsed: 180 }), 56);
  assert.equal(getSlideAt({ from: 272, to: 56, elapsed: 500 }), 56);
  const mid = getSlideAt({ from: 272, to: 56, elapsed: 90 });
  assert.ok(mid < 272 - 216 * 0.8 && mid > 56, String(mid));
  assert.equal(Number.isInteger(getSlideAt({ from: 0, to: 333, elapsed: 37 })), true);
  assert.equal(getSlideAt({ from: 0, to: 344, elapsed: 0, duration: 0 }), 344);
});

test("a slide holds while it is fresh; a stale or malformed one does not", () => {
  const slide = { id: "side-1", kind: "side", at: 1000 };
  assert.equal(isSlideActive({ slide, now: 1100 }), true);
  assert.equal(isSlideActive({ slide, now: 1000 + SLIDE.staleMs }), false);
  assert.equal(isSlideActive({ slide: null, now: 1100 }), false);
  assert.equal(isSlideActive({ slide: { kind: "side" }, now: 1100 }), false);
});

test("the tiles follow the right island as laid out while a right slide runs, else the wish", () => {
  const closing = { id: "right-1", kind: "right", at: 1000, isLaidOpen: true };
  assert.equal(isRightLaidOpen({ slide: closing, isOpen: false, now: 1100 }), true);
  assert.equal(isRightLaidOpen({ slide: { ...closing, isLaidOpen: false }, isOpen: true, now: 1100 }), false);
  assert.equal(isRightLaidOpen({ slide: closing, isOpen: false, now: 1000 + SLIDE.staleMs }), false);
  assert.equal(isRightLaidOpen({ slide: { id: "side-1", kind: "side", at: 1000 }, isOpen: true, now: 1100 }), true);
  assert.equal(isRightLaidOpen({ slide: { id: "right-2", kind: "right", at: 1000 }, isOpen: true, now: 1100 }), true);
  assert.equal(isRightLaidOpen({ slide: null, isOpen: false, now: 1100 }), false);
});

test("the layout carries the spacer hidden, and every rest state hides it", () => {
  const spacer = findNode(LAYOUT, SLIDE.spacer);
  assert.equal(spacer.hidden, true);
  assert.equal(spacer.type, "column");
  // In the desk row, right in front of the right island.
  const desk = findNode(LAYOUT, "desk");
  const ids = desk.children.map((c) => c.id);
  assert.equal(ids.indexOf(SLIDE.spacer) + 1, ids.indexOf("right"));
  const shown = patch(LAYOUT, SLIDE.spacer, (n) => ({ ...n, hidden: false, size: { px: 120 } }));
  const rest = withSlideRest(shown);
  assert.equal(findNode(rest, SLIDE.spacer).hidden, true);
  assert.deepEqual(findNode(rest, SLIDE.spacer).size, { px: 0 });
  // The tree passed in stays as it was.
  assert.equal(findNode(shown, SLIDE.spacer).hidden, false);
  // A hidden spacer takes no room: the canvas is as wide as without it.
  const without = patch(LAYOUT, "desk", (n) => ({ ...n, children: n.children.filter((c) => c.id !== SLIDE.spacer) }));
  assert.equal(boxesOf(LAYOUT).canvas.width, boxesOf(without).canvas.width);
});

test("collapse: the rail shows at once, the stack steps 272 → 56, the canvas pins at its width beside the rail", () => {
  const plan = getSideSlide({ layout: LAYOUT, isCollapsed: true, sidebarPx: 272, size: SIZE });
  assert.equal(plan.child, "rail");
  assert.equal(plan.from, 272);
  assert.equal(plan.to, 56);
  const railed = patch(LAYOUT, "side", (n) => ({ ...n, active: "rail", size: { px: 56 } }));
  assert.equal(plan.pin, Math.round(boxesOf(railed).canvas.width));
  // 216px wider than beside the sidebar.
  assert.equal(plan.pin - Math.round(boxesOf(LAYOUT).canvas.width), 216);
});

test("expand: back to the width the sidebar was dragged to, the canvas pinned at its width there", () => {
  const railed = patch(LAYOUT, "side", (n) => ({ ...n, active: "rail", size: { px: 56 } }));
  const plan = getSideSlide({ layout: railed, isCollapsed: false, sidebarPx: 320, size: SIZE });
  assert.deepEqual({ child: plan.child, from: plan.from, to: plan.to }, { child: "sidebar", from: 56, to: 320 });
  const wide = patch(LAYOUT, "side", (n) => ({ ...n, size: { px: 320 } }));
  assert.equal(plan.pin, Math.round(boxesOf(wide).canvas.width));
  // No remembered width: the comp's 272.
  assert.equal(getSideSlide({ layout: railed, isCollapsed: false, sidebarPx: null, size: SIZE }).to, 272);
  // Not the Desk layout.
  assert.equal(getSideSlide({ layout: { id: "root", type: "row", children: [] }, isCollapsed: true, size: SIZE }), null);
});

test("opening: the first frame pins the canvas at its open width and pushes the island just past the window", () => {
  const start = getRightOpenStart({ layout: LAYOUT, size: SIZE });
  const rest = boxesOf(LAYOUT);
  const first = boxesOf(start.layout);
  // The canvas already has the width it keeps once the island is in.
  assert.equal(findNode(start.layout, "canvas").size.px, Math.round(rest.canvas.width));
  assert.equal(Math.round(first.canvas.width), Math.round(rest.canvas.width));
  // The island is out of sight: its left edge at the window's right edge, its width unchanged.
  assert.ok(first.right.x >= SIZE.width - 0.5, String(first.right.x));
  assert.equal(first.right.width, 344);
  assert.equal(start.spacing, 9);
  assert.equal(start.from, Math.ceil(SIZE.width - rest.right.x));
});

test("the spacer for an island offset: shown at offset minus the row's spacing, hidden under it", () => {
  assert.deepEqual(getSpacerAt({ offset: 352, spacing: 9 }), { isShown: true, px: 343 });
  assert.deepEqual(getSpacerAt({ offset: 9, spacing: 9 }), { isShown: true, px: 0 });
  assert.deepEqual(getSpacerAt({ offset: 8, spacing: 9 }), { isShown: false, px: 0 });
  // Each offset puts the island exactly that far right of where it rests.
  const restX = boxesOf(LAYOUT).right.x;
  const pinned = patch(LAYOUT, "canvas", (n) => ({ ...n, size: { px: Math.round(boxesOf(LAYOUT).canvas.width) } }));
  for (const offset of [9, 100, 352]) {
    const at = getSpacerAt({ offset, spacing: 9 });
    const tree = patch(pinned, SLIDE.spacer, (n) => ({ ...n, hidden: !at.isShown, size: { px: at.px } }));
    assert.ok(Math.abs(boxesOf(tree).right.x - (restX + offset)) < 1, `offset ${offset}`);
  }
});

test("closing: the canvas holds its width while the island slides out past the window", () => {
  const plan = getRightCloseStart({ layout: LAYOUT, size: SIZE });
  const rest = boxesOf(LAYOUT);
  assert.equal(plan.pin, Math.round(rest.canvas.width));
  assert.equal(plan.spacing, 9);
  assert.equal(plan.to, Math.ceil(SIZE.width - rest.right.x));
});

test("the side's content keeps its rest width only during a side slide", () => {
  const side = { id: "s", kind: "side", at: 1000 };
  assert.equal(getSideContentWidth({ slide: side, now: 1050, isRail: true }), 56);
  assert.equal(getSideContentWidth({ slide: side, now: 1050, isRail: false, sidebarPx: 300 }), 300);
  assert.equal(getSideContentWidth({ slide: side, now: 1050, isRail: false, sidebarPx: null }), 272);
  assert.equal(getSideContentWidth({ slide: { ...side, kind: "right" }, now: 1050, isRail: false }), null);
  assert.equal(getSideContentWidth({ slide: null, now: 1050, isRail: true }), null);
});
