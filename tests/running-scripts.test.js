import { test } from "node:test";
import assert from "node:assert/strict";
import {
  getPackageDirs, parsePackage, getPackageManager, getScriptCommand, getScriptList, addRecent, isScriptTitle,
} from "../gh44-omnia/mods/gh44-running/scripts.js";

test("package folders go from the focused folder up to the space's folder", () => {
  assert.deepEqual(getPackageDirs({ cwd: "/r/apps/web/src", root: "/r" }), ["/r/apps/web/src", "/r/apps/web", "/r/apps", "/r"]);
  assert.deepEqual(getPackageDirs({ cwd: "/r/", root: "/r" }), ["/r"]);
});

test("a focused folder outside the space's folder walks up on its own; nothing focused uses the space's folder", () => {
  assert.deepEqual(getPackageDirs({ cwd: "/a/b", root: "/r" }), ["/a/b", "/a"]);
  assert.deepEqual(getPackageDirs({ cwd: null, root: "/r" }), ["/r"]);
  assert.deepEqual(getPackageDirs({ cwd: null, root: null }), []);
});

test("a package.json gives its scripts in order, its name and the manager it declares", () => {
  const pkg = parsePackage(JSON.stringify({ name: "web", packageManager: "pnpm@10.1.0", scripts: { dev: "vite", build: "vite build", bad: 3 } }));
  assert.deepEqual(pkg, { name: "web", manager: "pnpm", scripts: [{ name: "dev", command: "vite" }, { name: "build", command: "vite build" }] });
  assert.equal(parsePackage("{ nope"), null);
  assert.deepEqual(parsePackage("{}"), { name: null, manager: null, scripts: [] });
});

test("the manager: declared first, then the nearest lockfile, else npm", () => {
  assert.equal(getPackageManager({ declared: [null, "yarn"], files: [["pnpm-lock.yaml"]] }), "yarn");
  assert.equal(getPackageManager({ declared: [null], files: [["package.json"], ["bun.lockb"]] }), "bun");
  assert.equal(getPackageManager({ declared: [], files: [] }), "npm");
  assert.equal(getScriptCommand({ manager: "pnpm", name: "apps:start" }), "pnpm run apps:start");
});

test("recent scripts come first; a filter matches names and commands", () => {
  const scripts = [{ name: "dev", command: "vite" }, { name: "build", command: "vite build" }, { name: "lint", command: "oxlint" }];
  assert.deepEqual(getScriptList({ scripts, recent: ["lint", "gone"], filter: "" }), { recent: [scripts[2]], rest: [scripts[0], scripts[1]] });
  assert.deepEqual(getScriptList({ scripts, recent: ["lint"], filter: "VITE" }), { recent: [], rest: [scripts[0], scripts[1]] });
  assert.deepEqual(addRecent({ recent: ["a", "b", "c", "d", "e"], name: "c" }), ["c", "a", "b", "d", "e"]);
});

test("a terminal runs a script when its title reads like its command or its name", () => {
  assert.equal(isScriptTitle({ title: "pnpm apps:start", name: "apps:start" }), true);
  assert.equal(isScriptTitle({ title: "npm run dev", name: "dev" }), true);
  assert.equal(isScriptTitle({ title: "dev", name: "dev" }), true);
  assert.equal(isScriptTitle({ title: "pnpm dev:web", name: "dev" }), false);
  assert.equal(isScriptTitle({ title: "vite", name: "dev" }), false);
});
