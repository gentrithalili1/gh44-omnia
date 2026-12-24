import { test } from "node:test";
import assert from "node:assert/strict";
import {
  getHeadFit, getHeadState, getPaneMember, getDemoPaneMember, getPaneRole, getHeadCount, getHeadPlace, getDemoRepoPlace, getPlainTitle, getFolderText, getMemberPane, getLinksPane, getLinkXs, getBranchYs,
  HEAD_FULL_W, HEAD_COMPACT_W, HEAD_TIGHT_W, DEMO_KID_PREFIX, DEMO_SPLIT_NAME,
} from "../gh44-omnia/mods/gh44-desk/model/paneHead.js";
import { getArrangeAsk, getTeamGap, getRowMembers, getArrangeFlags, getTeamGrid, getTabBlockId, getRowCounts } from "../gh44-omnia/mods/gh44-desk/model/arrange.js";
import { getOutlineAsk, getOutlineColor, needsOutlineWrite } from "../gh44-omnia/mods/gh44-desk/model/outline.js";
import { getRepoPlace } from "../gh44-omnia/mods/gh44-desk/model/sidebar.js";
import { isProbeTerminal } from "../gh44-omnia/mods/gh44-desk/model/world.js";

const NOW = 1_000_000_000;
const MINUTE = 60_000;
// t1 leads t2, t3 (t3 waits on you) and t5; t3 leads t4; t9 is a lone agent.
const member = (id, lead, extra = {}) => ({ id, lead, label: id, n: null, name: id, root: "t1", isLeadRole: false, space: null, branch: "omnia-v2", pane: `p${id.slice(1)}`, isPinned: false, state: "working", reason: null, msg: null, since: NOW - 6 * MINUTE, labels: {}, ...extra });
const members = [
  member("t1", null), member("t2", "t1"), member("t3", "t1", { state: "needs" }), member("t4", "t3"), member("t5", "t1", { pane: null }),
  member("t9", null, { root: "t9" }),
];

test("round 6: a head drops the count and repo below 520, the branch and ⋯ below 340, the worktree below 240", () => {
  assert.equal(getHeadFit(HEAD_FULL_W), "full");
  assert.equal(getHeadFit(HEAD_FULL_W - 1), "compact");
  assert.equal(getHeadFit(HEAD_COMPACT_W), "compact");
  assert.equal(getHeadFit(HEAD_COMPACT_W - 1), "tight");
  assert.equal(getHeadFit(HEAD_TIGHT_W), "tight");
  assert.equal(getHeadFit(HEAD_TIGHT_W - 1), "mini");
  assert.equal(getHeadFit(0), "mini");
});

test("a live pane holds the member with its pane id, else the one with its terminal", () => {
  assert.equal(getPaneMember({ members, pane: { pane: "p2", terminal: "t2", tab: "A" } })?.id, "t2");
  // A sub-agent given a pane after Desk read the world: found by its terminal.
  assert.equal(getPaneMember({ members, pane: { pane: "p77", terminal: "t5", tab: "A" } })?.id, "t5");
  // A split the person made holds no member.
  assert.equal(getPaneMember({ members, pane: { pane: "p50", terminal: "t50", tab: "A" } }), null);
  assert.equal(getPaneMember({ members, pane: { pane: "p51", terminal: null, tab: "A", mod: "files" } }), null);
});

test("demo probes stand for the shown team: kid i is the i-th child in tree order, the split none, the rest the lead", () => {
  const at = (name) => getDemoPaneMember({ members, root: "t1", terminalName: name })?.id ?? null;
  assert.equal(at(null), "t1");
  assert.equal(at("desk-shot-pane"), "t1");
  // Tree order: t2, t3, then t3's child t4, then t5.
  assert.deepEqual([1, 2, 3, 4].map((i) => at(`${DEMO_KID_PREFIX}${i}`)), ["t2", "t3", "t4", "t5"]);
  assert.equal(at(`${DEMO_KID_PREFIX}9`), null);
  assert.equal(at(`${DEMO_KID_PREFIX}x`), null);
  // A render home of its own names its kids after its probe space (tools/desk-shot.sh).
  assert.equal(at("desk-shot-r6team-kid-2"), "t3");
  assert.equal(at(DEMO_SPLIT_NAME), null);
  assert.equal(getDemoPaneMember({ members, root: "nope", terminalName: null }), null);
});

test("a pane's role: a lead, a child (a grandchild too), a lone agent, or a plain pane", () => {
  const role = (id) => getPaneRole({ members, member: members.find((m) => m.id === id) ?? null });
  assert.deepEqual(role("t2"), { role: "child" });
  assert.deepEqual(role("t4"), { role: "child" });
  assert.deepEqual(role("t1"), { role: "lead" });
  assert.deepEqual(role("t9"), { role: "agent" });
  assert.deepEqual(role("nope"), { role: "plain" });
  // omnia.role=lead keeps the Lead pill with no child live.
  assert.equal(getPaneRole({ members: [member("t8", null, { isLeadRole: true })], member: member("t8", null, { isLeadRole: true }) }).role, "lead");
});

test("the count after the name: a lead's sub agents, nothing for a child or a lone agent", () => {
  const count = (id, role) => getHeadCount({ members, member: members.find((m) => m.id === id), role });
  assert.equal(count("t1", "lead"), "3 sub agents");
  assert.equal(count("t2", "child"), null);
  assert.equal(count("t9", "agent"), null);
});

test("a head's place: repo and worktree, a main checkout's folder, a folder outside a repo", () => {
  const home = "/Users/g";
  const read = (common, top) => getRepoPlace({ on: null, text: `${common}\n${top}\n` });
  assert.deepEqual(
    getHeadPlace({ repoPlace: read("/Users/g/Code/gh44-omnia/.git", "/Users/g/.herdr/worktrees/gh44-omnia/omnia-v2"), cwd: "/Users/g/.herdr/worktrees/gh44-omnia/omnia-v2/docs", home, branch: "feature/x" }),
    { repo: "gh44-omnia", folder: "omnia-v2", isWorktree: true, branch: "feature/x", path: "~/.herdr/worktrees/gh44-omnia/omnia-v2/docs" },
  );
  assert.deepEqual(
    getHeadPlace({ repoPlace: read("/Users/g/Code/frontend/.git", "/Users/g/Code/frontend"), cwd: "/Users/g/Code/frontend", home, branch: "main" }),
    { repo: null, folder: "frontend", isWorktree: false, branch: "main", path: "~/Code/frontend" },
  );
  assert.deepEqual(
    getHeadPlace({ repoPlace: getRepoPlace({ on: null, text: "" }), cwd: "/Users/g/notes", home, branch: null }),
    { repo: null, folder: "~/notes", isWorktree: false, branch: null, path: "~/notes" },
  );
  // Before git answers, only the branch shows.
  assert.deepEqual(getHeadPlace({ repoPlace: null, cwd: null, home, branch: "main" }), { repo: null, folder: null, isWorktree: false, branch: "main", path: null });
});

test("the demo world's place: main is the checkout, another branch a worktree", () => {
  const place = (branch) => getHeadPlace({ repoPlace: getDemoRepoPlace({ repo: "gh44-omnia", branch }), cwd: null, home: null, branch });
  assert.deepEqual(place("omnia-v2"), { repo: "gh44-omnia", folder: "omnia-v2", isWorktree: true, branch: "omnia-v2", path: null });
  assert.deepEqual(place("main"), { repo: null, folder: "gh44-omnia", isWorktree: false, branch: "main", path: null });
  assert.equal(getDemoRepoPlace({ repo: null, branch: "main" }), null);
});

test("a split's name: its given name, its program's title, its mod, else Terminal; folders under home as ~", () => {
  assert.equal(getPlainTitle({ pane: "p", terminal: "t", tab: "A", name: "logs", title: "zsh" }), "logs");
  assert.equal(getPlainTitle({ pane: "p", terminal: "t", tab: "A", name: null, title: "zsh" }), "zsh");
  assert.equal(getPlainTitle({ pane: "p", terminal: null, tab: "A", mod: "files", title: "" }), "files");
  assert.equal(getPlainTitle({ pane: "p", terminal: "t", tab: "A" }), "Terminal");
  assert.equal(getPlainTitle({ pane: "p", terminal: "t1z1", tab: "A", title: "t1z1" }), "Terminal");
  assert.equal(getFolderText({ cwd: "/Users/g/code", home: "/Users/g" }), "~/code");
  assert.equal(getFolderText({ cwd: "/Users/g", home: "/Users/g" }), "~");
  assert.equal(getFolderText({ cwd: "/Users/gx", home: "/Users/g" }), "/Users/gx");
  assert.equal(getFolderText({ cwd: null, home: "/Users/g" }), null);
});

test("round 6: Desk asks omnia-row again when the lead's tab gains or loses a child's pane, not for splits", () => {
  const panes = [{ pane: "p1", tab: "A" }, { pane: "p2", tab: "A" }, { pane: "p3", tab: "A" }, { pane: "p4", tab: "B" }, { pane: "p50", tab: "A" }];
  const ask = (extra = {}) => getArrangeAsk({ root: "t1", team: members, panes, ...extra });
  // t5 has no pane in the tab: it stays out of the row, which holds t2 and t3.
  // No tab size read (render checks): a 1140 × 850 tab, 8 side by side, 690px for the rows.
  const grid = ["--row-height", "230", "--cols", "8", "--fit-height", "690"];
  assert.deepEqual(ask(), { lead: "t1", key: "t1|A|8|8|230|t2:here,t3:here,t5:away", args: ["--gap", "8", "--links", "40", ...grid, "t1"], isLaidOut: false });
  // Desk's layout is in the tab: one row of 2 under its band, and no spine (that is 2 rows or more).
  assert.equal(ask({ panes: [...panes, { pane: "omnia-links:t1/0/0/2", tab: "A" }] })?.isLaidOut, true);
  assert.equal(ask({ panes: [...panes, { pane: "omnia-links:t1/0/0/2", tab: "A" }, { pane: "omnia-spine:t1/1,1", tab: "A" }] })?.isLaidOut, false);
  // Two rows: the spine with their counts.
  const narrow = { tabSize: { width: 200, height: 600 } };
  assert.equal(ask({ ...narrow, panes: [...panes, { pane: "omnia-spine:t1/1,1", tab: "A" }] })?.isLaidOut, true);
  assert.equal(ask({ ...narrow, panes: [...panes, { pane: "omnia-spine:t1/2", tab: "A" }] })?.isLaidOut, false);
  // No child here: laid out once no band or spine is left.
  const alone = panes.filter((p) => p.pane !== "p2" && p.pane !== "p3");
  assert.equal(ask({ panes: alone })?.isLaidOut, true);
  assert.equal(ask({ panes: [...alone, { pane: "omnia-links:t1/0/0/2", tab: "A" }] })?.isLaidOut, false);
  // A split the person made (p50) changes nothing; a child's pane leaving the tab or coming does.
  assert.equal(ask({ panes: panes.filter((p) => p.pane !== "p50") })?.key, ask()?.key);
  assert.notEqual(ask({ panes: panes.filter((p) => p.pane !== "p3") })?.key, ask()?.key);
  const t5here = { team: members.map((m) => (m.id === "t5" ? { ...m, pane: "p5" } : m)), panes: [...panes, { pane: "p5", tab: "A" }] };
  assert.equal(ask(t5here)?.key, "t1|A|8|8|230|t2:here,t3:here,t5:here");
  // The gaps follow Pane gaps, and Desk asks again when it changes.
  // Wider gaps fit one pane fewer side by side.
  assert.deepEqual(ask({ paneGaps: "12" })?.args, ["--gap", "12", "--links", "40", "--row-height", "230", "--cols", "7", "--fit-height", "690", "t1"]);
  // A narrow, short tab: 1 side by side, so 2 rows, each shortened so the lead keeps 160px.
  assert.deepEqual(ask({ tabSize: { width: 200, height: 600 } })?.key, "t1|A|8|1|180|t2:here,t3:here,t5:away");
  assert.deepEqual(ask({ paneGaps: "4" })?.args, getArrangeFlags("4").concat(["t1"]));
  assert.notEqual(ask({ paneGaps: "4" })?.key, ask()?.key);
  // A paneless lead, no root, a lead with no children: nothing to lay out.
  assert.equal(ask({ team: members.filter((m) => m.lead !== "t1") }), null);
  assert.equal(ask({ team: members.map((m) => (m.id === "t1" ? { ...m, pane: null } : m)) }), null);
  assert.equal(ask({ root: null }), null);
});

test("round 6: a mod pane stands for no one", () => {
  assert.equal(getPaneMember({ members, pane: { pane: "omnia-slot:t2", terminal: null, tab: "A", mod: "gh44-desk" } }), null);
});

const outlinePanes = [{ pane: "p1", terminal: "t1" }, { pane: "p3", terminal: "t3" }];

test("round 6: the needs outline asks for the waiting agents in this appearance's ochre and clears the other's", () => {
  const dark = getOutlineAsk({ members, appearance: "dark", panes: outlinePanes });
  const light = getOutlineAsk({ members, appearance: "light", panes: outlinePanes });
  assert.deepEqual(dark.args, ["outline", "--clear", getOutlineColor("light"), getOutlineColor("dark"), "t3"]);
  assert.deepEqual(light.args, ["outline", "--clear", getOutlineColor("dark"), getOutlineColor("light"), "t3"]);
  assert.notEqual(dark.key, light.key);
  assert.deepEqual(getOutlineAsk({ members: [], appearance: "dark", panes: outlinePanes }).args, ["outline", "--clear", getOutlineColor("light"), getOutlineColor("dark")]);
  // A waiting agent with no pane has nothing to outline.
  assert.deepEqual(getOutlineAsk({ members, appearance: "dark", panes: [outlinePanes[0]] }).waiting, []);
});

test("the needs outline is written for a new pane and an agent that starts or stops waiting, never for a pane that closed", () => {
  const ask = (panes, list = members) => getOutlineAsk({ members: list, appearance: "dark", panes });
  const last = ask(outlinePanes);
  const calm = members.map((m) => ({ ...m, state: "working" }));
  const is = (from, to) => needsOutlineWrite({ last: from, ask: to });
  assert.equal(is(null, last), true, "the first look");
  assert.equal(is(last, ask(outlinePanes)), false);
  // Round 8: a new pane gets its resting outline, so a later one never resizes it.
  assert.equal(is(last, ask([...outlinePanes, { pane: "p9", terminal: "t9" }])), true, "opened");
  assert.equal(is(last, ask([...outlinePanes, { pane: "omnia-links:t1/0/0/2", terminal: null }])), false, "a pane with no terminal");
  assert.equal(is(last, ask([outlinePanes[1]])), false, "closed");
  assert.equal(is(last, ask([outlinePanes[0]])), false, "the waiting agent closed: its outline went with it");
  assert.equal(is(last, ask(outlinePanes, calm)), true, "answered");
  assert.equal(is(ask(outlinePanes, calm), last), true, "waits");
  assert.equal(is(last, ask([outlinePanes[0], { pane: "p33", terminal: "t3" }])), true, "a waiting agent in a new pane");
  assert.equal(is(last, getOutlineAsk({ members, appearance: "light", panes: outlinePanes })), true, "the other appearance");
});

test("round 6: a member's pane is its own while Herdr has it, else none", () => {
  const panes = [{ pane: "p1" }];
  assert.equal(getMemberPane({ panes, member: { id: "t1", pane: "p1" } }), "p1");
  assert.equal(getMemberPane({ panes, member: { id: "t3", pane: "p3" } }), null);
  assert.equal(getMemberPane({ panes, member: { id: "t3", pane: null } }), null);
});

test("round 6: the render checks' probe agents are known by the app they report", () => {
  assert.equal(isProbeTerminal({ agent: "probe" }), true);
  assert.equal(isProbeTerminal({ app: "probe" }), true);
  assert.equal(isProbeTerminal({ report: { app: "probe" } }), true);
  assert.equal(isProbeTerminal({ agent: "claude-code", report: { app: "claude-code" } }), false);
  assert.equal(isProbeTerminal(null), false);
});

test("round 7: a lead's head shows its team's most urgent state, as its tab does; other heads their own", () => {
  const idleLead = members.map((m) => (m.id === "t1" ? { ...m, state: "idle" } : m));
  const lead = idleLead.find((m) => m.id === "t1");
  assert.equal(getHeadState({ members: idleLead, member: lead, role: "lead" }), "needs");
  const done = idleLead.map((m) => (m.id === "t1" ? m : { ...m, state: "done" }));
  assert.equal(getHeadState({ members: done, member: lead, role: "lead" }), "done");
  assert.equal(getHeadState({ members: idleLead, member: idleLead.find((m) => m.id === "t2"), role: "child" }), "working");
});

test("round 8: the team's panes keep Pane gaps' px apart, 8 when the stored choice is gone (off)", () => {
  assert.equal(getTeamGap("off"), 8);
  assert.equal(getTeamGap("4"), 4);
  assert.equal(getTeamGap("12"), 12);
  assert.equal(getTeamGap(null), 8);
});

test("round 8: the links band's lines: the lead's sub agents in its tab in pane order, one x per row pane", () => {
  const panes = [{ pane: "p1", tab: "A" }, { pane: "p3", tab: "A" }, { pane: "p2", tab: "A" }, { pane: "p4", tab: "B" }];
  assert.deepEqual(getRowMembers({ lead: "t1", tab: "A", team: members, panes }).map((m) => m.id), ["t3", "t2"]);
  assert.deepEqual(getRowMembers({ lead: "t1", tab: "B", team: members, panes }).map((m) => m.id), []);
  // Three 100px panes 8px apart: each line drops into its pane's middle.
  assert.deepEqual(getLinkXs({ width: 316, count: 3, gap: 8 }), [50, 158, 266]);
  assert.deepEqual(getLinkXs({ width: 316, count: 1, gap: 8 }), [158]);
  assert.deepEqual(getLinkXs({ width: 0, count: 3, gap: 8 }), []);
  assert.deepEqual(getLinkXs({ width: 316, count: 0, gap: 8 }), []);
  const mod = { terminal: null, tab: "A", mod: "gh44-desk" };
  assert.deepEqual(getLinksPane({ ...mod, pane: "omnia-links:t1/1/4/3" }), { kind: "band", lead: "t1", row: 1, from: 4, count: 3 });
  assert.deepEqual(getLinksPane({ ...mod, pane: "omnia-links:t1" }), { kind: "band", lead: "t1", row: 0, from: 0, count: null });
  assert.deepEqual(getLinksPane({ ...mod, pane: "omnia-spine:t1/4,3" }), { kind: "spine", lead: "t1", counts: [4, 3] });
  assert.equal(getLinksPane({ pane: "p1", terminal: "t1", tab: "A" }), null);
  // Two rows under 40px bands in a 540px spine: each row 230px, its branch 20px into its band.
  assert.deepEqual(getBranchYs({ height: 540, rows: 2, band: 40 }), [20, 290]);
  assert.deepEqual(getBranchYs({ height: 0, rows: 2, band: 40 }), []);
});

test("round 8: sub agents stay in one row down to 130 points (260 Retina pixels) each, and the rows leave the lead 160px", () => {
  // A 1150-point tab (2300 Retina pixels) fits 8 side by side: 6 sub agents stay in one row.
  assert.deepEqual(getTeamGrid({ tabSize: { width: 1150, height: 940 }, paneGaps: "8" }), { cols: 8, fit: 780 });
  assert.deepEqual(getRowCounts({ n: 6, cols: 8 }), [6]);
  assert.deepEqual(getTeamGrid({ tabSize: { width: 1000, height: 940 }, paneGaps: "8" }), { cols: 7, fit: 780 });
  assert.deepEqual(getRowCounts({ n: 12, cols: 7 }), [6, 6]);
  assert.deepEqual(getRowCounts({ n: 7, cols: 3 }), [3, 2, 2]);
  assert.deepEqual(getTeamGrid({ tabSize: { width: 200, height: 200 }, paneGaps: "8" }), { cols: 1, fit: 40 });
  assert.equal(getTabBlockId({ id: "root", children: [{ id: "x" }, { id: "term", content: { tab: "active" } }] }), "term");
  assert.equal(getTabBlockId({ id: "root", children: [] }), null);
});
