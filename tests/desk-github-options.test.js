import { test } from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

// The filters' lists over a network that comes and goes.
const state = { shared: {}, calls: [], files: new Map() };
globalThis.__herdr = state;
state.spaces = [{ id: "shop", active: true, folder: "/code/shop", branch: "main", tabs: [] }];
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
const { loadTeams } = await import("../gh44-omnia/mods/gh44-desk/io/githubOptions.js");

let ticks = [];
const cx = { spawn: (f) => void f(cx), sleep: () => new Promise((r) => ticks.push(r)) };
const settle = async () => { for (let i = 0; i < 500; i++) await Promise.resolve(); await new Promise((r) => setImmediate(r)); };
const tick = async () => { const due = ticks; ticks = []; due.forEach((r) => r()); await settle(); };
const realNow = Date.now;
let later = 0;
Date.now = () => realNow() + later;
const wait = async (ms) => { later += ms; await tick(); await tick(); };

const ok = (stdout) => ({ code: 0, stdout, stderr: "" });
const TIMEOUT = { code: 1, stdout: "", stderr: 'Post "https://api.github.com/graphql": i/o timeout' };
let isDown = true;
let answers = { teams: "o/web\tweb\no/api\tapi\n", mine: "o/web\tweb\n", labels: "bug\n", people: "ana\tAna\n" };
state.exec = async (cmd, args) => {
  const line = [cmd, ...args].join(" ");
  if (line.includes("rev-parse")) return ok("/code/shop/.git\n/code/shop\n");
  if (line.includes("remote get-url")) return ok("git@github.com:o/shop.git\n");
  if (line.includes("q=")) return ok(JSON.stringify({ data: { viewer: { login: "me" }, search: { issueCount: 0, pageInfo: { hasNextPage: false }, nodes: [] } } }));
  const kind = line.includes("logins[]=") ? "mine" : ["teams(", "labels(", "assignableUsers("].map((k, i) => (line.includes(k) ? ["teams", "labels", "people"][i] : "")).join("");
  if (!kind) return ok("");
  return isDown ? TIMEOUT : ok(answers[kind]);
};
const read = () => Object.fromEntries(github.readGithub().filterDefs.map((d) => [d.field, [d.optionsStatus, d.options.map((o) => o.value).filter((v) => v !== "__none__")]]));

test("a failed read says so and is read again soon; the good list stays through later failures and a refresh", async () => {
  writeStore({ name: "panel", value: "github" });
  writeStore({ name: "githubFilters", value: { "o/shop": { teams: ["o/web"] } } });
  writeStore({ name: "githubRepo", value: { repo: "o/shop", agent: "space:shop", isPick: true } });
  await settle();
  assert.equal(read().teams[0], "loading");
  github.startGithubWatch({ cx });
  await settle();
  await tick();
  await tick();
  assert.deepEqual([read().teams, read().labels, read().authors, read().assignees], [["error", ["o/web"]], ["error", []], ["error", []], ["error", []]]);

  isDown = false;
  github.retryGithubOptions("teams");
  await settle();
  assert.deepEqual([read().teams[0], read().labels[0]], ["ready", "error"], "Retry reads the one asked for, now");
  await wait(10_000);
  const good = { teams: ["ready", ["o/web", "o/api"]], labels: ["ready", ["bug"]], authors: ["ready", ["ana"]], assignees: ["ready", ["ana"]] };
  for (const [field, list] of Object.entries(good)) assert.deepEqual(read()[field], list);
  const kept = JSON.parse(state.files.get("/app/data/gh44-desk/github/o__shop.json")).options;
  assert.deepEqual([kept.teams.items.length, kept.labels.items, kept.people.items], [2, ["bug"], [{ login: "ana", name: "Ana" }]]);

  isDown = true;
  github.refreshGithub();
  await tick();
  await tick();
  for (const [field, list] of Object.entries(good)) assert.deepEqual(read()[field], list, "a failed refresh keeps it");
  isDown = false;
  answers = { ...answers, labels: "" };
  await wait(10_000);
  assert.deepEqual(read().labels, ["ready", []], "really empty");
});

test("after a restart the last lists are there while GitHub does not answer", async () => {
  const fresh = await import("../gh44-omnia/mods/gh44-desk/io/githubLoad.js?restart");
  state.exec = async () => TIMEOUT;
  fresh.startGithubLoads({ cx, onLook: () => {}, readWanted: () => ({ isOn: true, isOpen: true, active: null, repo: { repo: "o/shop", name: "shop", main: null, machine: null, at: null, spaces: [] }, search: { filters: github.readGithub().filters, text: "" }, others: [] }) });
  await settle();
  assert.deepEqual([fresh.getTeams("o/shop").length, fresh.getOptionsStatus({ repo: "o/shop", field: "teams" })], [2, "ready"]);
});

test("a person's own repo has no teams; another failure is one", async () => {
  state.exec = async () => ({ code: 1, stdout: "", stderr: "gh: Could not resolve to an Organization with the login of 'ana'." });
  assert.deepEqual(await loadTeams({ org: "ana", login: "me" }), []);
  state.exec = async () => TIMEOUT;
  await assert.rejects(loadTeams({ org: "o", login: "me" }), /timeout/);
});

test("a failed read of the skills is tried again soon; the user's own show beside any repo, and after a restart", async () => {
  state.files.delete("/app/data/gh44-desk/github/skills.json");
  const fresh = await import("../gh44-omnia/mods/gh44-desk/io/githubLoad.js?skills");
  const shop = { repo: "o/shop", name: "shop", main: "/code/shop", machine: null, at: null, spaces: [] };
  const other = { ...shop, repo: "o/other", name: "other", main: "/code/other" };
  let failing = ["", "/code/shop", "/code/other"];
  let reads = 0;
  state.exec = async (cmd, args) => {
    if (cmd !== "sh") return TIMEOUT;
    reads += 1;
    if (failing.includes(args[2])) throw new Error("timed out");
    return ok(`/h/.claude/skills/own/\tMine\n${args[2] ? "/code/shop/.claude/skills/shop-only/\t\n" : ""}`);
  };
  const names = (repo) => fresh.getKnownSkills(repo)?.map((s) => s.name) ?? null;
  fresh.startGithubLoads({ cx, onLook: () => {}, readWanted: () => ({ isOn: true, isOpen: false, active: null, repo: null, search: { filters: github.readGithub().filters, text: "" }, others: [] }) });
  assert.equal(fresh.getSkillsStatus(null), "loading");
  await settle();
  await tick();
  assert.equal(fresh.getSkillsStatus(null), "error");
  const before = reads;
  await tick();
  assert.equal(reads, before, "not every second");
  failing = ["/code/shop", "/code/other"];
  await wait(10_000);
  assert.deepEqual([fresh.getSkillsStatus(null), names(null), names(shop), fresh.getSkills(shop)], ["ready", ["own"], ["own"], null], "with no repo, and beside one not read yet");

  failing = ["/code/other"];
  fresh.retrySkills({ repo: shop });
  await settle();
  assert.deepEqual([names(shop), names(null)], [["own", "shop-only"], ["own"]]);
  failing = ["", "/code/shop", "/code/other"];
  fresh.forgetFresh({ repo: "o/shop" });
  await settle();
  assert.deepEqual(names(shop), ["own", "shop-only"], "a failed refresh keeps them");

  const after = await import("../gh44-omnia/mods/gh44-desk/io/githubLoad.js?skillsAfterRestart");
  after.startGithubLoads({ cx, onLook: () => {}, readWanted: () => ({ isOn: true, isOpen: false, active: null, repo: null, search: { filters: github.readGithub().filters, text: "" }, others: [] }) });
  await settle();
  assert.deepEqual([after.getKnownSkills(shop)?.length, after.getKnownSkills(other)?.length, after.getSkillsStatus(other)], [2, 1, "ready"]);
});

test("an older copy still running beside a newer one stops loading", async () => {
  const load = await import("../gh44-omnia/mods/gh44-desk/io/githubLoad.js?twoCopies");
  const looks = [];
  const open = (name) => {
    const own = [];
    const copy = { spawn: (f) => void f(copy), sleep: () => new Promise((r) => own.push(r)) };
    load.startGithubLoads({ cx: copy, onLook: () => looks.push(name), readWanted: () => ({ isOn: false, isOpen: false, active: null, repo: null, search: { filters: github.readGithub().filters, text: "" }, others: [] }) });
    return async () => { own.splice(0).forEach((r) => r()); await settle(); };
  };
  const first = open("first");
  const second = open("second");
  await first();
  await second();
  assert.deepEqual(looks, ["first", "second", "second"]);
});
