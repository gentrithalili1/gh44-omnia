import { after, test } from "node:test";
import assert from "node:assert/strict";
import { AsyncLocalStorage } from "node:async_hooks";
import { registerHooks } from "node:module";

// Herdr's rule: a task belongs to the view whose call started it, whatever cx it was started on, and what
// it waits for never comes once that view closed.
const views = new AsyncLocalStorage();
const wait = (work) => new Promise((done, fail) => {
  const view = views.getStore();
  work.then((v) => { if (!view?.isClosed) done(v); }, (e) => { if (!view?.isClosed) fail(e); });
});
const openView = () => {
  const view = { isClosed: false };
  const cx = { spawn: (f) => { void f(cx); }, sleep: (ms) => wait(new Promise((r) => { setTimeout(r, Math.min(ms, 5)); })) };
  return { cx, call: (f) => views.run(view, f), close: () => { view.isClosed = true; } };
};
const state = { shared: {}, runs: [], notes: [], spaces: [{ id: "s1", active: true, folder: "/code/shop", branch: "main", tabs: [] }], exec: null, work: null };
globalThis.__herdr = Object.assign(state, { run: (cmd, args) => wait(state.exec(cmd, args)) });
const HERDR = `const h = globalThis.__herdr; const none = async () => null;
export const shared = (k) => h.shared[k]; export const setShared = (k, v) => { h.shared[k] = v; };
export const spaces = () => h.spaces; export const panes = () => []; export const terminals = () => []; export const agents = () => [];
export const checking = () => false; export const appHome = () => "/tmp"; export const settings = () => ({}); export const layout = () => null;
export const exec = (cmd, args) => h.run(cmd, args); export const hc = none;
export const run = (name, params) => { if (name === "gh44-desk.githubWork") h.work(); else h.runs.push([name, params]); };
export const readTextFile = none; export const writeTextFile = none; export const theme = () => ({}); export const props = () => ({}); export const home = () => "/tmp"; export const keys = () => [];
export const layoutOptions = () => ({}); export const nextCommand = () => null; export const updates = () => null; export const focused = () => null; export const notify = (n) => { h.notes.push(n); };
export const openOverlay = () => {}; export const closeOverlay = () => {}; export const pickFiles = none; export const pickFolder = none;`;
registerHooks({ resolve: (s, c, next) => (s === "herdr" ? { url: `data:text/javascript,${encodeURIComponent(HERDR)}`, shortCircuit: true } : next(s, c)) });
const github = await import("../gh44-omnia/mods/gh44-desk/io/github.js");
const { writeStore } = await import("../gh44-omnia/mods/gh44-desk/io/shared.js");

const ok = (stdout) => ({ code: 0, stdout, stderr: "" });
const pr = {
  number: 1, title: "t", url: "https://github.com/o/shop/pull/1", createdAt: "2026-12-01T10:00:00Z", headRefName: "b", author: { login: "ana" }, assignees: { nodes: [] }, labels: { nodes: [] },
  reviewRequests: { nodes: [] }, latestReviews: { nodes: [] }, commits: { nodes: [] }, reviewThreads: { nodes: [] }, timelineItems: { nodes: [] },
};
let searches = 0;
let skillReads = 0;
state.exec = async (cmd, args) => {
  const line = [cmd, ...args].join(" ");
  if (cmd === "sh" && line.includes("SKILL")) { skillReads += 1; return ok("/tmp/.claude/skills/gh44-code-review/\tReviews\n"); }
  if (line.includes("rev-parse")) return ok(line.includes("toplevel") ? "/code/shop/.git\n/code/shop\n" : "/code/shop/.git\n");
  if (line.includes("remote get-url")) return ok("git@github.com:o/shop.git\n");
  if (line.includes("repo view")) return ok("o/shop\n");
  if (line.includes("worktree list")) return ok("worktree /code/shop\nHEAD 1\nbranch refs/heads/main\n");
  if (line.includes("q=")) { searches += 1; return ok(JSON.stringify({ data: { viewer: { login: "me" }, search: { issueCount: 1, pageInfo: { hasNextPage: false }, nodes: [pr] } } })); }
  return ok("");
};
const pause = () => new Promise((r) => { setTimeout(r, 60); });

const tabRow = openView();
// Its loop ends, also when a check fails.
after(() => tabRow.close());
// A command runs as the tab row's own call.
state.work = () => { setImmediate(() => tabRow.call(() => github.runGithubWork({ cx: tabRow.cx }))); };

test("Run, Try again and the skill list, asked for by a dialog that closes at once, are all done", async () => {
  writeStore({ name: "panel", value: "github" });
  tabRow.call(() => github.startGithubWatch({ cx: tabRow.cx }));
  await pause();
  const row = () => github.readGithub().groups.flatMap((g) => g.rows)[0];
  assert.equal(row().action.kind, "run");

  const click = (act) => {
    const dialog = openView();
    dialog.call(() => act(dialog.cx));
    dialog.close();
  };
  let before = searches;
  click(() => github.refreshGithub());
  assert.equal(github.readGithub().isUserRefresh, true, "from the click on");
  await pause();
  assert.deepEqual([searches > before, github.readGithub().isUserRefresh], [true, false], "not marked as running for good");
  before = skillReads;
  click(() => github.retryGithubSkills());
  await pause();
  assert.deepEqual([skillReads > before, github.readGithubSkillsStatus()], [true, "ready"]);

  click((cx) => github.runGithubAction({ id: row().id, cx }));
  assert.equal(row().action.kind, "starting");
  await pause();
  assert.deepEqual(state.runs.map(([name]) => name), ["tab.new"], JSON.stringify(state.notes));
});
