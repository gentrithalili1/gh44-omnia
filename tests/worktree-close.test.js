import { test } from "node:test";
import assert from "node:assert/strict";
import { getWorktreeClosePlan, isInsideFolder } from "../gh44-omnia/mods/gh44-omnia/worktree-close.js";

const WT = "/repo/.worktrees/thu-1";
const pane = ({ pane, tab, cwd, terminal = `t-${pane}` }) => ({ pane, tab, cwd, terminal });

test("a folder is inside the worktree only at it or below it", () => {
  assert.equal(isInsideFolder({ folder: WT, path: WT }), true);
  assert.equal(isInsideFolder({ folder: `${WT}/src`, path: WT }), true);
  assert.equal(isInsideFolder({ folder: `${WT}-2`, path: WT }), false);
  assert.equal(isInsideFolder({ folder: "/repo", path: WT }), false);
  assert.equal(isInsideFolder({ folder: null, path: WT }), false);
});

test("a space where every terminal runs in the worktree closes whole", () => {
  const spaces = [{ id: "s1", folder: WT, tabs: [{ id: "a" }, { id: "b" }] }];
  const panes = [pane({ pane: "p1", tab: "a", cwd: WT }), pane({ pane: "p2", tab: "b", cwd: `${WT}/src` }), pane({ pane: "m", tab: "a", cwd: null, terminal: null })];
  assert.deepEqual(getWorktreeClosePlan({ path: WT, spaces, panes }), { spaces: ["s1"], panes: [] });
});

test("a space with agents in other folders keeps them: only the worktree's panes close", () => {
  const spaces = [{ id: "lead", folder: "/repo", tabs: [{ id: "a" }, { id: "b" }] }];
  const panes = [
    pane({ pane: "lead", tab: "a", cwd: "/repo" }),
    pane({ pane: "child", tab: "a", cwd: WT }),
    pane({ pane: "other", tab: "b", cwd: "/repo/.worktrees/thu-2" }),
  ];
  assert.deepEqual(getWorktreeClosePlan({ path: WT, spaces, panes }), { spaces: [], panes: ["child"] });
});

test("spaces with nothing in the worktree are left alone", () => {
  const spaces = [{ id: "s1", folder: "/repo", tabs: [{ id: "a" }] }, { id: "s2", folder: "/other", tabs: [] }];
  const panes = [pane({ pane: "p1", tab: "a", cwd: "/repo" })];
  assert.deepEqual(getWorktreeClosePlan({ path: WT, spaces, panes }), { spaces: [], panes: [] });
});

test("an empty space made for the worktree closes; an empty path closes nothing", () => {
  const spaces = [{ id: "s1", folder: WT, tabs: [] }];
  assert.deepEqual(getWorktreeClosePlan({ path: WT, spaces, panes: [] }), { spaces: ["s1"], panes: [] });
  assert.deepEqual(getWorktreeClosePlan({ path: "", spaces, panes: [] }), { spaces: [], panes: [] });
});
