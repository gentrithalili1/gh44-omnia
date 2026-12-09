import { test } from "node:test";
import assert from "node:assert/strict";
import { getTerminalRows, filterTerminalRows, getTerminalFilter, groupTerminalRowsBySpace, isTerminalsBySpace, mixHex, getSpaceFill, parseParents, parseListening, getPortsByTerminal } from "../gh44-omnia/mods/gh44-running/running.js";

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

test("lists every terminal, running or idle, not agents or mod panes", () => {
  const rows = getTerminalRows({
    spaces: SPACES,
    panes: [
      pane("idle", "ta", SHELL, { title: "~/repo" }),
      pane("agent", "ta", CLAUDE, { status: "working" }),
      pane("dev", "tb", PNPM, { title: "⠋ pnpm apps:start" }),
      { pane: "mod", terminal: null, mod: "hub", tab: "ta", title: "hub", name: null, cwd: null, status: null },
    ],
  });
  assert.deepEqual(rows.map((r) => [r.pane, r.title, r.spaceName, r.tabName, r.isRunning]), [
    ["idle", "~/repo", "frontend", "1", false],
    ["dev", "pnpm apps:start", "frontend", "2", true],
  ]);
});

test("a filter shows all, the running, the idle or no terminals; an unknown one is All", () => {
  const rows = getTerminalRows({ spaces: SPACES, panes: [pane("idle", "ta", SHELL), pane("dev", "tb", PNPM)] });
  const panesOf = (filter) => filterTerminalRows({ rows, filter }).map((r) => r.pane);
  assert.deepEqual(panesOf("all"), ["idle", "dev"]);
  assert.deepEqual(panesOf("running"), ["dev"]);
  assert.deepEqual(panesOf("idle"), ["idle"]);
  assert.deepEqual(panesOf("scripts"), []);
  assert.equal(getTerminalFilter("idle"), "idle");
  assert.equal(getTerminalFilter("nope"), "all");
});

test("a pane's given name wins over its title; rows follow space order", () => {
  const rows = getTerminalRows({
    spaces: SPACES,
    panes: [pane("remote", "tc", PNPM, { title: "node server.js" }), pane("named", "ta", PNPM, { name: "storybook", title: "pnpm sb" })],
  });
  assert.deepEqual(rows.map((r) => [r.title, r.machine]), [["storybook", null], ["node server.js", "vps"]]);
});

test("a pane in a tab no space lists is left out", () => {
  assert.deepEqual(getTerminalRows({ spaces: SPACES, panes: [pane("lost", "gone", PNPM)] }), []);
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
  const rows = getTerminalRows({ spaces: SPACES, panes: [pane("dev", "tb", PNPM, { title: "pnpm" })] });
  assert.equal(rows[0].title, "2");
});

test("a title that is only the terminal's id falls back to the tab's name", () => {
  const rows = getTerminalRows({ spaces: SPACES, panes: [pane("dev", "tb", PNPM, { title: "t-dev" })] });
  assert.equal(rows[0].title, "2");
});

test("an idle shell with only a prompt title goes by its folder's name", () => {
  const rows = getTerminalRows({ spaces: SPACES, panes: [pane("idle", "ta", SHELL, { title: "me@my-mac:~", cwd: "/r/frontend/" })] });
  assert.equal(rows[0].title, "frontend");
});

test("By space: one group per space in the rows' order, each with its rows; off unless saved true", () => {
  const row = (pane, space) => ({ pane, space, spaceName: `name-${space}` });
  const groups = groupTerminalRowsBySpace({ rows: [row("p1", "s2"), row("p2", "s2"), row("p3", "s1")] });
  assert.deepEqual(groups.map((g) => [g.space, g.spaceName, g.rows.map((r) => r.pane)]), [["s2", "name-s2", ["p1", "p2"]], ["s1", "name-s1", ["p3"]]]);
  assert.deepEqual(groupTerminalRowsBySpace({ rows: [] }), []);
  assert.equal(isTerminalsBySpace(true), true);
  for (const saved of [undefined, null, "true", 1]) assert.equal(isTerminalsBySpace(saved), false, String(saved));
});

test("a guide line's colour: the space's mixed solid into the sidebar; a non-hex colour comes back as is", () => {
  assert.equal(mixHex("#ffffff", "#000000", 0.5), "#808080");
  assert.equal(mixHex("var(--x)", "#000000", 0.5), "var(--x)");
});

test("a space's fill: its saved #rrggbb, else the fallback", () => {
  assert.equal(getSpaceFill({ saved: { s1: "#7aa2f7" }, space: "s1", fallback: "#000000" }), "#7aa2f7");
  for (const saved of [undefined, null, {}, { s1: "blue" }]) assert.equal(getSpaceFill({ saved, space: "s1", fallback: "#000000" }), "#000000");
});
