import { test } from "node:test";
import assert from "node:assert/strict";
import {
  getSectionsTree, getDeskTerminals, getSpaceTarget, getClosedRows, getWorktrees, getAgentTooltip, getShortSpaceName, FOLD, SIDEBAR_COPY,
  getStatusGroups, getTeamStatusKey, getLensAt, getLensName, LENS, getMergedTree, getSidebarTree, SIDE, isMerged, getRailTiles, getCollapseCopy, getSidePlan, SIDE_PX, withSideWish, getShownCount,
  parseCheckoutSpaceId, getWorktreeMenuKey, getRowTime,
} from "../gh44-omnia/mods/gh44-desk/model/sidebar.js";
import { getUnseen, getTurns } from "../gh44-omnia/mods/gh44-desk/model/unseen.js";
import { withTreeGuides } from "../gh44-omnia/mods/gh44-desk/model/treeGuides.js";
import { getDeskWorld } from "../gh44-omnia/mods/gh44-desk/model/world.js";
import { getDemoInput, getDemoSidebar, getDemoSeen } from "../gh44-omnia/mods/gh44-desk/model/demo.js";
import { getStoreDefault } from "../gh44-omnia/mods/gh44-desk/store.js";
import { openTeam } from "../gh44-omnia/mods/gh44-desk/model/tabs.js";
import { getRowSource } from "../gh44-omnia/mods/gh44-desk/model/drop.js";
import { getCheckoutMenu, parseCheckoutMenuValue, parseMenuKey } from "../gh44-omnia/mods/gh44-desk/model/menus.js";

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
    case "group": return `${r.name} ${r.count}${r.mark ? ` ■${r.mark}` : ""}${r.urgent ? ` !${r.urgent}` : ""}`;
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
    "gh44-omnia 6 ■needs",
    "  Omnia redesign",
    "  └ 1 · audit",
    "  └ 2 · clean-view",
    "  └ 3 · task-doc",
    "  └ 4 · directions",
    "  fix new-agent focus",
    "gh44-theme 3 ■blocked",
    "  State tokens",
    "  └ 1 · build-states",
    "  └ 2 · herdr-theme",
    "gh44-brain 2 ■needs",
    "  learn tidy",
    "  address-review #171",
    "herdr-mods 1 ■quiet",
    "  pane header context",
    "Terminals",
    "gh44-omnia 1",
    "  $ omnia-decision :4444",
    "gh44-theme 1",
    "  $ theme-watch",
  ]);
});

test("Spaces open: machines with laptop or server and ssh, tiles with count, ↓behind, urgent state, worktrees only above one checkout", () => {
  const rows = demoTree({ fold: {} });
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
  // Spaces rows carry no state: Agents shows it.
  for (const r of [theme, brain, mods]) assert.equal("mark" in r, false);
  const omnia = spaces[1];
  assert.equal(omnia.hasTwisty, true);
  assert.equal(omnia.isCurrent, true);
  assert.equal(theme.hasTwisty, false);
  assert.deepEqual([spaces[2].isCurrent, spaces[3].isCurrent], [true, false]);
  assert.equal(withTreeGuides(rows).find((r) => r.key === spaces[3].key).guide.elbow.isLast, true);
  assert.equal(omnia.tooltip, "gh44-omnia · omnia-v2 · 1 need you · 3 working · 1 done · 1 idle");
});

test("indentation: group rows at depth 1, children flagged on tree lines with the last one marked", () => {
  const rows = withTreeGuides(demoTree());
  const team = rows.filter((r) => r.kind === "agent" && (r.id === "t41" || r.id.startsWith("t4")) && r.id !== "t46");
  assert.deepEqual(team.map((r) => [r.id, r.depth, r.isChild, Boolean(r.guide.elbow?.isLast)]), [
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
  assert.equal(working.since, "4m");
  assert.equal(working.sinceTone, null);
  assert.equal(working.sub, null);
});

test("every agent row ends with the time in its state: now under a minute, nothing when Herdr does not know", () => {
  const now = 1_800_000_000_000;
  assert.equal(getRowTime({ since: now - 59_000, now }), "now");
  assert.equal(getRowTime({ since: now - 60_000, now }), "1m");
  assert.equal(getRowTime({ since: now - 26 * 3_600_000, now }), "1d");
  assert.equal(getRowTime({ since: null, now }), null);
  assert.ok(demoTree().filter((r) => r.kind === "agent").every((r) => r.since));
});

test("rows of the active tab are on the desk and the stage member is current", () => {
  const tab = openTeam({ tabs: [], active: null, root: "t41", focus: "t43" }).tabs[0];
  const rows = demoTree({ tab });
  const agents = rows.filter((r) => r.kind === "agent");
  assert.deepEqual(agents.filter((r) => r.isOnDesk).map((r) => r.id), ["t41", "t42", "t43", "t44", "t45"]);
  assert.deepEqual(agents.filter((r) => r.isCurrent).map((r) => r.id), ["t43"]);
});

test("folding a lead hides its team, a space group its rows, a section its body", () => {
  const leadFolded = demoTree({ fold: { ...getStoreDefault("fold"), [FOLD.lead("t41")]: true } });
  assert.equal(leadFolded.some((r) => r.key === "ag-t42"), false);
  assert.equal(leadFolded.find((r) => r.key === "ag-t41").isOpen, false);
  // Round 8: folded, a lead's icon shows its team's most urgent state; open, its own.
  assert.equal(leadFolded.find((r) => r.key === "ag-t41").mark, "needs");
  assert.equal(demoTree({ fold: getStoreDefault("fold") }).find((r) => r.key === "ag-t41").mark, "working");
  const spaceFolded = demoTree({ fold: { ...getStoreDefault("fold"), [FOLD.agentSpace("omnia")]: true } });
  const head = spaceFolded.find((r) => r.key === "as-omnia");
  assert.equal(head.isOpen, false);
  // A space group's square shows its most urgent state, folded or open; no ring at its end.
  assert.equal(head.mark, "needs");
  assert.equal(head.urgent, null);
  assert.equal(spaceFolded.some((r) => r.key === "ag-t41"), false);
  const mods = demoTree({ fold: { ...getStoreDefault("fold"), [FOLD.agentSpace("mods")]: true } }).find((r) => r.key === "as-mods");
  assert.equal(mods.mark, "quiet");
  const sections = demoTree({ fold: { [FOLD.spaces]: true, [FOLD.agents]: true, [FOLD.terms]: true } });
  assert.deepEqual(sections.map(line), ["Spaces (folded)", "Agents · By space (folded)", "Terminals (folded)"]);
});

test("folded with every agent idle, a space group's square and a lead's icon are bare; open, they keep their idle ring", () => {
  const input = getDemoInput({ now: NOW });
  const base = getDeskWorld(input);
  const world = { ...base, members: base.members.map((m) => ({ ...m, state: "idle" })) };
  const tree = (fold) => getSectionsTree({ world, terminals: getDeskTerminals(input), fold, tab: null, unseen: null, lens: LENS.spaces });
  const folded = tree({ ...getStoreDefault("fold"), [FOLD.agentSpace("omnia")]: true }).find((r) => r.key === "as-omnia");
  assert.equal(folded.mark, null);
  assert.equal(folded.isBare, true);
  const open = tree(getStoreDefault("fold")).find((r) => r.key === "as-omnia");
  assert.equal(open.mark, "idle");
  assert.equal(open.isBare, false);
  // A folded lead whose team is all idle: its crown alone; open, its own idle ring.
  assert.equal(tree({ ...getStoreDefault("fold"), [FOLD.lead("t41")]: true }).find((r) => r.key === "ag-t41").isBare, true);
  assert.equal(tree(getStoreDefault("fold")).find((r) => r.key === "ag-t41").isBare, false);
  // Anything else in the team brings the status back.
  const busy = { ...world, members: world.members.map((m) => (m.id === "t42" ? { ...m, state: "done" } : m)) };
  const busyLead = getSectionsTree({ world: busy, terminals: getDeskTerminals(input), fold: { ...getStoreDefault("fold"), [FOLD.lead("t41")]: true }, tab: null, unseen: null, lens: LENS.spaces })
    .find((r) => r.key === "ag-t41");
  assert.deepEqual([busyLead.mark, busyLead.isBare], ["done", false]);
});

test("Recently closed has no section of its own (a search filter now); Pinned shows flat, with space chips on leads and the lead in the tooltip", () => {
  const open = demoTree({ fold: { [FOLD.spaces]: true } });
  assert.equal(open.some((r) => r.kind === "closed" || r.key === "grp-closed"), false);
  assert.equal(demoMerged({ fold: {} }).some((r) => r.kind === "closed" || r.key === "grp-closed"), false);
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
});

test("terminals: paned ones take their tab's space and pane name, paneless ones their label; empty shows the hint", () => {
  const spaces = [{ id: "s1", name: "web", machine: null, tabs: [{ id: "tab1", name: "main" }] }, { id: "s2", name: "api", machine: "mini", tabs: [] }];
  const terminals = [
    { address: "t1", state: "live", labels: {}, program: { agent: false } },
    { address: "t2", state: "live", name: "watch", argv: ["node", "w.mjs"], labels: { "herdr.space": "s2" }, program: { agent: false } },
    { address: "t3", state: "live", report: { state: "working" }, labels: {} },
    { address: "t4", state: "finished", labels: {} },
    { address: "t5", state: "live", name: "lost", labels: { "herdr.space": "gone" } },
    // Round 7 item 3: the On-call service stays out, as gh44-omnia never lists it.
    { address: "t6", state: "live", name: "gh44-oncall", argv: ["node", "service.js"], labels: {} },
  ];
  const panes = [{ pane: "p1", terminal: "t1", tab: "tab1", title: "pnpm dev", name: "dev server", cwd: "/x", status: null, program: { shell: false } }];
  const out = getDeskTerminals({ terminals, panes, spaces });
  assert.deepEqual(out.map((t) => [t.id, t.name, t.space, t.machine]), [["t1", "dev server", "s1", null], ["t2", "watch", "s2", "mini"], ["t5", "lost", null, null]]);
  assert.equal(out[1].cmd, "node w.mjs");
  const world = getDeskWorld({ terminals: [], agents: [], spaces, now: NOW });
  const rows = getSectionsTree({ world, terminals: out, ports: { t1: [3000, 5173] }, fold: {} });
  const termsAt = rows.findIndex((r) => r.key === "sec-terms");
  assert.deepEqual(rows.slice(termsAt).map(line), ["Terminals", "web 1", "  $ dev server :3000,5173", "api 1", "  $ watch", "Other spaces 1", "  $ lost"]);
  const empty = getSectionsTree({ world, terminals: [], fold: {} });
  assert.equal(empty.at(-1).text, "No terminals yet.");
  assert.equal(empty.at(-1).tooltip, SIDEBAR_COPY.noTerminalsTip);
  assert.equal(empty.find((r) => r.key === "empty-agents").text, "No agents yet.");
});

test("a terminal whose tab just closed is gone at once; a paneless one is named by its title before its command line", () => {
  const spaces = [{ id: "s1", name: "web", machine: null, tabs: [{ id: "tab1", name: "main" }] }];
  const terminals = [
    // Its tab closed, its shell not ended yet: no /bin/zsh row on the way out.
    { address: "t1", state: "live", argv: ["/bin/zsh", "-l"], labels: { "herdr.space": "s1", "herdr.tab": "gone-tab" }, program: { agent: false } },
    // hc run --bg: no pane, its tab still open.
    { address: "t2", state: "live", name: "server", argv: ["sh", "-c", "serve"], labels: { "herdr.space": "s1", "herdr.tab": "tab1" }, program: { agent: false } },
    { address: "t3", state: "live", title: "pnpm dev", argv: ["/bin/zsh", "-l"], labels: { "herdr.space": "s1" }, program: { agent: false } },
  ];
  assert.deepEqual(getDeskTerminals({ terminals, panes: [], spaces }).map((t) => [t.id, t.name]), [["t2", "server"], ["t3", "pnpm dev"]]);
});

test("a shell tab makes its terminal row current", () => {
  const rows = demoTree({ tab: { id: "shell:t80", kind: "shell", term: "t80" } });
  assert.equal(rows.find((r) => r.key === "term-t80").isCurrent, true);
  assert.equal(rows.filter((r) => r.kind === "agent" && (r.isCurrent || r.isOnDesk)).length, 0);
});

test("a rail tile click opens its tab, else its first team, else New work in it", () => {
  const world = getDeskWorld(getDemoInput({ now: NOW }));
  const tabs = [{ id: "team:t51", kind: "team", root: "t51" }];
  assert.deepEqual(getSpaceTarget({ world, tabs, space: "theme" }), { kind: "tab", id: "team:t51" });
  assert.deepEqual(getSpaceTarget({ world, tabs, space: "omnia" }), { kind: "agent", id: "t41" });
  assert.deepEqual(getSpaceTarget({ world: { ...world, members: [] }, tabs: [], space: "omnia" }), { kind: "new", space: "omnia" });
});

test("closed rows: one per close, newest first, each with its team nested under it; ago in the comp's short form, session and team size", () => {
  const model = { agents: [
    { address: "t9", name: "lead", space: "s1", finishedAt: NOW - 3 * 3_600_000, lead: null, session: "s-9" },
    { address: "t10", name: "child", space: "s1", finishedAt: NOW - 3 * 3_600_000, lead: "t9", session: "s-10" },
    { address: "t12", name: "grandchild", space: "s1", finishedAt: NOW - 3 * 3_600_000, lead: "t10", session: "s-12" },
    { address: "t11", name: "solo", space: "s2", finishedAt: NOW - 120_000, lead: null, session: "" },
  ] };
  const formatAgo = ({ finishedAt, now }) => (now - finishedAt < 3_600_000 ? `${Math.floor((now - finishedAt) / 60_000)}m ago` : `${Math.floor((now - finishedAt) / 3_600_000)}h ago`);
  assert.deepEqual(getClosedRows(model, { now: NOW, formatAgo }), [
    { id: "t9", name: "lead", space: "s1", ago: "3h", session: "s-9", count: 3, top: "t9", nest: 0, isLead: true },
    { id: "t10", name: "child", space: "s1", ago: "3h", session: "s-10", count: 2, top: "t9", nest: 1, isLead: true },
    { id: "t12", name: "grandchild", space: "s1", ago: "3h", session: "s-12", count: 1, top: "t9", nest: 2, isLead: false },
    { id: "t11", name: "solo", space: "s2", ago: "2m", session: "", count: 1, top: "t11", nest: 0, isLead: false },
  ]);
  // A sub agent that runs again on its own counts in its lead's Restore, which takes it back.
  const revived = getClosedRows({ ...model, revived: [{ address: "t20", lead: "t10" }] }, { now: NOW, formatAgo });
  assert.deepEqual(revived.map((r) => [r.id, r.count]), [["t9", 4], ["t10", 3], ["t12", 1], ["t11", 1]]);
});

test("round 9: the Recently closed filter nests a closed team on tree lines, as the live tree", () => {
  const closed = [
    { id: "t9", name: "Omnia Redesign!", space: "s1", ago: "3m", count: 3, top: "t9", nest: 0, isLead: true },
    { id: "t10", name: "14 · peek-on-hover", space: "s1", ago: "3m", count: 2, top: "t9", nest: 1, isLead: true },
    { id: "t12", name: "ca-probe", space: "s1", ago: "3m", count: 1, top: "t9", nest: 2, isLead: false },
    { id: "t11", name: "solo", space: "s2", ago: "9m", count: 1, top: "t11", nest: 0, isLead: false },
  ];
  const world = getDeskWorld({ terminals: [], agents: [], spaces: [], now: NOW });
  const rows = getSidebarTree({ world, terminals: [], closed, git: {}, fold: {}, tab: null, unseen: null, lens: LENS.spaces,
    search: { query: "", tokens: [{ field: "status", op: "is", value: "closed" }] } });
  assert.deepEqual(rows.slice(0, 2).map((r) => [r.kind, r.text ?? r.name]), [["resultHead", "4 agents match"], ["resultGroup", "Recently closed"]]);
  assert.equal(rows[0].hasSave, false, "closed agents are not a view's");
  const at = (/** @type {string} */ key) => /** @type {any} */ (rows.find((r) => r.key === key));
  // The close's row sits flat under the head; its team hangs off it, a level per generation.
  assert.equal(at("cl-t9").guide.elbow, null);
  assert.ok(at("cl-t9").guide.stub);
  assert.ok(at("cl-t10").guide.elbow);
  assert.ok(at("cl-t10").guide.inset > at("cl-t9").guide.inset);
  assert.ok(at("cl-t12").guide.inset > at("cl-t10").guide.inset);
  assert.equal(at("cl-t12").guide.elbow.isLast, true);
  assert.equal(at("cl-t11").guide.elbow, null);
  assert.equal(at("cl-t9").isLead, true);
  assert.equal(at("cl-t9").count, 3);
});

test("worktrees: the space's own branch is the current checkout; detached ones drop out", () => {
  const checkouts = [{ branch: "main", path: "/r", isMain: true }, { branch: null, path: "/w/x", isMain: false }, { branch: "omnia-v2", path: "/w/v2", isMain: false }];
  assert.deepEqual(getWorktrees({ checkouts, branch: "omnia-v2" }), [
    { branch: "main", isCurrent: false, path: "/r", isMain: true }, { branch: "omnia-v2", isCurrent: true, path: "/w/v2", isMain: false },
  ]);
});

test("every worktree row has a menu: an open one its space's, matched by folder before branch, one not open its folder's", () => {
  const repo = JSON.stringify([null, "/r/.git"]);
  const at = { machine: "local", hue: "seafoam", index: 0 };
  const world = { members: [], terminals: [], spaces: [
    { id: "main", name: "r", branch: "main", ...at },
    { id: "v2", name: "v2", branch: "old-name", ...at },
  ] };
  const git = {
    main: { repo, isLinked: false, top: "/r", worktrees: [
      { branch: "main", isCurrent: false, path: "/r", isMain: true },
      { branch: "omnia-v2", isCurrent: false, path: "/w/v2", isMain: false },
      { branch: "test", isCurrent: false, path: "/w/test", isMain: false },
    ] },
    v2: { repo, isLinked: true, top: "/w/v2" },
  };
  const rows = getSectionsTree({ world, terminals: [], ports: {}, closed: [], git, fold: {}, tab: null, unseen: null, lens: LENS.spaces }).filter((r) => r.kind === "worktree");
  assert.deepEqual(rows.map((r) => [r.branch, r.menuKey]), [
    ["main", "wtrow:main"], ["omnia-v2", "wtrow:v2"], ["test", getWorktreeMenuKey({ space: "main", folder: "/w/test", isMain: false })],
  ]);
  // A click opens New work in the row's space, or in its folder when it has none.
  assert.deepEqual(rows.map((r) => [r.space, r.folder]), [["main", null], ["v2", null], ["main", "/w/test"]]);
});

test("tooltips and chips use the comp's words", () => {
  assert.equal(getShortSpaceName("gh44-theme"), "theme");
  assert.equal(getShortSpaceName("herdr-mods"), "herdr-mods");
  const member = { label: "learn tidy", state: "needs", reason: "Question", msg: "Merge two sections?" };
  assert.equal(getAgentTooltip({ member, isUnseen: true }), "learn tidy · Needs you · Question: Merge two sections? · not seen yet");
  assert.equal(getAgentTooltip({ member: { label: "a", state: "working", reason: null, msg: "Reading" } }), "a · Working · Reading");
  // Round 8: no reason and no words leave no empty "· ·" part.
  assert.equal(getAgentTooltip({ member: { label: "Herdr-revive version bump", state: "done", reason: null, msg: null }, isUnseen: true }),
    "Herdr-revive version bump · Done · not seen yet");
  assert.equal(getAgentTooltip({ member: { label: "a", state: "done", reason: null, msg: null } }), "a · Done");
});

// By status (slice 2.2, desk.js treeStatus).
const agentsSection = (rows) => rows.slice(rows.findIndex((r) => r.key === "sec-agents"), rows.findIndex((r) => r.key === "sec-terms"));

test("the demo's not-seen set is the comp's start: audit, fix new-agent focus, address-review #171", () => {
  assert.deepEqual([...demoUnseen()].sort(), ["t42", "t46", "t62"]);
  assert.deepEqual([...demoUnseen("t42")].sort(), ["t46", "t62"], "the stage member has no dot");
});

test("By status on the demo world: a lead and its team move together, in the group of its loudest agent (gh44-agents)", () => {
  const rows = agentsSection(demoTree({ lens: LENS.status }));
  assert.deepEqual(rows.map(line), [
    "Agents · By status",
    // clean-view needs you, so Omnia redesign's whole team does; audit's not-seen dot stays on its row.
    "Needs you 6",
    "  Omnia redesign",
    "  └ 1 · audit",
    "  └ 2 · clean-view",
    "  └ 3 · task-doc",
    "  └ 4 · directions",
    "  learn tidy",
    "Blocked 3",
    "  State tokens",
    "  └ 1 · build-states",
    "  └ 2 · herdr-theme",
    "Done, not seen 2",
    "  fix new-agent focus",
    "  address-review #171",
    "Working 1",
    "  pane header context",
  ]);
});

test("By status groups: Needs you and Blocked in their tone with a menu, teams on tree lines with chips on leads", () => {
  const rows = agentsSection(demoTree({ lens: LENS.status }));
  const needs = rows.find((r) => r.key === "st-needs");
  assert.equal(needs.tone, "needs");
  assert.equal(needs.menuKey, "status:needs");
  assert.equal(needs.foldKey, FOLD.status("needs"));
  assert.equal(rows.find((r) => r.key === "st-blocked").tone, "blocked");
  assert.equal(rows.find((r) => r.key === "st-working").tone, null);
  const child = rows.find((r) => r.kind === "agent" && r.id === "t43");
  assert.equal(child.isChild, true, "under its lead");
  assert.equal(child.depth, 1);
  assert.equal(child.nest, 1);
  assert.equal(child.chip, null, "children carry no space chip");
  // Its own key, so By status never reorders by rank (model/drop.js RANKED_AGENT_PREFIX).
  assert.equal(child.key, "st-needs-t43");
  const lead = rows.find((r) => r.kind === "agent" && r.id === "t41");
  assert.equal(lead.chip, "omnia");
  assert.equal(lead.isLead, true);
  assert.equal(lead.hasTwisty, true);
  assert.equal(lead.foldKey, FOLD.lead("t41"));
  const audit = rows.find((r) => r.kind === "agent" && r.id === "t42");
  assert.equal(audit.isUnseen, true);
  assert.match(audit.tooltip, / · not seen yet$/);
  // Folding the lead folds its team here too.
  const folded = agentsSection(demoTree({ lens: LENS.status, fold: { ...getStoreDefault("fold"), [FOLD.lead("t41")]: true } }));
  assert.ok(!folded.some((r) => r.kind === "agent" && r.id === "t43"));
  assert.equal(folded.find((r) => r.key === "st-needs").count, 6);
});

test("By status: opening a not-seen agent moves its team to its own state's group; folding a group keeps its head", () => {
  const opened = agentsSection(demoTree({ lens: LENS.status, unseen: demoUnseen("t46") })).map(line);
  assert.ok(opened.includes("Done, not seen 1"));
  assert.deepEqual(opened.slice(-2), ["Idle 1", "  fix new-agent focus"]);
  const folded = agentsSection(demoTree({ lens: LENS.status, fold: { ...getStoreDefault("fold"), [FOLD.status("blocked")]: true } })).map(line);
  assert.ok(folded.includes("Blocked 3"));
  assert.ok(!folded.includes("  State tokens"));
});

test("status groups: a team sits in its loudest agent's group (needs you > blocked > working > done > idle); quiet counts as working", () => {
  const m = (id, state, { since = null, lead = null } = {}) => ({ id, state, since, lead, root: id });
  const team = (members) => members.map((x) => ({ ...x, root: members[0].id }));
  const world = {
    spaces: [], now: 0,
    members: [
      m("a", "quiet"),
      ...team([m("b", "idle"), m("b1", "needs", { since: 5, lead: "b" }), m("b2", "working", { lead: "b" })]),
      m("c", "needs", { since: 2 }),
      ...team([m("d", "done"), m("d1", "idle", { lead: "d" })]),
      ...team([m("e", "idle"), m("e1", "working", { lead: "e" }), m("e2", "blocked", { lead: "e" })]),
      ...team([m("f", "idle"), m("f1", "done", { lead: "f" })]),
      m("g", "idle"),
    ],
  };
  const groups = getStatusGroups({ world, unseen: new Set(["b", "f1", "a"]) });
  assert.deepEqual(groups.map((g) => [g.key, g.members.map((x) => x.id), g.roots.map((x) => x.id)]), [
    // The oldest wait first: c waits since 2, b1 since 5.
    ["needs", ["c", "b", "b1", "b2"], ["c", "b"]],
    ["blocked", ["e", "e1", "e2"], ["e"]],
    // Done or idle with an agent not seen; a not-seen agent that works stays in Working.
    ["unseen", ["f", "f1"], ["f"]],
    ["working", ["a"], ["a"]],
    ["idle", ["g"], ["g"]],
    ["done", ["d", "d1"], ["d"]],
  ]);
  assert.equal(getTeamStatusKey({ team: [m("x", "idle"), m("y", "quiet")], unseen: null }), "working");
});

// By leader (gh44-agents' By lead).
test("By leader on the demo world: each lead heads its whole team with its count and space chip, then No lead with the lone agents", () => {
  const rows = agentsSection(demoTree({ lens: LENS.lead }));
  assert.deepEqual(rows.map(line), [
    "Agents · By leader",
    "Omnia redesign",
    "└ 1 · audit",
    "└ 2 · clean-view",
    "└ 3 · task-doc",
    "└ 4 · directions",
    "State tokens",
    "└ 1 · build-states",
    "└ 2 · herdr-theme",
    "No lead 4",
    "  fix new-agent focus",
    "  learn tidy",
    "  address-review #171",
    "  pane header context",
  ]);
  const lead = rows.find((r) => r.kind === "agent" && r.id === "t41");
  assert.equal(lead.count, 4);
  assert.equal(lead.chip, "omnia");
  assert.equal(lead.hasTwisty, true);
  // Its own keys: By leader never reorders by rank (model/drop.js RANKED_AGENT_PREFIX).
  assert.equal(lead.key, "ld-t41");
  const noLead = rows.find((r) => r.key === "ld-none");
  assert.equal(noLead.family, "nolead");
  assert.equal(noLead.hasTile, true);
  assert.equal(noLead.foldKey, FOLD.noLead);
  const lone = rows.find((r) => r.kind === "agent" && r.id === "t61");
  assert.equal(lone.chip, "brain");
  assert.equal(lone.count, undefined);
  const folded = agentsSection(demoTree({ lens: LENS.lead, fold: { ...getStoreDefault("fold"), [FOLD.noLead]: true, [FOLD.lead("t41")]: true } })).map(line);
  assert.deepEqual(folded, ["Agents · By leader", "Omnia redesign", "State tokens", "└ 1 · build-states", "└ 2 · herdr-theme", "No lead 4"]);
});

test("By leader: a lead with nobody under it yet says how to add one, on its tree line", () => {
  const input = getDemoInput({ now: NOW });
  const solo = {
    address: "t95", name: "Solo lead", parent: null, state: "live", status: "idle", report: null, status_ms: NOW, turn: 1,
    labels: { "omnia.role": "lead" }, program: { agent: true },
  };
  const withSolo = { ...input, terminals: [...input.terminals, solo] };
  const extras = getDemoSidebar();
  const rows = getSidebarTree({
    side: SIDE.sections, world: getDeskWorld(withSolo), terminals: getDeskTerminals(withSolo), ports: extras.ports, closed: extras.closed, git: extras.git,
    fold: getStoreDefault("fold"), tab: null, unseen: null, lens: LENS.lead, search: null, views: [],
  });
  const at = rows.findIndex((r) => r.key === "ld-t95");
  assert.ok(at > 0);
  assert.equal(rows[at].count, 0);
  assert.deepEqual(line(rows[at + 1]), "(No agents yet · drag one here)");
  const leadMid = rows[at].guide.inset + rows[at].guide.iconPad + 7;
  assert.equal(rows[at + 1].guide.inset > leadMid, true, "the hint sits right of the lead's line");
  assert.equal(rows[at + 1].guide.elbow, null);
});

test("the lens: ⌥1 By space, ⌥2 By status, ⌥3 By leader, ⌥4 on custom views, none in Merged; the subtitle names it", () => {
  assert.equal(getLensAt({ n: 1, side: "sections" }), LENS.spaces);
  assert.equal(getLensAt({ n: 2, side: "sections" }), LENS.status);
  assert.equal(getLensAt({ n: 3, side: "sections" }), LENS.lead);
  assert.equal(getLensAt({ n: 4, side: "sections" }), null);
  assert.equal(getLensAt({ n: 4, side: "sections", viewIds: ["v1"] }), "v1");
  assert.equal(getLensAt({ n: 2, side: "merged" }), null);
  assert.equal(getLensName(LENS.status), "By status");
  assert.equal(getLensName(LENS.lead), "By leader");
  assert.equal(getLensName(LENS.spaces), "By space");
  assert.equal(getLensName(undefined), "By space");
});

// Slice 2.3: Merged (round 3 item 3, desk.js treeMerged).
const demoMerged = ({ fold = { ...getStoreDefault("fold"), [FOLD.mergedSpace("mods")]: true }, world = null } = {}) => {
  const input = getDemoInput({ now: NOW });
  const extras = getDemoSidebar();
  return getMergedTree({
    world: world ?? getDeskWorld(input), terminals: getDeskTerminals(input), ports: extras.ports, closed: extras.closed, git: extras.git, fold,
    tab: openTeam({ tabs: [], active: null, root: "t41", focus: "t41" }).tabs[0], unseen: demoUnseen(),
  });
};

test("the Merged tree on the demo world matches the comp: each space with its teams then its terminals", () => {
  assert.deepEqual(demoMerged().map(line), [
    "gh44-omnia 6 ■needs",
    "  Omnia redesign",
    "  └ 1 · audit",
    "  └ 2 · clean-view",
    "  └ 3 · task-doc",
    "  └ 4 · directions",
    "  fix new-agent focus",
    "  $ omnia-decision :4444",
    "gh44-theme 3 ■blocked",
    "  State tokens",
    "  └ 1 · build-states",
    "  └ 2 · herdr-theme",
    "  $ theme-watch",
    "gh44-brain 2 ■needs",
    "  learn tidy",
    "  address-review #171",
    "herdr-mods 1 ■quiet",
  ]);
});

test("Merged: no section rows and no lens; space heads keep the space menu, tile, tooltip and urgent state; folds use sp:", () => {
  const rows = demoMerged();
  assert.equal(rows.some((r) => r.kind === "section" || r.kind === "machine" || r.kind === "space"), false);
  const omnia = rows.find((r) => r.key === "sp-omnia");
  assert.equal(omnia.kind, "group");
  assert.equal(omnia.menuKey, "space:omnia");
  assert.equal(omnia.foldKey, "sp:omnia");
  assert.equal(omnia.hue, "seafoam");
  assert.match(omnia.tooltip, /^gh44-omnia · /);
  assert.equal(rows.find((r) => r.key === "sp-mods").tooltip.startsWith("herdr-mods on mini · "), true);
  const termRow = rows.find((r) => r.key === "term-t80");
  assert.equal(termRow.depth, 1);
  assert.deepEqual(termRow.ports, [4444]);
  assert.equal(rows.find((r) => r.key === "ag-t43").sub.reason, "Permission");
  assert.equal(rows.find((r) => r.key === "ag-t41").isCurrent, true);
  const open = demoMerged({ fold: {} });
  assert.deepEqual(open.slice(open.findIndex((r) => r.key === "sp-mods")).map(line), [
    "herdr-mods 1 ■quiet", "  pane header context",
  ]);
});

test("Merged: Pinned on top without space chips; an empty space says No agents yet.; Other spaces last; nothing at all says it once", () => {
  const input = getDemoInput({ now: NOW });
  const world = getDeskWorld(input);
  world.members = world.members.map((m) => (m.id === "t41" || m.id === "t43" ? { ...m, isPinned: true } : m));
  world.spaces = [...world.spaces, { ...world.spaces[0], id: "empty", name: "gh44-empty" }];
  world.members = [...world.members, { ...world.members.find((m) => m.id === "t46"), id: "t99", root: "t99", space: null, isPinned: false }];
  const rows = demoMerged({ world, fold: {} });
  assert.deepEqual(rows.slice(0, 3).map(line), ["Pinned 2", "  Omnia redesign", "  2 · clean-view"]);
  assert.deepEqual(rows.filter((r) => r.key.startsWith("pin-")).map((r) => r.chip), [null, null]);
  assert.match(rows[2].tooltip, /^Omnia redesign › 2 · clean-view/);
  const emptyAt = rows.findIndex((r) => r.key === "sp-empty");
  assert.deepEqual(rows.slice(emptyAt, emptyAt + 4).map(line), ["gh44-empty 0", "(No agents yet.)", "Other spaces 1 ■idle", "  fix new-agent focus"]);
  assert.equal(rows[emptyAt + 1].depth, 1);
  const none = getMergedTree({ world: { ...world, spaces: [], members: [] }, fold: {} });
  assert.deepEqual(none.map(line), ["(No agents yet.)"]);
});

test("a worktree whose main checkout has no space nests under a stand-in for it: its own menu, no drag, a click opens the checkout", () => {
  const world = getDeskWorld(getDemoInput({ now: NOW }));
  const solo = world.members.find((m) => m.id === "t46");
  world.spaces = [{ id: "wt", name: "omnia-v2", branch: "omnia-v2", machine: "local", hue: "rose", index: 0 }];
  world.members = [{ ...solo, lead: null, root: solo.id, space: "wt", isPinned: false }];
  const git = { wt: { repo: JSON.stringify(["local", "/c/gh44-omnia/.git"]), isLinked: true, top: "/w/omnia-v2" } };
  const rows = getSidebarTree({ world, git, side: SIDE.merged, fold: {} });
  assert.deepEqual(rows.map(line), ["gh44-omnia 1 ■idle", "omnia-v2 1", `    ${solo.label}`]);
  const [head, kid] = rows;
  const { kind, value } = parseMenuKey(head.menuKey);
  assert.equal(kind, "checkout");
  assert.deepEqual(parseCheckoutMenuValue(value), { space: head.space, kids: ["wt"] });
  const done = { ...world.members[0], state: "done" };
  const menu = getCheckoutMenu({ kids: ["wt"], members: [done], unseen: null });
  assert.deepEqual(menu.filter((i) => i.kind !== "rule").map((i) => [i.key, i.action.kind, i.action.space ?? null]), [
    ["newWorktree", "worktree", "wt"], ["openWorktree", "worktree", "wt"], ["markSeen", "markSeen", null], ["closeDone", "close", null],
  ]);
  assert.deepEqual(menu.find((i) => i.key === "closeDone").action.ids, [done.id]);
  assert.equal(head.hue, "rose");
  assert.equal(kid.isWorktree, true);
  assert.equal(getRowSource(head), null);
  assert.deepEqual(parseCheckoutSpaceId(head.space), { machine: "local", folder: "/c/gh44-omnia" });
  assert.equal(parseCheckoutSpaceId("wt"), null);
  // Once the checkout opens as a space, the stand-in goes and the worktree nests under the real one.
  world.spaces = [{ id: "main", name: "gh44-omnia", branch: "main", machine: "local", hue: "blue", index: 0 }, ...world.spaces];
  const open = getSidebarTree({ world, git: { ...git, main: { repo: git.wt.repo, isLinked: false, top: "/c/gh44-omnia" } }, side: SIDE.merged, fold: {} });
  assert.deepEqual(open.slice(0, 2).map((r) => r.space), ["main", "wt"]);
});

test("the layout switch: Merged picks the merged tree, anything else Sections; Merged has no lens", () => {
  const input = getDemoInput({ now: NOW });
  const world = getDeskWorld(input);
  assert.equal(isMerged(SIDE.merged), true);
  assert.equal(isMerged("sections"), false);
  assert.equal(isMerged(null), false);
  assert.equal(getSidebarTree({ world, side: SIDE.merged, fold: {} })[0].kind, "group");
  assert.equal(getSidebarTree({ world, side: SIDE.sections, fold: {} })[0].kind, "section");
  assert.equal(getSidebarTree({ world, fold: {} })[0].kind, "section");
  assert.equal(getLensAt({ n: 1, side: SIDE.merged }), null);
  assert.equal(getStoreDefault("side"), SIDE.sections);
});

// ── Slice 2.4: the rail ──

test("the rail on the demo world: one tile per space with two letters, its urgent state, the shown team's space current", () => {
  const world = getDeskWorld(getDemoInput({ now: NOW }));
  const tab = openTeam({ tabs: [], active: null, root: "t41", focus: "t41" }).tabs[0];
  const tiles = getRailTiles({ world, tab, unseen: demoUnseen() });
  assert.deepEqual(tiles.map((t) => `${t.short} ${t.urgent} ${t.isCurrent ? "current" : "-"}`), [
    "om needs current",
    "th blocked -",
    "br needs -",
    "he quiet -",
  ]);
  assert.equal(tiles[0].tooltip, "gh44-omnia · 1 need you · 3 working · 1 done · 1 idle");
  assert.equal(tiles[0].hue, "seafoam");
  assert.equal(tiles[3].name, "herdr-mods");
});

test("rail tiles: done shows only while not seen, working beats done, no tab marks no space current", () => {
  const world = {
    now: NOW,
    spaces: [{ id: "a", name: "gh44-alpha", hue: "sky" }, { id: "b", name: "beta", hue: "sage" }, { id: "c", name: "c", hue: "rose" }],
    members: [
      { id: "t1", root: "t1", space: "a", state: "done" },
      { id: "t2", root: "t2", space: "b", state: "done" },
      { id: "t3", root: "t3", space: "b", state: "working" },
    ],
  };
  const tiles = getRailTiles({ world: /** @type {any} */ (world), tab: null, unseen: new Set(["t1", "t2"]) });
  assert.deepEqual(tiles.map((t) => [t.short, t.urgent, t.isCurrent]), [["al", "done", false], ["be", "working", false], ["c", null, false]]);
  assert.equal(getRailTiles({ world: /** @type {any} */ (world) })[0].urgent, null);
  assert.equal(tiles[2].tooltip, "c · ");
});

test("the collapse button says Collapse or Expand sidebar with ⌘B, as the comp does", () => {
  assert.deepEqual(getCollapseCopy(false), { label: "Collapse sidebar", tooltip: "Collapse sidebar  ⌘B" });
  assert.deepEqual(getCollapseCopy(true), { label: "Expand sidebar", tooltip: "Expand sidebar  ⌘B" });
});

test("side plan: collapse selects the rail at its width and keeps the width; expand goes back to it; nothing when it already matches", () => {
  assert.deepEqual(getSidePlan({ node: { active: "sidebar", size: { px: 300 } }, isCollapsed: true, sidebarPx: 272 }), { select: "rail", px: SIDE_PX.rail, keepPx: 300 });
  assert.deepEqual(getSidePlan({ node: { active: "rail", size: { px: SIDE_PX.rail } }, isCollapsed: false, sidebarPx: 300 }), { select: "sidebar", px: 300, keepPx: null });
  assert.deepEqual(getSidePlan({ node: { active: "rail", size: { px: SIDE_PX.rail } }, isCollapsed: true, sidebarPx: 300 }), { select: null, px: null, keepPx: null });
  assert.deepEqual(getSidePlan({ node: { active: "sidebar", size: { px: 272 } }, isCollapsed: false, sidebarPx: 272 }), { select: null, px: null, keepPx: null });
  assert.deepEqual(getSidePlan({ node: { active: "sidebar", size: { px: 340 } }, isCollapsed: false, sidebarPx: 272 }), { select: null, px: null, keepPx: null });
  // No remembered width (or a rail-sized one) expands to the comp's 272; a node without active is the sidebar.
  assert.deepEqual(getSidePlan({ node: { active: "rail", size: { px: SIDE_PX.rail } }, isCollapsed: false, sidebarPx: null }), { select: "sidebar", px: 272, keepPx: null });
  assert.deepEqual(getSidePlan({ node: { active: "rail", size: { px: SIDE_PX.rail } }, isCollapsed: false, sidebarPx: SIDE_PX.rail }), { select: "sidebar", px: 272, keepPx: null });
  assert.deepEqual(getSidePlan({ node: { size: { px: 272 } }, isCollapsed: true }), { select: "rail", px: SIDE_PX.rail, keepPx: 272 });
  // The rail dragged wider stays the rail but goes back to its width; a sidebar that narrow is not a width to keep.
  assert.deepEqual(getSidePlan({ node: { active: "rail", size: { px: 120 } }, isCollapsed: true }), { select: null, px: SIDE_PX.rail, keepPx: null });
  assert.deepEqual(getSidePlan({ node: { active: "sidebar", size: { px: SIDE_PX.rail } }, isCollapsed: true }), { select: "rail", px: null, keepPx: null });
  assert.deepEqual(getSidePlan({ node: null, isCollapsed: true }), { select: "rail", px: SIDE_PX.rail, keepPx: null });
});

test("a canvas write keeps the side stack as the store wishes it, without changing the tree passed in", () => {
  const layout = { id: "root", children: [{ id: "side", type: "stack", active: "sidebar", size: { px: 300 }, min: SIDE_PX.rail, children: [{ id: "sidebar" }, { id: "rail" }] }, { id: "work" }] };
  const collapsed = withSideWish({ layout, isCollapsed: true, sidebarPx: 272 });
  assert.deepEqual(collapsed.children[0], { ...layout.children[0], active: "rail", size: { px: SIDE_PX.rail } });
  assert.equal(layout.children[0].active, "sidebar");
  assert.equal(collapsed.children[1], layout.children[1]);
  const expanded = withSideWish({ layout: collapsed, isCollapsed: false, sidebarPx: 300 });
  assert.deepEqual([expanded.children[0].active, expanded.children[0].size.px], ["sidebar", 300]);
  // Already as wished: the sidebar keeps the width it was dragged to.
  assert.deepEqual(withSideWish({ layout, isCollapsed: false, sidebarPx: 272 }).children[0], layout.children[0]);
});

test("a group's count shows only while it is folded, and never 0 (round 4 item 7)", () => {
  assert.equal(getShownCount({ count: 5, isOpen: false }), 5);
  assert.equal(getShownCount({ count: 5, isOpen: true }), null);
  assert.equal(getShownCount({ count: 0, isOpen: false }), null);
  assert.equal(getShownCount({ count: null, isOpen: false }), null);
});
