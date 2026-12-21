// Sidebar sections resized by hand: the drag's heights and how the split uses the saved ones.
import { test } from "node:test";
import assert from "node:assert/strict";
import { getSplitKey, getSplitSizes, readSectionHeights, scaleHeights, startSplit } from "../gh44-omnia/mods/gh44-desk/model/sectionSplit.js";
import { getPaneHeights } from "../gh44-omnia/mods/gh44-desk/model/sidebar.js";

const KEYS = ["sec-spaces", "sec-agents", "sec-terms"];
/** @param {string[]} openKeys @returns {any[]} */
const panesOf = (openKeys) => KEYS.map((key) => ({
  key, head: { key: `${key}-h` }, isOpen: openKeys.includes(key), isLastOpen: openKeys.at(-1) === key,
  rows: openKeys.includes(key) ? Array.from({ length: 10 }, (_, i) => ({ key: `${key}-${i}` })) : [],
}));
const heights = Object.fromEntries(KEYS.map((key) => [`${key}-h`, 30]));
const paneH = { "sec-spaces": 130, "sec-agents": 230, "sec-terms": 180 };
const split = (/** @type {any} */ params) => /** @type {any} */ (startSplit({ paneH, heights, y: 500, ...params }));

test("a line resizes the open section right above it, when an open one is below", () => {
  const keys = (/** @type {string[]} */ open) => KEYS.map((_, index) => getSplitKey({ panes: panesOf(open), index }));
  assert.deepEqual(keys(KEYS), [null, "sec-spaces", "sec-agents"]);
  assert.deepEqual(keys(["sec-spaces", "sec-terms"]), [null, "sec-spaces", null]);
  assert.deepEqual(keys(["sec-agents"]), [null, null, null]);
});

test("a drag moves height between the two sections at the line; the third keeps its own", () => {
  const spaces = split({ panes: panesOf(KEYS), key: "sec-spaces" });
  assert.deepEqual(getSplitSizes({ split: spaces, y: 540, rowH: 28 }), { "sec-spaces": 140, "sec-agents": 160 });
  // Terminals is the last open one: it takes the rest, so its height is not kept.
  const agents = split({ panes: panesOf(KEYS), key: "sec-agents" });
  assert.deepEqual(getSplitSizes({ split: agents, y: 480, rowH: 28 }), { "sec-spaces": 100, "sec-agents": 180 });
});

test("a drag stops at two rows on both sides, and one already shorter gives nothing", () => {
  const s = split({ panes: panesOf(KEYS), key: "sec-spaces" });
  assert.deepEqual(getSplitSizes({ split: s, y: 0, rowH: 28 }), { "sec-spaces": 56, "sec-agents": 244 });
  assert.deepEqual(getSplitSizes({ split: s, y: 2000, rowH: 28 }), { "sec-spaces": 244, "sec-agents": 56 });
  const short = split({ panes: panesOf(KEYS), key: "sec-spaces", paneH: { ...paneH, "sec-spaces": 50 } });
  assert.equal(getSplitSizes({ split: short, y: 0, rowH: 28 })["sec-spaces"], 20);
});

test("with a folded section between, the line takes from the next open one", () => {
  const s = split({ panes: panesOf(["sec-spaces", "sec-terms"]), key: "sec-spaces" });
  assert.equal(s.next, "sec-terms");
  assert.deepEqual(getSplitSizes({ split: s, y: 510, rowH: 28 }), { "sec-spaces": 110 });
  assert.equal(split({ panes: panesOf(["sec-agents"]), key: "sec-agents" }), null);
});

test("the split gives a section its height set by hand, and shares the rest as before", () => {
  const base = { panes: panesOf(KEYS), heights, pads: {}, avail: 690, rowH: 28 };
  // 690 less 90 of heads: 600. Spaces takes 100; Agents fits its share of the 500 left at 250.
  assert.deepEqual(getPaneHeights({ ...base, fixed: { "sec-spaces": 100 } }), { "sec-spaces": 130, "sec-agents": 280 });
  assert.deepEqual(getPaneHeights({ ...base, fixed: { "sec-spaces": 100, "sec-agents": 150 } }), { "sec-spaces": 130, "sec-agents": 180 });
  // The last open section takes what is left, whatever was saved for it.
  assert.deepEqual(getPaneHeights({ ...base, panes: panesOf(["sec-spaces", "sec-agents"]), fixed: { "sec-spaces": 100, "sec-agents": 150 } }), { "sec-spaces": 130 });
});

test("in a short window the saved heights give way, so every open section stays in view", () => {
  const out = getPaneHeights({ panes: panesOf(KEYS), heights, pads: {}, avail: 330, rowH: 28, fixed: { "sec-spaces": 400, "sec-agents": 400 } });
  // 240 of room: Spaces leaves two rows (56) for each of the other two, Agents for Terminals.
  assert.deepEqual(out, { "sec-spaces": 30 + 128, "sec-agents": 30 + 56 });
});

test("saved heights: bad values are dropped, and zoom scales them", () => {
  assert.deepEqual(readSectionHeights({ "sec-spaces": 90, "sec-agents": "x", "sec-terms": -1 }), { "sec-spaces": 90 });
  assert.deepEqual(readSectionHeights(null), {});
  assert.deepEqual(scaleHeights({ heights: { a: 100 }, by: 1.5 }), { a: 150 });
});
