import { test } from "node:test";
import assert from "node:assert/strict";
import {
  canSaveSearch, clearSideField, countSideFilters, getFirstMatch, getSideChips, getSideFilterDefs, getSideFilterMenu, getSideOptions, hasSideSearch, togglePick,
} from "../gh44-omnia/mods/gh44-desk/model/sideFilters.js";
import { getSearchResults } from "../gh44-omnia/mods/gh44-desk/model/search.js";
import { getDeskTerminals, getSidebarTree } from "../gh44-omnia/mods/gh44-desk/model/sidebar.js";
import { getDeskWorld } from "../gh44-omnia/mods/gh44-desk/model/world.js";
import { getDemoInput, getDemoSidebar } from "../gh44-omnia/mods/gh44-desk/model/demo.js";

const world = getDeskWorld(getDemoInput({ now: 1_800_000_000_000 }));
const is = (field, value) => ({ field, op: "is", value });
const chips = (search, openField = null) => getSideChips({ defs: getSideFilterDefs({ world, tokens: search.tokens }), search, openField }).map((c) => `${c.title}: ${c.text}`);

test("one chip per filter: two names, then any of n; the name first", () => {
  assert.deepEqual(chips({ query: "clean", tokens: [is("space", "theme"), is("status", "working"), is("status", "needs")] }), ["Name: clean", "Status: Needs you, Working", "Space: gh44-theme"]);
  assert.deepEqual(chips({ query: "", tokens: ["needs", "working", "done"].map((v) => is("status", v)) }), ["Status: any of 3"]);
  assert.deepEqual(chips({ query: "", tokens: [{ field: "status", op: "not", value: "done" }] }), ["Status: not Done"]);
});

test("a chip whose last pick went stays while its list is open", () => {
  const none = { query: "", tokens: [] };
  assert.deepEqual(chips(none), []);
  assert.deepEqual(chips(none, "space"), ["Space: Any"]);
});

test("a pick turns on and off; one that was not turns into is", () => {
  const on = togglePick({ tokens: [], field: "status", value: "needs" });
  assert.deepEqual(on, [is("status", "needs")]);
  assert.deepEqual(togglePick({ tokens: on, field: "status", value: "needs" }), []);
  assert.deepEqual(togglePick({ tokens: [{ field: "status", op: "not", value: "done" }], field: "status", value: "done" }), [is("status", "done")]);
});

test("a chip's clear leaves the others", () => {
  const search = { query: "clean", tokens: [is("status", "needs"), is("space", "theme")] };
  assert.equal(countSideFilters(search), 3);
  assert.deepEqual(clearSideField({ search, field: "status" }), { query: "clean", tokens: [is("space", "theme")] });
  assert.deepEqual(clearSideField({ search, field: "name" }).query, "");
});

test("a picked space that is gone can still be turned off", () => {
  const def = getSideFilterDefs({ world, tokens: [is("space", "gone")] }).find((d) => d.field === "space");
  assert.equal(def.options.at(-1).value, "gone");
});

test("options: checked as picked, narrowed by the typed text, a long list's picks first", () => {
  const options = Array.from({ length: 9 }, (_, i) => ({ value: `v${i}`, label: `Space ${i}` }));
  const def = { field: "space", title: "Space", options };
  const tokens = [is("space", "v5")];
  assert.equal(hasSideSearch(def), true);
  const rows = getSideOptions({ def, tokens, pinned: tokens });
  assert.deepEqual([rows[0].value, rows[0].isChecked, rows.length], ["v5", true, 9]);
  assert.deepEqual(getSideOptions({ def, tokens, pinned: [], query: "space 3" }).map((o) => o.value), ["v3"]);
});

test("↵ opens the first match: never a lead that only holds it, an unrelated terminal, or nothing because of a fold", () => {
  const terminals = getDeskTerminals(getDemoInput({ now: 1_800_000_000_000 }));
  const { ports } = getDemoSidebar();
  const first = (search, { lens = "spaces", fold = {} } = {}) => getFirstMatch({
    results: getSearchResults({ world, terminals, ports, search }), rows: getSidebarTree({ side: "sections", lens, world, terminals, ports, search, fold }), query: search.query,
  });
  assert.deepEqual(first({ query: "audit", tokens: [] }, { lens: "lead" }), { kind: "agent", id: "t42" });
  assert.equal(first({ query: "", tokens: [is("lead", "nobody")] }), null);
  assert.deepEqual(first({ query: "4444", tokens: [] }, { fold: { "sec:terms": true } }), { kind: "terminal", id: "t80" });
  assert.deepEqual(first({ query: "clean", tokens: [] }, { fold: { "flt:sec:agents": true } }), { kind: "agent", id: "t43" });
  assert.equal(first({ query: "zebra", tokens: [] }), null);
});

test("the dropdown: a section per filter, the open one's options, and its buttons only when they do something", () => {
  const menu = (search, { open = null, isMerged = false } = {}) => getSideFilterMenu({ defs: getSideFilterDefs({ world, tokens: search.tokens }), search, open, query: "", pinned: [], isMerged });
  const none = menu({ query: "", tokens: [] });
  assert.deepEqual(none.sections.map((s) => s.title), ["Status", "Space", "Lead", "Machine"]);
  assert.deepEqual(none.actions, []);
  const search = { query: "", tokens: [is("status", "needs")] };
  const open = menu(search, { open: "status" });
  assert.equal(open.sections[0].count, 1);
  assert.deepEqual(open.items.slice(0, 2).map((i) => i.kind), ["section", "option"]);
  assert.deepEqual(open.actions.map((a) => a.label), ["Clear filters", "Save as view…"]);
  assert.deepEqual(menu(search, { isMerged: true }).actions.map((a) => a.label), ["Clear filters"]);
  assert.equal(canSaveSearch({ search: { query: "", tokens: [is("status", "closed")] }, isMerged: false }), false);
});
