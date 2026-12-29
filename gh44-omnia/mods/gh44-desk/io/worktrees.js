// The worktrees and branches dialog at work (model/worktrees.js): opening it, reading the repo with
// git and gh on the space's machine, and what its buttons do. Creating, removing and Undo run in the
// tab row (runInTabRow), which outlives the dialog, so closing it midway never leaves one half done.
// Demo mode reads the demo repo and changes nothing. Thin.
import { run, exec, home, appHome, readTextFile, openOverlay, closeOverlay, checking, spaces, panes, terminals } from "herdr";
import {
  parseRefs, getBase, parseCommitFacts, parsePrs, getItems, getLoss, hasMoreToLose, getDemoWorktrees, NO_FACTS, REFS_FORMAT, BASE_FORMAT, BASE_REFS, PR_FIELDS, DEMO_MAIN,
} from "../model/worktrees.js";
import { getSpaceCloseOrder } from "../model/menus.js";
import { CURRENT_CHECKOUT } from "../model/newWork.js";
import { parseCheckouts, getRemoveCommands } from "../lib/spaces/worktreeList.js";
import { where, repoName } from "../lib/spaces/spaceGit.js";
import { getWorktreesRoot, getWorktreePath } from "../lib/omnia/worktree-path.js";
import { readStore, writeStore } from "./shared.js";
import { readWorld, isDemo } from "./live.js";
import { endAgents } from "./paneClose.js";
import { queueRowAction } from "./rowActions.js";
import { openFolderAsSpace } from "./openSpaces.js";

/** @typedef {import("../model/worktrees.js").WtItem} WtItem */
/** @typedef {import("../model/worktrees.js").WtLists} WtLists */
/** @typedef {import("../model/worktrees.js").WtFacts} WtFacts */
/** main: its main checkout (or bare folder), where git runs; on: its machine, null for this computer. */
/** @typedef {{ main: string, name: string, on: string | null }} WtRepo */
/** @typedef {{ status: "done", note?: string } | { status: "failed", reason: string }} WtOutcome */
/** @typedef {{ item: WtItem, didDeleteBranch: boolean }} WtRemoved */

const WORKTREES_BOX = { width: 940, height: 580 };
const WORKTREES_STEPS = ["manage", "new", "remove"];
// Adding or removing a folder of a big repo, and a fetch, can take minutes.
const SLOW_MS = 600_000;
// How long a closed space's programs may take to stop.
const STOP_WAIT_MS = 10_000;
const STOP_POLL_MS = 50;
const PR_LIMIT = "100";
// Commits counted by one run: many short runs side by side, not one long one.
const COMMITS_PER_RUN = 25;
// Folders tried for a new worktree: the plain one, then "-2", "-3"….
const FOLDER_TRIES = 20;

// ── Opening ──

/** @param {{ space: string, step?: string, folder?: string | null }} params folder: a worktree not open as a space */
export const openWorktrees = ({ space, step = "manage", folder = null }) => {
  if (checking() || !WORKTREES_STEPS.includes(step)) return;
  const open = readStore("worktreesOverlay");
  if (open) closeOverlay(String(open));
  const id = openOverlay({ mod: "gh44-desk", kind: "dialog", frame: "none", ...WORKTREES_BOX, props: { part: "worktrees", space, step, folder } });
  writeStore({ name: "worktreesOverlay", value: id });
};

/** @param {string | null} id */
export const forgetWorktrees = (id) => {
  if (id && readStore("worktreesOverlay") === id) writeStore({ name: "worktreesOverlay", value: null });
};

// ── Reading ──

/** @param {{ cwd: string, on: string | null, args: string[], timeout?: number }} params */
const git = async ({ cwd, on, args, timeout }) => {
  const r = await exec("git", args, { cwd, on, ...(timeout ? { timeout } : {}) });
  const [out, err] = [r.stdout, r.stderr].map((s) => String(s ?? "").trim());
  return { isOk: r.code === 0, out, err: err || out || `git ${args[0]} failed` };
};

/** @param {Parameters<typeof git>[0]} params its answer; throws git's reason */
const readGit = async (params) => {
  const r = await git(params);
  if (!r.isOk) throw new Error(r.err);
  return r.out;
};

// Where the dialog was opened: a space's folder now and its machine.
/** @param {{ space: string, folder: string | null }} params @returns {{ folder: string | null, on: string | null }} */
export const readPlace = ({ space, folder }) => {
  if (isDemo()) return { folder: folder ?? DEMO_MAIN, on: null };
  const found = /** @type {any[]} */ (spaces() ?? []).find((s) => s.id === space);
  if (!found) return { folder, on: null };
  const [on, at] = JSON.parse(where(found, panes() ?? []));
  return { folder: folder ?? at ?? null, on };
};

// The repo a folder is in; null outside git.
/** @param {{ folder: string, on: string | null }} params @returns {Promise<WtRepo | null>} */
export const loadRepo = async ({ folder, on }) => {
  if (isDemo()) return { main: DEMO_MAIN, name: "gh44-omnia", on: null };
  const common = await git({ cwd: folder, on, args: ["rev-parse", "--path-format=absolute", "--git-common-dir"] });
  if (!common.isOk) {
    if (/not a git repository/i.test(common.err)) return null;
    throw new Error(common.err);
  }
  return { main: common.out.replace(/\/\.git$/, ""), name: repoName(common.out), on };
};

/** @param {{ folder: string, on: string | null }} params */
export const initRepo = async ({ folder, on }) => {
  if (!isDemo()) await readGit({ cwd: folder, on, args: ["init"] });
};

/** @param {WtRepo} repo @returns {Promise<WtLists>} */
export const loadLists = async ({ main, on }) => {
  if (isDemo()) return getDemoWorktrees({ now: Date.now() }).lists;
  const [listText, refsText, baseText] = await Promise.all([
    readGit({ cwd: main, on, args: ["-c", "core.quotePath=false", "worktree", "list", "--porcelain"] }),
    readGit({ cwd: main, on, args: ["for-each-ref", `--format=${REFS_FORMAT}`, "refs/heads"] }),
    readGit({ cwd: main, on, args: ["for-each-ref", `--format=${BASE_FORMAT}`, ...BASE_REFS] }),
  ]);
  const checkouts = parseCheckouts({ listText, refsText });
  return { checkouts, refs: parseRefs(refsText), base: getBase({ text: baseText, mainBranch: checkouts.find((c) => c.isMain)?.branch ?? null }) };
};

// The rows now: the lists and facts with the open spaces and their agents, live.
/** @param {{ lists: WtLists, facts: WtFacts, on: string | null }} params @returns {WtItem[]} */
export const readItems = ({ lists, facts, on }) => {
  if (isDemo()) {
    const demo = getDemoWorktrees({ now: Date.now() });
    return getItems({ lists, facts, spaces: demo.spaces, members: demo.members, machine: null });
  }
  const ps = panes() ?? [];
  const at = /** @type {any[]} */ (spaces() ?? []).map((s) => {
    const [machine, folder] = JSON.parse(where(s, ps));
    return { id: s.id, machine, at: folder ?? null };
  });
  return getItems({ lists, facts, spaces: at, machine: on, members: readWorld().members });
};

// A folder's uncommitted files (never waiting on, or taking, git's lock) and whether it has submodules.
/** @param {{ path: string, on: string | null }} params */
const readFolder = async ({ path, on }) => {
  const [status, modules] = await Promise.all([
    readGit({ cwd: path, on, args: ["--no-optional-locks", "-c", "core.fsmonitor=false", "status", "--porcelain", "--untracked-files=all"] }),
    git({ cwd: path, on, args: ["config", "--file", ".gitmodules", "--get-regexp", "path"] }),
  ]);
  return { changed: status.split("\n").filter(Boolean).length, hasSubmodules: modules.isOk && modules.out !== "" };
};

// For each commit: how many commits are on no remote and not in the base, and how many the base has that it lacks.
const COUNT_COMMITS = 'base=$1; shift; for h; do u=$(git rev-list --count "$h" --not --remotes ${base:+"$base"} 2>/dev/null); '
  + 'b=; [ -n "$base" ] && b=$(git rev-list --count "$h..$base" 2>/dev/null); printf "%s\\t%s\\t%s\\n" "$h" "$u" "$b"; done';
/** @param {{ repo: WtRepo, heads: string[], base: string | null }} params */
const readCommits = async ({ repo, heads, base }) => {
  const r = await exec("sh", ["-c", COUNT_COMMITS, "sh", base ?? "", ...heads], { cwd: repo.main, on: repo.on, timeout: SLOW_MS });
  if (r.code !== 0) throw new Error(String(r.stderr ?? "").trim() || "git could not count commits");
  return parseCommitFacts(String(r.stdout ?? ""));
};

// The newest PRs and the person's own (in a busy repo theirs are not among the newest). No gh, or no GitHub: none.
/** @param {WtRepo} repo */
const readPrs = async ({ main, on }) => {
  /** @param {string[]} more */
  const list = (more) => exec("gh", ["pr", "list", "--state", "all", "--limit", PR_LIMIT, "--json", PR_FIELDS, ...more], { cwd: main, on }).catch(() => null);
  const found = await Promise.all([list([]), list(["--author", "@me"])]);
  return parsePrs(found.map((r) => (r?.code === 0 ? String(r.stdout ?? "") : "")));
};

// What git and gh know beyond the lists, handed over as each answer comes: the rows show without waiting.
/** @param {{ repo: WtRepo, lists: WtLists, onFacts: (facts: Partial<WtFacts>) => void }} params */
export const loadFacts = async ({ repo, lists, onFacts }) => {
  if (isDemo()) {
    onFacts(getDemoWorktrees({ now: Date.now() }).facts);
    return;
  }
  const heads = [...new Set([...lists.refs.map((r) => r.head), ...lists.checkouts.map((c) => c.head ?? "")])].filter(Boolean);
  const runs = Array.from({ length: Math.ceil(heads.length / COMMITS_PER_RUN) }, (_, i) => heads.slice(i * COMMITS_PER_RUN, (i + 1) * COMMITS_PER_RUN));
  /** @param {string} what @param {Promise<void>} work a fact not read stays unknown, and unknown is never safe to remove */
  const attempt = (what, work) => work.catch((error) => console.log(`gh44-desk: worktrees ${what}: ${error}`));
  await Promise.all([
    ...lists.checkouts.map((c) => attempt(`status of ${c.path}`, readFolder({ path: c.path, on: repo.on }).then((f) => onFacts({ folders: { [c.path]: f } })))),
    ...runs.map((some) => attempt("commits", readCommits({ repo, heads: some, base: lists.base?.ref ?? null }).then((commits) => onFacts({ commits })))),
    attempt("PRs", readPrs(repo).then((prs) => onFacts({ prs }))),
  ]);
};

/** @param {WtRepo} repo @returns {Promise<number | null>} when it was last fetched, in seconds */
export const readFetchedAt = async ({ main, on }) => {
  if (isDemo()) return Math.round(Date.now() / 1000) - 120;
  const r = await exec("sh", ["-c", 'date -r "$(git rev-parse --git-path FETCH_HEAD)" +%s'], { cwd: main, on }).catch(() => null);
  return r?.code === 0 ? Number(String(r.stdout).trim()) || null : null;
};

/** @param {WtRepo} repo */
export const fetchRepo = async ({ main, on }) => {
  if (isDemo()) return;
  // No remote asks for a password here: there is nowhere to type it.
  const r = await exec("env", ["GIT_TERMINAL_PROMPT=0", "git", "fetch", "--all", "--quiet"], { cwd: main, on, timeout: SLOW_MS });
  if (r.code !== 0) throw new Error(String(r.stderr ?? "").trim() || "git fetch failed");
};

// ── Going there ──

/** @param {{ item: WtItem, on: string | null, focus?: boolean }} params its open space, else a new one in its folder */
export const showItem = ({ item, on, focus = true }) => {
  if (isDemo()) return;
  if (item.spaces[0]) run("space.select", { id: item.spaces[0] });
  else openFolderAsSpace({ folder: item.path, machine: on, focus });
};

// New work with this worktree picked. space: the one the dialog was opened on.
/** @param {{ item: WtItem, space: string }} params */
export const startAgentIn = ({ item, space }) => {
  if (isDemo()) return;
  if (item.spaces[0]) queueRowAction({ kind: "newWork", space: item.spaces[0], checkout: CURRENT_CHECKOUT });
  else queueRowAction({ kind: "worktreeAgent", space, folder: item.path });
};

/** @param {string} path */
export const showInFinder = async (path) => {
  if (!isDemo()) await exec("open", ["-R", path]);
};

// ── Changing ──

// How long the tab row gets to take a job before the dialog runs it itself.
const JOB_TAKE_MS = 1000;
const JOBS_KEY = "gh44DeskWorktreeJobs";

// On globalThis, not in module scope: Herdr loads a module once per source version, so after an
// edit (a linked mod does not hot reload) the dialog and the tab row can run two versions of it.
/** @returns {{ seq: number, waiting: Map<string, (cx: any) => Promise<void>> }} */
const getJobs = () => {
  const scope = /** @type {any} */ (globalThis);
  scope[JOBS_KEY] ??= { seq: 0, waiting: new Map() };
  return scope[JOBS_KEY];
};

// The tab row's side of runInTabRow (io/rowActions.js "worktreeJob"). Whoever takes a job runs it, once.
/** @param {{ id: string, cx: any }} params */
export const runWorktreeJob = async ({ id, cx }) => {
  const { waiting } = getJobs();
  const job = waiting.get(id);
  waiting.delete(id);
  await job?.(cx);
};

// Run work with the tab row's cx, which outlives the dialog; with the dialog's own when the tab row does not take it.
/** @param {{ work: (cx: any) => Promise<WtOutcome>, cx: any }} params @returns {Promise<WtOutcome>} */
export const runInTabRow = ({ work, cx }) => new Promise((resolve) => {
  const jobs = getJobs();
  jobs.seq += 1;
  const id = `wt-${jobs.seq}`;
  jobs.waiting.set(id, async (workCx) => {
    try {
      resolve(await work(workCx));
    } catch (error) {
      resolve({ status: "failed", reason: error instanceof Error ? error.message : String(error) });
    }
  });
  queueRowAction({ kind: "worktreeJob", id });
  cx.spawn(async (/** @type {any} */ ownCx) => {
    await ownCx.sleep(JOB_TAKE_MS);
    await runWorktreeJob({ id, cx: ownCx });
  });
});

/** @param {string | null} on */
const readHome = async (on) => {
  if (!on) return home();
  const r = await exec("sh", ["-c", 'printf %s "$HOME"'], { on });
  if (r.code !== 0 || !String(r.stdout).trim()) throw new Error("Could not find the home folder there.");
  return String(r.stdout).trim();
};

/** @param {WtRepo} repo @returns {Promise<string>} where its worktrees go: Herdr's worktrees.directory */
export const readRoot = async ({ on }) => {
  if (isDemo()) return "/demo/worktrees";
  const [settingsText, userHome] = await Promise.all([readTextFile(`${appHome()}/settings.json`), readHome(on)]);
  const root = getWorktreesRoot({ settingsText, userHome });
  if (!root) throw new Error("worktrees.directory in settings.json is not a full path.");
  return root;
};

// The first folder that is not there yet: one left behind is never reused.
/** @param {{ repo: WtRepo, branch: string }} params */
const readFreePath = async ({ repo, branch }) => {
  const root = await readRoot(repo);
  const tries = Array.from({ length: FOLDER_TRIES }, (_, attempt) => getWorktreePath({ root, repo: repo.name, name: branch, attempt }));
  const r = await exec("sh", ["-c", 'for p; do [ -e "$p" ] || { printf %s "$p"; exit 0; }; done; exit 1', "sh", ...tries], { on: repo.on });
  if (r.code !== 0) throw new Error(`No free folder for ${branch} in ${root}/${repo.name}.`);
  return String(r.stdout);
};

// A worktree of a branch: a new one from `from`, or one that exists (from null). Its folder.
/** @param {{ repo: WtRepo, branch: string, from: string | null }} params */
export const addWorktree = async ({ repo, branch, from }) => {
  const path = await readFreePath({ repo, branch });
  // --no-track: a branch started from origin/main must not push to main.
  const args = from ? ["worktree", "add", "--no-track", "-b", branch, path, from] : ["worktree", "add", path, branch];
  await readGit({ cwd: repo.main, on: repo.on, args, timeout: SLOW_MS });
  return path;
};

/** @param {{ repo: WtRepo, branch: string, from: string }} params */
export const addBranch = async ({ repo, branch, from }) => {
  await readGit({ cwd: repo.main, on: repo.on, args: ["branch", "--no-track", branch, from] });
};

/** @param {{ repo: WtRepo, from: string, to: string }} params */
export const renameBranch = async ({ repo, from, to }) => {
  await readGit({ cwd: repo.main, on: repo.on, args: ["branch", "-m", from, to] });
};

// Merge the base into a worktree. A conflict is taken back: it is for a person or an agent to solve.
/** @param {{ repo: WtRepo, item: WtItem, base: import("../model/worktrees.js").WtBase }} params @returns {Promise<WtOutcome>} */
export const mergeBase = async ({ repo, item, base }) => {
  const at = { cwd: item.path ?? repo.main, on: repo.on };
  const merged = await git({ ...at, args: ["merge", "--no-edit", base.ref], timeout: SLOW_MS });
  if (merged.isOk) return { status: "done" };
  const isStarted = (await git({ ...at, args: ["rev-parse", "-q", "--verify", "MERGE_HEAD"] })).isOk;
  if (!isStarted) return { status: "failed", reason: merged.err };
  await readGit({ ...at, args: ["merge", "--abort"] });
  return { status: "failed", reason: `${item.name} and ${base.branch} change the same lines. Nothing was merged: merge it in the worktree.` };
};

// Close a worktree's spaces and wait until their programs, and agents without a pane, have stopped.
/** @param {{ item: WtItem, cx: any }} params */
const closeSpaces = async ({ item, cx }) => {
  if (item.spaces.length === 0) return;
  const { members } = readWorld();
  const agents = item.spaces.flatMap((space) => getSpaceCloseOrder({ members, space }));
  const tabs = new Set(/** @type {any[]} */ (spaces() ?? []).filter((s) => item.spaces.includes(s.id)).flatMap((s) => (s.tabs ?? []).map((/** @type {any} */ t) => t.id)));
  const closing = new Set([...agents, .../** @type {any[]} */ (panes() ?? []).filter((p) => p.terminal && tabs.has(p.tab)).map((p) => p.terminal)]);
  for (const id of item.spaces) run("space.close", { id, confirmed: true });
  const readLive = () => /** @type {any[]} */ (terminals() ?? []).filter((t) => (t.state ?? "live") === "live" && closing.has(t.address)).map((t) => t.address);
  await cx.sleep(STOP_POLL_MS);
  const paneless = readLive().filter((id) => agents.includes(id));
  if (paneless.length > 0) endAgents({ order: agents.filter((id) => paneless.includes(id)) });
  for (let waited = 0; readLive().length > 0; waited += STOP_POLL_MS) {
    if (waited >= STOP_WAIT_MS) throw new Error("Its space is closed, but its programs have not stopped yet. Try again.");
    await cx.sleep(STOP_POLL_MS);
  }
};

/** @param {{ repo: WtRepo, id: string }} params a row read again from git */
const readItemNow = async ({ repo, id }) => {
  const lists = await loadLists(repo);
  const [seen] = readItems({ lists, facts: NO_FACTS, on: repo.on }).filter((i) => i.id === id);
  if (!seen) return null;
  const [folder, commits] = await Promise.all([
    seen.path ? readFolder({ path: seen.path, on: repo.on }) : null,
    readCommits({ repo, heads: [seen.head], base: lists.base?.ref ?? null }),
  ]);
  const facts = { folders: seen.path && folder ? { [seen.path]: folder } : {}, commits, prs: {} };
  return readItems({ lists, facts, on: repo.on }).find((i) => i.id === id) ?? null;
};

/**
 * Remove a worktree, its branch too when asked, or a branch with no folder. It looks again first:
 * more to lose than the question said stops it, before anything closes.
 * @param {{ repo: WtRepo, item: WtItem, shouldDeleteBranch: boolean, cx: any }} params
 * @returns {Promise<WtOutcome>}
 */
export const removeItem = async ({ repo, item, shouldDeleteBranch, cx }) => {
  const fresh = await readItemNow({ repo, id: item.id });
  if (!fresh || fresh.path !== item.path) return { status: "failed", reason: `${item.name} has changed since. Look again.` };
  if (fresh.isProtected) return { status: "failed", reason: `${item.name} is the main checkout's.` };
  const now = { ...fresh, isMerged: item.isMerged && fresh.head === item.head };
  const [asked, loss] = [item, now].map((i) => getLoss({ item: i, shouldDeleteBranch }));
  if (!asked || !loss || hasMoreToLose({ asked, now: loss })) return { status: "failed", reason: `${item.name} has new work since you asked. Look again.` };
  const git1 = { cwd: repo.main, on: repo.on };
  if (now.path) {
    await closeSpaces({ item: now, cx });
    // Forced only over what the question named; else git itself refuses a folder with changes.
    const { worktree } = getRemoveCommands({ path: now.path, branch: null, isForced: loss.files > 0 || now.hasSubmodules, isLocked: now.isLocked, shouldDeleteBranch: false });
    await readGit({ ...git1, args: worktree, timeout: SLOW_MS });
  }
  if (!now.branch || (now.path && !shouldDeleteBranch)) return { status: "done" };
  // An agent may have committed while it was closing: then the branch stays.
  const head = await git({ ...git1, args: ["rev-parse", `refs/heads/${now.branch}`] });
  const kept = head.out === now.head ? await git({ ...git1, args: ["branch", "-D", now.branch] }) : { isOk: false, err: "it has a new commit" };
  if (kept.isOk) return { status: "done" };
  return now.path ? { status: "done", note: `Removed the worktree, but the branch stayed: ${kept.err}` } : { status: "failed", reason: kept.err };
};

// Undo a removal: the branch at its old commit, the folder at its old place, and its space open again.
/** @param {{ repo: WtRepo, removed: WtRemoved[] }} params @returns {Promise<WtOutcome>} */
export const restoreItems = async ({ repo, removed }) => {
  const at = { cwd: repo.main, on: repo.on };
  for (const { item, didDeleteBranch } of removed) {
    if (didDeleteBranch && item.branch) {
      await readGit({ ...at, args: ["branch", "--no-track", item.branch, item.head] });
      // A remote branch that is gone since leaves it without one.
      if (item.upstream) await git({ ...at, args: ["branch", `--set-upstream-to=${item.upstream}`, item.branch] });
    }
    if (!item.path || !item.branch) continue;
    await readGit({ ...at, args: ["worktree", "add", item.path, item.branch], timeout: SLOW_MS });
    if (item.spaces.length > 0) showItem({ item: { ...item, spaces: [] }, on: repo.on, focus: false });
  }
  return { status: "done" };
};
