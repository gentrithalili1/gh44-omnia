import { test } from "node:test";
import assert from "node:assert/strict";
import { isUnseen, getUnseen, markSeen, getSeenUpdate, getTurns, getSeenStageId, withSeenDone } from "../gh44-omnia/mods/gh44-desk/model/unseen.js";

test("unseen: the turn moved since it was last on the stage, and it is not on the stage now", () => {
  assert.equal(isUnseen({ turn: 3, seenAt: 2, isOnStage: false }), true);
  assert.equal(isUnseen({ turn: 2, seenAt: 2, isOnStage: false }), false);
  assert.equal(isUnseen({ turn: 3, seenAt: 2, isOnStage: true }), false, "the stage member is being seen");
  assert.equal(isUnseen({ turn: 5, seenAt: undefined, isOnStage: false }), false, "an agent Desk has not met yet");
});

test("turns: hc's turn per address, 0 when missing", () => {
  assert.deepEqual(getTurns({ terminals: [{ address: "t1", turn: 4 }, { address: "t2" }, { address: "t3", turn: null }] }), { t1: 4, t2: 0, t3: 0 });
});

test("getUnseen lists every address whose turn passed its seen turn, except the stage member", () => {
  const turns = { a: 2, b: 1, c: 5, d: 1 };
  const seen = { a: 1, b: 1, c: 4 };
  assert.deepEqual([...getUnseen({ seen, turns, stageId: null })].sort(), ["a", "c"]);
  assert.deepEqual([...getUnseen({ seen, turns, stageId: "c" })], ["a"]);
});

test("a first sight records every agent at its turn, so a fresh install shows no dots", () => {
  const turns = { a: 7, b: 0 };
  const next = getSeenUpdate({ seen: {}, turns, stageId: null });
  assert.deepEqual(next, { a: 7, b: 0 });
  assert.equal(getUnseen({ seen: next, turns, stageId: null }).size, 0);
});

test("a new agent gets its dot once it finishes its first turn", () => {
  const seen = getSeenUpdate({ seen: { a: 1 }, turns: { a: 1, n: 0 }, stageId: null });
  assert.deepEqual(seen, { a: 1, n: 0 });
  assert.deepEqual([...getUnseen({ seen, turns: { a: 1, n: 1 }, stageId: null })], ["n"]);
});

test("the stage member stays seen while there, so it has no dot after it leaves", () => {
  const next = getSeenUpdate({ seen: { a: 1, b: 1 }, turns: { a: 3, b: 2 }, stageId: "a" });
  assert.deepEqual(next, { a: 3, b: 1 });
  assert.deepEqual([...getUnseen({ seen: next, turns: { a: 3, b: 2 }, stageId: "b" })], []);
  assert.deepEqual([...getUnseen({ seen: next, turns: { a: 3, b: 2 }, stageId: null })], ["b"]);
});

test("getSeenUpdate is null when nothing changes, and drops gone agents", () => {
  assert.equal(getSeenUpdate({ seen: { a: 1 }, turns: { a: 2 }, stageId: null }), null, "a moved turn alone is not a write");
  assert.equal(getSeenUpdate({ seen: { a: 2 }, turns: { a: 2 }, stageId: "a" }), null);
  assert.deepEqual(getSeenUpdate({ seen: { a: 1, gone: 3 }, turns: { a: 2 }, stageId: null }), { a: 1 });
});

test("markSeen sets the given agents to their current turn and skips unknown ones", () => {
  assert.deepEqual(markSeen({ seen: { a: 1, b: 1 }, turns: { a: 4, b: 2 }, ids: ["a", "zz"] }), { a: 4, b: 1 });
  assert.deepEqual(markSeen({ seen: { a: 1, b: 1 }, turns: { a: 4, b: 2 }, ids: ["a", "b"] }), { a: 4, b: 2 }, "Mark all seen");
});

test("the seen stage member: a team tab's focus, else its root; nothing under a diff or on a shell tab", () => {
  assert.equal(getSeenStageId({ tab: { kind: "team", root: "r", focus: "f" } }), "f");
  assert.equal(getSeenStageId({ tab: { kind: "team", root: "r", focus: null } }), "r");
  assert.equal(getSeenStageId({ tab: { kind: "team", root: "r", focus: "f", diff: { file: "x" } } }), null);
  assert.equal(getSeenStageId({ tab: { kind: "shell", term: "t9" } }), null);
  assert.equal(getSeenStageId({ tab: null }), null);
});

test("done lasts only until seen: a seen done agent reads as idle, an unseen one stays done, others keep their state", () => {
  const world = { spaces: [], now: 0, members: [{ id: "a", state: "done" }, { id: "b", state: "done" }, { id: "c", state: "needs" }] };
  const out = withSeenDone({ world, unseen: new Set(["b"]) });
  assert.deepEqual(out.members.map((m) => [m.id, m.state]), [["a", "idle"], ["b", "done"], ["c", "needs"]]);
  assert.equal(withSeenDone({ world: out, unseen: new Set(["b"]) }), out);
});
