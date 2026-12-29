// The folder a PR's agent works in. A review of someone else's PR: the main checkout as it is, moved up to
// the latest behind the running review. Anything else: the checkout that has the PR's branch, moved up to the PR's head when that is
// safe, else a new worktree on it, in the folder New work would pick (lib/omnia/worktree-path.js). The
// branch tracks the PR's head, a fork's too, so a plain `git push` lands on the PR. Nothing local is reset,
// overwritten or forced, and a step that fails takes back what the ones before it made. Thin.
import { exec } from "herdr";
import { getWorktreePath } from "../lib/omnia/worktree-path.js";
import { toMessage } from "../lib/omnia/guards.js";
import { getBranchCheckout, getBranchProblem, getCheckoutSpace, getForkUrl, getGitFolder, getSplitText, isRemoteOf } from "../model/githubRepos.js";
import { getSkillFetches } from "../model/githubTypes.js";
import { keepShared } from "./buildShared.js";
import { loadLists, loadRepo, readRoot } from "./worktrees.js";

/** @typedef {import("../model/githubTypes.js").GithubPr} GithubPr */
/** @typedef {import("./worktrees.js").WtRepo} WtRepo */
/** @typedef {{ branch: string, repo: string, oid: string, isFork: boolean }} PrHead repo: where the branch lives, "owner/name" */
// space: the open one in the folder, null: open one. unpushed: commits GitHub does not have. fetchProblem: why the latest is missing. filesProblem: it is fetched, but the files are not on it. undo: takes back what was made. update: brings the latest, once the agent has started.
/** @typedef {{ folder: string, machine: string | null, space: string | null, kind: import("../model/githubRepos.js").StartPlaceKind, unpushed: number, fetchProblem: string | null, filesProblem: import("../model/githubRepos.js").FilesProblem | null, undo: () => Promise<void>, update?: () => Promise<LatestProblems> }} PrFolder */
/** @typedef {{ fetchProblem: string | null, filesProblem: import("../model/githubRepos.js").FilesProblem | null }} LatestProblems */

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
// git's own clean-up locks refs, beside a review that fetches.
const NO_CLEANUP = ["-c", "gc.auto=0", "-c", "maintenance.auto=false"];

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

// Starts that move the same branch do it in turn: git fails the second of two fetches that move one ref.
// By main checkout and branch, "" for the main checkout's own; since when. A turn cut off with its copy runs out.
// ownFetches: when a skill that may fetch the default branch itself last started, by main checkout.
const { turns, ownFetches } = keepShared("githubWorktree1", () => ({ turns: /** @type {Map<string, number>} */ (new Map()), ownFetches: /** @type {Map<string, number>} */ (new Map()) }));
/** @template T @param {{ repo: WtRepo, branch?: string, cx: any, work: () => Promise<T> }} params @returns {Promise<T>} */
const inTurn = async ({ repo, branch = "", cx, work }) => {
  const key = JSON.stringify([repo.on, repo.main, branch]);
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
    const args = [...hooks, ...NO_CLEANUP, "-c", "merge.autoStash=false", "merge", "--quiet", "--ff-only", "--no-overwrite-ignore", latest];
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
/** @param {{ repo: WtRepo, head: PrHead, fetched: () => Promise<{ commit: string, remote: string }>, onStep: OnStep }} params @returns {Promise<Pick<PrFolder, "folder" | "unpushed" | "undo">>} */
const makeWorktree = async ({ repo, head, fetched, onStep }) => {
  const { branch } = head;
  const ref = `refs/heads/${branch}`;
  const local = await git({ repo, args: ["rev-parse", "--verify", "--quiet", ref] });
  const old = local.code === 0 ? local.out : null;
  const tracking = old ? await checkTracking({ repo, head }) : "nothing";
  // Both ask GitHub, so at once; the fetch ends either way, and the fork's own reason goes first.
  const [own, fetch] = await Promise.allSettled([checkForkBranch({ repo, head }), fetched()]);
  if (own.status === "rejected") throw own.reason;
  if (fetch.status === "rejected") throw fetch.reason;
  const { commit, remote } = fetch.value;
  onStep("worktree");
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
/** @param {{ repo: WtRepo, head: PrHead, folder: string, fetched: () => Promise<{ commit: string }> }} params @returns {Promise<LatestProblems>} */
const updateCheckout = async ({ repo, head, folder, fetched }) => {
  let latest;
  try {
    latest = (await fetched()).commit;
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

/** @typedef {(step: import("../model/githubRepos.js").StartStep) => void} OnStep */

// The repo and its checkouts, and the PR's branch on its way, while GitHub is asked who the PR's head is.
// The list knows the branch of a PR from the repo itself; the head has the last word.
/** @param {{ pr: GithubPr, repo: import("../model/githubRepos.js").GithubRepo, cx: any }} params */
const lookUp = async ({ pr, repo: known, cx }) => {
  const at = getGitFolder({ repo: known, branch: pr.branch });
  const repo = at ? await loadRepo({ folder: at.folder, on: at.machine }) : null;
  if (!repo) throw new Error(`open a space in ${known.repo} first`);
  const { checkouts } = await loadLists(repo);
  /** @param {PrHead} head */
  const fetch = (head) => inTurn({ repo, branch: head.branch, cx, work: () => fetchHead({ repo, head, cx, timeout: checkouts.some((c) => c.branch === head.branch) ? LATEST_WAIT_MS : SLOW_MS }) });
  const early = pr.isFork ? null : fetch({ branch: pr.branch, repo: known.repo, oid: "", isFork: false });
  // Its failure counts only where it is used.
  early?.catch(() => {});
  /** @param {PrHead} head */
  const fetched = (head) => (early && !head.isFork && head.branch === pr.branch ? early : fetch(head));
  return { repo, checkouts, fetched };
};

// Throws the reason when there is no folder to start in; nothing is left behind then.
/** @param {{ pr: GithubPr, repo: import("../model/githubRepos.js").GithubRepo, cx: any, onStep?: OnStep }} params @returns {Promise<PrFolder>} */
export const preparePrFolder = async ({ pr, repo: known, cx, onStep = () => {} }) => {
  const listed = getBranchProblem(pr.branch);
  if (listed) throw new Error(listed);
  onStep("fetching");
  const [asked, local] = await Promise.allSettled([loadHead({ pr, repo: known.repo }), lookUp({ pr, repo: known, cx })]);
  if (asked.status === "rejected") throw asked.reason;
  const head = asked.value;
  const problem = getBranchProblem(head.branch);
  if (problem) throw new Error(problem);
  if (local.status === "rejected") throw local.reason;
  const { repo, checkouts } = local.value;
  const fetched = () => local.value.fetched(head);
  const found = getBranchCheckout({ checkouts, branch: head.branch, main: repo.main, machine: repo.on, spaces: known.spaces });
  if (!found) return { ...await makeWorktree({ repo, head, fetched, onStep }), machine: repo.on, space: null, kind: "made", fetchProblem: null, filesProblem: null };
  await checkTracking({ repo, head });
  const latest = await updateCheckout({ repo, head, folder: found.folder, fetched });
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

// Where a review's fetch puts origin's default branch. Not origin's own copy: a fetch of the review itself
// that moves the same ref would fail. Nor FETCH_HEAD, which a review reads its PR from.
const LATEST_REF = "refs/omnia/latest";

// Origin's default branch fetched, no other one, and the main checkout's files moved up to it. number: a PR
// whose head comes along, for a skill that does not fetch it.
/** @param {{ repo: WtRepo, folder: string, number: number | null, cx: any }} params @returns {Promise<LatestProblems>} */
const getLatest = async ({ repo, folder, number, cx }) => {
  /** @type {string | null} */
  let branch;
  let latest = "";
  /** @type {string} */
  let copy;
  let before = "";
  try {
    // Origin may not answer in time.
    branch = await readDefaultBranch(repo).catch(() => null);
    if (!branch) return { fetchProblem: null, filesProblem: { kind: "unknown" } };
    copy = `refs/remotes/origin/${branch}`;
    before = (await git({ repo, args: ["rev-parse", "--verify", "--quiet", copy] })).out;
    const what = [`+refs/heads/${branch}:${LATEST_REF}`, ...(number === null ? [] : [`refs/pull/${number}/head`])];
    // --refmap=: the configured refs stay where they are.
    const r = await gitWhenFree({ repo, cx, timeout: LATEST_WAIT_MS, args: [...NO_CLEANUP, "fetch", "--quiet", "--no-tags", "--no-write-fetch-head", "--refmap=", "origin", ...what] });
    if (r.code !== 0) return { fetchProblem: getReason(r.err), filesProblem: null };
    latest = await mustGit({ repo, args: ["rev-parse", "--verify", `${LATEST_REF}^{commit}`] });
  } catch (error) {
    return { fetchProblem: toMessage(error), filesProblem: null };
  }
  try {
    const filesProblem = await moveUp({ repo, folder, branch, latest });
    // Origin's copy too, unless it moved meanwhile or a review may be fetching it right now.
    if (Date.now() - (ownFetches.get(repo.main) ?? 0) > LATEST_WAIT_MS) await git({ repo, args: ["update-ref", copy, latest, before || NO_COMMIT] });
    return { fetchProblem: null, filesProblem };
  } catch (error) {
    console.log(`gh44-desk: ${folder} not updated: ${toMessage(error)}`);
    return { fetchProblem: null, filesProblem: { kind: "unknown" } };
  } finally {
    await git({ repo, args: ["update-ref", "-d", LATEST_REF] }).catch(() => {});
  }
};

// Only looks here, so the review can start at once; update() then brings the latest.
/** @param {{ pr: GithubPr, skill: string, repo: import("../model/githubRepos.js").GithubRepo, cx: any }} params @returns {Promise<PrFolder & { update: () => Promise<LatestProblems> }>} */
export const prepareReviewFolder = async ({ pr, skill, repo: known, cx }) => {
  const at = getGitFolder({ repo: known, branch: null });
  const repo = at ? await loadRepo({ folder: at.folder, on: at.machine }) : null;
  if (!repo) throw new Error(`open a space in ${known.repo} first`);
  const { checkouts } = await loadLists(repo);
  const main = checkouts.find((c) => c.path === repo.main);
  if (!main) throw new Error(`${known.name} has no main checkout`);
  const fetches = getSkillFetches(skill);
  if (fetches === "more") ownFetches.set(repo.main, Date.now());
  const space = getCheckoutSpace({ checkouts, path: main.path, machine: repo.on, spaces: known.spaces });
  return {
    folder: main.path, machine: repo.on, space, kind: "review", unpushed: 0, fetchProblem: null, filesProblem: null, undo: async () => {},
    update: () => inTurn({ repo, cx, work: () => getLatest({ repo, folder: main.path, number: fetches === "nothing" ? pr.number : null, cx }) }),
  };
};
