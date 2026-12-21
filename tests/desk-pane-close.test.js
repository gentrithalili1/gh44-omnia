import { test } from "node:test";
import assert from "node:assert/strict";
import { getMemberPanes, getPaneClose, getEndCalls, getGhostCalls } from "../gh44-omnia/mods/gh44-desk/model/paneClose.js";
import { getCloseAskedCommand, parseCloseAsked } from "../gh44-omnia/mods/gh44-desk/model/menus.js";
import { parseCommand } from "../gh44-omnia/mods/gh44-desk/commands.js";

// A lead t1 in Clean (its slot keeps the adopted id), kid t2 in Terminal, kid t3 in Clean with a stray
// copy in another tab (omnia-slot:t3), a plain shell and a split mod pane.
const slot = (pane) => ({ pane, terminal: null, mod: "gh44-desk" });
const panes = [
  slot("adopt:p:t1"),
  { pane: "adopt:p:t2", terminal: "t2" },
  slot("adopt:p:t3"),
  slot("omnia-slot:t3"),
  { pane: "p9", terminal: "t9" },
  { pane: "p8", terminal: null, mod: "files" },
];

test("an agent's panes are its terminal's pane and every slot standing for it", () => {
  assert.deepEqual(getMemberPanes({ panes, id: "t3" }).map((p) => p.pane), ["adopt:p:t3", "omnia-slot:t3"]);
  assert.deepEqual(getMemberPanes({ panes, id: "t2" }).map((p) => p.pane), ["adopt:p:t2"]);
  assert.deepEqual(getMemberPanes({ panes, id: "t7" }), []);
});

test("closing an agent's only pane closes the agent, in Clean and in Terminal", () => {
  assert.deepEqual(getPaneClose({ pane: panes[0], panes, member: "t1" }), { kind: "agent", id: "t1" });
  assert.deepEqual(getPaneClose({ pane: panes[1], panes, member: "t2" }), { kind: "agent", id: "t2" });
});

test("closing one of an agent's several panes closes only that view: the agent keeps running", () => {
  // The stray copy in another tab, or the slot beside it: the slot goes alone.
  assert.deepEqual(getPaneClose({ pane: panes[3], panes, member: "t3" }), { kind: "view", pane: "omnia-slot:t3" });
  assert.deepEqual(getPaneClose({ pane: panes[2], panes, member: "t3" }), { kind: "view", pane: "adopt:p:t3" });
  // Its terminal's own pane, while a slot shows it elsewhere: parked, never pane.close (that ends it).
  const withCopy = [...panes, slot("omnia-slot:t2")];
  assert.deepEqual(getPaneClose({ pane: panes[1], panes: withCopy, member: "t2" }), { kind: "park", terminal: "t2" });
});

test("a pane that shows no agent closes as Herdr closes it", () => {
  assert.deepEqual(getPaneClose({ pane: panes[4], panes, member: null }), { kind: "pane", pane: "p9" });
  // A slot whose agent ended (the empty gh44-desk pane) is a plain pane too.
  assert.deepEqual(getPaneClose({ pane: slot("adopt:p:t5"), panes, member: null }), { kind: "pane", pane: "adopt:p:t5" });
});

test("a confirmed Close ends each agent's terminal, then removes every slot of it, children first", () => {
  assert.deepEqual(getEndCalls({ order: ["t3", "t2", "t1"], panes }), [
    // Its own pane goes with the terminal: pane.close there would ask "Close space?" a second time.
    { command: "terminal.kill", args: { terminal: "t3" } },
    { command: "terminal.kill", args: { terminal: "t2" } },
    { command: "terminal.kill", args: { terminal: "t1" } },
    { command: "pane.close", args: { pane: "adopt:p:t3" } },
    { command: "pane.close", args: { pane: "omnia-slot:t3" } },
    { command: "pane.close", args: { pane: "adopt:p:t1" } },
  ]);
  // A space the Close leaves with no pane but a slot closes whole (Herdr asks "Close space?" on its
  // last pane); one keeping another pane, or emptied by terminals alone (Herdr closes it), does not.
  const tabbed = [{ ...slot("adopt:p:t5"), tab: "tb1" }, { pane: "adopt:p:t6", terminal: "t6", tab: "tb2" }, { pane: "p7", terminal: "t7", tab: "tb2" }];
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
  // A lead's links band goes with it; another lead's stays.
  const band = [slot("omnia-slot:t1"), { pane: "omnia-links:t1/0/0/2", terminal: null, mod: "gh44-desk" }, { pane: "omnia-links:t11/0/0/1", terminal: null, mod: "gh44-desk" }];
  assert.deepEqual(getEndCalls({ order: ["t1"], panes: band }), [
    { command: "terminal.kill", args: { terminal: "t1" } },
    { command: "pane.close", args: { pane: "omnia-slot:t1" } },
    { command: "pane.close", args: { pane: "omnia-links:t1/0/0/2" } },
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

test("a slot or links band whose agent ended goes on its own (it exited, or a stale layout write put it back)", () => {
  const shown = [
    { ...slot("adopt:p:t3"), tab: "tb1" }, { pane: "p4", terminal: "t4", tab: "tb1" },
    { pane: "omnia-links:t5/0/0/1", terminal: null, mod: "gh44-desk", tab: "tb1" },
    { ...slot("omnia-slot:t6"), tab: "tb2" },
  ];
  const terminals = [{ address: "t3", state: "finished" }, { address: "t4", state: "finished" }, { address: "t5", state: "finished" }, { address: "t6", state: "live" }];
  assert.deepEqual(getGhostCalls({ panes: shown, terminals }), [
    { command: "pane.close", args: { pane: "adopt:p:t3" } },
    { command: "pane.close", args: { pane: "omnia-links:t5/0/0/1" } },
  ]);
  // Live agents' slots, and a space holding only a ghost, closed whole rather than asking.
  assert.deepEqual(getGhostCalls({ panes: shown, terminals: [{ address: "t6", state: "live" }] }), []);
  const alone = [{ ...slot("omnia-slot:t7"), tab: "tb9" }];
  assert.deepEqual(getGhostCalls({ panes: alone, terminals: [{ address: "t7", state: "finished" }], spaces: [{ id: "sp9", tabs: [{ id: "tb9" }] }] }),
    [{ command: "space.close", args: { id: "sp9", confirmed: true } }]);
});
