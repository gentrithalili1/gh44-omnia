import { test } from "node:test";
import assert from "node:assert/strict";
import { groupTerminals, getTerminalsLayout, getLayoutChoices, getTerminalFoldIds, getTerminalDrop } from "../gh44-omnia/mods/gh44-running/groupTerminals.js";

const SPACES = [
  { id: "web", name: "storefront", machine: null, parent: null },
  { id: "wt", name: "storefront-fix", machine: null, parent: "web" },
  { id: "api", name: "api", machine: null, parent: null },
  { id: "box", name: "server", machine: "vps", parent: null },
];
const MACHINES = [{ id: null, name: "This computer" }, { id: "vps", name: "vps" }];
const row = (pane, space, isRunning = false) => ({ pane, space, machine: SPACES.find((s) => s.id === space)?.machine ?? null, isRunning });
const shape = (groups) => groups.map((g) => [g.id, g.title, g.count, g.rows.map((r) => r.pane), shape(g.groups)]);

test("By space: a group per space with terminals, in Herdr's order", () => {
  const groups = groupTerminals({ rows: [row("p1", "web"), row("p2", "api"), row("p3", "web", true)], layout: "space", spaces: SPACES, machines: MACHINES });
  assert.deepEqual(shape(groups), [
    ["space:web", "storefront", 2, ["p1", "p3"], []],
    ["space:api", "api", 1, ["p2"], []],
  ]);
});

test("By space: a worktree space nests under its main checkout, which shows with none of its own", () => {
  const groups = groupTerminals({ rows: [row("p1", "wt"), row("p2", "api")], layout: "space", spaces: SPACES, machines: MACHINES });
  assert.deepEqual(shape(groups), [
    ["space:web", "storefront", 1, [], [["space:wt", "storefront-fix", 1, ["p1"], []]]],
    ["space:api", "api", 1, ["p2"], []],
  ]);
  assert.equal(groups[0].groups[0].isWorktree, true);
  assert.equal(groups[0].isWorktree, false);
});

test("By space: a worktree whose main checkout is on another machine or gone stays on its own", () => {
  const spaces = [{ id: "main", name: "main", machine: "vps", parent: null }, { id: "wt", name: "wt", machine: null, parent: "main" }, { id: "lost", name: "lost", machine: null, parent: "gone" }];
  const groups = groupTerminals({ rows: [row("p1", "wt"), row("p2", "lost")], layout: "space", spaces, machines: MACHINES });
  assert.deepEqual(groups.map((g) => [g.id, g.isWorktree]), [["space:wt", false], ["space:lost", false]]);
});

test("By status: Running, then Idle, rows in space order; an empty one is dropped", () => {
  const rows = [row("p1", "web"), row("p2", "web", true), row("p3", "api", true)];
  assert.deepEqual(shape(groupTerminals({ rows, layout: "status", spaces: SPACES, machines: MACHINES })), [
    ["status:running", "Running", 2, ["p2", "p3"], []],
    ["status:idle", "Idle", 1, ["p1"], []],
  ]);
  assert.deepEqual(groupTerminals({ rows: [row("p1", "web")], layout: "status", spaces: SPACES, machines: MACHINES }).map((g) => [g.id, g.status]), [["status:idle", "idle"]]);
  assert.deepEqual(groupTerminals({ rows: [], layout: "status", spaces: SPACES, machines: MACHINES }), []);
});

test("By machine: a group per machine with terminals, holding its spaces as By space does", () => {
  const rows = [row("p1", "wt"), row("p2", "box", true), row("p3", "api")];
  assert.deepEqual(shape(groupTerminals({ rows, layout: "machine", spaces: SPACES, machines: MACHINES })), [
    ["machine:local", "This computer", 2, [], [
      ["space:web", "storefront", 1, [], [["space:wt", "storefront-fix", 1, ["p1"], []]]],
      ["space:api", "api", 1, ["p3"], []],
    ]],
    ["machine:vps", "vps", 1, [], [["space:box", "server", 1, ["p2"], []]]],
  ]);
  assert.deepEqual(groupTerminals({ rows: [row("p2", "box")], layout: "machine", spaces: SPACES, machines: MACHINES }).map((g) => [g.id, g.machine]), [["machine:vps", "vps"]]);
});

test("the saved layout: space, status or machine; anything else (an old filter too) is By space", () => {
  assert.equal(getTerminalsLayout("status"), "status");
  assert.equal(getTerminalsLayout("machine"), "machine");
  for (const saved of [undefined, null, "all", "scripts", "lead", 1]) assert.equal(getTerminalsLayout(saved), "space", String(saved));
});

test("the view menu's choices: By space, By status, By machine on ⌃1 to ⌃3", () => {
  assert.deepEqual(getLayoutChoices(), [
    { id: "space", label: "By space", shortcut: 1 },
    { id: "status", label: "By status", shortcut: 2 },
    { id: "machine", label: "By machine", shortcut: 3 },
  ]);
});

test("fold ids: every group and the groups inside it; a folded group only its own", () => {
  const rows = [row("p1", "wt"), row("p2", "box"), row("p3", "api")];
  const groups = groupTerminals({ rows, layout: "machine", spaces: SPACES, machines: MACHINES });
  assert.deepEqual(getTerminalFoldIds({ groups }), ["machine:local", "space:web", "space:wt", "space:api", "machine:vps", "space:box"]);
  assert.deepEqual(getTerminalFoldIds({ groups, folded: new Set(["space:web", "machine:vps"]) }), ["machine:local", "space:web", "space:api", "machine:vps"]);
  assert.deepEqual(getTerminalFoldIds({ groups: [] }), []);
});

const rankedRow = (pane, space, rank, isRunning = false) => ({ ...row(pane, space, isRunning), terminal: `t-${pane}`, labels: rank === null ? {} : { "omnia.rank": String(rank) } });

test("By space and By machine order each space's terminals by omnia.rank, unranked after in today's order; By status keeps space order", () => {
  const rows = [rankedRow("p1", "web", null), rankedRow("p2", "web", 2), rankedRow("p3", "web", 1), rankedRow("p4", "api", null, true), rankedRow("p5", "web", null, true)];
  assert.deepEqual(shape(groupTerminals({ rows, layout: "space", spaces: SPACES, machines: MACHINES })), [
    ["space:web", "storefront", 4, ["p3", "p2", "p1", "p5"], []],
    ["space:api", "api", 1, ["p4"], []],
  ]);
  assert.deepEqual(shape(groupTerminals({ rows, layout: "machine", spaces: SPACES, machines: MACHINES }))[0][4][0], ["space:web", "storefront", 4, ["p3", "p2", "p1", "p5"], []]);
  assert.deepEqual(shape(groupTerminals({ rows, layout: "status", spaces: SPACES, machines: MACHINES })), [
    ["status:running", "Running", 2, ["p4", "p5"], []],
    ["status:idle", "Idle", 3, ["p1", "p2", "p3"], []],
  ]);
});

test("dragging a terminal between two of its space's terminals ranks it there; beside itself nothing moves", () => {
  const rows = [rankedRow("p1", "web", 1), rankedRow("p2", "web", 2), rankedRow("p3", "web", 3)];
  assert.deepEqual(getTerminalDrop({ rows, terminal: "t-p3", slot: 1 }), { status: "move", ranks: [{ id: "t-p3", rank: 1.5 }] });
  assert.deepEqual(getTerminalDrop({ rows, terminal: "t-p2", slot: 2 }), { status: "same" });
  const unranked = [rankedRow("p1", "web", null), rankedRow("p2", "web", null)];
  assert.deepEqual(getTerminalDrop({ rows: unranked, terminal: "t-p1", slot: 2 }), { status: "move", ranks: [{ id: "t-p2", rank: 1 }, { id: "t-p1", rank: 2 }] });
});

test("a terminal can't be dropped among another space's terminals", () => {
  const rows = [rankedRow("p1", "web", 1), rankedRow("p2", "web", 2)];
  assert.deepEqual(getTerminalDrop({ rows, terminal: "t-p9", slot: 1 }), { status: "otherSpace" });
});
