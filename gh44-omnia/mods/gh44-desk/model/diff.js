// Pure, so tests/ can load it.
// A file's diff on the stage (slice 5.4; 03 §2.6, §4.10; desk.js diffIsland, diffLines). The diff
// shows the file against HEAD, as Changes counts it. io/diff.js reads three diffs of the one file
// in one script: HEAD → worktree (what shows), HEAD → index (what is staged) and index → worktree
// (what is not staged yet). This file turns them into the rows the island draws (line numbers and
// the labels review comments use), the Stage or Unstage state of the file and of each hunk, and the
// patches that stage, unstage or discard one hunk.
//
// Why three diffs: a hunk of HEAD → worktree may be partly staged. Staging it applies the blocks of
// index → worktree that fall in the hunk (both diffs share the worktree side, so the hunk's new
// lines find them), unstaging reverses the blocks of HEAD → index in the hunk (both share HEAD's
// side). Blocks go bottom-up, one patch each, so a block's line numbers stay right for the next.
// Discard reverses the hunk itself on the worktree, with its context, after unstaging its staged
// part. Undo never re-derives a patch: io/diff.js snapshots the index entry (and the file, for a
// discard) first and puts the snapshot back.
import { parseDiff } from "../lib/review/diff.js";
import { toBlockPatch } from "../lib/review/blocks.js";
import { splitSections } from "./changes.js";

/** @typedef {import("../lib/review/diff.js").DiffFile} DiffFile */
/** @typedef {import("../lib/review/diff.js").ChangeBlock} ChangeBlock */

export const ROW_KIND = { hunk: "hunk", add: "add", del: "del", ctx: "ctx" };
// A file's or a hunk's stage state: all of it staged, some, none.
export const STAGE_STATE = { staged: "staged", partial: "partial", unstaged: "unstaged" };
// What a hunk button does.
export const HUNK_ACTIONS = ["stage", "unstage", "discard"];
// git apply arguments per step (lib/review/blocks.js ApplyAction; the hunk's own reverse has context).
export const APPLY_ARGS = {
  accept: ["--cached", "--unidiff-zero"],
  unstage: ["--cached", "-R", "--unidiff-zero"],
  reverseHunk: ["-R"],
};
// Rows past this many are left out (a generated file); the island says so.
export const MAX_ROWS = 3_000;
const ENDLESS = "\\ No newline at end of file";
const HUNK_START = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/;

/**
 * @typedef {{ kind: "hunk", text: string, hunk: number }
 *   | { kind: "add" | "del" | "ctx", text: string, o: number | null, n: number | null, label: string, hunk: number }} DiffRow
 * @typedef {{ head: DiffFile | null, staged: DiffFile | null, unstaged: DiffFile | null, isTracked: boolean }} FileDiffs
 * @typedef {"staged" | "partial" | "unstaged"} StageState
 * @typedef {"stage" | "unstage" | "discard"} HunkAction
 * @typedef {{ args: string[], patch: string }} ApplyStep
 */

// ---------- rows ----------

// The label a review comment carries (desk.js diffLines): removed lines by their old number, the
// others by their new one.
/** @param {{ kind: string, o: number | null, n: number | null }} row */
export const getLineLabel = ({ kind, o, n }) => (kind === ROW_KIND.del ? `removed line ${o}` : `line ${n}`);

// The comp's demo rows ([kind, text], hunk headers as ["hunk", "@@ -a,b +c,d @@"]) with line numbers
// as desk.js diffLines counts them: added and context lines in the new file, removed in the old.
/** @param {{ rows: string[][] }} params @returns {DiffRow[]} */
export const getDemoDiffRows = ({ rows }) => {
  let oldN = 1;
  let newN = 1;
  let hunk = -1;
  return rows.map(([kind, text]) => {
    if (kind === ROW_KIND.hunk) {
      const m = /-(\d+)(?:,\d+)? \+(\d+)/.exec(text);
      if (m) {
        oldN = Number(m[1]);
        newN = Number(m[2]);
      }
      hunk += 1;
      return { kind: "hunk", text, hunk };
    }
    const k = /** @type {"add" | "del" | "ctx"} */ (kind);
    const o = k === ROW_KIND.add ? null : oldN++;
    const n = k === ROW_KIND.del ? null : newN++;
    return { kind: k, text, o, n, label: getLineLabel({ kind: k, o, n }), hunk: Math.max(0, hunk) };
  });
};

/** @param {string} mark @returns {"add" | "del" | "ctx"} */
const toKind = (mark) => {
  switch (mark) {
    case "+": return "add";
    case "-": return "del";
    case " ": return "ctx";
    default: throw new Error(`unknown diff mark: ${mark}`);
  }
};

// A parsed git diff (lib/review/diff.js) as rows: each hunk's header, then its lines with the old
// and new line numbers git gave them.
/** @param {{ file: DiffFile | null }} params @returns {DiffRow[]} */
export const getDiffRows = ({ file }) => {
  /** @type {DiffRow[]} */
  const out = [];
  (file?.hunks ?? []).forEach((h, hunk) => {
    out.push({ kind: "hunk", text: h.header, hunk });
    for (const r of h.rows) {
      const kind = toKind(r.kind);
      out.push({ kind, text: r.text, o: r.oldNo, n: r.newNo, label: getLineLabel({ kind, o: r.oldNo, n: r.newNo }), hunk });
    }
  });
  return out;
};

// The first line a hunk changes, for its toast ("the hunk at line 12"): its first added or removed
// row's label number, else its header's new start.
/** @param {{ rows: DiffRow[], hunk: number }} params */
export const getHunkLine = ({ rows, hunk }) => {
  for (const r of rows) {
    if (r.kind === "hunk" || r.hunk !== hunk || r.kind === "ctx") continue;
    return (r.kind === "del" ? r.o : r.n) ?? 0;
  }
  const head = rows.find((r) => r.kind === "hunk" && r.hunk === hunk);
  const m = head ? HUNK_START.exec(head.text) : null;
  return m ? Number(m[3]) : 0;
};

// ---------- reading ----------

// The reader's sections (io/diff.js): head, staged, unstaged, tracked.
/** @param {{ text: string }} params @returns {FileDiffs} */
export const readFileDiffs = ({ text }) => {
  const s = splitSections(text);
  /** @param {string | undefined} body */
  const one = (body) => parseDiff(body ?? "")[0] ?? null;
  return { head: one(s.head), staged: one(s.staged), unstaged: one(s.unstaged), isTracked: (s.tracked ?? "").trim() === "1" };
};

// ---------- stage state ----------

// The file: Unstage once nothing is left to stage and something is staged (desk.js aria-pressed).
// A new file git does not track yet counts as unstaged.
/** @param {FileDiffs} diffs @returns {StageState} */
export const getFileStage = ({ staged, unstaged, isTracked }) => {
  if (!isTracked || !staged) return "unstaged";
  return unstaged ? "partial" : "staged";
};

/** @param {{ at: number, count: number, lo: number, hi: number }} params */
const touches = ({ at, count, lo, hi }) => (count > 0 ? at <= hi && at + count - 1 >= lo : at >= lo && at <= hi + 1);

// A hunk's span on one side: the first and last line it holds there (an empty side: the line
// after the header's start, and nothing before it).
/** @param {{ file: DiffFile, hunk: number, side: "old" | "new" }} params */
const getSpan = ({ file, hunk, side }) => {
  const h = file.hunks[hunk];
  const nos = (h?.rows ?? []).map((r) => (side === "old" ? r.oldNo : r.newNo)).filter((n) => n !== null);
  if (nos.length) return { lo: Math.min(...nos), hi: Math.max(...nos) };
  const m = HUNK_START.exec(h?.header ?? "");
  const start = m ? Number(side === "old" ? m[1] : m[3]) + 1 : 1;
  return { lo: start, hi: start - 1 };
};

// The blocks of index → worktree that fall in a HEAD hunk (shared worktree side).
/** @param {{ head: DiffFile, hunk: number, unstaged: DiffFile | null }} params @returns {ChangeBlock[]} */
const getUnstagedBlocks = ({ head, hunk, unstaged }) => {
  if (!unstaged) return [];
  const span = getSpan({ file: head, hunk, side: "new" });
  return unstaged.blocks.filter((b) => touches({ at: b.newAt, count: b.newLines.length, ...span }));
};

// The blocks of HEAD → index that fall in a HEAD hunk (shared HEAD side).
/** @param {{ head: DiffFile, hunk: number, staged: DiffFile | null }} params @returns {ChangeBlock[]} */
const getStagedBlocks = ({ head, hunk, staged }) => {
  if (!staged) return [];
  const span = getSpan({ file: head, hunk, side: "old" });
  return staged.blocks.filter((b) => touches({ at: b.oldAt, count: b.oldLines.length, ...span }));
};

// Each hunk of HEAD → worktree: staged when nothing in it is left to stage.
/** @param {FileDiffs} diffs @returns {StageState[]} */
export const getHunkStages = ({ head, staged, unstaged, isTracked }) => (head?.hunks ?? []).map((_, hunk) => {
  if (!isTracked) return "unstaged";
  const hasUnstaged = getUnstagedBlocks({ head: /** @type {DiffFile} */ (head), hunk, unstaged }).length > 0;
  const hasStaged = getStagedBlocks({ head: /** @type {DiffFile} */ (head), hunk, staged }).length > 0;
  if (hasUnstaged && hasStaged) return "partial";
  return hasUnstaged || !hasStaged ? "unstaged" : "staged";
});

// The hunk button's action: Unstage on a staged hunk, Stage otherwise.
/** @param {StageState} state @returns {"stage" | "unstage"} */
export const getStageAction = (state) => (state === "staged" ? "unstage" : "stage");

// ---------- patches ----------

// A path as git writes it in a patch (lib/review/blocks.js): quoted when it holds a quote, a
// backslash or a control character.
const NEEDS_QUOTE = /["\\\u0000-\u001f\u007f]/;
/** @param {{ side: "a" | "b", path: string }} params */
const toPatchPath = ({ side, path }) => (NEEDS_QUOTE.test(path) ? JSON.stringify(`${side}/${path}`) : `${side}/${path}`);

/** @param {DiffFile} file */
const toFileHeader = (file) => {
  const a = toPatchPath({ side: "a", path: file.path });
  const b = toPatchPath({ side: "b", path: file.path });
  const head = [`diff --git ${a} ${b}`];
  switch (file.status) {
    case "A": return [...head, `new file mode ${file.mode}`, "--- /dev/null", `+++ ${b}`];
    case "D": return [...head, `deleted file mode ${file.mode}`, `--- ${a}`, "+++ /dev/null"];
    case "M": return [...head, `--- ${a}`, `+++ ${b}`];
    default: throw new Error(`unknown file status: ${file.status}`);
  }
};

// One hunk of a diff as its own patch, exactly as git printed it (header and context included):
// reversed on the worktree it puts HEAD's lines back where they still are.
/** @param {{ file: DiffFile, hunk: number }} params */
export const toHunkPatch = ({ file, hunk }) => {
  const h = file.hunks[hunk];
  if (!h) throw new Error(`no hunk ${hunk} in ${file.path}`);
  const lines = h.rows.flatMap((r) => [`${r.kind}${r.text}`, ...(r.isEndless ? [ENDLESS] : [])]);
  return `${[...toFileHeader(file), h.header, ...lines].join("\n")}\n`;
};

/** @param {{ file: DiffFile, blocks: ChangeBlock[], action: "accept" | "unstage", by: "oldAt" | "newAt" }} params @returns {ApplyStep[]} */
const toBlockSteps = ({ file, blocks, action, by }) => [...blocks]
  .sort((x, y) => y[by] - x[by])
  .map((block) => ({ args: APPLY_ARGS[action], patch: toBlockPatch({ file, block, action }) }));

/**
 * The git apply steps for a hunk action, in order. Stage: the hunk's blocks not staged yet onto the
 * index, bottom-up by their index line. Unstage: its staged blocks off the index, bottom-up. Discard:
 * unstage what is staged, then the hunk reversed on the worktree. A new file git does not track is
 * one hunk: its Stage adds the file (the block is the whole file), its Discard removes it.
 * @param {FileDiffs & { hunk: number, action: HunkAction }} params
 * @returns {ApplyStep[]}
 */
export const getHunkSteps = ({ head, staged, unstaged, isTracked, hunk, action }) => {
  if (!head?.hunks[hunk]) return [];
  const unstagedHere = getUnstagedBlocks({ head, hunk, unstaged: isTracked ? unstaged : head });
  const stagedHere = isTracked ? getStagedBlocks({ head, hunk, staged }) : [];
  const unstage = stagedHere.length && staged ? toBlockSteps({ file: staged, blocks: stagedHere, action: "unstage", by: "newAt" }) : [];
  switch (action) {
    case "stage": {
      const from = isTracked ? unstaged : head;
      return from ? toBlockSteps({ file: from, blocks: unstagedHere, action: "accept", by: "oldAt" }) : [];
    }
    case "unstage":
      return unstage;
    case "discard":
      return [...unstage, { args: APPLY_ARGS.reverseHunk, patch: toHunkPatch({ file: head, hunk }) }];
    default:
      throw new Error(`unknown hunk action: ${action}`);
  }
};

// ---------- the head and the copy ----------

/** @param {string} path */
export const getFileName = (path) => path.split("/").pop() ?? path;

// The file Stage button (desk.js data-stage-file): Unstage once staged.
/** @param {StageState} state */
export const getStageLabel = (state) => (state === "staged" ? "Unstage" : "Stage");

export const DIFF_COPY = {
  close: "Close diff  esc",
  discardFile: "Discard file",
  hunkStage: "Stage",
  hunkUnstage: "Unstage",
  hunkDiscard: "Discard",
  reading: "Reading the diff…",
  binary: "Binary file: no lines to show. Stage and Discard file still work.",
  gone: "This file has no changes any more.",
};

// Toasts (desk.js: "Staged <path>.", "Unstaged <path>.", "Discarded the changes in <name>.").
/** @param {{ path: string }} params */
export const getStagedText = ({ path }) => `Staged ${path}.`;
/** @param {{ path: string }} params */
export const getUnstagedText = ({ path }) => `Unstaged ${path}.`;
/** @param {{ path: string }} params */
export const getDiscardedText = ({ path }) => `Discarded the changes in ${getFileName(path)}.`;

/** @param {{ action: HunkAction, path: string, line: number }} params */
export const getHunkText = ({ action, path, line }) => {
  const where = `the hunk at line ${line} of ${getFileName(path)}`;
  switch (action) {
    case "stage": return `Staged ${where}.`;
    case "unstage": return `Unstaged ${where}.`;
    case "discard": return `Discarded ${where}.`;
    default: throw new Error(`unknown hunk action: ${action}`);
  }
};

// A failed action: conflict when the file changed where the patch goes (git apply --check refused).
/** @param {{ verb: string, path: string, reason: "conflict" | "failed", message: string }} params */
export const getDiffFailedText = ({ verb, path, reason, message }) => (reason === "conflict"
  ? `Could not ${verb} in ${getFileName(path)}: the file changed since the diff was read.`
  : `Could not ${verb} in ${getFileName(path)}: ${String(message).split("\n")[0]}`);

// The note under a cut diff.
/** @param {{ total: number }} params */
export const getCutText = ({ total }) => `Showing the first ${MAX_ROWS} of ${total} lines.`;

// ---------- demo mode ----------

// Demo mode keeps Stage and Discard in omnia.desk.diffDemo: { staged: {path: true}, hunks:
// {"path#n": "staged"}, gone: {"path#n": true}, discarded: {path: true} }.
/** @typedef {{ staged?: Record<string, boolean>, hunks?: Record<string, string>, gone?: Record<string, boolean>, discarded?: Record<string, boolean> }} DemoDiffState */

/** @param {{ path: string, hunk: number }} params */
export const getHunkKey = ({ path, hunk }) => `${path}#${hunk}`;

// The demo rows without the hunks Discard took away.
/** @param {{ rows: DiffRow[], path: string, state: DemoDiffState | null }} params */
export const dropGoneHunks = ({ rows, path, state }) => rows.filter((r) => !state?.gone?.[getHunkKey({ path, hunk: r.hunk })]);

// A demo hunk's state: staged when the file or the hunk is.
/** @param {{ path: string, hunk: number, state: DemoDiffState | null }} params @returns {StageState} */
export const getDemoHunkStage = ({ path, hunk, state }) => (state?.staged?.[path] || state?.hunks?.[getHunkKey({ path, hunk })] === "staged" ? "staged" : "unstaged");

// The +/− counts of rows (the demo head after a hunk went).
/** @param {DiffRow[]} rows */
export const countRows = (rows) => ({
  add: rows.filter((r) => r.kind === "add").length,
  del: rows.filter((r) => r.kind === "del").length,
});
