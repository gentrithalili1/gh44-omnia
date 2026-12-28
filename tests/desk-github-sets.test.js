import { test } from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { hasNoRoom, moveSets } from "../gh44-omnia/mods/gh44-desk/model/githubSets.js";

// Saved sets by repo, and the one move out of gh44-omnia's shared list.
const set = (id, name, filters = {}) => ({ id, name, filters });
const THUNDER = set("1", "Thunder PRs", { teams: ["Acme/thunder"], labels: ["ready"] });
const SENTRY = set("2", "Sentry PRs", { teams: [], text: "is:pr author:app/sentry" });
const names = (sets) => Object.fromEntries(Object.entries(sets).map(([repo, list]) => [repo, list.map((s) => s.name)]));

test("a set with teams moves to its org's repos, any other to every known repo", () => {
  const { sets, waiting } = moveSets({ old: { github: [THUNDER, SENTRY], linear: [set("9", "L")] }, stored: {}, waiting: null, repos: ["acme/web", "acme/api", "me/notes"] });
  assert.deepEqual(names(sets), { "acme/web": ["Thunder PRs", "Sentry PRs"], "acme/api": ["Thunder PRs", "Sentry PRs"], "me/notes": ["Sentry PRs"] });
  assert.deepEqual(sets["acme/web"][0], THUNDER, "whole");
  assert.deepEqual(waiting, []);
});

test("a set of an org with no repo yet waits for one; the others do not move again to a later repo", () => {
  const first = moveSets({ old: { github: [THUNDER, SENTRY] }, stored: {}, waiting: null, repos: ["me/notes"] });
  assert.deepEqual([names(first.sets), first.waiting], [{ "me/notes": ["Sentry PRs"] }, [THUNDER]]);
  const later = moveSets({ old: { github: [THUNDER, SENTRY] }, stored: first.sets, waiting: first.waiting, repos: ["me/notes", "acme/web"] });
  assert.deepEqual([names(later.sets), later.waiting], [{ "me/notes": ["Sentry PRs"], "acme/web": ["Thunder PRs"] }, []]);
});

test("a repo's own set of the same name stays, and the moved one gets a number", () => {
  const { sets } = moveSets({ old: { github: [THUNDER] }, stored: { "acme/web": [set("7", "thunder prs", { scope: "mine" })] }, waiting: null, repos: ["acme/web"] });
  assert.deepEqual(names(sets), { "acme/web": ["thunder prs", "Thunder PRs 2"] });
});

test("a move past the limit keeps every set; then only a name the repo has can be saved", () => {
  const many = (from, count) => Array.from({ length: count }, (_, i) => set(`${from}${i}`, `${from} ${i}`));
  const { sets, waiting } = moveSets({ old: { github: many("old", 20) }, stored: { "acme/web": many("own", 5) }, waiting: null, repos: ["acme/web"] });
  assert.deepEqual([sets["acme/web"].length, waiting.length], [25, 0]);
  const has = (saved, name) => hasNoRoom({ saved, repo: "acme/web", name });
  assert.deepEqual([has(sets, "New"), has(sets, " OWN 0 "), has({ "acme/web": many("a", 19) }, "New"), has({ "acme/web": many("a", 20) }, "New")], [true, false, false, true]);
});

const state = { shared: {}, calls: [], notes: [], files: new Map() };
globalThis.__herdr = state;
state.spaces = [{ id: "web", active: true, folder: "/code/web", branch: "main", tabs: [] }, { id: "notes", active: false, folder: "/code/notes", branch: "main", tabs: [] }];
const HERDR = `const h = globalThis.__herdr;
export const shared = (k) => h.shared[k]; export const setShared = (k, v) => { h.shared[k] = v; };
export const spaces = () => h.spaces; export const panes = () => []; export const terminals = () => []; export const agents = () => [];
export const checking = () => false; export const appHome = () => "/app"; export const settings = () => ({}); export const layout = () => null;
export const exec = (cmd, args, options) => { h.calls.push([cmd, args]); return h.exec(cmd, args, options); };
export const run = () => {}; export const readTextFile = async (p) => h.files.get(p) ?? null;
export const writeTextFile = async (p, text, before) => { if ((h.files.get(p) ?? null) !== before) throw new Error("stale"); h.files.set(p, text); };
export const theme = () => ({}); export const props = () => ({}); export const home = () => "/h"; export const keys = () => []; export const layoutOptions = () => ({});
export const nextCommand = () => null; export const updates = () => null; export const focused = () => null; export const notify = (n) => { h.notes.push(n); }; export const openOverlay = () => {};
export const closeOverlay = () => {}; export const pickFiles = async () => null; export const pickFolder = async () => null; export const hc = async () => ({ code: 0, stdout: "", stderr: "" });`;
registerHooks({ resolve: (s, c, next) => (s === "herdr" ? { url: `data:text/javascript,${encodeURIComponent(HERDR)}`, shortCircuit: true } : next(s, c)) });
const github = await import("../gh44-omnia/mods/gh44-desk/io/github.js");
const { readStore } = await import("../gh44-omnia/mods/gh44-desk/io/shared.js");

let ticks = [];
const cx = { spawn: (f) => void f(cx), sleep: () => new Promise((r) => ticks.push(r)) };
const settle = async () => { for (let i = 0; i < 300; i++) await Promise.resolve(); await new Promise((r) => setImmediate(r)); };
const tick = async () => { const due = ticks; ticks = []; due.forEach((r) => r()); await settle(); };
const ok = (stdout) => ({ code: 0, stdout, stderr: "" });
const show = async (repo) => { github.pickGithubRepo(repo); await settle(); };
const shownNames = () => github.readGithub().sets.map((s) => s.name);

test("the move waits until git answered for every open repo, runs once and never writes the old list", async () => {
  const old = { github: [THUNDER, SENTRY] };
  state.shared["omnia.savedFilters"] = structuredClone(old);
  /** @type {() => void} */
  let answerNotes = () => {};
  state.exec = async (cmd, args, options) => {
    const line = [cmd, ...args, options?.cwd ?? ""].join(" ");
    const name = line.includes("notes") ? "notes" : "web";
    if (line.includes("rev-parse")) {
      if (name === "notes") await new Promise((r) => { answerNotes = () => r(undefined); });
      return ok(`/code/${name}/.git\n/code/${name}\n`);
    }
    if (line.includes("repo view") || line.includes("remote get-url")) return ok(name === "notes" ? "me/notes\n" : "acme/web\n");
    if (line.includes("q=")) return ok(JSON.stringify({ data: { viewer: { login: "me" }, search: { issueCount: 0, pageInfo: { hasNextPage: false }, nodes: [] } } }));
    return ok("");
  };
  github.startGithubWatch({ cx });
  await settle();
  await tick();
  assert.equal(readStore("githubSetsWaiting"), null, "one repo still unknown");
  answerNotes();
  await settle();
  await tick();
  await tick();
  assert.deepEqual(names(readStore("githubSets")), { "acme/web": ["Thunder PRs", "Sentry PRs"], "me/notes": ["Sentry PRs"] });

  await show("me/notes");
  assert.deepEqual(shownNames(), ["Sentry PRs"]);
  github.removeGithubSet("2");
  await tick();
  assert.deepEqual(shownNames(), [], "a removed one does not come back");
  assert.equal(github.renameGithubSet({ id: "1", name: "X" }), "missing", "another repo's set");
  github.setGithubText("bug");
  github.saveGithubSet("Thunder PRs");
  assert.deepEqual(shownNames(), ["Thunder PRs"], "the name is free here");
  await show("acme/web");
  assert.deepEqual(shownNames(), ["Thunder PRs", "Sentry PRs"]);
  assert.equal(github.renameGithubSet({ id: "2", name: "Bots" }), null);
  github.useGithubSet("2");
  assert.equal(github.readGithub().activeSet?.name, "Bots");
  github.setGithubText("other");
  github.updateGithubSet("2");
  assert.equal(readStore("githubSets")["acme/web"][1].filters.text, "other");
  assert.equal(readStore("githubSets")["me/notes"][0].filters.text, "bug");
  await show("acme/new");
  assert.deepEqual(shownNames(), [], "a new repo starts empty");
  assert.deepEqual(state.shared["omnia.savedFilters"], old);
});

test("a full repo says so and keeps all its sets; one over an old name, or after a remove, is saved", async () => {
  await show("me/notes");
  const saved = () => readStore("githubSets")["me/notes"];
  const clock = Date.now;
  let now = clock();
  Date.now = () => (now += 1);
  for (let i = saved().length; i < 20; i++) assert.equal(github.saveGithubSet(`Set ${i}`), true);
  const before = structuredClone(saved());
  assert.equal(github.saveGithubSet("One more"), false);
  assert.deepEqual(saved(), before);
  assert.match(JSON.stringify(state.notes), /Not saved: a repo keeps 20 saved filters/);
  assert.equal(github.saveGithubSet("set 5"), true);
  assert.equal(saved().length, 20);
  github.removeGithubSet(before[0].id);
  assert.equal(github.saveGithubSet("One more"), true);
  Date.now = clock;
  assert.equal(saved().length, 20);
});
