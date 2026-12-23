import { test } from "node:test";
import assert from "node:assert/strict";
import {
  openTeam, getActiveTab, getStageMember, getTeamTabId, closeTab, dropEndedTabs, restoreTab, reorderTab, getTabAt, getLiveTabs, getTabInfo,
  openShell, getShellTabId, getShellTerm, getTabCloseTip, getSpaceTabs, getTabSpace,
} from "../gh44-omnia/mods/gh44-desk/model/tabs.js";
import { getShellHead, getShellLines, getShellPlace, getShellSpace, getLocalUrl } from "../gh44-omnia/mods/gh44-desk/model/shell.js";

test("opening a team adds its tab at the end, whichever tab is active, and puts the member on its stage", () => {
  let state = openTeam({ tabs: [], active: null, root: "t1", focus: "t2" });
  assert.deepEqual(state, { tabs: [{ id: "team:t1", kind: "team", root: "t1", focus: "t2" }], active: "team:t1" });
  state = openTeam({ ...state, root: "t9" });
  state = openTeam({ ...state, active: "team:t1", root: "t5" });
  assert.deepEqual(state.tabs.map((t) => t.id), ["team:t1", "team:t9", "team:t5"]);
  assert.equal(getStageMember(state), "t5");
});

test("opening an open team shows the same tab with the new stage member", () => {
  const first = openTeam({ tabs: [], active: null, root: "t1", focus: "t2" });
  const other = openTeam({ ...first, root: "t9" });
  const again = openTeam({ ...other, root: "t1", focus: "t3" });
  assert.equal(again.tabs.length, 2);
  assert.equal(again.active, getTeamTabId("t1"));
  assert.equal(getActiveTab(again)?.focus, "t3");
  assert.equal(openTeam({ ...again, root: "t1" }).tabs[0].focus, "t1");
});

test("no active tab, or a shell tab", () => {
  assert.equal(getStageMember({ tabs: [], active: null }), null);
  assert.equal(getStageMember({ tabs: [{ id: "shell:t8", kind: "shell", term: "t8" }], active: "shell:t8" }), null);
  assert.equal(openTeam({ tabs: [], active: "gone", root: "t1" }).tabs.length, 1);
});

/** @param {string[]} roots */
const tabsOf = (roots) => roots.reduce((state, root) => openTeam({ ...state, root }), { tabs: [], active: null });

test("closing the shown tab shows its right neighbour, else its left one", () => {
  const state = tabsOf(["t1", "t2", "t3"]);
  assert.deepEqual(state.tabs.map((t) => t.root), ["t1", "t2", "t3"]);
  const middle = closeTab({ ...state, active: "team:t2", id: "team:t2" });
  assert.equal(middle.active, "team:t3");
  assert.deepEqual(middle.closed, { tab: state.tabs[1], index: 1 });
  const last = closeTab({ ...state, active: "team:t3", id: "team:t3" });
  assert.equal(last.active, "team:t2");
  const only = closeTab({ tabs: [state.tabs[0]], active: "team:t1", id: "team:t1" });
  assert.deepEqual([only.tabs, only.active], [[], null]);
});

test("closing another tab keeps the shown one; an unknown id changes nothing", () => {
  const state = tabsOf(["t1", "t2"]);
  const next = closeTab({ ...state, active: "team:t2", id: "team:t1" });
  assert.equal(next.active, "team:t2");
  assert.deepEqual(closeTab({ ...state, id: "team:nope" }), { ...state, closed: null });
});

test("a confirmed Close drops the ended teams' and terminals' tabs at once: the shown one's neighbour shows, an ended stage member gives way to its lead", () => {
  const state = openShell({ ...tabsOf(["t1", "t2", "t3"]), active: "team:t1", term: "t8" });
  assert.deepEqual(state.tabs.map((t) => t.id), ["team:t1", "team:t2", "team:t3", "shell:t8"]);
  const shown = dropEndedTabs({ ...state, active: "team:t2", gone: ["t2", "t2a"] });
  assert.deepEqual([shown.tabs.map((t) => t.id), shown.active], [["team:t1", "team:t3", "shell:t8"], "team:t3"]);
  // Two neighbours in a row end: the next live one shows.
  const chain = dropEndedTabs({ ...state, active: "team:t2", gone: ["t2", "t3"] });
  assert.deepEqual([chain.tabs.map((t) => t.id), chain.active], [["team:t1", "shell:t8"], "shell:t8"]);
  assert.equal(dropEndedTabs({ ...state, active: "shell:t8", gone: ["t8"] }).active, "team:t3");
  const kid = dropEndedTabs({ tabs: [{ id: "team:t1", kind: "team", root: "t1", focus: "t1k" }], active: "team:t1", gone: ["t1k"] });
  assert.deepEqual(kid, { tabs: [{ id: "team:t1", kind: "team", root: "t1", focus: "t1" }], active: "team:t1" });
  assert.deepEqual(dropEndedTabs({ ...state, gone: ["t9"] }), { tabs: state.tabs, active: state.active });
});

test("undo puts a closed tab back where it was and shows it", () => {
  const state = tabsOf(["t1", "t2", "t3"]);
  const closed = closeTab({ ...state, active: "team:t3", id: "team:t2" });
  const back = restoreTab({ tabs: closed.tabs, active: closed.active, tab: closed.closed.tab, index: closed.closed.index });
  assert.deepEqual(back.tabs.map((t) => t.root), ["t1", "t2", "t3"]);
  assert.equal(back.active, "team:t2");
  assert.equal(restoreTab({ tabs: [], active: null, tab: state.tabs[2], index: 7 }).tabs.length, 1);
  assert.equal(restoreTab({ ...back, tab: state.tabs[0], index: 2 }).tabs.length, 3);
});

test("reorder moves a tab to an index; out-of-range indexes clamp", () => {
  const { tabs } = tabsOf(["t1", "t2", "t3"]);
  assert.deepEqual(reorderTab({ tabs, id: "team:t3", index: 0 }).map((t) => t.root), ["t3", "t1", "t2"]);
  assert.deepEqual(reorderTab({ tabs, id: "team:t1", index: 9 }).map((t) => t.root), ["t2", "t3", "t1"]);
  assert.deepEqual(reorderTab({ tabs, id: "team:t2", index: -1 }).map((t) => t.root), ["t2", "t1", "t3"]);
  assert.equal(reorderTab({ tabs, id: "nope", index: 0 }), tabs);
});

test("⌘n", () => {
  const { tabs } = tabsOf(["t1", "t2"]);
  assert.equal(getTabAt({ tabs, n: 2 })?.root, "t2");
  assert.equal(getTabAt({ tabs, n: 3 }), null);
});

const members = [
  { id: "t1", root: "t1", name: "Omnia redesign", state: "working" },
  { id: "t2", root: "t1", name: "audit", state: "done" },
  { id: "t3", root: "t1", name: "clean-view", state: "needs" },
  { id: "t5", root: "t5", name: "State tokens", state: "idle" },
];

test("a tab whose root closed or joined another team drops out; the neighbour shows", () => {
  const state = { ...tabsOf(["t1", "t9", "t5"]), active: "team:t9" };
  const live = getLiveTabs({ ...state, members });
  assert.deepEqual(live.tabs.map((t) => t.root), ["t1", "t5"]);
  assert.equal(live.active, "team:t5");
  // t5 moved under t1: its tab goes, t1's stays
  const moved = members.map((m) => (m.id === "t5" ? { ...m, root: "t1" } : m));
  assert.deepEqual(getLiveTabs({ ...state, active: "team:t5", members: moved }), { tabs: [state.tabs[0]], active: "team:t1" });
  assert.deepEqual(getLiveTabs({ tabs: state.tabs, active: null, members: [] }), { tabs: [], active: null });
});

test("round 8: a tab stored on a layout (Grid, Focus) still shows; the layout is not read", () => {
  const { tabs } = tabsOf(["t1"]);
  const live = getLiveTabs({ tabs: [{ ...tabs[0], layout: "grid" }, { ...tabs[0], id: "team:t5", root: "t5", focus: "t5", layout: "focus" }], active: "team:t1", members });
  assert.deepEqual(live.tabs.map((t) => t.id), ["team:t1", "team:t5"]);
});

test("round 8 item 4: a shell tab whose terminal turned into an agent is that agent's team tab, never a tab named terminal", () => {
  const shell = { id: "shell:t3", kind: /** @type {const} */ ("shell"), term: "t3" };
  const other = { id: "shell:t30", kind: /** @type {const} */ ("shell"), term: "t30" };
  // Its team has no tab yet: the shell tab becomes it, in place, and stays shown.
  const alone = getLiveTabs({ tabs: [other, shell], active: shell.id, members, terminalIds: ["t3", "t30"] });
  assert.deepEqual(alone, { tabs: [other, { id: "team:t1", kind: "team", root: "t1", focus: "t3" }], active: "team:t1" });
  // Its team's tab is open already: the shell tab goes, and the team's tab shows instead.
  const { tabs } = tabsOf(["t1"]);
  const both = getLiveTabs({ tabs: [tabs[0], shell], active: shell.id, members, terminalIds: ["t3"] });
  assert.deepEqual(both, { tabs: [tabs[0]], active: "team:t1" });
  assert.equal(getTabInfo({ tab: both.tabs[0], members }).title, "Omnia redesign");
});

test("a stage member that left the team falls back to its root; shell tabs follow their terminal", () => {
  const team = openTeam({ tabs: [], active: null, root: "t1", focus: "t8" });
  assert.equal(getLiveTabs({ ...team, members }).tabs[0].focus, "t1");
  const shell = { id: "shell:t30", kind: /** @type {const} */ ("shell"), term: "t30" };
  assert.equal(getLiveTabs({ tabs: [shell], active: shell.id, members }).tabs.length, 1);
  assert.deepEqual(getLiveTabs({ tabs: [shell], active: shell.id, members, terminalIds: [] }), { tabs: [], active: null });
});

test("tab info: worst glyph, the lead's name, the member count", () => {
  const { tabs } = tabsOf(["t1", "t5", "t9"]);
  assert.deepEqual(getTabInfo({ tab: tabs[0], members }), { kind: "team", title: "Omnia redesign", state: "needs", count: 3 });
  assert.deepEqual(getTabInfo({ tab: tabs[1], members }), { kind: "team", title: "State tokens", state: "idle", count: null });
  assert.deepEqual(getTabInfo({ tab: tabs[2], members }), { kind: "team", title: "closed", state: null, count: null });
  const shell = { id: "shell:t30", kind: /** @type {const} */ ("shell"), term: "t30" };
  assert.equal(getTabInfo({ tab: shell, members, terminals: [{ address: "t30", name: "dev server" }] }).title, "dev server");
  assert.equal(getTabInfo({ tab: shell, members }).title, "terminal");
});

test("a terminal opens as a shell tab at the end, whichever tab is active; opening it again shows the same tab", () => {
  const team = openTeam({ tabs: [], active: null, root: "t41" });
  const other = openTeam({ ...team, root: "t51" });
  const shell = openShell({ ...other, active: "team:t41", term: "t80" });
  assert.deepEqual(shell.tabs.map((t) => t.id), ["team:t41", "team:t51", getShellTabId("t80")]);
  assert.deepEqual(getActiveTab(shell), { id: "shell:t80", kind: "shell", term: "t80" });
  assert.equal(getShellTerm(shell), "t80");
  assert.equal(getStageMember(shell), null);
  const again = openShell({ ...shell, active: "team:t51", term: "t80" });
  assert.equal(again.tabs.length, 3);
  assert.equal(again.active, "shell:t80");
  assert.equal(openShell({ tabs: [], active: null, term: "t81" }).tabs.length, 1);
  assert.equal(getShellTerm(team), null);
});

test("closing a shell tab shows its neighbour, and its info names the terminal", () => {
  const state = openShell({ ...openTeam({ tabs: [], active: null, root: "t41" }), term: "t80" });
  const closed = closeTab({ ...state, id: "shell:t80" });
  assert.equal(closed.active, "team:t41");
  assert.equal(closed.closed?.tab.kind, "shell");
  const info = getTabInfo({ tab: state.tabs[1], members: [], terminals: [{ address: "t80", name: "omnia-decision" }] });
  assert.deepEqual(info, { kind: "shell", title: "omnia-decision", state: null, count: null });
});

const terminals = [
  { id: "t80", name: "omnia-decision", cmd: "python3 -m http.server 4444", space: "omnia" },
  { id: "t81", name: "theme-watch", cmd: "node scripts/build.mjs --watch", space: "theme" },
  { id: "t90", name: "loose", cmd: "", space: null },
];
const spaces = [{ id: "omnia", name: "gh44-omnia" }, { id: "theme", name: "gh44-theme" }];

test("a shell tab's head: name, terminal in <space>, command, first port and its localhost page", () => {
  assert.deepEqual(getShellHead({ term: "t80", terminals, spaces, ports: { t80: [4444, 4445] } }), {
    name: "omnia-decision", place: "terminal in gh44-omnia", cmd: "python3 -m http.server 4444", port: 4444, url: "http://localhost:4444/",
  });
  assert.deepEqual(getShellHead({ term: "t81", terminals, spaces }), {
    name: "theme-watch", place: "terminal in gh44-theme", cmd: "node scripts/build.mjs --watch", port: null, url: null,
  });
  assert.equal(getShellHead({ term: "t90", terminals, spaces }).place, "terminal");
  assert.deepEqual(getShellHead({ term: "t99", terminals, spaces, ports: { t99: [0] } }), { name: "t99", place: "terminal", cmd: "", port: null, url: null });
  assert.equal(getShellPlace(null), "terminal");
  assert.equal(getLocalUrl(3000), "http://localhost:3000/");
});

test("demo shell output: the first line is the command; the status bar finds the terminal's space", () => {
  assert.deepEqual(getShellLines(["$ make", "ok"]), [{ text: "$ make", isCommand: true }, { text: "ok", isCommand: false }]);
  assert.deepEqual(getShellLines(undefined), []);
  assert.equal(getShellSpace({ term: "t81", terminals }), "theme");
  assert.equal(getShellSpace({ term: null, terminals }), null);
  assert.equal(getShellSpace({ term: "t99", terminals }), null);
});

test("a tab's × says what a hold ends", () => {
  assert.equal(getTabCloseTip({ kind: "team", title: "Omnia", count: 5 }), "Close tab Omnia (hold to end all 5 agents)");
  assert.equal(getTabCloseTip({ kind: "team", title: "Solo", count: null }), "Close tab Solo (hold to end the agent)");
  assert.equal(getTabCloseTip({ kind: "shell", title: "dev", count: null }), "Close tab dev (hold to end the terminal)");
});

/** @type {Record<string, string | null>} */
const SPACE_OF = { "team:t1": "a", "team:t2": "b", "team:t3": "a", "shell:t8": "b", "team:t4": null };
/** @param {{ id: string }} tab */
const spaceOf = (tab) => SPACE_OF[tab.id] ?? null;

test("the tab row holds only the shown space's tabs, teams and terminals", () => {
  const state = openShell({ ...tabsOf(["t1", "t2", "t3", "t4"]), term: "t8" });
  const idsAt = (/** @type {string | null} */ active, /** @type {string | null} */ fallback = null) => getSpaceTabs({ tabs: state.tabs, active, spaceOf, fallback }).map((t) => t.id);
  assert.deepEqual(idsAt("team:t3"), ["team:t1", "team:t3"]);
  assert.deepEqual(idsAt("shell:t8"), ["team:t2", "shell:t8"]);
  // The shown tab's space wins over the one Herdr reports.
  assert.deepEqual(idsAt("team:t1", "b"), ["team:t1", "team:t3"]);
  // No shown tab: Herdr's space. A shown tab with no known space stays in the row.
  assert.deepEqual(idsAt(null, "b"), ["team:t2", "shell:t8"]);
  assert.deepEqual(idsAt("team:t4"), ["team:t4"]);
  assert.deepEqual(idsAt("team:t4", "a"), ["team:t1", "team:t3", "team:t4"]);
});

test("a tab's space is its lead's, or its terminal's", () => {
  const members = [{ id: "t1", space: "a" }, { id: "t2", space: "b" }];
  const terminals = [{ id: "t8", space: "b" }];
  assert.equal(getTabSpace({ tab: { id: "team:t1", kind: "team", root: "t1", focus: "t2" }, members, terminals }), "a");
  assert.equal(getTabSpace({ tab: { id: "shell:t8", kind: "shell", term: "t8" }, members, terminals }), "b");
  assert.equal(getTabSpace({ tab: { id: "shell:t9", kind: "shell", term: "t9" }, members, terminals }), null);
});

test("closing the shown tab stays in its space; the space's last tab gives way to another space's", () => {
  const { tabs } = tabsOf(["t1", "t2", "t3"]);
  assert.equal(closeTab({ tabs, active: "team:t1", id: "team:t1", spaceOf }).active, "team:t3");
  assert.equal(closeTab({ tabs, active: "team:t3", id: "team:t3", spaceOf }).active, "team:t1");
  assert.equal(closeTab({ tabs, active: "team:t2", id: "team:t2", spaceOf }).active, "team:t3");
  assert.equal(dropEndedTabs({ tabs, active: "team:t1", gone: ["t1"], spaceOf }).active, "team:t3");
});
