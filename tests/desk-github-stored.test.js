import { test } from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { registerHooks } from "node:module";
import { getStoredName, isStoredFile, readStoredSkills, toStoredSkills, toStoredText } from "../gh44-omnia/mods/gh44-desk/model/githubStored.js";

// The GitHub tab's files, in a real folder with the real find and rm, and what another gh login leaves of them.
const app = mkdtempSync(join(tmpdir(), "desk-github-"));
const dir = join(app, "data/gh44-desk/github");
const FILE_COMMANDS = ["find", "rm", "mkdir", "chmod"];
const state = {
  shared: {}, calls: [], app, spaces: [{ id: "shop", active: true, folder: "/code/shop", branch: "main", tabs: [] }],
  read: async (p) => { try { return readFileSync(p, "utf8"); } catch { return null; } }, write: async (p, text) => { writeFileSync(p, text); return null; },
};
globalThis.__herdr = state;
const HERDR = `const h = globalThis.__herdr;
export const shared = (k) => h.shared[k]; export const setShared = (k, v) => { h.shared[k] = v; };
export const spaces = () => h.spaces; export const panes = () => []; export const terminals = () => []; export const agents = () => [];
export const checking = () => false; export const appHome = () => h.app; export const settings = () => ({}); export const layout = () => null;
export const exec = (cmd, args, options) => { h.calls.push([cmd, args]); return h.exec(cmd, args, options); };
export const run = () => {}; export const readTextFile = (p) => h.read(p);
export const writeTextFile = (p, text) => h.write(p, text);
export const theme = () => ({}); export const props = () => ({}); export const home = () => "/h"; export const keys = () => []; export const layoutOptions = () => ({});
export const nextCommand = () => null; export const updates = () => null; export const focused = () => null; export const notify = () => {}; export const openOverlay = () => {};
export const closeOverlay = () => {}; export const pickFiles = async () => null; export const pickFolder = async () => null; export const hc = async () => ({ code: 0, stdout: "", stderr: "" });`;
registerHooks({ resolve: (s, c, next) => (s === "herdr" ? { url: `data:text/javascript,${encodeURIComponent(HERDR)}`, shortCircuit: true } : next(s, c)) });
const github = await import("../gh44-omnia/mods/gh44-desk/io/github.js");
const { writeStore } = await import("../gh44-omnia/mods/gh44-desk/io/shared.js");
const { getTeams } = await import("../gh44-omnia/mods/gh44-desk/io/githubLoad.js");
const ok = (stdout) => ({ code: 0, stdout, stderr: "" });
let login = "me";
state.exec = async (cmd, args) => {
  if (FILE_COMMANDS.includes(cmd)) return new Promise((resolve) => execFile(cmd, args, (error, stdout, stderr) => resolve({ code: error ? 1 : 0, stdout, stderr })));
  const line = [cmd, ...args].join(" ");
  if (line.includes("rev-parse")) return ok("/code/shop/.git\n/code/shop\n");
  if (line.includes("remote get-url")) return ok("git@github.com:o/shop.git\n");
  if (line.includes("q=")) {
    const node = { number: 1, title: `for ${login}`, url: "https://github.com/o/shop/pull/1", createdAt: "2026-12-01T10:00:00Z", headRefName: "b", author: { login: "ana" }, assignees: { nodes: [] }, labels: { nodes: [] }, reviewRequests: { nodes: [] }, latestReviews: { nodes: [] }, commits: { nodes: [] }, reviewThreads: { nodes: [] } };
    return ok(JSON.stringify({ data: { viewer: { login }, search: { issueCount: 1, pageInfo: { hasNextPage: false }, nodes: [node] } } }));
  }
  if (line.includes("teams(")) return ok(`o/${login}-team\tteam\n`);
  return ok("");
};
let ticks = [];
const cx = { spawn: (f) => void f(cx), sleep: () => new Promise((r) => ticks.push(r)) };
const look = async () => { const due = ticks; ticks = []; due.forEach((r) => r()); for (let i = 0; i < 4; i++) await new Promise((r) => setTimeout(r, 15)); };
const realNow = Date.now;
let later = 0;
Date.now = () => realNow() + later;

const age = (name, days) => utimesSync(join(dir, name), new Date(realNow() - days * 86_400_000), new Date(realNow() - days * 86_400_000));
const put = (name, text, days) => { writeFileSync(join(dir, name), text); age(name, days); };
const own = (repo) => toStoredText({ repo, login: "me", options: {}, needs: null, list: null });
const NOT_OURS = ["notes.json", "o__copy.json", "readme.txt"];

test("a repo's file goes after 30 days without use; the others' files never do", async () => {
  mkdirSync(join(dir, "sub"), { recursive: true });
  put("o__old.json", own("o/old"), 40);
  put("o__recent.json", own("o/recent"), 20);
  put("o__broken.json", "{", 40);
  put("notes.json", "{}", 40);
  put("o__copy.json", own("o/other"), 40);
  put("readme.txt", own("o/old"), 40);
  put("sub/o__old.json", own("o/old"), 40);
  writeFileSync(join(app, "o__old.json"), own("o/old"));
  github.startGithubWatch({ cx });
  for (let i = 0; i < 5; i++) await look();
  const left = readdirSync(dir);
  assert.equal(left.includes("o__old.json"), false);
  for (const name of [...NOT_OURS, "o__recent.json", "o__broken.json", "o__shop.json", "skills.json"]) assert.ok(left.includes(name), name);
  assert.deepEqual([readdirSync(join(dir, "sub")), readdirSync(app).includes("o__old.json")], [["o__old.json"], true]);
});

test("another gh login drops the last one's teams, PRs and news at once, in memory and on disk", async () => {
  const titles = () => github.readGithub().groups.flatMap((g) => g.rows.map((r) => r.title));
  assert.deepEqual([titles(), getTeams("o/shop").map((t) => t.value)], [["for me"], ["o/me-team"]]);
  login = "you";
  later += 360_000;
  for (let i = 0; i < 4; i++) await look();
  assert.deepEqual([titles(), getTeams("o/shop").map((t) => t.value)], [["for you"], ["o/you-team"]]);
  const saved = readFileSync(join(dir, "o__shop.json"), "utf8");
  assert.equal(JSON.parse(saved).login, "you");
  assert.doesNotMatch(saved, /me-team|for me/);

  // The file of the account before: only what every account sees alike is read.
  delete globalThis.gh44DeskShared;
  const { startGithubLoads, getNeedsEntry, getRepoMeta, getTeams: teamsOf } = await import("../gh44-omnia/mods/gh44-desk/io/githubLoad.js?restart");
  const list = { prs: [], total: 0, hasMore: false, at: Date.now(), cost: 1 };
  writeFileSync(join(dir, "o__shop.json"), saved);
  writeFileSync(join(dir, "o__api.json"), toStoredText({ repo: "o/api", login: "me", needs: list, list: null, options: { teams: { items: [{ value: "o/x" }], at: Date.now() }, labels: { items: ["bug"], at: Date.now() } } }));
  const filters = github.readGithub().filters;
  const shop = { repo: "o/shop", name: "shop", main: null, machine: null, at: null, spaces: [] };
  const answer = state.exec;
  state.exec = async (cmd, args) => (FILE_COMMANDS.includes(cmd) ? answer(cmd, args) : { code: 1, stdout: "", stderr: "offline" });
  startGithubLoads({ cx, onLook: () => {}, readWanted: () => ({ isOn: true, isOpen: false, active: null, repo: shop, search: { filters, text: "" }, others: [{ repo: "o/api", filters }] }) });
  for (let i = 0; i < 4; i++) await look();
  assert.deepEqual([getNeedsEntry("o/api")?.prs ?? null, teamsOf("o/api").map((t) => t.value), getRepoMeta("o/api").labels], [null, ["o/you-team"], ["bug"]]);
  state.exec = answer;
});

test("all our files go when the GitHub switch goes off, and none is written until it is on again", async () => {
  github.startGithubWatch({ cx });
  await look();
  writeStore({ name: "settings", value: { "panel:github": false } });
  for (let i = 0; i < 3; i++) await look();
  assert.deepEqual(readdirSync(dir).sort(), [...NOT_OURS, "o__broken.json", "sub"].sort());
  writeStore({ name: "settings", value: {} });
  later += 360_000;
  for (let i = 0; i < 4; i++) await look();
  assert.ok(readdirSync(dir).includes("o__shop.json"));
  rmSync(app, { recursive: true });
});

test("the size limit counts bytes", () => {
  const text = (title) => toStoredText({ repo: "o/r", login: null, options: {}, list: null, needs: { prs: [{ title }], total: 1, hasMore: false, at: 1, cost: 1 } });
  for (const [letter, bytes] of [["a", 1], ["é", 2], ["日", 3], ["😀", 4]]) {
    const room = 900_000 - Buffer.byteLength(text(""));
    assert.notEqual(text(letter.repeat(Math.floor(room / bytes))), null, letter);
    assert.equal(text(letter.repeat(Math.floor(room / bytes) + 1)), null, letter);
  }
  const big = Object.fromEntries(["/a", "/b", "/c"].map((folder, i) => [folder, { items: [{ name: "x", description: "日".repeat(130_000) }], at: i }]));
  assert.deepEqual(Object.keys(readStoredSkills(toStoredSkills(big))), ["/c", "/b"], "the latest that fit");
  assert.equal(isStoredFile({ name: getStoredName("o/r"), text: text("") }), true);
});
