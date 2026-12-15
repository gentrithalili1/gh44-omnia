// One change block as a patch git apply takes: zero context for Accept and unstage (the diff was just
// read, so its line numbers are exact), and with the lines around it for Reject and its Undo, which
// change the worktree the agent may be editing, so they apply only where those lines still are. Pure, so tests/ can load it without Herdr.

/** @typedef {import("./diff.js").DiffFile} DiffFile */
/** @typedef {import("./diff.js").ChangeBlock} ChangeBlock */
/** @typedef {import("./diff.js").DiffRow} DiffRow */

const ENDLESS = "\\ No newline at end of file";
// Reject's and Undo's patches keep up to this many unchanged lines on each side, as git diff does.
const CONTEXT_LINES = 3;

// A hunk header range: a side with no lines names the line before it.
/** @param {{ start: number, count: number }} params */
const toRange = ({ start, count }) => (count === 0 ? `${start - 1},0` : `${start},${count}`);

// A path as git writes it in a patch: quoted as a C string when it holds a quote, a backslash or a
// control character; non-ASCII stays as is (core.quotePath off).
const NEEDS_QUOTE = /["\\\u0000-\u001f\u007f]/;

/** @param {{ side: "a" | "b", path: string }} params */
const toPatchPath = ({ side, path }) => (NEEDS_QUOTE.test(path) ? JSON.stringify(`${side}/${path}`) : `${side}/${path}`);

// The file's header lines: a new or deleted file says so, so git creates or removes it.
/** @param {DiffFile} file */
const toFileHeader = (file) => {
  const a = toPatchPath({ side: "a", path: file.path });
  const b = toPatchPath({ side: "b", path: file.path });
  const head = [`diff --git ${a} ${b}`];
  switch (file.status) {
    case "A": return [...head, `new file mode ${file.mode}`, "--- /dev/null", `+++ ${b}`];
    case "D": return [...head, `deleted file mode ${file.mode}`, `--- ${a}`, "+++ /dev/null"];
    case "M": return [...head, `--- ${a}`, `+++ ${b}`];
    default: {
      /** @type {never} */
      const unknownStatus = file.status;
      return unknownStatus;
    }
  }
};

// The block's own - and + lines, each side's last one marked when it has no newline.
/** @param {ChangeBlock} block */
const toChangeLines = (block) => [
  ...block.oldLines.map((line) => `-${line}`), ...(block.isOldEndless ? [ENDLESS] : []),
  ...block.newLines.map((line) => `+${line}`), ...(block.isNewEndless ? [ENDLESS] : []),
];

/** @param {string[]} lines */
const toPatchText = (lines) => `${lines.join("\n")}\n`;

// accept: stage a block (forward, onto the index). reject: discard it (reverse, from the worktree).
// unstage: Undo on an Accepted block (reverse, from the index). redo: Undo on a Rejected block (forward, onto the worktree).
/** @typedef {"accept" | "reject" | "unstage" | "redo"} ApplyAction */

// The side of the diff the file git applies to looks like: the old one going forward, the new one in reverse.
/** @param {ApplyAction} action @returns {"old" | "new"} */
const getTargetSide = (action) => {
  switch (action) {
    case "accept": case "redo": return "old";
    case "reject": case "unstage": return "new";
    default: {
      /** @type {never} */
      const unknownAction = action;
      return unknownAction;
    }
  }
};

// The block alone, for one action. Reject carries the lines around the block, so it goes only from
// where they still are (a lone "}" can't match a nearby one). The others go without context. Both
// sides start at the block's line in the file it applies to: git places a block with no lines on one
// side by the other side's start, which counts the diff's other blocks, and those are not in this patch.
/** @param {{ file: DiffFile, block: ChangeBlock, action: ApplyAction }} params */
export function toBlockPatch({ file, block, action }) {
  if (action === "reject") return toContextPatch({ file, block });
  const start = getTargetSide(action) === "old" ? block.oldAt : block.newAt;
  const header = `@@ -${toRange({ start, count: block.oldLines.length })} +${toRange({ start, count: block.newLines.length })} @@`;
  return toPatchText([...toFileHeader(file), header, ...toChangeLines(block)]);
}

// The unchanged rows right before and after the block in its hunk, up to CONTEXT_LINES each.
/** @param {{ rows: DiffRow[], index: number }} params */
const getContext = ({ rows, index }) => {
  const first = rows.findIndex((r) => r.block === index);
  const last = rows.reduce((at, r, i) => (r.block === index ? i : at), -1);
  /** @type {DiffRow[]} */
  const before = [];
  for (let i = first - 1; i >= 0 && rows[i].kind === " " && before.length < CONTEXT_LINES; i--) before.unshift(rows[i]);
  /** @type {DiffRow[]} */
  const after = [];
  for (let i = last + 1; i < rows.length && rows[i].kind === " " && after.length < CONTEXT_LINES; i++) after.push(rows[i]);
  return { before, after };
};

// The block with the lines around it, worktree numbers on both sides: from the worktree without it
// (its old lines) to the one with it (its new lines). Reject applies it in reverse, Undo forward; lines
// above the block keep their numbers either way, so both sides start at the same line.
/** @param {{ file: DiffFile, block: ChangeBlock }} params */
function toContextPatch({ file, block }) {
  const index = file.blocks.indexOf(block);
  const rows = file.hunks[block.hunk]?.rows ?? [];
  const { before, after } = getContext({ rows, index });
  const start = before[0]?.newNo ?? block.newAt;
  /** @param {DiffRow} row */
  const toContext = (row) => (row.isEndless ? [` ${row.text}`, ENDLESS] : [` ${row.text}`]);
  const oldCount = before.length + block.oldLines.length + after.length;
  const newCount = before.length + block.newLines.length + after.length;
  const header = `@@ -${toRange({ start, count: oldCount })} +${toRange({ start, count: newCount })} @@`;
  // A new file Reject removed comes back as one; a deleted one it brought back goes again.
  return toPatchText([...toFileHeader(file), header, ...before.flatMap(toContext), ...toChangeLines(block), ...after.flatMap(toContext)]);
}

// Undo for a Rejected block: its Reject patch, forward.
/** @param {{ file: DiffFile, block: ChangeBlock }} params */
export const toUndoPatch = ({ file, block }) => toContextPatch({ file, block });

// Every block of the given files, one hunk each, in one patch: git applies it whole or not at all.
// Each hunk keeps the diff's own line numbers, which count the hunks before it, so it goes either way.
/** @param {{ files: DiffFile[] }} params */
export const toFilesPatch = ({ files }) => files.filter((file) => file.blocks.length > 0).map((file) => toPatchText([
  ...toFileHeader(file),
  ...file.blocks.flatMap((block) => [
    `@@ -${toRange({ start: block.oldAt, count: block.oldLines.length })} +${toRange({ start: block.newAt, count: block.newLines.length })} @@`,
    ...toChangeLines(block),
  ]),
])).join("");

// What a Reject is about: one block, a file's blocks, or every block left.
/** @typedef {"block" | "file" | "all"} RejectScope */

// Rejecting a file or everything asks first while shouldConfirmReject is on; a block's Reject never asks.
/** @param {{ scope: RejectScope, shouldConfirmReject: boolean }} params */
export const needsRejectConfirm = ({ scope, shouldConfirmReject }) => shouldConfirmReject && scope !== "block";
