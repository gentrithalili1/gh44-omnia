// A file's diff on the stage at work (slice 5.4; model/diff.js). Reads the file's three diffs with
// one read-only script; Stage, Unstage and Discard (per file and per hunk) run one script each that
// first snapshots the file's index entry (and, for a discard, copies the file to a temp folder),
// then changes git, and puts the snapshot back itself when a step fails. Undo (a toast's, ⌘Z) puts
// the same snapshot back, so it restores exactly what was there. Demo mode never runs git: Stage and
// Discard change omnia.desk.diffDemo, as the comp changes its own state. Thin.
import { exec, checking, run } from "herdr";
import {
  readFileDiffs, getHunkSteps, getHunkText, getStagedText, getUnstagedText, getDiscardedText, getDiffFailedText, getHunkKey,
} from "../model/diff.js";
import { setTabDiff } from "../model/changes.js";
import { readStore, writeStore } from "./shared.js";
import { isDemo } from "./live.js";
import { readTabs } from "./tabs.js";
import { syncCanvas } from "./canvas.js";
import { putOnStage } from "./stage.js";
import { showToast } from "./toasts.js";
import { READ_FILE, RUN_OP, RESTORE, EXIT_CONFLICT } from "./diffScripts.js";
import { takeReviewFile } from "./review.js";

/** @typedef {import("../model/diff.js").FileDiffs} FileDiffs */
/** @typedef {import("../model/diff.js").HunkAction} HunkAction */
/** @typedef {{ path: string, author: string, worktree: string | null }} TabDiff */
/** @typedef {{ status: "success", snapshot: Snapshot } | { status: "error", reason: "conflict" | "failed", message: string }} OpResult */
/** @typedef {{ root: string, path: string, entry: string, backup: string, hadFile: boolean }} Snapshot */

const SCRIPT_TIMEOUT_MS = 15_000;
const GRID = "grid";

/** @param {{ script: string, args: string[] }} params */
const runScript = ({ script, args }) => exec("bash", ["-c", script, "bash", ...args], { timeout: SCRIPT_TIMEOUT_MS });

/** @param {unknown} error */
const toText = (error) => (error instanceof Error ? error.message : String(error));

// ---------- reading ----------

/** @param {{ root: string, path: string }} params @returns {Promise<FileDiffs>} */
export const readFileDiff = async ({ root, path }) => {
  const r = await runScript({ script: READ_FILE, args: [root, path] });
  if ((r.code ?? 0) !== 0) throw new Error(String(r.stderr ?? "").trim() || `exit ${r.code}`);
  return readFileDiffs({ text: String(r.stdout ?? "") });
};

// The active tab's diff, or null.
/** @returns {{ tabId: string, diff: TabDiff } | null} */
export const readShownDiff = () => {
  const { tabs, active } = readTabs();
  const tab = tabs.find((t) => t.id === active);
  const diff = /** @type {any} */ (tab?.diff);
  if (!tab || tab.kind !== "team" || typeof diff?.path !== "string") return null;
  return { tabId: tab.id, diff: { path: diff.path, author: String(diff.author ?? ""), worktree: typeof diff.worktree === "string" ? diff.worktree : null } };
};

// The diff part reads again at once after an action (it also reads every 2 s while it shows).
const bumpDiff = () => writeStore({ name: "diffTick", value: Number(readStore("diffTick")) + 1 });

// ---------- running an action ----------

/** @param {{ root: string, path: string, op: string, steps?: import("../model/diff.js").ApplyStep[] }} params @returns {Promise<OpResult>} */
const runOp = async ({ root, path, op, steps = [] }) => {
  try {
    const r = await runScript({ script: RUN_OP, args: [root, path, op, ...steps.flatMap((s) => [s.args.join(" "), s.patch])] });
    const code = r.code ?? 0;
    if (code !== 0) return { status: "error", reason: code === EXIT_CONFLICT ? "conflict" : "failed", message: String(r.stderr ?? "").trim() || `exit ${code}` };
    const [entry = "", backup = "", had = "0"] = String(r.stdout ?? "").split("\n");
    return { status: "success", snapshot: { root, path, entry: entry.trim(), backup: backup.trim(), hadFile: had.trim() === "1" } };
  } catch (error) {
    return { status: "error", reason: "failed", message: toText(error) };
  }
};

// Undo kind "diffRestore": the snapshot back, then the diff again on its tab when the action had
// closed it (Discard file). Runs without a cx: an exec promise needs none (io/canvas.js does the same).
/** @param {{ snapshot: Snapshot, reopen?: { tabId: string, diff: TabDiff } | null }} params */
export const restoreSnapshot = ({ snapshot, reopen = null }) => {
  void (async () => {
    try {
      const { root, path, entry, backup, hadFile } = snapshot;
      const r = await runScript({ script: RESTORE, args: [root, path, entry, backup, hadFile ? "1" : "0"] });
      if ((r.code ?? 0) !== 0) throw new Error(String(r.stderr ?? "").trim() || `exit ${r.code}`);
      if (reopen) reopenDiff(reopen);
      bumpDiff();
    } catch (error) {
      showToast({ text: `Could not undo in ${snapshot.path}: ${toText(error).split("\n")[0]}` });
    }
  })();
};

/** @param {{ tabId: string, diff: TabDiff }} params */
const reopenDiff = ({ tabId, diff }) => {
  writeStore({ name: "tabs", value: setTabDiff({ tabs: readStore("tabs"), id: tabId, diff }) });
  syncCanvas();
};

// Undo kind "diffDemo": the demo state before the action, and the diff again when it had closed.
/** @param {{ state: unknown, reopen?: { tabId: string, diff: TabDiff } | null }} params */
export const restoreDemo = ({ state, reopen = null }) => {
  writeStore({ name: "diffDemo", value: state });
  if (reopen) reopenDiff(reopen);
};

/** @param {{ text: string, snapshot: Snapshot, reopen?: { tabId: string, diff: TabDiff } | null }} params */
const toastWithUndo = ({ text, snapshot, reopen = null }) => showToast({ text, undo: { kind: "diffRestore", snapshot, reopen } });

/** @param {{ verb: string, path: string, result: OpResult }} params */
const toastFailure = ({ verb, path, result }) => {
  if (result.status !== "error") return;
  showToast({ text: getDiffFailedText({ verb, path, reason: result.reason, message: result.message }) });
};

// ---------- closing the diff ----------

// × and esc (desk.js data-close-diff): the stage shows its member again. Returns whether a diff
// was open (esc closes one layer).
export const closeShownDiff = () => {
  const shown = readShownDiff();
  if (!shown) return false;
  const { tabs } = readTabs();
  writeStore({ name: "tabs", value: setTabDiff({ tabs: readStore("tabs"), id: shown.tabId, diff: null }) });
  const tab = tabs.find((t) => t.id === shown.tabId);
  // Stage and Focus: the stage member back in the agent block (agent.focus after the stage shows).
  if (tab?.kind === "team" && tab.layout !== GRID) putOnStage({ id: tab.focus ?? tab.root ?? "" });
  else syncCanvas();
  // Demo mode sends no agent.focus for demo ids: the real agent the stage showed before the diff
  // goes back, so the agent block does not draw the window's fallback (06 change 37).
  const before = readStore("stageAgent");
  if (isDemo() && !checking() && tab?.layout !== GRID && typeof before === "string" && before) run("agent.focus", { terminal: before });
  return true;
};

// ---------- the file ----------

/** @param {DemoDiffState} state */
const copyDemo = (state) => JSON.parse(JSON.stringify(state ?? {}));
/** @typedef {import("../model/diff.js").DemoDiffState} DemoDiffState */

// Stage or Unstage the whole file (desk.js data-stage-file), with Undo.
/** @param {{ diff: TabDiff, isStaged: boolean }} params */
export const toggleFileStage = ({ diff, isStaged }) => {
  const { path } = diff;
  const text = isStaged ? getUnstagedText({ path }) : getStagedText({ path });
  if (isDemo() || checking()) {
    const before = /** @type {DemoDiffState} */ (readStore("diffDemo"));
    const next = copyDemo(before);
    next.staged = { ...next.staged, [path]: !isStaged };
    next.hunks = Object.fromEntries(Object.entries(next.hunks ?? {}).filter(([k]) => !k.startsWith(`${path}#`)));
    writeStore({ name: "diffDemo", value: next });
    showToast({ text, undo: { kind: "diffDemo", state: before } });
    return;
  }
  const root = diff.worktree;
  if (!root) return;
  void (async () => {
    const result = await runOp({ root, path, op: isStaged ? "unstage" : "stage" });
    bumpDiff();
    if (result.status === "success") toastWithUndo({ text, snapshot: result.snapshot });
    else toastFailure({ verb: isStaged ? "unstage the file" : "stage the file", path, result });
  })();
};

// Discard file (desk.js discardFile): throws away the file's changes against HEAD and closes the
// diff; Undo brings back the file, its index entry and the diff.
/** @param {{ diff: TabDiff }} params */
export const discardFile = ({ diff }) => {
  const shown = readShownDiff();
  const reopen = shown ? { tabId: shown.tabId, diff } : null;
  const { path } = diff;
  if (isDemo() || checking()) {
    const before = /** @type {DemoDiffState} */ (readStore("diffDemo"));
    const next = copyDemo(before);
    next.discarded = { ...next.discarded, [path]: true };
    writeStore({ name: "diffDemo", value: next });
    // Slice 5.5: the file's review comments go with it, and come back with its Undo.
    const comments = takeReviewFile({ author: diff.author, path });
    closeShownDiff();
    showToast({ text: getDiscardedText({ path }), undo: { kind: "diffDemo", state: before, reopen, comments } });
    return;
  }
  const root = diff.worktree;
  if (!root) return;
  void (async () => {
    const result = await runOp({ root, path, op: "discard" });
    if (result.status !== "success") {
      toastFailure({ verb: "discard the file", path, result });
      return;
    }
    const comments = takeReviewFile({ author: diff.author, path });
    if (readShownDiff()?.diff.path === path) closeShownDiff();
    bumpDiff();
    showToast({ text: getDiscardedText({ path }), undo: { kind: "diffRestore", snapshot: result.snapshot, reopen, comments } });
  })();
};

// ---------- one hunk ----------

/**
 * Stage, Unstage or Discard one hunk, with Undo. diffs: the file's last read (live); line: the
 * hunk's first changed line, for the toast.
 * @param {{ diff: TabDiff, diffs: FileDiffs | null, hunk: number, action: HunkAction, line: number }} params
 */
export const runHunkAction = ({ diff, diffs, hunk, action, line }) => {
  const { path } = diff;
  const text = getHunkText({ action, path, line });
  if (isDemo() || checking()) {
    const before = /** @type {DemoDiffState} */ (readStore("diffDemo"));
    const next = copyDemo(before);
    const key = getHunkKey({ path, hunk });
    switch (action) {
      case "stage":
      case "unstage":
        next.hunks = { ...next.hunks, [key]: action === "stage" ? "staged" : "unstaged" };
        if (action === "unstage" && next.staged?.[path]) next.staged = { ...next.staged, [path]: false };
        break;
      case "discard":
        next.gone = { ...next.gone, [key]: true };
        break;
      default:
        throw new Error(`unknown hunk action: ${action}`);
    }
    writeStore({ name: "diffDemo", value: next });
    showToast({ text, undo: { kind: "diffDemo", state: before } });
    return;
  }
  const root = diff.worktree;
  if (!root || !diffs) return;
  const steps = getHunkSteps({ ...diffs, hunk, action });
  if (!steps.length) {
    bumpDiff();
    return;
  }
  void (async () => {
    const result = await runOp({ root, path, op: action === "discard" ? "steps-discard" : "steps", steps });
    bumpDiff();
    if (result.status === "success") toastWithUndo({ text, snapshot: result.snapshot });
    else toastFailure({ verb: `${action} the hunk`, path, result });
  })();
};
