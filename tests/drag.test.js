import { test } from "node:test";
import assert from "node:assert/strict";
import { getDropHint, getEdgeDirection, getScrollStep, getMoveToast, getStaysUnderHint, EDGE_ZONE } from "../gh44-omnia/mods/gh44-agents/drag.js";

test("getDropHint: a move under a lead names it", () => {
  assert.deepEqual(getDropHint({ move: { status: "move", from: null, label: "omnia.lead=t1" }, toName: "Lead", fromName: null }), { isAllowed: true, text: "Move under Lead" });
});

test("getDropHint: a move out names the old lead", () => {
  assert.deepEqual(getDropHint({ move: { status: "move", from: "t1", label: "omnia.lead=none" }, toName: null, fromName: "Lead" }), { isAllowed: true, text: "Remove from Lead" });
});

test("getDropHint: blocked moves say why", () => {
  assert.deepEqual(getDropHint({ move: { status: "same" }, toName: "Lead", fromName: "Lead" }), { isAllowed: false, text: "Already under Lead" });
  assert.deepEqual(getDropHint({ move: { status: "same" }, toName: null, fromName: null }), { isAllowed: false, text: "Not under a lead" });
  assert.deepEqual(getDropHint({ move: { status: "cycle" }, toName: "Kid", fromName: null }), { isAllowed: false, text: "Can't go under its own agent" });
  assert.equal(getDropHint({ move: { status: "remote" }, toName: "X", fromName: null }).isAllowed, false);
  assert.equal(getDropHint({ move: { status: "unknown" }, toName: "X", fromName: null }).isAllowed, false);
});

test("getEdgeDirection: top and bottom zones scroll, the middle and far away don't", () => {
  assert.equal(getEdgeDirection({ y: 5, height: 400 }), -1);
  assert.equal(getEdgeDirection({ y: -20, height: 400 }), -1);
  assert.equal(getEdgeDirection({ y: 200, height: 400 }), 0);
  assert.equal(getEdgeDirection({ y: 400 - EDGE_ZONE + 2, height: 400 }), 1);
  assert.equal(getEdgeDirection({ y: 600, height: 400 }), 0);
  assert.equal(getEdgeDirection({ y: 5, height: 40 }), 0);
});

test("getScrollStep: down reveals the first group cut off below", () => {
  assert.equal(getScrollStep({ heights: [100, 100, 100, 100], offset: 0, viewport: 250, direction: 1 }), 2);
  assert.equal(getScrollStep({ heights: [100, 100], offset: 0, viewport: 250, direction: 1 }), null);
});

test("getScrollStep: up reveals the last group cut off above", () => {
  assert.equal(getScrollStep({ heights: [100, 100, 100, 100], offset: 150, viewport: 200, direction: -1 }), 1);
  assert.equal(getScrollStep({ heights: [100, 100], offset: 0, viewport: 150, direction: -1 }), null);
});

test("getMoveToast: under, out and undo", () => {
  assert.equal(getMoveToast({ agentName: "a", toName: "L", fromName: null }), "Moved a under L");
  assert.equal(getMoveToast({ agentName: "a", toName: null, fromName: "L" }), "Removed a from L");
  assert.equal(getMoveToast({ agentName: "a", toName: "L", fromName: "M", isUndo: true }), "Moved a back under L");
  assert.equal(getMoveToast({ agentName: "a", toName: null, fromName: "L", isUndo: true }), "Moved a back out of L");
});

test("a lead's agent dragged anywhere but among its lead's agents stays under its lead", () => {
  assert.deepEqual(getStaysUnderHint({ leadName: "Ana" }), { isAllowed: false, text: "Stays under Ana" });
});
