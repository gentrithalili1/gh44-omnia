import { test } from "node:test";
import assert from "node:assert/strict";
import { getRunningRows, parseParents, parseListening, getPortsByTerminal } from "../gh44-omnia/mods/gh44-running/running.js";

const SPACES = [
  { id: "a", name: "frontend", machine: null, tabs: [{ id: "ta", name: "1" }, { id: "tb", name: "2" }] },
  { id: "b", name: "api", machine: "vps", tabs: [{ id: "tc", name: "1" }] },
];
const pane = (id, tab, program, extra = {}) => ({
  pane: id, terminal: `t-${id}`, tab, title: "", name: null, cwd: "/repo", status: null, program, ...extra,
});
const SHELL = { key: "shell", name: "zsh", shell: true, agent: false };
const CLAUDE = { key: "claude", name: "Claude Code", shell: false, agent: true };
const PNPM = { key: "program", name: "pnpm", shell: false, agent: false };

test("lists programs in front of a shell, not idle shells, agents or mod panes", () => {
  const rows = getRunningRows({
    spaces: SPACES,
    panes: [
      pane("idle", "ta", SHELL),
      pane("agent", "ta", CLAUDE, { status: "working" }),
      pane("dev", "tb", PNPM, { title: "⠋ pnpm apps:start" }),
      { pane: "mod", terminal: null, mod: "hub", tab: "ta", title: "hub", name: null, cwd: null, status: null },
    ],
  });
  assert.deepEqual(rows.map((r) => [r.pane, r.title, r.spaceName, r.tabName]), [["dev", "pnpm apps:start", "frontend", "2"]]);
});

test("a pane's given name wins over its title; rows follow space order", () => {
  const rows = getRunningRows({
    spaces: SPACES,
    panes: [pane("remote", "tc", PNPM, { title: "node server.js" }), pane("named", "ta", PNPM, { name: "storybook", title: "pnpm sb" })],
  });
  assert.deepEqual(rows.map((r) => [r.title, r.machine]), [["storybook", null], ["node server.js", "vps"]]);
});

test("a pane in a tab no space lists is left out", () => {
  assert.deepEqual(getRunningRows({ spaces: SPACES, panes: [pane("lost", "gone", PNPM)] }), []);
});

test("ports reach their terminal through the process tree, deduped and sorted", () => {
  const parents = parseParents(" 100     1\n 200   100\n 300   200\n 400   300\n 500     1\n 600   500\n");
  const listening = parseListening("p400\nn*:4000\nn127.0.0.1:3000\nn[::1]:3000\np600\nn*:9000\np999\nn*:7000\n");
  assert.deepEqual(getPortsByTerminal({ roots: { t1: 100, t2: 500 }, parents, listening }), { t1: [3000, 4000], t2: [9000] });
});

test("a terminal with nothing listening has no entry", () => {
  assert.deepEqual(getPortsByTerminal({ roots: { t1: 100 }, parents: new Map([[100, 1]]), listening: new Map() }), {});
});

test("a title that only names the program falls back to the tab's name", () => {
  const rows = getRunningRows({ spaces: SPACES, panes: [pane("dev", "tb", PNPM, { title: "pnpm" })] });
  assert.equal(rows[0].title, "2");
});

test("a title that is only the terminal's id falls back to the tab's name", () => {
  const rows = getRunningRows({ spaces: SPACES, panes: [pane("dev", "tb", PNPM, { title: "t-dev" })] });
  assert.equal(rows[0].title, "2");
});
