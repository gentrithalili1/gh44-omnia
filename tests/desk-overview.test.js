import { test } from "node:test";
import assert from "node:assert/strict";
import {
  getOverview, getNeedsYou, getChildReports, getActivity, getFirstPrompt, formatAgo, formatDay, formatShortAgo,
  ACTIVITY_SHOWN, SOLO_NOTE, TEAM_NOTE, NO_PROMPT, SOLO_PLAN_TEXT, TEAM_PLAN_TEXT,
} from "../gh44-omnia/mods/gh44-desk/model/overview.js";
import { applyTaskOp } from "../gh44-omnia/mods/gh44-desk/model/taskDoc.js";
import { getRightBadges } from "../gh44-omnia/mods/gh44-desk/model/badges.js";
import { getDeskWorld } from "../gh44-omnia/mods/gh44-desk/model/world.js";
import { getDemoInput, DEMO_SHARED } from "../gh44-omnia/mods/gh44-desk/model/demo.js";

const NOW = Date.parse("2026-12-20T12:00:00.000Z");
const MIN = 60_000;
const iso = (msAgo) => new Date(NOW - msAgo).toISOString();

/** A live-shaped member (model/world.js DeskMember). */
const member = (id, over = {}) => ({
  id, name: id, n: null, label: id, lead: null, root: id, isLeadRole: false, space: "s1", branch: null, pane: null, isPinned: false,
  state: "working", reason: null, msg: null, since: NOW - 5 * MIN, labels: {}, ...over,
});

const team = () => [
  member("t41", { name: "Omnia redesign", label: "Omnia redesign", isLeadRole: true }),
  member("t42", { name: "audit", n: 1, label: "1 · audit", lead: "t41", root: "t41", state: "done" }),
  member("t43", { name: "clean-view", n: 2, label: "2 · clean-view", lead: "t41", root: "t41", state: "needs", reason: "Permission", msg: "Run readview.py?", since: NOW - 6 * MIN }),
  member("t44", { name: "task-doc", n: 3, label: "3 · task-doc", lead: "t41", root: "t41", state: "needs", reason: "Question", msg: "Which name?", since: NOW - 2 * MIN }),
];

const build = (ops) => ops.reduce(({ doc, at }, op) => ({ doc: applyTaskOp({ doc, op, at: iso(at), actor: "t41" }), at: at - MIN }), { doc: null, at: 60 * MIN }).doc;

const realDoc = () => build([
  { kind: "init", id: "t41-abc", title: "Omnia redesign", objective: "Land the design foundation." },
  { kind: "stepAdd", title: "Audit the current system", owner: "t42" },
  { kind: "stepAdd", title: "Clean view", owner: "t43" },
  { kind: "stepAdd", title: "Pick a direction", owner: "you" },
  { kind: "stepSet", n: 1, state: "done" },
  { kind: "stepSet", n: 2, state: "needs" },
  { kind: "decide", q: "Allow 2 · clean-view to run readview.py?" },
  { kind: "decide", q: "Where tasks live", answer: "hc docs" },
  { kind: "block", what: "Herdr rejects needs_you", from: "t44" },
  { kind: "next", text: "Merge the children's commits." },
]);

const demoWorld = () => getDeskWorld(getDemoInput({ now: NOW }));

test("no root: nothing selected", () => {
  assert.deepEqual(getOverview({ doc: null, root: null, members: [], now: NOW }), { kind: "none" });
});

test("with a real doc: title, updated line, pips, steps with owners and dates", () => {
  const members = team();
  // The decision's from is the lead (actor t41) unless set: point it at 2 · clean-view as a lead would.
  const doc = realDoc();
  doc.decisions[0].from = "t43";
  const ov = getOverview({ doc, root: members[0], members, now: NOW });
  assert.equal(ov.kind, "task");
  if (ov.kind !== "task") return;
  assert.equal(ov.title, "Omnia redesign");
  assert.equal(ov.objective, "Land the design foundation.");
  assert.equal(ov.updated, "Plan updated 51 min ago by the lead");
  assert.deepEqual(ov.pips, ["done", "needs", "todo"]);
  assert.equal(ov.doneLine, "1 of 3 steps done");
  assert.deepEqual(ov.steps.map((s) => [s.title, s.owner?.label ?? null, s.isYou]), [
    ["Audit the current system", "1 · audit", false],
    ["Clean view", "2 · clean-view", false],
    ["Pick a direction", null, true],
  ]);
  assert.equal(ov.steps[0].at, formatDay(doc.steps[0].at));
  assert.equal(ov.steps[1].at, "");
  assert.equal(ov.next, "Merge the children's commits.");
  assert.deepEqual(ov.decided, [{ key: "decided-0", q: "Where tasks live", detail: "hc docs · the lead" }]);
  assert.deepEqual(ov.blockers.map((b) => [b.what, b.detail, b.from?.id]), [["Herdr rejects needs_you", "3 · task-doc · 52m", "t44"]]);
});

test("Needs you: open decisions first, then members waiting that no decision names", () => {
  const members = team();
  const doc = realDoc();
  doc.decisions[0].from = "t43";
  const ov = getOverview({ doc, root: members[0], members, now: NOW });
  if (ov.kind !== "task") throw new Error("expected a task");
  assert.deepEqual(ov.needs, [
    { key: "decision-0", q: "Allow 2 · clean-view to run readview.py?", detail: null, from: { id: "t43", label: "2 · clean-view" }, canAnswer: true, decision: "Allow 2 · clean-view to run readview.py?" },
    { key: "member-t44", q: "Which name?", detail: "3 · task-doc · Question · 2m", from: { id: "t44", label: "3 · task-doc" }, canAnswer: false, decision: null },
  ]);
});

test("Needs you is computed: a permission with no decision shows, and answers in place", () => {
  const members = team();
  const byId = new Map(members.map((m) => [m.id, m]));
  const needs = getNeedsYou({ decisions: [], team: members, byId, now: NOW });
  assert.deepEqual(needs.map((n) => [n.key, n.canAnswer]), [["member-t43", true], ["member-t44", false]]);
  const quietOnes = getNeedsYou({ decisions: [], team: [member("t9", { state: "needs", reason: "Sign in" })], byId, now: NOW });
  assert.deepEqual(quietOnes, []);
  const unnamed = getNeedsYou({ decisions: [], team: [member("t9", { label: "9 · x", state: "needs", reason: "Permission", msg: null, since: null })], byId, now: NOW });
  assert.equal(unnamed[0].q, "9 · x waits for your answer.");
  assert.equal(unnamed[0].detail, "9 · x · Permission");
});

test("the demo task renders as the comp shows it", () => {
  const world = demoWorld();
  const root = world.members.find((m) => m.id === "t41");
  const ov = getOverview({ doc: DEMO_SHARED.tasks.T1, root, members: world.members, now: NOW });
  if (ov.kind !== "task") throw new Error("expected a task");
  assert.equal(ov.updated, "Plan updated 9 min ago by the lead");
  assert.equal(ov.doneLine, "2 of 7 steps done");
  assert.deepEqual(ov.steps.slice(0, 3).map((s) => [s.owner?.label ?? null, s.at]), [["1 · audit", "Dec 17"], ["Omnia redesign", "Dec 17"], ["2 · clean-view", ""]]);
  assert.deepEqual(ov.steps.slice(5).map((s) => [s.isYou, s.owner]), [[true, null], [false, null]]);
  assert.deepEqual(ov.needs.map((n) => [n.q, n.canAnswer, n.from?.label]), [["Allow 2 · clean-view to run readview.py on a transcript?", true, "2 · clean-view"]]);
  assert.deepEqual(ov.decided.map((d) => d.detail), ["A, Herdr layout · you", "hc docs · you"]);
  assert.deepEqual(ov.activity, [
    { key: "doc-0", text: "1 · audit finished: 01-audit.md", ago: "1h" },
    { key: "doc-1", text: "2 · clean-view asked for permission", ago: "6m" },
    { key: "doc-2", text: "4 · directions committed 03-directions.md draft", ago: "9m" },
  ]);
  const blocked = getOverview({ doc: DEMO_SHARED.tasks.T2, root: world.members.find((m) => m.id === "t51"), members: world.members, now: NOW });
  if (blocked.kind !== "task") throw new Error("expected a task");
  assert.deepEqual(blocked.blockers.map((b) => b.detail), ["2 · herdr-theme · 11m"]);
});

test("without a doc: a solo agent shows its first prompt, Now and the plan hint", () => {
  const solo = member("t46", { name: "fix new-agent focus", label: "fix new-agent focus", state: "idle", msg: "Waiting for input", since: NOW - 12 * MIN });
  const ov = getOverview({ doc: null, root: solo, members: [solo], now: NOW, firstPrompt: "Fix the focus bug" });
  assert.deepEqual(ov, {
    kind: "plain", title: "fix new-agent focus", objective: "“Fix the focus bug”", note: SOLO_NOTE,
    now: { state: "idle", text: "Waiting for input", who: "Idle · 12m" }, needs: [], isTeam: false, planText: SOLO_PLAN_TEXT,
  });
  const noPrompt = getOverview({ doc: { value: "not a task" }, root: { ...solo, msg: null }, members: [solo], now: NOW });
  if (noPrompt.kind !== "plain") throw new Error("expected plain");
  assert.equal(noPrompt.objective, NO_PROMPT);
  assert.equal(noPrompt.now.text, "Idle");
});

test("without a doc: a team says the lead keeps no plan and still lists who waits", () => {
  const members = team();
  const ov = getOverview({ doc: null, root: members[0], members, now: NOW });
  if (ov.kind !== "plain") throw new Error("expected plain");
  assert.equal(ov.note, TEAM_NOTE);
  assert.equal(ov.planText, TEAM_PLAN_TEXT);
  assert.deepEqual(ov.needs.map((n) => n.key), ["member-t43", "member-t44"]);
});

test("badges: open decisions plus blockers on Overview", () => {
  const doc = realDoc();
  assert.equal(getRightBadges({ task: doc }).overview.open, 2);
  assert.deepEqual(getRightBadges({ task: doc }).overview.badge, { kind: "dot" });
  assert.equal(getRightBadges({ task: DEMO_SHARED.tasks.T1 }).overview.open, 1);
  assert.equal(getRightBadges({ task: DEMO_SHARED.tasks.T2 }).overview.open, 1);
  assert.equal(getRightBadges({ task: null }).overview.badge, null);
});

test("child reports: every shape once, oldest first, rule text ignored", () => {
  const reports = getChildReports({ entries: [
    { at: iso(3 * MIN), text: '<hc from="t41 lead">[omnia] child audit (t42) done: 01-audit.md written</hc>\n\nThis is how' },
    { at: iso(2 * MIN), text: "[omnia] child audit (t42) done: 01-audit.md written" },
    { at: iso(10 * MIN), text: "[omnia] child clean-view (t43) needs-permission" },
    { at: iso(1 * MIN), text: "[omnia] child 2 · theme (mini/t5a) blocked: herdr theme validate failed\nmore" },
    { at: iso(1 * MIN), text: "- types `[omnia] child <name> (<address>) done|blocked|needs-permission: <result>`" },
  ] });
  assert.deepEqual(reports, [
    { at: NOW - 10 * MIN, who: "t43", name: "clean-view", state: "needs-permission", text: "" },
    { at: NOW - 3 * MIN, who: "t42", name: "audit", state: "done", text: "01-audit.md written" },
    { at: NOW - MIN, who: "mini/t5a", name: "2 · theme", state: "blocked", text: "herdr theme validate failed" },
  ]);
});

test("activity merges doc changes and reports, newest first, capped", () => {
  const members = team();
  const byId = new Map(members.map((m) => [m.id, m]));
  const items = getActivity({
    activity: [{ at: iso(30 * MIN), who: "t42", what: "finished: Audit", step: 1, state: "done" }],
    reports: [
      { at: NOW - 5 * MIN, who: "t43", name: "clean-view", state: "needs-permission", text: "" },
      { at: NOW - 50 * MIN, who: "t99", name: "gone", state: "blocked", text: "x".repeat(200) },
    ],
    byId, now: NOW,
  });
  assert.deepEqual(items.map((x) => [x.text.slice(0, 30), x.ago]), [
    ["2 · clean-view asked for permi", "5m"],
    ["1 · audit finished: Audit", "30m"],
    [`gone blocked: ${"x".repeat(16)}`, "50m"],
  ]);
  assert.ok(items[2].text.endsWith("…"));
  const many = getActivity({ activity: Array.from({ length: 30 }, (_, i) => ({ at: iso(i * MIN), who: "t42", what: `step ${i}` })), reports: [], byId, now: NOW });
  assert.equal(many.length, ACTIVITY_SHOWN);
  assert.equal(many[0].text, "1 · audit step 0");
});

test("first prompt skips meta, commands and empty entries", () => {
  assert.equal(getFirstPrompt({ entries: [
    { text: "<command-name>/clear</command-name>" },
    { text: "Caveat: the messages below" },
    { text: "  ", isMeta: false },
    { text: "hidden", isMeta: true },
    { text: " Lead the redesign \n" },
    { text: "later" },
  ] }), "Lead the redesign");
  assert.equal(getFirstPrompt({ entries: [] }), null);
});

test("time formats: ISO values format, demo strings pass through", () => {
  assert.equal(formatAgo({ value: iso(20_000), now: NOW }), "just now");
  assert.equal(formatAgo({ value: iso(9 * MIN), now: NOW }), "9 min ago");
  assert.equal(formatAgo({ value: iso(60 * MIN), now: NOW }), "1 hour ago");
  assert.equal(formatAgo({ value: iso(5 * 60 * MIN), now: NOW }), "5 hours ago");
  assert.equal(formatAgo({ value: iso(3 * 24 * 60 * MIN), now: NOW }), "3 days ago");
  assert.equal(formatAgo({ value: "9 min ago", now: NOW }), "9 min ago");
  assert.equal(formatDay("2026-12-17T12:00:00.000Z"), "Dec 17");
  assert.equal(formatDay("Dec 17"), "Dec 17");
  assert.equal(formatDay(undefined), "");
  assert.equal(formatShortAgo({ value: iso(11 * MIN), now: NOW }), "11m");
  assert.equal(formatShortAgo({ value: "11m", now: NOW }), "11m");
});
