import { test } from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { getStoredName, readStoredText, toStoredText } from "../gh44-omnia/mods/gh44-desk/model/githubStored.js";
import { getOthersMaxAge } from "../gh44-omnia/mods/gh44-desk/model/githubQuery.js";

// Herdr with three open repos and a disk.
const state = { shared: {}, calls: [], files: new Map(), exec: async () => ({ code: 1, stdout: "", stderr: "" }) };
globalThis.__herdr = state;
state.spaces = ["shop", "api", "docs"].map((name, i) => ({ id: name, active: i === 0, folder: `/code/${name}`, branch: "main", tabs: [] }));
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
const { writeStore } = await import("../gh44-omnia/mods/gh44-desk/io/shared.js");

const settle = async () => { for (let i = 0; i < 300; i++) await Promise.resolve(); await new Promise((r) => setImmediate(r)); };
const openCopy = () => {
  let ticks = [];
  const cx = { spawn: (f) => void f(cx), sleep: () => new Promise((r) => ticks.push(r)) };
  return { cx, tick: async () => { const due = ticks; ticks = []; due.forEach((r) => r()); await settle(); } };
};
const ok = (stdout) => ({ code: 0, stdout, stderr: "" });
const rawPr = (repo, n) => ({
  number: n, title: `${repo} ${n}`, url: `https://github.com/o/${repo}/pull/${n}`, isDraft: false, createdAt: "2026-12-01T10:00:00Z", headRefName: `b${n}`, mergeable: "MERGEABLE",
  author: { login: "me" }, assignees: { nodes: [] }, labels: { nodes: [] }, reviewRequests: { nodes: [] }, latestReviews: { nodes: [] }, commits: { nodes: [] }, reviewThreads: { nodes: [] },
});
const searches = () => state.calls.flatMap(([, args]) => args.filter((a) => String(a).startsWith("q=")));
let loading = 0;
let most = 0;
state.exec = async (cmd, args, { cwd } = {}) => {
  const line = [cmd, ...args].join(" ");
  if (line.includes("rev-parse")) return ok(`${cwd}/.git\n${cwd}\n`);
  if (line.includes("remote get-url")) return ok(`git@github.com:o/${cwd.split("/").pop()}.git\n`);
  const repo = /repo:o\/(\w+)/.exec(line)?.[1];
  if (!repo) return ok("");
  most = Math.max(most, ++loading);
  await new Promise((r) => setImmediate(r));
  loading -= 1;
  return ok(JSON.stringify({ data: { viewer: { login: "me" }, rateLimit: { cost: 4 }, search: { issueCount: 1, pageInfo: { hasNextPage: false }, nodes: [rawPr(repo, repo.length)] } } }));
};
const show = (id) => { state.spaces = state.spaces.map((s) => ({ ...s, active: s.id === id })); };

test("every open repo's list loads ahead, one at a time, with its own filters; a first switch shows it at once", async () => {
  writeStore({ name: "githubFilters", value: { "o/api": { scope: "mine" } } });
  const copy = openCopy();
  github.startGithubWatch({ cx: copy.cx });
  await settle();
  for (let i = 0; i < 12; i++) await copy.tick();
  assert.equal(searches().length, 6, "two queries for each of three repos, once");
  assert.equal(most, 1);
  assert.equal(searches().filter((q) => q.includes("repo:o/api") && q.includes("is:open author:@me sort:")).length, 1);

  writeStore({ name: "panel", value: "github" });
  show("api");
  await settle();
  const view = github.readGithub();
  assert.deepEqual([view.repo?.repo, view.status, view.groups[0]?.rows[0].title], ["o/api", "ready", "api 3"]);
  assert.equal(searches().length, 6, "without a load");
  assert.deepEqual([...state.files.keys()].sort(), ["/app/data/gh44-desk/github/o__api.json", "/app/data/gh44-desk/github/o__docs.json", "/app/data/gh44-desk/github/o__shop.json", "/app/data/gh44-desk/github/skills.json"]);
});

test("after a restart the last list shows before GitHub answers", async () => {
  // Module state goes with the process: another copy of the modules is a new start.
  delete globalThis.gh44DeskShared;
  const fresh = await import("../gh44-omnia/mods/gh44-desk/io/githubLoad.js?restart");
  const path = "/app/data/gh44-desk/github/o__shop.json";
  const saved = JSON.parse(state.files.get(path));
  state.files.set(path, JSON.stringify({ ...saved, needs: { ...saved.needs, at: 1 }, list: { ...saved.list, entry: { ...saved.list.entry, at: 1 } } }));
  state.exec = () => new Promise(() => {});
  const before = searches().length;
  const filters = github.readGithub().filters;
  const search = { filters: { ...filters, scope: "all" }, text: "" };
  const copy = openCopy();
  fresh.startGithubLoads({ cx: copy.cx, onLook: () => {}, readWanted: () => ({ isOn: true, isOpen: true, active: null, repo: { repo: "o/shop", name: "shop", main: null, machine: null, at: null, spaces: [] }, search, others: [] }) });
  await settle();
  const { entry, isLoading } = fresh.getListEntry({ repo: "o/shop", ...search });
  assert.deepEqual([entry?.prs?.[0].title, isLoading, fresh.getGithubLogin()], ["shop 4", true, "me"]);
  assert.equal(searches().length, before + 2, "and both load again behind it");
});

test("a stored file is read only whole, of this version and repo", () => {
  const entry = { prs: [], total: 0, hasMore: false, at: 5, cost: 4 };
  const stored = { login: "me", options: { teams: { items: [], at: 1 }, labels: { items: ["bug"], at: 1 }, people: null }, needs: entry, list: { key: "list|o/r|q", entry } };
  const text = toStoredText({ repo: "o/r", ...stored });
  assert.deepEqual(readStoredText({ repo: "o/r", text }), stored);
  assert.equal(readStoredText({ repo: "o/other", text }), null);
  for (const bad of [null, "", "{", "[]", text.replace('"version":2', '"version":0')]) assert.equal(readStoredText({ repo: "o/r", text: bad }), null);
  assert.equal(readStoredText({ repo: "o/r", text: text.replace('"prs":[]', '"prs":3') })?.needs, null);
  assert.equal(toStoredText({ repo: "o/r", ...stored, needs: { ...entry, prs: [{ title: "x".repeat(1_000_000) }] } }), null, "longer than Herdr reads");
  assert.equal(getStoredName("O/r.js"), "o__r.js.json");
});

test("lists loaded ahead slow down with their cost", () => {
  assert.equal(getOthersMaxAge(20), 900_000);
  assert.equal(getOthersMaxAge(150), 1_800_000);
});

test("many open repos load once each, not again and again as they push each other out", async () => {
  delete globalThis.gh44DeskShared;
  const fresh = await import("../gh44-omnia/mods/gh44-desk/io/githubLoad.js?many");
  const { filters } = github.readGithub();
  const others = Array.from({ length: 20 }, (_, i) => ({ repo: `o/many${i}`, filters }));
  state.exec = async (_cmd, args) => (args.some((a) => String(a).startsWith("q=")) ? ok(JSON.stringify({ data: { viewer: { login: "me" }, rateLimit: { cost: 4 }, search: { issueCount: 0, pageInfo: { hasNextPage: false }, nodes: [] } } })) : ok(""));
  const before = searches().length;
  const copy = openCopy();
  fresh.startGithubLoads({ cx: copy.cx, onLook: () => {}, readWanted: () => ({ isOn: true, isOpen: false, active: null, repo: null, search: { filters, text: "" }, others }) });
  await settle();
  for (let i = 0; i < 80; i++) await copy.tick();
  assert.equal(searches().length - before, 40);
});

test("only the person's own account may read the folder of the stored lists", () => {
  assert.ok(state.calls.some(([cmd, args]) => cmd === "chmod" && args.join(" ") === "700 /app/data/gh44-desk/github"));
});
