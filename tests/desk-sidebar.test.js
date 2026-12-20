import { test } from "node:test";
import assert from "node:assert/strict";
import {
  getSectionsTree, getDeskTerminals, getSpaceTarget, getClosedRows, getWorktrees, getAgentTooltip, getShortSpaceName, FOLD, SIDEBAR_COPY,
  getStatusGroups, getLensAt, getLensName, LENS,
} from "../gh44-omnia/mods/gh44-desk/model/sidebar.js";
import { getUnseen, getTurns } from "../gh44-omnia/mods/gh44-desk/model/unseen.js";
import { getDeskWorld } from "../gh44-omnia/mods/gh44-desk/model/world.js";
import { getDemoInput, getDemoSidebar, getDemoSeen } from "../gh44-omnia/mods/gh44-desk/model/demo.js";
import { getStoreDefault } from "../gh44-omnia/mods/gh44-desk/store.js";
import { openTeam } from "../gh44-omnia/mods/gh44-desk/model/tabs.js";

const NOW = 1_800_000_000_000;

// The comp's default scene: demo world, default folds, Omnia redesign's tab with its lead on the stage.
// The comp's not-seen set: the demo's seen map against its turns, Omnia redesign on the stage.
const demoUnseen = (stageId = "t41") => {
  const input = getDemoInput({ now: NOW });
  return getUnseen({ seen: getDemoSeen(), turns: getTurns({ terminals: input.terminals.filter((t) => t.program?.agent) }), stageId });
};

const demoTree = ({ fold = getStoreDefault("fold"), tab = openTeam({ tabs: [], active: null, root: "t41", focus: "t41" }).tabs[0], lens = LENS.spaces, unseen = demoUnseen() } = {}) => {
  const input = getDemoInput({ now: NOW });
  const world = getDeskWorld(input);
  const extras = getDemoSidebar();
  return getSectionsTree({
    world, terminals: getDeskTerminals(input), ports: extras.ports, closed: extras.closed, git: extras.git, fold, tab, unseen, lens,
  });
};

// One short line per row, to compare with the comp's sidebar top to bottom.
const line = (r) => {
  switch (r.kind) {
    case "section": return `${r.title}${r.sub ? ` · ${r.sub}` : ""}${r.isOpen ? "" : " (folded)"}`;
    case "machine": return `[${r.name}]`;
    case "space": return `space ${r.name} ${r.count}`;
    case "worktree": return `wt ${r.branch}`;
    case "group": return `${r.name} ${r.count}${r.urgent ? ` !${r.urgent}` : ""}`;
    case "stateGroup": return `${r.name} ${r.count}`;
    case "agent": return `${"  ".repeat(r.depth)}${r.isChild ? "└ " : ""}${r.label}`;
    case "terminal": return `${"  ".repeat(r.depth)}$ ${r.name}${r.ports.length ? ` :${r.ports.join(",")}` : ""}`;
    case "closed": return `  ↺ ${r.name} ${r.ago}`;
    case "empty": return `(${r.text})`;
    default: throw new Error(`unknown row ${r.kind}`);
  }
};

test("the Sections tree on the demo world matches the comp's sidebar, row for row", () => {
  assert.deepEqual(demoTree().map(line), [
    "Spaces (folded)",
    "Agents · By space",
    "gh44-omnia 6 !needs",
    "  Omnia redesign",
    "  └ 1 · audit",
    "  └ 2 · clean-view",
    "  └ 3 · task-doc",
    "  └ 4 · directions",
    "  fix new-agent focus",
    "gh44-theme 3 !blocked",
    "  State tokens",
    "  └ 1 · build-states",
    "  └ 2 · herdr-theme",
    "gh44-brain 2 !needs",
    "  learn tidy",
    "  address-review #171",
    "herdr-mods 1",
    "  pane header context",
    "Recently closed 2",
    "Terminals · By space",
    "gh44-omnia 1",
    "  $ omnia-decision :4444",
    "gh44-theme 1",
    "  $ theme-watch",
  ]);
});

test("Spaces open: machines with laptop or server and ssh, tiles with count, ↓behind, urgent state, worktrees only above one checkout", () => {
  const rows = demoTree({ fold: { closed: true } });
  const spaces = rows.slice(1, rows.findIndex((r) => r.kind === "section" && r.title === "Agents"));
  assert.deepEqual(spaces.map(line), [
    "[This computer]",
    "space gh44-omnia 6",
    "wt omnia-v2",
    "wt main",
    "space gh44-theme 3",
    "space gh44-brain 2",
    "[mini]",
    "space herdr-mods 1",
  ]);
  const [local, , , , theme, brain, mini, mods] = spaces;
  assert.equal(local.icon, "laptop");
  assert.equal(local.sub, null);
  assert.equal(mini.icon, "server");
  assert.equal(mini.sub, "ssh");
  assert.equal(theme.behind, 3);
  assert.equal(theme.urgent, "blocked");
  assert.equal(brain.urgent, "needs");
  // Closed space rows show working and done-not-seen too.
  assert.equal(mods.urgent, "quiet");
  const omnia = spaces[1];
  assert.equal(omnia.hasTwisty, true);
  assert.equal(omnia.isCurrent, true);
  assert.equal(theme.hasTwisty, false);
  assert.deepEqual([spaces[2].isCurrent, spaces[3].isCurrent], [true, false]);
  assert.equal(spaces[3].isLastChild, true);
  assert.equal(omnia.tooltip, "gh44-omnia · omnia-v2 · 1 need you · 3 working · 1 done · 1 idle");
});

test("indentation: group rows at depth 1, children flagged on tree lines with the last one marked", () => {
  const rows = demoTree();
  const team = rows.filter((r) => r.kind === "agent" && (r.id === "t41" || r.id.startsWith("t4")) && r.id !== "t46");
  assert.deepEqual(team.map((r) => [r.id, r.depth, r.isChild, r.isLastChild]), [
    ["t41", 1, false, false], ["t42", 1, true, false], ["t43", 1, true, false], ["t44", 1, true, false], ["t45", 1, true, true],
  ]);
  const lead = rows.find((r) => r.key === "ag-t41");
  assert.equal(lead.hasTwisty, true);
  assert.equal(lead.foldKey, FOLD.lead("t41"));
  assert.equal(lead.isLead, true);
  assert.equal(rows.find((r) => r.key === "ag-t46").hasTwisty, false);
});

test("needs you rows carry a second line with the reason and words; an error only its icon and red time", () => {
  const rows = demoTree();
  const needs = rows.find((r) => r.key === "ag-t43");
  assert.deepEqual(needs.sub, { reason: "Permission", msg: "Bash · python3 readview.py" });
  assert.equal(needs.since, "6m");
  assert.equal(needs.sinceTone, "needs");
  const error = rows.find((r) => r.key === "ag-t53");
  assert.equal(error.sub, null);
  assert.equal(error.since, "11m");
  assert.equal(error.sinceTone, "blocked");
  const working = rows.find((r) => r.key === "ag-t44");
  assert.equal(working.since, null);
  assert.equal(working.sub, null);
});

test("rows of the active tab are on the desk and the stage member is current", () => {
  const tab = openTeam({ tabs: [], active: null, root: "t41", focus: "t43" }).tabs[0];
  const rows = demoTree({ tab });
  const agents = rows.filter((r) => r.kind === "agent");
  assert.deepEqual(agents.filter((r) => r.isOnDesk).map((r) => r.id), ["t41", "t42", "t43", "t44", "t45"]);
  assert.deepEqual(agents.filter((r) => r.isCurrent).map((r) => r.id), ["t43"]);
  const diffTab = { ...tab, diff: { path: "x" } };
  assert.deepEqual(demoTree({ tab: diffTab }).filter((r) => r.kind === "agent" && r.isCurrent), []);
});

test("folding a lead hides its team, a space group its rows, a section its body", () => {
  const leadFolded = demoTree({ fold: { ...getStoreDefault("fold"), [FOLD.lead("t41")]: true } });
  assert.equal(leadFolded.some((r) => r.key === "ag-t42"), false);
  assert.equal(leadFolded.find((r) => r.key === "ag-t41").isOpen, false);
  const spaceFolded = demoTree({ fold: { ...getStoreDefault("fold"), [FOLD.agentSpace("omnia")]: true } });
  const head = spaceFolded.find((r) => r.key === "as-omnia");
  assert.equal(head.isOpen, false);
  // A folded group shows working and done-not-seen too.
  assert.equal(head.urgent, "needs");
  assert.equal(spaceFolded.some((r) => r.key === "ag-t41"), false);
  const mods = demoTree({ fold: { ...getStoreDefault("fold"), [FOLD.agentSpace("mods")]: true } }).find((r) => r.key === "as-mods");
  assert.equal(mods.urgent, "quiet");
  const sections = demoTree({ fold: { [FOLD.spaces]: true, [FOLD.agents]: true, [FOLD.terms]: true } });
  assert.deepEqual(sections.map(line), ["Spaces (folded)", "Agents · By space (folded)", "Terminals · By space (folded)"]);
});

test("Recently closed opens to its rows; Pinned shows flat, with space chips on leads and the lead in the tooltip", () => {
  const open = demoTree({ fold: { [FOLD.spaces]: true } });
  assert.deepEqual(open.filter((r) => r.kind === "closed").map(line), ["  ↺ spike read-view 3h", "  ↺ oncall triage 6h"]);
  const input = getDemoInput({ now: NOW });
  input.agents = input.agents.map((a) => (a.address === "t41" ? { ...a, pinned: true } : a));
  const world = getDeskWorld(input);
  world.members = world.members.map((m) => (m.id === "t43" ? { ...m, isPinned: true } : m));
  const rows = getSectionsTree({ world, fold: { [FOLD.spaces]: true } });
  const agentsAt = rows.findIndex((r) => r.key === "sec-agents");
  assert.equal(rows[agentsAt + 1].name, SIDEBAR_COPY.pinned);
  const pinned = rows.filter((r) => r.key.startsWith("pin-"));
  assert.deepEqual(pinned.map((r) => [r.id, r.chip]), [["t41", "omnia"], ["t43", null]]);
  assert.match(pinned[1].tooltip, /^Omnia redesign › 2 · clean-view · Needs you · Permission: /);
  assert.equal(rows.some((r) => r.kind === "stateGroup" && r.isClosed), false, "no closed group when nothing closed");
});

test("terminals: paned ones take their tab's space and pane name, paneless ones their label; empty shows the hint", () => {
  const spaces = [{ id: "s1", name: "web", machine: null, tabs: [{ id: "tab1", name: "main" }] }, { id: "s2", name: "api", machine: "mini", tabs: [] }];
  const terminals = [
    { address: "t1", state: "live", labels: {}, program: { agent: false } },
    { address: "t2", state: "live", name: "watch", argv: ["node", "w.mjs"], labels: { "herdr.space": "s2" }, program: { agent: false } },
    { address: "t3", state: "live", report: { state: "working" }, labels: {} },
    { address: "t4", state: "finished", labels: {} },
    { address: "t5", state: "live", name: "lost", labels: { "herdr.space": "gone" } },
  ];
  const panes = [{ pane: "p1", terminal: "t1", tab: "tab1", title: "pnpm dev", name: "dev server", cwd: "/x", status: null, program: { shell: false } }];
  const out = getDeskTerminals({ terminals, panes, spaces });
  assert.deepEqual(out.map((t) => [t.id, t.name, t.space, t.machine]), [["t1", "dev server", "s1", null], ["t2", "watch", "s2", "mini"], ["t5", "lost", null, null]]);
  assert.equal(out[1].cmd, "node w.mjs");
  const world = getDeskWorld({ terminals: [], agents: [], spaces, now: NOW });
  const rows = getSectionsTree({ world, terminals: out, ports: { t1: [3000, 5173] }, fold: {} });
  const termsAt = rows.findIndex((r) => r.key === "sec-terms");
  assert.deepEqual(rows.slice(termsAt).map(line), ["Terminals · By space", "web 1", "  $ dev server :3000,5173", "api 1", "  $ watch", "Other spaces 1", "  $ lost"]);
  const empty = getSectionsTree({ world, terminals: [], fold: {} });
  assert.equal(empty.at(-1).text, SIDEBAR_COPY.noTerminals);
  assert.equal(empty.find((r) => r.key === "empty-agents").text, "No agents yet.");
});

test("a shell tab makes its terminal row current", () => {
  const rows = demoTree({ tab: { id: "shell:t80", kind: "shell", term: "t80" } });
  assert.equal(rows.find((r) => r.key === "term-t80").isCurrent, true);
  assert.equal(rows.filter((r) => r.kind === "agent" && (r.isCurrent || r.isOnDesk)).length, 0);
});

test("a space click opens its tab, else its first team, else New work in it", () => {
  const world = getDeskWorld(getDemoInput({ now: NOW }));
  const tabs = [{ id: "team:t51", kind: "team", root: "t51" }];
  assert.deepEqual(getSpaceTarget({ world, tabs, space: "theme" }), { kind: "tab", id: "team:t51" });
  assert.deepEqual(getSpaceTarget({ world, tabs, space: "omnia" }), { kind: "agent", id: "t41" });
  assert.deepEqual(getSpaceTarget({ world: { ...world, members: [] }, tabs: [], space: "omnia" }), { kind: "new", space: "omnia" });
});

test("closed rows: one per close, newest first as the model gives them, ago in the comp's short form", () => {
  const model = { agents: [
    { address: "t9", name: "lead", space: "s1", finishedAt: NOW - 3 * 3_600_000, lead: null },
    { address: "t10", name: "child", space: "s1", finishedAt: NOW - 3 * 3_600_000, lead: "t9" },
    { address: "t11", name: "solo", space: "s2", finishedAt: NOW - 120_000, lead: null },
  ] };
  const formatAgo = ({ finishedAt, now }) => (now - finishedAt < 3_600_000 ? `${Math.floor((now - finishedAt) / 60_000)}m ago` : `${Math.floor((now - finishedAt) / 3_600_000)}h ago`);
  assert.deepEqual(getClosedRows(model, { now: NOW, formatAgo }), [
    { id: "t9", name: "lead", space: "s1", ago: "3h" },
    { id: "t11", name: "solo", space: "s2", ago: "2m" },
  ]);
});

test("worktrees: the space's own branch is the current checkout; detached ones drop out", () => {
  assert.deepEqual(getWorktrees({ checkouts: [{ branch: "main" }, { branch: null }, { branch: "omnia-v2" }], branch: "omnia-v2" }), [
    { branch: "main", isCurrent: false }, { branch: "omnia-v2", isCurrent: true },
  ]);
});

test("tooltips and chips use the comp's words", () => {
  assert.equal(getShortSpaceName("gh44-theme"), "theme");
  assert.equal(getShortSpaceName("herdr-mods"), "herdr-mods");
  const member = { label: "learn tidy", state: "needs", reason: "Question", msg: "Merge two sections?" };
  assert.equal(getAgentTooltip({ member, isUnseen: true }), "learn tidy · Needs you · Question: Merge two sections? · not seen yet");
  assert.equal(getAgentTooltip({ member: { label: "a", state: "working", reason: null, msg: "Reading" } }), "a · Working · Reading");
});

// By status (slice 2.2, desk.js treeStatus).
const agentsSection = (rows) => rows.slice(rows.findIndex((r) => r.key === "sec-agents"), rows.findIndex((r) => r.key === "sec-terms"));

test("the demo's not-seen set is the comp's start: audit, fix new-agent focus, address-review #171", () => {
  assert.deepEqual([...demoUnseen()].sort(), ["t42", "t46", "t62"]);
  assert.deepEqual([...demoUnseen("t42")].sort(), ["t46", "t62"], "the stage member has no dot");
});

test("By status on the demo world matches the comp: groups in order, oldest wait first, flat rows", () => {
  const rows = agentsSection(demoTree({ lens: LENS.status }));
  assert.deepEqual(rows.map(line), [
    "Agents · By status",
    "Needs you 2",
    "  2 · clean-view",
    "  learn tidy",
    "Blocked 1",
    "  2 · herdr-theme",
    "Done, not seen 3",
    "  1 · audit",
    "  fix new-agent focus",
    "  address-review #171",
    "Working 6",
    "  Omnia redesign",
    "  3 · task-doc",
    "  4 · directions",
    "  State tokens",
    "  1 · build-states",
    "  pane header context",
    "Recently closed 2",
  ]);
});

test("By status groups: Needs you and Blocked in their tone with a menu, rows flat with the lead in the tooltip and chips on leads", () => {
  const rows = agentsSection(demoTree({ lens: LENS.status }));
  const needs = rows.find((r) => r.key === "st-needs");
  assert.equal(needs.tone, "needs");
  assert.equal(needs.menuKey, "status:needs");
  assert.equal(needs.foldKey, FOLD.status("needs"));
  assert.equal(rows.find((r) => r.key === "st-blocked").tone, "blocked");
  assert.equal(rows.find((r) => r.key === "st-working").tone, null);
  const child = rows.find((r) => r.kind === "agent" && r.id === "t43");
  assert.equal(child.isChild, false, "flat: no tree lines");
  assert.equal(child.hasTwisty, false);
  assert.equal(child.depth, 1);
  assert.equal(child.chip, null, "children carry no space chip");
  assert.match(child.tooltip, /^Omnia redesign › 2 · clean-view · /);
  const lead = rows.find((r) => r.kind === "agent" && r.id === "t41");
  assert.equal(lead.chip, "omnia");
  assert.equal(lead.isLead, true);
  const audit = rows.find((r) => r.kind === "agent" && r.id === "t42");
  assert.equal(audit.isUnseen, true);
  assert.match(audit.tooltip, / · not seen yet$/);
});

test("By status: opening a not-seen agent moves it to its own state's group; folding a group keeps its head", () => {
  const opened = agentsSection(demoTree({ lens: LENS.status, unseen: demoUnseen("t42") })).map(line);
  assert.ok(opened.includes("Done, not seen 2"));
  assert.ok(opened.includes("Done 1"));
  assert.equal(opened.at(-2), "  1 · audit", "Done sits last, before Recently closed");
  const folded = agentsSection(demoTree({ lens: LENS.status, fold: { ...getStoreDefault("fold"), [FOLD.status("working")]: true } })).map(line);
  assert.ok(folded.includes("Working 6"));
  assert.ok(!folded.includes("  task-doc") && !folded.includes("  3 · task-doc"));
});

test("status groups: quiet counts as working; an unseen agent that waits or works stays in its state's group; empty groups drop", () => {
  const m = (id, state, since = null) => ({ id, state, since });
  const world = { spaces: [], members: [m("a", "quiet"), m("b", "needs", 5), m("c", "needs", 2), m("d", "done"), m("e", "working"), m("f", "idle")], now: 0 };
  const groups = getStatusGroups({ world, unseen: new Set(["b", "e", "f"]) });
  assert.deepEqual(groups.map((g) => [g.key, g.members.map((x) => x.id)]), [
    ["needs", ["c", "b"]],
    ["unseen", ["f"]],
    ["working", ["a", "e"]],
    ["done", ["d"]],
  ]);
});

test("the lens: ⌥1 By space, ⌥2 By status, ⌥3 on custom views, none in Merged; the subtitle names it", () => {
  assert.equal(getLensAt({ n: 1, side: "sections" }), LENS.spaces);
  assert.equal(getLensAt({ n: 2, side: "sections" }), LENS.status);
  assert.equal(getLensAt({ n: 3, side: "sections" }), null);
  assert.equal(getLensAt({ n: 3, side: "sections", viewIds: ["v1"] }), "v1");
  assert.equal(getLensAt({ n: 2, side: "merged" }), null);
  assert.equal(getLensName(LENS.status), "By status");
  assert.equal(getLensName(LENS.spaces), "By space");
  assert.equal(getLensName(undefined), "By space");
});
