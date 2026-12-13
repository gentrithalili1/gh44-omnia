import { test } from "node:test";
import assert from "node:assert/strict";
import { getLabelRank, sortByRank, getRankDrop, getRankLabels } from "../gh44-omnia/mods/gh44-agents/ranks.js";

test("a row's rank is its terminal's omnia.rank label; missing or not a number: unranked", () => {
  assert.equal(getLabelRank({ "omnia.rank": "2.5" }), 2.5);
  assert.equal(getLabelRank({ "omnia.rank": "" }), null);
  assert.equal(getLabelRank({ "omnia.rank": "x" }), null);
  assert.equal(getLabelRank({ "omnia.rank.v1": "3" }), null);
  assert.equal(getLabelRank(undefined), null);
});

test("ranked rows come first by rank; unranked keep their order after them", () => {
  const items = [{ id: "a", rank: null }, { id: "b", rank: 2 }, { id: "c", rank: null }, { id: "d", rank: 1 }];
  assert.deepEqual(sortByRank({ items, rankOf: (x) => x.rank }).map((x) => x.id), ["d", "b", "a", "c"]);
});

const rows = (spec) => spec.map(([id, rank]) => ({ id, rank }));

test("a drop beside the dragged row's own place moves nothing", () => {
  const list = rows([["a", 1], ["b", 2], ["c", 3]]);
  assert.deepEqual(getRankDrop({ rows: list, id: "b", slot: 1 }), { status: "same" });
  assert.deepEqual(getRankDrop({ rows: list, id: "b", slot: 2 }), { status: "same" });
  assert.deepEqual(getRankDrop({ rows: list, id: "gone", slot: 0 }), { status: "same" });
});

test("among ranked rows, only the dragged row gets a rank, between its new neighbours", () => {
  const list = rows([["a", 1], ["b", 2], ["c", 3]]);
  assert.deepEqual(getRankDrop({ rows: list, id: "c", slot: 0 }), { status: "move", ranks: [{ id: "c", rank: 0 }] });
  assert.deepEqual(getRankDrop({ rows: list, id: "a", slot: 2 }), { status: "move", ranks: [{ id: "a", rank: 2.5 }] });
  assert.deepEqual(getRankDrop({ rows: list, id: "a", slot: 3 }), { status: "move", ranks: [{ id: "a", rank: 4 }] });
});

test("a drop among unranked rows ranks the ones it lands after too, so they stay ahead of it", () => {
  const list = rows([["a", null], ["b", null], ["c", null]]);
  assert.deepEqual(getRankDrop({ rows: list, id: "a", slot: 2 }), { status: "move", ranks: [{ id: "b", rank: 1 }, { id: "a", rank: 2 }] });
  assert.deepEqual(getRankDrop({ rows: list, id: "c", slot: 0 }), { status: "move", ranks: [{ id: "c", rank: 1 }] });
  const mixed = rows([["a", 5], ["b", 6], ["c", null], ["d", null]]);
  assert.deepEqual(getRankDrop({ rows: mixed, id: "b", slot: 4 }), { status: "move", ranks: [{ id: "c", rank: 6 }, { id: "d", rank: 7 }, { id: "b", rank: 8 }] });
  assert.deepEqual(getRankDrop({ rows: mixed, id: "d", slot: 2 }), { status: "move", ranks: [{ id: "d", rank: 7 }] });
});

test("each rank becomes one omnia.rank label on its terminal; null takes it off", () => {
  assert.deepEqual(getRankLabels([{ id: "t1", rank: 1.5 }, { id: "t2", rank: null }]), [
    { terminal: "t1", labels: ["omnia.rank=1.5"] },
    { terminal: "t2", labels: ["omnia.rank="] },
  ]);
});

test("neighbours of equal rank can't be split: the whole ranked part of the group is renumbered in its new order", () => {
  const list = rows([["x", 1], ["y", 1], ["z", 2], ["w", 3]]);
  assert.deepEqual(getRankDrop({ rows: list, id: "w", slot: 1 }), { status: "move", ranks: [{ id: "x", rank: 1 }, { id: "w", rank: 2 }, { id: "y", rank: 3 }, { id: "z", rank: 4 }] });
  const withUnranked = rows([["x", 1], ["y", 1], ["u", null]]);
  assert.deepEqual(getRankDrop({ rows: withUnranked, id: "u", slot: 1 }), { status: "move", ranks: [{ id: "x", rank: 1 }, { id: "u", rank: 2 }, { id: "y", rank: 3 }] });
});
