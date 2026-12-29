import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { getLeadCount, getLeadModel, getOwnStatus, getLeadPrompt, getTeamToStop, getLeadMove, getMoveNotes, getParentOf, getSubRowSiblings, LEAD_ROLE_LABEL, ROLE_LABEL } from "../gh44-omnia/mods/gh44-agents/leads.js";

const agent = (address, space, title = address) => ({ address, space, title });

test("an agent with live children is a lead; exited children don't count", () => {
  const { leads, leadOf } = getLeadModel({
    agents: [agent("t1", "a", "Checkout"), agent("t2", "a")],
    terminals: [{ address: "t1" }, { address: "t2" }, { address: "t5", parent: "t1", state: "live" }, { address: "t6", parent: "t1", state: "exited" }],
  });
  assert.deepEqual(leads, [{ address: "t1", space: "a", name: "Checkout", followers: ["t5"] }]);
  assert.equal(leadOf.get("t5"), "t1");
  assert.equal(leadOf.has("t6"), false);
});

test("an agent whose children are all gone is a plain agent again", () => {
  const { leads } = getLeadModel({
    agents: [agent("t1", "a")],
    terminals: [{ address: "t1" }, { address: "t5", parent: "t1", state: "exited" }],
  });
  assert.deepEqual(leads, []);
});

test("each lead follows its own children, in any space", () => {
  const { leads } = getLeadModel({
    agents: [agent("t1", "a"), agent("t2", "b")],
    terminals: [{ address: "t3", parent: "t1", state: "live" }, { address: "t4", parent: "t2", state: "live" }, { address: "t7", parent: "t1", state: "live" }],
  });
  assert.deepEqual(leads.map((l) => [l.address, l.followers]), [["t1", ["t3", "t7"]], ["t2", ["t4"]]]);
});

test("a lead's first message is the lead brief with the task", () => {
  assert.equal(getLeadPrompt({ task: "Split the checkout into 3 PRs", brief: "Lead rules.\n" }), "Lead rules.\n\nYour topic: Split the checkout into 3 PRs");
  assert.equal(getLeadPrompt({ task: " ", brief: "Lead rules." }), "Lead rules.\n\nAsk me what to lead.");
  // No brief file: a short brief that still says to delegate.
  assert.match(getLeadPrompt({ task: "x", brief: null }), /^You are a lead now\. Never do the work yourself/);
});

test("the lead brief file says to delegate and to report one line per sub agent", () => {
  const brief = readFileSync(new URL("../gh44-omnia/mods/gh44-agents/lead-brief.md", import.meta.url), "utf8");
  assert.match(brief, /Never do the work yourself/);
  assert.match(brief, /omnia-child --name/);
  assert.match(brief, /"create sub agents" or "start sub agents"/);
  assert.match(brief, /^🔴 \[<n> · <name>\]|^🔴 \[\d+ · [^\]]+\]/m);
  assert.match(brief, /^🟡 \[/m);
  assert.match(brief, /^🟢 \[/m);
  assert.match(brief, /^⚪ \[/m);
  assert.doesNotMatch(brief, /^(Needs you|Running|Done|Queued)$/m);
});

test("the lead brief names sub agents '<n> · <name>' and links each one to its pane", () => {
  const brief = readFileSync(new URL("../gh44-omnia/mods/gh44-agents/lead-brief.md", import.meta.url), "utf8");
  assert.match(brief, /always call a sub agent `<n> · <name>`/);
  assert.match(brief, /Never write a bare address/);
  assert.match(brief, /\[<n> · <name>\]\(http:\/\/omnia\.localhost\/agent\/<address>\)/);
});

test("the lead brief says to always watch its sub agents and report on each alert", () => {
  const brief = readFileSync(new URL("../gh44-omnia/mods/gh44-agents/lead-brief.md", import.meta.url), "utf8");
  assert.match(brief, /Always watch, never wait to be asked/);
  assert.match(brief, /`hc wait --children any --timeout 3600` in the background/);
  assert.match(brief, /\[omnia\] child <name> \(<address>\) done\|blocked\|needs-permission/);
});

test("a lead label moves an agent under that lead; none takes it from its hc parent", () => {
  const { leads, leadOf } = getLeadModel({
    agents: [agent("t1", "a"), agent("t2", "b")],
    terminals: [
      { address: "t3", parent: "t1", state: "live" },
      { address: "t4", parent: "t1", state: "live", labels: { "omnia.lead": "t2" } },
      { address: "t5", state: "live", labels: { "omnia.lead": "t2" } },
      { address: "t6", parent: "t1", state: "live", labels: { "omnia.lead": "none" } },
    ],
  });
  assert.deepEqual(leads.map((l) => [l.address, l.followers]), [["t1", ["t3"]], ["t2", ["t4", "t5"]]]);
  assert.equal(leadOf.has("t6"), false);
});

test("an agent's lead: the label, else its hc parent", () => {
  assert.equal(getParentOf({ address: "t3", parent: "t1" }), "t1");
  assert.equal(getParentOf({ address: "t3", parent: "t1", labels: { "omnia.lead": "t2" } }), "t2");
  assert.equal(getParentOf({ address: "t3", parent: "t1", labels: { "omnia.lead": "none" } }), null);
  assert.equal(getParentOf({ address: "t3", labels: { "omnia.lead": "" } }), null);
});

test("moving under a lead sets the label, or clears it back under its hc parent", () => {
  const terminals = [{ address: "t1" }, { address: "t2" }, { address: "t3", parent: "t1" }, { address: "t4", labels: { "omnia.lead": "t2" } }];
  assert.deepEqual(getLeadMove({ terminals, agent: "t3", to: "t2" }), { status: "move", from: "t1", label: "omnia.lead=t2" });
  assert.deepEqual(getLeadMove({ terminals: [{ address: "t1" }, { address: "t3", parent: "t1", labels: { "omnia.lead": "t2" } }], agent: "t3", to: "t1" }),
    { status: "move", from: "t2", label: "omnia.lead=" });
  assert.deepEqual(getLeadMove({ terminals, agent: "t3", to: "t1" }), { status: "same" });
});

test("moving out of a lead: none from its hc parent, no label without one", () => {
  const terminals = [{ address: "t1" }, { address: "t3", parent: "t1" }, { address: "t4", labels: { "omnia.lead": "t1" } }, { address: "t5" }];
  assert.deepEqual(getLeadMove({ terminals, agent: "t3", to: null }), { status: "move", from: "t1", label: "omnia.lead=none" });
  assert.deepEqual(getLeadMove({ terminals, agent: "t4", to: null }), { status: "move", from: "t1", label: "omnia.lead=" });
  assert.deepEqual(getLeadMove({ terminals, agent: "t5", to: null }), { status: "same" });
});

test("a lead can't go under itself or its own agents, and moves stay on this computer", () => {
  const terminals = [{ address: "t1" }, { address: "t3", parent: "t1" }, { address: "t7", labels: { "omnia.lead": "t3" } }];
  assert.deepEqual(getLeadMove({ terminals, agent: "t1", to: "t1" }), { status: "cycle" });
  assert.deepEqual(getLeadMove({ terminals, agent: "t1", to: "t7" }), { status: "cycle" });
  assert.deepEqual(getLeadMove({ terminals, agent: "box/t3", to: "t1" }), { status: "remote" });
  assert.deepEqual(getLeadMove({ terminals, agent: "t3", to: "box/t1" }), { status: "remote" });
  assert.deepEqual(getLeadMove({ terminals, agent: "t9", to: "t1" }), { status: "unknown" });
});

test("a move tells the agent, its new lead and its old one", () => {
  const notes = getMoveNotes({ agent: { address: "t3", name: "fix-login" }, to: { address: "t2", name: 'Ship "auth"' }, from: { address: "t1", name: "t1" } });
  assert.deepEqual(notes.map((n) => n.terminal), ["t3", "t2", "t1"]);
  assert.match(notes[0].text, /^<hc from="t2 \(Ship 'auth'\)" reach="hc send t2 when done or stuck">You now report to t2/);
  assert.match(notes[1].text, /t3 \(fix-login\) now reports to you, moved from t1\./);
  assert.match(notes[1].text, /hc wait --children skips it/);
  assert.match(notes[2].text, /no longer reports to you; it now reports to t2/);
  for (const n of notes) assert.match(n.text, /<\/hc>$/);
});

test("moving out tells the agent and its old lead", () => {
  const notes = getMoveNotes({ agent: { address: "t3", name: "x" }, to: null, from: { address: "t1", name: "Lead" } });
  assert.deepEqual(notes.map((n) => n.terminal), ["t3", "t1"]);
  assert.match(notes[0].text, /You no longer report to t1 \(Lead\)/);
});

test("an agent labeled omnia.role=lead is a lead from the start, with no agents yet", () => {
  const { leads } = getLeadModel({
    agents: [agent("t1", "a", "Plan"), agent("t2", "a")],
    terminals: [{ address: "t1", labels: { [ROLE_LABEL]: "lead" } }, { address: "t2", labels: { [ROLE_LABEL]: "worker" } }],
  });
  assert.deepEqual(leads, [{ address: "t1", space: "a", name: "Plan", followers: [] }]);
  assert.equal(LEAD_ROLE_LABEL, "omnia.role=lead");
});

test("a labeled lead keeps its crown when its children are gone; a dragged-in agent counts too", () => {
  const { leads } = getLeadModel({
    agents: [agent("t1", "a"), agent("t2", "a")],
    terminals: [{ address: "t1", labels: { [ROLE_LABEL]: "lead" } }, { address: "t5", parent: "t1", state: "exited" }, { address: "t2", labels: { "omnia.lead": "t1" } }],
  });
  assert.deepEqual(leads, [{ address: "t1", space: "a", name: "t1", followers: ["t2"] }]);
});

test("a closed lead's team to stop: live agents under it by hc parent or label, theirs too", () => {
  const terminals = [
    { address: "t1" },
    { address: "t2", parent: "t1", state: "live" },
    { address: "t3", parent: "t9", state: "live", labels: { "omnia.lead": "t1" } },
    { address: "t4", parent: "t3", state: "live" },
    { address: "t5", parent: "t1", state: "live", labels: { "omnia.lead": "none" } },
    { address: "t6", parent: "t1", state: "exited" },
    { address: "t7", parent: "t8", state: "live" },
  ];
  assert.deepEqual(getTeamToStop({ lead: "t1", terminals }), ["t2", "t3", "t4"]);
});

test("a lead label loop doesn't spin", () => {
  const terminals = [{ address: "t1", labels: { "omnia.lead": "t2" } }, { address: "t2", labels: { "omnia.lead": "t1" } }];
  assert.deepEqual(getTeamToStop({ lead: "t1", terminals }), ["t2"]);
});

test("an agent whose turn ended reads idle while only its background shells run (a lead's hc wait on a working child)", () => {
  assert.equal(getOwnStatus({ status: "working", report: { state: "working", msg: "1 shell still running" } }), "idle");
  assert.equal(getOwnStatus({ status: "working", report: { state: "working", msg: "3 shells still running" } }), "idle");
  assert.equal(getOwnStatus({ status: "working", report: { state: "working", msg: "Reading files" } }), "working");
  assert.equal(getOwnStatus({ status: "working", report: null }), "working");
  assert.equal(getOwnStatus({ status: "blocked", report: { state: "blocked", msg: "1 shell still running" } }), "blocked");
  assert.equal(getOwnStatus({ status: "done" }), "done");
});

test("a lead's sub-agents in the shown tree are each other's siblings, by parent, with their ranks", () => {
  const siblings = getSubRowSiblings({ tree: [
    { address: "a", parent: "L", labels: { "omnia.rank": "1" } },
    { address: "a1", parent: "a", labels: {} },
    { address: "b", parent: "L", labels: {} },
  ] });
  const kids = [{ id: "a", rank: 1 }, { id: "b", rank: null }];
  assert.deepEqual(siblings.get("a"), kids);
  assert.equal(siblings.get("b"), siblings.get("a"));
  assert.deepEqual(siblings.get("a1"), [{ id: "a1", rank: null }]);
});

test("a lead's count takes in its sub-agents, a pinned one once", () => {
  assert.equal(getLeadCount({ rows: [], subAgents: ["t5", "t6", "t7"] }), 3);
  assert.equal(getLeadCount({ rows: ["t5", "t8"], subAgents: ["t5", "t6"] }), 3);
  assert.equal(getLeadCount({ rows: [], subAgents: [] }), 0);
});
