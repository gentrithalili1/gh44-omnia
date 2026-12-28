import { test } from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { moveSets } from "../gh44-omnia/mods/gh44-desk/model/githubSets.js";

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

const state = { shared: {}, calls: [], files: new Map() };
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
export const nextCommand = () => null; export const updates = () => null; export const focused = () => null; export const notify = () => {}; export const openOverlay = () => {};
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
