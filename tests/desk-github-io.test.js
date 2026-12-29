import { test } from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

// Herdr, as much of it as the GitHub tab's io reads. state is the test's to change.
const state = { shared: {}, spaces: [], panes: [], terminals: [], agents: [], calls: [], runs: [], exec: async () => ({ code: 1, stdout: "", stderr: "" }), notes: [], toasts: () => [state.notes, state.shared] };
globalThis.__herdr = state;
const HERDR = `const h = globalThis.__herdr;
export const shared = (k) => h.shared[k]; export const setShared = (k, v) => { h.shared[k] = v; };
export const spaces = () => h.spaces; export const panes = () => h.panes; export const terminals = () => h.terminals; export const agents = () => h.agents;
export const checking = () => false; export const appHome = () => "/tmp"; export const settings = () => ({}); export const layout = () => null;
export const exec = (cmd, args, options) => { h.calls.push([cmd, args]); return h.exec(cmd, args, options); };
export const run = (name, params) => { if (name === "gh44-desk.githubWork") h.work(); else h.runs.push([name, params]); };
export const readTextFile = async () => null; export const writeTextFile = async () => {}; export const theme = () => ({}); export const props = () => ({});
export const home = () => "/tmp"; export const keys = () => []; export const layoutOptions = () => ({}); export const nextCommand = () => null; export const updates = () => null; export const focused = () => null;
export const notify = (n) => { h.notes.push(n); }; export const openOverlay = () => {}; export const closeOverlay = () => {}; export const pickFiles = async () => null; export const pickFolder = async () => null; export const hc = async (args) => { h.calls.push(["hc", args]); if (args[0] === "label") h.terminals = h.terminals.map((t) => (t.address === args[1] ? { ...t, labels: { ...t.labels, ...Object.fromEntries(args.slice(2).map((l) => l.split(/=(.*)/s))) } } : t)); return { code: 0, stdout: "", stderr: "" }; };`;
registerHooks({ resolve: (s, c, next) => (s === "herdr" ? { url: `data:text/javascript,${encodeURIComponent(HERDR)}`, shortCircuit: true } : next(s, c)) });
const github = await import("../gh44-omnia/mods/gh44-desk/io/github.js");
const { readStore, writeStore } = await import("../gh44-omnia/mods/gh44-desk/io/shared.js");

const settle = async (n = 60) => { for (let i = 0; i < n; i++) await Promise.resolve(); await new Promise((r) => setImmediate(r)); };
// The owner's context: a sleep waits until the test ticks.
let ticks = [];
const cx = { spawn: (f) => void f(cx), sleep: () => new Promise((r) => ticks.push(r)), open_url: () => {} };
const tick = async () => { const due = ticks; ticks = []; due.forEach((r) => r()); await settle(); };
// The tab row runs what a click asks for.
state.work = () => github.runGithubWork({ cx });

test("demo mode: the sample list, its count, filters, search, folds and a start that runs nothing", async () => {
  writeStore({ name: "demo", value: true });
  await settle();
  const view = github.readGithub();
  assert.equal(view.status, "ready");
  assert.equal(view.repo?.name, "storefront");
  assert.equal(github.readNeedsCount(), 8, "a team request nobody opened yet counts");
  assert.equal(view.groups.find((g) => g.id === "agent")?.rows[0].number, 1284);

  github.pickGithubScope("mine");
  await settle();
  assert.equal(github.readGithub().scope, "mine");
  assert.equal(github.readNeedsCount(), 8, "the count ignores the scope");
  github.pickGithubScope("all");
  github.setGithubText("cart");
  await settle();
  assert.deepEqual(github.readGithub().groups.flatMap((g) => g.rows).map((r) => r.number).sort(), [1279, 1281]);
  github.clearGithubFilters();

  // Sections move for the view on screen; a saved filter starts with that order and then has its own.
  const sections = () => github.readGithub().groups.map((g) => g.id);
  const usual = sections();
  github.moveGithubSection({ id: "wait", over: "needs", edge: "before" });
  assert.equal(sections()[0], "wait");
  github.pickGithubScope("mine");
  github.saveGithubSet("Mine");
  const mine = github.readGithub().activeSet;
  github.moveGithubSection({ id: "wait", over: "needs", edge: "after" });
  assert.deepEqual(sections().slice(0, 2), ["needs", "wait"]);
  github.renameGithubSet({ id: mine.id, name: "My own" });
  assert.deepEqual(sections().slice(0, 2), ["needs", "wait"]);
  github.removeGithubSet(mine.id);
  github.pickGithubScope("all");
  assert.equal(sections()[0], "wait");
  assert.deepEqual(Object.keys(readStore("githubOrder")["orbit-labs/storefront"]), [""]);
  github.moveGithubSection({ id: "wait", over: "team", edge: "after" });
  assert.deepEqual([sections(), readStore("githubOrder")], [usual, {}]);

  // A saved filter's order holds while its filters are changed, for a drag too, until they are cleared,
  // another one is picked or the repo changes.
  github.pickGithubScope("involves");
  github.saveGithubSet("Mine too");
  const own = github.readGithub().activeSet;
  github.moveGithubSection({ id: "wait", over: "needs", edge: "before" });
  const first = () => sections()[0];
  const change = () => { github.setGithubText("c"); github.pickGithubFilter({ field: "checks", value: "pending" }); github.pickGithubFilter({ field: "checks", value: "passing" }); };
  change();
  assert.deepEqual([github.readGithub().activeSet, first()], [null, "wait"]);
  github.moveGithubSection({ id: "wait", over: "needs", edge: "after" });
  assert.deepEqual(Object.keys(readStore("githubOrder")["orbit-labs/storefront"]), [own.id], "the drag is the saved filter's");
  github.moveGithubSection({ id: "wait", over: "needs", edge: "before" });
  github.clearGithubFilters();
  github.pickGithubScope("all");
  assert.equal(first(), "needs", "cleared");
  github.useGithubSet(own.id);
  change();
  assert.equal(first(), "wait");
  github.useGithubSet("demo-team-reviews");
  assert.equal(first(), "needs", "another saved filter");
  github.useGithubSet(own.id);
  change();
  github.pickGithubRepo("orbit-labs/design-tokens");
  github.pickGithubRepo("orbit-labs/storefront");
  assert.equal(first(), "needs", "another repo and back");
  github.useGithubSet(own.id);
  github.pickGithubRepo("orbit-labs/design-tokens");
  github.pickGithubRepo("orbit-labs/storefront");
  github.setGithubText("c");
  assert.equal(first(), "wait", "back with its filters on, it is in use again");
  github.removeGithubSet(own.id);
  assert.equal(first(), "needs", "removed");
  github.clearGithubFilters();
  github.pickGithubScope("all");

  // Opening the PR my team was asked on: its news is seen, and it goes back to its group.
  const asked = view.groups[0].rows.find((r) => r.number === 1286);
  assert.deepEqual([asked?.news?.kind, asked?.news?.team, asked?.news?.isNew], ["asked", "frontend-web", true]);
  github.openGithubUrl({ url: `${asked?.url}#issuecomment-1`, cx });
  await settle();
  const seen = github.readGithub().groups.flatMap((g) => g.rows).find((r) => r.number === 1286);
  assert.deepEqual([seen?.group, seen?.news?.kind, seen?.news?.isNew], ["team", "asked", false]);
  assert.equal(github.readNeedsCount(), 7);
  assert.equal(readStore("githubSeen").since, null, "the demo's news is kept apart");

  const row = view.groups[0].rows[0];
  const details = github.readGithubDetails(row.id);
  assert.equal(details?.choice, "gh44-resolve-conflicts");
  github.setGithubChoice({ typeId: "myConflicts", choice: "open" });
  await settle();
  assert.equal(github.readGithubDetails(row.id)?.row.action.kind, "open");
  github.setGithubChoice({ typeId: "myConflicts", choice: "gh44-resolve-conflicts" });
  await settle();

  github.runGithubAction({ id: row.id, cx });
  await settle();
  const after = github.readGithub().groups.find((g) => g.id === "agent")?.rows.map((r) => r.number);
  assert.ok(after?.includes(1277), "the started agent is on its PR");
  github.runGithubAction({ id: row.id, cx });
  assert.equal(readStore("nwDemo").length, 1);
  assert.equal(state.calls.length, 0);
  assert.equal(state.runs.length, 0);

  github.pickGithubRepo("orbit-labs/payments-api");
  await settle();
  assert.equal(github.readGithub().status, "empty");
  github.pickGithubRepo("orbit-labs/storefront");
  writeStore({ name: "demo", value: false });
  await settle();
});

const rawPr = (n, rest = {}) => ({
  number: n, title: `PR ${n}`, url: `https://github.com/o/shop/pull/${n}`, isDraft: false, createdAt: "2026-12-01T10:00:00Z", additions: 1, deletions: 1, reviewDecision: null,
  headRefName: `b${n}`, mergeable: "MERGEABLE", author: { login: "me" }, assignees: { nodes: [] }, labels: { nodes: [] }, reviewRequests: { nodes: [] }, latestReviews: { nodes: [] },
  commits: { nodes: [] }, reviewThreads: { nodes: [] }, ...rest,
});
const ok = (stdout) => ({ code: 0, stdout, stderr: "" });
const answer = (prs) => ok(JSON.stringify({ data: { viewer: { login: "me" }, search: { issueCount: prs.length, pageInfo: { hasNextPage: false, endCursor: null }, nodes: prs } } }));
const searches = () => state.calls.filter(([cmd, args]) => cmd === "gh" && args.some((a) => a.startsWith("q=")));

test("live: one owner loads the count, and the list ahead with the tab closed; a failed refresh keeps the list", async () => {
  // The demo's agent leaves the stage: Herdr's active space stands in.
  writeStore({ name: "tabs", value: [] });
  writeStore({ name: "active", value: null });
  state.spaces = [{ id: "s1", active: true, folder: "/code/shop", branch: "main", tabs: [] }];
  let isDown = false;
  state.exec = async (cmd, args) => {
    const line = [cmd, ...args].join(" ");
    if (line.includes("rev-parse")) return ok("/code/shop/.git\n/code/shop\n");
    if (line.includes("repo view")) return ok("o/shop\n");
    if (line.includes("q=")) return isDown ? { code: 1, stdout: "", stderr: "HTTP 502" } : answer([rawPr(1, { mergeable: "CONFLICTING" }), rawPr(2)]);
    return ok("[]");
  };
  github.startGithubWatch({ cx });
  await settle(200);
  await tick();
  await settle(200);
  assert.equal(searches().length, 2, "the count's query, then the list ahead of a first open");
  await tick();
  assert.deepEqual(readStore("panelCounts"), { github: 1 });

  writeStore({ name: "panel", value: "github" });
  await tick();
  await settle(200);
  await tick();
  assert.equal(searches().length, 2);
  const view = github.readGithub();
  assert.equal(view.status, "ready");
  assert.deepEqual(view.groups.map((g) => [g.id, g.count]), [["needs", 1], ["wait", 1]]);
  await tick();
  assert.equal(searches().length, 2, "a fresh list is not asked for again");

  assert.equal(view.isUserRefresh, false);
  // Desk's own refresh once the list is old, then one asked for while that still runs.
  const clock = Date.now;
  Date.now = () => clock() + 200_000;
  const answers = state.exec;
  let open = () => {};
  const gate = new Promise((r) => { open = () => r(undefined); });
  state.exec = async (...a) => { await gate; return answers(...a); };
  await tick();
  assert.deepEqual([github.readGithub().isRefreshing, github.readGithub().isUserRefresh, github.readGithub().status], [true, false, "ready"]);
  github.refreshGithub();
  assert.equal(github.readGithub().isUserRefresh, true);
  open();
  await settle(200);
  assert.deepEqual([github.readGithub().isRefreshing, github.readGithub().isUserRefresh], [false, false]);
  Date.now = clock;

  // Another scope: nothing of the old list until GitHub answers; back again, the kept answer at once.
  github.pickGithubScope("mine");
  const asking = github.readGithub();
  assert.deepEqual([asking.status, asking.groups, asking.isUserRefresh], ["loading", [], false]);
  assert.ok(asking.filterDefs.find((d) => d.field === "authors")?.options.some((o) => o.value === "me"), "the filters keep their options");
  await settle(200);
  assert.equal(github.readGithub().status, "ready");
  github.pickGithubScope("all");
  assert.equal(github.readGithub().status, "ready");
  await settle(200);

  isDown = true;
  github.refreshGithub();
  assert.equal(github.readGithub().status, "ready", "no skeleton over a list being refreshed");
  await settle(200);
  const failed = github.readGithub();
  assert.equal(failed.refreshError?.reason, "failed");
  assert.equal(failed.shownCount, 2);
});

// Herdr opens the tab of tab.new or space.new, and hc puts labels on its terminal.
const openTabOf = ({ space, name, tab = name, folder }, address) => {
  const own = { id: `tab-${address}`, name: tab };
  state.spaces = space ? state.spaces.map((s) => (s.id === space ? { ...s, tabs: [...s.tabs, own] } : s)) : [...state.spaces, { id: "new", folder, tabs: [own] }];
  state.panes = [{ pane: `p-${address}`, terminal: address, tab: own.id, cwd: folder }];
  state.terminals = [{ address, state: "live", labels: {}, program: { agent: true } }];
};

test("live: a double click starts one agent in the repo's space, labels it with the PR and leaves the stage alone", async () => {
  // Skills listed without the default one: its button opens the page. A listed one runs.
  const id = github.readGithub().groups[0].rows[0].id;
  const active = readStore("active");
  writeStore({ name: "githubSkills", value: { myConflicts: "review-pr" } });
  state.exec = async (cmd, args) => {
    const line = [cmd, ...args].join(" ");
    if (line.includes("symbolic-ref")) return ok("refs/heads/b1\n");
    if (line.includes("status --porcelain")) return ok("");
    if (line.includes("pr view")) return ok(JSON.stringify({ headRefName: "b1", headRefOid: "c1", isCrossRepository: false }));
    if (line.includes("--git-common-dir")) return ok("/code/shop/.git\n");
    if (line.includes("worktree list")) return ok("worktree /code/shop\nHEAD c1\nbranch refs/heads/b1\n");
    if (line.includes("for-each-ref") || line.includes("config --get")) return ok("");
    if (cmd === "sh") return ok("/h/.claude/skills/review-pr/\tReviews\n");
    return ok("[]");
  };
  github.refreshGithub();
  await settle(200);
  assert.equal(github.readGithubDetails(id)?.row.action.kind, "run");
  github.runGithubAction({ id, cx });
  assert.equal(github.readGithubDetails(id)?.row.action.kind, "starting", "while git runs");
  assert.equal(github.readGithubDetails(id)?.row.step, "Fetching…");
  github.runGithubAction({ id, cx });
  await settle(200);
  assert.equal(state.runs.length, 1);
  const [name, params] = state.runs[0];
  assert.equal(name, "tab.new");
  assert.deepEqual([params.space, params.folder, params.task, params.focus], ["s1", "/code/shop", "/review-pr https://github.com/o/shop/pull/1", false]);
  assert.equal(github.readGithubDetails(id)?.row.step, "Starting…");
  // Its tab is open, Claude has not reported: the row has its agent, and a click goes there.
  const home = state.spaces;
  openTabOf(params, "t5");
  await tick();
  await settle(200);
  await tick();
  const { action, agent, step } = github.readGithubDetails(id).row;
  assert.deepEqual([action.kind, agent.id, agent.state, step], ["agent", "t5", "working", null]);
  assert.equal(readStore("active"), active);
  github.runGithubMenuItem({ id, item: "skill:review-pr", cx });
  await settle(200);
  assert.equal(state.runs.filter(([n]) => n === "tab.new").length, 1, "a second start from the menu");
  state.agents = [{ address: "t5", space: "s1", tab_name: params.name, status: "working" }];
  await tick();
  await settle(200);
  const label = state.calls.find(([cmd, args]) => [cmd, ...args].join(" ").includes("link.pr=https://github.com/o/shop/pull/1"));
  assert.ok(label, "the agent has the PR's label");
  assert.ok(readStore("tabs").some((t) => t.root === "t5"));
  assert.equal(readStore("active"), active);
  Object.assign(state, { agents: [], terminals: [], panes: [], spaces: home });
  await settle();
  assert.equal(github.readGithubDetails(id)?.row.action.kind, "run", "its tab is gone");
});

test("live: a tab that never opens says so and can start again; one left without its label by a reload is taken over", async () => {
  const id = github.readGithub().groups[0].rows[0].id;
  const home = state.spaces;
  const clock = Date.now;
  let late = 0;
  Date.now = () => clock() + late;
  state.runs = [];
  github.runGithubAction({ id, cx });
  await settle(200);
  assert.equal(github.readGithubDetails(id).row.step, "Starting…");
  const pass = async () => { for (let i = 0; i < 4; i++) { late += 9_000; await tick(); await settle(200); } };
  await pass();
  assert.match(JSON.stringify(state.toasts()), /its tab did not open/);
  assert.equal(github.readGithubDetails(id).row.action.kind, "run");

  // One of that name whose agent ended is a shell now: not taken over.
  openTabOf(state.runs[0][1], "t7");
  state.terminals = [{ ...state.terminals[0], program: { agent: false } }];
  github.runGithubAction({ id, cx });
  await settle(200);
  assert.equal(state.runs.length, 2, "a new tab");
  await pass();
  Object.assign(state, { terminals: [], panes: [], spaces: home, runs: state.runs.slice(0, 1) });

  // Now it opened after all, with no label on it.
  openTabOf(state.runs[0][1], "t6");
  github.runGithubAction({ id, cx });
  await settle(200);
  await tick();
  await settle(200);
  assert.equal(state.runs.length, 1, "no second tab");
  assert.equal(github.readGithubDetails(id).row.agent.id, "t6");
  Object.assign(state, { agents: [], terminals: [], panes: [], spaces: home });
  for (let i = 0; i < 2; i++) { await tick(); await settle(200); }
  assert.equal(github.readGithubDetails(id).row.action.kind, "run", "a closed tab ends the start");
  Date.now = clock;
});

test("live: on someone else's PR a review runs in the main checkout, any other skill in the PR's worktree, from the button and the menu", async () => {
  const before = { agents: state.agents, runs: state.runs };
  const choices = readStore("githubSkills");
  let prs = [rawPr(3, { author: { login: "ana" } })];
  state.exec = async (cmd, args) => {
    const line = [cmd, ...args].join(" ");
    if (line.includes("q=")) return answer(prs);
    if (line.includes("symbolic-ref")) return ok("refs/heads/b3\n");
    if (line.includes("status --porcelain")) return ok("");
    if (line.includes("pr view")) return ok(JSON.stringify({ headRefName: "b3", headRefOid: "c3", isCrossRepository: false }));
    if (line.includes("--git-common-dir")) return ok("/code/shop/.git\n");
    if (line.includes("worktree list")) return ok("worktree /code/shop\nHEAD c1\nbranch refs/heads/main\n\nworktree /wt/b3\nHEAD c3\nbranch refs/heads/b3\n");
    if (cmd === "sh") return ok("/h/.claude/skills/gh44-code-review/\tReviews\n/h/.claude/skills/fix-it/\tFixes\n/h/.claude/skills/review-pr/\tReviews\n");
    return ok("");
  };
  github.refreshGithub();
  for (let i = 0; i < 3; i++) { await tick(); await settle(200); }
  const id = "https://github.com/o/shop/pull/3";
  const getFolder = async (start) => {
    state.runs = [];
    start();
    for (let i = 0; i < 3 && state.runs.length === 0; i++) { await settle(300); await tick(); }
    const [, params] = state.runs[0];
    const home = state.spaces;
    openTabOf(params, `r${params.task}`);
    for (let i = 0; i < 3; i++) { await tick(); await settle(200); }
    Object.assign(state, { agents: [], terminals: [], panes: [], spaces: home });
    for (let i = 0; i < 2; i++) { await tick(); await settle(200); }
    return [params.folder, params.task.split(" ")[0]];
  };
  const pick = (item) => () => github.runGithubMenuItem({ id, item, cx });
  const press = () => github.runGithubAction({ id, cx });
  assert.deepEqual(await getFolder(pick("skill:gh44-code-review")), ["/code/shop", "/gh44-code-review"]);
  assert.deepEqual(await getFolder(pick("skill:fix-it")), ["/wt/b3", "/fix-it"]);
  writeStore({ name: "githubSkills", value: { othersPullRequest: "fix-it" } });
  await settle();
  assert.deepEqual(await getFolder(press), ["/wt/b3", "/fix-it"], "picked in Settings, still no review skill");
  writeStore({ name: "githubSkills", value: { othersPullRequest: "review-pr" } });
  await settle();
  assert.deepEqual(await getFolder(press), ["/code/shop", "/review-pr"]);
  writeStore({ name: "githubSkills", value: choices });
  Object.assign(state, before);
  prs = [rawPr(1, { mergeable: "CONFLICTING" }), rawPr(2)];
  github.refreshGithub();
  for (let i = 0; i < 3; i++) { await tick(); await settle(200); }
});

test("live: the panel follows the active agent's repo, at once, and keeps the last one when it has none", async () => {
  const saved = { ...state };
  const REPO_OF = { "/code/shop": "shop", "/wt/shop-b": "shop", "/code/api": "api" };
  state.exec = async (cmd, args, { cwd } = {}) => {
    const line = [cmd, ...args].join(" ");
    const name = REPO_OF[cwd];
    if (line.includes("rev-parse")) return name ? ok(`/code/${name}/.git\n${cwd}\n`) : { code: 128, stdout: "", stderr: "" };
    if (line.includes("remote get-url")) return ok(`git@github.com:o/${name}.git\n`);
    if (line.includes("q=")) return answer([rawPr(line.includes("o/api") ? 50 : 1)]);
    return ok("");
  };
  const work = { t1: "/code/shop", t2: "/wt/shop-b", t3: "/code/api", t4: "/notes" };
  state.panes = Object.entries(work).map(([terminal, cwd]) => ({ pane: `p${terminal}`, terminal, tab: `h${terminal}`, cwd }));
  state.spaces = [{ id: "s1", active: true, folder: "/code/shop", branch: "main", tabs: state.panes.map((p) => ({ id: p.tab })) }];
  state.terminals = Object.keys(work).map((address) => ({ address, name: address, state: "live", status: "working", program: { agent: true }, report: { app: "claude-code" }, labels: {} }));
  state.agents = state.panes.map((p) => ({ address: p.terminal, pane: p.pane, space: "s1", tab: p.tab }));
  writeStore({ name: "tabs", value: Object.keys(work).map((root) => ({ id: `team:${root}`, kind: "team", root, focus: root })) });
  const shown = () => github.readGithub().repo?.repo;
  const show = async (id) => { writeStore({ name: "active", value: `team:${id}` }); await settle(); };
  const look = async () => { await tick(); await settle(200); await tick(); };

  await show("t1");
  await look();
  assert.equal(shown(), "o/shop");
  github.setGithubText("PR");
  await look();
  const before = searches().length;
  await show("t2");
  assert.deepEqual([shown(), github.readGithub().text], ["o/shop", "PR"], "a linked worktree is its repo");
  await look();
  assert.equal(searches().length, before, "nothing reloads for the same repo");

  await show("t3");
  assert.equal(shown(), "o/api", "known ahead, no wait for git");
  await look();
  assert.equal(github.readGithub().groups[0].rows[0].number, 50);
  await show("t1");
  assert.deepEqual([github.readGithub().status, github.readGithub().groups[0].rows[0].number], ["ready", 1], "its last list at once");

  await show("t3");
  await look();
  await show("t4");
  await look();
  assert.equal(shown(), "o/api", "no repo there: the last one stays");

  github.pickGithubRepo("o/shop");
  await settle();
  assert.equal(shown(), "o/shop");
  // Another tab in the background is not another agent.
  writeStore({ name: "tabs", value: [...readStore("tabs"), { id: "team:t9", kind: "team", root: "t9", focus: "t9" }] });
  await look();
  assert.equal(shown(), "o/shop");
  await show("t3");
  assert.equal(shown(), "o/api", "a pick ends with the agent");
  await look();
  assert.deepEqual(github.readGithub().repos.map((r) => [r.value, r.isActive]), [["o/api", true], ["o/shop", false]]);

  // Follow the active agent off: the repo stays, a pick holds for good.
  writeStore({ name: "settings", value: { githubFollow: false } });
  await show("t1");
  await look();
  assert.equal(shown(), "o/api");
  github.pickGithubRepo("o/shop");
  await show("t3");
  await look();
  assert.equal(shown(), "o/shop");
  writeStore({ name: "settings", value: { githubFollow: true } });
  await look();
  assert.equal(shown(), "o/api", "on again");

  // No Desk tab open: Herdr's active space stands in, and a pick ends with it.
  state.spaces = [["s1", "/code/shop"], ["s2", "/wt/shop-b"]].map(([id, folder], i) => ({ id, folder, branch: "main", tabs: [], active: i === 0 }));
  writeStore({ name: "active", value: null });
  await look();
  assert.equal(shown(), "o/shop");
  github.pickGithubRepo("o/api");
  await look();
  assert.equal(shown(), "o/api");
  state.spaces = state.spaces.map((s) => ({ ...s, active: !s.active }));
  await look();
  assert.equal(shown(), "o/shop", "another space ends the pick");
  Object.assign(state, { spaces: saved.spaces, panes: [], terminals: [], agents: [] });
});

test("demo mode follows the active agent too", async () => {
  writeStore({ name: "demo", value: true });
  writeStore({ name: "githubRepoDemo", value: null });
  const show = async (root) => {
    writeStore({ name: "tabs", value: [{ id: `team:${root}`, kind: "team", root, focus: root }] });
    writeStore({ name: "active", value: `team:${root}` });
    await settle();
    await tick();
    return github.readGithub().repo?.name;
  };
  const { members } = (await import("../gh44-omnia/mods/gh44-desk/io/live.js")).readWorld();
  const inSpace = (space) => members.find((m) => m.space === space && m.root === m.id).id;
  assert.equal(await show(inSpace("theme")), "design-tokens");
  assert.equal(await show(inSpace("brain")), "design-tokens");
  assert.equal(await show(inSpace("omnia")), "storefront");
  writeStore({ name: "demo", value: false });
  await settle();
});

test("live: with the switch off nothing loads and the count goes", async () => {
  writeStore({ name: "settings", value: { "panel:github": false } });
  const before = state.calls.filter(([cmd]) => cmd !== "find").length;
  await tick();
  await tick();
  assert.equal(state.calls.filter(([cmd]) => cmd !== "find").length, before);
  assert.equal(readStore("panelCounts").github, 0);
  assert.equal(github.readGithub().reason, "off");
});
