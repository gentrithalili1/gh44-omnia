import { test } from "node:test";
import assert from "node:assert/strict";
import { getRightBadges, getOpenCount, getFileCount } from "../gh44-omnia/mods/gh44-desk/model/badges.js";

test("no task and no changes: both badges stay off (until slices 5.2 and 5.3)", () => {
  assert.deepEqual(getRightBadges({}), { overview: { open: 0, badge: null }, changes: { files: 0, badge: null } });
  assert.deepEqual(getRightBadges({ task: null, groups: null }), getRightBadges({}));
});

test("Overview: a dot when decisions are open or blockers wait", () => {
  const task = { decisions: [{ state: "open" }, { state: "decided" }, { state: "open" }], blockers: ["needs a token"] };
  assert.equal(getOpenCount({ task }), 3);
  assert.deepEqual(getRightBadges({ task }).overview, { open: 3, badge: { kind: "dot" } });
  assert.equal(getRightBadges({ task: { decisions: [{ state: "decided" }], blockers: [] } }).overview.badge, null);
});

test("Changes: the count of changed files over every agent's group", () => {
  const groups = [{ files: [{}, {}] }, { files: [{}] }, { files: [] }];
  assert.equal(getFileCount({ groups }), 3);
  assert.deepEqual(getRightBadges({ groups }).changes, { files: 3, badge: { kind: "count", n: 3 } });
  assert.equal(getRightBadges({ groups: [{ files: [] }] }).changes.badge, null);
});
