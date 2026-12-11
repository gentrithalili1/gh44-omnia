import { test } from "node:test";
import assert from "node:assert/strict";
import { getSpaceGroupMove, getSectionGroupMove, getGroupDropHint } from "../gh44-omnia/mods/gh44-agents/groupDrag.js";
import { moveSection } from "../gh44-omnia/mods/gh44-agents/views.js";

// Herdr's spaces in order: two checkouts with worktrees, a plain one, and one on another machine.
const SPACES = [
  { id: "a", name: "A", machine: null, parent: null },
  { id: "a1", name: "A1", machine: null, parent: "a" },
  { id: "a2", name: "A2", machine: null, parent: "a" },
  { id: "b", name: "B", machine: null, parent: null },
  { id: "b1", name: "B1", machine: null, parent: "b" },
  { id: "c", name: "C", machine: null, parent: null },
  { id: "vps/d", name: "D", machine: "vps", parent: null },
];
// Herdr's space.move: the space goes to a place (from 1) in the list.
const applyMove = (ids, { id, index }) => {
  const rest = ids.filter((x) => x !== id);
  return [...rest.slice(0, index - 1), id, ...rest.slice(index - 1)];
};
const ids = SPACES.map((s) => s.id);

test("a space group dropped on another moves its space with one space.move; moving down it lands after the target's worktrees", () => {
  const down = getSpaceGroupMove({ spaces: SPACES, from: "a", to: "b" });
  assert.deepEqual(down, { status: "move", id: "a", index: 5, isDown: true });
  // gh44-spaces' syncOrder brings a's worktrees after it next.
  assert.deepEqual(applyMove(ids, down), ["a1", "a2", "b", "b1", "a", "c", "vps/d"]);
  const up = getSpaceGroupMove({ spaces: SPACES, from: "c", to: "a" });
  assert.deepEqual(up, { status: "move", id: "c", index: 1, isDown: false });
  assert.deepEqual(applyMove(ids, up), ["c", "a", "a1", "a2", "b", "b1", "vps/d"]);
});

test("a worktree group moves only among its checkout's worktree groups", () => {
  const move = getSpaceGroupMove({ spaces: SPACES, from: "a1", to: "a2" });
  assert.deepEqual(move, { status: "move", id: "a1", index: 3, isDown: true });
  assert.deepEqual(applyMove(ids, move), ["a", "a2", "a1", "b", "b1", "c", "vps/d"]);
  assert.deepEqual(getSpaceGroupMove({ spaces: SPACES, from: "a1", to: "b1" }), { status: "otherParent", isWorktree: true });
  assert.deepEqual(getSpaceGroupMove({ spaces: SPACES, from: "a1", to: "b" }), { status: "otherParent", isWorktree: true });
  assert.deepEqual(getSpaceGroupMove({ spaces: SPACES, from: "c", to: "b1" }), { status: "otherParent", isWorktree: false });
});

test("a space group never moves onto itself, into another machine, or when a space is gone", () => {
  assert.deepEqual(getSpaceGroupMove({ spaces: SPACES, from: "a", to: "a" }), { status: "same" });
  assert.deepEqual(getSpaceGroupMove({ spaces: SPACES, from: "c", to: "vps/d" }), { status: "otherMachine" });
  assert.deepEqual(getSpaceGroupMove({ spaces: SPACES, from: "gone", to: "a" }), { status: "same" });
});

test("a worktree whose checkout is on another machine is a checkout of its own, as the list shows it", () => {
  const spaces = [{ id: "m", name: "M", machine: "vps", parent: null }, { id: "w", name: "W", machine: null, parent: "m" }, { id: "x", name: "X", machine: null, parent: null }];
  assert.deepEqual(getSpaceGroupMove({ spaces, from: "w", to: "x" }), { status: "move", id: "w", index: 3, isDown: true });
});

const SECTIONS = [
  { id: "s1", name: "One", color: "ansi4", parentId: null },
  { id: "s2", name: "Two", color: "ansi2", parentId: null },
  { id: "s2a", name: "Two A", color: "ansi3", parentId: "s2" },
  { id: "s2b", name: "Two B", color: "ansi5", parentId: "s2" },
  { id: "s3", name: "Three", color: "ansi6", parentId: null },
];
const VIEWS = [{ id: "v", name: "V", sections: SECTIONS }];
const moved = (from, to) => {
  const move = getSectionGroupMove({ sections: SECTIONS, from, to });
  if (move.status !== "move") return move.status;
  return moveSection({ views: VIEWS, viewId: "v", sectionId: move.sectionId, to: move.to })[0].sections.map((s) => s.id);
};

test("a section header dropped on a sibling's moves the section there (before it moving up, after it moving down)", () => {
  assert.deepEqual(moved("s1", "s3"), ["s2", "s2a", "s2b", "s3", "s1"]);
  assert.deepEqual(moved("s3", "s1"), ["s3", "s1", "s2", "s2a", "s2b"]);
  assert.deepEqual(moved("s1", "s2"), ["s2", "s2a", "s2b", "s1", "s3"]);
  assert.deepEqual(moved("s2b", "s2a"), ["s1", "s2", "s2b", "s2a", "s3"]);
  assert.deepEqual(getSectionGroupMove({ sections: SECTIONS, from: "s3", to: "s1" }), { status: "move", sectionId: "s3", to: 0, isDown: false });
});

test("a section moves only among its siblings, never onto itself", () => {
  assert.equal(moved("s2a", "s1"), "otherSection");
  assert.equal(moved("s1", "s2a"), "otherSection");
  assert.equal(moved("s1", "s1"), "same");
  assert.equal(moved("gone", "s1"), "same");
});

test("the drag says what a drop on a group does, or why it can't", () => {
  assert.deepEqual(getGroupDropHint({ move: { status: "move", id: "a", index: 5, isDown: true }, toName: "B" }), { isAllowed: true, text: "Move after B" });
  assert.deepEqual(getGroupDropHint({ move: { status: "move", sectionId: "s3", to: 0, isDown: false }, toName: "One" }), { isAllowed: true, text: "Move before One" });
  assert.deepEqual(getGroupDropHint({ move: { status: "same" }, toName: "A" }), { isAllowed: false, text: "Already here" });
  assert.deepEqual(getGroupDropHint({ move: { status: "otherMachine" }, toName: "D" }), { isAllowed: false, text: "Spaces stay on their machine" });
  assert.deepEqual(getGroupDropHint({ move: { status: "otherParent", isWorktree: true }, toName: "B" }), { isAllowed: false, text: "Worktrees stay under their checkout" });
  assert.deepEqual(getGroupDropHint({ move: { status: "otherParent", isWorktree: false }, toName: "B1" }), { isAllowed: false, text: "Drop on a space beside it" });
  assert.deepEqual(getGroupDropHint({ move: { status: "otherSection" }, toName: "Two A" }), { isAllowed: false, text: "Drop on a section beside it" });
});
