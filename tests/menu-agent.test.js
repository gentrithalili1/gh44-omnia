import { test } from "node:test";
import assert from "node:assert/strict";
import { getMenuAgent } from "../gh44-omnia/mods/gh44-agents/menuAgent.js";

const lead = { address: "t1", pane: "p1", space: "s1", pinned: false };
const keptChild = { address: "t2", pane: "p2", space: "s1", pinned: false };

test("getMenuAgent: a listed agent is itself", () => {
  assert.deepEqual(getMenuAgent({ agents: [lead], terminals: [], address: "t1" }), lead);
});

// readModel leaves a lead's nested sub-agents out of its list: the menu must still find them.
test("getMenuAgent: a lead's kept child (in agents(), nested under its lead) is found", () => {
  assert.deepEqual(getMenuAgent({ agents: [lead, keptChild], terminals: [], address: "t2" }), keptChild);
});

test("getMenuAgent: a live child with no pane is found by its terminal, so Close kills it", () => {
  const terminals = [{ address: "t3", state: "live" }];
  assert.deepEqual(getMenuAgent({ agents: [lead], terminals, address: "t3" }), { address: "t3", pane: null, space: null, pinned: false });
});

test("getMenuAgent: a finished or unknown terminal is gone", () => {
  assert.equal(getMenuAgent({ agents: [lead], terminals: [{ address: "t4", state: "finished" }], address: "t4" }), null);
  assert.equal(getMenuAgent({ agents: [lead], terminals: [], address: "nope" }), null);
});
