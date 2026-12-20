import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  getTailLines, getSessionLines, getTileNote, getTileMembers, getTileLineLimit, getTailReads, TILE_LINES, STRIP_LINES,
  getGuideSegments, GUIDE_BAND, GUIDE_BUS, GUIDE_TICK,
} from "../gh44-omnia/mods/gh44-desk/model/tiles.js";
import { getStagePlace, getChildrenText, getContextText, getDemoContextText } from "../gh44-omnia/mods/gh44-desk/model/stage.js";
import { DEMO_SHARED } from "../gh44-omnia/mods/gh44-desk/model/demoData.js";

const evidence = (name) => readFileSync(new URL(`../docs/redesign/spikes/data/evidence/${name}`, import.meta.url), "utf8");

// A working Claude Code screen as `hc read --lines 10` returns it: conversation, spinner, input box, footer, hc's note.
const WORKING_SCREEN = [
  "▏   ❯ Write bin/omnia-task over hc docs",
  "",
  "⏺ Write(gh44-omnia/bin/omnia-task)",
  "  ⎿  Wrote 88 lines",
  "",
  "    ● Zigzagging… 1m 55s",
  "",
  "",
  "────────────────────────────────────────",
  "❯ ",
  "────────────────────────────────────────",
  "  ⏵⏵ auto mode on (shift+tab to cycle) · esc to interrupt",
  "[hc] only its screen: it is working; read again once it stops for its history",
].join("\n");

const members = [
  { id: "t1", lead: null, isLeadRole: true, state: "working", reason: null, msg: "Waiting on 3 children" },
  { id: "t2", lead: "t1", state: "done", reason: null, msg: null },
  { id: "t3", lead: "t1", state: "needs", reason: "Permission", msg: "Bash · python3 readview.py" },
  { id: "t4", lead: "t3", state: "blocked", reason: null, msg: "API Error: 500" },
  { id: "t9", lead: null, state: "idle", reason: null, msg: null },
];

test("screen tails drop the input box, the footer, blank lines and hc's note", () => {
  const lines = getTailLines({ text: WORKING_SCREEN, isWorking: true });
  assert.deepEqual(lines.map((l) => l.text), [
    "❯ Write bin/omnia-task over hc docs",
    "⏺ Write(gh44-omnia/bin/omnia-task)",
    "  ⎿  Wrote 88 lines",
    "    ● Zigzagging… 1m 55s",
  ]);
  assert.deepEqual(lines.map((l) => l.isWorking), [false, false, false, true]);
});

test("only a working member gets a working line, and only the last spinner line", () => {
  assert.ok(getTailLines({ text: WORKING_SCREEN, isWorking: false }).every((l) => !l.isWorking));
  const two = getTailLines({ text: "✻ Thinking… 3s\n⏺ Read(a.js)\n✶ Reading… 5s", isWorking: true });
  assert.deepEqual(two.map((l) => l.isWorking), [false, false, true]);
});

test("screen tails keep the last n lines", () => {
  const text = Array.from({ length: 30 }, (_, i) => `line ${i + 1}`).join("\n");
  const lines = getTailLines({ text, n: TILE_LINES });
  assert.equal(lines.length, 10);
  assert.equal(lines[0].text, "line 21");
  assert.equal(lines[9].text, "line 30");
  assert.deepEqual(getTailLines({ text, n: 0 }), []);
  assert.deepEqual(getTailLines({ text: "" }), []);
});

test("a permission screen ends its tail above the dialog", () => {
  const lines = getTailLines({ text: evidence("c10-screen-permission.txt") });
  assert.ok(lines.length > 0);
  assert.match(lines[lines.length - 1].text, /\$ touch /);
  assert.ok(lines.every((l) => !/Do you want to proceed/.test(l.text)));
});

test("a question screen ends its tail above the menu", () => {
  const lines = getTailLines({ text: evidence("c10-screen-question.txt") });
  assert.match(lines[0].text, /^❯ Use the AskUserQuestion tool/);
  assert.ok(lines.every((l) => !/1\. Red/.test(l.text)));
});

test("demo tails follow the comp's lines(): prompts, tools with their first output, the status line working", () => {
  const lines = getSessionLines({ entries: DEMO_SHARED.sessions.t44 });
  assert.deepEqual(lines.map((l) => l.text), [
    "> Write bin/omnia-task over hc docs",
    "⏺ Plan: one doc per task, omnia.task.<id>, written with compare-and-set so a lead and the UI never overwrite each other.",
    "⏺ Write(gh44-omnia/bin/omnia-task)",
    "  ⎿  Wrote 88 lines",
    "⏺ Write(tests/omnia-task.test.js)",
    "  ⎿  Wrote 64 lines",
    "⏺ Bash(node --test tests/omnia-task.test.js)",
    "  ⎿  ✔ step updates use --if-version (12ms)",
    "✻ Working… (4m 12s · ↓ 2.4k tokens · esc to interrupt)",
  ]);
  assert.deepEqual(lines.map((l) => l.isWorking), [false, false, false, false, false, false, false, false, true]);
  assert.equal(getSessionLines({ entries: [{ k: "ask", tool: "Bash" }] })[0].text, "? Bash command · waiting for you");
  assert.equal(getSessionLines({ entries: Array.from({ length: 14 }, (_, i) => ({ k: "user", text: String(i) })), n: 3 }).length, 3);
  assert.deepEqual(getSessionLines({ entries: null }), []);
});

test("tiles hold the team in tree order without the stage member", () => {
  assert.deepEqual(getTileMembers({ members, root: "t1", focus: "t1" }).map((m) => m.id), ["t2", "t3", "t4"]);
  assert.deepEqual(getTileMembers({ members, root: "t1", focus: "t3" }).map((m) => m.id), ["t1", "t2", "t4"]);
  assert.deepEqual(getTileMembers({ members, root: "t9", focus: "t9" }), []);
});

test("a strip tile shows 2 lines, none while it waits on you; a column tile 10", () => {
  assert.equal(getTileLineLimit({ orientation: "column", state: "needs" }), TILE_LINES);
  assert.equal(getTileLineLimit({ orientation: "strip", state: "working" }), STRIP_LINES);
  assert.equal(getTileLineLimit({ orientation: "strip", state: "needs" }), 0);
});

test("notes: the Lead mark on a lead, a reason tag on members that wait, the agent's words or a fallback", () => {
  assert.deepEqual(getTileNote({ member: members[0], members }), { isLead: true, reason: null, text: "Waiting on 3 children" });
  assert.deepEqual(getTileNote({ member: members[1], members }), { isLead: false, reason: null, text: "Turn ended" });
  assert.deepEqual(getTileNote({ member: members[2], members }), {
    isLead: true, reason: { label: "Permission", tone: "needs" }, text: "Bash · python3 readview.py",
  });
  assert.deepEqual(getTileNote({ member: members[3], members }).reason, { label: "Error", tone: "blocked" });
  assert.equal(getTileNote({ member: { ...members[2], reason: null }, members }).reason?.label, "Needs you");
});

test("tails are read for new, working and changed members only", () => {
  const list = [{ id: "a", state: "working" }, { id: "b", state: "done" }, { id: "c", state: "idle" }, { id: "d", state: "needs" }];
  assert.deepEqual(getTailReads({ members: list, lastStates: {} }), ["a", "b", "c", "d"]);
  assert.deepEqual(getTailReads({ members: list, lastStates: { a: "working", b: "done", c: "working", d: "needs" } }), ["a", "c"]);
});

test("the stage head names a child's lead, a lead's children, or a lone agent", () => {
  assert.deepEqual(getStagePlace({ members, id: "t3" }), { kind: "child", lead: "t1" });
  assert.deepEqual(getStagePlace({ members, id: "t1" }), { kind: "lead", n: 2 });
  assert.deepEqual(getStagePlace({ members, id: "t9" }), { kind: "agent" });
  assert.deepEqual(getStagePlace({ members, id: "nope" }), { kind: "agent" });
  assert.equal(getChildrenText(1), "1 child");
  assert.equal(getChildrenText(3), "3 children");
});

test("context size reads as the comp's '83k ctx'", () => {
  assert.equal(getContextText(83_412), "83k ctx");
  assert.equal(getContextText(640), "640 ctx");
  assert.equal(getContextText(null), null);
  assert.equal(getContextText(0), null);
  assert.equal(getDemoContextText("61k"), "61k ctx");
  assert.equal(getDemoContextText(undefined), null);
});

// Guide lines (slice 3.4, desk.css .tiles.linked). Positions in band px: the band is 20px (8px gap
// plus the 12px link margin), the bus 10px from the stage, the tick at the stage head's glyph.
// Lay the band's slots out as the tiles row does, for tiles `size` px long, and return each line in
// band px: an across line at main-axis `at` from depth `from` to `to`; an along line at depth `at`
// from main-axis `from` to `to`.
const layoutGuides = ({ count, orientation, size }) => getGuideSegments({ count, orientation }).map((s) => {
  const slotStart = s.index * (size + 8) + (s.slot === "gap" ? size : 0);
  const slotLen = s.slot === "gap" ? 8 : size;
  if (s.dir === "across") return { dir: s.dir, at: slotStart + s.at, from: s.start, to: s.end ?? GUIDE_BAND, owner: s.owner };
  return { dir: s.dir, at: s.at, from: slotStart + s.start, to: slotStart + (s.end ?? slotLen), owner: s.owner };
});

test("guide band geometry: 20px band, bus at 10, ticks at the glyph (23 under the stage, 15 beside it)", () => {
  assert.equal(GUIDE_BAND, 20);
  assert.equal(GUIDE_BUS, 10);
  assert.deepEqual(GUIDE_TICK, { strip: 23, column: 15 });
});

test("one linked tile: a single line from the stage's edge to its glyph, no bus", () => {
  assert.deepEqual(getGuideSegments({ count: 1, orientation: "strip" }), [
    { slot: "tile", index: 0, dir: "across", at: 23, start: 0, end: 20, owner: 0 },
  ]);
  assert.deepEqual(getGuideSegments({ count: 0, orientation: "column" }), []);
});

for (const orientation of /** @type {const} */ (["strip", "column"])) {
  test(`${orientation}: four tiles, the first tick from the stage, the others from the bus, one bus from tick to tick`, () => {
    const size = 200;
    const tick = GUIDE_TICK[orientation];
    const lines = layoutGuides({ count: 4, orientation, size });
    const across = lines.filter((l) => l.dir === "across");
    assert.deepEqual(across.map((l) => [l.at, l.from, l.to]), [0, 1, 2, 3].map((i) => [i * (size + 8) + tick, i === 0 ? 0 : 10, 20]));
    // The bus covers [tick of tile 0, tick of tile 3] with no hole, all at the bus line.
    const along = lines.filter((l) => l.dir === "along").sort((a, b) => a.from - b.from);
    assert.ok(along.every((l) => l.at === GUIDE_BUS));
    assert.equal(along[0].from, tick);
    assert.equal(Math.max(...along.map((l) => l.to)), 3 * (size + 8) + tick + 1);
    for (let i = 1; i < along.length; i += 1) assert.ok(along[i].from <= along[i - 1].to, `gap in the bus at ${along[i].from}`);
  });
}

test("a lit tile owns its tick and the bus from the tick before (desk.css .tile.hl::before, ::after)", () => {
  const size = 100;
  const lines = layoutGuides({ count: 3, orientation: "strip", size });
  const lit = lines.filter((l) => l.owner === 1);
  const tick = GUIDE_TICK.strip;
  // Its own tick from the bus, and the bus from tile 0's tick to its own.
  assert.ok(lit.some((l) => l.dir === "across" && l.at === size + 8 + tick && l.from === 10 && l.to === 20));
  const bus = lit.filter((l) => l.dir === "along");
  assert.equal(Math.min(...bus.map((l) => l.from)), tick);
  assert.equal(Math.max(...bus.map((l) => l.to)), size + 8 + tick + 1);
  // The first tile owns only the line from the stage.
  assert.deepEqual(lines.filter((l) => l.owner === 0).map((l) => [l.dir, l.at, l.from, l.to]), [["across", tick, 0, 20]]);
});
