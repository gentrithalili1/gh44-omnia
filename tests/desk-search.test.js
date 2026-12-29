import { test } from "node:test";
import assert from "node:assert/strict";
import { getSearchResults, readSearch, isSearching, getTextWords, NO_SEARCH, SEARCH_COPY } from "../gh44-omnia/mods/gh44-desk/model/search.js";
import { getSidebarTree, getDeskTerminals, withoutFilterFolds, SIDE } from "../gh44-omnia/mods/gh44-desk/model/sidebar.js";
import { getRowName } from "../gh44-omnia/mods/gh44-desk/model/treeNav.js";
import { getRowAgentIds } from "../gh44-omnia/mods/gh44-desk/model/nav.js";
import { readViews } from "../gh44-omnia/mods/gh44-desk/model/views.js";
import { getDeskWorld } from "../gh44-omnia/mods/gh44-desk/model/world.js";
import { DEMO_B, getDemoInput, getDemoSidebar } from "../gh44-omnia/mods/gh44-desk/model/demo.js";

const [demoWeek] = readViews(DEMO_B.views);
const NOW = 1_800_000_000_000;
const input = getDemoInput({ now: NOW });
const world = getDeskWorld(input);
const terminals = getDeskTerminals(input);
const { ports } = getDemoSidebar();

const results = (search, extra = {}) => getSearchResults({ world, terminals, ports, search, ...extra });
const tree = (search, { side = SIDE.sections, lens = "spaces", ...extra } = {}) => getSidebarTree({ side, lens, world, terminals, ports, search, fold: { "sec:spaces": true }, ...extra });
const line = (r) => {
  switch (r.kind) {
    case "section": return `= ${r.title}`;
    case "agent": return `${"  ".repeat(r.nest)}${r.label}`;
    case "terminal": return `> ${r.name}`;
    case "start": return `+ ${r.text}`;
    case "empty": return `~ ${r.text}`;
    default: return `# ${r.name}`;
  }
};
const inAgents = (rows) => rows.slice(rows.findIndex((r) => r.key === "sec-agents") + 1, rows.findIndex((r) => r.key === "sec-terms"));
const status = (...values) => values.map((value) => ({ field: "status", op: "is", value }));

test("readSearch cleans the stored value", () => {
  assert.deepEqual(readSearch(null), NO_SEARCH);
  assert.deepEqual(readSearch({ query: "  clean ", tokens: [{ field: "status", op: "is", value: "done" }, { field: "x" }] }),
    { query: "clean", tokens: [{ field: "status", op: "is", value: "done" }] });
  assert.equal(isSearching(NO_SEARCH), false);
  assert.equal(isSearching({ query: "", tokens: [{ field: "status", op: "is", value: "done" }] }), true);
});

test("Name contains finds agents by name and label, terminals by name, command and port", () => {
  assert.deepEqual(results({ query: "clean", tokens: [] }).agents.map((m) => m.id), ["t43"]);
  assert.deepEqual(results({ query: "2 · herdr", tokens: [] }).agents.map((m) => m.id), ["t53"]);
  // not by its space or what it says
  assert.deepEqual(results({ query: "gh44-brain", tokens: [] }).agents, []);
  assert.deepEqual(results({ query: "THEME-WATCH", tokens: [] }).terminals.map((t) => t.id), ["t81"]);
  assert.deepEqual(results({ query: "http.server", tokens: [] }).terminals.map((t) => t.id), ["t80"]);
  assert.deepEqual(results({ query: "4444", tokens: [] }).terminals.map((t) => t.id), ["t80"]);
});

test("a filter keeps the three sections in place and narrows only the agents", () => {
  const all = tree(null);
  const some = tree({ query: "", tokens: status("needs", "blocked") });
  assert.deepEqual(some.filter((r) => r.kind === "section").map((r) => r.key), ["sec-spaces", "sec-agents", "sec-terms"]);
  const terms = (rows) => rows.slice(rows.findIndex((r) => r.key === "sec-terms")).map(line);
  assert.deepEqual(terms(some), terms(all));
  assert.deepEqual(inAgents(some).filter((r) => r.kind === "agent").map((r) => r.id).sort(), results({ query: "", tokens: status("needs", "blocked") }).agents.map((m) => m.id).sort());
  // still in the view's groups
  assert.equal(inAgents(some)[0].kind, inAgents(all).find((r) => r.kind !== "stateGroup")?.kind);
  // open Spaces are all there
  const spaces = (search) => tree(search, { fold: {} }).filter((r) => r.kind === "space").map((r) => r.key);
  assert.deepEqual(spaces({ query: "", tokens: status("needs") }), spaces(null));
});

test("a found sub agent hangs under its nearest found lead, else stands alone; By leader brings its lead", () => {
  const one = inAgents(tree({ query: "clean", tokens: [] })).filter((r) => r.kind === "agent");
  assert.deepEqual(one.map((r) => [r.id, r.nest, r.isChild]), [["t43", 0, false]]);
  const lead = inAgents(tree({ query: "clean", tokens: [] }, { lens: "lead" })).filter((r) => r.kind === "agent");
  assert.deepEqual(lead.map((r) => r.id), ["t41", "t43"]);
  // A lead found without its team keeps its crown.
  const alone = inAgents(tree({ query: "omnia redesign", tokens: [] })).find((r) => r.id === "t41");
  assert.equal(alone.isLead, true);
  assert.equal(alone.hasTwisty, false);
});

test("a custom view keeps the sections that show something, by the whole team's place", () => {
  const views = [demoWeek];
  const found = { query: "herdr-theme", tokens: [] };
  const rows = inAgents(tree(found, { lens: "week", views }));
  assert.deepEqual(rows.filter((r) => r.kind === "agent").map((r) => r.id), ["t53"]);
  assert.deepEqual(rows.filter((r) => r.kind === "viewSection").map((r) => r.key), ["sc-s-theme"]);
});

test("Merged keeps the spaces with something found; terminals only for a name", () => {
  const rows = tree({ query: "theme", tokens: [] }, { side: SIDE.merged });
  assert.ok(rows.some((r) => r.kind === "terminal" && r.id === "t81"));
  assert.ok(!rows.some((r) => r.kind === "section"));
  const needs = tree({ query: "", tokens: status("needs") }, { side: SIDE.merged });
  assert.ok(!needs.some((r) => r.kind === "terminal"));
  assert.ok(needs.filter((r) => r.kind === "agent").every((r) => r.state === "needs"));
});

test("folds under a filter are its own, and go with it", () => {
  const search = { query: "", tokens: status("needs", "working") };
  const group = inAgents(tree(search)).find((r) => r.foldKey);
  assert.ok(group.foldKey.startsWith("flt:"));
  // The tree's own fold does not hide a match.
  const own = { [group.foldKey.slice(4)]: true, "sec:agents": true };
  assert.equal(inAgents(tree(search, { fold: own })).length, inAgents(tree(search)).length);
  assert.ok(inAgents(tree(search, { fold: { [group.foldKey]: true } })).length < inAgents(tree(search)).length);
  assert.deepEqual(withoutFilterFolds({ ...own, [group.foldKey]: true }), own);
  assert.equal(withoutFilterFolds(own), own);
});

test("nothing found says so, with the start row", () => {
  const rows = inAgents(tree({ query: "zebra", tokens: [] }));
  assert.deepEqual(rows.map(line), ["~ Nothing matches zebra.", "+ Start “zebra” as new work"]);
  assert.deepEqual(rows[0].runs, [{ text: "Nothing matches ", kind: "plain" }, { text: "zebra", kind: "strong" }, { text: ".", kind: "plain" }]);
  // A terminal has it: no start row.
  const term = tree({ query: "4444", tokens: [] });
  assert.deepEqual(inAgents(term).map(line), ["~ No agent matches 4444."]);
  assert.deepEqual(term.filter((r) => r.kind === "terminal").map((r) => r.id), ["t80"]);
});

test("an unknown token with nothing found says what its key takes", () => {
  assert.deepEqual(inAgents(tree({ query: "is:sleeping", tokens: [] })).map(line), [
    "~ Nothing matches is:sleeping.",
    "~ is: takes needs blocked working idle done closed. Finish with a space.",
    "+ Start “is:sleeping” as new work",
  ]);
});

test("filters with no match say a view would fill in; Merged says less", () => {
  const search = { query: "", tokens: [{ field: "space", op: "is", value: "mods" }, ...status("needs")] };
  assert.deepEqual(inAgents(tree(search)).map(line), [`~ ${SEARCH_COPY.noMatch}`]);
  assert.deepEqual(tree(search, { side: SIDE.merged }).map(line), [`~ ${SEARCH_COPY.noMatchMerged}`]);
});

test("done and quiet agents match their status words", () => {
  assert.deepEqual(results({ query: "", tokens: [{ field: "status", op: "is", value: "done" }] }).agents.map((m) => m.id), ["t42", "t62"]);
  assert.deepEqual(results({ query: "", tokens: [{ field: "machine", op: "is", value: "mini" }, { field: "status", op: "is", value: "working" }] }).agents.map((m) => m.id), ["t71"]);
});

test("⌥↑ ⌥↓ walk only what the filter shows", () => {
  assert.deepEqual(getRowAgentIds({ rows: tree({ query: "", tokens: status("needs") }) }), results({ query: "", tokens: status("needs") }).agents.map((m) => m.id));
  assert.equal(getRowName(inAgents(tree({ query: "zebra", tokens: [] })).at(-1)), "start “zebra” as new work");
});

test("a hint's runs split into words that keep their kind and the space after them", () => {
  const words = getTextWords([{ text: "is:", kind: "code" }, { text: " takes ", kind: "plain" }, { text: "needs", kind: "code" }]);
  assert.deepEqual(words, [
    { text: "is:", kind: "code", isSpaced: true },
    { text: "takes", kind: "plain", isSpaced: true },
    { text: "needs", kind: "code", isSpaced: false },
  ]);
});
