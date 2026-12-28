// The GitHub panel tab as a person uses it (parts/github*.js): its keys, clicks and menus on the demo
// world, over a stand-in for GPUI that keeps every element's calls and handlers.
import { test } from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

/** @type {any} */
const state = { shared: {}, overlays: [], opened: [], focus: null };
globalThis.__herdr = state;
const HERDR = `const h = globalThis.__herdr; const none = () => null;
export const shared = (k) => h.shared[k]; export const setShared = (k, v) => { h.shared[k] = v; };
export const spaces = () => []; export const panes = () => []; export const terminals = () => []; export const agents = () => [];
export const checking = () => false; export const appHome = () => "/tmp"; export const home = () => "/tmp"; export const settings = () => ({ zoom: 1 }); export const layout = none;
export const exec = async () => { throw new Error("no program runs in demo mode"); }; export const hc = exec; export const run = () => {}; export const theme = () => ({}); export const props = () => ({});
export const readTextFile = async () => null; export const writeTextFile = async () => {}; export const keys = () => []; export const layoutOptions = () => ({}); export const nextCommand = none; export const updates = none; export const focused = none;
export const notify = () => {}; export const openOverlay = (o) => { h.overlays.push(o); return "o" + h.overlays.length; }; export const closeOverlay = () => {}; export const pickFiles = none; export const pickFolder = none;`;
// Every builder returns the element itself; children and handlers are kept for the test to find.
const GPUI = `const h = globalThis.__herdr;
const make = () => { const el = { kids: [], calls: {}, on: {} };
  const self = new Proxy(el, { get: (t, k) => {
    if (k in t || typeof k === "symbol" || k === "then") return t[k];
    return (...a) => {
      if (k === "when") { if (a[0]) return a[1](self) ?? self; return self; }
      if (k === "child" || k === "content" || k === "trigger") t.kids.push(a[0]); else if (k === "children") t.kids.push(...a[0]);
      else if (k === "on_action") t.on["action:" + a[0]] = a[1]; else if (k === "on_mouse_down") t.on.on_mouse_down = a[1];
      else if (k.startsWith("on_")) t.on[k] = a[0]; else t.calls[k] = a;
      return self; }; } }); return self; };
export const div = make; export const svg = make; export const image = make; export const v_flex = make; export const h_flex = make; export class View {}
export const Input = { new: (s) => make().input(s) }; export const Textarea = Input; export const HoverCard = { new: () => make() }; export const Popup = { new: (id, trigger) => make().id(id).child(trigger) };
export const InputState = { new: ({ value = "" } = {}) => { const on = {}; let v = value; const s = { value: () => v, on: (e, f) => { on[e] = f; }, fire: (e) => on[e]?.({}, h.cx),
  set_value: (n) => { v = n; }, focus: () => { const old = h.focus; h.focus = s; if (old !== s) { old?.fire?.("blur"); s.fire("focus"); } }, blur: () => {}, set_selected_range: (r) => { s.range = r; }, selected_range: () => s.range ?? { start: v.length, end: v.length } }; return s; } };
export const TextareaState = InputState; export const ScrollHandle = { new: () => ({ at: null, scroll_to_item(i) { this.at = i; }, offset: () => ({ x: 0, y: 0 }), content_size: () => ({ width: 0, height: 0 }), viewport_size: () => ({ width: 0, height: 0 }) }) };
export const h_resizable = make; export const canvas = make; export const img = make; export const TextView = { markdown: make, html: make };`;
/** @type {Record<string, string>} */
const FAKES = { herdr: HERDR, "gpui-kit": GPUI, "gpui-base": GPUI };
registerHooks({ resolve: (s, c, next) => (FAKES[s] ? { url: `data:text/javascript,${encodeURIComponent(FAKES[s])}`, shortCircuit: true } : next(s, c)) });

const part = await import("../gh44-omnia/mods/gh44-desk/parts/github.js");
const { makeUi, createPointer } = await import("../gh44-omnia/mods/gh44-desk/ui/kit.js");
const { readStore, writeStore } = await import("../gh44-omnia/mods/gh44-desk/io/shared.js");
const { getPanelTab } = await import("../gh44-omnia/mods/gh44-desk/model/panelTabs.js");
const { readGithub } = await import("../gh44-omnia/mods/gh44-desk/io/github.js");
const { getShownPeople } = await import("../gh44-omnia/mods/gh44-desk/io/githubAvatars.js");
const { NO_ASSIGNEE } = await import("../gh44-omnia/mods/gh44-desk/model/githubFilters.js");
const { askPictures, makeGithubMenu } = await import("../gh44-omnia/mods/gh44-desk/parts/githubMenus.js");

const makeHandle = () => {
  const handle = { focus: () => { const old = state.focus; state.focus = handle; if (old !== handle) old?.fire?.("blur"); }, is_focused: () => state.focus === handle };
  return handle;
};
const timers = /** @type {any[]} */ ([]);
state.cx = { focus_handle: makeHandle, bind_keys: (/** @type {any[]} */ keys) => { state.keys = keys; }, notify: () => {}, stop_propagation: () => { state.stopped = true; }, open_url: (/** @type {string} */ u) => state.opened.push(u), spawn: () => {}, timer: { after: (/** @type {number} */ _ms, /** @type {any} */ f) => timers.push(f) } };
const { cx } = state;
const settle = () => new Promise((r) => setImmediate(r));

const start = async () => {
  state.shared = {};
  state.overlays.length = 0;
  state.focus = null;
  writeStore({ name: "demo", value: true });
  await settle();
  const view = /** @type {any} */ ({ asyncCx: cx });
  part.init({ view, cx });
  const draw = () => part.render({ view, ui: makeUi({ pointer: createPointer() }), tab: /** @type {any} */ (getPanelTab("github")) });
  /** @param {any} el @returns {any[]} */
  const walk = (el) => (el && typeof el === "object" && el.kids ? [el, ...el.kids.flatMap(walk)] : typeof el === "string" ? [el] : []);
  const all = () => walk(draw());
  const byId = (/** @type {string} */ id) => all().find((el) => el.calls?.id?.[0] === id);
  const text = (/** @type {any} */ el) => walk(el).filter((x) => typeof x === "string").join(" ");
  const click = async (/** @type {any} */ el) => {
    state.stopped = false;
    el.on.on_click({}, cx);
    await settle();
    return state.stopped;
  };
  const press = async (/** @type {string} */ key, /** @type {any} */ rest = {}) => {
    state.stopped = false;
    draw().on.on_key_down({ key, keystroke: key, modifiers: {}, ...rest }, cx);
    await settle();
    return state.stopped;
  };
  const act = async (/** @type {any} */ el, /** @type {string} */ name) => {
    el.on[`action:${name}`]({}, cx);
    await settle();
  };
  const type = async (/** @type {any} */ input, /** @type {string} */ value) => {
    input.set_value(value);
    input.fire("change");
    await settle();
  };
  view.github.handle.focus();
  const rowsShown = () => all().filter((el) => /^gh-pr-[^]*\/pull\/\d+$/.test(el.calls?.id?.[0] ?? "")).map((el) => Number(el.calls.id[0].split("/").pop()));
  return { gh: view.github, all, byId, text, click, press, act, type, draw, rowsShown };
};
const rowId = (/** @type {number} */ n) => `gh-pr-https://github.com/orbit-labs/storefront/pull/${n}`;
const actId = (/** @type {number} */ n) => rowId(n).replace("gh-pr-", "gh-act-");

test("a click on a row opens its details; its button runs the action and stops there", async () => {
  const t = await start();
  await t.click(t.byId(rowId(1277)));
  assert.equal(state.overlays.length, 1);
  assert.equal(state.overlays[0].props.pr.number, 1277);
  assert.equal(await t.click(t.byId(actId(1277))), true, "the row under it never hears the click");
  assert.equal(state.overlays.length, 1);
  assert.equal(readStore("nwDemo").length, 1, "the skill started");
  assert.match(t.text(t.byId(actId(1277))), /Go to agent/);
});

test("the details dialog closed: the keyboard is back on its PR's row; an old ask and another PR's move nothing", async () => {
  const t = await start();
  await t.press("j");
  await t.press("j");
  await t.press("space");
  const pr = state.overlays.at(-1).props.pr;
  const elsewhere = makeHandle();
  /** @param {{ at: number, id: string }} ask */
  const close = (ask) => {
    elsewhere.focus();
    writeStore({ name: "githubFocusAsk", value: ask });
    timers.length = 0;
    t.draw();
    for (const f of timers.splice(0)) f(cx);
    return state.focus !== elsewhere;
  };
  assert.equal(close({ at: Date.now(), id: "another" }), false);
  assert.equal(close({ at: Date.now() - 60_000, id: pr.id }), false);
  assert.equal(close({ at: Date.now() + 1, id: pr.id }), true);
  assert.equal(t.gh.at, `pr:${pr.id}`);
  const before = t.gh.at;
  await t.press("j");
  assert.notEqual(t.gh.at, before);
});

test("keys: ↓ j ↑ k move, space opens details, ↵ runs, a head folds, a chord and an unknown key pass", async () => {
  const t = await start();
  assert.equal(await t.press("down"), true);
  assert.match(t.gh.at, /1277$/);
  await t.press("j");
  assert.match(t.gh.at, /1281$/);
  await t.press("k");
  await t.press("space");
  assert.equal(state.overlays.at(-1).props.pr.number, 1277);
  await t.press("enter");
  assert.equal(readStore("nwDemo").length, 1);
  await t.press("up");
  const before = t.rowsShown().length;
  t.gh.at = "group:needs";
  t.gh.handles["head:needs"].focus();
  await t.press("enter");
  assert.ok(t.rowsShown().length < before);
  assert.equal(await t.press("x"), false);
  assert.equal(await t.press("j", { modifiers: { platform: true } }), false);
  await t.press("o");
  assert.deepEqual(state.opened, [], "a demo PR has no page");
});

test("/ goes to the search on any keyboard; typed keys stay text; esc clears, then gives the list the keyboard", async () => {
  const t = await start();
  assert.equal(await t.press("7", { key_char: "/", modifiers: { shift: true } }), true);
  assert.equal(state.focus, t.gh.search);
  assert.equal(await t.press("j"), false, "typing");
  assert.equal(t.gh.at, null);
  await t.type(t.gh.search, "cart");
  assert.deepEqual(t.rowsShown().sort(), [1279, 1281]);
  await t.act(t.byId("gh-search"), "gh-search-list");
  assert.equal(state.focus, t.gh.handles["rows:needs"]);
  assert.match(t.gh.at, /^pr:/);
  await t.act(t.draw(), "gh-escape");
  assert.equal(t.gh.search.value(), "");
  assert.ok(t.rowsShown().length > 2);
  t.gh.search.focus();
  // A window in the background gets no focus events.
  t.gh.isSearchFocused = false;
  assert.equal(await t.press("space"), false, "a space in the search is text, a row lit or not");
  await t.act(t.byId("gh-search"), "gh-search-escape");
  assert.equal(state.focus, t.gh.handle);
});

test("Filters: a section opens with its search, boxes stay open, the set is named and saved, Clear closes", async () => {
  const t = await start();
  await t.click(t.byId("gh-filters"));
  assert.equal(state.focus, t.gh.menuHandle);
  await t.click(t.byId("gh-menu-filters-labels"));
  assert.equal(state.focus, t.gh.menuSearch, "nine labels: the search has the keyboard");
  await t.type(t.gh.menuSearch, "cart");
  await t.act(t.byId("gh-menu-filters"), "nw-menu-pick");
  assert.deepEqual(readStore("githubFilters")["orbit-labs/storefront"].labels, ["cart"]);
  assert.ok(t.byId("gh-menu-filters"), "still open for the next");
  await t.click(t.byId("gh-menu-filters-do-name"));
  assert.equal(state.focus, t.gh.name);
  await t.act(t.byId("gh-menu-filters"), "nw-menu-pick");
  assert.ok(t.byId("gh-menu-filters"), "no name, no set");
  await t.type(t.gh.name, "Cart work");
  await t.act(t.byId("gh-menu-filters"), "nw-menu-pick");
  assert.equal(t.byId("gh-menu-filters"), undefined);
  assert.equal(state.focus, t.gh.handles.filters);
  assert.match(t.text(t.byId("gh-scope")), /Cart work/);
  await t.click(t.byId("gh-filters"));
  await t.click(t.byId("gh-menu-filters-do-clear"));
  assert.equal(t.byId("gh-chip-labels"), undefined);
});

test("the scope menu picks a scope, a saved set, and deletes one without picking it", async () => {
  const t = await start();
  await t.click(t.byId("gh-scope"));
  await t.click(t.byId("gh-menu-scope-row-1"));
  assert.match(t.text(t.byId("gh-scope")), /Authored by me/);
  await t.click(t.byId("gh-scope"));
  await t.click(t.byId("gh-menu-scope-row-5"));
  assert.match(t.text(t.byId("gh-scope")), /Team reviews/);
  await t.click(t.byId("gh-scope"));
  assert.equal(await t.click(t.byId("gh-menu-scope-row-5-remove")), true);
  assert.equal(t.byId("gh-menu-scope-row-5"), undefined);
  assert.ok(t.byId("gh-menu-scope"));
});

test("a chip opens its options and stays while they are open; its × turns the filter off; a press beside a menu does not reopen it", async () => {
  const t = await start();
  writeStore({ name: "githubFilters", value: { "orbit-labs/storefront": { authors: ["mara-k", "theo-r"], checks: "failing" } } });
  await settle();
  await t.click(t.byId("gh-chip-authors"));
  const picked = () => t.all().filter((el) => /^gh-menu-chip-row-\d+$/.test(el.calls?.id?.[0] ?? "") && /mara-k|theo-r/.test(t.text(el)));
  await t.click(picked()[0]);
  assert.ok(t.byId("gh-menu-chip"));
  await t.click(picked()[1]);
  assert.ok(t.byId("gh-menu-chip"), "nothing picked: still open for the next");
  assert.match(t.text(t.byId("gh-chip-authors")), /Any/);
  await t.act(t.byId("gh-menu-chip"), "nw-menu-close");
  assert.equal(t.byId("gh-chip-authors"), undefined);
  assert.equal(state.focus, t.gh.handles.filters);
  await t.click(t.byId("gh-chip-checks"));
  t.byId("gh-menu-chip").on.on_mouse_down_out({}, cx);
  await t.click(t.byId("gh-chip-checks"));
  assert.equal(t.byId("gh-menu-chip"), undefined);
  await t.click(t.byId("gh-chip-checks-clear"));
  assert.equal(t.byId("gh-chip-checks"), undefined);
});

test("a list of several says how many are picked; Tab goes to its Clear, which empties it and leaves the menu open", async () => {
  const t = await start();
  writeStore({ name: "githubFilters", value: { "orbit-labs/storefront": { labels: ["cart", "checkout"], authors: ["mara-k"] } } });
  await settle();
  const labels = () => readStore("githubFilters")["orbit-labs/storefront"].labels ?? [];
  await t.click(t.byId("gh-chip-labels"));
  assert.match(t.text(t.byId("gh-menu-chip")), /2 picked/);
  await t.act(t.byId("gh-menu-chip"), "nw-menu-tab");
  assert.equal(state.focus, t.gh.menuHandle, "off the search, so space presses too");
  await t.act(t.draw(), "gh-prev");
  assert.equal(state.focus, t.gh.menuSearch);
  assert.ok(t.byId("gh-menu-chip"));
  await t.act(t.byId("gh-menu-chip"), "nw-menu-tab");
  await t.act(t.byId("gh-menu-chip"), "nw-menu-pick");
  assert.deepEqual(labels(), []);
  assert.match(t.text(t.byId("gh-menu-chip")), /None picked/);
  await t.act(t.byId("gh-menu-chip"), "nw-menu-tab");
  assert.equal(t.byId("gh-menu-chip"), undefined, "nothing to clear: Tab leaves");
  await t.click(t.byId("gh-filters"));
  await t.click(t.byId("gh-menu-filters-authors"));
  assert.match(t.text(t.byId("gh-menu-filters-authors-body")), /1 picked/);
  await t.click(t.byId("gh-menu-filters-authors-clear"));
  assert.equal(t.byId("gh-chip-authors"), undefined);
  assert.ok(t.byId("gh-menu-filters-authors-body"));
});

test("the search's × is there with text, a Tab stop after the field; it empties the search and keeps the keyboard in it", async () => {
  const t = await start();
  assert.equal(t.byId("gh-search-clear"), undefined);
  await t.type(t.gh.search, "cart");
  t.gh.search.focus();
  await t.act(t.byId("gh-search"), "gh-search-next");
  assert.equal(state.focus, t.gh.handles["search-clear"]);
  t.byId("gh-search-clear").on.on_key_down({ key: "enter" }, cx);
  await settle();
  assert.equal(t.gh.search.value(), "");
  assert.equal(state.focus, t.gh.search);
  assert.equal(t.byId("gh-search-clear"), undefined);
});

test("Tab brings a chip into view", async () => {
  const t = await start();
  writeStore({ name: "githubFilters", value: { "orbit-labs/storefront": { authors: ["mara-k"], labels: ["cart"], sort: "small" } } });
  await settle();
  t.draw();
  t.gh.handles["clear:labels"].focus();
  await t.act(t.draw(), "gh-next");
  assert.equal(state.focus, t.gh.handles["chip:sort"]);
  assert.equal(t.gh.chipScroll.at, 2);
});

test("another repo: its own list, the search emptied; no match offers Clear filters", async () => {
  const t = await start();
  await t.type(t.gh.search, "zzz");
  assert.match(t.text(t.byId("gh-message")), /No match/);
  await t.click(t.byId("gh-message-act"));
  assert.ok(t.rowsShown().length > 0);
  await t.type(t.gh.search, "cart");
  await t.click(t.byId("gh-repo"));
  await t.click(t.byId("gh-menu-repo-row-2"));
  t.draw();
  while (timers.length) timers.shift()(cx);
  assert.equal(t.gh.search.value(), "");
  assert.match(t.text(t.byId("gh-message")), /No open pull requests/);
});

// Does a key binding's context hold for the focused element? stack: the key contexts around it, outside in.
/** @param {{ context: string, stack: string[] }} params */
const isBound = ({ context, stack }) => context.split(" && ").every((term) => {
  if (term.startsWith("!")) return !stack.includes(term.slice(1));
  const names = term.split(" > ");
  return stack.some((_, i) => names.every((name, n) => stack[i + n] === name));
});

test("a text field of the tab, or of any select menu, takes every typed key; space still picks on a list", async () => {
  await start();
  const FIELDS = [["DeskGithub", "DeskSelectMenu", "Input"], ["DeskGithub", "DeskGithubSearch", "Input"], ["DeskNw", "DeskSelectMenu", "Input"]];
  const actionsOf = (/** @type {string} */ key, /** @type {string[]} */ stack) => state.keys.filter((/** @type {any} */ k) => k.keystroke === key && isBound({ context: k.context, stack })).map((/** @type {any} */ k) => k.action);
  for (const stack of FIELDS) for (const key of ["space", "j", "k", "o", "/", "cmd-v"]) assert.deepEqual(actionsOf(key, stack), [], `${key} in ${stack.join(" > ")}`);
  assert.deepEqual(actionsOf("space", ["DeskGithub", "DeskSelectMenu"]), ["nw-menu-pick"]);
  // An open window keeps the bindings of code it loaded before: once, space picked in every menu's fields.
  const STALE = ["DeskNwMenu", "DeskNwMenu > Input"];
  for (const stack of FIELDS) for (const context of STALE) assert.equal(isBound({ context, stack }), false, `${context} in ${stack.join(" > ")}`);
  assert.ok(actionsOf("enter", FIELDS[0]).includes("nw-menu-pick"));
});

test("naming a set: a redraw keeps the typed name, esc drops the naming and saves nothing", async () => {
  const t = await start();
  await t.click(t.byId("gh-filters"));
  await t.click(t.byId("gh-menu-filters-checks"));
  await t.click(t.byId("gh-menu-filters-checks-2"));
  await t.click(t.byId("gh-menu-filters-do-name"));
  await t.type(t.gh.name, "my failing");
  writeStore({ name: "perfPoke", value: 1 });
  await settle();
  t.draw();
  assert.equal(t.gh.name.value(), "my failing");
  assert.equal(await t.press("j"), false);
  await t.act(t.byId("gh-menu-filters"), "nw-menu-close");
  assert.ok(t.byId("gh-menu-filters-do-name"), "back to the buttons");
  assert.doesNotMatch(t.text(t.byId("gh-scope")), /my failing/);
});

test("a set of a text alone is saved, fills the search again, and leaves with it", async () => {
  const t = await start();
  const scope = () => t.text(t.byId("gh-scope"));
  const runTimers = () => { t.draw(); while (timers.length) timers.shift()(cx); };
  const save = async (/** @type {string} */ name) => {
    await t.click(t.byId("gh-menu-filters-do-name"));
    await t.type(t.gh.name, name);
    await t.act(t.byId("gh-menu-filters"), "nw-menu-pick");
  };
  await t.click(t.byId("gh-filters"));
  assert.equal(t.byId("gh-menu-filters-do-name"), undefined, "nothing to save");
  await t.act(t.byId("gh-menu-filters"), "nw-menu-close");
  await t.type(t.gh.search, "cart");
  await t.click(t.byId("gh-filters"));
  await save("Cart work");
  assert.match(scope(), /Cart work/);
  await t.type(t.gh.search, "cart bar");
  assert.doesNotMatch(scope(), /Cart work/, "another text is not the set");
  // Another scope keeps a text that is not the set's.
  await t.click(t.byId("gh-scope"));
  await t.click(t.byId("gh-menu-scope-row-1"));
  runTimers();
  assert.equal(t.gh.search.value(), "cart bar");
  // The set brings back its scope and text; a set without one empties the search.
  const pick = async (/** @type {number} */ n) => {
    await t.click(t.byId("gh-scope"));
    await t.click(t.byId(`gh-menu-scope-row-${n}`));
    runTimers();
  };
  await pick(6);
  assert.match(scope(), /Cart work/);
  assert.equal(t.gh.search.value(), "cart");
  assert.deepEqual(t.rowsShown().sort(), [1279, 1281]);
  await pick(5);
  assert.match(scope(), /Team reviews/);
  assert.equal(t.gh.search.value(), "");
  // Leaving the set for a scope drops its text.
  await pick(6);
  await pick(1);
  assert.match(scope(), /Authored by me/);
  assert.equal(t.gh.search.value(), "");
  // A scope alone, and a pasted query.
  await t.click(t.byId("gh-filters"));
  assert.equal(t.byId("gh-menu-filters-do-clear"), undefined);
  await save("Mine");
  assert.match(scope(), /Mine/);
  await t.type(t.gh.search, "is:open author:mara-k");
  await t.click(t.byId("gh-filters"));
  await save("Pasted");
  assert.equal(readStore("githubSetsDemo")["orbit-labs/storefront"].at(-1).filters.text, "is:open author:mara-k");
});

test("Tab goes through every control in reading order, the list by group, and on past both ends", async () => {
  const t = await start();
  writeStore({ name: "githubFilters", value: { "orbit-labs/storefront": { labels: ["cart", "checkout"] } } });
  await settle();
  const left = /** @type {string[]} */ ([]);
  globalThis.window = /** @type {any} */ ({ focus_prev: () => left.push(at()) });
  const at = () => (state.focus === t.gh.search ? "search" : Object.keys(t.gh.handles).find((n) => t.gh.handles[n] === state.focus) ?? "panel");
  const tab = async (/** @type {boolean} */ isBack = false) => {
    if (state.focus === t.gh.search) await t.act(t.byId("gh-search"), isBack ? "gh-search-prev" : "gh-search-next");
    else await t.act(t.draw(), isBack ? "gh-prev" : "gh-next");
    return at();
  };
  t.draw();
  const seen = [];
  while (left.length === 0) seen.push(await tab());
  const order = seen.slice(0, -1);
  assert.deepEqual(order.slice(0, 9), ["repo", "refresh", "open", "close", "scope", "search", "filters", "chip:labels", "clear:labels"]);
  assert.deepEqual(order.slice(9, 13), ["head:needs", "rows:needs", "head:agent", "rows:agent"]);
  assert.equal(left.pop(), "repo", "leaves by the first stop, to the sidebar before it");
  t.gh.handles[order.at(-1) ?? ""].focus();
  const back = [at()];
  while (left.length === 0) back.push(await tab(true));
  assert.deepEqual(back.slice(0, -1), [...order].reverse());
  assert.equal(left.pop(), "repo");
});

test("Tab into the panel from outside shows the ring", async () => {
  const t = await start();
  t.gh.isKeyboard = false;
  t.gh.handles.repo.focus();
  t.draw().on.on_key_up({ key: "tab" }, cx);
  assert.equal(t.gh.isKeyboard, true);
  assert.ok(t.byId("gh-repo-ring"));
});

test("a control with the keyboard: enter and space press it, j goes to the list, a cleared chip hands over its place", async () => {
  const t = await start();
  writeStore({ name: "githubFilters", value: { "orbit-labs/storefront": { labels: ["cart"], checks: "passing" } } });
  await settle();
  const key = async (/** @type {string} */ id, /** @type {string} */ k) => {
    t.byId(id).on.on_key_down({ key: k, modifiers: {} }, cx);
    await settle();
  };
  t.gh.handles.scope.focus();
  await key("gh-scope", "enter");
  assert.ok(t.byId("gh-menu-scope"));
  await t.act(t.byId("gh-menu-scope"), "nw-menu-close");
  assert.equal(state.focus, t.gh.handles.scope, "back on what opened it");
  assert.equal(await t.press("j"), true);
  assert.equal(state.focus, t.gh.handles["rows:needs"]);
  t.gh.handles["clear:labels"].focus();
  t.draw();
  await key("gh-chip-labels-clear", "space");
  t.draw();
  // As in the window: a handle whose element is gone no longer says it is focused.
  state.focus = null;
  while (timers.length) timers.shift()(cx);
  assert.equal(t.byId("gh-chip-labels"), undefined);
  assert.equal(state.focus, t.gh.handles["clear:checks"]);
});

test("⌫ deletes the lit saved set, never a scope, on a held key or from a text field", async () => {
  const t = await start();
  await t.click(t.byId("gh-scope"));
  const press = async (/** @type {any} */ e) => {
    t.byId("gh-menu-scope").on.on_key_down({ key: "backspace", modifiers: {}, ...e }, cx);
    await settle();
  };
  await press({});
  assert.ok(t.byId("gh-menu-scope-row-5"), "a scope is lit");
  await t.act(t.byId("gh-menu-scope"), "nw-menu-prev");
  await press({ is_held: true });
  t.gh.name.focus();
  await press({});
  assert.ok(t.byId("gh-menu-scope-row-5"));
  t.gh.menuHandle.focus();
  await press({ key: "delete" });
  assert.equal(t.byId("gh-menu-scope-row-5"), undefined);
  assert.equal(t.gh.menu.index, 4);
});

const openScope = async (/** @type {any} */ t) => {
  writeStore({ name: "githubSetsDemo", value: { "orbit-labs/storefront": [{ id: "a", name: "Team reviews", filters: { labels: ["cart"] } }, { id: "b", name: "Mine", filters: { scope: "mine" } }] } });
  await settle();
  await t.click(t.byId("gh-scope"));
};

test("a saved set is renamed in its row: ↵ keeps the name, esc drops it, a name in use says so", async () => {
  const t = await start();
  await openScope(t);
  const menu = () => t.byId("gh-menu-scope");
  await t.click(t.byId("gh-menu-scope-row-6-edit"));
  assert.equal(state.focus, t.gh.name);
  assert.equal(t.gh.name.value(), "Mine");
  await t.type(t.gh.name, "team REVIEWS");
  await t.act(menu(), "nw-menu-pick");
  assert.match(t.text(menu()), /Another set has that name/);
  await t.type(t.gh.name, "My own work");
  assert.doesNotMatch(t.text(menu()), /Another set/);
  await t.act(menu(), "nw-menu-pick");
  assert.match(t.text(menu()), /My own work/);
  assert.equal(state.focus, t.gh.menuHandle, "the menu stays open");
  await t.act(menu(), "nw-menu-rename");
  await t.type(t.gh.name, "Other");
  await t.act(menu(), "nw-menu-close");
  assert.match(t.text(menu()), /My own work/);
  assert.deepEqual(readStore("githubSetsDemo")["orbit-labs/storefront"].map((/** @type {any} */ s) => s.name), ["Team reviews", "My own work"]);
});

test("a set in use and changed since offers Update, which keeps its name; another scope leaves it", async () => {
  const t = await start();
  await openScope(t);
  await t.click(t.byId("gh-menu-scope-row-5"));
  t.draw();
  const updateId = "gh-menu-filters-do-update";
  await t.click(t.byId("gh-filters"));
  assert.equal(t.byId(updateId), undefined, "nothing changed yet");
  await t.act(t.byId("gh-menu-filters"), "nw-menu-close");
  await t.type(t.gh.search, "address");
  await t.click(t.byId("gh-filters"));
  assert.match(t.text(t.byId(updateId)), /Update "Team reviews"/);
  await t.click(t.byId(updateId));
  const [set] = readStore("githubSetsDemo")["orbit-labs/storefront"];
  assert.deepEqual([set.id, set.name, set.filters.text, set.filters.labels], ["a", "Team reviews", "address", ["cart"]]);
  await t.type(t.gh.search, "form");
  await t.click(t.byId("gh-scope"));
  await t.click(t.byId("gh-menu-scope-row-1"));
  await t.click(t.byId("gh-filters"));
  assert.equal(t.byId(updateId), undefined);
});

test("a query's field is watched while it has the keyboard, and a letter being composed is not overwritten", async () => {
  const t = await start();
  t.gh.search.focus();
  await t.type(t.gh.search, "is:open caf");
  timers.length = 0;
  t.gh.isFollowing = false;
  t.draw();
  assert.equal(timers.length, 1, "one watch, not one per draw");
  t.draw();
  assert.equal(timers.length, 1);
  // Composing: the field has a letter it sent no change for.
  t.gh.search.set_value("is:open caf\u00b4");
  let isRedrawn = false;
  timers.shift()({ ...cx, notify: () => { isRedrawn = true; } });
  assert.equal(isRedrawn, true);
  t.draw();
  assert.equal(t.gh.search.value(), "is:open caf\u00b4");
  assert.equal(t.gh.isSyncing, false, "nothing is about to write the field");
  t.gh.search.fire("blur");
  timers.shift()(cx);
  assert.equal(timers.length, 0, "it ends with the keyboard");
});

test("▾ opens the row's menu and not its details; m does too, Esc and a pick give the row the keyboard back", async () => {
  const t = await start();
  const more = `${actId(1277)}-more`;
  assert.equal(await t.click(t.byId(more)), true);
  assert.equal(state.overlays.length, 0);
  assert.ok(t.byId("gh-menu-row"));
  await t.act(t.byId("gh-menu-row"), "nw-menu-close");
  assert.equal(t.byId("gh-menu-row"), undefined);
  assert.match(t.gh.at, /1277$/);
  await t.press("j");
  assert.match(t.gh.at, /1281$/, "the list has the keyboard again");
  await t.press("m");
  const first = t.gh.menu.index;
  await t.act(t.byId("gh-menu-row"), "nw-menu-next");
  assert.notEqual(t.gh.menu.index, first);
  await t.act(t.byId("gh-menu-row"), "nw-menu-close");
  await t.press("m");
  await t.act(t.byId("gh-menu-row"), "nw-menu-pick");
  assert.equal(t.gh.menu, null);
  assert.match(t.gh.at, /1281$/);
});

test("a row that opens GitHub has the ▾ too", async () => {
  const t = await start();
  assert.match(t.text(t.byId(actId(1279))), /Open/);
  await t.click(t.byId(`${actId(1279)}-more`));
  assert.ok(t.byId("gh-menu-row-row-0"));
});

test("a run moves a PR to the agents' group; the next row is lit, not the first", async () => {
  const t = await start();
  await t.press("down");
  await t.press("j");
  assert.match(t.gh.at, /1281$/);
  const next = t.rowsShown()[2];
  await t.press("enter");
  t.draw();
  assert.match(t.gh.at, new RegExp(`${next}$`));
});

test("details closed on a PR that left its group: the keyboard is on the row now lit", async () => {
  const t = await start();
  await t.press("down");
  await t.press("j");
  await t.press("space");
  const { pr } = state.overlays.at(-1).props;
  await t.click(t.byId(actId(pr.number)));
  t.draw();
  const lit = t.gh.at;
  assert.notEqual(lit, `pr:${pr.id}`);
  makeHandle().focus();
  writeStore({ name: "githubFocusAsk", value: { at: Date.now(), id: pr.id } });
  timers.length = 0;
  t.draw();
  for (const f of timers.splice(0)) f(cx);
  assert.equal(t.gh.at, lit);
  assert.ok(t.gh.handles["rows:needs"].is_focused());
});

test("an open people list asks for the pictures of those it shows, in order; closed, for none", async () => {
  const t = await start();
  const view = /** @type {any} */ (readGithub());
  t.gh.menu = makeGithubMenu({ gh: t.gh, kind: "chip", field: "authors" });
  writeStore({ name: "demo", value: false });
  const shown = () => {
    askPictures({ gh: t.gh, view });
    return getShownPeople();
  };
  const everyone = shown();
  assert.ok(everyone.length > 1);
  t.gh.menuSearch.set_value(everyone[1]);
  assert.deepEqual(shown(), [everyone[1]]);
  t.gh.menuSearch.set_value("");
  t.gh.menu = makeGithubMenu({ gh: t.gh, kind: "chip", field: "labels" });
  assert.deepEqual(shown(), []);
  t.gh.menu = makeGithubMenu({ gh: t.gh, kind: "filters", field: "assignees" });
  assert.ok(shown().length > 0);
  assert.ok(!getShownPeople().includes(NO_ASSIGNEE));
  t.gh.menu = null;
  assert.deepEqual(shown(), []);
  writeStore({ name: "demo", value: true });
});
