import { test } from "node:test";
import assert from "node:assert/strict";
import {
  readReview, addComment, removeComment, takeAuthorComments, takeFileComments, putBackComments, getAuthorComments, getLineComments,
  getCommentedFiles, getReviewBar, getReviewMessage, getSubmittedText, getDiscardedCommentsText, getReviewWhat, getCommentText,
  makeCommentId, readComposer, isComposerAt, openComposerAt, closeComposerAt, getEscapeStep, getNextLineRow, getCommentOnText,
  getDeleteCommentText, ESC_SAME_PRESS_MS,
} from "../gh44-omnia/mods/gh44-desk/model/reviewDraft.js";
import { getDemoDiffRows } from "../gh44-omnia/mods/gh44-desk/model/diff.js";

const c = (id, path, label, text = `note ${id}`) => ({ id, path, label, text });

test("readReview keeps valid comments per author and drops the rest", () => {
  assert.deepEqual(readReview(null), {});
  assert.deepEqual(readReview([]), {});
  assert.deepEqual(readReview({ t1: [c("a", "x.js", "line 1"), { id: 2 }], t2: [], t3: "no" }), { t1: [c("a", "x.js", "line 1")] });
});

test("addComment appends per author and keeps comments across files", () => {
  let review = {};
  review = addComment({ review, author: "t44", comment: c("a", "bin/omnia-task", "line 3", "  Name this constant.  ") });
  review = addComment({ review, author: "t44", comment: c("b", "model/taskDoc.js", "removed line 9") });
  review = addComment({ review, author: "t45", comment: c("c", "a.js", "line 1") });
  assert.deepEqual(getAuthorComments({ review, author: "t44" }).map((x) => x.id), ["a", "b"]);
  assert.equal(getAuthorComments({ review, author: "t44" })[0].text, "Name this constant.");
  assert.deepEqual(getCommentedFiles(getAuthorComments({ review, author: "t44" })), ["bin/omnia-task", "model/taskDoc.js"]);
  assert.deepEqual(getAuthorComments({ review, author: "t99" }), []);
});

test("addComment with empty text adds nothing", () => {
  const review = { t44: [c("a", "x", "line 1")] };
  assert.equal(addComment({ review, author: "t44", comment: c("b", "x", "line 2", "   ") }), review);
  assert.equal(getCommentText("  hi \n"), "hi");
});

test("getLineComments matches path and label, so a removed line and an added one with the same number stay apart", () => {
  const review = { t44: [c("a", "x.js", "line 5"), c("b", "x.js", "removed line 5"), c("d", "y.js", "line 5")] };
  assert.deepEqual(getLineComments({ review, author: "t44", path: "x.js", label: "line 5" }).map((x) => x.id), ["a"]);
  assert.deepEqual(getLineComments({ review, author: "t44", path: "x.js", label: "removed line 5" }).map((x) => x.id), ["b"]);
});

test("removed-line labels come from the diff rows", () => {
  const rows = getDemoDiffRows({ rows: [["hunk", "@@ -4,3 +4,3 @@"], ["ctx", "a"], ["del", "b"], ["add", "B"], ["ctx", "c"]] });
  assert.deepEqual(rows.filter((r) => r.kind !== "hunk").map((r) => r.label), ["line 4", "removed line 5", "line 5", "line 6"]);
  const msg = getReviewMessage({ list: [c("a", "x.js", rows[2].label, "Why remove this?")] });
  assert.equal(msg, "Review of your changes, 1 comment:\n- x.js, removed line 5: Why remove this?");
});

test("removeComment drops one and the author once empty", () => {
  const review = { t44: [c("a", "x", "line 1"), c("b", "x", "line 2")] };
  assert.deepEqual(removeComment({ review, author: "t44", id: "a" }), { t44: [c("b", "x", "line 2")] });
  assert.deepEqual(removeComment({ review: { t44: [c("a", "x", "line 1")] }, author: "t44", id: "a" }), {});
});

test("discard takes all of an author's comments, and undo puts them back after newer ones", () => {
  const review = { t44: [c("a", "x", "line 1"), c("b", "y", "line 2")], t45: [c("z", "q", "line 1")] };
  const { review: after, taken } = takeAuthorComments({ review, author: "t44" });
  assert.deepEqual(after, { t45: [c("z", "q", "line 1")] });
  assert.deepEqual(taken.map((x) => x.id), ["a", "b"]);
  const newer = addComment({ review: after, author: "t44", comment: c("n", "x", "line 9") });
  const back = putBackComments({ review: newer, author: "t44", comments: taken });
  assert.deepEqual(back.t44.map((x) => x.id), ["n", "a", "b"]);
  assert.deepEqual(putBackComments({ review: back, author: "t44", comments: taken }).t44.map((x) => x.id), ["n", "a", "b"]);
});

test("Discard file takes only that file's comments", () => {
  const review = { t44: [c("a", "x", "line 1"), c("b", "y", "line 2"), c("d", "x", "line 3")] };
  const { review: after, taken } = takeFileComments({ review, author: "t44", path: "x" });
  assert.deepEqual(after.t44.map((x) => x.id), ["b"]);
  assert.deepEqual(taken.map((x) => x.id), ["a", "d"]);
  assert.deepEqual(takeFileComments({ review: { t44: [c("a", "x", "line 1")] }, author: "t44", path: "x" }).review, {});
});

test("the review bar counts comments and files (desk.js rv-bar)", () => {
  assert.equal(getReviewBar({ list: [], label: "3 · task-doc" }), null);
  assert.equal(getReviewBar({ list: [c("a", "x", "line 1")], label: "3 · task-doc" })?.text, "1 comment for 3 · task-doc");
  assert.equal(getReviewBar({ list: [c("a", "x", "line 1"), c("b", "x", "line 2")], label: "3 · task-doc" })?.text, "2 comments for 3 · task-doc");
  assert.equal(getReviewBar({ list: [c("a", "x", "line 1"), c("b", "y", "line 2"), c("d", "x", "line 4")], label: "T" })?.text, "3 comments on 2 files for T");
});

test("the message is one text with a line per comment (desk.js submitReview)", () => {
  const list = [c("a", "bin/omnia-task", "line 12", "Use a named constant."), c("b", "model/taskDoc.js", "removed line 3", "Keep this check.")];
  assert.equal(getReviewMessage({ list }),
    "Review of your changes, 2 comments:\n- bin/omnia-task, line 12: Use a named constant.\n- model/taskDoc.js, removed line 3: Keep this check.");
});

test("toasts and labels use the comp's words", () => {
  assert.equal(getSubmittedText({ count: 1, label: "3 · task-doc" }), "Sent 1 comment to 3 · task-doc as one message.");
  assert.equal(getSubmittedText({ count: 4, label: "3 · task-doc" }), "Sent 4 comments to 3 · task-doc as one message.");
  assert.equal(getDiscardedCommentsText({ count: 1 }), "Discarded 1 comment.");
  assert.equal(getDiscardedCommentsText({ count: 2 }), "Discarded 2 comments.");
  assert.equal(getReviewWhat({ count: 3 }), "3 comments");
  assert.equal(getCommentOnText({ label: "removed line 4" }), "Comment on removed line 4");
  assert.equal(getDeleteCommentText({ label: "line 4" }), "Delete the comment on line 4");
});

test("comment ids differ for comments added in the same millisecond", () => {
  assert.notEqual(makeCommentId({ at: 1000, n: 1 }), makeCommentId({ at: 1000, n: 2 }));
});

test("the composer opens on one line at a time and records when it closed", () => {
  const closed = readComposer(null);
  assert.deepEqual(closed, { open: null, closedAt: 0 });
  const open = openComposerAt({ author: "t44", path: "x", label: "line 2", composer: closed });
  assert.equal(isComposerAt({ composer: open, author: "t44", path: "x", label: "line 2" }), true);
  assert.equal(isComposerAt({ composer: open, author: "t44", path: "x", label: "line 3" }), false);
  assert.deepEqual(readComposer(JSON.parse(JSON.stringify(open))), open);
  assert.deepEqual(closeComposerAt({ at: 5 }), { open: null, closedAt: 5 });
  assert.deepEqual(readComposer({ open: { author: 1 }, closedAt: "x" }), { open: null, closedAt: 0 });
});

test("esc closes the composer first, then the diff, once per press", () => {
  const open = openComposerAt({ author: "t44", path: "x", label: "line 2", composer: readComposer(null) });
  assert.equal(getEscapeStep({ composer: open, now: 1000 }), "closeComposer");
  const justClosed = closeComposerAt({ at: 1000 });
  assert.equal(getEscapeStep({ composer: justClosed, now: 1000 + ESC_SAME_PRESS_MS - 1 }), "none");
  assert.equal(getEscapeStep({ composer: justClosed, now: 1000 + ESC_SAME_PRESS_MS }), "next");
});

test("the keyboard walks line rows and skips hunk headers", () => {
  const rows = [{ kind: "hunk" }, { kind: "ctx" }, { kind: "add" }, { kind: "hunk" }, { kind: "del" }];
  assert.equal(getNextLineRow({ rows, from: null, step: 1 }), 1);
  assert.equal(getNextLineRow({ rows, from: null, step: -1 }), 4);
  assert.equal(getNextLineRow({ rows, from: 2, step: 1 }), 4);
  assert.equal(getNextLineRow({ rows, from: 4, step: -1 }), 2);
  assert.equal(getNextLineRow({ rows, from: 4, step: 1 }), null);
  assert.equal(getNextLineRow({ rows, from: 1, step: -1 }), null);
});
