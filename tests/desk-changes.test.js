import { test } from "node:test";
import assert from "node:assert/strict";
import {
  splitSections, parseStatus, parseNumstat, parseLog, getWorktreeChanges, parseEditCalls, toRepoPaths, parseTranscriptRead,
  getGroupStatus, getChangeGroups, fromDemoGroups, getChangesSummary, getNoChanges, splitPath, getGroupViews, setTabDiff, getDiffPath,
  getSendStep, getQueueStep, getSentText, getQueuedText, getSendFailedText, fitPath, STATUS_TEXT, SECTION_MARK, COMMIT_MARK,
} from "../gh44-omnia/mods/gh44-desk/model/changes.js";
import { getRightBadges } from "../gh44-omnia/mods/gh44-desk/model/badges.js";
import { DEMO_SHARED } from "../gh44-omnia/mods/gh44-desk/model/demo.js";

const ROOT = "/repo";

/** The reader script's output for one worktree. */
const sections = ({ status = "", numstat = "", added = "", log = "" } = {}) =>
  `${SECTION_MARK}root\n${ROOT}\n${SECTION_MARK}status\n${status}\n${SECTION_MARK}numstat\n${numstat}${SECTION_MARK}new\n${added}${SECTION_MARK}log\n${log}`;

const member = (id, state = "working") => ({ id, state });

test("splitSections names each section", () => {
  assert.deepEqual(splitSections(`junk${SECTION_MARK}a\none\ntwo\n${SECTION_MARK}b\n${SECTION_MARK}c`), { a: "one\ntwo\n", b: "", c: "" });
  assert.deepEqual(splitSections(""), {});
});

test("parseStatus reads porcelain -z with new, deleted and renamed entries", () => {
  const text = [" M src/a.js", "?? d/n ew.js", "A  added.js", " D gone.js", "R  new.js", "old.js", ""].join("\0");
  assert.deepEqual(parseStatus(text), [
    { path: "src/a.js", isNew: false, isDeleted: false },
    { path: "d/n ew.js", isNew: true, isDeleted: false },
    { path: "added.js", isNew: true, isDeleted: false },
    { path: "gone.js", isNew: false, isDeleted: true },
    { path: "new.js", isNew: false, isDeleted: false },
  ]);
  // The section starts after a newline the script prints before numstat; a leading one is ignored too.
  assert.deepEqual(parseStatus("\n M x.js\0"), [{ path: "x.js", isNew: false, isDeleted: false }]);
});

test("parseNumstat counts lines, binary files as 0", () => {
  assert.deepEqual(parseNumstat("3\t1\ta.js\n-\t-\timg.png\nnoise\n"), { "a.js": { add: 3, del: 1 }, "img.png": { add: 0, del: 0 } });
});

test("parseLog splits commits newest first with their files", () => {
  const log = `${COMMIT_MARK}abc1234\n\n5\t0\tx.js\n2\t2\ty.js\n${COMMIT_MARK}def5678\n\n1\t0\tz.js\n`;
  assert.deepEqual(parseLog(log), [
    { sha: "abc1234", files: [{ path: "x.js", add: 5, del: 0 }, { path: "y.js", add: 2, del: 2 }] },
    { sha: "def5678", files: [{ path: "z.js", add: 1, del: 0 }] },
  ]);
  assert.deepEqual(parseLog(""), []);
});

test("getWorktreeChanges joins status with tracked and new counts", () => {
  const wt = getWorktreeChanges({ sections: splitSections(sections({
    status: [" M a.js", "?? n.js", ""].join("\0"), numstat: "4\t2\ta.js\n", added: "7\t0\tn.js\n", log: `${COMMIT_MARK}abc\n\n1\t0\tc.js\n`,
  })) });
  assert.deepEqual(wt, {
    root: ROOT,
    files: [{ path: "a.js", add: 4, del: 2, isNew: false }, { path: "n.js", add: 7, del: 0, isNew: true }],
    commits: [{ sha: "abc", files: [{ path: "c.js", add: 1, del: 0 }] }],
  });
  // Not a repo: the script prints nothing.
  assert.equal(getWorktreeChanges({ sections: splitSections("") }), null);
});

test("parseEditCalls and toRepoPaths keep the worktree's files once, in first-edit order", () => {
  const out = [
    '"name":"Edit","input":{"file_path":"/repo/b.js"',
    '"name":"Write","input":{"file_path":"/repo/src/a.js"',
    '"name":"MultiEdit","input":{"file_path":"/repo/b.js"',
    '"name":"Edit","input":{"file_path":"/elsewhere/c.js"',
    "garbage",
  ].join("\n");
  const paths = parseEditCalls(out);
  assert.deepEqual(paths, ["/repo/b.js", "/repo/src/a.js", "/elsewhere/c.js"]);
  assert.deepEqual(toRepoPaths({ paths, root: "/repo/" }), ["b.js", "src/a.js"]);
});

test("parseTranscriptRead gives the path, size and new edits; nothing found is null", () => {
  assert.deepEqual(parseTranscriptRead('/t/s.jsonl\n120\n"name":"Edit","input":{"file_path":"/repo/a.js"\n'), { path: "/t/s.jsonl", size: 120, paths: ["/repo/a.js"] });
  assert.deepEqual(parseTranscriptRead("/t/s.jsonl\n0\n"), { path: "/t/s.jsonl", size: 0, paths: [] });
  assert.equal(parseTranscriptRead(""), null);
  assert.equal(parseTranscriptRead("/t/s.jsonl\nnope\n"), null);
});

test("getGroupStatus: mid-turn is In progress, a finished turn is Ready; unknown throws", () => {
  for (const s of ["working", "quiet", "needs", "blocked"]) assert.equal(getGroupStatus(s), "working");
  for (const s of ["done", "idle"]) assert.equal(getGroupStatus(s), "ready");
  assert.throws(() => getGroupStatus("sleeping"), /unknown member state/);
});

const worktree = (over = {}) => ({ root: ROOT, files: [], commits: [], ...over });

test("getChangeGroups attributes files by each member's edits, in team order", () => {
  const read = {
    root: "t41",
    worktrees: { [ROOT]: worktree({ files: [
      { path: "a.js", add: 1, del: 0, isNew: false },
      { path: "b.js", add: 2, del: 1, isNew: true },
      { path: "c.js", add: 3, del: 0, isNew: false },
    ] }) },
    places: { t41: ROOT, t42: ROOT, t43: ROOT },
    edited: { t41: [], t42: ["c.js", "a.js"], t43: ["b.js"] },
  };
  const groups = getChangeGroups({ members: [member("t41"), member("t42", "done"), member("t43")], read });
  assert.deepEqual(groups.map((g) => [g.agent, g.status, g.files.map((f) => f.path)]), [
    ["t42", "ready", ["c.js", "a.js"]],
    ["t43", "working", ["b.js"]],
  ]);
  assert.equal(groups[0].worktree, ROOT);
});

test("getChangeGroups gives a file both edited to the later member, unknown files to the worktree's first", () => {
  const read = {
    root: "t41",
    worktrees: { [ROOT]: worktree({ files: [{ path: "shared.js", add: 1, del: 0, isNew: false }, { path: "gen.js", add: 9, del: 0, isNew: true }] }) },
    places: { t41: ROOT, t42: ROOT },
    edited: { t41: ["shared.js"], t42: ["shared.js"] },
  };
  const groups = getChangeGroups({ members: [member("t41", "idle"), member("t42")], read });
  assert.deepEqual(groups.map((g) => [g.agent, g.files.map((f) => f.path)]), [["t41", ["gen.js"]], ["t42", ["shared.js"]]]);
});

test("getChangeGroups: a member with no transcript still owns its own worktree's changes", () => {
  const read = {
    root: "t41",
    worktrees: { "/wt": worktree({ root: "/wt", files: [{ path: "x.js", add: 1, del: 1, isNew: false }] }), [ROOT]: worktree() },
    places: { t41: ROOT, t42: "/wt" },
    edited: { t41: null, t42: null },
  };
  assert.deepEqual(getChangeGroups({ members: [member("t41"), member("t42", "done")], read }).map((g) => [g.agent, g.status]), [["t42", "ready"]]);
});

test("getChangeGroups: all edits committed shows Committed with the newest sha and summed counts", () => {
  const read = {
    root: "t41",
    worktrees: { [ROOT]: worktree({ commits: [
      { sha: "new1234", files: [{ path: "a.js", add: 2, del: 1 }, { path: "other.js", add: 5, del: 0 }] },
      { sha: "old5678", files: [{ path: "a.js", add: 10, del: 0 }, { path: "b.js", add: 3, del: 0 }] },
    ] }) },
    places: { t42: ROOT },
    edited: { t42: ["a.js", "b.js"] },
  };
  const [g] = getChangeGroups({ members: [member("t42", "idle")], read });
  assert.equal(g.status, "committed");
  assert.equal(g.commit, "new1234");
  assert.deepEqual(g.files, [{ path: "a.js", add: 12, del: 1, isNew: false }, { path: "b.js", add: 3, del: 0, isNew: false }]);
});

test("getChangeGroups: no read, no place or nothing touched gives no group", () => {
  assert.deepEqual(getChangeGroups({ members: [member("t1")], read: null }), []);
  const read = { root: "t1", worktrees: { [ROOT]: worktree() }, places: { t1: ROOT }, edited: { t1: ["a.js"] } };
  assert.deepEqual(getChangeGroups({ members: [member("t1"), member("t2")], read }), []);
});

test("the comp's demo changes: summary, statuses and the file badge", () => {
  const groups = fromDemoGroups(DEMO_SHARED.changes.T1);
  assert.equal(getChangesSummary({ groups }), "6 files from 4 agents · 1 ready for review");
  assert.deepEqual(groups.map((g) => [g.agent, g.status, g.commit]), [["t44", "ready", null], ["t43", "working", null], ["t45", "working", null], ["t42", "committed", "0c3d929"]]);
  assert.deepEqual(getRightBadges({ groups }).changes, { files: 6, badge: { kind: "count", n: 6 } });
  assert.deepEqual(fromDemoGroups(null), []);
});

test("getChangesSummary counts in the singular too and drops a zero ready", () => {
  const one = [{ agent: "t1", status: "working", commit: null, worktree: null, files: [{ path: "a", add: 1, del: 0, isNew: false }] }];
  assert.equal(getChangesSummary({ groups: one }), "1 file from 1 agent");
});

test("getNoChanges is the comp's empty state", () => {
  assert.deepEqual(getNoChanges({ name: "Omnia redesign" }), {
    title: "No changes yet",
    text: "Omnia redesign has not edited files in its worktree. Changes show here per agent, with a status per agent: In progress, Ready for review, Committed.",
  });
});

test("splitPath and getGroupViews: dir and name, current file, pending comments, Ask for a PR when ready", () => {
  assert.deepEqual(splitPath("gh44-omnia/bin/omnia-task"), { dir: "gh44-omnia/bin/", name: "omnia-task" });
  assert.deepEqual(splitPath("README.md"), { dir: "", name: "README.md" });
  const groups = fromDemoGroups(DEMO_SHARED.changes.T1);
  const views = getGroupViews({ groups, current: "tests/omnia-task.test.js", pending: { t44: [{ path: "tests/omnia-task.test.js" }, { path: "tests/omnia-task.test.js" }] } });
  assert.equal(views[0].statusText, STATUS_TEXT.ready);
  assert.equal(views[0].canAskPr, true);
  assert.equal(views[0].pending, 2);
  assert.deepEqual(views[0].files[1], { dir: "tests/", name: "omnia-task.test.js", path: "tests/omnia-task.test.js", add: 64, del: 0, isCurrent: true, pending: 2 });
  assert.equal(views[0].files[0].isCurrent, false);
  assert.equal(views[1].canAskPr, false);
  assert.equal(views[3].statusText, "Committed");
});

test("setTabDiff and getDiffPath put a file's diff on one tab", () => {
  const tabs = [{ id: "a", kind: "team" }, { id: "b", kind: "team" }];
  const next = setTabDiff({ tabs, id: "b", diff: { path: "x.js", author: "t2", worktree: ROOT } });
  assert.deepEqual(next[1].diff, { path: "x.js", author: "t2", worktree: ROOT });
  assert.equal(next[0].diff, undefined);
  assert.equal(getDiffPath(next[1]), "x.js");
  assert.equal(getDiffPath(next[0]), null);
  assert.equal(getDiffPath(null), null);
});

test("getSendStep and getQueueStep: send at the end of a turn, queue mid-turn, fail when gone", () => {
  assert.equal(getSendStep({ state: "idle" }), "send");
  assert.equal(getSendStep({ state: "done" }), "send");
  assert.equal(getSendStep({ state: "working" }), "queue");
  assert.equal(getSendStep({ state: "needs" }), "queue");
  assert.equal(getSendStep({ state: null }), "fail");
  const q = (terminal) => ({ terminal, text: "/gh44-create-pr", label: terminal });
  const step = getQueueStep({ queue: [q("t1"), q("t2"), q("t3")], members: [member("t1", "done"), member("t2", "working")] });
  assert.deepEqual(step, { send: [q("t1")], keep: [q("t2")], failed: [q("t3")] });
});

test("the send toasts", () => {
  assert.equal(getSentText({ text: "/gh44-create-pr", label: "3 · task-doc" }), "Sent /gh44-create-pr to 3 · task-doc.");
  assert.equal(getQueuedText({ text: "/gh44-create-pr", label: "3 · task-doc" }), "Queued /gh44-create-pr for 3 · task-doc: it goes when 3 · task-doc finishes its turn.");
  assert.equal(getSendFailedText({ text: "/gh44-create-pr", label: "x", reason: "it closed" }), "Could not send /gh44-create-pr to x: it closed");
});

test("fitPath cuts a long folder at its start and keeps the name whole", () => {
  assert.deepEqual(fitPath({ path: "gh44-omnia/mods/gh44-clean/main.js", maxChars: null }), { dir: "gh44-omnia/mods/gh44-clean/", name: "main.js" });
  assert.deepEqual(fitPath({ path: "gh44-omnia/mods/gh44-clean/main.js", maxChars: 40 }), { dir: "gh44-omnia/mods/gh44-clean/", name: "main.js" });
  assert.deepEqual(fitPath({ path: "gh44-omnia/mods/gh44-clean/main.js", maxChars: 24 }), { dir: "…mods/gh44-clean/", name: "main.js" });
  assert.deepEqual(fitPath({ path: "a/very-long-file-name.js", maxChars: 10 }), { dir: "…", name: "very-long-file-name.js" });
  assert.deepEqual(fitPath({ path: "very-long-file-name.js", maxChars: 10 }), { dir: "", name: "very-long-file-name.js" });
});
