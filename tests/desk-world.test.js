import { test } from "node:test";
import assert from "node:assert/strict";
import { getDeskWorld, getMember, getSpaceRoots, getLooseRoots, getWorst, getSpaceHue, isAgentTerminal, getStateCounts, getCountsLine } from "../gh44-omnia/mods/gh44-desk/model/world.js";
import { getDemoInput, getDemoAge, DEMO_SHARED, DEMO_ADDRESSES } from "../gh44-omnia/mods/gh44-desk/model/demo.js";
import { getLabel, isLead } from "../gh44-omnia/mods/gh44-desk/model/team.js";

const NOW = 1_800_000_000_000;
const demo = () => getDeskWorld(getDemoInput({ now: NOW }));

test("the demo world is the comp's: every agent with its label, lead, space and state", () => {
  const world = demo();
  assert.equal(world.members.length, DEMO_SHARED.agents.length);
  for (const a of DEMO_SHARED.agents) {
    const m = getMember({ world, id: a.id });
    assert.ok(m, a.id);
    assert.equal(m.label, a.n ? `${a.n} · ${a.name}` : a.name);
    assert.equal(m.lead, a.parent ?? null, a.id);
    assert.equal(m.space, a.space, a.id);
    assert.equal(m.state, a.quiet ? "quiet" : a.state, a.id);
    if (a.state === "needs" || a.state === "blocked") assert.equal(m.reason, a.reason, a.id);
    assert.equal(m.msg, a.note, a.id);
    assert.equal(NOW - (m.since ?? 0), getDemoAge(a.since), a.id);
  }
});

test("demo children are paneless and still land in their space; branches come from the space", () => {
  const world = demo();
  const child = getMember({ world, id: "t43" });
  assert.equal(child?.pane, null);
  assert.equal(child?.space, "omnia");
  assert.equal(child?.branch, "omnia-v2");
  assert.equal(child?.root, "t41");
  assert.ok(getMember({ world, id: "t41" })?.pane);
});

test("By space: the comp's roots per space, in order; plain terminals are not agents", () => {
  const world = demo();
  assert.deepEqual(world.spaces.map((s) => [s.id, s.hue, s.machine]), [["omnia", "seafoam", "local"], ["theme", "rose", "local"], ["brain", "sage", "local"], ["mods", "clay", "mini"]]);
  assert.deepEqual(getSpaceRoots({ world, space: "omnia" }).map((m) => m.id), ["t41", "t46"]);
  assert.deepEqual(getSpaceRoots({ world, space: "brain" }).map((m) => m.id), ["t61", "t62"]);
  assert.equal(getMember({ world, id: "t80" }), null);
  assert.deepEqual(getLooseRoots({ world }), []);
  assert.ok(DEMO_ADDRESSES.includes("t80") && DEMO_ADDRESSES.includes("t41"));
});

test("counts and the worst state of a space", () => {
  const world = demo();
  const omnia = world.members.filter((m) => m.space === "omnia");
  assert.deepEqual(getStateCounts({ members: omnia }), { working: 3, needs: 1, blocked: 0, done: 1, idle: 1 });
  assert.equal(getCountsLine({ members: omnia }), "1 need you · 3 working · 1 done · 1 idle");
  assert.equal(getWorst({ members: world.members.filter((m) => m.space === "theme") })?.id, "t53");
  assert.equal(getWorst({ members: [] }), null);
});

test("live input: agents() joins pane, space and title; a paneless child takes its lead's space", () => {
  const world = getDeskWorld({
    terminals: [
      { address: "t1", name: "", state: "live", status: "working", report: { state: "working" }, labels: {} },
      { address: "t2", name: "kid", parent: "t1", state: "live", status: "done", report: { state: "done" }, labels: { "omnia.n": "1" } },
      { address: "t3", name: "shell", state: "live", status: "idle", report: null, labels: {} },
      { address: "t4", name: "gone", state: "finished", status: "done", report: { state: "done" }, labels: {} },
      { address: "t5", name: "far", state: "live", status: "idle", report: { state: "idle" }, labels: { "herdr.space": "nowhere" } },
    ],
    agents: [{ address: "t1", pane: "p1", space: "s1", title: "Lead title", pane_name: null, pinned: true }],
    spaces: [{ id: "s1", name: "repo", branch: "main", machine: null }],
    panes: [{ pane: "p1", branch: "feat" }],
    spaceColors: { s1: "ansi4" },
    quiet: ["t1"],
    now: NOW,
  });
  assert.deepEqual(world.members.map((m) => m.id), ["t1", "t2", "t5"]);
  const lead = getMember({ world, id: "t1" });
  assert.equal(lead?.name, "Lead title");
  assert.equal(lead?.branch, "feat");
  assert.equal(lead?.isPinned, true);
  assert.equal(lead?.state, "quiet");
  assert.equal(getMember({ world, id: "t2" })?.space, "s1");
  assert.equal(getMember({ world, id: "t2" })?.branch, "main");
  assert.equal(world.spaces[0].hue, "sky");
  assert.deepEqual(getLooseRoots({ world }).map((m) => m.id), ["t5"]);
  assert.equal(getLabel({ n: null, name: "x" }), "x");
});

test("a lead needs an agent under it: a terminal an agent started never makes it one; a sub agent's own sub agent does", () => {
  const agent = (address, parent) => ({ address, name: address, parent, state: "live", status: "working", report: { state: "working" }, labels: {} });
  const world = getDeskWorld({
    terminals: [
      agent("t1", null),
      agent("t2", "t1"),
      { address: "t3", name: "variants", parent: "t2", state: "live", status: null, report: null, labels: {} },
      agent("t4", null),
      { address: "t5", name: "server", parent: "t4", state: "live", status: null, report: null, labels: {} },
      agent("t6", "t2"),
    ],
    agents: [], spaces: [], now: NOW,
  });
  const members = world.members;
  assert.equal(getMember({ world, id: "t3" }), null);
  assert.equal(isLead({ members, id: "t4" }), false);
  assert.equal(isLead({ members, id: "t1" }), true);
  assert.equal(isLead({ members, id: "t2" }), true);
  assert.equal(getMember({ world, id: "t6" })?.lead, "t2");
});

test("space hues: hue names as is, Herdr colors mapped, the rest in turn", () => {
  assert.equal(getSpaceHue({ color: "rose", index: 0 }), "rose");
  assert.equal(getSpaceHue({ color: "ansi2", index: 0 }), "sage");
  assert.equal(getSpaceHue({ color: "#C59172", index: 0 }), "clay");
  assert.equal(getSpaceHue({ color: null, index: 1 }), "sky");
  assert.equal(getSpaceHue({ color: "#123456", index: 6 }), "seafoam");
});

test("agents: a status report, Herdr's agent program, or Omnia's revive label", () => {
  assert.equal(isAgentTerminal({ address: "a", report: { state: "idle" } }), true);
  assert.equal(isAgentTerminal({ address: "a", program: { agent: true } }), true);
  assert.equal(isAgentTerminal({ address: "a", labels: { "revive.agent": "claude" } }), true);
  assert.equal(isAgentTerminal({ address: "a", report: null, labels: {} }), false);
});

test("since: Herdr's status_ms, else the terminal's start while an agent has not reported yet", () => {
  const agent = { state: "live", labels: {}, program: { agent: true } };
  const world = getDeskWorld({
    terminals: [
      { ...agent, address: "t1", status: "working", report: { state: "working" }, status_ms: NOW - 60_000, created_ms: NOW - 3_600_000 },
      { ...agent, address: "t2", parent: "t1", status: null, report: null, status_ms: null, created_ms: NOW - 120_000 },
      { ...agent, address: "t3", status: null, report: null, created_ms: NOW - 5_000 },
      { ...agent, address: "t4", status: null, report: null },
    ],
    agents: [], spaces: [], now: NOW,
  });
  assert.deepEqual(world.members.map((m) => [m.id, m.since]), [["t1", NOW - 60_000], ["t2", NOW - 120_000], ["t3", NOW - 5_000], ["t4", null]]);
});
