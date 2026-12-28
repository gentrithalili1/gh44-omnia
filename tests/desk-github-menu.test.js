import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import { registerHooks } from "node:module";

// A row's ▾ menu, over demo mode's PRs.
const state = { shared: {}, calls: [], runs: [], overlays: [], files: new Map(), exec: async () => ({ code: 0, stdout: "", stderr: "" }), spaces: [] };
globalThis.__herdr = state;
const HERDR = `const h = globalThis.__herdr;
export const shared = (k) => h.shared[k]; export const setShared = (k, v) => { h.shared[k] = v; };
export const spaces = () => h.spaces; export const panes = () => []; export const terminals = () => []; export const agents = () => [];
export const checking = () => false; export const appHome = () => "/app"; export const settings = () => ({}); export const layout = () => null;
export const exec = (cmd, args, options) => { h.calls.push([cmd, args]); return h.exec(cmd, args, options); };
export const run = (...a) => { h.runs.push(a); }; export const readTextFile = async (p) => h.files.get(p) ?? null;
export const writeTextFile = async (p, text, before) => { if ((h.files.get(p) ?? null) !== before) throw new Error("stale"); h.files.set(p, text); };
export const theme = () => ({}); export const props = () => ({}); export const home = () => "/h"; export const keys = () => []; export const layoutOptions = () => ({});
export const nextCommand = () => null; export const updates = () => null; export const focused = () => null; export const notify = () => {}; export const openOverlay = (o) => { h.overlays.push(o); return "o1"; };
export const closeOverlay = () => {}; export const pickFiles = async () => null; export const pickFolder = async () => null; export const hc = async () => ({ code: 0, stdout: "", stderr: "" });`;
registerHooks({ resolve: (s, c, next) => (s === "herdr" ? { url: `data:text/javascript,${encodeURIComponent(HERDR)}`, shortCircuit: true } : next(s, c)) });
const github = await import("../gh44-omnia/mods/gh44-desk/io/github.js");
const { getGithubMenu } = await import("../gh44-omnia/mods/gh44-desk/model/githubMenu.js");
const { readStore, writeStore } = await import("../gh44-omnia/mods/gh44-desk/io/shared.js");

writeStore({ name: "demo", value: true });
const rows = () => github.readGithub().groups.flatMap((g) => g.rows);
const byType = (typeId, isWithAgent = false) => rows().find((r) => r.typeId === typeId && Boolean(r.agent) === isWithAgent);
const ids = (sections) => Object.fromEntries(sections.map((s) => [s.id, s.items.map((i) => i.id)]));
const copied = [];
const cx = { spawn: (f) => void f(cx), sleep: async () => {}, write_to_clipboard: (t) => copied.push(t), open_url: () => { throw new Error("demo opens nothing"); } };
const LINKS = ["open", "copyId", "copyLink", "copyBranch"];

test("the skills that fit come first with the picked one on top, then the others, links and copies, Details", () => {
  const review = byType("othersPullRequest");
  const menu = ids(github.readGithubMenu(review.id).sections);
  assert.deepEqual(Object.keys(menu), ["fits", "other", "links", "more"]);
  assert.deepEqual(menu.fits, ["skill:gh44-code-review"]);
  assert.ok(menu.other.includes("skill:gh44-debug") && !menu.other.includes("skill:gh44-address-review"), "no skill for my own PRs");
  assert.deepEqual([menu.links, menu.more], [LINKS, ["details"]]);
  github.setGithubChoice({ typeId: "othersPullRequest", choice: "security-review" });
  assert.deepEqual(ids(github.readGithubMenu(review.id).sections).fits, ["skill:security-review", "skill:gh44-code-review"]);

  const mine = ids(github.readGithubMenu(byType("myConflicts").id).sections);
  assert.deepEqual(mine.fits, ["skill:gh44-resolve-conflicts", "skill:gh44-address-review"]);
  assert.ok(!mine.other.includes("skill:gh44-code-review"));
  assert.ok(ids(github.readGithubMenu(byType("othersReadyToApprove").id).sections).fits.length > 0, "a type that only opens has skills too");
});

test("an agent on the PR comes first; a start under way turns the skills off; one not installed is left out", () => {
  const busy = rows().find((r) => r.agent);
  assert.deepEqual(github.readGithubMenu(busy.id).sections[0].items[0].id, "agent");
  const row = byType("myConflicts");
  const all = getGithubMenu({ reviewSkills: ["gh44-code-review"], row, choice: "gone", skills: [{ name: "gh44-address-review" }, { name: "x", description: "Does x" }], isStarting: true });
  assert.deepEqual(ids(all).fits, ["skill:gh44-address-review"]);
  assert.ok(all.every((s) => s.items.every((i) => i.isDisabled === i.id.startsWith("skill:"))));
  assert.equal(getGithubMenu({ reviewSkills: ["gh44-code-review"], row, choice: "a", skills: [{ name: "a", description: "Does a" }], isStarting: false })[0].items[0].tip, "Does a");
  assert.deepEqual(ids(getGithubMenu({ reviewSkills: ["gh44-code-review"], row, choice: "a", skills: null, isStarting: false })).other, undefined, "not listed yet");
  assert.equal(github.readGithubMenu("https://github.com/o/r/pull/1"), null);
});

test("every item's icon is one of Desk's", () => {
  const icons = readdirSync(new URL("../gh44-omnia/mods/gh44-desk/ui/icons", import.meta.url));
  for (const r of rows()) for (const s of github.readGithubMenu(r.id).sections) for (const i of s.items) assert.ok(icons.includes(`${i.icon}.svg`), i.icon);
});

test("an item copies, opens the details or starts the skill picked", () => {
  const row = byType("myConflicts");
  for (const item of ["copyId", "copyLink", "copyBranch"]) github.runGithubMenuItem({ id: row.id, item, cx });
  assert.deepEqual(copied, [`#${row.number}`, row.url, row.pr.branch]);
  github.runGithubMenuItem({ id: row.id, item: "details", cx });
  assert.equal(state.overlays.at(-1).props.pr.id, row.id);
  github.runGithubMenuItem({ id: row.id, item: "open", cx });
  github.runGithubMenuItem({ id: row.id, item: "skill:gh44-debug", cx });
  assert.equal(readStore("nwDemo").length, 1);
  assert.match(JSON.stringify(readStore("nwDemo")[0]), /#1277 debug/);
  assert.ok(rows().find((r) => r.id === row.id).agent, "Agents on it");
  assert.throws(() => github.runGithubMenuItem({ id: row.id, item: "nope", cx }), /unknown PR menu item/);
});
