import { test } from "node:test";
import assert from "node:assert/strict";
import { getSlotRestoreWrite, getSlotTerminal } from "../gh44-omnia/mods/gh44-desk/model/slotRestore.js";

const slot = (t, id = `adopt:p:${t}`) => ({ id, type: "block", size: { weight: 2 }, content: { mod: "gh44-desk", props: { part: "clean", member: t, slot: true } } });
const term = (t) => ({ id: `adopt:p:${t}`, type: "block", content: { terminal: t } });
const doc = (root) => ({ spaces: [{ id: "s1", tabs: [{ id: "tab1", root }] }] });

test("a slot block names its terminal; a terminal block, a links band and a plain mod block do not", () => {
  assert.equal(getSlotTerminal(slot("t1")), "t1");
  assert.equal(getSlotTerminal({ id: "omnia-slot:t2", type: "block", content: { mod: "gh44-desk" } }), "t2");
  assert.equal(getSlotTerminal(term("t1")), null);
  assert.equal(getSlotTerminal({ id: "omnia-links:t1/0/0/2", type: "block", content: { mod: "gh44-desk", props: { part: "links" } } }), null);
  assert.equal(getSlotTerminal({ id: "adopt:p:t3", type: "block", content: { mod: "other" } }), null);
});

test("no slot: nothing to write", () => {
  assert.equal(getSlotRestoreWrite({ value: doc({ type: "row", children: [term("t1")] }), live: new Set(["t1"]) }), null);
});

test("a live agent's slot becomes its terminal in place and gets its tab and keep back", () => {
  const write = getSlotRestoreWrite({ value: doc({ type: "row", children: [term("t1"), slot("t2")] }), live: new Set(["t1", "t2"]) });
  assert.deepEqual(write.value.spaces[0].tabs[0].root.children[1], { id: "adopt:p:t2", type: "block", content: { terminal: "t2" }, size: { weight: 2 } });
  assert.deepEqual(write.after, [
    { method: "terminal.label", params: { terminal: "t2", labels: { "herdr.space": "s1", "herdr.tab": "tab1" } } },
    { method: "terminal.keep", params: { terminal: "t2", keep: true } },
  ]);
});

test("an ended agent's slot goes and its split folds into the pane left", () => {
  const value = doc({ type: "column", children: [term("t1"), { type: "row", size: { px: 230 }, children: [term("t3"), slot("t2", "omnia-slot:t2")] }] });
  const write = getSlotRestoreWrite({ value, live: new Set(["t1", "t3"]) });
  assert.deepEqual(write.value.spaces[0].tabs[0].root.children[1], { ...term("t3"), size: { px: 230 } });
  assert.deepEqual(write.after, []);
});

test("a slot of a terminal that has a pane already goes", () => {
  const write = getSlotRestoreWrite({ value: doc({ type: "row", children: [term("t2"), slot("t2", "omnia-slot:t2")] }), live: new Set(["t2"]) });
  assert.deepEqual(write.value.spaces[0].tabs[0].root.children, [term("t2")]);
});
