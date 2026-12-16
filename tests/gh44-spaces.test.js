import { test } from "node:test";
import assert from "node:assert/strict";
import { getSpaceDrop, getSpaceRelease, isPastDragThreshold, DRAG_THRESHOLD, getWorktreeParents, getGoneRepo, getMissingMains } from "../gh44-omnia/mods/gh44-spaces/spaceOrder.js";
import { getSpaceSummaries } from "../gh44-omnia/mods/gh44-spaces/spaceSummary.js";
import { getMachineLabel, setMachineName } from "../gh44-omnia/mods/gh44-spaces/machineNames.js";
import { HUES, getNewSpaceColor, getHueFill } from "../gh44-omnia/mods/gh44-spaces/spaceColors.js";

const spaces = [
  { id: "a", machine: null },
  { id: "b", machine: null },
  { id: "c", machine: null },
  { id: "vps/d", machine: "vps" },
];

// Herdr's space.move: the space goes to a place (from 1) in the list.
const applyMove = (ids, { id, index }) => {
  const rest = ids.filter((x) => x !== id);
  return [...rest.slice(0, index - 1), id, ...rest.slice(index - 1)];
};
// What syncOrder then does: each worktree back under its checkout, in list order.
const reTree = (list, ids) => {
  const parentOf = new Map(list.map((s) => [s.id, s.parent ?? null]));
  return ids.filter((id) => !parentOf.get(id)).flatMap((id) => [id, ...ids.filter((k) => parentOf.get(k) === id)]);
};
// The order a drop leaves: its one space.move, then syncOrder.
const moved = (list, from, to) => {
  const drop = getSpaceDrop({ spaces: list, from, to });
  return drop.status === "move" ? reTree(list, applyMove(list.map((s) => s.id), drop)) : null;
};

test("dropping a space on another of its machine moves it to that place", () => {
  assert.deepEqual(moved(spaces, "a", "c"), ["b", "c", "a", "vps/d"]);
  assert.deepEqual(moved(spaces, "c", "a"), ["c", "a", "b", "vps/d"]);
});

test("a space never moves onto itself or into another machine's block: refused, no drop line", () => {
  assert.deepEqual(getSpaceDrop({ spaces, from: "a", to: "a" }), { status: "refused", reason: "same" });
  assert.deepEqual(getSpaceDrop({ spaces, from: "a", to: "vps/d" }), { status: "refused", reason: "otherMachine" });
  assert.deepEqual(getSpaceDrop({ spaces, from: "gone", to: "a" }), { status: "refused", reason: "unknown" });
});

test("the drop line sits below the target when moving down and above it when moving up", () => {
  assert.deepEqual(getSpaceDrop({ spaces, from: "a", to: "c" }).line, { id: "c", edge: "bottom" });
  assert.deepEqual(getSpaceDrop({ spaces, from: "c", to: "a" }).line, { id: "a", edge: "top" });
});

// Two checkouts with worktrees under them, then a checkout without.
const tree = [
  { id: "a", machine: null, parent: null },
  { id: "a1", machine: null, parent: "a" },
  { id: "a2", machine: null, parent: "a" },
  { id: "b", machine: null, parent: null },
  { id: "b1", machine: null, parent: "b" },
  { id: "c", machine: null, parent: null },
];

test("a worktree moves only among its checkout's worktrees: elsewhere no drop line and no move", () => {
  for (const to of ["a", "b", "b1", "c"]) assert.deepEqual(getSpaceDrop({ spaces: tree, from: "a1", to }), { status: "refused", reason: "otherLevel" }, to);
  assert.deepEqual(getSpaceDrop({ spaces: tree, from: "a1", to: "a2" }).line, { id: "a2", edge: "bottom" });
  assert.deepEqual(moved(tree, "a1", "a2"), ["a", "a2", "a1", "b", "b1", "c"]);
  assert.deepEqual(moved(tree, "a2", "a1"), ["a", "a2", "a1", "b", "b1", "c"]);
});

test("a checkout drops only on another checkout, never on a worktree row", () => {
  for (const to of ["a1", "b1"]) assert.deepEqual(getSpaceDrop({ spaces: tree, from: "c", to }), { status: "refused", reason: "otherLevel" }, to);
});

test("a checkout moves with its worktrees, landing after the target's worktrees when moving down", () => {
  assert.deepEqual(moved(tree, "a", "b"), ["b", "b1", "a", "a1", "a2", "c"]);
  assert.deepEqual(getSpaceDrop({ spaces: tree, from: "a", to: "b" }).line, { id: "b1", edge: "bottom" });
  assert.deepEqual(moved(tree, "c", "a"), ["c", "a", "a1", "a2", "b", "b1"]);
  assert.deepEqual(getSpaceDrop({ spaces: tree, from: "c", to: "a" }).line, { id: "a", edge: "top" });
  assert.deepEqual(moved(tree, "b", "a"), ["b", "b1", "a", "a1", "a2", "c"]);
});

// Herdr keeps the newest of simultaneous layout edits: several space.move calls at once lose all but one.
test("a drop sends one space.move, of the dragged space", () => {
  const move = (list, from, to) => {
    const { status, id, index } = getSpaceDrop({ spaces: list, from, to });
    return { status, id, index };
  };
  assert.deepEqual(move(spaces, "a", "c"), { status: "move", id: "a", index: 3 });
  assert.deepEqual(move(spaces, "c", "a"), { status: "move", id: "c", index: 1 });
  assert.deepEqual(move(tree, "a", "b"), { status: "move", id: "a", index: 5 });
  assert.deepEqual(move(tree, "c", "a"), { status: "move", id: "c", index: 1 });
  assert.deepEqual(move(tree, "a1", "a2"), { status: "move", id: "a1", index: 3 });
});

test("a press becomes a drag only once the pointer moves the threshold, in window px", () => {
  assert.equal(isPastDragThreshold({ from: { x: 10, y: 10 }, to: { x: 12, y: 12 }, zoom: 1 }), false);
  assert.equal(isPastDragThreshold({ from: { x: 10, y: 10 }, to: { x: 10, y: 10 + DRAG_THRESHOLD }, zoom: 1 }), true);
  assert.equal(isPastDragThreshold({ from: { x: 10, y: 10 }, to: { x: 10, y: 16 }, zoom: 2 }), false);
});

test("a release: a press that never became a drag selects its space; a drag over an allowed row moves; anything else does nothing", () => {
  assert.deepEqual(getSpaceRelease({ spaces: tree, from: "a", over: "a", isDragging: false }), { status: "select", id: "a" });
  assert.deepEqual(getSpaceRelease({ spaces: tree, from: "a", over: "b", isDragging: false }), { status: "select", id: "a" });
  assert.deepEqual(getSpaceRelease({ spaces: tree, from: "a", over: null, isDragging: false }), { status: "select", id: "a" });
  const drop = getSpaceRelease({ spaces: tree, from: "a", over: "b", isDragging: true });
  assert.deepEqual(drop, { status: "move", id: "a", index: 5 });
  assert.deepEqual(getSpaceRelease({ spaces: tree, from: "a", over: "a", isDragging: true }), { status: "none" });
  assert.deepEqual(getSpaceRelease({ spaces: tree, from: "a", over: "b1", isDragging: true }), { status: "none" });
  assert.deepEqual(getSpaceRelease({ spaces: tree, from: "a", over: null, isDragging: true }), { status: "none" });
});

const agent = (address, space, status) => ({ address, space, status });

test("a space's summary counts its agents and says when one needs you", () => {
  const summaries = getSpaceSummaries({
    agents: [agent("t1", "a", "idle"), agent("t2", "a", "working"), agent("t3", "a", "blocked"), agent("t4", "a", "working"), agent("t5", "b", "done")],
  });
  assert.deepEqual(summaries.get("a"), { total: 4, isBlocked: true });
  assert.deepEqual(summaries.get("b"), { total: 1, isBlocked: false });
  assert.equal(summaries.get("c"), undefined);
});

test("the edit box offers six gh44 hues, none of them the lead's lavender or the blocked red", () => {
  assert.equal(HUES.length, 6);
  assert.ok(!HUES.some((h) => h.id === "ansi5" || h.id === "ansi1"));
});

test("a new space gets the hue fewest spaces use, the first one on a tie", () => {
  assert.equal(getNewSpaceColor({ used: [] }), HUES[0].id);
  assert.equal(getNewSpaceColor({ used: [HUES[0].id, HUES[1].id] }), HUES[2].id);
  assert.equal(getNewSpaceColor({ used: HUES.map((h) => h.id).concat(HUES[0].id) }), HUES[1].id);
});

test("a hue's fill is its theme color, its own light or dark step, or a stored hex as it is", () => {
  const t = { ansi6: "#5CB8A2" };
  assert.equal(getHueFill({ color: "ansi6", t, isDark: true }), "#5CB8A2");
  assert.equal(getHueFill({ color: "#C59172", t, isDark: true }), "#C59172");
  assert.equal(getHueFill({ color: "#C59172", t, isDark: false }), "#B64309");
  assert.equal(getHueFill({ color: "#123456", t, isDark: false }), "#123456");
  assert.equal(getHueFill({ color: "ansi9", t, isDark: true }), null);
});

test("a machine is called by its own name, with its address beside a name someone gave it", () => {
  assert.deepEqual(getMachineLabel({ names: {}, machine: null }), { name: "This computer", host: null });
  assert.deepEqual(getMachineLabel({ names: {}, machine: "100.93.7.19" }), { name: "100.93.7.19", host: null });
  assert.deepEqual(getMachineLabel({ names: { "100.93.7.19": "Windows box" }, machine: "100.93.7.19" }), { name: "Windows box", host: "100.93.7.19" });
  assert.deepEqual(getMachineLabel({ names: { "": "MacBook" }, machine: null }), { name: "MacBook", host: "this computer" });
  assert.deepEqual(getMachineLabel({ names: "junk", machine: null }), { name: "This computer", host: null });
});

test("renaming a machine keeps the name trimmed; an empty one or its own address goes back to the address", () => {
  assert.deepEqual(setMachineName({ names: {}, machine: "vps", name: "  Hetzner " }), { vps: "Hetzner" });
  assert.deepEqual(setMachineName({ names: { vps: "Hetzner", "": "Mac" }, machine: "vps", name: "" }), { "": "Mac" });
  assert.deepEqual(setMachineName({ names: { vps: "Hetzner" }, machine: "vps", name: "vps" }), {});
  assert.deepEqual(setMachineName({ names: {}, machine: null, name: "MacBook" }), { "": "MacBook" });
});

test("a linked worktree's parent is its repo's main checkout space", () => {
  const parents = getWorktreeParents({ spaces: [
    { id: "main", repo: "r1", linked: false },
    { id: "wt", repo: "r1", linked: true },
    { id: "lone", repo: "r2", linked: true },
    { id: "plain", repo: null, linked: false },
  ] });
  assert.deepEqual(parents, { wt: "main" });
});

test("a worktree with no main checkout open names the checkout to open, once per repo", () => {
  const r1 = '[null,"/code/app/.git"]';
  const missing = getMissingMains({ spaces: [
    { machine: null, repo: r1, linked: true },
    { machine: null, repo: r1, linked: true },
    { machine: null, repo: '[null,"/code/other/.git"]', linked: false },
    { machine: null, repo: '[null,"/code/other/.git"]', linked: true },
    { machine: "vps", repo: '[null,"/srv/lib/.git"]', linked: true },
    { machine: null, repo: '[null,"/code/bare.git"]', linked: true },
    { machine: null, repo: null, linked: true },
  ] });
  assert.deepEqual(missing, [
    { key: r1, folder: "/code/app", machine: null },
    { key: '[null,"/srv/lib/.git"]', folder: "/srv/lib", machine: "vps" },
  ]);
});

test("the search field's key reads as the menus show it", async () => {
  const { getShortcutLabel } = await import("../gh44-omnia/mods/gh44-spaces/shortcut.js");
  assert.equal(getShortcutLabel({ keys: "shift-cmd-p", isMac: true }), "⇧⌘P");
  assert.equal(getShortcutLabel({ keys: "secondary-k", isMac: false }), "Ctrl K");
  assert.equal(getShortcutLabel({ keys: undefined, isMac: true }), "");
});

test("a removed worktree's space finds its checkout's repo from its folder's parent", () => {
  const mains = [
    { machine: null, name: "gh44-omnia", repo: '[null,"/code/gh44-omnia/.git"]' },
    { machine: "box", name: "storefront", repo: '["box","/srv/storefront/.git"]' },
  ];
  assert.equal(getGoneRepo({ path: "/home/.herdr/worktrees/gh44-omnia/icon-remove", machine: null, mains }), '[null,"/code/gh44-omnia/.git"]');
  assert.equal(getGoneRepo({ path: "/home/.herdr/worktrees/gh44-omnia/icon-remove/", machine: null, mains }), '[null,"/code/gh44-omnia/.git"]');
  // Another machine's checkout of that name, or no checkout open: it stays a space of its own.
  assert.equal(getGoneRepo({ path: "/home/.herdr/worktrees/storefront/fix", machine: null, mains }), null);
  assert.equal(getGoneRepo({ path: "/home/.herdr/worktrees/operating-model/x", machine: null, mains }), null);
});
