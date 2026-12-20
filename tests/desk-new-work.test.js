import { test } from "node:test";
import assert from "node:assert/strict";
import {
  getPreselection, pickSpace, getTabLead, getSpaceOptions, getCheckoutOptions, getTypeOptions, getMachineOptions, getOptionLabel,
  fitChoice, getStartName, getHcName, getBranchName, getStartNonce, getLabelArgs, getCliArgs, getStartPlan, getStartArgs, getStartToast,
  findStarted, addRecent, getShownRecent, getRecentText, getPickerQuery, insertPick, getDemoStartTerminal, withDemoStarts,
  DEMO_RECENT, RECENT_MAX, START_LABEL, NAME_LABEL, NEW_WORK_COPY,
} from "../gh44-omnia/mods/gh44-desk/model/newWork.js";
import { getDeskWorld } from "../gh44-omnia/mods/gh44-desk/model/world.js";

const NOW = 1_800_000_000_000;

// Two local spaces and one on the mini: lead t1 (with child t2) in omnia, t5 alone in theme.
const world = getDeskWorld({
  now: NOW,
  spaces: [
    { id: "sp1", name: "omnia", branch: "main" },
    { id: "sp2", name: "theme", branch: "round-3" },
    { id: "sp3", name: "web", branch: "main", machine: "mini" },
  ],
  terminals: [
    { address: "t1", name: "Omnia redesign", status: "working", report: { state: "working" }, labels: { "herdr.space": "sp1" } },
    { address: "t2", name: "native stack", parent: "t1", status: "idle", report: { state: "idle" }, labels: { "omnia.n": "1" } },
    { address: "t5", name: "State tokens", status: "idle", report: { state: "idle" }, labels: { "herdr.space": "sp2" } },
  ],
  agents: [{ address: "t1", space: "sp1" }, { address: "t5", space: "sp2" }],
});
const team = (root) => ({ kind: "team", root });
const SP1 = { id: "sp1", name: "omnia", folder: "/c/omnia", branch: "main", machine: null };
const SP3 = { id: "sp3", name: "web", folder: "/m/web", branch: "main", machine: "mini" };
const LEAD = { id: "t1", name: "Omnia redesign", cwd: "/w/omnia-v2", space: "sp1" };

test("a lead's menu preselects a child of that lead, in the lead's space", () => {
  const { choice, lead } = getPreselection({ world, tab: team("t5"), last: { space: "sp2" }, lead: "t1" });
  assert.deepEqual(choice, { space: "sp1", checkout: "new", type: "child", machine: "local" });
  assert.equal(lead, "t1");
});

test("a space's menu preselects that space; a tab with a lead offers the child option as an agent", () => {
  const fromSpace = getPreselection({ world, tab: team("t1"), last: null, space: "sp2" });
  assert.equal(fromSpace.choice.space, "sp2");
  assert.equal(fromSpace.choice.type, "agent");
  assert.equal(fromSpace.lead, "t1");
  assert.equal(getTabLead({ world, tab: team("t5") }), null);
  assert.equal(getTabLead({ world, tab: { kind: "shell" } }), null);
});

test("no menu: the shown tab's space, else the last pick, else the first space; a remote space brings its machine", () => {
  assert.equal(getPreselection({ world, tab: team("t5"), last: { space: "sp1" } }).choice.space, "sp2");
  assert.equal(getPreselection({ world, tab: null, last: { space: "sp3" } }).choice.machine, "mini");
  assert.equal(getPreselection({ world, tab: null, last: { space: "gone" } }).choice.space, "sp1");
  assert.equal(getPreselection({ world: { ...world, spaces: [] }, tab: null, last: null }).choice.space, null);
});

test("the last checkout stays; Settings defaults fill what is not set; an unknown lead is ignored", () => {
  assert.equal(getPreselection({ world, tab: null, last: { checkout: "current" } }).choice.checkout, "current");
  const defaults = { type: "lead", checkout: "current" };
  assert.deepEqual(getPreselection({ world, tab: null, last: null, defaults }).choice, { space: "sp1", checkout: "current", type: "lead", machine: "local" });
  assert.equal(getPreselection({ world, tab: null, last: null, lead: "t99" }).choice.type, "agent");
  assert.equal(getPreselection({ world, tab: null, last: null, defaults: { type: "child" } }).choice.type, "agent");
});

test("picking a space brings its machine; a child without a lead falls back to an agent", () => {
  const choice = { space: "sp1", checkout: "new", type: "agent", machine: "local" };
  assert.equal(pickSpace({ world, choice, space: "sp3" }).machine, "mini");
  assert.equal(fitChoice({ choice: { ...choice, type: "child" }, lead: null }).type, "agent");
  assert.equal(fitChoice({ choice: { ...choice, type: "child" }, lead: "t1" }).type, "child");
});

test("the sentence's options read as in the comp", () => {
  assert.deepEqual(getSpaceOptions({ spaces: world.spaces }).map((o) => o.label), ["omnia", "theme", "web"]);
  assert.deepEqual(getCheckoutOptions({ space: SP1 }), [{ value: "new", label: "+ new worktree" }, { value: "current", label: "main (current)" }]);
  assert.equal(getCheckoutOptions({ space: { id: "x", name: "notes", branch: null } })[1].label, "notes (current)");
  assert.deepEqual(getTypeOptions({ leadName: null }).map((o) => o.label), ["an agent", "a lead"]);
  assert.deepEqual(getTypeOptions({ leadName: "Omnia redesign" }).map((o) => o.label), ["an agent", "a lead", "a child of Omnia redesign"]);
  assert.deepEqual(getMachineOptions({ spaces: world.spaces }), [{ value: "local", label: "this computer" }, { value: "mini", label: "mini" }]);
  assert.equal(getOptionLabel({ options: getMachineOptions({ spaces: [] }), value: "local" }), NEW_WORK_COPY.thisComputer);
  assert.equal(getOptionLabel({ options: [], value: "x" }), "x");
});

test("names: the prompt's first words, an hc name, a branch, a nonce", () => {
  assert.equal(getStartName("Fix the #171 review comments in the layout recipe"), "Fix the #171 review");
  assert.equal(getHcName("Fix the #171 review"), "fix-the-171-review");
  assert.equal(getHcName("!!!"), "");
  assert.equal(getBranchName({ text: "Fix the login redirect https://x.io/a now please", fallback: "w" }), "fix-the-login-redirect-now");
  assert.equal(getBranchName({ text: "!!", fallback: "work-n1" }), "work-n1");
  assert.match(getStartNonce({ now: NOW, salt: 12345 }), /^n[a-z0-9]+$/);
  assert.notEqual(getStartNonce({ now: NOW, salt: 1 }), getStartNonce({ now: NOW, salt: 2 }));
});

test("an agent on a new worktree: omnia-work on the space's folder, labeled with the nonce and the name", () => {
  const plan = getStartPlan({ text: "Fix the login redirect", choice: { space: "sp1", checkout: "new", type: "agent", machine: "local" }, space: SP1, lead: null, nonce: "n1" });
  assert.equal(plan.kind, "work");
  assert.deepEqual(getCliArgs({ plan, hasLabels: true }), [
    "--repo", "/c/omnia", "--label", "omnia.start=n1", "--label", "omnia.name=Fix the login redirect", "--", "Fix the login redirect",
  ]);
  assert.deepEqual(getCliArgs({ plan, hasLabels: false }), ["--repo", "/c/omnia", "--", "Fix the login redirect"]);
  assert.equal(getStartArgs, getStartPlan);
});

test("a lead: omnia-work --lead, the brief and topic as its first message, its role label", () => {
  const plan = getStartPlan({ text: "Ship Desk", choice: { space: "sp1", checkout: "new", type: "lead", machine: "local" }, space: SP1, lead: null, nonce: "n2", brief: "BRIEF" });
  assert.equal(plan.kind, "work");
  assert.deepEqual(plan.args, ["--repo", "/c/omnia", "--lead"]);
  assert.deepEqual(plan.tail, ["--prompt", "BRIEF\n\nYour topic: Ship Desk", "--", "Ship Desk"]);
  assert.equal(plan.labels["omnia.role"], "lead");
});

test("a child: omnia-child from its lead, in the lead's folder or a new worktree of its repo", () => {
  const current = getStartPlan({ text: "Fix the tests", choice: { space: "sp2", checkout: "current", type: "child", machine: "local" }, space: SP1, lead: LEAD, nonce: "n3" });
  assert.equal(current.kind, "child");
  assert.equal(current.lead, "t1");
  assert.deepEqual(getCliArgs({ plan: current, hasLabels: true }), [
    "--name", "fix-the-tests", "--label", "omnia.start=n3", "--label", "omnia.name=Fix the tests", "--", "Fix the tests",
  ]);
  const fresh = getStartPlan({ text: "Fix the tests", choice: { space: "sp1", checkout: "new", type: "child", machine: "local" }, space: SP1, lead: LEAD, nonce: "n3" });
  assert.deepEqual(fresh.args.slice(0, 3), ["--worktree", "/w/omnia-v2", "fix-the-tests"]);
});

test("the current checkout opens a tab in that space; another machine a tab there or a new space", () => {
  const choice = { space: "sp1", checkout: "current", type: "agent", machine: "local" };
  const tab = getStartPlan({ text: "Look at it", choice, space: SP1, lead: null, nonce: "n4" });
  assert.deepEqual(tab, { kind: "tab", space: "sp1", name: "Look at it", task: "Look at it", labels: { [START_LABEL]: "n4", [NAME_LABEL]: "Look at it" } });
  const remoteTab = getStartPlan({ text: "Look", choice: { ...choice, space: "sp3", machine: "mini" }, space: SP3, lead: null, nonce: "n5" });
  assert.equal(remoteTab.kind, "tab");
  const remoteSpace = getStartPlan({ text: "Look", choice: { ...choice, checkout: "new", machine: "mini" }, space: SP1, lead: null, nonce: "n6" });
  assert.deepEqual([remoteSpace.kind, remoteSpace.kind === "space" ? remoteSpace.machine : null], ["space", "mini"]);
  const noSpace = getStartPlan({ text: "Look", choice: { ...choice, space: null, checkout: "new" }, space: null, lead: null, nonce: "n7" });
  assert.equal(noSpace.kind === "work" ? noSpace.args[1] : null, "auto");
});

test("the start toast names the CLI and the space, as the comp says it", () => {
  const work = getStartPlan({ text: "x y", choice: { space: "sp1", checkout: "new", type: "agent", machine: "local" }, space: SP1, lead: null, nonce: "n" });
  assert.equal(getStartToast({ plan: work, spaceName: "omnia", isHaikuOn: true }), "Started with omnia-work in omnia. Haiku names it in a few seconds.");
  const child = getStartPlan({ text: "x y", choice: { space: "sp1", checkout: "current", type: "child", machine: "local" }, space: SP1, lead: LEAD, nonce: "n" });
  assert.equal(getStartToast({ plan: child, spaceName: "omnia", isHaikuOn: false }), "Started with omnia-child in omnia.");
  const tab = getStartPlan({ text: "x y", choice: { space: "sp1", checkout: "current", type: "agent", machine: "local" }, space: SP1, lead: null, nonce: "n" });
  assert.equal(getStartToast({ plan: tab, spaceName: "omnia", isHaikuOn: true }), "Started in omnia. Haiku names it in a few seconds.");
});

test("finding the started agent: its label, the printed address, the printed folder, a new tab or space", () => {
  const terminals = [
    { address: "t1", labels: {} },
    { address: "t7", labels: { [START_LABEL]: "n1" } },
    { address: "t8", cwd: "/w/fix/", labels: {} },
    { address: "t9", state: "finished", labels: { [START_LABEL]: "n2" } },
  ];
  assert.equal(findStarted({ match: { nonce: "n1", known: [] }, terminals }), "t7");
  assert.equal(findStarted({ match: { nonce: "n2", known: [] }, terminals }), null);
  assert.equal(findStarted({ match: { nonce: "x", known: [], address: "t1" }, terminals }), "t1");
  assert.equal(findStarted({ match: { nonce: "x", known: ["t1"], folder: "/w/fix" }, terminals }), "t8");
  assert.equal(findStarted({ match: { nonce: "x", known: ["t1", "t7", "t8"], folder: "/w/fix" }, terminals }), null);
  const agents = [{ address: "t1", space: "sp1" }, { address: "t8", space: "sp1" }, { address: "t7", space: "sp9" }];
  assert.equal(findStarted({ match: { nonce: "x", known: ["t1"], space: "sp1" }, terminals: [], agents }), "t8");
  const spaces = [{ id: "sp1", machine: null }, { id: "sp9", machine: "mini" }];
  assert.equal(findStarted({ match: { nonce: "x", known: ["t1"], machine: "mini", knownSpaces: ["sp1"] }, terminals: [], agents, spaces }), "t7");
  assert.equal(findStarted({ match: { nonce: "x", known: ["t1"], machine: "mini", knownSpaces: ["sp1", "sp9"] }, terminals: [], agents, spaces }), null);
});

test("recents: the first line, newest first, no repeats, at most five; chips show two", () => {
  let recent = addRecent({ recent: null, text: "/gh44-learn tidy\nmore" });
  recent = addRecent({ recent, text: "  /gh44-address-review #171 " });
  recent = addRecent({ recent, text: "/gh44-learn tidy" });
  assert.deepEqual(recent, ["/gh44-learn tidy", "/gh44-address-review #171"]);
  for (let i = 0; i < 7; i += 1) recent = addRecent({ recent, text: `task ${i}` });
  assert.equal(recent.length, RECENT_MAX);
  assert.equal(addRecent({ recent: ["a"], text: "   " }).length, 1);
  assert.deepEqual(getShownRecent({ recent, isDemo: false }), ["task 6", "task 5"]);
  assert.deepEqual(getShownRecent({ recent, isDemo: true }), DEMO_RECENT);
  assert.equal(getRecentText("/gh44-learn tidy"), "/gh44-learn tidy ");
});

test("/ and @ open their pickers at the cursor; # stays text; a pick replaces the word", () => {
  assert.deepEqual(getPickerQuery({ text: "run /gh44-le", cursor: 12 }), { trigger: "/", start: 4, typed: "gh44-le" });
  assert.deepEqual(getPickerQuery({ text: "see @src/ma", cursor: 11 }), { trigger: "@", start: 4, typed: "src/ma" });
  assert.equal(getPickerQuery({ text: "fix #171", cursor: 8 }), null);
  assert.equal(getPickerQuery({ text: "a/b", cursor: 3 }), null);
  const picked = insertPick({ text: "run /gh44-le now", cursor: 12, query: { trigger: "/", start: 4 }, value: "gh44-learn" });
  assert.deepEqual(picked, { text: "run /gh44-learn now", cursor: 16 });
  const file = insertPick({ text: "@ma", cursor: 3, query: { trigger: "@", start: 0 }, value: "src/main.js" });
  assert.deepEqual(file, { text: "@src/main.js ", cursor: 13 });
});

test("demo mode: a started agent joins the demo world as a working member of its space or lead", () => {
  const plan = getStartPlan({ text: "Fix it now", choice: { space: "sp1", checkout: "current", type: "child", machine: "local" }, space: SP1, lead: LEAD, nonce: "n9" });
  const terminal = getDemoStartTerminal({ address: "t90", nonce: "n9", name: "Fix it now", plan, space: "sp1", lead: "t1", now: NOW });
  const input = { terminals: [], agents: [], spaces: [{ id: "sp1", name: "omnia" }], now: NOW };
  const next = withDemoStarts({ input, started: [terminal, { bad: true }] });
  assert.equal(next.terminals.length, 1);
  assert.equal(withDemoStarts({ input, started: null }), input);
  const member = getDeskWorld(next).members.find((m) => m.id === "t90");
  assert.equal(member?.name, "Fix it now");
  assert.equal(member?.state, "working");
  const lone = getDemoStartTerminal({ address: "t91", nonce: "n10", name: "Solo", plan: getStartPlan({ text: "Solo", choice: { space: "sp1", checkout: "new", type: "agent", machine: "local" }, space: SP1, lead: null, nonce: "n10" }), space: "sp1", lead: null, now: NOW });
  assert.equal(getDeskWorld(withDemoStarts({ input, started: [lone] })).members[0].space, "sp1");
  assert.deepEqual(getLabelArgs({ a: "1" }), ["--label", "a=1"]);
});

test("the demo world's Haiku names a start from its first words that say something", async () => {
  const { getDemoHaikuName } = await import("../gh44-omnia/mods/gh44-desk/model/newWork.js");
  assert.equal(getDemoHaikuName("Fix the #171 review comments in the layout recipe"), "review comments layout");
  assert.equal(getDemoHaikuName("fix it"), "new work");
});

test("the new command's value preselects a lead, a space or a text", async () => {
  const { parseNewWorkValue, getCommandOwner } = await import("../gh44-omnia/mods/gh44-desk/commands.js");
  assert.deepEqual(parseNewWorkValue(null), {});
  assert.deepEqual(parseNewWorkValue("lead:t41"), { lead: "t41" });
  assert.deepEqual(parseNewWorkValue("space:sp1"), { space: "sp1" });
  assert.deepEqual(parseNewWorkValue("text:fix: the thing"), { text: "fix: the thing" });
  assert.deepEqual(parseNewWorkValue("nope:x"), {});
  assert.deepEqual(parseNewWorkValue("lead:"), {});
  assert.equal(getCommandOwner("startWork"), "tabrow");
});
