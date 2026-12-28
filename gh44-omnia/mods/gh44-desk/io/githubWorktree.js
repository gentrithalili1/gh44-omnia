// The folder a PR's agent works in. A review of someone else's PR: the main checkout, with the latest
// fetched. Anything else: the checkout that has the PR's branch, moved up to the PR's head when that is
// safe, else a new worktree on it, in the folder New work would pick (lib/omnia/worktree-path.js). The
// branch tracks the PR's head, a fork's too, so a plain `git push` lands on the PR. Nothing local is reset,
// overwritten or forced, and a step that fails takes back what the ones before it made. Thin.
import { exec } from "herdr";
import { getWorktreePath } from "../lib/omnia/worktree-path.js";
import { toMessage } from "../lib/omnia/guards.js";
import { getBranchCheckout, getBranchProblem, getCheckoutSpace, getForkUrl, getGitFolder, getSplitText, isRemoteOf } from "../model/githubRepos.js";
import { loadLists, loadRepo, readRoot } from "./worktrees.js";

/** @typedef {import("../model/githubTypes.js").GithubPr} GithubPr */
/** @typedef {import("./worktrees.js").WtRepo} WtRepo */
/** @typedef {{ branch: string, repo: string, oid: string, isFork: boolean }} PrHead repo: where the branch lives, "owner/name" */
// space: the open one in the folder, null: open one. unpushed: commits GitHub does not have. fetchProblem: why the latest is missing. filesProblem: it is fetched, but the files are not on it. undo: takes back what was made.
/** @typedef {{ folder: string, machine: string | null, space: string | null, kind: import("../model/githubRepos.js").StartPlaceKind, unpushed: number, fetchProblem: string | null, filesProblem: import("../model/githubRepos.js").FilesProblem | null, undo: () => Promise<void> }} PrFolder */

// A fetch, or a big repo's checkout, can take minutes.
const SLOW_MS = 600_000;
const GH_MS = 30_000;
const FOLDER_TRIES = 20;
const HEAD_FIELDS = "headRefName,headRefOid,headRepository,headRepositoryOwner,isCrossRepository";
// Takes the first folder not there yet: mkdir makes it ours, so undo never removes someone else's.
const CLAIM_FOLDER = 'mkdir -p "$1" || exit 2; shift; for p; do mkdir "$p" 2>/dev/null && { printf %s "$p"; exit 0; }; done; echo "no free folder for it in Herdr\'s worktrees folder" >&2; exit 1';
// core.hooksPath may be a folder in the repo: a fork's checkout would run the fork's own scripts.
const NO_HOOKS = ["-c", "core.hooksPath=/dev/null"];
const NO_COMMIT = "0".repeat(40);

/** @param {{ repo: WtRepo, args: string[], cwd?: string, timeout?: number }} params No remote asks for a password: there is nowhere to type it. */
const git = async ({ repo, args, cwd = repo.main, timeout = SLOW_MS }) => {
  const r = await exec("env", ["GIT_TERMINAL_PROMPT=0", "LC_ALL=C", "git", ...args], { cwd, on: repo.on, timeout });
  return { code: Number(r.code), out: String(r.stdout ?? "").trim(), err: String(r.stderr ?? "").trim() };
};

// git's reason in one line, without its hints.
/** @param {string} err */
const getReason = (err) => {
  const lines = err.split("\n").map((l) => l.trim()).filter(Boolean);
  return (lines.find((l) => /^(fatal|error):/.test(l)) ?? lines[0] ?? "git gave no reason").replace(/^(fatal|error): /, "");
};

/** @param {Parameters<typeof git>[0]} params its answer; throws git's reason */
const mustGit = async (params) => {
  const r = await git(params);
  if (r.code !== 0) throw new Error(getReason(r.err));
  return r.out;
};

/** @param {{ pr: GithubPr, repo: string }} params @returns {Promise<PrHead>} */
const loadHead = async ({ pr, repo }) => {
  const r = await exec("gh", ["pr", "view", pr.url, "--json", HEAD_FIELDS], { timeout: GH_MS });
  if (r.code !== 0) throw new Error(getReason(String(r.stderr ?? "")));
  const head = JSON.parse(String(r.stdout));
  const isFork = head.isCrossRepository === true;
  const [owner, name] = [head.headRepositoryOwner?.login, head.headRepository?.name];
  if (isFork && !(owner && name)) throw new Error("its fork is gone, so nothing can be pushed to it");
  return { branch: String(head.headRefName ?? ""), oid: String(head.headRefOid ?? ""), isFork, repo: isFork ? `${owner}/${name}` : repo };
};

// What a local branch of the PR's name follows: the PR's head, nothing, or something else.
/** @param {{ repo: WtRepo, head: PrHead }} params @returns {Promise<"head" | "nothing" | "other">} */
const readTracking = async ({ repo, head }) => {
  /** @param {string} key */
  const read = async (key) => (await git({ repo, args: ["config", "--get", `branch.${head.branch}.${key}`] })).out;
  /** @param {string} remote a remote's name or URL */
  const isHeads = async (remote) => isRemoteOf({ url: (await git({ repo, args: ["config", "--get", `remote.${remote}.url`] })).out || remote, repo: head.repo });
  const [remote, merge, pushRemote] = await Promise.all([read("remote"), read("merge"), read("pushRemote")]);
  if (pushRemote && !(await isHeads(pushRemote))) return "other";
  if (!remote && !merge) return "nothing";
  return merge === `refs/heads/${head.branch}` && await isHeads(remote) ? "head" : "other";
};

// A branch of this name that is not the PR's: a push from it would land elsewhere.
/** @param {{ repo: WtRepo, head: PrHead }} params */
const checkTracking = async ({ repo, head }) => {
  const tracking = await readTracking({ repo, head });
  if (tracking === "head" || (tracking === "nothing" && !head.isFork)) return tracking;
  throw new Error(head.isFork
    ? `it comes from the fork ${head.repo}, and another branch ${head.branch} is here already`
    : `the branch ${head.branch} here follows another remote branch`);
};

// ── The latest code ──

// A start waits for the latest code, or for another start's turn, this long at most.
const LATEST_WAIT_MS = 120_000;
// Another git holds a lock: it clears by itself. "cannot lock ref" alone may never.
const LOCKED = /\.lock'?: File exists|another git process/i;
const LOCK_TRIES = 40;
const LOCK_WAIT_MS = 500;

/** @param {Parameters<typeof git>[0] & { cx: any }} params tried again while another git holds a lock */
const gitWhenFree = async ({ cx, ...params }) => {
  for (let tries = 1; ; tries += 1) {
    const r = await git(params);
    if (r.code === 0 || tries >= LOCK_TRIES || !LOCKED.test(r.err)) return r;
    await cx.sleep(LOCK_WAIT_MS);
  }
};

// Starts in one repo update it in turn: git fails the second of two fetches that move the same ref.
// By main checkout, since when; a turn cut off with its copy runs out.
/** @type {Map<string, number>} */
const turns = new Map();
/** @template T @param {{ repo: WtRepo, cx: any, work: () => Promise<T> }} params @returns {Promise<T>} */
const inTurn = async ({ repo, cx, work }) => {
  const key = JSON.stringify([repo.on, repo.main]);
  while (Date.now() - (turns.get(key) ?? 0) < LATEST_WAIT_MS) await cx.sleep(LOCK_WAIT_MS);
  const since = Date.now();
  turns.set(key, since);
  try {
    return await work();
  } finally {
    if (turns.get(key) === since) turns.delete(key);
  }
};

/** @param {{ repo: WtRepo, older: string, newer: string }} params */
const isAncestor = async ({ repo, older, newer }) => {
  const r = await git({ repo, args: ["merge-base", "--is-ancestor", older, newer] });
  if (r.code > 1) throw new Error(getReason(r.err));
  return r.code === 0;
};

// A checkout's files moved up to a commit: only on that branch, with nothing changed, and only in one
// try, as the person may switch branch while a lock is waited for. null: it has the commit.
/** @param {{ repo: WtRepo, folder: string, branch: string, latest: string, hooks?: string[] }} params @returns {Promise<import("../model/githubRepos.js").FilesProblem | null>} */
const moveUp = async ({ repo, folder, branch, latest, hooks = [] }) => {
  const own = `refs/heads/${branch}`;
  const status = await git({ repo, cwd: folder, args: ["--no-optional-locks", "status", "--porcelain"] });
  const on = await git({ repo, cwd: folder, args: ["symbolic-ref", "--quiet", "HEAD"] });
  if (on.out !== own) return { kind: "branch", branch: on.out.replace("refs/heads/", "") };
  if (status.code !== 0) return { kind: "refused" };
  if (status.out === "") {
    // --no-overwrite-ignore: git would replace an ignored file that the commit tracks, and keep no copy.
    const args = [...hooks, "-c", "merge.autoStash=false", "merge", "--quiet", "--ff-only", "--no-overwrite-ignore", latest];
    const merged = await git({ repo, cwd: folder, args });
    if (merged.code === 0) return null;
    if (LOCKED.test(merged.err)) return { kind: "busy" };
  }
  if (await isAncestor({ repo, older: latest, newer: own })) return null;
  if (status.out !== "") return { kind: "changes" };
  return { kind: await isAncestor({ repo, older: own, newer: latest }) ? "refused" : "split" };
};

// The PR's head commit, fetched. A same-repo branch also moves origin's copy of it, as any fetch does.
/** @param {{ repo: WtRepo, head: PrHead, cx: any, timeout?: number }} params @returns {Promise<{ commit: string, remote: string }>} */
const fetchHead = async ({ repo, head, cx, timeout = SLOW_MS }) => {
  /** @param {string[]} what */
  const fetch = async (what) => {
    const r = await gitWhenFree({ repo, cx, timeout, args: ["fetch", "--quiet", "--no-tags", ...what] });
    if (r.code !== 0) throw new Error(getReason(r.err));
  };
  const ref = `refs/heads/${head.branch}`;
  if (!head.isFork) {
    const copy = `refs/remotes/origin/${head.branch}`;
    await fetch(["origin", `+${ref}:${copy}`]);
    return { commit: await mustGit({ repo, args: ["rev-parse", "--verify", `${copy}^{commit}`] }), remote: "origin" };
  }
  const url = getForkUrl({ originUrl: await mustGit({ repo, args: ["config", "--get", "remote.origin.url"] }), repo: head.repo });
  if (!url) throw new Error(`the address of its fork ${head.repo} is unknown`);
  await fetch([url, ref]);
  const commit = await git({ repo, args: ["rev-parse", "--verify", `${head.oid}^{commit}`] });
  if (commit.code !== 0) throw new Error("its branch just moved on GitHub, try again");
  return { commit: commit.out, remote: url };
};

// A later PR of this repo from that branch must not find the fork's under its name.
/** @param {{ repo: WtRepo, head: PrHead }} params */
const checkForkBranch = async ({ repo, head }) => {
  if (!head.isFork) return;
  const own = await mustGit({ repo, args: ["ls-remote", "origin", `refs/heads/${head.branch}`] });
  if (own) throw new Error(`it comes from the fork ${head.repo}, and this repo has a branch ${head.branch} of its own`);
};

// Whether a local branch that does not fit GitHub's has only commits that were once there: a force-push
// replaced them. By the record git keeps of origin's copy; a fork has none.
/** @param {{ repo: WtRepo, head: PrHead, old: string }} params */
const isReplaced = async ({ repo, head, old }) => !head.isFork
  && (await git({ repo, args: ["merge-base", "--fork-point", `refs/remotes/origin/${head.branch}`, old] })).out === old;

/** @param {{ repo: WtRepo, branch: string }} params */
const claimFolder = async ({ repo, branch }) => {
  const root = await readRoot(repo);
  const tries = Array.from({ length: FOLDER_TRIES }, (_, attempt) => getWorktreePath({ root, repo: repo.name, name: branch, attempt }));
  const r = await exec("sh", ["-c", CLAIM_FOLDER, "sh", `${root}/${repo.name}`, ...tries], { on: repo.on });
  if (r.code !== 0) throw new Error(getReason(String(r.stderr ?? "")));
  return String(r.stdout);
};

// A new worktree on the PR's branch, made as a whole or not at all.
/** @param {{ repo: WtRepo, head: PrHead, cx: any }} params @returns {Promise<Pick<PrFolder, "folder" | "unpushed" | "undo">>} */
const makeWorktree = async ({ repo, head, cx }) => {
  const { branch } = head;
  const ref = `refs/heads/${branch}`;
  const local = await git({ repo, args: ["rev-parse", "--verify", "--quiet", ref] });
  const old = local.code === 0 ? local.out : null;
  const tracking = old ? await checkTracking({ repo, head }) : "nothing";
  await checkForkBranch({ repo, head });
  const { commit, remote } = await fetchHead({ repo, head, cx });
  const isBehind = old !== null && old !== commit && await isAncestor({ repo, older: old, newer: commit });
  if (old && old !== commit && !isBehind && !(await isAncestor({ repo, older: commit, newer: old }))) {
    throw new Error(getSplitText({ branch, isReplaced: await isReplaced({ repo, head, old }) }));
  }
  const unpushed = old && !isBehind ? Number(await mustGit({ repo, args: ["rev-list", "--count", `${commit}..${old}`] })) : 0;

  /** @type {(() => Promise<unknown>)[]} in the order to run them: the folder first, as it holds the branch */
  const steps = [];
  const undo = async () => { for (const step of steps.splice(0)) await step(); };
  try {
    const folder = await claimFolder({ repo, branch });
    steps.push(async () => {
      await git({ repo, args: ["worktree", "remove", "--force", folder] });
      const gone = await exec("sh", ["-c", '[ ! -e "$1" ] || rmdir "$1"', "sh", folder], { on: repo.on });
      if (gone.code !== 0) throw new Error(`the new worktree ${folder} failed and could not be removed`);
    });
    if (!old) {
      // The all-zero old value: git makes the branch only if there is still none. Undone only while it is where we put it.
      await mustGit({ repo, args: ["update-ref", ref, commit, NO_COMMIT] });
      steps.push(() => git({ repo, args: ["update-ref", "-d", ref, commit] }));
    }
    const hooks = head.isFork ? NO_HOOKS : [];
    await mustGit({ repo, args: [...hooks, "worktree", "add", "--quiet", folder, branch] });
    if (isBehind) await mustGit({ repo, cwd: folder, args: [...hooks, "merge", "--quiet", "--ff-only", commit] });
    if (tracking === "nothing") {
      /** @type {[string, string][]} pushRemote: a remote.pushDefault of the person's would win otherwise */
      const config = [["remote", remote], ["pushRemote", remote], ["merge", ref]];
      for (const [key, value] of config) {
        // Only a pushRemote can be there, and it is the PR's (checkTracking).
        if (old && (await git({ repo, args: ["config", "--get", `branch.${branch}.${key}`] })).code === 0) continue;
        steps.push(() => git({ repo, args: ["config", "--unset-all", `branch.${branch}.${key}`] }));
        await mustGit({ repo, args: ["config", "--replace-all", `branch.${branch}.${key}`, value] });
      }
    }
    return { folder, unpushed, undo };
  } catch (error) {
    await undo();
    throw error;
  }
};

// The checkout that has the PR's branch, moved up to the PR's head. What stops that goes in the toast.
/** @param {{ repo: WtRepo, head: PrHead, folder: string, cx: any }} params @returns {Promise<Pick<PrFolder, "fetchProblem" | "filesProblem">>} */
const updateCheckout = async ({ repo, head, folder, cx }) => {
  let latest;
  try {
    latest = (await fetchHead({ repo, head, cx, timeout: LATEST_WAIT_MS })).commit;
  } catch (error) {
    return { fetchProblem: toMessage(error), filesProblem: null };
  }
  try {
    return { fetchProblem: null, filesProblem: await moveUp({ repo, folder, branch: head.branch, latest, hooks: head.isFork ? NO_HOOKS : [] }) };
  } catch (error) {
    console.log(`gh44-desk: ${folder} not updated: ${toMessage(error)}`);
    return { fetchProblem: null, filesProblem: { kind: "unknown" } };
  }
};

// Throws the reason when there is no folder to start in; nothing is left behind then.
/** @param {{ pr: GithubPr, repo: import("../model/githubRepos.js").GithubRepo, cx: any }} params @returns {Promise<PrFolder>} */
export const preparePrFolder = async ({ pr, repo: known, cx }) => {
  const { repo: name, spaces } = known;
  const head = await loadHead({ pr, repo: name });
  const problem = getBranchProblem(head.branch);
  if (problem) throw new Error(problem);
  const at = getGitFolder({ repo: known, branch: head.branch });
  const repo = at ? await loadRepo({ folder: at.folder, on: at.machine }) : null;
  if (!repo) throw new Error(`open a space in ${name} first`);
  const { checkouts } = await loadLists(repo);
  const found = getBranchCheckout({ checkouts, branch: head.branch, main: repo.main, machine: repo.on, spaces });
  if (!found) return { ...await makeWorktree({ repo, head, cx }), machine: repo.on, space: null, kind: "made", fetchProblem: null, filesProblem: null };
  await checkTracking({ repo, head });
  const latest = await inTurn({ repo, cx, work: () => updateCheckout({ repo, head, folder: found.folder, cx }) });
  // Switched while git fetched: the skill would work on another branch.
  if (latest.filesProblem?.kind === "branch") throw new Error(`the folder that had ${head.branch} just switched to ${latest.filesProblem.branch || "no branch"}. Start it again`);
  const kind = found.isMain ? "main" : found.space ? "open" : "existing";
  return { folder: found.folder, machine: repo.on, space: found.space, kind, unpushed: 0, ...latest, undo: async () => {} };
};

// ── Reviews ──

/** @param {WtRepo} repo origin's default branch; null when neither git nor origin says */
const readDefaultBranch = async (repo) => {
  const known = await git({ repo, args: ["symbolic-ref", "--quiet", "refs/remotes/origin/HEAD"] });
  if (known.code === 0) return known.out.replace("refs/remotes/origin/", "");
  const asked = await git({ repo, args: ["ls-remote", "--symref", "origin", "HEAD"], timeout: LATEST_WAIT_MS });
  return /^ref: refs\/heads\/(\S+)\s+HEAD$/m.exec(asked.out)?.[1] ?? null;
};

// The main checkout's files moved up to origin's default branch.
/** @param {{ repo: WtRepo, folder: string }} params */
const updateFiles = async ({ repo, folder }) => {
  const branch = await readDefaultBranch(repo);
  return branch ? moveUp({ repo, folder, branch, latest: `refs/remotes/origin/${branch}` }) : { kind: /** @type {const} */ ("unknown") };
};

// The latest of origin and the PR's head, with no local branch for it, then the checkout's files.
// Nothing here stops the review: what went wrong goes in its toast.
/** @param {{ repo: WtRepo, folder: string, number: number, cx: any }} params @returns {Promise<Pick<PrFolder, "fetchProblem" | "filesProblem">>} */
const getLatest = async ({ repo, folder, number, cx }) => {
  try {
    for (const what of [[], [`refs/pull/${number}/head`]]) {
      const r = await gitWhenFree({ repo, cx, args: ["fetch", "--quiet", "origin", ...what], timeout: LATEST_WAIT_MS });
      if (r.code !== 0) return { fetchProblem: getReason(r.err), filesProblem: null };
    }
  } catch (error) {
    return { fetchProblem: toMessage(error), filesProblem: null };
  }
  try {
    return { fetchProblem: null, filesProblem: await updateFiles({ repo, folder }) };
  } catch (error) {
    console.log(`gh44-desk: ${folder} not updated: ${toMessage(error)}`);
    return { fetchProblem: null, filesProblem: { kind: "unknown" } };
  }
};

/** @param {{ pr: GithubPr, repo: import("../model/githubRepos.js").GithubRepo, cx: any }} params @returns {Promise<PrFolder>} */
export const prepareReviewFolder = async ({ pr, repo: known, cx }) => {
  const at = getGitFolder({ repo: known, branch: null });
  const repo = at ? await loadRepo({ folder: at.folder, on: at.machine }) : null;
  if (!repo) throw new Error(`open a space in ${known.repo} first`);
  const { checkouts } = await loadLists(repo);
  const main = checkouts.find((c) => c.path === repo.main);
  if (!main) throw new Error(`${known.name} has no main checkout`);
  const latest = await inTurn({ repo, cx, work: () => getLatest({ repo, folder: main.path, number: pr.number, cx }) });
  const space = getCheckoutSpace({ checkouts, path: main.path, machine: repo.on, spaces: known.spaces });
  return { folder: main.path, machine: repo.on, space, kind: "review", unpushed: 0, ...latest, undo: async () => {} };
};
