import { test } from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

// Two builds of Desk in one process, as after a save in the linked mod: the tab row and the panel run
// the first, a dialog opened later the second, with modules of its own.
const state = { shared: {}, spaces: [{ id: "s1", active: true, folder: "/code/shop", branch: "main", tabs: [] }], files: {}, overlays: [], exec: async () => ({ code: 1, stdout: "", stderr: "" }) };
globalThis.__herdr = state;
const HERDR = `const h = globalThis.__herdr; const none = async () => ({ code: 0, stdout: "", stderr: "" });
export const shared = (k) => h.shared[k]; export const setShared = (k, v) => { h.shared[k] = v; };
export const spaces = () => h.spaces; export const panes = () => []; export const terminals = () => []; export const agents = () => [];
export const checking = () => false; export const appHome = () => "/tmp"; export const home = () => "/tmp"; export const settings = () => ({}); export const layout = () => null;
export const exec = (cmd, args) => h.exec(cmd, args); export const hc = none; export const run = () => {}; export const notify = () => {};
export const readTextFile = async () => null; export const writeTextFile = async () => {}; export const theme = () => ({}); export const props = () => ({});
export const keys = () => []; export const layoutOptions = () => ({}); export const nextCommand = () => null; export const updates = () => null; export const focused = () => null;
export const openOverlay = (o) => { h.overlays.push(o); return "o1"; }; export const closeOverlay = () => {}; export const pickFiles = none; export const pickFolder = none;`;
registerHooks({
  resolve: (specifier, context, next) => {
    if (specifier === "herdr") return { url: `data:text/javascript,${encodeURIComponent(HERDR)}`, shortCircuit: true };
    const found = next(specifier, context);
    const build = /\?build=\d+/.exec(context.parentURL ?? "")?.[0];
    return build && found.url.includes("/gh44-desk/") && !found.url.includes("?") ? { ...found, url: found.url + build } : found;
  },
});
const load = (build) => import(`../gh44-omnia/mods/gh44-desk/io/github.js?build=${build}`);
const { openGithubDetails } = await import("../gh44-omnia/mods/gh44-desk/io/githubDetailsDialog.js?build=1");
const { writeStore } = await import("../gh44-omnia/mods/gh44-desk/io/shared.js?build=1");
const settle = async () => { for (let i = 0; i < 300; i++) await Promise.resolve(); await new Promise((r) => setImmediate(r)); };
let ticks = [];
const cx = { spawn: (f) => void f(cx), sleep: () => new Promise((r) => ticks.push(r)) };
const tick = async () => { const due = ticks; ticks = []; due.forEach((r) => r()); await settle(); };
const ok = (stdout) => ({ code: 0, stdout, stderr: "" });
const url = (n, repo = "shop") => `https://github.com/o/${repo}/pull/${n}`;
const node = (n) => ({
  number: n, title: `PR ${n}`, url: url(n), isDraft: true, createdAt: "2026-12-01T10:00:00Z", additions: 1, deletions: 1, reviewDecision: null, headRefName: `b${n}`, mergeable: "MERGEABLE", author: { login: "ann" },
  assignees: { nodes: [] }, labels: { nodes: [] }, reviewRequests: { nodes: [] }, latestReviews: { nodes: [] }, commits: { nodes: [] }, reviewThreads: { nodes: [] },
});
let answer = async () => [node(7)];
state.exec = async (cmd, args) => {
  const line = [cmd, ...args].join(" ");
  if (line.includes("rev-parse")) return ok("/code/shop/.git\n/code/shop\n");
  if (line.includes("repo view")) return ok("o/shop\n");
  if (!line.includes("q=")) return ok("[]");
  const nodes = line.includes("involves") || line.includes("review-requested") ? [] : await answer(line);
  return nodes ? ok(JSON.stringify({ data: { viewer: { login: "me" }, search: { issueCount: nodes.length, pageInfo: { hasNextPage: false, endCursor: null }, nodes } } })) : { code: 1, stdout: "", stderr: "HTTP 502" };
};

const list = await load(1);
const dialog = await load(2);
writeStore({ name: "panel", value: "github" });

test("before any list a later build's dialog says it loads, and a failed one says so", async () => {
  assert.deepEqual([dialog.readGithubDetails(url(7)), dialog.readGithubDetailsStatus(url(7)).status], [null, "loading"]);
  answer = async () => null;
  list.startGithubWatch({ cx });
  for (let i = 0; i < 3; i++) { await settle(); await tick(); }
  const { status, message } = dialog.readGithubDetailsStatus(url(7));
  assert.equal(status, "error");
  assert.match(message, /502/);
  answer = async () => [node(7)];
  dialog.refreshGithub();
  for (let i = 0; i < 3; i++) { await settle(); await tick(); }
  assert.equal(dialog.readGithubDetailsStatus(url(7)).status, "ready", "Try again, pressed in the other build");
});

test("a dialog of a later build has the PR the list on screen shows, and opens with it", () => {
  assert.notEqual(list.readGithubDetails, dialog.readGithubDetails, "two builds");
  const row = list.readGithub().groups.flatMap((g) => g.rows).find((r) => r.number === 7);
  assert.equal(row?.author, "ann");
  const details = dialog.readGithubDetails(row.id);
  assert.equal(details?.row.author, "ann");
  assert.ok(details.status.length > 3 && details.typeLabel, "its rows and type");
  openGithubDetails({ pr: row.pr });
  const { props } = state.overlays.at(-1);
  assert.deepEqual([props.details.row.id, props.details.typeLabel, JSON.parse(JSON.stringify(props.details)).status.length], [row.id, details.typeLabel, details.status.length]);
});

test("an open dialog keeps its PR while another search loads, and after another repo shows", async () => {
  answer = () => new Promise(() => {});
  list.pickGithubScope("mine");
  await settle();
  assert.equal(list.readGithub().status, "loading");
  assert.equal(dialog.readGithubDetails(url(7))?.row.author, "ann");
  list.pickGithubScope("all");
  await settle();
  assert.equal(dialog.readGithubDetails(url(7))?.row.author, "ann");
});

test("a PR that a whole new list lacks is gone, though an older list had it", async () => {
  // The hanging load of another search does not hold this one back.
  answer = async () => [node(8)];
  list.refreshGithub();
  for (let i = 0; i < 3; i++) { await settle(); await tick(); }
  assert.deepEqual([dialog.readGithubDetails(url(7)), dialog.readGithubDetailsStatus(url(7)).status], [null, "gone"]);
  assert.equal(dialog.readGithubDetails(url(8))?.row.number, 8);
});

test("no copy keeps the lists loading: the dialog does", async () => {
  delete globalThis.gh44DeskShared;
  const alone = await load(3);
  assert.equal(alone.readGithubDetailsStatus(url(8)).status, "loading");
  alone.ensureGithubWatch({ cx });
  for (let i = 0; i < 3; i++) { await settle(); await tick(); }
  assert.equal(alone.readGithubDetails(url(8))?.row.number, 8);
});
