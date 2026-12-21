import { test } from "node:test";
import assert from "node:assert/strict";
import { getSearchResults, readSearch, isSearching, getTextWords, NO_SEARCH, SEARCH_COPY } from "../gh44-omnia/mods/gh44-desk/model/search.js";
import { getSidebarTree, getDeskTerminals, SIDE } from "../gh44-omnia/mods/gh44-desk/model/sidebar.js";
import { getTreeItems, getTreeStop, getRowName } from "../gh44-omnia/mods/gh44-desk/model/treeNav.js";
import { getRowAgentIds } from "../gh44-omnia/mods/gh44-desk/model/nav.js";
import { getDeskWorld } from "../gh44-omnia/mods/gh44-desk/model/world.js";
import { getDemoInput, getDemoSidebar } from "../gh44-omnia/mods/gh44-desk/model/demo.js";

const NOW = 1_800_000_000_000;
const input = getDemoInput({ now: NOW });
const world = getDeskWorld(input);
const terminals = getDeskTerminals(input);
const { ports } = getDemoSidebar();

const results = (search, extra = {}) => getSearchResults({ world, terminals, ports, search, ...extra });
const tree = (search, side = SIDE.sections) => getSidebarTree({ side, world, terminals, ports, search });
const line = (r) => {
  switch (r.kind) {
    case "resultHead": return `# ${r.text}${r.hasSave ? " [Save as view]" : ""}`;
    case "resultGroup": return `## ${r.name}${r.count !== null ? ` ${r.count}` : ""}`;
    case "agent": return `${r.label}${r.chip ? ` [${r.chip}]` : ""}`;
    case "terminal": return `> ${r.name}${r.ports.length ? ` :${r.ports.join(",")}` : ""}`;
    case "start": return `+ ${r.text}`;
    case "empty": return `~ ${r.text}`;
    default: return `? ${r.kind}`;
  }
};

test("readSearch cleans the stored value", () => {
  assert.deepEqual(readSearch(null), NO_SEARCH);
  assert.deepEqual(readSearch({ query: "  clean ", tokens: [{ field: "status", op: "is", value: "done" }, { field: "x" }] }),
    { query: "clean", tokens: [{ field: "status", op: "is", value: "done" }] });
  assert.equal(isSearching(NO_SEARCH), false);
  assert.equal(isSearching({ query: "", tokens: [{ field: "status", op: "is", value: "done" }] }), true);
});

test("plain text finds agents by name, note, space and label, terminals by name, command and port", () => {
  assert.deepEqual(results({ query: "clean", tokens: [] }).agents.map((m) => m.id), ["t43"]);
  // the note (hc's msg)
  assert.deepEqual(results({ query: "readview", tokens: [] }).agents.map((m) => m.id), ["t43"]);
  // the space name finds every agent in it
  assert.deepEqual(results({ query: "gh44-brain", tokens: [] }).agents.map((m) => m.id), ["t61", "t62"]);
  // the label ("2 · herdr-theme")
  assert.deepEqual(results({ query: "2 · herdr", tokens: [] }).agents.map((m) => m.id), ["t53"]);
  assert.deepEqual(results({ query: "THEME-WATCH", tokens: [] }).terminals.map((t) => t.id), ["t81"]);
  assert.deepEqual(results({ query: "http.server", tokens: [] }).terminals.map((t) => t.id), ["t80"]);
  assert.deepEqual(results({ query: "4444", tokens: [] }).terminals.map((t) => t.id), ["t80"]);
});

test("plain text rows: Agents, Terminals, then Start as new work", () => {
  assert.deepEqual(tree({ query: "theme", tokens: [] }).map(line), [
    "## Agents 3", "State tokens [theme]", "1 · build-states", "2 · herdr-theme",
    "## Terminals", "> theme-watch",
    `+ ${SEARCH_COPY.start("theme")}`,
  ]);
});

test("nothing found says so first, with the start row", () => {
  assert.deepEqual(tree({ query: "zebra", tokens: [] }).map(line), ["~ Nothing matches zebra.", "+ Start “zebra” as new work"]);
  const empty = tree({ query: "zebra", tokens: [] })[0];
  assert.deepEqual(empty.runs, [{ text: "Nothing matches ", kind: "plain" }, { text: "zebra", kind: "strong" }, { text: ".", kind: "plain" }]);
});

test("an unknown token with nothing found says what its key takes", () => {
  const rows = tree({ query: "is:sleeping", tokens: [] });
  assert.deepEqual(rows.map(line), [
    "~ Nothing matches is:sleeping.",
    "~ is: takes needs blocked working idle done unseen closed. Finish with a space.",
    "+ Start “is:sleeping” as new work",
  ]);
  assert.deepEqual(rows[1].runs.slice(0, 3), [{ text: "is:", kind: "code" }, { text: " takes ", kind: "plain" }, { text: "needs", kind: "code" }]);
});

test("filter tokens narrow agents only: the count, the rows, no terminals, no start row", () => {
  const search = { query: "", tokens: [{ field: "status", op: "is", value: "needs" }, { field: "status", op: "is", value: "blocked" }] };
  assert.deepEqual(tree(search).map(line), ["# 3 agents match [Save as view]", "2 · clean-view", "2 · herdr-theme", "learn tidy [brain]"]);
  // Merged filters without offering to save
  assert.deepEqual(tree(search, SIDE.merged).map(line)[0], "# 3 agents match");
  // text and tokens together
  const both = { query: "theme", tokens: [{ field: "status", op: "is", value: "working" }] };
  assert.deepEqual(tree(both).map(line), ["# 2 agents match [Save as view]", "State tokens [theme]", "1 · build-states"]);
  const one = { query: "", tokens: [{ field: "lead", op: "is", value: "t51" }, { field: "status", op: "is", value: "blocked" }] };
  assert.equal(tree(one)[0].text, "1 agent matches");
});

test("filters with no match say a view would fill in; Merged says less", () => {
  const search = { query: "", tokens: [{ field: "space", op: "is", value: "mods" }, { field: "status", op: "is", value: "needs" }] };
  assert.deepEqual(tree(search).map(line), ["# 0 agents match [Save as view]", `~ ${SEARCH_COPY.noMatch}`]);
  assert.deepEqual(tree(search, SIDE.merged).map(line), ["# 0 agents match", `~ ${SEARCH_COPY.noMatchMerged}`]);
  const unknown = tree({ query: "on:moon", tokens: [{ field: "status", op: "is", value: "done" }] });
  assert.deepEqual(unknown.map(line).at(-1), "~ on: takes local mini. Finish with a space.");
});

test("not seen and quiet agents match their status words", () => {
  const unseen = new Set(["t42", "t62"]);
  assert.deepEqual(results({ query: "", tokens: [{ field: "status", op: "is", value: "unseen" }] }, { unseen }).agents.map((m) => m.id), ["t42", "t62"]);
  assert.deepEqual(results({ query: "", tokens: [{ field: "machine", op: "is", value: "mini" }, { field: "status", op: "is", value: "working" }] }).agents.map((m) => m.id), ["t71"]);
});

test("the keyboard tree and ⌥↑ ⌥↓ walk only what the search shows", () => {
  const rows = tree({ query: "theme", tokens: [] });
  assert.deepEqual(getTreeItems(rows).map((r) => r.kind), ["agent", "agent", "agent", "terminal", "start"]);
  assert.equal(getTreeStop({ rows, stop: null }), rows[1].key);
  assert.deepEqual(getRowAgentIds({ rows }), ["t51", "t52", "t53"]);
  assert.equal(getRowName(rows.at(-1)), "start “theme” as new work");
  // search rows have their own keys, never the tree's, and sit at depth 0
  assert.ok(rows.every((r) => r.depth === 0));
  assert.ok(rows.filter((r) => r.kind === "agent").every((r) => r.key.startsWith("sr-")));
  // No search: the usual tree
  assert.equal(tree(NO_SEARCH)[0].kind, "section");
  assert.equal(tree(null)[0].kind, "section");
});

test("a hint's runs split into words that keep their kind and the space after them", () => {
  const words = getTextWords([{ text: "is:", kind: "code" }, { text: " takes ", kind: "plain" }, { text: "needs", kind: "code" }]);
  assert.deepEqual(words, [
    { text: "is:", kind: "code", isSpaced: true },
    { text: "takes", kind: "plain", isSpaced: true },
    { text: "needs", kind: "code", isSpaced: false },
  ]);
});
