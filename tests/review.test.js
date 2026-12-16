import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  parseDiff, filterFiles, filterPaths, readEditedFiles, nextAgent, countBlocks, needsRejectConfirm, toAnchor, isOutdated, placeDrafts, toRowKey,
  toReviewMessage, pickReviewSend, settleReviewSend, getSendStep, restoreReview, toBlockKey, findNewBlocks, getReviewBadge,
  locateAnchor, pickEditor, toOpenCommand, getEditorLabel, readEditorEnv, getOpenLine, toCommitMessage, toTicketId, toOpenPrSend, toHunkRange,
} from "../gh44-omnia/mods/gh44-omnia/review/state.js";

// Recorded with git in a repo of three tracked files and one new one: app.js has one hunk with two
// change blocks (b -> B, e -> E1 E2), pnpm-lock.yaml one line, src/old.js lost its last line, and
// src/new.js is untracked (git diff --no-index /dev/null).
const WORKTREE_DIFF = readFileSync(new URL("./fixtures/review-worktree.diff", import.meta.url), "utf8");

test("a recorded diff parses into files, hunks and change blocks: a hunk with two runs of +/- lines gives two blocks", () => {
  const files = parseDiff(WORKTREE_DIFF);
  assert.deepEqual(files.map((f) => [f.path, f.status, f.add, f.del]), [
    ["app.js", "M", 3, 2], ["pnpm-lock.yaml", "M", 1, 1], ["src/old.js", "M", 0, 1], ["src/new.js", "A", 2, 0],
  ]);
  const app = files[0];
  assert.equal(app.hunks.length, 1);
  assert.equal(app.blocks.length, 2);
  assert.deepEqual(app.blocks.map((b) => [b.oldLines, b.newLines]), [[["b"], ["B"]], [["e"], ["E1", "E2"]]]);
  // Line numbers: + and context rows by the new file, - rows by the old one.
  assert.deepEqual(app.hunks[0].rows.slice(0, 5).map((r) => [r.kind, r.text, r.kind === "-" ? r.oldNo : r.newNo, r.block]), [
    [" ", "a", 1, null], ["-", "b", 2, 0], ["+", "B", 2, 0], [" ", "c", 3, null], [" ", "d", 4, null],
  ]);
  assert.deepEqual(files[3].blocks.map((b) => [b.oldLines, b.newLines]), [[[], ["new", "file"]]]);
  assert.equal(countBlocks(files), 5);
  assert.deepEqual(parseDiff(""), []);
});

test("a hunk header reads as its new-side line range: L35–42, one line as L35, a delete-only hunk where its lines were", () => {
  /** @param {string} header */
  const range = (header) => toHunkRange({ header, symbol: "", rows: [] });
  assert.equal(range("@@ -35,6 +35,8 @@ interface Props {"), "L35–42");
  assert.equal(range("@@ -3 +3 @@"), "L3");
  assert.equal(range("@@ -10,2 +9,0 @@"), "L10");
  assert.equal(range("not a hunk"), "not a hunk");
});

test("refreshing with a new edit elsewhere keeps every untouched block's id, so the list and its scroll stay put", () => {
  const before = parseDiff(WORKTREE_DIFF);
  const after = parseDiff(WORKTREE_DIFF.replace("+two", "+three"));
  assert.deepEqual(after[0].blocks.map((b) => b.id), before[0].blocks.map((b) => b.id));
  assert.equal(new Set(before.flatMap((f) => f.blocks.map((b) => b.id))).size, 5);
});

test("the list keeps the files the agent edited; All files lists the rest read-only; reviewIgnore drops pnpm-lock.yaml from both", () => {
  const files = parseDiff(WORKTREE_DIFF);
  const ignore = ["pnpm-lock.yaml", "*.snap", "dist/**"];
  const edited = ["app.js", "src/new.js"];
  const own = filterFiles({ files, edited, isAll: false, ignore });
  assert.deepEqual(own.files.map((f) => f.path), ["app.js", "src/new.js"]);
  assert.deepEqual(own.others.map((f) => f.path), []);
  assert.equal(own.hiddenCount, 1);
  const all = filterFiles({ files, edited, isAll: true, ignore });
  assert.deepEqual(all.others.map((f) => f.path), ["src/old.js"]);
  // No transcript: every file is the agent's to review, still without the ignored ones.
  const none = filterFiles({ files, edited: null, isAll: false, ignore });
  assert.deepEqual(none.files.map((f) => f.path), ["app.js", "src/old.js", "src/new.js"]);
  // Globs: a name without a slash matches in any folder, ** spans folders.
  const deep = parseDiff(WORKTREE_DIFF.replaceAll("pnpm-lock.yaml", "web/pnpm-lock.yaml").replaceAll("src/old.js", "dist/a/old.js"));
  assert.deepEqual(filterFiles({ files: deep, edited: null, isAll: false, ignore }).files.map((f) => f.path), ["app.js", "src/new.js"]);
});

test("the files the agent edited come from its transcript's Edit, MultiEdit and Write calls, inside the repo, once each", () => {
  const output = [
    '"name":"Edit","input":{"file_path":"/repo/app.js"',
    '"name":"Write","input":{"file_path":"/repo/src/new.js"',
    '"name":"MultiEdit","input":{"file_path":"/repo/app.js"',
    '"name":"Write","input":{"file_path":"/tmp/scratch.md"',
    '"name":"Edit","input":{"file_path":"/repo/we\\"ird.js"',
    "garbage",
  ].join("\n");
  assert.deepEqual(readEditedFiles({ output, root: "/repo" }), ["app.js", "src/new.js", 'we"ird.js']);
});

test("the tab follows the focused agent and stays on it while the panel or a plain shell has focus", () => {
  const agentTab = { spaceId: "s1", tabId: "tab1", tabName: "plan", branch: "feat", folder: "/repo", terminal: "t7", isAgent: true, agent: null };
  const followed = nextAgent({ prev: null, focused: agentTab });
  assert.deepEqual(followed, { address: "t7", name: "plan", folder: "/repo", branch: "feat" });
  const shell = { ...agentTab, tabName: "zsh", terminal: "t9", isAgent: false };
  assert.equal(nextAgent({ prev: followed, focused: shell }), followed);
  assert.equal(nextAgent({ prev: followed, focused: null }), followed);
  assert.deepEqual(nextAgent({ prev: followed, focused: { ...agentTab, tabName: "impl", terminal: "t8" } }), { address: "t8", name: "impl", folder: "/repo", branch: "feat" });
  assert.equal(nextAgent({ prev: null, focused: shell }), null);
});

test("with shouldConfirmReject on, Reject all and a file's Reject ask first; a block's Reject never asks", () => {
  assert.equal(needsRejectConfirm({ scope: "all", shouldConfirmReject: true }), true);
  assert.equal(needsRejectConfirm({ scope: "file", shouldConfirmReject: true }), true);
  assert.equal(needsRejectConfirm({ scope: "block", shouldConfirmReject: true }), false);
  assert.equal(needsRejectConfirm({ scope: "all", shouldConfirmReject: false }), false);
});

test("new files to read: the edited ones (all with All files on or no transcript), never the ignored ones", () => {
  const paths = ["src/new.js", "notes.md", "web/pnpm-lock.yaml"];
  const ignore = ["pnpm-lock.yaml"];
  assert.deepEqual(filterPaths({ paths, edited: ["src/new.js"], isAll: false, ignore }), ["src/new.js"]);
  assert.deepEqual(filterPaths({ paths, edited: ["src/new.js"], isAll: true, ignore }), ["src/new.js", "notes.md"]);
  assert.deepEqual(filterPaths({ paths, edited: null, isAll: false, ignore }), ["src/new.js", "notes.md"]);
});

// app.js in the worktree after the recorded diff: a B c d E1 E2 f g h.
const APP_WORKTREE = "a\nB\nc\nd\nE1\nE2\nf\ng\nh\n";

/** @param {{ file: import("../gh44-omnia/mods/gh44-omnia/review/state.js").DiffFile, kind: string, text: string }} params */
const rowOf = ({ file, kind, text }) => file.hunks.flatMap((h) => h.rows).find((r) => r.kind === kind && r.text === text);

test("a shift-click range anchors to the new file's lines, - rows left out, either click order; a - row anchors to the old line", () => {
  const app = parseDiff(WORKTREE_DIFF)[0];
  const range = toAnchor({ file: app, from: rowOf({ file: app, kind: " ", text: "c" }), to: rowOf({ file: app, kind: "+", text: "E2" }) });
  assert.deepEqual(range, { path: "app.js", side: "new", start: 3, end: 6, lines: ["c", "d", "E1", "E2"] });
  assert.deepEqual(toAnchor({ file: app, from: rowOf({ file: app, kind: "+", text: "E2" }), to: rowOf({ file: app, kind: " ", text: "c" }) }), range);
  const removed = rowOf({ file: app, kind: "-", text: "e" });
  assert.deepEqual(toAnchor({ file: app, from: removed, to: removed }), { path: "app.js", side: "old", start: 5, end: 5, lines: ["e"] });
  // A removed line's range stays on its block's - rows.
  assert.deepEqual(toAnchor({ file: app, from: removed, to: rowOf({ file: app, kind: " ", text: "h" }) }), { path: "app.js", side: "old", start: 5, end: 5, lines: ["e"] });
});

test("a draft is outdated once its lines changed in the worktree or its - row left the diff; other lines changing or moving don't count", () => {
  const app = parseDiff(WORKTREE_DIFF)[0];
  const anchor = { path: "app.js", side: /** @type {const} */ ("new"), start: 3, end: 6, lines: ["c", "d", "E1", "E2"] };
  assert.equal(isOutdated({ anchor, fileText: APP_WORKTREE, file: app }), false);
  assert.equal(isOutdated({ anchor, fileText: APP_WORKTREE.replace("d\n", "D\n"), file: app }), true);
  assert.equal(isOutdated({ anchor, fileText: "a\nB\nc\nd\nE1\nE2\nh\nf\nG\n", file: app }), false);
  assert.equal(isOutdated({ anchor, fileText: null, file: app }), true);
  // Not read yet: not outdated.
  assert.equal(isOutdated({ anchor, fileText: undefined, file: app }), false);
  const removed = { path: "app.js", side: /** @type {const} */ ("old"), start: 5, end: 5, lines: ["e"] };
  assert.equal(isOutdated({ anchor: removed, fileText: APP_WORKTREE, file: app }), false);
  const restored = parseDiff(WORKTREE_DIFF.replace("-e\n+E1\n+E2\n", " e\n"))[0];
  assert.equal(isOutdated({ anchor: removed, fileText: APP_WORKTREE, file: restored }), true);
  assert.equal(isOutdated({ anchor: removed, fileText: APP_WORKTREE, file: undefined }), true);
});

test("a draft shows under its last row; once that row left the diff it is listed under its file, or loose when the file is not shown", () => {
  const files = parseDiff(WORKTREE_DIFF);
  const onRow = { id: "d1", text: "why?", anchor: { path: "app.js", side: /** @type {const} */ ("new"), start: 3, end: 6, lines: ["c", "d", "E1", "E2"] } };
  const gone = { id: "d2", text: "x", anchor: { path: "app.js", side: /** @type {const} */ ("new"), start: 40, end: 40, lines: ["z"] } };
  const loose = { id: "d3", text: "y", anchor: { path: "gone.js", side: /** @type {const} */ ("new"), start: 1, end: 1, lines: ["q"] } };
  const placed = placeDrafts({ drafts: [onRow, gone, loose], files });
  assert.deepEqual(placed.byRow.get(toRowKey({ path: "app.js", side: "new", line: 6 }))?.map((d) => d.id), ["d1"]);
  assert.deepEqual(placed.byFile.get("app.js")?.map((d) => d.id), ["d2"]);
  assert.deepEqual(placed.loose.map((d) => d.id), ["d3"]);
});

/** @param {{ id: string, path: string, side: "new" | "old", start: number, lines: string[], text: string }} params */
const draftOf = ({ id, path, side, start, lines, text }) => ({ id, text, anchor: { path, side, start, end: start + lines.length - 1, lines } });

test("the review message lists path:line, the snippet and the comment per draft, then what was rejected; removed and outdated lines say so", () => {
  const range = draftOf({ id: "d1", path: "app.js", side: "new", start: 3, lines: ["c", "d", "E1", "E2", "f", "g"], text: "Why two lines?" });
  const removed = draftOf({ id: "d2", path: "app.js", side: "old", start: 5, lines: ["e"], text: "Keep e" });
  const changed = draftOf({ id: "d3", path: "src/new.js", side: "new", start: 1, lines: ["new"], text: "Rename" });
  const text = toReviewMessage({
    branch: "feat/x",
    drafts: [{ draft: range, isOutdated: false }, { draft: removed, isOutdated: false }, { draft: changed, isOutdated: true }],
    rejected: [{ path: "pnpm-lock.yaml", line: 1, symbol: "" }, { path: "app.js", line: 2, symbol: "function go()" }],
  });
  assert.equal(text, [
    "Review of your changes on feat/x:",
    "",
    "app.js:3-8",
    "> c", "> d", "> E1", "> E2", "> f", "> …",
    "Why two lines?",
    "",
    "app.js:5 (removed line)",
    "> e",
    "Keep e",
    "",
    "src/new.js:1 (outdated, line changed)",
    "> new",
    "Rename",
    "",
    "Rejected, don't redo:",
    "- pnpm-lock.yaml:1",
    "- app.js:2 function go()",
    "",
  ].join("\n"));
  assert.equal(toReviewMessage({ branch: null, drafts: [{ draft: changed, isOutdated: false }], rejected: [] }), "Review of your changes:\n\nsrc/new.js:1\n> new\nRename\n");
  // A removed line whose - row left the diff says both.
  assert.equal(toReviewMessage({ branch: null, drafts: [{ draft: removed, isOutdated: true }], rejected: [] }), "Review of your changes:\n\napp.js:5 (removed line, outdated)\n> e\nKeep e\n");
});

test("Send to agent takes every draft and the rejected blocks not sent before; Send now takes only its comment, no rejected list", () => {
  const drafts = [
    draftOf({ id: "d1", path: "app.js", side: "new", start: 3, lines: ["c"], text: "a" }),
    draftOf({ id: "d2", path: "app.js", side: "new", start: 4, lines: ["d"], text: "b" }),
  ];
  const rejected = [{ id: "r1", path: "app.js", line: 2, symbol: "", isSent: true }, { id: "r2", path: "app.js", line: 5, symbol: "", isSent: false }];
  const all = pickReviewSend({ drafts, rejected, draftId: null });
  assert.deepEqual(all.drafts.map((d) => d.id), ["d1", "d2"]);
  assert.deepEqual(all.rejected.map((r) => r.id), ["r2"]);
  const one = pickReviewSend({ drafts, rejected, draftId: "d2" });
  assert.deepEqual(one.drafts.map((d) => d.id), ["d2"]);
  assert.deepEqual(one.rejected, []);
});

test("a sent review clears its drafts and marks its rejected blocks sent; a failed send keeps both as they were", () => {
  const drafts = [
    draftOf({ id: "d1", path: "app.js", side: "new", start: 3, lines: ["c"], text: "a" }),
    draftOf({ id: "d2", path: "app.js", side: "new", start: 4, lines: ["d"], text: "b" }),
  ];
  const rejected = [{ id: "r1", path: "app.js", line: 2, symbol: "", isSent: false }];
  const sent = pickReviewSend({ drafts, rejected, draftId: "d1" });
  assert.deepEqual(settleReviewSend({ drafts, rejected, sent, isSent: false }), { drafts, rejected });
  const afterOne = settleReviewSend({ drafts, rejected, sent, isSent: true });
  assert.deepEqual(afterOne.drafts.map((d) => d.id), ["d2"]);
  assert.deepEqual(afterOne.rejected.map((r) => r.isSent), [false]);
  const afterAll = settleReviewSend({ drafts, rejected, sent: pickReviewSend({ drafts, rejected, draftId: null }), isSent: true });
  assert.deepEqual(afterAll.drafts, []);
  assert.deepEqual(afterAll.rejected.map((r) => r.isSent), [true]);
});

test("a review goes at once to an idle or done agent, waits in the queue while it works, is held while it is blocked, and fails once it closed", () => {
  assert.equal(getSendStep({ status: "idle" }), "send");
  assert.equal(getSendStep({ status: "done" }), "send");
  assert.equal(getSendStep({ status: "working" }), "queue");
  assert.equal(getSendStep({ status: "blocked" }), "hold");
  assert.equal(getSendStep({ status: null }), "fail");
});

test("queuing a review takes its drafts out and counts its rejected blocks as named; Cancel puts both back", () => {
  const drafts = [
    draftOf({ id: "d1", path: "app.js", side: "new", start: 3, lines: ["c"], text: "a" }),
    draftOf({ id: "d2", path: "app.js", side: "new", start: 4, lines: ["d"], text: "b" }),
  ];
  const rejected = [{ id: "r1", path: "app.js", line: 2, symbol: "", isSent: false }];
  const sent = pickReviewSend({ drafts, rejected, draftId: null });
  const queued = settleReviewSend({ drafts, rejected, sent, isSent: true });
  assert.deepEqual(queued.drafts, []);
  // A draft added while it waits stays after the ones put back.
  const later = draftOf({ id: "d3", path: "app.js", side: "new", start: 7, lines: ["f"], text: "c" });
  const back = restoreReview({ drafts: [later], rejected: queued.rejected, sent });
  assert.deepEqual(back.drafts.map((d) => d.id), ["d1", "d2", "d3"]);
  assert.deepEqual(back.rejected, rejected);
});

// The recorded diff with app.js's lines shifted down by two lines added above its hunk (the same blocks, moved).
const MOVED_DIFF = WORKTREE_DIFF.replace("@@ -1,8 +1,9 @@", "@@ -3,8 +3,9 @@");

test("after a send, a block edited since is new and one that only moved is not; before the first send nothing is new", () => {
  const files = parseDiff(WORKTREE_DIFF);
  const seenKeys = new Set(files.flatMap((file) => file.blocks.map((block) => toBlockKey({ path: file.path, block }))));
  assert.deepEqual(findNewBlocks({ files: parseDiff(MOVED_DIFF), seenKeys }), new Set());
  const edited = parseDiff(WORKTREE_DIFF.replace("+E2", "+E3"));
  assert.deepEqual([...findNewBlocks({ files: edited, seenKeys })], [edited[0].blocks[1].id]);
  assert.deepEqual(findNewBlocks({ files: edited, seenKeys: null }), new Set());
});

test("the badge counts only the new blocks after a send; with none new, or before any send, it is the plain count", () => {
  const files = parseDiff(WORKTREE_DIFF);
  const seenKeys = new Set(files.flatMap((file) => file.blocks.map((block) => toBlockKey({ path: file.path, block }))));
  assert.deepEqual(getReviewBadge({ files: parseDiff(WORKTREE_DIFF.replace("+E2", "+E3").replace("+two", "+three")), seenKeys }), { count: 2, isNew: true });
  assert.deepEqual(getReviewBadge({ files, seenKeys }), { count: 5, isNew: false });
  assert.deepEqual(getReviewBadge({ files, seenKeys: null }), { count: 5, isNew: false });
});

test("lines added above a draft move it with its text: one match keeps it current and placed on its new row; changed text or two matches make it outdated", () => {
  const moved = parseDiff(MOVED_DIFF);
  const shiftedText = `x\ny\n${APP_WORKTREE}`;
  const range = { path: "app.js", side: /** @type {const} */ ("new"), start: 3, end: 6, lines: ["c", "d", "E1", "E2"] };
  assert.deepEqual(locateAnchor({ anchor: range, fileText: shiftedText, file: moved[0] }), { anchor: { ...range, start: 5, end: 8 }, isOutdated: false });
  assert.equal(isOutdated({ anchor: range, fileText: shiftedText, file: moved[0] }), false);
  assert.equal(isOutdated({ anchor: range, fileText: shiftedText.replace("d\n", "D\n"), file: moved[0] }), true);
  const single = { path: "app.js", side: /** @type {const} */ ("new"), start: 3, end: 3, lines: ["c"] };
  assert.equal(isOutdated({ anchor: single, fileText: `c\nc\n${APP_WORKTREE.replace("c\n", "")}`, file: moved[0] }), true);
  const draft = { id: "d1", text: "why?", anchor: single };
  const placed = placeDrafts({ drafts: [draft], files: moved, fileTexts: { "app.js": shiftedText } });
  assert.deepEqual(placed.byRow.get(toRowKey({ path: "app.js", side: "new", line: 5 }))?.map((d) => [d.id, d.anchor.start]), [["d1", 5]]);
  // A removed line follows its - row when a block above it was staged.
  const removed = { path: "app.js", side: /** @type {const} */ ("old"), start: 5, end: 5, lines: ["e"] };
  assert.deepEqual(locateAnchor({ anchor: removed, fileText: undefined, file: moved[0] }), { anchor: { ...removed, start: 7, end: 7 }, isOutdated: false });
});

test("the editor comes from the reviewEditor setting, then a GUI $VISUAL / $EDITOR (flags dropped, terminal ones skipped), then the first of zed, cursor, code installed", () => {
  const installed = ["cursor", "code"];
  assert.equal(pickEditor({ setting: "zed", env: ["code --wait"], installed }), "zed");
  assert.equal(pickEditor({ setting: "auto", env: ["/usr/local/bin/code --wait", "zed"], installed }), "code");
  assert.equal(pickEditor({ setting: "auto", env: ["nvim", "emacs -nw"], installed }), "cursor");
  assert.equal(pickEditor({ setting: "auto", env: ["vim", "subl -w"], installed }), "subl");
  // A known editor named in $EDITOR but not installed falls through.
  assert.equal(pickEditor({ setting: "auto", env: ["zed"], installed }), "cursor");
  assert.equal(pickEditor({ setting: "auto", env: ["", "hx"], installed: [] }), null);
});

test("zed opens path:line, cursor and code open with -g path:line; another editor runs its CLI with the path, or opens its app without a line when no CLI was found", () => {
  assert.deepEqual(toOpenCommand({ editor: "zed", program: "/usr/local/bin/zed", path: "/r/app.js", line: 43 }), { program: "/usr/local/bin/zed", args: ["/r/app.js:43"] });
  assert.deepEqual(toOpenCommand({ editor: "cursor", program: "/bin/cursor", path: "/r/app.js", line: 7 }), { program: "/bin/cursor", args: ["-g", "/r/app.js:7"] });
  assert.deepEqual(toOpenCommand({ editor: "code", program: "/bin/code", path: "/r/app.js", line: 7 }), { program: "/bin/code", args: ["-g", "/r/app.js:7"] });
  assert.deepEqual(toOpenCommand({ editor: "Sublime Text", program: null, path: "/r/app.js", line: 7 }), { program: "open", args: ["-a", "Sublime Text", "/r/app.js"] });
  // Another editor found as a CLI ($EDITOR="subl -w", or a saved name): the CLI itself, with the path only.
  assert.deepEqual(toOpenCommand({ editor: "subl", program: "/usr/local/bin/subl", path: "/r/app.js", line: 7 }), { program: "/usr/local/bin/subl", args: ["/r/app.js"] });
  assert.deepEqual(["zed", "cursor", "code", "subl"].map(getEditorLabel), ["Zed", "Cursor", "VS Code", "subl"]);
});

test("the login shell's $VISUAL and $EDITOR are read from their marked lines, whatever the shell printed first", () => {
  assert.deepEqual(readEditorEnv("Welcome!\nOMNIA_VISUAL=\nOMNIA_EDITOR=code --wait\n"), ["", "code --wait"]);
  assert.deepEqual(readEditorEnv(""), ["", ""]);
});

test("Open L<n> on a hunk goes to its first block's first new line; a removed-only block goes to the line where it was", () => {
  const [app, , old] = parseDiff(WORKTREE_DIFF);
  assert.equal(getOpenLine({ file: app, hunk: 0 }), 2);
  assert.equal(getOpenLine({ file: old, hunk: 0 }), 2);
  assert.equal(getOpenLine({ file: app, hunk: null }), 2);
});

test("the commit message: feat: and the Overview headline's goal, then Refs and the linked ticket; without a headline, the branch in words", () => {
  assert.equal(toCommitMessage({ goal: "review tab commits staged changes.", ticket: "GH-146", branch: "feat/review-tab-commit" }), "feat: Review tab commits staged changes\n\nRefs GH-146");
  assert.equal(toCommitMessage({ goal: null, ticket: null, branch: "feat/review-tab-commit" }), "feat: Review tab commit");
  assert.equal(toCommitMessage({ goal: " ", ticket: "ABC-12", branch: "me/abc-12-fix_login-form" }), "feat: Fix login form\n\nRefs ABC-12");
  assert.equal(toCommitMessage({ goal: null, ticket: null, branch: null }), "feat: Staged changes");
});

test("the ticket for Refs comes from the link.ticket label: an ID or a Linear issue URL; none or another link gives nothing", () => {
  assert.equal(toTicketId("ABC-12"), "ABC-12");
  assert.equal(toTicketId("https://linear.app/acme/issue/abc-12/fix-login"), "ABC-12");
  assert.deepEqual([undefined, "none", "https://github.com/a/b/pull/3"].map(toTicketId), [null, null, null]);
});

test("Ask the agent to open PR sends /gh44-create-pr told to commit only the staged changes, carrying no drafts; a working agent gets it queued", () => {
  assert.deepEqual(toOpenPrSend(), { text: "/gh44-create-pr Commit only the staged changes.", summary: "asked to open a PR", sent: { drafts: [], rejected: [] } });
  assert.equal(getSendStep({ status: "working" }), "queue");
});
