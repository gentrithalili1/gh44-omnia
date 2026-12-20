// Review comments at work (slice 5.5; model/reviewDraft.js). Reads and writes the comments per
// author (omnia.desk.review, or omnia.desk.reviewDemo in demo mode) and the composer, sends a
// review as one message through io/changes.js sendToAgent (queued while the author works), and
// runs the Undo of Discard comments. Thin.
import {
  readReview, addComment, removeComment, takeAuthorComments, takeFileComments, putBackComments, readComposer, openComposerAt,
  closeComposerAt, getEscapeStep, getReviewMessage, getSubmittedText, getDiscardedCommentsText, getReviewWhat, makeCommentId,
  getCommentText,
} from "../model/reviewDraft.js";
import { readStore, writeStore } from "./shared.js";
import { isDemo } from "./live.js";
import { showToast } from "./toasts.js";
import { sendToAgent } from "./changes.js";

/** @typedef {import("../model/reviewDraft.js").Review} Review */
/** @typedef {import("../model/reviewDraft.js").ReviewComment} ReviewComment */
/** @typedef {import("../model/world.js").DeskMember} DeskMember */

/** @param {boolean} isDemoMode */
const storeName = (isDemoMode) => (isDemoMode ? "reviewDemo" : "review");

/** @returns {Review} */
export const readReviewStore = () => readReview(readStore(storeName(isDemo())));

/** @param {{ review: Review, isDemoMode?: boolean }} params */
const writeReview = ({ review, isDemoMode = isDemo() }) => writeStore({ name: storeName(isDemoMode), value: review });

export const readComposerStore = () => readComposer(readStore("reviewComposer"));

// Click a line or its +: the composer opens under it (one at a time; another line moves it).
/** @param {{ author: string, path: string, label: string }} params */
export const openComposer = ({ author, path, label }) => {
  writeStore({ name: "reviewComposer", value: openComposerAt({ author, path, label, composer: readComposerStore() }) });
};

// Cancel, esc, or after Add comment. Returns whether one was open.
export const closeComposer = () => {
  const isOpen = readComposerStore().open !== null;
  if (isOpen) writeStore({ name: "reviewComposer", value: closeComposerAt({ at: Date.now() }) });
  return isOpen;
};

// The tab row's esc: true when the press belonged to the composer (closed now, or by the text
// field's own esc a moment ago), so the diff stays.
export const escapeComposer = () => {
  const step = getEscapeStep({ composer: readComposerStore(), now: Date.now() });
  switch (step) {
    case "closeComposer":
      closeComposer();
      return true;
    case "none":
      return true;
    case "next":
      return false;
    default:
      throw new Error(`unknown escape step: ${step}`);
  }
};

let commentCount = 0;

// Add comment (↵): false when the text is empty (the field keeps the keyboard, desk.js addComment).
/** @param {{ author: string, path: string, label: string, text: string }} params */
export const addReviewComment = ({ author, path, label, text }) => {
  if (!getCommentText(text)) return false;
  commentCount += 1;
  const comment = { id: makeCommentId({ at: Date.now(), n: commentCount }), path, label, text };
  writeReview({ review: addComment({ review: readReviewStore(), author, comment }) });
  closeComposer();
  return true;
};

/** @param {{ author: string, id: string }} params */
export const deleteReviewComment = ({ author, id }) => writeReview({ review: removeComment({ review: readReviewStore(), author, id }) });

// Discard comments: all of the author's go, with Undo (kind reviewRestore).
/** @param {{ author: string }} params */
export const discardReview = ({ author }) => {
  const isDemoMode = isDemo();
  const { review, taken } = takeAuthorComments({ review: readReviewStore(), author });
  if (!taken.length) return;
  writeReview({ review, isDemoMode });
  const open = readComposerStore().open;
  if (open?.author === author) closeComposer();
  showToast({ text: getDiscardedCommentsText({ count: taken.length }), undo: { kind: "reviewRestore", author, comments: taken, isDemoMode } });
};

// Discard file (io/diff.js): the file's comments go with its changes. Returns what its Undo puts back.
/** @param {{ author: string, path: string }} params */
export const takeReviewFile = ({ author, path }) => {
  const isDemoMode = isDemo();
  const { review, taken } = takeFileComments({ review: readReviewStore(), author, path });
  if (taken.length) writeReview({ review, isDemoMode });
  const open = readComposerStore().open;
  if (open?.author === author && open.path === path) closeComposer();
  return taken.length ? { author, comments: taken, isDemoMode } : null;
};

// Undo of Discard comments and Discard file: the comments back, after any added since.
/** @param {{ author: string, comments: ReviewComment[], isDemoMode: boolean }} params */
export const restoreReviewComments = ({ author, comments, isDemoMode }) => {
  const review = readReview(readStore(storeName(isDemoMode)));
  writeReview({ review: putBackComments({ review, author, comments }), isDemoMode });
};

// Submit review: every comment of the author as one message (desk.js submitReview). The comments
// leave the list at once; a queued review goes when the author's turn ends.
/** @param {{ member: DeskMember, cx: any }} params */
export const submitReview = ({ member, cx }) => {
  const { review, taken } = takeAuthorComments({ review: readReviewStore(), author: member.id });
  if (!taken.length) return;
  writeReview({ review });
  const open = readComposerStore().open;
  if (open?.author === member.id) closeComposer();
  sendToAgent({
    member, cx, text: getReviewMessage({ list: taken }), what: getReviewWhat({ count: taken.length }),
    sent: getSubmittedText({ count: taken.length, label: member.label }),
  });
};
