// Review I/O: the agent's worktree diff and its staged changes (git, read-only), the files its
// transcript edited, a file's text on both sides of the diff, a watch on the worktree, one block
// applied (stage, discard, unstage, undo), and a worktree file's text (for outdated comments).
import { exec, watchFolder, readTextFile, writeTextFile } from "herdr";
import { findTranscriptPath } from "../context/client.js";
import { parseDiff, filterPaths, readEditedFiles, EDIT_CALL, MAX_SOURCE_BYTES } from "./state.js";
import { toMessage } from "../guards.js";

/** @typedef {import("./state.js").DiffFile} DiffFile */
// files: the changes not staged yet (index to worktree, new files included). staged: HEAD to index,
// without context. edited: the repo paths the agent's transcript edited; null: no transcript.
/**
 * @typedef {{ status: "success", root: string, files: DiffFile[], staged: DiffFile[], edited: string[] | null }
 *   | { status: "error", reason: "notRepo" | "failed", message: string }} ReviewLoad
 */

// Reads write nothing under .git (no index refresh or lock, no fsmonitor cookie): the folder watch
// would see it, and every refresh would start the next one (as the Changes mod reads). Paths come
// back as they are, not quoted, unless they hold a quote, backslash or control character.
const READ = ["--no-optional-locks", "-c", "core.fsmonitor=false", "-c", "diff.autoRefreshIndex=false", "-c", "core.quotePath=false"];
const DIFF = ["--no-color", "--no-ext-diff", "--no-textconv"];
// New files past this many are left out: a fresh node_modules must not stall the tab.
const MAX_NEW_FILES = 200;
// git diff --no-index exits 1 when the files differ.
const DIFF_FOUND = 1;

/** @param {{ root: string, args: string[] }} params */
const git = ({ root, args }) => exec("git", [...READ, ...args], { cwd: root });

/** @param {{ code: number, stderr: string, stdout: string }} r */
const failText = (r) => (r.stderr || r.stdout).trim() || `git exited with ${r.code}`;

// The agent's edited files: its transcript's Edit, MultiEdit and Write calls. null: no transcript.
/** @param {{ address: string, root: string }} params @returns {Promise<string[] | null>} */
async function loadEditedFiles({ address, root }) {
  const path = await findTranscriptPath(address);
  if (!path) return null;
  const r = await exec("grep", ["-oE", EDIT_CALL, path]);
  // grep exits 1 when nothing matched: no edits yet.
  return readEditedFiles({ output: r.code === 0 ? r.stdout : "", root });
}

// The worktree's changes not staged yet: tracked files (git diff), then new ones (diff --no-index
// from /dev/null), only those the list would show (filterPaths), so ignored or others' new files cost no git run.
/** @param {{ root: string, edited: string[] | null, isAll: boolean, ignore: string[] }} params @returns {Promise<string>} */
async function loadPendingDiff({ root, edited, isAll, ignore }) {
  const tracked = await git({ root, args: ["diff", ...DIFF] });
  if (tracked.code !== 0) throw new Error(failText(tracked));
  const others = await git({ root, args: ["ls-files", "--others", "--exclude-standard", "-z"] });
  if (others.code !== 0) throw new Error(failText(others));
  const added = filterPaths({ paths: others.stdout.split("\0").filter(Boolean), edited, isAll, ignore }).slice(0, MAX_NEW_FILES);
  const diffs = [tracked.stdout];
  for (const path of added) {
    const r = await git({ root, args: ["diff", ...DIFF, "--no-index", "--", "/dev/null", path] });
    if (r.code === DIFF_FOUND) diffs.push(r.stdout);
  }
  return diffs.join("");
}

// The agent's worktree and what changed in it. remote agents (machine/t3) are not read here.
// ignore, isAll: the list's reviewIgnore and All files, which pick the new files to read.
/** @param {{ folder: string, address: string, ignore: string[], isAll: boolean }} params @returns {Promise<ReviewLoad>} */
export async function loadReview({ folder, address, ignore, isAll }) {
  try {
    const top = await exec("git", ["rev-parse", "--show-toplevel"], { cwd: folder });
    if (top.code !== 0) return { status: "error", reason: "notRepo", message: failText(top) };
    const root = top.stdout.trim();
    const edited = await loadEditedFiles({ address, root });
    const [text, staged] = await Promise.all([loadPendingDiff({ root, edited, isAll, ignore }), loadStaged({ root })]);
    if (staged.status === "error") return { status: "error", reason: "failed", message: staged.message };
    return { status: "success", root, files: parseDiff(text), staged: staged.files, edited };
  } catch (error) {
    return { status: "error", reason: "failed", message: toMessage(error) };
  }
}

// What staged changes there are (HEAD to index, no context), for the Accepted list.
/** @typedef {{ status: "success", files: DiffFile[] } | { status: "error", message: string }} StagedLoad */

/** @param {{ root: string }} params @returns {Promise<StagedLoad>} */
export async function loadStaged({ root }) {
  try {
    const r = await git({ root, args: ["diff", "--cached", "-U0", ...DIFF] });
    if (r.code !== 0) return { status: "error", message: failText(r) };
    return { status: "success", files: parseDiff(r.stdout) };
  } catch (error) {
    return { status: "error", message: toMessage(error) };
  }
}

// A file's whole text on each side of the diff, for its syntax colors. null: the file is not on that
// side. tooLarge: a side is over MAX_SOURCE_BYTES, so neither is read.
/**
 * @typedef {{ status: "success", old: string | null, new: string | null } | { status: "tooLarge" }
 *   | { status: "error", message: string }} SourcesLoad
 */

// A file that is not there (deleted in the worktree) reads as null.
/** @param {string} path @returns {Promise<string | null>} */
const readOptionalFile = async (path) => {
  try {
    return await readTextFile(path);
  } catch {
    return null;
  }
};

// The worktree file's size in bytes (wc -c reads the size, not the file); 0 when it is not there.
/** @param {string} file */
const readFileSize = async (file) => {
  const r = await exec("wc", ["-c", file]);
  return r.code === 0 ? Number.parseInt(r.stdout, 10) || 0 : 0;
};

// The diff is index to worktree, so the old side is the index's text (HEAD's when nothing is staged).
// Sizes first, so a file over 1 MiB is never read whole.
/** @param {{ root: string, path: string }} params @returns {Promise<SourcesLoad>} */
export async function loadSources({ root, path }) {
  try {
    const file = `${root}/${path}`;
    const [oldSize, newSize] = await Promise.all([git({ root, args: ["cat-file", "-s", `:${path}`] }), readFileSize(file)]);
    // cat-file fails when the index has no such file: a new file.
    const isInIndex = oldSize.code === 0;
    if ((isInIndex && Number(oldSize.stdout.trim()) > MAX_SOURCE_BYTES) || newSize > MAX_SOURCE_BYTES) return { status: "tooLarge" };
    const [old, next] = await Promise.all([isInIndex ? git({ root, args: ["cat-file", "blob", `:${path}`] }) : null, readOptionalFile(file)]);
    return { status: "success", old: old?.code === 0 ? old.stdout : null, new: next };
  } catch (error) {
    return { status: "error", message: toMessage(error) };
  }
}

/** @typedef {import("./blocks.js").ApplyAction} ApplyAction */

/** @param {ApplyAction} action */
const getApplyArgs = (action) => {
  switch (action) {
    case "accept": return ["--cached"];
    case "reject": return ["-R"];
    case "unstage": return ["--cached", "-R"];
    case "redo": return [];
    default: {
      /** @type {never} */
      const unknownAction = action;
      return unknownAction;
    }
  }
};

const PATCH_NAME = "block.patch";

/** @param {string} folder */
const removeFolder = async (folder) => {
  try {
    await exec("rm", ["-rf", folder]);
  } catch {
    // A temp folder left behind is harmless: the system clears it.
  }
};

// conflict: git apply --check refused it, the file changed where the block goes. failed: anything else.
/** @typedef {{ status: "success" } | { status: "error", reason: "conflict" | "failed", message: string }} ApplyResult */

// The patch goes to git apply as a file in a fresh temp folder (exec has no input, and a large file's
// patch is too long for an argument), removed after. --check first, so a conflict is told apart.
/** @param {{ root: string, action: ApplyAction, patch: string }} params @returns {Promise<ApplyResult>} */
export async function applyBlock({ root, action, patch }) {
  /** @type {string | null} */
  let folder = null;
  try {
    const made = await exec("mktemp", ["-d", "-t", "omnia-review.XXXXXX"]);
    if (made.code !== 0) return { status: "error", reason: "failed", message: failText(made) };
    folder = made.stdout.trim();
    const file = `${folder}/${PATCH_NAME}`;
    await writeTextFile(file, patch, null);
    const args = ["apply", ...getApplyArgs(action), "--unidiff-zero"];
    const check = await exec("git", [...args, "--check", file], { cwd: root });
    if (check.code !== 0) return { status: "error", reason: "conflict", message: failText(check) };
    const r = await exec("git", [...args, file], { cwd: root });
    return r.code === 0 ? { status: "success" } : { status: "error", reason: "failed", message: failText(r) };
  } catch (error) {
    return { status: "error", reason: "failed", message: toMessage(error) };
  } finally {
    if (folder) await removeFolder(folder);
  }
}

// Resolves once something in the worktree changes; cancel() stops it.
/** @param {string} root */
export const watchWorktree = (root) => watchFolder(root);

// A worktree file's text, for the drafts on it; null: the file is gone or can't be read.
/** @param {{ root: string, path: string }} params @returns {Promise<string | null>} */
export async function readWorktreeFile({ root, path }) {
  try {
    return await readTextFile(`${root}/${path}`);
  } catch {
    // Unreadable reads as gone: its drafts show as outdated.
    return null;
  }
}
