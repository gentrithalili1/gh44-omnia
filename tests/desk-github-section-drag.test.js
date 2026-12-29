// The section drag and ⌥↑ ⌥↓ of Omnia Desk's GitHub tab (gh44-desk model/githubSectionDrag.js, parts/githubSectionDrag.js).
import { test } from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { getSectionDrop, getSectionStep, getStopSection } from "../gh44-omnia/mods/gh44-desk/model/githubSectionDrag.js";

/** @param {string} id @param {number} count */
const section = (id, count) => [
  { kind: "group", key: `group:${id}`, group: { id } },
  ...Array.from({ length: count }, (_, i) => ({ kind: "pr", key: `pr:${id}${i}`, row: { id: `${id}${i}`, group: id } })),
];
const stops = /** @type {any} */ ([...section("needs", 3), ...section("team", 0), ...section("rest", 1)]);

test("a head and its rows are one section", () => {
  assert.deepEqual(stops.map(getStopSection), ["needs", "needs", "needs", "needs", "team", "rest", "rest"]);
});

test("the upper half of a section lands before it, the lower half after it", () => {
  assert.deepEqual(getSectionDrop({ stops, id: "rest", over: "pr:needs0", part: 0.9 }), { over: "needs", edge: "before", lineId: "needs" });
  assert.deepEqual(getSectionDrop({ stops, id: "rest", over: "pr:needs1", part: 0.1 }), { over: "needs", edge: "after", lineId: "team" });
  assert.deepEqual(getSectionDrop({ stops, id: "needs", over: "group:team", part: 0.6 }), { over: "team", edge: "after", lineId: "rest" });
});

test("under the last section the line has no head to be over", () => {
  assert.deepEqual(getSectionDrop({ stops, id: "needs", over: "pr:rest0", part: 1 }), { over: "rest", edge: "after", lineId: null });
});

test("where it is already, over itself or with a section gone, nothing moves", () => {
  assert.equal(getSectionDrop({ stops, id: "team", over: "group:team", part: 0.2 }), null);
  assert.equal(getSectionDrop({ stops, id: "team", over: "pr:needs2", part: 0.9 }), null);
  assert.equal(getSectionDrop({ stops, id: "team", over: "group:rest", part: 0.1 }), null);
  assert.equal(getSectionDrop({ stops, id: "draft", over: "group:rest", part: 0.1 }), null);
  assert.equal(getSectionDrop({ stops, id: "rest", over: "pr:gone", part: 0.1 }), null);
});

test("a key moves a section past the one next to it, and stops at the ends", () => {
  assert.deepEqual(getSectionStep({ stops, id: "team", step: -1 }), { over: "needs", edge: "before" });
  assert.deepEqual(getSectionStep({ stops, id: "team", step: 1 }), { over: "rest", edge: "after" });
  assert.equal(getSectionStep({ stops, id: "needs", step: -1 }), null);
  assert.equal(getSectionStep({ stops, id: "rest", step: 1 }), null);
  assert.equal(getSectionStep({ stops, id: "draft", step: 1 }), null);
});

// ── The pointer (parts/githubSectionDrag.js), with elements that keep their handlers ──

/** @type {any[]} */
const moves = [];
/** @type {any} */ (globalThis).__sectionMoves = moves;
const FAKES = {
  herdr: "export const settings = () => ({ zoom: 1 });",
  "gpui-kit": "export const div = () => new Proxy({}, { get: (_t, name, self) => () => self });",
  "../io/github.js": "export const moveGithubSection = (m) => globalThis.__sectionMoves.push(m);",
};
registerHooks({ resolve: (s, c, next) => (FAKES[s] ? { url: `data:text/javascript,${encodeURIComponent(FAKES[s])}`, shortCircuit: true } : next(s, c)) });
const { cancelSectionDrag, emptySectionDrag, isSectionDragClick, sectionDropLine, sectionGrip, sectionTarget, withListDrag } = await import("../gh44-omnia/mods/gh44-desk/parts/githubSectionDrag.js");

const makeEl = () => {
  /** @type {Record<string, any>} */
  const on = {};
  /** @type {any} */
  const el = { on, opacity: (/** @type {number} */ n) => { on.dim = n; return el; }, cursor_grabbing: () => el };
  for (const name of ["on_mouse_down", "on_window_mouse_up"]) el[name] = (/** @type {string} */ _b, /** @type {any} */ f) => { on[name] = f; return el; };
  for (const name of ["on_mouse_move", "on_window_mouse_move"]) el[name] = (/** @type {any} */ f) => { on[name] = f; return el; };
  return el;
};
const LIST = { width: 300, height: 400 };
const makePanel = () => {
  moves.length = 0;
  /** @type {any} */
  const gh = { sectionDrag: emptySectionDrag(), scroll: { scroll_to_item() {} } };
  const cx = { notify() {}, spawn() {} };
  const ui = { c: { focus: "focus" } };
  const list = withListDrag(makeEl(), { gh, stops, offset: 0 });
  return {
    gh, ui,
    press: (/** @type {string} */ id) => sectionGrip(makeEl(), { gh, id: /** @type {any} */ (id) }).on.on_mouse_down({ position: { x: 10, y: 10 } }),
    move: (/** @type {number} */ y, button = "left") => list.on.on_window_mouse_move({ pressed_button: button, position: { x: 10, y }, local_position: { x: 10, y }, bounds: LIST }, cx),
    over: (/** @type {string} */ key, /** @type {number} */ part) => sectionTarget(makeEl(), { gh, stop: stops.find((/** @type {any} */ s) => s.key === key) }).on.on_mouse_move?.({ local_position: { x: 1, y: part * 50 }, bounds: { height: 50 } }, cx),
    up: () => list.on.on_window_mouse_up({}, cx),
  };
};

test("a drag past the threshold moves the section, and its release folds nothing", () => {
  const p = makePanel();
  p.press("rest");
  p.move(60);
  p.over("group:needs", 0.1);
  assert.equal(sectionDropLine({ gh: p.gh, ui: /** @type {any} */ (p.ui), id: "needs" }).length, 1);
  assert.equal(sectionDropLine({ gh: p.gh, ui: /** @type {any} */ (p.ui), id: "team" }).length, 0);
  p.up();
  assert.deepEqual(moves, [{ id: "rest", over: "needs", edge: "before" }]);
  assert.equal(isSectionDragClick(p.gh), true);
});

test("a press that hardly moves is a click", () => {
  const p = makePanel();
  p.press("rest");
  p.move(12);
  p.up();
  assert.deepEqual(moves, []);
  assert.equal(isSectionDragClick(p.gh), false);
});

test("Escape, a release off the list and one outside the window leave the order", () => {
  for (const end of [(/** @type {any} */ p) => cancelSectionDrag(p.gh), (/** @type {any} */ p) => p.move(900), (/** @type {any} */ p) => p.move(60, "none")]) {
    const p = makePanel();
    p.press("rest");
    p.move(60);
    p.over("group:needs", 0.1);
    end(p);
    p.up();
    assert.deepEqual(moves, []);
  }
});

test("only the dragged section is dim, and only while it is dragged", () => {
  const p = makePanel();
  const dimOf = (/** @type {string} */ key) => sectionTarget(makeEl(), { gh: p.gh, stop: stops.find((/** @type {any} */ s) => s.key === key) }).on.dim;
  assert.equal(dimOf("pr:needs0"), undefined);
  p.press("needs");
  p.move(60);
  assert.deepEqual([dimOf("group:needs"), dimOf("pr:needs0"), dimOf("group:team")].map(Boolean), [true, true, false]);
});
