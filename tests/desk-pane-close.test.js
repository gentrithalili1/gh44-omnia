import { test } from "node:test";
import assert from "node:assert/strict";
import { getPaneClose, getEndCalls, getGhostCalls } from "../gh44-omnia/mods/gh44-desk/model/paneClose.js";
import { getCloseAskedCommand, parseCloseAsked } from "../gh44-omnia/mods/gh44-desk/model/menus.js";
import { parseCommand } from "../gh44-omnia/mods/gh44-desk/commands.js";

const band = (pane) => ({ pane, terminal: null, mod: "gh44-desk" });
const panes = [
  { pane: "adopt:p:t1", terminal: "t1" },
  { pane: "adopt:p:t2", terminal: "t2" },
  band("omnia-links:t1/0/0/1"),
  { pane: "p9", terminal: "t9" },
  { pane: "p8", terminal: null, mod: "files" },
];

test("closing an agent's pane closes the agent", () => {
  assert.deepEqual(getPaneClose({ pane: panes[0], member: "t1" }), { kind: "agent", id: "t1" });
  assert.deepEqual(getPaneClose({ pane: panes[1], member: "t2" }), { kind: "agent", id: "t2" });
});

test("a pane that shows no agent closes as Herdr closes it", () => {
  assert.deepEqual(getPaneClose({ pane: panes[3], member: null }), { kind: "pane", pane: "p9" });
  assert.deepEqual(getPaneClose({ pane: panes[4], member: null }), { kind: "pane", pane: "p8" });
});

test("a plain terminal that is its space's last pane ends with its terminal, so Herdr does not ask \"Close space?\"", () => {
  const shell = { pane: "p1", terminal: "t1", tab: "a1" };
  const spaces = [{ id: "s1", tabs: [{ id: "a1" }] }, { id: "s2", tabs: [{ id: "b1" }] }];
  // The main checkout's shell, its worktree's agents in another space.
  const all = [shell, { pane: "p2", terminal: "t2", tab: "b1" }];
  assert.deepEqual(getPaneClose({ pane: shell, member: null, panes: all, spaces }), { kind: "terminal", terminal: "t1" });
  // Another pane or tab in its space: Herdr closes the pane without asking.
  assert.deepEqual(getPaneClose({ pane: shell, member: null, panes: [...all, { pane: "p3", terminal: "t3", tab: "a1" }], spaces }), { kind: "pane", pane: "p1" });
  const twoTabs = [{ id: "s1", tabs: [{ id: "a1" }, { id: "a2" }] }];
  assert.deepEqual(getPaneClose({ pane: shell, member: null, panes: [shell, { pane: "p4", terminal: null, tab: "a2" }], spaces: twoTabs }), { kind: "pane", pane: "p1" });
  // A mod pane has no terminal to end: Herdr's pane.close.
  const mod = { pane: "p5", terminal: null, tab: "a1", mod: "files" };
  assert.deepEqual(getPaneClose({ pane: mod, member: null, panes: [mod], spaces }), { kind: "pane", pane: "p5" });
});

test("a confirmed Close ends each agent's terminal, then removes a lead's links band, children first", () => {
  assert.deepEqual(getEndCalls({ order: ["t2", "t1"], panes }), [
    // Its own pane goes with the terminal: pane.close there would ask "Close space?" a second time.
    { command: "terminal.kill", args: { terminal: "t2" } },
    { command: "terminal.kill", args: { terminal: "t1" } },
    { command: "pane.close", args: { pane: "omnia-links:t1/0/0/1" } },
  ]);
  // A space the Close leaves with no pane but a band closes whole (Herdr asks "Close space?" on its
  // last pane); one keeping another pane, or emptied by terminals alone (Herdr closes it), does not.
  const tabbed = [{ ...band("omnia-links:t5/0/0/1"), tab: "tb1" }, { pane: "adopt:p:t6", terminal: "t6", tab: "tb2" }, { pane: "p7", terminal: "t7", tab: "tb2" }];
  const spaces = [{ id: "sp1", tabs: [{ id: "tb1" }] }, { id: "sp2", tabs: [{ id: "tb2" }] }];
  assert.deepEqual(getEndCalls({ order: ["t5"], panes: tabbed, spaces }), [
    { command: "terminal.kill", args: { terminal: "t5" } },
    { command: "space.close", args: { id: "sp1", confirmed: true } },
  ]);
  assert.deepEqual(getEndCalls({ order: ["t6"], panes: tabbed, spaces }), [{ command: "terminal.kill", args: { terminal: "t6" } }]);
  assert.deepEqual(getEndCalls({ order: ["t6", "t7"], panes: tabbed, spaces }), [
    { command: "terminal.kill", args: { terminal: "t6" } },
    { command: "terminal.kill", args: { terminal: "t7" } },
  ]);
  // Another lead's band stays.
  assert.deepEqual(getEndCalls({ order: ["t1"], panes: [...panes, band("omnia-links:t11/0/0/1")] }), [
    { command: "terminal.kill", args: { terminal: "t1" } },
    { command: "pane.close", args: { pane: "omnia-links:t1/0/0/1" } },
  ]);
  // A paneless sub agent: only its terminal ends.
  assert.deepEqual(getEndCalls({ order: ["t7"], panes }), [{ command: "terminal.kill", args: { terminal: "t7" } }]);
});

test("a confirm dialog's Confirm carries the agents it asked about, so two open dialogs each close their own", () => {
  assert.equal(getCloseAskedCommand(["t3", "t4"]), "gh44-desk.closeAsked:t3,t4");
  const { name, value } = parseCommand(getCloseAskedCommand(["t3", "t4"]).slice("gh44-desk.".length));
  assert.deepEqual([name, parseCloseAsked(value)], ["closeAsked", ["t3", "t4"]]);
  assert.deepEqual(parseCloseAsked(null), []);
  assert.deepEqual(parseCloseAsked(""), []);
});

test("a links band whose lead ended goes on its own (it exited, or a stale layout write put it back)", () => {
  const shown = [
    { pane: "p4", terminal: "t4", tab: "tb1" },
    { ...band("omnia-links:t5/0/0/1"), tab: "tb1" },
    { ...band("omnia-links:t6/0/0/1"), tab: "tb2" },
  ];
  const terminals = [{ address: "t4", state: "finished" }, { address: "t5", state: "finished" }, { address: "t6", state: "live" }];
  assert.deepEqual(getGhostCalls({ panes: shown, terminals }), [{ command: "pane.close", args: { pane: "omnia-links:t5/0/0/1" } }]);
  // A live lead's band, and a space holding only a ghost, closed whole rather than asking.
  assert.deepEqual(getGhostCalls({ panes: shown, terminals: [{ address: "t6", state: "live" }] }), []);
  const alone = [{ ...band("omnia-links:t7/0/0/1"), tab: "tb9" }];
  assert.deepEqual(getGhostCalls({ panes: alone, terminals: [{ address: "t7", state: "finished" }], spaces: [{ id: "sp9", tabs: [{ id: "tb9" }] }] }),
    [{ command: "space.close", args: { id: "sp9", confirmed: true } }]);
});
