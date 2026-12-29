import { test } from "node:test";
import assert from "node:assert/strict";
import { copyOrder, dropOrder, getGroupOrder, moveGroup } from "../gh44-omnia/mods/gh44-desk/model/githubOrder.js";

// The sections' order, per repo and view.
const DEFAULT = ["needs", "agent", "team", "wait", "draft", "rest"];
const at = { repo: "o/shop", view: "" };
const orderOf = (stored, rest = {}) => getGroupOrder({ stored, ...at, ...rest });
const move = (stored, id, edge, over, shown = DEFAULT) => moveGroup({ stored, ...at, shown, id, over, edge });

test("a moved section lands beside the other one, for its repo and view only", () => {
  const stored = move({}, "wait", "before", "agent");
  assert.deepEqual(orderOf(stored), ["needs", "wait", "agent", "team", "draft", "rest"]);
  assert.deepEqual(orderOf(move(stored, "needs", "after", "agent")), ["wait", "agent", "needs", "team", "draft", "rest"]);
  assert.deepEqual([orderOf(stored, { repo: "o/api" }), orderOf(stored, { view: "7" })], [DEFAULT, DEFAULT]);
  assert.deepEqual(move(stored, "wait", "before", "wait"), stored);
});

test("empty sections keep their place; the top and the end go past them", () => {
  const shown = ["agent", "wait", "rest"];
  assert.deepEqual(orderOf(move({}, "rest", "before", "wait", shown)), ["needs", "agent", "team", "rest", "wait", "draft"]);
  assert.deepEqual(orderOf(move({}, "rest", "before", "agent", shown)), ["rest", "needs", "agent", "team", "wait", "draft"], "on top stays on top");
  const swapped = move({}, "rest", "before", "agent", shown);
  assert.deepEqual(orderOf(move(swapped, "rest", "after", "wait", ["rest", "agent", "wait"])), DEFAULT);
  assert.deepEqual(move(swapped, "rest", "after", "wait", ["rest", "agent", "wait"]), {}, "the default order is not kept");
});

test("a section the store does not know takes its default place; junk is the default order", () => {
  assert.deepEqual(orderOf({ "o/shop": { "": ["rest", "gone", "needs", "agent", "wait", "draft"] } }), ["rest", "needs", "agent", "team", "wait", "draft"]);
  assert.deepEqual(orderOf({ "o/shop": { "": ["rest", "agent"] } }), ["needs", "rest", "agent", "team", "wait", "draft"]);
  for (const stored of [null, 3, { "o/shop": [] }, { "o/shop": { "": "x" } }]) assert.deepEqual(orderOf(stored), DEFAULT);
});

test("a new saved filter starts with the order on screen, keeps its own when saved again, and takes it along when removed", () => {
  const stored = move({}, "wait", "before", "needs");
  const saved = copyOrder({ stored, repo: "o/shop", view: "7", from: "", isNew: true });
  assert.deepEqual(orderOf(saved, { view: "7" }), orderOf(stored));
  assert.deepEqual(copyOrder({ stored: saved, repo: "o/shop", view: "7", from: "8", isNew: false }), saved);
  assert.deepEqual(dropOrder({ stored: saved, repo: "o/shop", view: "7" }), stored);
});
