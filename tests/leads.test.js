import { test } from "node:test";
import assert from "node:assert/strict";
import {
  getLeadModel, getLeadPrompt, getStopLabels, getPendingStep, getNewAgentLabels, getPendingAgents, getPromotePlan, getRelativeAddress, resolveRelativeAddress,
} from "../gh44-omnia/mods/gh44-agents/leads.js";

const agent = (address, space, title = address) => ({ address, space, title });
const terminal = (address, labels = {}) => ({ address, labels });

test("a lead is an agent whose terminal says omnia.role=lead; its name comes from omnia.lead.name", () => {
  const { leads } = getLeadModel({
    agents: [agent("t1", "a", "claude"), agent("t2", "a")],
    terminals: [terminal("t1", { "omnia.role": "lead", "omnia.lead.name": "THU sprint" }), terminal("t2")],
  });
  assert.deepEqual(leads, [{ address: "t1", space: "a", name: "THU sprint", state: "ready", followers: [] }]);
});

test("a space can have several leads; each follows the agents whose omnia.lead names it", () => {
  const { leads, leadOf } = getLeadModel({
    agents: [agent("t1", "a"), agent("t2", "a"), agent("t3", "a"), agent("t4", "a"), agent("t5", "a")],
    terminals: [
      terminal("t1", { "omnia.role": "lead", "omnia.lead.name": "One" }),
      terminal("t2", { "omnia.role": "lead", "omnia.lead.name": "Two" }),
      terminal("t3", { "omnia.lead": "t1" }),
      terminal("t4", { "omnia.lead": "t2" }),
      terminal("t5"),
    ],
  });
  assert.deepEqual(leads.map((l) => [l.name, l.followers]), [["One", ["t3"]], ["Two", ["t4"]]]);
  assert.equal(leadOf.get("t3"), "t1");
  assert.equal(leadOf.get("t4"), "t2");
  assert.equal(leadOf.has("t5"), false);
});

test("a lead follows agents in any space; an agent following a lead that is gone has no lead", () => {
  const { leads, leadOf } = getLeadModel({
    agents: [agent("t1", "a"), agent("t3", "b"), agent("t4", "a")],
    terminals: [terminal("t1", { "omnia.role": "lead" }), terminal("t3", { "omnia.lead": "t1" }), terminal("t4", { "omnia.lead": "t9" })],
  });
  assert.deepEqual(leads[0].followers, ["t3"]);
  assert.equal(leadOf.get("t3"), "t1");
  assert.equal(leadOf.has("t4"), false);
});

test("a lead follows agents on other machines: the label names the lead as seen from the follower's machine", () => {
  const { leads } = getLeadModel({
    agents: [agent("t1", "a"), agent("vps/t5", "vps/c"), agent("vps/t2", "vps/c"), agent("t6", "a")],
    terminals: [
      terminal("t1", { "omnia.role": "lead", "omnia.lead.name": "Here" }),
      terminal("vps/t2", { "omnia.role": "lead", "omnia.lead.name": "There" }),
      terminal("vps/t5", { "omnia.lead": "local/t1" }),
      terminal("t6", { "omnia.lead": "vps/t2" }),
    ],
  });
  assert.deepEqual(leads.map((l) => [l.name, l.followers]), [["Here", ["vps/t5"]], ["There", ["t6"]]]);
});

test("an address reads bare on its own machine and with its machine elsewhere, and reads back the same", () => {
  const cases = [
    { from: null, address: "t1", value: "t1" },
    { from: "vps", address: "t1", value: "local/t1" },
    { from: null, address: "vps/t2", value: "vps/t2" },
    { from: "vps", address: "vps/t2", value: "t2" },
    { from: "box", address: "vps/t2", value: "vps/t2" },
  ];
  for (const { from, address, value } of cases) {
    assert.equal(getRelativeAddress({ from, address }), value);
    assert.equal(resolveRelativeAddress({ from, value }), address);
  }
});

test("on another machine the label holds the bare id, and only that machine's lead matches", () => {
  const { leads } = getLeadModel({
    agents: [agent("vps/t1", "vps/a"), agent("vps/t2", "vps/a"), agent("t1", "a")],
    terminals: [
      terminal("vps/t1", { "omnia.role": "lead", "omnia.lead.name": "Remote" }),
      terminal("vps/t2", { "omnia.lead": "t1" }),
      terminal("t1", { "omnia.lead": "t1" }),
    ],
  });
  assert.deepEqual(leads[0].followers, ["vps/t2"]);
});

test("a lead without a name label is called by its title, and never follows a lead itself", () => {
  const { leads, leadOf } = getLeadModel({
    agents: [agent("t1", "a", "Lead · THU"), agent("t2", "a")],
    terminals: [terminal("t1", { "omnia.role": "lead", "omnia.lead": "t2" }), terminal("t2", { "omnia.role": "lead" })],
  });
  assert.equal(leads[0].name, "Lead · THU");
  assert.equal(leadOf.size, 0);
});

test("a lead's first message is the skill with its name, quotes dropped", () => {
  assert.equal(getLeadPrompt({ name: "THU sprint" }), '/gh44-make-lead "THU sprint"');
  assert.equal(getLeadPrompt({ name: 'say "hi"' }), '/gh44-make-lead "say hi"');
});

test("an agent with live sub-agents is a lead on its own; its children follow it", () => {
  const { leads, leadOf } = getLeadModel({
    agents: [agent("t1", "a", "Checkout"), agent("t2", "a")],
    terminals: [terminal("t1"), terminal("t2"), { address: "t5", parent: "t1", state: "live" }, { address: "t6", parent: "t1", state: "exited" }],
  });
  assert.deepEqual(leads, [{ address: "t1", space: "a", name: "Checkout", state: "ready", followers: ["t5"], isAuto: true }]);
  assert.equal(leadOf.get("t5"), "t1");
  assert.equal(leadOf.has("t6"), false);
});

test("a label wins over a parent: a child moved to another lead follows that one", () => {
  const { leads, leadOf } = getLeadModel({
    agents: [agent("t1", "a"), agent("t2", "a"), agent("t5", "a")],
    terminals: [terminal("t1"), terminal("t2", { "omnia.role": "lead" }), { address: "t5", parent: "t1", state: "live", labels: { "omnia.lead": "t2" } }],
  });
  assert.equal(leadOf.get("t5"), "t2");
  assert.deepEqual(leads.map((l) => [l.address, l.followers, Boolean(l.isAuto)]), [["t1", [], true], ["t2", ["t5"], false]]);
});

test("agents dragged onto an automatic lead follow it next to its children", () => {
  const { leads } = getLeadModel({
    agents: [agent("t1", "a"), agent("t3", "b")],
    terminals: [terminal("t1"), terminal("t3", { "omnia.lead": "t1" }), { address: "t5", parent: "t1", state: "live" }],
  });
  assert.deepEqual(leads[0].followers, ["t3", "t5"]);
});

test("stop leading takes the labels off the lead and its followers only", () => {
  assert.deepEqual(getStopLabels({ lead: { address: "t1", followers: ["t3"] } }), [
    { terminal: "t1", labels: ["omnia.role=", "omnia.lead.name="] },
    { terminal: "t3", labels: ["omnia.lead="] },
  ]);
});

const newAgent = { id: "p2", lead: "t1", name: "Checkout bug", space: "a", status: "starting", startedAt: 0, terminal: null, knownTabs: ["tb2"] };
const step = (over) => getPendingStep({ pending: newAgent, now: 1_000, spaces: [], panes: [], agentAddresses: new Set(), ...over });

test("a new agent is found by its own tab name in a new tab, and is ready once it is an agent", () => {
  const space = { id: "a", tabs: [{ id: "tb2", name: "Checkout bug" }, { id: "tb3", name: "Checkout bug" }] };
  const panes = [{ tab: "tb2", terminal: "t8" }, { tab: "tb3", terminal: "t9" }];
  assert.deepEqual(step({ spaces: [space], panes }), { kind: "label", terminal: "t9" });
  const labeled = { ...newAgent, terminal: "t9" };
  assert.deepEqual(step({ pending: labeled, spaces: [space], panes }), { kind: "wait" });
  assert.deepEqual(step({ pending: labeled, spaces: [space], panes, agentAddresses: new Set(["t9"]) }), { kind: "ready" });
});

test("a new agent opened in a folder is the first new pane there; it waits while the folder is unknown", () => {
  const inFolder = { ...newAgent, space: null, folder: "/w/repo-paris", knownTerminals: ["t8"] };
  const panes = [{ tab: "x", terminal: "t8", cwd: "/w/repo-paris" }, { tab: "y", terminal: "t7", cwd: "/w/repo-parisian" }, { tab: "z", terminal: "t9", cwd: "/w/repo-paris/src" }];
  assert.deepEqual(step({ pending: inFolder, panes }), { kind: "label", terminal: "t9" });
  assert.deepEqual(step({ pending: { ...inFolder, folder: null, status: "opening" }, panes, now: 999_000 }), { kind: "wait" });
});

test("a new agent fails when its tab never shows, its tab closes, or Claude never reports", () => {
  assert.deepEqual(step({ spaces: [{ id: "a", tabs: [] }] }), { kind: "wait" });
  assert.deepEqual(step({ spaces: [{ id: "a", tabs: [] }], now: 40_000 }), { kind: "fail", reason: "noTab" });
  assert.deepEqual(step({ pending: { ...newAgent, terminal: "t9" } }), { kind: "fail", reason: "closed" });
  assert.deepEqual(step({ pending: { ...newAgent, terminal: "t9" }, panes: [{ tab: "x", terminal: "t9" }], now: 120_000 }), { kind: "fail", reason: "noAgent" });
  assert.deepEqual(step({ pending: { ...newAgent, status: "failed", reason: "noTab" } }), { kind: "wait" });
});

test("a new agent's labels: its lead (bare id) and name; started as a lead, a lead's own labels instead", () => {
  assert.deepEqual(getNewAgentLabels({ terminal: "vps/t9", lead: "vps/t1", name: "Checkout bug" }), [
    { terminal: "vps/t9", labels: ["omnia.lead=t1", "omnia.name=Checkout bug"] },
  ]);
  assert.deepEqual(getNewAgentLabels({ terminal: "t9", name: "Checkout bug" }), [{ terminal: "t9", labels: ["omnia.name=Checkout bug"] }]);
  assert.deepEqual(getNewAgentLabels({ terminal: "t9", lead: "t1", name: "Sprint", asLead: true }), [
    { terminal: "t9", labels: ["omnia.role=lead", "omnia.lead.name=Sprint", "omnia.name=Sprint"] },
  ]);
});

test("only new agents under a lead show as starting rows under it", () => {
  assert.deepEqual(getPendingAgents({ pending: [{ ...newAgent, lead: null }, { ...newAgent, status: "failed", reason: "noTab" }] }).map((p) => [p.address, p.lead, p.name, p.state, p.reason]), [
    ["pending:p2", "t1", "Checkout bug", "failed", "noTab"],
  ]);
});

test("a failed new agent that came up after all is done waiting", () => {
  const failed = { ...newAgent, status: "failed", reason: "noAgent", terminal: "t9" };
  assert.deepEqual(step({ pending: failed, agentAddresses: new Set(["t9"]) }), { kind: "ready" });
  assert.deepEqual(step({ pending: failed }), { kind: "wait" });
  assert.deepEqual(step({ pending: { ...failed, terminal: null }, agentAddresses: new Set(["t9"]) }), { kind: "wait" });
});

test("two starts with the same name never take the same new tab", () => {
  const space = { id: "a", tabs: [{ id: "tb3", name: "Checkout bug" }, { id: "tb4", name: "Checkout bug" }] };
  const panes = [{ tab: "tb3", terminal: "t9" }, { tab: "tb4", terminal: "t10" }];
  assert.deepEqual(step({ spaces: [space], panes, claimed: new Set(["t9"]) }), { kind: "label", terminal: "t10" });
  assert.deepEqual(step({ spaces: [space], panes, claimed: new Set(["t9", "t10"]) }), { kind: "wait" });
});

test("making one agent a lead labels that session itself, drops the lead it followed, and loads the skill there", () => {
  assert.deepEqual(getPromotePlan({ terminal: "vps/t7", name: "Checkout bug" }), {
    labels: [{ terminal: "vps/t7", labels: ["omnia.role=lead", "omnia.lead.name=Checkout bug", "omnia.lead="] }],
    message: '/gh44-make-lead "Checkout bug"',
  });
});
