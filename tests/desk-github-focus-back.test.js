import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { registerHooks } from "node:module";

// Who gets the keyboard when Herdr sends the GitHub panel its "focus" (parts/github.js handleFocus).
// Drawing is not under test: every name Desk imports from Herdr does nothing here.
const DESK = new URL("../gh44-omnia/mods/gh44-desk/", import.meta.url);
const sources = readdirSync(DESK, { recursive: true, encoding: "utf8" }).filter((f) => f.endsWith(".js")).map((f) => readFileSync(new URL(f, DESK), "utf8"));
/** @param {string} from */
const stub = (from) => {
  const names = sources.flatMap((s) => [...s.matchAll(new RegExp(`import \\{([^}]*)\\} from "${from}"`, "g"))].flatMap((m) => m[1].split(",")));
  return [...new Set(names.map((n) => n.trim().split(" as ")[0]).filter(Boolean))].map((n) => `export const ${n} = function () {};`).join("\n");
};
const STUBS = Object.fromEntries(["herdr", "gpui-kit", "gpui-base"].map((from) => [from, stub(from)]));
registerHooks({ resolve: (s, c, next) => (STUBS[s] ? { url: `data:text/javascript,${encodeURIComponent(STUBS[s])}`, shortCircuit: true } : next(s, c)) });
const { handleFocus } = await import("../gh44-omnia/mods/gh44-desk/parts/github.js");

/** @param {any} menu */
const focusedWith = (menu) => {
  const got = [];
  const holder = (/** @type {string} */ name) => ({ focus: () => got.push(name), value: () => "" });
  handleFocus({ view: { github: { menu, handle: holder("panel"), menuHandle: holder("menu"), menuSearch: holder("search"), name: holder("name") } }, cx: { notify() {} } });
  return got;
};

test("with no menu open the panel takes the keyboard", () => {
  assert.deepEqual(focusedWith(null), ["panel"]);
});

test("an open menu keeps it: a row's menu would lose its keys to the terminal", () => {
  assert.deepEqual(focusedWith({ kind: "row", row: { id: "x", group: "needs" }, isNaming: false, renaming: null }), ["menu"]);
});

test("a set's name field keeps it", () => {
  assert.deepEqual(focusedWith({ kind: "filters", field: null, isNaming: true, renaming: null }), ["name"]);
  assert.deepEqual(focusedWith({ kind: "scope", field: null, isNaming: false, renaming: { value: "set:1", error: null } }), ["name"]);
});
