import { test } from "node:test";
import assert from "node:assert/strict";
import { getRailGroups, getRailViewIcon, getNameLines, MAX_SEGMENTS } from "../gh44-omnia/mods/gh44-desk/model/rail.js";
import { getPeekRows, getFirstPeekRow, getPeekRowHeight, getPeekHeight, getPeekSpot, isPeekKept, PEEK_BOX } from "../gh44-omnia/mods/gh44-desk/model/railPeek.js";
import { getTailLines, getSessionLines } from "../gh44-omnia/mods/gh44-desk/model/tailLines.js";
import { SIDE } from "../gh44-omnia/mods/gh44-desk/model/sidebar.js";

const NOW = 1_800_000_000_000;
const MIN = 60_000;

const agent = ({ id, space = "a", lead = null, state = "idle", label = id, ...rest }) => ({
  id, name: label, n: null, label, lead, root: lead ?? id, isLeadRole: false, space, branch: null, pane: null, isPinned: false,
  state, reason: null, msg: null, since: NOW - 5 * MIN, labels: {}, ...rest,
});
const WORLD = /** @type {any} */ ({
  now: NOW,
  spaces: [{ id: "a", name: "gh44-omnia", hue: "sky", branch: "main" }, { id: "b", name: "omnia-v2", hue: "rose", branch: "v2" }, { id: "c", name: "empty", hue: "sage", branch: "main" }],
  members: [
    agent({ id: "t1", space: "b", state: "working", label: "Secondary menu" }),
    agent({ id: "t2", space: "b", lead: "t1", state: "needs", label: "1 · inputs", reason: "Permission", msg: "approve Bash: pnpm test" }),
    agent({ id: "t3", space: "b", lead: "t1", state: "working", label: "2 · tree" }),
    agent({ id: "t4", space: "a", state: "done", label: "Old mods" }),
  ],
});
const VIEW = /** @type {any} */ ({ id: "week", name: "Week", rest: "show", sections: [{ id: "ship", name: "Ship", color: "seafoam", parentId: null }, { id: "later", name: "Later", color: "rose", parentId: null }] });
const TAB = { kind: "team", root: "t1" };
const groupsOf = (params = {}) => getRailGroups({ world: WORLD, tab: TAB, unseen: new Set(["t4"]), ...params });
const lineOf = (g) => `${g.key} ${g.lines.join("/")} ${g.urgent} ${g.urgentCount} [${g.segments}]${g.isCurrent ? " current" : ""}`;

test("By space: a cell per space with its name, urgent state, count and a segment per team; two spaces never look alike", () => {
  const groups = groupsOf();
  assert.deepEqual(groups.map(lineOf), [
    "space:a omnia done 1 [done]",
    "space:b omnia-v2 needs 1 [needs] current",
    "space:c empty null 0 []",
  ]);
  assert.deepEqual(groups[2].target, { kind: "space", space: "c" });
});

test("a done team shows only while not seen, and Merged shows spaces whatever the view", () => {
  assert.equal(lineOf(groupsOf({ unseen: null })[0]), "space:a omnia null 0 [idle]");
  assert.deepEqual(groupsOf({ side: SIDE.merged, lens: "status" }).map((g) => g.key), ["space:a", "space:b", "space:c"]);
});

test("By space: an agent in another space than its lead counts where it runs, once", () => {
  const world = { ...WORLD, members: [...WORLD.members, agent({ id: "t5", space: "a", lead: "t1", state: "working" })] };
  const [a, b] = groupsOf({ world });
  assert.deepEqual(a.teams.map((t) => t.map((m) => m.id)), [["t4"], ["t5"]]);
  assert.deepEqual(b.teams.map((t) => t.map((m) => m.id)), [["t1", "t2", "t3"]]);
});

test("By status: the sidebar's groups with their counts; a click opens the agent in that state", () => {
  const groups = groupsOf({ lens: "status" });
  assert.deepEqual(groups.map((g) => `${g.lines[0]} ${g.count}`), ["Needs you 3", "Not seen 1"]);
  assert.deepEqual(groups[0].target, { kind: "agent", id: "t2" });
});

test("By leader: a cell per lead with its children as segments, lone agents under No lead", () => {
  assert.deepEqual(groupsOf({ lens: "lead" }).map(lineOf), [
    "lead:t1 Secondary/menu needs 1 [needs,working] current",
    "lead:none No lead done 1 [done]",
  ]);
});

test("a custom view: a cell per section, empty ones too, then Unsorted unless the view hides it", () => {
  const world = { ...WORLD, members: WORLD.members.map((m) => (m.id === "t1" ? { ...m, labels: { "omnia.section.week": "ship" } } : m)) };
  const groups = groupsOf({ world, lens: "week", views: [VIEW] });
  assert.deepEqual(groups.map((g) => `${g.name} ${g.teams.length}`), ["Ship 1", "Later 0", "Unsorted 1"]);
  assert.equal(groups[1].target, null);
  assert.deepEqual(groupsOf({ world, lens: "week", views: [{ ...VIEW, rest: "hide" }] }).map((g) => g.name), ["Ship", "Later"]);
});

test("pinned agents head every view and never take the current mark", () => {
  const world = { ...WORLD, members: WORLD.members.map((m) => (m.id === "t1" ? { ...m, isPinned: true } : m)) };
  for (const lens of ["spaces", "status", "lead"]) {
    const [first] = groupsOf({ world, lens });
    assert.deepEqual([first.key, first.isCurrent], ["pinned", false], lens);
  }
});

test("a bar keeps its most urgent segments when there are too many teams", () => {
  const members = Array.from({ length: 12 }, (_, i) => agent({ id: `t${i}`, state: i === 11 ? "blocked" : "idle" }));
  const { segments } = getRailGroups({ world: /** @type {any} */ ({ ...WORLD, members }) })[0];
  assert.deepEqual([segments.length, segments[0]], [MAX_SEGMENTS, "blocked"]);
});

test("a long name breaks at a space or after a hyphen onto two lines; one long word stays whole", () => {
  assert.deepEqual(getNameLines("Distill the sidebar"), ["Distill", "the sidebar"]);
  assert.deepEqual(getNameLines("Fix it now please"), ["Fix it", "now please"]);
  assert.deepEqual(getNameLines("herdr-mods"), ["herdr-", "mods"]);
  assert.deepEqual(getNameLines("omnia-v2"), ["omnia-v2"]);
  assert.deepEqual(getNameLines("recruitment"), ["recruitment"]);
});

test("the view button's icon follows the view; Merged has none", () => {
  const iconOf = (lens, side = "sections") => getRailViewIcon({ side, lens, views: [VIEW] });
  assert.deepEqual([iconOf("spaces"), iconOf("status"), iconOf("lead"), iconOf("week"), iconOf("status", SIDE.merged)], ["folder", "inbox", "crown", "views", null]);
});

test("a peek row speaks for its waiting child, so Allow once reaches that child", () => {
  const [row] = getPeekRows({ group: groupsOf()[1], world: WORLD, shownId: "t1" });
  assert.deepEqual([row.id, row.speaker, row.isAsking, row.isCurrent, row.wait], ["t1", "t2", true, true, "5m"]);
  assert.equal(row.note, "1 · inputs: Bash · pnpm test");
  assert.equal(row.chip, null);
  assert.equal(getPeekRows({ group: groupsOf({ lens: "status" })[0], world: WORLD })[0].chip, "omnia-v2");
});

test("a lead's peek lists its children; only a waiting child has a note and buttons", () => {
  const rows = getPeekRows({ group: groupsOf({ lens: "lead" })[0], world: WORLD });
  assert.deepEqual(rows.map((r) => [r.id, r.isChild, r.isAsking, r.note]), [
    ["t1", false, false, "Working"], ["t2", true, true, "Bash · pnpm test"], ["t3", true, false, null],
  ]);
  assert.equal(getFirstPeekRow(rows)?.id, "t2");
  assert.deepEqual(rows.map(getPeekRowHeight), [44, 74, 28]);
});

test("the peek fits its rows, stops at the window, and stays inside it", () => {
  const rows = getPeekRows({ group: groupsOf()[1], world: WORLD });
  const empty = getPeekHeight({ rows: [], terminalCount: 0, viewportH: 900, zoom: 1 });
  assert.equal(empty, PEEK_BOX.border * 2 + PEEK_BOX.headH + PEEK_BOX.rowsPad + PEEK_BOX.rowH);
  assert.equal(getPeekHeight({ rows, terminalCount: 2, viewportH: 900, zoom: 1 }) - getPeekHeight({ rows, terminalCount: 0, viewportH: 900, zoom: 1 }), PEEK_BOX.rowH * 2);
  assert.equal(getPeekHeight({ rows: Array(40).fill(rows[0]), terminalCount: 0, viewportH: 900, zoom: 1.5 }), 584);
  assert.deepEqual(getPeekSpot({ cellTop: 200, height: 300, viewportH: 900, zoom: 1 }), { x: 74, y: 200 });
  assert.equal(getPeekSpot({ cellTop: 850, height: 300, viewportH: 900, zoom: 1 }).y, 592);
  assert.equal(getPeekSpot({ cellTop: 850, height: 200, viewportH: 900, zoom: 2 }).y, 484);
});

test("a leave keeps the peek while the pointer is on it or on a cell", () => {
  assert.deepEqual([{ isHot: true, cell: null }, { isHot: false, cell: "space:a" }, { isHot: false, cell: null }, null].map((peek) => isPeekKept({ peek })), [true, true, false, false]);
});

test("last lines leave out the input box, rules, blank lines and hc's note, and mark the working line", () => {
  const text = ["● Read files", "", "✻ Working… (2m)", "────────", "❯ ", "────────", "  ? for shortcuts", "[hc] only its screen"].join("\n");
  assert.deepEqual(getTailLines({ text, n: 6, isWorking: true }), [{ text: "● Read files", isWorking: false }, { text: "✻ Working… (2m)", isWorking: true }]);
  assert.deepEqual(getSessionLines({ entries: [{ k: "say", text: "**Done**" }, { k: "status", text: "Working…" }], n: 1 }), [{ text: "✻ Working…", isWorking: true }]);
});
