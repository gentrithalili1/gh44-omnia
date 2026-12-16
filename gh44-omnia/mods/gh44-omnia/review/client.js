// Review I/O: the agent's worktree diff and its staged changes (git, read-only), the files its
// transcript edited, a file's text on both sides of the diff, a watch on the worktree, one block
// applied (stage, discard, unstage, undo), a worktree file's text (for outdated comments), and the
// editor that opens a file.
import { exec, watchFolder, readTextFile, writeTextFile } from "herdr";
import { findTranscriptPath } from "../context/client.js";
import { toSessionId } from "../context/headline.js";
import { findProgram, FROM_LOGIN_SHELL } from "../find-program.js";
import {
  parseDiff, filterPaths, readEditedFiles, pickEditor, toOpenCommand, readEditorEnv, getEditorLabel, EDIT_CALL, MAX_SOURCE_BYTES, KNOWN_EDITORS, EDITOR_ENV_MARKS, CLI_NAME,
} from "./state.js";
import { toMessage } from "../guards.js";

/** @typedef {import("./state.js").DiffFile} DiffFile */
// files: the changes not staged yet (index to worktree, new files included). staged: HEAD to index,
// without context. edited: the repo paths the agent's transcript edited; null: no transcript.
// head: HEAD's commit, null before the first one.
/**
 * @typedef {{ status: "success", root: string, files: DiffFile[], staged: DiffFile[], edited: string[] | null, head: string | null }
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

// HEAD's commit; null before the first commit.
/** @param {string} root */
const readHead = async (root) => {
  const r = await git({ root, args: ["rev-parse", "--verify", "-q", "HEAD"] });
  return r.code === 0 ? r.stdout.trim() : null;
};

// The agent's worktree and what changed in it. remote agents (machine/t3) are not read here.
// ignore, isAll: the list's reviewIgnore and All files, which pick the new files to read.
/** @param {{ folder: string, address: string, ignore: string[], isAll: boolean }} params @returns {Promise<ReviewLoad>} */
export async function loadReview({ folder, address, ignore, isAll }) {
  try {
    const top = await exec("git", ["rev-parse", "--show-toplevel"], { cwd: folder });
    if (top.code !== 0) return { status: "error", reason: "notRepo", message: failText(top) };
    const root = top.stdout.trim();
    const edited = await loadEditedFiles({ address, root });
    const [text, staged, head] = await Promise.all([loadPendingDiff({ root, edited, isAll, ignore }), loadStaged({ root }), readHead(root)]);
    if (staged.status === "error") return { status: "error", reason: "failed", message: staged.message };
    return { status: "success", root, files: parseDiff(text), staged: staged.files, edited, head };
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

// ---------- commit staged ----------

// The agent's Claude session (its transcript's file name), which keys its saved headline; null: no transcript.
/** @param {string} address @returns {Promise<string | null>} */
export async function findSessionId(address) {
  const path = await findTranscriptPath(address);
  return path ? toSessionId(path) : null;
}

const SHORT_SHA = 7;

// The new commit's sha and its short form, or why it failed (a hook's or git's message).
/** @typedef {{ status: "success", sha: string, short: string } | { status: "error", message: string }} CommitResult */

// git commit on what is staged only (no -a): the worktree's other edits stay out. Hooks run.
/** @param {{ root: string, message: string }} params @returns {Promise<CommitResult>} */
export async function commitStaged({ root, message }) {
  try {
    // -m keeps lines starting with # ("#146"): git strips comments only from a message it opened an editor for.
    const r = await exec("git", ["commit", "-q", "-m", message], { cwd: root });
    if (r.code !== 0) return { status: "error", message: failText(r) };
    const sha = await readHead(root);
    return sha ? { status: "success", sha, short: sha.slice(0, SHORT_SHA) } : { status: "error", message: "No commit after git commit" };
  } catch (error) {
    return { status: "error", message: toMessage(error) };
  }
}

// moved: HEAD is no longer the commit made here (a newer commit, or a reset), so nothing is undone.
/** @typedef {{ status: "success" } | { status: "error", reason: "moved" | "failed", message: string }} UndoCommitResult */

// Undo commit: a soft reset to the commit's parent, its changes staged again, only while HEAD is still that commit.
/** @param {{ root: string, sha: string }} params @returns {Promise<UndoCommitResult>} */
export async function undoCommit({ root, sha }) {
  try {
    if ((await readHead(root)) !== sha) return { status: "error", reason: "moved", message: "HEAD moved past the commit" };
    const r = await exec("git", ["reset", "-q", "--soft", `${sha}~1`], { cwd: root });
    return r.code === 0 ? { status: "success" } : { status: "error", reason: "failed", message: failText(r) };
  } catch (error) {
    return { status: "error", reason: "failed", message: toMessage(error) };
  }
}

// ---------- open in editor ----------

// The editor that opens files: its name, its label ("VS Code") and its CLI as found (null: opened by app name).
/** @typedef {{ name: string, label: string, program: string | null }} Editor */

// $VISUAL and $EDITOR as the login shell sets them, and where each known editor's CLI is: read once a session.
/** @type {Promise<string[]> | null} */
let editorEnv = null;
/** @type {Promise<string[]> | null} */
let installedEditors = null;
// Each editor's CLI as found; "" when looked for and not found.
/** @type {Record<string, string>} */
const editorPrograms = {};

const PRINT_EDITOR_ENV = `printf '${EDITOR_ENV_MARKS[0]}%s\\n${EDITOR_ENV_MARKS[1]}%s\\n' "$VISUAL" "$EDITOR"`;

const readEditorEnvOnce = () => {
  editorEnv ??= exec("sh", ["-c", FROM_LOGIN_SHELL, PRINT_EDITOR_ENV]).then((r) => readEditorEnv(r.stdout), () => readEditorEnv(""));
  return editorEnv;
};

// The known editors installed, in KNOWN_EDITORS order; their CLIs kept in editorPrograms.
const findInstalledOnce = () => {
  installedEditors ??= Promise.all(KNOWN_EDITORS.map(async (name) => {
    const path = await findProgram({ saved: null, probe: ["command", "-v", name] });
    if (path) editorPrograms[name] = path;
    return path ? [name] : [];
  })).then((found) => found.flat());
  return installedEditors;
};

// Another editor's CLI ("subl"), found once a session; null: none (an app name like "Sublime Text" never is one).
/** @param {string} name @returns {Promise<string | null>} */
const findOtherEditor = async (name) => {
  if (!CLI_NAME.test(name)) return null;
  if (!(name in editorPrograms)) editorPrograms[name] = (await findProgram({ saved: null, probe: ["command", "-v", name] })) ?? "";
  return editorPrograms[name] || null;
};

// The editor for the reviewEditor setting ("auto": $VISUAL / $EDITOR, then zed, cursor, code); null: none found.
/** @param {{ setting: string }} params @returns {Promise<Editor | null>} */
export async function findEditor({ setting }) {
  const [env, installed] = await Promise.all([readEditorEnvOnce(), findInstalledOnce()]);
  const name = pickEditor({ setting, env, installed });
  if (!name) return null;
  const program = KNOWN_EDITORS.includes(name) ? editorPrograms[name] || null : await findOtherEditor(name);
  return { name, label: getEditorLabel(name), program };
}

// Opens a repo file in the editor at a line (an unknown editor: its app, without the line).
/** @param {{ editor: Pick<Editor, "name" | "program">, root: string, path: string, line: number }} params @returns {Promise<{ status: "success" } | { status: "error", message: string }>} */
export async function openInEditor({ editor, root, path, line }) {
  try {
    const command = toOpenCommand({ editor: editor.name, program: editor.program, path: `${root}/${path}`, line });
    const r = await exec(command.program, command.args, { cwd: root });
    return r.code === 0 ? { status: "success" } : { status: "error", message: (r.stderr || r.stdout).trim() || `${command.program} exited with ${r.code}` };
  } catch (error) {
    return { status: "error", message: toMessage(error) };
  }
}
