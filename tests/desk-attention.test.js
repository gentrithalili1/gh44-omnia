import { test } from "node:test";
import assert from "node:assert/strict";
import { getAttention } from "../gh44-omnia/mods/gh44-desk/model/attention.js";
import { getDeskWorld } from "../gh44-omnia/mods/gh44-desk/model/world.js";
import { getDemoInput } from "../gh44-omnia/mods/gh44-desk/model/demo.js";

const m = (id, state, since) => ({ id, state, since });

test("attention: needs you and blocked only, oldest wait first", () => {
  const members = [m("a", "needs", 30), m("b", "working", 1), m("c", "blocked", 10), m("d", "needs", 20), m("e", "done", 5)];
  assert.deepEqual(getAttention({ members }).map((x) => x.id), ["c", "d", "a"]);
});

test("attention: a wait with no start goes last; equal waits keep the world's order", () => {
  const members = [m("a", "needs", null), m("b", "needs", 7), m("c", "blocked", 7)];
  assert.deepEqual(getAttention({ members }).map((x) => x.id), ["b", "c", "a"]);
});

test("attention on the demo world: the comp's order (herdr-theme 11m, clean-view 6m, learn tidy 2m)", () => {
  const world = getDeskWorld(getDemoInput({ now: 1_800_000_000_000 }));
  assert.deepEqual(getAttention({ members: world.members }).map((x) => x.label), ["2 · herdr-theme", "2 · clean-view", "learn tidy"]);
});
