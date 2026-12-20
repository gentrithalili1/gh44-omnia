import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync, readFileSync, rmSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  getDemoDiffRows, getDiffRows, getLineLabel, getHunkLine, readFileDiffs, getFileStage, getHunkStages, getStageAction, getHunkSteps,
  toHunkPatch, getStageLabel, getHunkText, getDiffFailedText, getStagedText, getUnstagedText, getDiscardedText, dropGoneHunks,
  getDemoHunkStage, getHunkKey, countRows, APPLY_ARGS,
} from "../gh44-omnia/mods/gh44-desk/model/diff.js";
import { SECTION_MARK } from "../gh44-omnia/mods/gh44-desk/model/changes.js";
import { parseDiff } from "../gh44-omnia/mods/gh44-desk/lib/review/diff.js";
import { READ_FILE, RUN_OP, RESTORE, EXIT_CONFLICT } from "../gh44-omnia/mods/gh44-desk/io/diffScripts.js";
import { DEMO_SHARED } from "../gh44-omnia/mods/gh44-desk/model/demo.js";

// ---------- rows ----------

test("getLineLabel: removed lines by their old number, others by the new one", () => {
  assert.equal(getLineLabel({ kind: "del", o: 7, n: null }), "removed line 7");
  assert.equal(getLineLabel({ kind: "add", o: null, n: 9 }), "line 9");
  assert.equal(getLineLabel({ kind: "ctx", o: 3, n: 5 }), "line 5");
});

test("getDemoDiffRows numbers lines as desk.js diffLines does", () => {
  const rows = getDemoDiffRows({ rows: [["hunk", "@@ -12,2 +12,3 @@"], ["ctx", "a"], ["del", "b"], ["add", "c"], ["add", "d"], ["hunk", "@@ -40 +41 @@"], ["del", "x"]] });
  assert.deepEqual(rows.map((r) => (r.kind === "hunk" ? `h${r.hunk}` : `${r.kind}:${r.o}:${r.n}:${r.label}:${r.hunk}`)), [
    "h0", "ctx:12:12:line 12:0", "del:13:null:removed line 13:0", "add:null:13:line 13:0", "add:null:14:line 14:0",
    "h1", "del:40:null:removed line 40:1",
  ]);
});

test("getDemoDiffRows reads the comp's omnia-task diff from line 1", () => {
  const rows = getDemoDiffRows({ rows: DEMO_SHARED.diffs.omniaTask });
  assert.equal(rows[0].kind, "hunk");
  assert.equal(rows[1].kind === "hunk" ? "" : rows[1].label, "line 1");
});

const SAMPLE = [
  "diff --git a/src/a.js b/src/a.js",
  "index 1111111..2222222 100644",
  "--- a/src/a.js",
  "+++ b/src/a.js",
  "@@ -1,4 +1,4 @@",
  " one",
  "-two",
  "+TWO",
  " three",
  " four",
  "@@ -20,3 +20,4 @@ function x() {",
  " a",
  "+b",
  " c",
  " d",
  "",
].join("\n");

test("getDiffRows keeps git's line numbers and hunk indexes", () => {
  const rows = getDiffRows({ file: parseDiff(SAMPLE)[0] });
  assert.deepEqual(rows.map((r) => (r.kind === "hunk" ? r.text : `${r.kind}:${r.o}:${r.n}:${r.label}:${r.hunk}`)), [
    "@@ -1,4 +1,4 @@",
    "ctx:1:1:line 1:0", "del:2:null:removed line 2:0", "add:null:2:line 2:0", "ctx:3:3:line 3:0", "ctx:4:4:line 4:0",
    "@@ -20,3 +20,4 @@ function x() {",
    "ctx:20:20:line 20:1", "add:null:21:line 21:1", "ctx:21:22:line 22:1", "ctx:22:23:line 23:1",
  ]);
  assert.deepEqual(getDiffRows({ file: null }), []);
});

test("getHunkLine names a hunk's first changed line", () => {
  const rows = getDiffRows({ file: parseDiff(SAMPLE)[0] });
  assert.equal(getHunkLine({ rows, hunk: 0 }), 2);
  assert.equal(getHunkLine({ rows, hunk: 1 }), 21);
});

test("toHunkPatch writes one hunk as git printed it", () => {
  const file = parseDiff(SAMPLE)[0];
  assert.equal(toHunkPatch({ file, hunk: 1 }), [
    "diff --git a/src/a.js b/src/a.js", "--- a/src/a.js", "+++ b/src/a.js", "@@ -20,3 +20,4 @@ function x() {", " a", "+b", " c", " d", "",
  ].join("\n"));
  assert.throws(() => toHunkPatch({ file, hunk: 5 }), /no hunk 5/);
});

test("readFileDiffs reads the reader's sections", () => {
  const text = `${SECTION_MARK}head\n${SAMPLE}${SECTION_MARK}staged\n${SECTION_MARK}unstaged\n${SAMPLE}${SECTION_MARK}tracked\n1\n`;
  const d = readFileDiffs({ text });
  assert.equal(d.head?.path, "src/a.js");
  assert.equal(d.staged, null);
  assert.equal(d.isTracked, true);
  assert.equal(getFileStage(d), "unstaged");
  assert.deepEqual(getHunkStages(d), ["unstaged", "unstaged"]);
});

test("labels and copy", () => {
  assert.equal(getStageLabel("staged"), "Unstage");
  assert.equal(getStageLabel("partial"), "Stage");
  assert.equal(getStageAction("staged"), "unstage");
  assert.equal(getStageAction("partial"), "stage");
  assert.equal(getStagedText({ path: "a/b.js" }), "Staged a/b.js.");
  assert.equal(getUnstagedText({ path: "a/b.js" }), "Unstaged a/b.js.");
  assert.equal(getDiscardedText({ path: "a/b.js" }), "Discarded the changes in b.js.");
  assert.equal(getHunkText({ action: "discard", path: "a/b.js", line: 4 }), "Discarded the hunk at line 4 of b.js.");
  assert.throws(() => getHunkText({ action: /** @type {any} */ ("nope"), path: "x", line: 1 }), /unknown hunk action/);
  assert.equal(getDiffFailedText({ verb: "stage the hunk", path: "a/b.js", reason: "conflict", message: "x" }),
    "Could not stage the hunk in b.js: the file changed since the diff was read.");
  assert.equal(getDiffFailedText({ verb: "stage the file", path: "b.js", reason: "failed", message: "fatal: nope\nmore" }), "Could not stage the file in b.js: fatal: nope");
});

test("demo state: gone hunks drop out, staged hunks and files read staged", () => {
  const rows = getDemoDiffRows({ rows: [["hunk", "@@ -1 +1 @@"], ["add", "a"], ["hunk", "@@ -9 +9 @@"], ["del", "b"]] });
  const state = { gone: { [getHunkKey({ path: "f", hunk: 0 })]: true }, hunks: { "f#1": "staged" } };
  assert.deepEqual(dropGoneHunks({ rows, path: "f", state }).map((r) => r.kind), ["hunk", "del"]);
  assert.equal(getDemoHunkStage({ path: "f", hunk: 1, state }), "staged");
  assert.equal(getDemoHunkStage({ path: "f", hunk: 0, state: { staged: { f: true } } }), "staged");
  assert.equal(getDemoHunkStage({ path: "f", hunk: 0, state: null }), "unstaged");
  assert.deepEqual(countRows(rows), { add: 1, del: 1 });
});

// ---------- against real git ----------

const hasGit = spawnSync("git", ["--version"]).status === 0;

const makeRepo = () => {
  const dir = mkdtempSync(join(tmpdir(), "desk-diff-"));
  const git = (...args) => execFileSync("git", args, { cwd: dir, encoding: "utf8" });
  git("init", "-q");
  git("config", "user.email", "t@example.com");
  git("config", "user.name", "t");
  git("config", "commit.gpgsign", "false");
  const lines = Array.from({ length: 30 }, (_, i) => `line ${i + 1}`);
  writeFileSync(join(dir, "f.txt"), `${lines.join("\n")}\n`);
  git("add", "f.txt");
  git("commit", "-q", "-m", "base");
  return { dir, git, lines };
};

/** @param {{ script: string, args: string[] }} params */
const bash = ({ script, args }) => spawnSync("bash", ["-c", script, "bash", ...args], { encoding: "utf8" });

const read = ({ dir, path }) => readFileDiffs({ text: bash({ script: READ_FILE, args: [dir, path] }).stdout });

/** Runs getHunkSteps' steps through RUN_OP, as io/diff.js does. */
const runSteps = ({ dir, path, steps, op = "steps" }) => bash({ script: RUN_OP, args: [dir, path, op, ...steps.flatMap((s) => [s.args.join(" "), s.patch])] });

/** Two hunks: line 2 changed, line 25 changed. */
const editTwoHunks = ({ dir, lines }) => {
  const next = [...lines];
  next[1] = "LINE 2";
  next[24] = "LINE 25";
  writeFileSync(join(dir, "f.txt"), `${next.join("\n")}\n`);
};

test("stage, unstage and discard one hunk on a real repo, with the snapshot undo", { skip: !hasGit }, () => {
  const { dir, git, lines } = makeRepo();
  try {
    editTwoHunks({ dir, lines });
    let d = read({ dir, path: "f.txt" });
    assert.equal(d.head?.hunks.length, 2);
    assert.deepEqual(getHunkStages(d), ["unstaged", "unstaged"]);

    // Stage the second hunk: only line 25 goes to the index.
    let r = runSteps({ dir, path: "f.txt", steps: getHunkSteps({ ...d, hunk: 1, action: "stage" }) });
    assert.equal(r.status, 0, r.stderr);
    assert.match(git("diff", "--cached"), /\+LINE 25/);
    assert.doesNotMatch(git("diff", "--cached"), /LINE 2\n/);
    d = read({ dir, path: "f.txt" });
    assert.deepEqual(getHunkStages(d), ["unstaged", "staged"]);
    assert.equal(getFileStage(d), "partial");

    // Undo: the snapshot puts the index entry back.
    const [entry, backup, had] = r.stdout.split("\n");
    r = bash({ script: RESTORE, args: [dir, "f.txt", entry, backup, had] });
    assert.equal(r.status, 0, r.stderr);
    assert.equal(git("diff", "--cached"), "");

    // Stage the first, then unstage it again by hunk.
    d = read({ dir, path: "f.txt" });
    assert.equal(runSteps({ dir, path: "f.txt", steps: getHunkSteps({ ...d, hunk: 0, action: "stage" }) }).status, 0);
    d = read({ dir, path: "f.txt" });
    assert.deepEqual(getHunkStages(d), ["staged", "unstaged"]);
    r = runSteps({ dir, path: "f.txt", steps: getHunkSteps({ ...d, hunk: 0, action: "unstage" }) });
    assert.equal(r.status, 0, r.stderr);
    assert.equal(git("diff", "--cached"), "");

    // Stage the first, then discard it: the index and the worktree lose it, the other hunk stays.
    d = read({ dir, path: "f.txt" });
    runSteps({ dir, path: "f.txt", steps: getHunkSteps({ ...d, hunk: 0, action: "stage" }) });
    d = read({ dir, path: "f.txt" });
    r = runSteps({ dir, path: "f.txt", op: "steps-discard", steps: getHunkSteps({ ...d, hunk: 0, action: "discard" }) });
    assert.equal(r.status, 0, r.stderr);
    const text = readFileSync(join(dir, "f.txt"), "utf8");
    assert.match(text, /^line 1\nline 2\n/);
    assert.match(text, /LINE 25/);
    assert.equal(git("diff", "--cached"), "");

    // Undo the discard: the file and the index come back as they were.
    const snap = r.stdout.split("\n");
    assert.equal(snap[2], "1");
    r = bash({ script: RESTORE, args: [dir, "f.txt", snap[0], snap[1], snap[2]] });
    assert.equal(r.status, 0, r.stderr);
    assert.match(readFileSync(join(dir, "f.txt"), "utf8"), /LINE 2\n/);
    assert.match(git("diff", "--cached"), /\+LINE 2\n/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("a hunk that changed since the read is refused and nothing changes", { skip: !hasGit }, () => {
  const { dir, git, lines } = makeRepo();
  try {
    editTwoHunks({ dir, lines });
    const d = read({ dir, path: "f.txt" });
    // The agent edits the line again after the read.
    const next = [...lines];
    next[1] = "LINE 2 again";
    next[24] = "LINE 25";
    writeFileSync(join(dir, "f.txt"), `${next.join("\n")}\n`);
    const r = runSteps({ dir, path: "f.txt", op: "steps-discard", steps: getHunkSteps({ ...d, hunk: 0, action: "discard" }) });
    assert.equal(r.status, EXIT_CONFLICT);
    assert.match(readFileSync(join(dir, "f.txt"), "utf8"), /LINE 2 again/);
    assert.equal(git("diff", "--cached"), "");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("a new untracked file: stage by hunk adds it, discard file removes it and undo brings it back", { skip: !hasGit }, () => {
  const { dir, git } = makeRepo();
  try {
    writeFileSync(join(dir, "new.txt"), "a\nb\n");
    let d = read({ dir, path: "new.txt" });
    assert.equal(d.isTracked, false);
    assert.equal(d.head?.status, "A");
    assert.equal(getFileStage(d), "unstaged");
    let r = runSteps({ dir, path: "new.txt", steps: getHunkSteps({ ...d, hunk: 0, action: "stage" }) });
    assert.equal(r.status, 0, r.stderr);
    assert.match(git("diff", "--cached", "--name-only"), /new\.txt/);
    d = read({ dir, path: "new.txt" });
    assert.equal(getFileStage(d), "staged");

    r = bash({ script: RUN_OP, args: [dir, "new.txt", "discard"] });
    assert.equal(r.status, 0, r.stderr);
    assert.equal(existsSync(join(dir, "new.txt")), false);
    assert.equal(git("diff", "--cached", "--name-only"), "");

    const [entry, backup, had] = r.stdout.split("\n");
    r = bash({ script: RESTORE, args: [dir, "new.txt", entry, backup, had] });
    assert.equal(r.status, 0, r.stderr);
    assert.equal(readFileSync(join(dir, "new.txt"), "utf8"), "a\nb\n");
    assert.match(git("diff", "--cached", "--name-only"), /new\.txt/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("stage and unstage the whole file", { skip: !hasGit }, () => {
  const { dir, git, lines } = makeRepo();
  try {
    editTwoHunks({ dir, lines });
    let r = bash({ script: RUN_OP, args: [dir, "f.txt", "stage"] });
    assert.equal(r.status, 0, r.stderr);
    assert.equal(getFileStage(read({ dir, path: "f.txt" })), "staged");
    assert.deepEqual(getHunkStages(read({ dir, path: "f.txt" })), ["staged", "staged"]);
    r = bash({ script: RUN_OP, args: [dir, "f.txt", "unstage"] });
    assert.equal(r.status, 0, r.stderr);
    assert.equal(git("diff", "--cached"), "");
    // Undo of the unstage: staged again.
    const [entry, backup, had] = r.stdout.split("\n");
    bash({ script: RESTORE, args: [dir, "f.txt", entry, backup, had] });
    assert.equal(getFileStage(read({ dir, path: "f.txt" })), "staged");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("discard a tracked file with staged and unstaged parts, then undo", { skip: !hasGit }, () => {
  const { dir, git, lines } = makeRepo();
  try {
    editTwoHunks({ dir, lines });
    const d = read({ dir, path: "f.txt" });
    runSteps({ dir, path: "f.txt", steps: getHunkSteps({ ...d, hunk: 0, action: "stage" }) });
    const before = readFileSync(join(dir, "f.txt"), "utf8");
    const cachedBefore = git("diff", "--cached");
    let r = bash({ script: RUN_OP, args: [dir, "f.txt", "discard"] });
    assert.equal(r.status, 0, r.stderr);
    assert.equal(readFileSync(join(dir, "f.txt"), "utf8"), `${lines.join("\n")}\n`);
    assert.equal(git("status", "--porcelain"), "");
    const [entry, backup, had] = r.stdout.split("\n");
    r = bash({ script: RESTORE, args: [dir, "f.txt", entry, backup, had] });
    assert.equal(r.status, 0, r.stderr);
    assert.equal(readFileSync(join(dir, "f.txt"), "utf8"), before);
    assert.equal(git("diff", "--cached"), cachedBefore);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("APPLY_ARGS keep zero context for index steps and context for the worktree reverse", () => {
  assert.ok(APPLY_ARGS.accept.includes("--unidiff-zero"));
  assert.deepEqual(APPLY_ARGS.reverseHunk, ["-R"]);
});
