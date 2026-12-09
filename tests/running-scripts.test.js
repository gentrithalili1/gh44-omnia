import { test } from "node:test";
import { spawnSync } from "node:child_process";
import assert from "node:assert/strict";
import {
  getPackageDirs, parsePackage, getPackageManager, getScriptCommand, getScriptShellCommand, getScriptList, addRecent, isScriptTitle, shellQuote,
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

test("a script name or shell path sh would split is quoted", () => {
  assert.equal(getScriptCommand({ manager: "npm", name: "a&b" }), "npm run 'a&b'");
  assert.equal(getScriptCommand({ manager: "npm", name: "test (ci)" }), "npm run 'test (ci)'");
  assert.equal(getScriptCommand({ manager: "npm", name: "it's" }), "npm run 'it'\\''s'");
  assert.equal(getScriptShellCommand({ command: "npm run dev", shell: "/bin/zsh" }), "npm run dev; exec /bin/zsh -l");
  assert.equal(getScriptShellCommand({ command: "npm run dev", shell: "/My Apps/zsh" }), "npm run dev; exec '/My Apps/zsh' -l");
});

test("sh reads a quoted script name back as one word", () => {
  for (const name of ["a&b", "test (ci)", "it's", "$(touch x)", "a b"]) {
    const r = spawnSync("sh", ["-c", `printf '%s\\n' ${shellQuote(name)}`], { encoding: "utf8" });
    assert.equal(r.stdout, `${name}\n`, name);
  }
});
