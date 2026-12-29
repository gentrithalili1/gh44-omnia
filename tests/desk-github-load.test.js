import { test } from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

// The loader's owner: a copy of the tab row that may close in the middle of a load.
const state = { shared: {}, spaces: [{ id: "s1", active: true, folder: "/code/shop", branch: "main", tabs: [] }], panes: [], terminals: [], agents: [], calls: [], runs: [], notes: [], exec: async () => ({ code: 1, stdout: "", stderr: "" }) };
globalThis.__herdr = state;
const HERDR = `const h = globalThis.__herdr;
export const shared = (k) => h.shared[k]; export const setShared = (k, v) => { h.shared[k] = v; };
export const spaces = () => h.spaces; export const panes = () => h.panes; export const terminals = () => h.terminals; export const agents = () => h.agents;
export const checking = () => false; export const appHome = () => "/tmp"; export const settings = () => ({}); export const layout = () => null;
export const exec = (cmd, args, options) => { h.calls.push([cmd, args]); return h.exec(cmd, args, options); };
export const run = (name, params) => { if (name === "gh44-desk.githubWork") h.work?.(); else h.runs.push([name, params]); };
export const readTextFile = async () => null; export const writeTextFile = async () => {}; export const theme = () => ({}); export const props = () => ({});
export const home = () => "/tmp"; export const keys = () => []; export const layoutOptions = () => ({}); export const nextCommand = () => null; export const updates = () => null; export const focused = () => null;
export const notify = (n) => { h.notes.push(n); }; export const openOverlay = () => {}; export const closeOverlay = () => {}; export const pickFiles = async () => null; export const pickFolder = async () => null; export const hc = async () => ({ code: 0, stdout: "", stderr: "" });`;
registerHooks({ resolve: (s, c, next) => (s === "herdr" ? { url: `data:text/javascript,${encodeURIComponent(HERDR)}`, shortCircuit: true } : next(s, c)) });
const github = await import("../gh44-omnia/mods/gh44-desk/io/github.js");
const { dropLostStarts, isStarting, startPrAgent } = await import("../gh44-omnia/mods/gh44-desk/io/githubRun.js");

const settle = async () => { for (let i = 0; i < 200; i++) await Promise.resolve(); await new Promise((r) => setImmediate(r)); };
const ok = (stdout) => ({ code: 0, stdout, stderr: "" });
const NO_PRS = ok(JSON.stringify({ data: { viewer: { login: "me" }, search: { issueCount: 0, pageInfo: { hasNextPage: false, endCursor: null }, nodes: [] } } }));
// One copy: its sleeps wait for tick(), and end with it.
const openCopy = () => {
  let ticks = [];
  const cx = { spawn: (f) => void f(cx), sleep: () => new Promise((r) => ticks.push(r)) };
  return { cx, tick: async () => { const due = ticks; ticks = []; due.forEach((r) => r()); await settle(); } };
};
const count = (isIt) => state.calls.filter(([cmd, args]) => isIt(cmd, args)).length;
const countSearches = () => count((_cmd, args) => args.some((a) => String(a).startsWith("q=")));
const countSkills = () => count((cmd) => cmd === "sh");

test("a copy closed in the middle of a load does not block the next copy's load; failed skills are not read every second", async () => {
  let isHanging = true;
  state.exec = async (cmd, args) => {
    const line = [cmd, ...args].join(" ");
    if (line.includes("rev-parse")) return ok("/code/shop/.git\n/code/shop\n");
    if (line.includes("repo view")) return ok("o/shop\n");
    if (line.includes("q=")) return isHanging ? new Promise(() => {}) : NO_PRS;
    if (cmd === "sh") return { code: 1, stdout: "", stderr: "" };
    return ok("");
  };
  const first = openCopy();
  github.startGithubWatch({ cx: first.cx });
  await settle();
  await first.tick();
  assert.equal(countSearches(), 1);

  // The layout went away and came back: the first copy's tasks never go on.
  isHanging = false;
  const next = openCopy();
  github.startGithubWatch({ cx: next.cx });
  await settle();
  await next.tick();
  assert.equal(countSearches(), 3, "the count again, then the list");

  const before = countSkills();
  await next.tick();
  await next.tick();
  assert.equal(countSkills(), before);
  assert.equal(countSearches(), 3, "a loaded count is not asked for again");
});

const clock = Date.now;
let late = 0;
Date.now = () => clock() + late;
const PR = { number: 7, url: "https://github.com/o/shop/pull/7", branch: "feat/x" };
const REQUEST = { pr: PR, skill: "review-pr", isReview: false, repos: [], activeSpace: null };

test("a start whose view is gone, or that no view took, stops counting, says so and can start again", async () => {
  // The tab row's copy takes the start and ends in the middle of it.
  const gone = { spawn: () => {}, sleep: () => new Promise(() => {}) };
  for (const work of [() => github.runGithubWork({ cx: gone }), undefined]) {
    state.work = work;
    startPrAgent(REQUEST);
    assert.equal(isStarting(PR.url), true);
    late += 11_000;
    assert.equal(isStarting(PR.url), false);
    state.shared = { ...state.shared };
    dropLostStarts();
    assert.match(JSON.stringify([state.notes, state.shared]), /Could not run \/review-pr on #7.*it was cut off/);
    startPrAgent(REQUEST);
    assert.equal(isStarting(PR.url), true, "it can start again");
    late += 11_000;
    dropLostStarts();
    state.notes.length = 0;
  }
});

test("a start that runs too long is given up; what it was making is not used later", async () => {
  const copy = openCopy();
  state.exec = () => new Promise(() => {});
  state.work = () => github.runGithubWork({ cx: copy.cx });
  startPrAgent({ ...REQUEST, repos: [{ repo: "o/shop", name: "shop", spaces: [{ id: "s1", folder: "/code/shop", machine: null, branch: "main", isLinked: false }] }] });
  for (let i = 0; i < 99; i++) { late += 9_000; await copy.tick(); }
  assert.equal(isStarting(PR.url), true, "still at work");
  late += 9_100;
  await copy.tick();
  assert.equal(isStarting(PR.url), false);
  assert.match(JSON.stringify([state.notes, state.shared]), /it took too long/);
  assert.deepEqual(state.runs, []);
});

test("a start of one build of Desk counts in the next: no second agent from a dialog opened after a save", async () => {
  const newer = await import("../gh44-omnia/mods/gh44-desk/io/githubRun.js?build=2");
  const spawned = [];
  state.work = () => newer.runQueuedPrStarts({ cx: { spawn: (f) => spawned.push(f) } });
  startPrAgent(REQUEST);
  newer.startPrAgent(REQUEST);
  assert.equal(newer.isStarting(PR.url), true);
  assert.equal(spawned.length, 2, "one start and its beat");
});
