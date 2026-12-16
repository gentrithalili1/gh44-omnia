// Draft comments on the diff: where one is anchored, whether it is outdated, where it shows, and
// the message that sends them to the agent. Pure, so tests/ can load it without Herdr.

/** @typedef {import("./diff.js").DiffFile} DiffFile */
/** @typedef {import("./diff.js").DiffRow} DiffRow */

// new: lines of the worktree file (context and + rows). old: a removed line (- rows), by its old number.
/** @typedef {"new" | "old"} CommentSide */
// What a comment is on: the file, the side, its first and last line and their texts when it was made.
/** @typedef {{ path: string, side: CommentSide, start: number, end: number, lines: string[] }} CommentAnchor */
/** @typedef {{ id: string, anchor: CommentAnchor, text: string }} DraftComment */

/** @param {{ row: DiffRow, side: CommentSide }} params */
const lineOf = ({ row, side }) => (side === "old" ? row.oldNo : row.newNo);

// Whether a row carries a line of the side: a new side takes context and + rows, an old one only the
// - rows of the block it started on, so its lines stay one run.
/** @param {{ row: DiffRow, side: CommentSide, block: number | null }} params */
const isOnSide = ({ row, side, block }) => (side === "old" ? row.kind === "-" && row.block === block : row.newNo !== null);

// The clicked row and the shift-clicked one as an anchor, on the clicked row's side and within its
// hunk: a shift-click past the hunk stops at its edge.
/** @param {{ file: DiffFile, from: DiffRow, to: DiffRow }} params @returns {CommentAnchor} */
export function toAnchor({ file, from, to }) {
  const side = from.kind === "-" ? "old" : "new";
  const hunkIndex = file.hunks.findIndex((h) => h.rows.includes(from));
  const rows = file.hunks[hunkIndex]?.rows ?? [from];
  const at = rows.indexOf(from);
  const toHunk = file.hunks.findIndex((h) => h.rows.includes(to));
  const toAt = toHunk === hunkIndex ? rows.indexOf(to) : toHunk > hunkIndex ? rows.length - 1 : 0;
  const picked = rows.slice(Math.min(at, toAt), Math.max(at, toAt) + 1).filter((row) => isOnSide({ row, side, block: from.block }));
  const lines = picked.map((row) => lineOf({ row, side }) ?? 0);
  return { path: file.path, side, start: Math.min(...lines), end: Math.max(...lines), lines: picked.map((row) => row.text) };
}

// The row that shows a side's line: a context or + row for the new side, a - row for the old one.
/** @param {{ file: DiffFile, side: CommentSide, line: number }} params @returns {DiffRow | undefined} */
export function findRow({ file, side, line }) {
  for (const hunk of file.hunks) {
    const row = hunk.rows.find((r) => (side === "old" ? r.kind === "-" && r.oldNo === line : r.newNo === line));
    if (row) return row;
  }
  return undefined;
}

// Where the anchored text is now, as a start line for each place it is found: the worktree file's lines
// (new side), or the diff's - rows (old side, by their old numbers).
/** @param {{ anchor: CommentAnchor, fileText: string | null | undefined, file: DiffFile | undefined }} params @returns {number[]} */
const findStarts = ({ anchor, fileText, file }) => {
  const fileLines = fileText ? fileText.split("\n") : [];
  /** @type {(line: number) => string | undefined} */
  const textAt = anchor.side === "old" ? (line) => (file ? findRow({ file, side: "old", line })?.text : undefined) : (line) => fileLines[line - 1];
  const firsts = anchor.side === "old"
    ? (file?.hunks ?? []).flatMap((h) => h.rows).flatMap((r) => (r.kind === "-" && r.oldNo !== null ? [r.oldNo] : []))
    : fileLines.map((_text, i) => i + 1);
  return firsts.filter((start) => anchor.lines.every((text, i) => textAt(start + i) === text));
};

// The anchor where its text is now. Still at its lines: as it is. Moved (lines added or staged above
// it) to exactly one other place: shifted there. Changed, gone or found twice: outdated, as it was.
// fileText null: the file is gone; undefined: not read yet, so a new-side anchor stays as it is.
/**
 * @param {{ anchor: CommentAnchor, fileText: string | null | undefined, file: DiffFile | undefined }} params
 * @returns {{ anchor: CommentAnchor, isOutdated: boolean }}
 */
export function locateAnchor({ anchor, fileText, file }) {
  if (anchor.side === "new" && fileText === undefined) return { anchor, isOutdated: false };
  const starts = findStarts({ anchor, fileText, file });
  if (starts.includes(anchor.start)) return { anchor, isOutdated: false };
  if (starts.length !== 1) return { anchor, isOutdated: true };
  const shift = starts[0] - anchor.start;
  return { anchor: { ...anchor, start: anchor.start + shift, end: anchor.end + shift }, isOutdated: false };
}

/** @param {{ anchor: CommentAnchor, fileText: string | null | undefined, file: DiffFile | undefined }} params */
export const isOutdated = (params) => locateAnchor(params).isOutdated;

// Whether a row of the anchor's file is one of its lines (the composer's rows are lit).
/** @param {{ anchor: CommentAnchor, row: DiffRow }} params */
export function isInAnchor({ anchor, row }) {
  const line = anchor.side === "old" ? (row.kind === "-" ? row.oldNo : null) : row.newNo;
  return line !== null && line >= anchor.start && line <= anchor.end;
}

/** @param {{ path: string, side: CommentSide, line: number }} params */
export const toRowKey = ({ path, side, line }) => `${path}\0${side}\0${line}`;

// Where each draft shows, moved with its text (locateAnchor; fileTexts: the worktree texts by path):
// under the row of its last line, else under its file's row (the row left the diff: its block was
// decided), else loose (the file is no longer listed). The drafts come back with their anchors moved.
/**
 * @param {{ drafts: DraftComment[], files: DiffFile[], fileTexts?: Record<string, string | null> }} params
 * @returns {{ byRow: Map<string, DraftComment[]>, byFile: Map<string, DraftComment[]>, loose: DraftComment[] }}
 */
export function placeDrafts({ drafts, files, fileTexts = {} }) {
  /** @type {Map<string, DraftComment[]>} */
  const byRow = new Map();
  /** @type {Map<string, DraftComment[]>} */
  const byFile = new Map();
  /** @type {DraftComment[]} */
  const loose = [];
  /** @param {{ map: Map<string, DraftComment[]>, key: string, draft: DraftComment }} params */
  const add = ({ map, key, draft }) => map.set(key, [...(map.get(key) ?? []), draft]);
  for (const saved of drafts) {
    const file = files.find((f) => f.path === saved.anchor.path);
    const draft = { ...saved, anchor: locateAnchor({ anchor: saved.anchor, fileText: fileTexts[saved.anchor.path], file }).anchor };
    const { path, side, end } = draft.anchor;
    if (!file) loose.push(draft);
    else if (findRow({ file, side, line: end })) add({ map: byRow, key: toRowKey({ path, side, line: end }), draft });
    else add({ map: byFile, key: path, draft });
  }
  return { byRow, byFile, loose };
}

// ---------- sending ----------

// A message shows this many lines of a range; the rest is "…".
const SNIPPET_LINES = 5;

// A rejected block as the agent hears of it; isSent: a review named it already.
/** @typedef {{ id: string, path: string, line: number, symbol: string, isSent: boolean }} RejectedNote */

/** @param {CommentAnchor} anchor */
const toLines = (anchor) => (anchor.start === anchor.end ? `${anchor.start}` : `${anchor.start}-${anchor.end}`);

/** @param {{ anchor: CommentAnchor, isOutdated: boolean }} params */
const toMark = ({ anchor, isOutdated }) => {
  if (anchor.side === "old") return isOutdated ? " (removed line, outdated)" : " (removed line)";
  return isOutdated ? " (outdated, line changed)" : "";
};

// One message for the agent: each draft's place, its lines quoted (up to SNIPPET_LINES) and the
// comment, then the rejected blocks it should not redo.
/**
 * @param {{ branch: string | null, drafts: { draft: DraftComment, isOutdated: boolean }[], rejected: { path: string, line: number, symbol: string }[] }} params
 */
export function toReviewMessage({ branch, drafts, rejected }) {
  const head = branch ? `Review of your changes on ${branch}:\n` : "Review of your changes:\n";
  const comments = drafts.map(({ draft, isOutdated }) => {
    const { anchor } = draft;
    const shown = anchor.lines.length > SNIPPET_LINES ? [...anchor.lines.slice(0, SNIPPET_LINES), "…"] : anchor.lines;
    const quote = shown.map((line) => `> ${line}`).join("\n");
    return `\n${anchor.path}:${toLines(anchor)}${toMark({ anchor, isOutdated })}\n${quote}\n${draft.text}\n`;
  });
  const list = rejected.map((r) => `- ${r.path}:${r.line}${r.symbol ? ` ${r.symbol}` : ""}\n`);
  return [head, ...comments, ...(list.length > 0 ? ["\nRejected, don't redo:\n", ...list] : [])].join("");
}

// What a send carries: every draft and the rejected blocks no review named yet, or (draftId, Send
// now) only that draft.
/**
 * @template {RejectedNote} T
 * @param {{ drafts: DraftComment[], rejected: T[], draftId: string | null }} params
 * @returns {{ drafts: DraftComment[], rejected: T[] }}
 */
export function pickReviewSend({ drafts, rejected, draftId }) {
  if (draftId !== null) return { drafts: drafts.filter((d) => d.id === draftId), rejected: [] };
  return { drafts, rejected: rejected.filter((r) => !r.isSent) };
}

// After a send: a sent one clears its drafts and marks its rejected blocks sent; a failed one changes
// nothing. By id: the lists may have changed while it went.
/**
 * @template {RejectedNote} T
 * @param {{ drafts: DraftComment[], rejected: T[], sent: { drafts: DraftComment[], rejected: T[] }, isSent: boolean }} params
 * @returns {{ drafts: DraftComment[], rejected: T[] }}
 */
export function settleReviewSend({ drafts, rejected, sent, isSent }) {
  if (!isSent) return { drafts, rejected };
  const draftIds = new Set(sent.drafts.map((d) => d.id));
  const rejectedIds = new Set(sent.rejected.map((r) => r.id));
  return {
    drafts: drafts.filter((d) => !draftIds.has(d.id)),
    rejected: rejected.map((r) => (rejectedIds.has(r.id) ? { ...r, isSent: true } : r)),
  };
}

// "2 comments · 1 rejected": what a send carries.
/** @param {{ comments: number, rejected: number }} params */
export function toSendSummary({ comments, rejected }) {
  const parts = [
    ...(comments > 0 ? [`${comments} ${comments === 1 ? "comment" : "comments"}`] : []),
    ...(rejected > 0 ? [`${rejected} rejected`] : []),
  ];
  return parts.join(" · ");
}
