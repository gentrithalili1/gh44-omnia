import { test } from "node:test";
import assert from "node:assert/strict";
import { getResumeRows } from "../gh44-omnia/mods/gh44-desk/model/emptyDesk.js";

const NOW = 100 * 60_000;
const m = (id, { root = id, state = "idle", ago = 0, reason = null, space = "s1" } = {}) => ({ id, root, label: id, state, reason, space, since: NOW - ago * 60_000 });
const worldOf = (members) => ({ members, spaces: [{ id: "s1", name: "gh44-theme" }], now: NOW });

test("empty desk: teams that wait come first, oldest wait on top, then the latest change", () => {
  const { rows } = getResumeRows({ world: worldOf([
    m("old", { ago: 50 }), m("fresh", { state: "working", ago: 1 }),
    m("asks", { state: "needs", ago: 2, reason: "Permission" }), m("stuck", { state: "blocked", ago: 9, reason: "Error" }),
  ]) });
  assert.deepEqual(rows.map((r) => r.id), ["stuck", "asks", "fresh", "old"]);
  assert.deepEqual(rows.map((r) => r.detail), ["Error", "Permission", "theme", "theme"]);
  assert.deepEqual(rows.map((r) => r.time), ["9m", "2m", "1m", "50m"]);
});

test("empty desk: a team is one row; it opens the sub agent that waits", () => {
  const { rows } = getResumeRows({ world: worldOf([m("lead", { state: "working", ago: 3 }), m("kid", { root: "lead", state: "needs", ago: 5 })]) });
  assert.equal(rows.length, 1);
  assert.deepEqual({ id: rows[0].id, openId: rows[0].openId, detail: rows[0].detail, isLead: rows[0].isLead }, { id: "lead", openId: "kid", detail: "Needs you", isLead: true });
});

test("empty desk: five rows at most, the rest counted; none without agents", () => {
  const { rows, restCount } = getResumeRows({ world: worldOf(["a", "b", "c", "d", "e", "f", "g"].map((id) => m(id))) });
  assert.equal(rows.length, 5);
  assert.equal(restCount, 2);
  assert.deepEqual(getResumeRows({ world: worldOf([]) }), { rows: [], restCount: 0 });
});

test("empty desk: an idle team with an unseen turn shows as done; a working one stays working", () => {
  const world = worldOf([m("a", { ago: 1 }), m("b", { state: "working", ago: 2 }), m("c", { ago: 3 })]);
  assert.deepEqual(getResumeRows({ world, unseen: new Set(["a", "b"]) }).rows.map((r) => r.state), ["done", "working", "idle"]);
});
