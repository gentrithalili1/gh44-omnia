import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { registerHooks } from "node:module";

// Where the PR details' keyboard goes once the button it was on is gone (parts/githubDetails.js).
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
const { getFocusToKeep } = await import("../gh44-omnia/mods/gh44-desk/parts/githubDetails.js");

const NAMES = ["main", "close", "retry", "skill", "github", "root"];
// A dialog, and a draw of it: what is asked for gets the keyboard, as the timer after the draw does.
const openDialog = () => {
  let focused = "main";
  const holders = Object.fromEntries(NAMES.map((name) => [name, { is_focused: () => focused === name }]));
  const dlg = /** @type {any} */ ({ handles: holders, root: holders.root, picker: { open: null }, at: null, isWaiting: false });
  const draw = ({ stops, isLoading = false }) => {
    focused = getFocusToKeep({ dlg, stops, isLoading }) ?? focused;
    return focused;
  };
  return { dlg, draw, press: (name) => { focused = name; } };
};
const FAILED = ["main", "close", "retry"];
const LOADING = ["main", "close"];
const LOADED = ["main", "close", "skill", "github"];

test("Try again goes as it loads: the dialog holds the keyboard, then the main button", () => {
  const { draw, press } = openDialog();
  draw({ stops: FAILED });
  press("retry");
  assert.equal(draw({ stops: FAILED }), "retry");
  assert.equal(draw({ stops: LOADING, isLoading: true }), "root");
  assert.equal(draw({ stops: LOADING, isLoading: true }), "root", "through every draw of the load");
  assert.equal(draw({ stops: LOADED }), "main");
});

test("failed again: Try again has it back, for the next try too", () => {
  const { draw, press } = openDialog();
  press("retry");
  draw({ stops: FAILED });
  for (let i = 0; i < 2; i++) {
    assert.equal(draw({ stops: LOADING, isLoading: true }), "root");
    assert.equal(draw({ stops: FAILED }), "retry");
    draw({ stops: FAILED });
  }
});

test("a stop picked with tab while it loads keeps it; so does an open skill menu", () => {
  const { dlg, draw, press } = openDialog();
  press("retry");
  draw({ stops: FAILED });
  draw({ stops: LOADING, isLoading: true });
  press("close");
  draw({ stops: LOADING, isLoading: true });
  assert.equal(draw({ stops: LOADED }), "close");
  press("github");
  draw({ stops: LOADED });
  dlg.picker.open = {};
  press("menu");
  assert.equal(draw({ stops: LOADING }), "menu");
});

test("a click on empty space leaves the keyboard there", () => {
  const { draw, press } = openDialog();
  draw({ stops: LOADED });
  press("root");
  assert.equal(draw({ stops: LOADED }), "root");
});
