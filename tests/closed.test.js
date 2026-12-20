import { test } from "node:test";
import assert from "node:assert/strict";
import { groupAgents } from "../gh44-omnia/mods/gh44-agents/groupAgents.js";
import { getClosedModel, nestClosedGroups, formatClosedAgo, getReopenPlan, getReopenArgs, readClosedCandidates, getClosedSpaces, readReopenedAddress, getJustClosed, getLiveSession, isReopenBusy, getTeamSessions, getPendingTeam, getUntitledSessions, readSessionTitles, getRejoinPlan } from "../gh44-omnia/mods/gh44-agents/closed.js";

const NOW = Date.UTC(2026, 11, 6, 12, 0, 0);
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

// A finished Claude terminal as hc get --json describes it, closed `ago` ms before NOW: where is a label there.
const closed = (address, { ago = MINUTE, session = `s-${address}`, parent = null, labels = {}, name = null, where = "web / 1 · Fix login" } = {}) => ({
  address, state: "finished", parent, name, cwd: `/c/${address}`, finished_ms: NOW - ago,
  labels: {
    "revive.agent": "claude", "revive.session": session, "revive.cwd": `/c/${address}`, "revive.flags": '["--permission-mode","auto"]',
    "herdr.space": "sp1", "herdr.tab": "tb1", where, ...labels,
  },
});
const live = (address, { session = `s-${address}`, labels = {} } = {}) => ({
  address, state: "live", labels: { "revive.agent": "claude", "revive.session": session, ...labels },
});
const model = (terminals, over = {}) => getClosedModel({ terminals, now: NOW, hidden: [], ...over });
const addresses = (m) => m.agents.map((a) => a.address);

test("only finished Claude terminals with a session to resume are closed agents", () => {
  const shell = { ...closed("t2"), labels: { "herdr.space": "sp1" } };
  const codex = { ...closed("t3"), labels: { ...closed("t3").labels, "revive.agent": "codex" } };
  assert.deepEqual(addresses(model([closed("t1"), shell, codex, live("t4")])), ["t1"]);
});

test("newest first, only the last 24 hours, the last 5 closes", () => {
  assert.deepEqual(addresses(model([closed("t1", { ago: 5 * MINUTE }), closed("t2", { ago: 25 * HOUR }), closed("t3", { ago: MINUTE })])), ["t3", "t1"]);
  const many = Array.from({ length: 8 }, (_, i) => closed(`t${i}`, { ago: (i + 1) * MINUTE }));
  assert.deepEqual(addresses(model(many)), ["t0", "t1", "t2", "t3", "t4"]);
});

test("a closed lead is one close: its whole team stays with it", () => {
  const terminals = [
    closed("t1", { ago: 10 * MINUTE, labels: { "omnia.role": "lead" } }),
    closed("t2", { ago: 9 * MINUTE, parent: "t1" }),
    closed("t3", { ago: 9 * MINUTE, parent: "t2" }),
    ...Array.from({ length: 4 }, (_, i) => closed(`t${10 + i}`, { ago: (i + 1) * MINUTE })),
    closed("t20", { ago: 20 * MINUTE }),
  ];
  assert.deepEqual(addresses(model(terminals)), ["t10", "t11", "t12", "t13", "t2", "t3", "t1"]);
});

test("one row per session: the newest close wins, a session live again drops out", () => {
  const terminals = [
    closed("t1", { ago: 10 * MINUTE, session: "a" }),
    closed("t2", { ago: 2 * MINUTE, session: "a" }),
    closed("t3", { session: "b" }),
    live("t9", { session: "b" }),
  ];
  assert.deepEqual(addresses(model(terminals)), ["t2"]);
});

test("a session removed from the list and an agent on another machine stay out", () => {
  const remote = { ...closed("vps/t4"), address: "vps/t4" };
  assert.deepEqual(addresses(model([closed("t1", { session: "a" }), closed("t2", { session: "b" }), remote], { hidden: ["a"] })), ["t2"]);
});

test("a closed lead keeps its closed agents under it; a child of a live lead names it", () => {
  const terminals = [
    closed("t1", { ago: 3 * MINUTE, labels: { "omnia.name": "Checkout" } }),
    closed("t2", { ago: 2 * MINUTE, parent: "t1" }),
    closed("t3", { ago: 2 * MINUTE, labels: { "omnia.lead": "t1" } }),
    closed("t4", { ago: 2 * MINUTE, parent: "t9" }),
    closed("t5", { ago: 2 * MINUTE, parent: "t1", labels: { "omnia.lead": "none" } }),
    closed("t6", { ago: 2 * MINUTE, labels: { "omnia.role": "lead" } }),
    { address: "t9", state: "live", labels: {} },
  ];
  const m = model(terminals);
  assert.deepEqual(m.leads.map((l) => [l.address, l.name, l.followers]), [["t6", m.agents.find((a) => a.address === "t6")?.name, []], ["t1", "Checkout", ["t2", "t3"]]]);
  const byAddress = new Map(m.agents.map((a) => [a.address, a]));
  assert.equal(byAddress.get("t2")?.lead, "t1");
  assert.equal(byAddress.get("t4")?.lead, null);
  assert.equal(byAddress.get("t4")?.liveLead, "t9");
  assert.equal(byAddress.get("t5")?.lead, null);
  assert.equal(byAddress.get("t5")?.liveLead, null);
});

test("a row's name: its given name, else its hc name, else its tab's words; its space's name from where", () => {
  const m = model([
    closed("t1", { labels: { "omnia.name": "Checkout" }, name: "pr-1" }),
    closed("t2", { name: "pr-2" }),
    closed("t3", { where: "storefront / 1 · Test agent 2" }),
  ]);
  assert.deepEqual(m.agents.map((a) => [a.name, a.spaceName, a.space, a.tab, a.cwd]), [
    ["Checkout", "web", "sp1", "tb1", "/c/t1"],
    ["pr-2", "web", "sp1", "tb1", "/c/t2"],
    ["Test agent 2", "storefront", "sp1", "tb1", "/c/t3"],
  ]);
});

test("round 8 item 7: a sub agent reads <n> · <name>, a nameless agent its session's title, never a tab's number", () => {
  const m = model([
    closed("t1", { ago: 3 * MINUTE, name: "r7-sidebar", parent: "t9", labels: { "omnia.n": "1" } }),
    closed("t2", { ago: 2 * MINUTE, where: "omnia-v2 / 1" }),
    closed("t3", { ago: MINUTE, where: "omnia-v2 / 2" }),
  ], { titles: { "s-t2": "Omnia redesign" } });
  assert.deepEqual(m.agents.map((a) => a.name), ["Claude", "Omnia redesign", "1 · r7-sidebar"]);
  assert.deepEqual(getUntitledSessions(m), ["s-t3", "s-t2"]);
});

test("round 8 item 7: a session Herdr revived keeps the name and number of its earlier terminal", () => {
  const m = model([
    closed("t1", { ago: 2 * HOUR, session: "a", name: "r7-terms", parent: "t9", labels: { "omnia.n": "5" } }),
    closed("t2", { ago: MINUTE, session: "a", where: "omnia-v2 / 1" }),
  ]);
  assert.deepEqual(m.agents.map((a) => [a.address, a.name, a.hcName]), [["t2", "5 · r7-terms", "r7-terms"]]);
  assert.deepEqual(getUntitledSessions(m), []);
});

test("session titles: a /rename wins over Claude's own, a broken line gives none", () => {
  const text = ['a\t{"type":"custom-title","customTitle":"Checkout"}', 'b\t{"type":"ai-title","aiTitle":"Fix login"}', 'c\t{"type":"ai-ti', "", "d"].join("\n");
  assert.deepEqual(readSessionTitles(text), { a: "Checkout", b: "Fix login" });
});

test("how long ago it closed, in its largest unit", () => {
  const ago = (ms) => formatClosedAgo({ finishedAt: NOW - ms, now: NOW });
  assert.equal(ago(20_000), "just now");
  assert.equal(ago(4 * MINUTE), "4m ago");
  assert.equal(ago(59 * MINUTE + 59_000), "59m ago");
  assert.equal(ago(2 * HOUR + 5 * MINUTE), "2h ago");
});

const team = () => model([
  closed("t1", { ago: 3 * MINUTE, name: "lead-1", labels: { "omnia.role": "lead", "omnia.name": "Checkout", "link.ticket": "ENG-1", "herdr.seen": "4" } }),
  closed("t2", { ago: 2 * MINUTE, parent: "t1", name: "pr-2" }),
  closed("t3", { ago: 2 * MINUTE, labels: { "omnia.lead": "t1" } }),
  closed("t4", { ago: 2 * MINUTE, parent: "t3" }),
  closed("t8"),
  { address: "t9", state: "live", name: "pr-2", labels: {} },
]);

test("Reopen all: the lead first, then its agents under it, each under its own lead", () => {
  const plan = getReopenPlan({ model: team(), address: "t1", scope: "all", liveNames: ["pr-2"] });
  assert.deepEqual(plan.map((s) => [s.address, s.parent]), [["t1", null], ["t2", "t1"], ["t3", "t1"], ["t4", "t3"]]);
  const [lead, child, moved] = plan;
  assert.deepEqual(lead.argv, ["claude", "--permission-mode", "auto", "--resume", "s-t1"]);
  // Its name, role and links come back; Herdr's own labels and revive's don't.
  assert.deepEqual(lead.labels, ["omnia.role=lead", "omnia.name=Checkout", "link.ticket=ENG-1"]);
  assert.equal(lead.name, "lead-1");
  // A live terminal has its hc name now.
  assert.equal(child.name, null);
  // A dragged-in agent comes back with its lead label.
  assert.equal(moved.isMoved, true);
});

test("Reopen only the lead, or an agent alone: just that one, out of any lead", () => {
  assert.deepEqual(getReopenPlan({ model: team(), address: "t1", scope: "one", liveNames: [] }).map((s) => [s.address, s.parent]), [["t1", null]]);
  assert.deepEqual(getReopenPlan({ model: team(), address: "t2", scope: "all", liveNames: [] }).map((s) => [s.address, s.parent]), [["t2", null]]);
  assert.deepEqual(getReopenPlan({ model: team(), address: "t7", scope: "all", liveNames: [] }), []);
});

test("the hc run that reopens a step: its folder and tab, its lead or none, then claude --resume", () => {
  const [lead, child, moved] = getReopenPlan({ model: team(), address: "t1", scope: "all", liveNames: [] });
  assert.deepEqual(getReopenArgs({ step: lead, placement: { space: "sp1", tab: "tb1" }, parent: null }), [
    "run", "--json", "--bg", "--keep", "--cwd", "/c/t1", "--label", "herdr.space=sp1", "--label", "herdr.tab=tb1", "--no-parent",
    "--label", "omnia.role=lead", "--label", "omnia.name=Checkout", "--label", "link.ticket=ENG-1", "--name", "lead-1",
    "--", "claude", "--permission-mode", "auto", "--resume", "s-t1",
  ]);
  assert.deepEqual(getReopenArgs({ step: child, placement: { space: "sp2", tab: "tb2" }, parent: "t20" }).slice(4, 13),
    ["--cwd", "/c/t2", "--label", "herdr.space=sp2", "--label", "herdr.tab=tb2", "--parent", "t20", "--name"]);
  assert.ok(getReopenArgs({ step: moved, placement: { space: "sp2", tab: "tb2" }, parent: "t20" }).join(" ").includes("--label omnia.lead=t20"));
});

test("flags that aren't a list of words are dropped", () => {
  const m = model([closed("t1", { labels: { "revive.flags": "oops" } })]);
  assert.deepEqual(getReopenPlan({ model: m, address: "t1", scope: "one", liveNames: [] })[0].argv, ["claude", "--resume", "s-t1"]);
});

test("a lead label loop reopens each agent once", () => {
  const m = model([closed("t1", { labels: { "omnia.lead": "t2" } }), closed("t2", { labels: { "omnia.lead": "t1" } })]);
  assert.deepEqual(getReopenPlan({ model: m, address: "t1", scope: "all", liveNames: [] }).map((s) => s.address), ["t1", "t2"]);
});

test("the terminals worth an hc get: this computer's finished Claude ones from hc ls --all --json", () => {
  const text = JSON.stringify({ terminals: [
    { address: "t1", agent: "claude", state: "finished" },
    { address: "t2", agent: "claude-code", state: "finished" },
    { address: "t3", agent: "zsh", state: "finished" },
    { address: "t4", agent: "claude", state: "live" },
    { address: "vps/t5", agent: "claude", state: "finished" },
  ] });
  assert.deepEqual(readClosedCandidates(text), ["t1", "t2"]);
  assert.deepEqual(readClosedCandidates("not json"), []);
});

test("a space now gone still groups its closed agents, named from where", () => {
  const m = model([
    closed("t1", { labels: { "herdr.space": "sp1" } }),
    closed("t2", { labels: { "herdr.space": "sp-gone" }, where: "api / 2 · Deploy" }),
    closed("t3", { labels: { "herdr.space": "sp-gone" }, where: "api / 2 · Deploy" }),
  ]);
  const spaces = [{ id: "sp1", name: "web", machine: null }];
  assert.deepEqual(getClosedSpaces({ agents: m.agents, spaces }), [...spaces, { id: "sp-gone", name: "api", machine: null }]);
});

test("where read from the top level too, as hc ls --json gives it", () => {
  const t = closed("t1");
  delete t.labels.where;
  assert.equal(model([{ ...t, where: "api / 2 · Deploy" }]).agents[0].spaceName, "api");
});

test("a closed lead's agents nest under it, as deep as the team goes, in every view", () => {
  const m = model([
    closed("t1", { ago: 3 * MINUTE, labels: { "omnia.role": "lead", "omnia.name": "Checkout" } }),
    closed("t2", { ago: 2 * MINUTE, parent: "t1" }),
    closed("t3", { ago: 2 * MINUTE, parent: "t2" }),
    closed("t4", { ago: 2 * MINUTE, parent: "t1", labels: { "herdr.space": "sp2" } }),
    closed("t8"),
  ]);
  const spaces = [{ id: "sp1", name: "web", machine: null }, { id: "sp2", name: "api", machine: null }];
  /** @param {any[]} rows @returns {any[]} */
  const shape = (rows) => rows.map((r) => (r.kind === "lead" ? [r.lead.address, r.isCross, shape(r.children)] : [r.agent.address, r.isCross]));
  const grouped = (layout) => nestClosedGroups({
    groups: groupAgents({ agents: m.agents.map((a) => ({ address: a.address, space: a.space, status: "idle", pinned: false, tab: a.tab, tab_name: "" })), layout, leads: m.leads, spaces, machines: [] }).groups,
    model: m,
  });
  const [status] = grouped("status");
  assert.deepEqual(shape(status.rows), [["t8", true], ["t1", true, [["t2", false, [["t3", false]]], ["t4", true]]]]);
  assert.equal(status.count, 5);
  const [web, api] = grouped("space");
  assert.deepEqual(shape(web.rows), [["t1", false, [["t2", false, [["t3", false]]]]], ["t8", false]]);
  // Out of its lead's space it stays in its own, naming its lead.
  assert.deepEqual(api.rows.map((r) => [r.agent.address, r.lead?.address]), [["t4", "t1"]]);
});

test("the reopened terminal's address from hc run --json; null when hc answered something else", () => {
  assert.equal(readReopenedAddress('{"address":"t20","state":"live"}'), "t20");
  assert.equal(readReopenedAddress("error: no such folder"), null);
  assert.equal(readReopenedAddress('{"address":""}'), null);
});

test("just closed: the live Claude agents gone since the last look; a lead's agents closing with it go with its toast", () => {
  const seen = (address, lead = null) => ({ address, session: `s-${address}`, name: `n-${address}`, lead, leadName: lead ? `n-${lead}` : null });
  const before = [seen("t1"), seen("t2", "t1"), seen("t3", "t9"), seen("t4"), seen("t9")];
  const after = [seen("t4"), seen("t9")];
  assert.deepEqual(getJustClosed({ before, after, recent: [] }).map((a) => a.address), ["t1", "t3"]);
  assert.deepEqual(getJustClosed({ before, after: before, recent: [] }), []);
});

test("agents dying a moment after their lead closed are its toast's too", () => {
  const seen = (address, lead = null) => ({ address, session: `s-${address}`, name: `n-${address}`, lead, leadName: lead ? `n-${lead}` : null });
  const before = [seen("t2", "t1"), seen("t3", "t8")];
  assert.deepEqual(getJustClosed({ before, after: [], recent: ["t1"] }).map((a) => a.address), ["t3"]);
});

test("a live Claude agent's session on this computer; none for anything else", () => {
  const labels = { "revive.agent": "claude", "revive.session": "abc" };
  assert.equal(getLiveSession({ address: "t1", state: "live", labels }), "abc");
  assert.equal(getLiveSession({ address: "t1", labels }), "abc");
  assert.equal(getLiveSession({ address: "t1", state: "finished", labels }), null);
  assert.equal(getLiveSession({ address: "vps/t1", state: "live", labels }), null);
  assert.equal(getLiveSession({ address: "t1", state: "live", labels: { "revive.agent": "codex", "revive.session": "x" } }), null);
});

test("revive's flags lose any resume or session flag: Reopen adds its own --resume", () => {
  const flags = JSON.stringify(["--permission-mode", "auto", "--resume", "old", "-r", "old2", "--continue", "-c", "--session-id", "x", "--resume=old3", "--model", "opus"]);
  const m = model([closed("t1", { labels: { "revive.flags": flags } })]);
  assert.deepEqual(getReopenPlan({ model: m, address: "t1", scope: "one", liveNames: [] })[0].argv,
    ["claude", "--permission-mode", "auto", "--model", "opus", "--resume", "s-t1"]);
});

test("an agent with no space label groups under a named space, never a blank one", () => {
  const noSpace = (address, where) => {
    const t = closed(address, { where });
    delete t.labels["herdr.space"];
    return t;
  };
  const m = model([noSpace("t1", "api / 2 · Deploy"), noSpace("t2", "")]);
  assert.deepEqual(m.agents.map((a) => a.spaceName), ["api", "Unknown space"]);
  assert.deepEqual(getClosedSpaces({ agents: m.agents, spaces: [] }).map((s) => s.name), ["api", "Unknown space"]);
});

test("a session already coming back, or live again, is not reopened twice", () => {
  const steps = [{ session: "a", finishedAt: NOW - HOUR }, { session: "b", finishedAt: NOW - HOUR }];
  assert.equal(isReopenBusy({ steps, liveSessions: new Set(), startedAt: new Map() }), false);
  assert.equal(isReopenBusy({ steps, liveSessions: new Set(["b"]), startedAt: new Map() }), true);
  // Started after its close: still on its way, even once its Resuming gave up.
  assert.equal(isReopenBusy({ steps, liveSessions: new Set(), startedAt: new Map([["a", NOW - MINUTE]]) }), true);
  // Started before its latest close: it came back and closed again, so it reopens.
  assert.equal(isReopenBusy({ steps, liveSessions: new Set(), startedAt: new Map([["a", NOW - 2 * HOUR]]) }), false);
});

test("a closed lead's team: the sessions of every live agent under it when it closed", () => {
  const seen = (address, lead = null) => ({ address, session: `s-${address}`, name: address, lead, leadName: null });
  const before = [seen("t1"), seen("t2", "t1"), seen("t3", "t2"), seen("t4", "t9"), seen("t5", "t1")];
  assert.deepEqual(getTeamSessions({ lead: "t1", seen: before }), ["s-t2", "s-t5", "s-t3"]);
  assert.deepEqual(getTeamSessions({ lead: "t4", seen: before }), []);
  // A lead label loop ends.
  assert.deepEqual(getTeamSessions({ lead: "a", seen: [seen("a", "b"), seen("b", "a")] }), ["s-b"]);
});

test("Undo of a lead waits on the agents of its team not yet shown finished", () => {
  assert.deepEqual(getPendingTeam({ team: ["a", "b", "c"], finished: new Set(["a", "x"]) }), ["b", "c"]);
  assert.deepEqual(getPendingTeam({ team: ["a"], finished: new Set(["a"]) }), []);
  assert.deepEqual(getPendingTeam({ team: [], finished: new Set() }), []);
});

// Round 9: Gentrit closed a lead; its sub agents ended with it and Herdr's Revive resumed some of
// them on their own, out of the team. Restoring the lead takes the whole team back, numbered.
const incident = () => model([
  closed("t1", { ago: 3 * MINUTE, labels: { "omnia.role": "lead", "omnia.name": "Omnia Redesign!", "omnia.children": "18" } }),
  closed("t2", { ago: 3 * MINUTE, parent: "t1", name: "clean-back", labels: { "omnia.n": "18" } }),
  closed("t3", { ago: 3 * MINUTE, parent: "t1", name: "fast-switch", labels: { "omnia.n": "15" } }),
  closed("t4", { ago: 3 * MINUTE, parent: "t1", name: "peek-on-hover", labels: { "omnia.n": "14" } }),
  // Revive's: t3's session again in t30, no lead; t4's in t40, already put back under a live lead.
  live("t30", { session: "s-t3" }),
  live("t40", { session: "s-t4", labels: { "omnia.lead": "t9" } }),
  live("t9"),
]);

test("round 9: Restore all brings each sub agent back numbered under the lead; a number never goes on one alone", () => {
  const m = incident();
  assert.deepEqual(addresses(m), ["t1", "t2"]);
  const [lead, child] = getReopenPlan({ model: m, address: "t1", scope: "all", liveNames: [] });
  assert.deepEqual(lead.labels, ["omnia.role=lead", "omnia.name=Omnia Redesign!", "omnia.children=18"]);
  assert.deepEqual(child.labels, ["omnia.n=18"]);
  const under = getReopenArgs({ step: child, placement: { space: "sp1", tab: "tb9" }, parent: "t50" }).join(" ");
  assert.ok(under.includes("--parent t50 --label omnia.n=18"), under);
  const alone = getReopenArgs({ step: child, placement: { space: "sp1", tab: "tb9" }, parent: null }).join(" ");
  assert.ok(!alone.includes("omnia.n="), alone);
});

test("round 9: the sub agents Revive resumed out of the team go back under the restored lead, with their numbers", () => {
  const m = incident();
  assert.deepEqual(m.revived, [{ address: "t30", lead: "t1", n: "15" }]);
  assert.deepEqual(getRejoinPlan({ model: m, address: "t1", scope: "all" }), [{ address: "t30", lead: "t1", labels: ["omnia.n=15"] }]);
  assert.deepEqual(getRejoinPlan({ model: m, address: "t1", scope: "one" }), []);
  assert.deepEqual(getRejoinPlan({ model: m, address: "t2", scope: "all" }), []);
});

test("round 9: a sub agent restored alone goes under its lead when that one runs, at its address or its restored one", () => {
  const m = model([
    closed("t1", { ago: 9 * MINUTE }),
    closed("t2", { ago: 3 * MINUTE, parent: "t1", labels: { "omnia.n": "2" } }),
    // t1's session restored as t70: t2's lead runs again.
    live("t70", { session: "s-t1" }),
  ]);
  assert.deepEqual(addresses(m), ["t2"]);
  const [step] = getReopenPlan({ model: m, address: "t2", scope: "one", liveNames: [] });
  assert.equal(step.parent, null);
  assert.equal(step.liveLead, "t70");
  const running = model([closed("t2", { parent: "t1" }), live("t1")]);
  assert.equal(getReopenPlan({ model: running, address: "t2", scope: "one", liveNames: [] })[0].liveLead, "t1");
});
