import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { COMMANDS, ALWAYS_SHOWN_PARTS, parseCommand, getCommandOwner, isOwnCommand, getCommandNames } from "../gh44-omnia/mods/gh44-desk/commands.js";
import { STORE, STORE_NAMES, SHARED_PREFIX, DOCS, getTaskDocName, isDocName, getStoreDefault, withStoreDefault } from "../gh44-omnia/mods/gh44-desk/store.js";
import { GLYPH_STATES, GLYPH_LAYERS, getGlyphLayers, getGlyphLabel } from "../gh44-omnia/mods/gh44-desk/model/glyphs.js";
import { ROLES } from "../gh44-omnia/mods/gh44-desk/model/tokens.js";

const DESK = new URL("../gh44-omnia/mods/gh44-desk/", import.meta.url);
const KEYS = JSON.parse(readFileSync(new URL("../gh44-omnia/layouts/gh44-desk.keys.json", import.meta.url), "utf8"));
const LAYOUT = JSON.parse(readFileSync(new URL("../gh44-omnia/layouts/gh44-desk.json", import.meta.url), "utf8"));

test("commands parse with an optional value; tab and view numbers fold into their base command", () => {
  assert.deepEqual(parseCommand("demo"), { name: "demo", value: null });
  assert.deepEqual(parseCommand("demo:on"), { name: "demo", value: "on" });
  assert.deepEqual(parseCommand("scene:frame-light"), { name: "scene", value: "frame-light" });
  assert.deepEqual(parseCommand("tab3"), { name: "tab", value: "3" });
  assert.deepEqual(parseCommand("view9"), { name: "view", value: "9" });
  assert.deepEqual(parseCommand("tab10"), { name: "tab10", value: null });
});

test("every command is owned by an always-shown part, and only the owner runs it", () => {
  for (const [name, entry] of Object.entries(COMMANDS)) assert.ok(ALWAYS_SHOWN_PARTS.includes(entry.owner), `${name} owned by ${entry.owner}`);
  assert.equal(getCommandOwner("demo"), "tabrow");
  assert.equal(getCommandOwner("nope"), null);
  assert.equal(isOwnCommand({ part: "tabrow", name: "demo" }), true);
  assert.equal(isOwnCommand({ part: "sidebar", name: "demo" }), false);
  assert.equal(isOwnCommand({ part: "status", name: "undo" }), true);
  assert.equal(isOwnCommand({ part: "tabrow", name: "focus" }), false);
});

test("the plan's full command table exists (05 §8, slice 1.1)", () => {
  const names = getCommandNames();
  for (const name of ["new", "search", "toggleSidebar", "tab1", "tab9", "memberPrev", "memberNext", "rowPrev", "rowNext",
    "view1", "view9", "attention", "settings", "escape", "undo", "demo", "scene"]) {
    assert.ok(names.includes(name), name);
  }
});

test("every key binds a known gh44-desk command, in the sections Q19 names", () => {
  assert.deepEqual(Object.keys(KEYS).sort(), ["layout:gh44-desk", "mod:gh44-desk"]);
  const names = new Set(getCommandNames());
  for (const [section, bindings] of Object.entries(KEYS)) {
    for (const [key, action] of Object.entries(bindings)) {
      assert.match(action, /^gh44-desk\./, `${section} ${key}`);
      assert.ok(names.has(action.slice("gh44-desk.".length).split(":")[0]), `${section} ${key} → ${action}`);
    }
  }
  // Keys a focused terminal needs stay in the mod section (Q19)
  for (const key of ["alt-left", "alt-right", "alt-up", "alt-down", "alt-1", "escape"]) assert.ok(key in KEYS["mod:gh44-desk"], key);
  for (const key of ["cmd-1", "cmd-9", "cmd-alt-,", "cmd-k", "cmd-b", "cmd-shift-a", "cmd-shift-n"]) {
    assert.ok(key in KEYS["layout:gh44-desk"], key);
  }
  // Round 4: Herdr's own keys stay Herdr's (switch layout, settings). Round 8: no ⌘⌥L (one team
  // layout); ⌘D ⌘⇧D go through Desk, which splits as Herdr does, or opens New sub agent in a team tab.
  for (const key of ["cmd-alt-l", "cmd-shift-l", "cmd-,", "cmd-t"]) assert.ok(!(key in KEYS["layout:gh44-desk"]), key);
  // Herdr's own ⌘N opened the focused folder as a second space; Desk's goes to the open one.
  assert.equal(KEYS["layout:gh44-desk"]["cmd-n"], "gh44-desk.newSpace");
  assert.equal(KEYS["layout:gh44-desk"]["cmd-d"], "gh44-desk.split:right");
  // Round 9: Herdr's own ⌘W and ⌘⇧W ended an agent without asking. ⌘W closes the Desk tab (its
  // agents keep running), ⌘⇧W the focused pane, asking first when an agent is in it.
  assert.equal(KEYS["layout:gh44-desk"]["cmd-w"], "gh44-desk.closeTab");
  assert.equal(KEYS["layout:gh44-desk"]["cmd-shift-w"], "gh44-desk.closePane");
  assert.equal(KEYS["layout:gh44-desk"]["cmd-shift-d"], "gh44-desk.split:down");
});

test("every store key lives under omnia.desk.* and reads its default when unset", () => {
  for (const name of STORE_NAMES) assert.ok(STORE[name].key.startsWith(SHARED_PREFIX), name);
  for (const name of ["tabs", "active", "collapsed", "side", "lens", "fold", "seen", "sel", "toasts", "drag",
    "nw", "nwOpen", "settings", "demo"]) {
    assert.ok(STORE_NAMES.includes(name), name);
  }
  assert.equal(withStoreDefault({ name: "side", value: undefined }), "sections");
  assert.equal(withStoreDefault({ name: "side", value: "merged" }), "merged");
  assert.equal(withStoreDefault({ name: "active", value: null }), null);
  assert.deepEqual(withStoreDefault({ name: "tabs", value: null }), []);
  const fold = getStoreDefault("fold");
  fold.extra = true;
  assert.equal("extra" in getStoreDefault("fold"), false, "defaults are copies");
  assert.throws(() => getStoreDefault("nope"));
});

test("hc doc names stay valid: 1 to 32 of a-z 0-9 - _ .", () => {
  assert.equal(DOCS.views, "omnia.views");
  assert.ok(isDocName(DOCS.views));
  assert.equal(getTaskDocName("k3"), "omnia.task.k3");
  assert.equal(getTaskDocName("a".repeat(21)).length, 32);
  assert.throws(() => getTaskDocName("a".repeat(22)));
  assert.throws(() => getTaskDocName("Upper"));
});

test("seven glyphs, each layer an SVG in ui/icons tinted by a known role", () => {
  assert.deepEqual(GLYPH_STATES, ["working", "quiet", "needs", "blocked", "done", "todo", "idle"]);
  for (const state of GLYPH_STATES) {
    for (const layer of GLYPH_LAYERS[state]) {
      assert.ok(layer.role in ROLES, `${state} ${layer.role}`);
      assert.ok(existsSync(new URL(`ui/icons/${layer.file}.svg`, DESK)), `${state} ${layer.file}.svg`);
    }
  }
  assert.equal(GLYPH_LAYERS.working.filter((l) => l.isSpinning).length, 1, "only the arc spins");
  assert.deepEqual(getGlyphLayers("nope"), GLYPH_LAYERS.idle);
  assert.equal(getGlyphLabel("needs"), "Needs you");
});

// Every node of the layout tree, depth first.
const walk = (node) => [node, ...(node.children ?? []).flatMap(walk), ...(node.floating ?? [])];

test("the layout is the §3.2 frame at comp sizes, every mod block a known part", () => {
  const nodes = walk(LAYOUT);
  const byId = Object.fromEntries(nodes.map((n) => [n.id, n]));
  const ids = nodes.map((n) => n.id);
  assert.equal(new Set(ids).size, ids.length, "ids are unique");
  assert.equal(LAYOUT.titlebar, "none");
  assert.equal(byId.side.size.px, 272);
  assert.equal(byId.side.type, "stack");
  assert.deepEqual(byId.side.children.map((c) => c.id), ["sidebar", "rail"]);
  assert.equal(byId.tabrow.size.px, 40);
  assert.equal(byId.tabrow.window_drag, true);
  assert.equal(byId.sidehead.window_drag, true);
  assert.equal(byId.stagehead.size.px, 40);
  assert.equal(byId["stage-body"].type, "stack");
  // "solo": a paneless agent or shell; "term" stays the tab block the Pane gaps option patches.
  assert.deepEqual(byId["stage-body"].children.map((c) => c.id), ["term", "solo"]);
  assert.equal(byId.term.content.tab, "active");
  // Round 6: every pane draws its own Desk head (main.js: a copy with a { pane } prop is panehead).
  assert.deepEqual(byId.term.content.pane.header, { content: { mod: "gh44-desk" }, height: 40 });
  assert.equal(byId.term.content.pane.lone, true);
  assert.deepEqual(LAYOUT.terminal_padding, [6, 18]);
  assert.deepEqual(Object.keys(LAYOUT.options), ["pane_gaps"]);
  assert.deepEqual(byId.sidefoot.content, { mod: "sheet-side", props: { part: "foot" } });
  assert.deepEqual(byId.railfoot.content, { mod: "gh44-desk", props: { part: "railfoot" } });
  // The right panel: beside the canvas, closed until a tab opens.
  assert.deepEqual(byId.desk.children.map((c) => c.id), ["canvas", "right"]);
  assert.deepEqual([byId.right.size, byId.right.hidden, byId.right.content.props], [{ px: 360 }, true, { part: "right" }]);
  // Toasts are gh44-omnia's notifications: the same mod, in the same corner.
  const omnia = JSON.parse(readFileSync(new URL("../gh44-omnia/layouts/gh44-omnia.json", import.meta.url), "utf8"));
  assert.deepEqual([LAYOUT.toast, LAYOUT.floating], [omnia.toast, omnia.floating]);
  assert.equal(byId.status.size.px, 32);
  assert.equal(byId.desk.gap, 8);
  assert.equal(byId.tiles, undefined);
  assert.equal(byId["stage-isl"], undefined);
  for (const node of nodes) {
    const mod = node.content?.mod;
    // Herdr's shipped sidebar footer sits under the sidebar (round 4); gh44-toasts draws the toasts.
    if (!mod || mod === "sheet-side" || node.id === "toasts") continue;
    assert.equal(mod, "gh44-desk", node.id);
    assert.ok(existsSync(new URL(`parts/${node.content.props.part}.js`, DESK)), `${node.id} → part ${node.content.props.part}`);
  }
});

test("an agent link clicked in a terminal reaches Desk's link.js, never the browser (as gh44-omnia's gh44-agents)", () => {
  const mod = JSON.parse(readFileSync(new URL("../gh44-omnia/mods/gh44-desk/mod.json", import.meta.url), "utf8"));
  assert.deepEqual(LAYOUT.link_handlers, ["gh44-desk"]);
  const [handler] = mod.link_handlers;
  assert.equal(handler.kind, "url");
  assert.match("http://omnia.localhost/agent/t2cp", new RegExp(handler.pattern));
  assert.doesNotMatch("https://github.com/x/agent/t2cp", new RegExp(handler.pattern));
  assert.ok(existsSync(new URL("../gh44-omnia/mods/gh44-desk/link.js", import.meta.url)));
});
