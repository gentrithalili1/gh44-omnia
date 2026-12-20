import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  getTailLines, getSessionLines, getTileNote, getTileMembers, getTileLineLimit, getTailReads, TILE_LINES, STRIP_LINES,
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
