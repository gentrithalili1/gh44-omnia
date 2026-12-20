import { test } from "node:test";
import assert from "node:assert/strict";
import {
  getMemberState, getWaitText, isAttention, getQuietTrack, getQuietAddresses, QUIET_AFTER_MS, REPORT_LABEL, DESK_STATES, STATE_RANK,
} from "../gh44-omnia/mods/gh44-desk/model/states.js";

const MIN = 60_000;

test("blocked on a permission or a question needs you, with the reason tag and the agent's words", () => {
  assert.deepEqual(
    getMemberState({ status: "blocked", report: { app: "claude-code", state: "blocked", kind: "permission", msg: "approve Bash: touch x" }, statusMs: 5 }),
    { state: "needs", reason: "Permission", msg: "approve Bash: touch x", since: 5 },
  );
  assert.equal(getMemberState({ status: "blocked", report: { state: "blocked", kind: "question", msg: "answer: Red?" } }).reason, "Question");
  assert.equal(getMemberState({ status: "blocked", report: { state: "blocked", kind: "auth" } }).reason, "Sign in");
  // Blocked with no kind still waits on the person, with no tag.
  assert.deepEqual(getMemberState({ status: "blocked", report: null }), { state: "needs", reason: null, msg: null, since: null });
});

test("hc's error is the red Blocked, from the status word or the report", () => {
  assert.deepEqual(getMemberState({ status: "error", report: { state: "error", msg: "API Error: 500" } }), { state: "blocked", reason: "Error", msg: "API Error: 500", since: null });
  assert.equal(getMemberState({ status: "idle", report: { state: "error" } }).state, "blocked");
});

test("a finished turn whose last report was blocked is red; once it works again the label is stale", () => {
  const labels = { [REPORT_LABEL]: "blocked" };
  assert.deepEqual(getMemberState({ status: "done", labels }), { state: "blocked", reason: "Question", msg: null, since: null });
  assert.equal(getMemberState({ status: "idle", labels }).state, "blocked");
  assert.equal(getMemberState({ status: "working", labels }).state, "working");
  assert.equal(getMemberState({ status: "done", labels: { [REPORT_LABEL]: "done" } }).state, "done");
});

test("working, quiet, done and idle map through; shells-only working is idle; unknown words are idle", () => {
  assert.equal(getMemberState({ status: "working", report: { state: "working", msg: "Running ls" } }).state, "working");
  assert.equal(getMemberState({ status: "working", isQuiet: true }).state, "quiet");
  assert.equal(getMemberState({ status: "working", report: { state: "working", msg: "2 shells still running" } }).state, "idle");
  assert.equal(getMemberState({ status: "done" }).state, "done");
  assert.equal(getMemberState({ status: "idle" }).state, "idle");
  assert.equal(getMemberState({ status: "weird" }).state, "idle");
  assert.equal(getMemberState({ status: undefined }).state, "idle");
  assert.equal(getMemberState({ status: "working", report: { msg: "   " } }).msg, null);
});

test("every state has a rank; needs and blocked are attention", () => {
  for (const s of DESK_STATES) assert.equal(typeof STATE_RANK[s], "number", s);
  assert.ok(STATE_RANK.needs < STATE_RANK.blocked && STATE_RANK.blocked < STATE_RANK.working, "round 8: needs you, then an error");
  assert.equal(isAttention("needs"), true);
  assert.equal(isAttention("blocked"), true);
  assert.equal(isAttention("working"), false);
});

test("wait time reads like the comp: minutes, hours, days", () => {
  const now = 1_000_000_000;
  assert.equal(getWaitText({ since: now - 30_000, now }), "0m");
  assert.equal(getWaitText({ since: now - 6 * MIN, now }), "6m");
  assert.equal(getWaitText({ since: now - 59 * MIN, now }), "59m");
  assert.equal(getWaitText({ since: now - 61 * MIN, now }), "1h");
  assert.equal(getWaitText({ since: now - 49 * 60 * MIN, now }), "2d");
  assert.equal(getWaitText({ since: null, now }), "");
  assert.equal(getWaitText({ since: now + 5000, now }), "0m");
});

test("quiet: the same lines and msg for 10 minutes; a change or a stop starts over", () => {
  let track = getQuietTrack({ track: {}, reads: [{ address: "t1", text: "a", msg: "m" }, { address: "t2", text: "x" }], now: 0 });
  track = getQuietTrack({ track, reads: [{ address: "t1", text: "a", msg: "m" }, { address: "t2", text: "y" }], now: 5 * MIN });
  assert.deepEqual(getQuietAddresses({ track, now: QUIET_AFTER_MS - 1 }), []);
  assert.deepEqual(getQuietAddresses({ track, now: QUIET_AFTER_MS }), ["t1"]);
  // A new msg counts as output.
  const moved = getQuietTrack({ track, reads: [{ address: "t1", text: "a", msg: "other" }], now: QUIET_AFTER_MS });
  assert.deepEqual(getQuietAddresses({ track: moved, now: QUIET_AFTER_MS + 1 }), []);
  // An agent no longer working drops out.
  assert.deepEqual(Object.keys(getQuietTrack({ track, reads: [], now: QUIET_AFTER_MS })), []);
});
