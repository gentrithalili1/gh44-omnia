// Pure, so tests/ can load it.
// Review comments on a diff (slice 5.5; round 3 item 4; desk.js openComposer, addComment,
// submitReview and the data-rc-* handlers). Click a line of a file's diff, write a comment, add
// several across the author's files; Submit review sends them all to the author as one message.
// Comments wait per author in omnia.desk.review (omnia.desk.reviewDemo in demo mode, as demo ids
// can match real addresses): { [author]: [{ id, path, label, text }] }. A comment names its line
// by the label the diff rows carry ("line 12", "removed line 5", model/diff.js getLineLabel), so it
// stays on its line while the diff is read again, and the message says the same words.
//
// The composer (the comment being written) is one at a time, in omnia.desk.reviewComposer:
// { open: { author, path, label } | null, closedAt }. closedAt lets the tab row's esc tell a
// composer the text field's own esc just closed from a diff it should close (one layer per esc).

/** @typedef {{ id: string, path: string, label: string, text: string }} ReviewComment */
/** @typedef {Record<string, ReviewComment[]>} Review */
/** @typedef {{ author: string, path: string, label: string }} ComposerAt */
/** @typedef {{ open: ComposerAt | null, closedAt: number }} Composer */

// Copy from desk.js (diffIsland, the rv-bar, the toasts).
export const REVIEW_COPY = {
  add: "Add comment",
  cancel: "Cancel",
  discard: "Discard comments",
  submit: "Submit review",
  delete: "Delete",
};

// An esc this soon after the text field's own esc closed the composer is the same key press.
export const ESC_SAME_PRESS_MS = 300;

/** @param {number} n @param {string} one @param {string} many */
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
/** @param {number} n */
const comments = (n) => plural(n, "comment", "comments");

/** @param {unknown} c @returns {c is ReviewComment} */
const isComment = (c) => {
  const x = /** @type {any} */ (c);
  return Boolean(x) && typeof x.id === "string" && typeof x.path === "string" && typeof x.label === "string" && typeof x.text === "string";
};

// The stored value as a Review: unknown shapes and empty lists dropped.
/** @param {unknown} value @returns {Review} */
export const readReview = (value) => {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  /** @type {Review} */
  const out = {};
  for (const [author, list] of Object.entries(/** @type {Record<string, unknown>} */ (value))) {
    const kept = Array.isArray(list) ? list.filter(isComment) : [];
    if (kept.length) out[author] = kept;
  }
  return out;
};

/** @param {{ review: Review, author: string, list: ReviewComment[] }} params @returns {Review} */
const withList = ({ review, author, list }) => {
  const next = { ...review };
  if (list.length) next[author] = list;
  else delete next[author];
  return next;
};

/** @param {{ review: Review, author: string }} params */
export const getAuthorComments = ({ review, author }) => review[author] ?? [];

// The comments under one line of one file.
/** @param {{ review: Review, author: string, path: string, label: string }} params */
export const getLineComments = ({ review, author, path, label }) => getAuthorComments({ review, author })
  .filter((c) => c.path === path && c.label === label);

// The files the author's comments are on, in the order they were first commented.
/** @param {ReviewComment[]} list */
export const getCommentedFiles = (list) => [...new Set(list.map((c) => c.path))];

// What the field holds, as the comment keeps it (desk.js addComment trims).
/** @param {string} raw */
export const getCommentText = (raw) => String(raw ?? "").trim();

// A comment id unique enough within one author's list (desk.js uid("c")).
/** @param {{ at: number, n: number }} params */
export const makeCommentId = ({ at, n }) => `c${at.toString(36)}${n.toString(36)}`;

// A new comment at the end of the author's list. Empty text adds nothing (the field keeps the keyboard).
/** @param {{ review: Review, author: string, comment: ReviewComment }} params @returns {Review} */
export const addComment = ({ review, author, comment }) => {
  const text = getCommentText(comment.text);
  if (!text) return review;
  return withList({ review, author, list: [...getAuthorComments({ review, author }), { ...comment, text }] });
};

// A comment's Delete (desk.js data-rc-del).
/** @param {{ review: Review, author: string, id: string }} params @returns {Review} */
export const removeComment = ({ review, author, id }) => withList({
  review, author, list: getAuthorComments({ review, author }).filter((c) => c.id !== id),
});

// Discard comments (desk.js data-rv-discard): every comment of the author goes, kept for Undo.
/** @param {{ review: Review, author: string }} params @returns {{ review: Review, taken: ReviewComment[] }} */
export const takeAuthorComments = ({ review, author }) => ({
  review: withList({ review, author, list: [] }),
  taken: getAuthorComments({ review, author }),
});

// Discard file (desk.js discardFile): the file's comments go with its changes, kept for Undo.
/** @param {{ review: Review, author: string, path: string }} params @returns {{ review: Review, taken: ReviewComment[] }} */
export const takeFileComments = ({ review, author, path }) => {
  const list = getAuthorComments({ review, author });
  return {
    review: withList({ review, author, list: list.filter((c) => c.path !== path) }),
    taken: list.filter((c) => c.path === path),
  };
};

// Undo: taken comments back after the ones added since, none twice.
/** @param {{ review: Review, author: string, comments: ReviewComment[] }} params @returns {Review} */
export const putBackComments = ({ review, author, comments: back }) => {
  const list = getAuthorComments({ review, author });
  const ids = new Set(list.map((c) => c.id));
  return withList({ review, author, list: [...list, ...back.filter((c) => isComment(c) && !ids.has(c.id))] });
};

// The bar under the diff once the author has a comment (desk.js rv-bar): "1 comment for X",
// "3 comments on 2 files for X". Null: no comment yet, no bar.
/** @param {{ list: ReviewComment[], label: string }} params @returns {{ text: string, count: number } | null} */
export const getReviewBar = ({ list, label }) => {
  if (!list.length) return null;
  const files = getCommentedFiles(list).length;
  return { text: `${comments(list.length)}${files > 1 ? ` on ${files} files` : ""} for ${label}`, count: list.length };
};

// The one message Submit review sends (desk.js submitReview):
// "Review of your changes, 2 comments:\n- path, line 5: text\n- path, removed line 3: text".
/** @param {{ list: ReviewComment[] }} params */
export const getReviewMessage = ({ list }) => `Review of your changes, ${comments(list.length)}:\n${
  list.map((c) => `- ${c.path}, ${c.label}: ${c.text}`).join("\n")}`;

// Toasts (desk.js).
/** @param {{ count: number, label: string }} params */
export const getSubmittedText = ({ count, label }) => `Sent ${comments(count)} to ${label} as one message.`;
/** @param {{ count: number }} params */
export const getDiscardedCommentsText = ({ count }) => `Discarded ${comments(count)}.`;
// What the send queue and its toasts call the review ("Queued 3 comments for X: …").
/** @param {{ count: number }} params */
export const getReviewWhat = ({ count }) => comments(count);

// The field's placeholder and the line's labels (desk.js aria-labels and titles).
/** @param {{ label: string }} params */
export const getCommentOnText = ({ label }) => `Comment on ${label}`;
/** @param {{ label: string }} params */
export const getDeleteCommentText = ({ label }) => `Delete the comment on ${label}`;

// ---------- the composer ----------

/** @param {unknown} value @returns {Composer} */
export const readComposer = (value) => {
  const v = /** @type {any} */ (value);
  const open = v?.open;
  const isOpen = Boolean(open) && typeof open.author === "string" && typeof open.path === "string" && typeof open.label === "string";
  return { open: isOpen ? { author: open.author, path: open.path, label: open.label } : null, closedAt: Number(v?.closedAt) || 0 };
};

// Is the composer open on this line?
/** @param {{ composer: Composer, author: string, path: string, label: string }} params */
export const isComposerAt = ({ composer, author, path, label }) => composer.open !== null
  && composer.open.author === author && composer.open.path === path && composer.open.label === label;

/** @param {{ author: string, path: string, label: string, composer: Composer }} params @returns {Composer} */
export const openComposerAt = ({ author, path, label, composer }) => ({ open: { author, path, label }, closedAt: composer.closedAt });

/** @param {{ at: number }} params @returns {Composer} */
export const closeComposerAt = ({ at }) => ({ open: null, closedAt: at });

// What the tab row's esc does (one layer per press): close the composer, nothing (the field's own
// esc just closed it: the same press), or go on to the next layer (the diff).
/** @param {{ composer: Composer, now: number }} params @returns {"closeComposer" | "none" | "next"} */
export const getEscapeStep = ({ composer, now }) => {
  if (composer.open) return "closeComposer";
  if (now - composer.closedAt < ESC_SAME_PRESS_MS) return "none";
  return "next";
};

// The line rows the keyboard walks (desk.js: each line's + button is a Tab stop): the row index
// after `from` in `step` direction, null past either end (Tab then leaves the diff).
/** @param {{ rows: { kind: string }[], from: number | null, step: 1 | -1 }} params @returns {number | null} */
export const getNextLineRow = ({ rows, from, step }) => {
  let i = from === null ? (step > 0 ? -1 : rows.length) : from;
  for (;;) {
    i += step;
    if (i < 0 || i >= rows.length) return null;
    if (rows[i]?.kind !== "hunk") return i;
  }
};
