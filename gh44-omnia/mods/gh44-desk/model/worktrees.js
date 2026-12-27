// Pure, so tests/ can load it.
// The worktrees and branches dialog (docs/redesign/spikes/worktrees-dialog): a repo's worktrees
// (folders with a branch checked out) and branches (no folder) from git's answers, what each row
// says, what a removal would lose, and where new work may start.
import { formatAge, getSpacesInCheckout } from "../lib/spaces/worktreeList.js";
import { cleanBranch } from "./newWork.js";

/** @typedef {import("../lib/spaces/worktreeList.js").Checkout} Checkout */
/** @typedef {"worktree" | "branch"} WtTab */
/** @typedef {"open" | "shut" | "merged"} WtGroup */
/** @typedef {"open" | "draft" | "merged" | "closed"} PrState */
/** @typedef {{ number: number, state: PrState, url: string, head: string }} WtPr */
/** @typedef {{ name: string, at: number, head: string, upstream: string | null }} BranchRef */
/** ref: what git compares with (origin/main); branch: its name (main). */
/** @typedef {{ ref: string, branch: string }} WtBase */
/** changed: uncommitted files, ignored ones left out. */
/** @typedef {{ changed: number, hasSubmodules: boolean }} FolderFacts */
/** unpushed: commits on no remote and not in the base; behind: commits the base has and it lacks. */
/** @typedef {{ unpushed: number, behind: number }} CommitFacts */
/** folders by path, commits by commit id, prs by branch. A missing entry is not read yet. */
/** @typedef {{ folders: Record<string, FolderFacts>, commits: Record<string, CommitFacts>, prs: Record<string, WtPr> }} WtFacts */
/** @typedef {{ checkouts: Checkout[], refs: BranchRef[], base: WtBase | null }} WtLists */
/** @typedef {{ id: string, space: string | null, state: string }} WtMember */
/**
 * One row. id: the branch, or the folder of a worktree on no branch. path null: a branch with no folder.
 * isProtected: the main checkout or the base branch, never removed or renamed. A null fact is not read yet.
 * @typedef {{ id: string, branch: string | null, name: string, path: string | null, head: string, upstream: string | null, at: number,
 *   isMain: boolean, isBase: boolean, isProtected: boolean, isLocked: boolean, spaces: string[], agents: WtMember[],
 *   changed: number | null, hasSubmodules: boolean, unpushed: number | null, behind: number | null, pr: WtPr | null, isMerged: boolean }} WtItem
 */

export const TABS = /** @type {const} */ (["worktree", "branch"]);
export const TAB_COPY = {
  worktree: { icon: "worktree", label: "Worktrees", hint: "folders with a branch checked out", none: "No worktrees yet.", create: "New worktree" },
  branch: { icon: "branch", label: "Branches", hint: "not checked out in any folder", none: "Every branch has a worktree.", create: "New branch" },
};
export const GROUP_COPY = { open: "Open", shut: "Not open", merged: "Merged" };
const GROUP_ORDER = /** @type {const} */ (["open", "shut", "merged"]);

/** @type {WtFacts} */
export const NO_FACTS = { folders: {}, commits: {}, prs: {} };

/** @param {number} n @param {string} word */
export const count = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;

// ── Reading git and gh ──

export const REFS_FORMAT = "%(refname:short)%09%(committerdate:unix)%09%(objectname)%09%(upstream:short)";
/** @param {string} text @returns {BranchRef[]} */
export const parseRefs = (text) => text.split("\n").filter(Boolean).map((line) => {
  const [name, at, head, upstream] = line.split("\t");
  return { name, at: Number(at) || 0, head: head ?? "", upstream: upstream || null };
});

export const BASE_FORMAT = "%(refname)%09%(symref)";
export const BASE_REFS = ["refs/remotes/origin/HEAD", "refs/remotes/origin/main", "refs/remotes/origin/master", "refs/heads/main", "refs/heads/master"];
const REMOTE = "refs/remotes/";
const REMOTE_ORIGIN = `${REMOTE}origin/`;
const LOCAL = "refs/heads/";
/** @param {string} full @returns {WtBase} */
const toBase = (full) => (full.startsWith(REMOTE)
  ? { ref: full.slice(REMOTE.length), branch: full.slice(REMOTE_ORIGIN.length) }
  : { ref: full.slice(LOCAL.length), branch: full.slice(LOCAL.length) });

// The branch work goes back to: the remote's default, else main or master, else what the main checkout is on.
/** @param {{ text: string, mainBranch: string | null }} params @returns {WtBase | null} */
export const getBase = ({ text, mainBranch }) => {
  const found = new Map(text.split("\n").filter(Boolean).map((l) => /** @type {[string, string]} */ ([l.split("\t")[0], l.split("\t")[1] ?? ""])));
  const target = found.get(BASE_REFS[0]);
  if (target?.startsWith(REMOTE_ORIGIN)) return toBase(target);
  const ref = BASE_REFS.slice(1).find((r) => found.has(r));
  if (ref) return toBase(ref);
  return mainBranch ? { ref: mainBranch, branch: mainBranch } : null;
};

// Lines of "<commit>\t<not pushed>\t<behind>"; a commit git could not count is left out.
/** @param {string} text @returns {Record<string, CommitFacts>} */
export const parseCommitFacts = (text) => Object.fromEntries(text.split("\n").filter(Boolean).flatMap((line) => {
  const [head, unpushed, behind] = line.split("\t");
  return unpushed ? [[head, { unpushed: Number(unpushed), behind: Number(behind) || 0 }]] : [];
}));

/** @param {{ state: string, isDraft?: boolean }} pr @returns {PrState} */
const toPrState = ({ state, isDraft }) => {
  if (state === "MERGED") return "merged";
  if (state === "CLOSED") return "closed";
  return isDraft ? "draft" : "open";
};

export const PR_FIELDS = "number,state,isDraft,headRefName,headRefOid,url,isCrossRepository";
// Each branch's PR from `gh pr list` answers: the open one, else the newest. A fork's branch only shares the name.
/** @param {string[]} texts @returns {Record<string, WtPr>} */
export const parsePrs = (texts) => {
  /** @type {Record<string, WtPr>} */
  const out = {};
  const isLive = (/** @type {WtPr} */ pr) => pr.state === "open" || pr.state === "draft";
  for (const raw of texts.flatMap((text) => (text.trim() ? JSON.parse(text) : []))) {
    if (raw.isCrossRepository) continue;
    const pr = { number: raw.number, state: toPrState(raw), url: raw.url, head: raw.headRefOid };
    const had = out[raw.headRefName];
    if (!had || Number(isLive(pr)) - Number(isLive(had)) > 0 || (isLive(pr) === isLive(had) && pr.number > had.number)) out[raw.headRefName] = pr;
  }
  return out;
};

// ── The rows ──

/**
 * @param {{ lists: WtLists, facts: WtFacts, spaces: { id: string, machine: string | null, at: string | null }[], machine: string | null, members: WtMember[] }} params
 * @returns {WtItem[]} worktrees first (the main checkout, then the newest), then branches, the newest first
 */
export const getItems = ({ lists, facts, spaces, machine, members }) => {
  const { checkouts, refs, base } = lists;
  const refOf = new Map(refs.map((r) => [r.name, r]));
  /** @param {{ branch: string | null, checkout: Checkout | null, head: string, at: number }} params @returns {WtItem} */
  const toItem = ({ branch, checkout, head, at }) => {
    const path = checkout?.path ?? null;
    const pr = branch ? facts.prs[branch] ?? null : null;
    const open = path ? getSpacesInCheckout({ path, checkouts, spaces, machine }) : [];
    const isMain = checkout?.isMain === true;
    const isBase = branch !== null && branch === base?.branch;
    const folder = path ? facts.folders[path] : undefined;
    return {
      id: branch ?? path ?? head, branch, name: branch ?? `no branch, at ${head.slice(0, 7)}`, path, head, upstream: branch ? refOf.get(branch)?.upstream ?? null : null, at,
      isMain, isBase, isProtected: isMain || isBase, isLocked: checkout?.isLocked === true, spaces: open, agents: members.filter((m) => m.space !== null && open.includes(m.space)),
      changed: path ? folder?.changed ?? null : 0, hasSubmodules: folder?.hasSubmodules === true,
      unpushed: facts.commits[head]?.unpushed ?? null, behind: facts.commits[head]?.behind ?? null,
      // Commits made after the merge are not in it: then the branch still has work of its own.
      pr, isMerged: pr?.state === "merged" && pr.head === head,
    };
  };
  const taken = new Set(checkouts.map((c) => c.branch));
  return [
    ...checkouts.map((c) => toItem({ branch: c.branch, checkout: c, head: (c.branch && refOf.get(c.branch)?.head) || c.head || "", at: c.at })),
    ...refs.filter((r) => !taken.has(r.name)).sort((a, b) => b.at - a.at).map((r) => toItem({ branch: r.name, checkout: null, head: r.head, at: r.at })),
  ];
};

/** @param {WtItem} item @returns {WtTab} */
export const getTab = (item) => (item.path ? "worktree" : "branch");

/** @param {WtItem} item */
export const getItemIcon = (item) => (item.isMain ? "checkout" : TAB_COPY[getTab(item)].icon);
/** @param {WtItem} item */
export const isOpen = (item) => item.spaces.length > 0;

// Agents a removal should not end unasked: at work, or waiting for an answer.
const BUSY_STATES = ["needs", "blocked", "working", "quiet"];
const AGENT_WORDS = /** @type {[string, string][]} */ ([["needs", "needs you"], ["blocked", "blocked"], ["working", "working"], ["quiet", "quiet"], ["done", "done"], ["idle", "idle"]]);
/** @param {WtItem} item */
const hasBusyAgents = (item) => item.agents.some((a) => BUSY_STATES.includes(a.state));

// The most urgent agent state a row marks; none when all are idle.
/** @param {WtItem} item @returns {string | null} */
export const getRowState = (item) => [...BUSY_STATES, "done"].find((s) => item.agents.some((a) => a.state === s)) ?? null;

// Nothing to lose, and git's answers are in: Clean up and a selection remove only these.
/** @param {WtItem} item */
export const isSafe = (item) => !item.isProtected && item.branch !== null && item.changed === 0 && !item.isLocked && !item.hasSubmodules && !hasBusyAgents(item)
  && (item.isMerged || item.unpushed === 0);
/** @param {WtItem} item */
export const isCleanable = (item) => item.path !== null && !isOpen(item) && item.isMerged && isSafe(item);

/** @param {WtItem} item @returns {WtGroup} */
export const getGroup = (item) => {
  if (isOpen(item) || item.isMain) return "open";
  return isCleanable(item) ? "merged" : "shut";
};

// A tab's rows that match the search (its name, or its PR as #12), worktrees in their groups' order.
/** @param {{ items: WtItem[], tab: WtTab, query: string }} params @returns {WtItem[]} */
export const getHits = ({ items, tab, query }) => {
  const q = query.trim().toLowerCase();
  const hits = items.filter((i) => getTab(i) === tab && (!q || i.name.toLowerCase().includes(q) || (i.pr !== null && `#${i.pr.number}`.includes(q))));
  return tab === "branch" ? hits : hits.map((item, n) => ({ item, n })).sort((a, b) => GROUP_ORDER.indexOf(getGroup(a.item)) - GROUP_ORDER.indexOf(getGroup(b.item)) || a.n - b.n).map((h) => h.item);
};

// The one thing a row says: what stands in the way of removing it, else its PR.
/** @param {WtItem} item @returns {{ text: string, tone: "warn" | "merged" | "plain" } | null} */
export const getFact = (item) => {
  if (item.changed) return { text: `${item.changed} changed`, tone: "warn" };
  if (item.unpushed && !item.isMerged) return { text: `${item.unpushed} not pushed`, tone: "warn" };
  if (item.isMerged) return isCleanable(item) ? null : { text: "merged", tone: "merged" };
  if (!item.pr) return null;
  return { text: item.pr.state === "closed" ? "PR closed" : `#${item.pr.number}`, tone: "plain" };
};

/** @param {{ item: WtItem, now: number }} params */
export const getLead = ({ item, now }) => {
  const kind = item.isMain ? "Main checkout" : item.path === null ? "Branch, no folder" : isOpen(item) ? "Worktree, open" : "Worktree, not open";
  return item.at > 0 ? `${kind} · last commit ${formatAge({ at: item.at, now })}` : kind;
};

// ── Removing ──

// What a removal loses for good; null while git has not said yet. Merged commits live on in the base.
/** @param {{ item: WtItem, shouldDeleteBranch: boolean }} params @returns {{ files: number, commits: number, isLossy: boolean } | null} */
export const getLoss = ({ item, shouldDeleteBranch }) => {
  // On no branch, its commits go with the folder.
  const doCommitsGo = shouldDeleteBranch || item.path === null || item.branch === null;
  if (item.changed === null || (doCommitsGo && !item.isMerged && item.unpushed === null)) return null;
  const commits = doCommitsGo && !item.isMerged ? item.unpushed ?? 0 : 0;
  return { files: item.changed, commits, isLossy: item.changed > 0 || commits > 0 || item.hasSubmodules };
};

// True when a fresh look found more to lose than the question said.
/** @param {{ asked: { files: number, commits: number, isLossy: boolean }, now: { files: number, commits: number, isLossy: boolean } }} params */
export const hasMoreToLose = ({ asked, now }) => now.files > asked.files || now.commits > asked.commits || (now.isLossy && !asked.isLossy);

/** @param {WtItem} item "Ends 3 agents (1 needs you, 2 working)", or null */
export const getAgentsText = (item) => {
  if (item.agents.length === 0) return null;
  const parts = AGENT_WORDS.map(([state, word]) => ({ n: item.agents.filter((a) => a.state === state).length, word })).filter((p) => p.n > 0).map((p) => `${p.n} ${p.word}`);
  return `Ends ${count(item.agents.length, "agent")}${parts.length > 0 ? ` (${parts.join(", ")})` : ""}`;
};

// What deleting the branch means for its commits.
/** @param {WtItem} item @returns {{ text: string, isLost: boolean }} */
export const getBranchText = (item) => {
  if (item.isMerged) return { text: "The branch is already merged.", isLost: false };
  if (item.unpushed === null) return { text: "Counting its commits…", isLost: false };
  return item.unpushed > 0 ? { text: `${count(item.unpushed, "commit")} not pushed will be lost.`, isLost: true } : { text: "All its commits are pushed or merged.", isLost: false };
};

/** @param {WtItem} item why a selection keeps it */
export const getKeptReason = (item) => {
  if (item.changed) return count(item.changed, "changed file");
  if (hasBusyAgents(item)) return "agents still running";
  if (item.isLocked) return "locked";
  if (item.hasSubmodules) return "has submodules";
  if (item.unpushed && !item.isMerged) return `${count(item.unpushed, "commit")} not pushed`;
  return "still checking";
};

/** @param {{ items: WtItem[], shouldDeleteBranch: boolean }} params what the footer says after a removal */
export const getRemovedText = ({ items, shouldDeleteBranch }) => {
  const [one] = items;
  if (items.length > 1) return one.path ? `Removed ${count(items.length, "worktree")}.` : `Deleted ${items.length} branches.`;
  if (!one.path) return `Deleted branch ${one.name}.`;
  if (one.branch === null) return "Removed the worktree.";
  return shouldDeleteBranch ? `Removed worktree and branch ${one.name}.` : `Removed the worktree. ${one.name} is now in Branches.`;
};

// ── New and rename ──

// Why a name cannot be used, or null. own: the branch being renamed.
/** @param {{ items: WtItem[], name: string, tab?: WtTab, own?: string | null }} params */
export const getNameProblem = ({ items, name, tab = "branch", own = null }) => {
  const taken = name && name !== own ? items.find((i) => i.branch === name) : undefined;
  if (!taken) return null;
  return tab === "worktree" && taken.path === null ? `${name} is already a branch. Choose it in the list to give it a worktree.` : `${name} already exists.`;
};

// The name a search would create, or null: a PR number or a branch that exists creates nothing.
/** @param {{ items: WtItem[], query: string }} params */
export const getTypedName = ({ items, query }) => {
  const name = query.trim().startsWith("#") ? "" : cleanBranch(query);
  return name && !items.some((i) => i.branch === name) ? name : null;
};

// Where new work may start: the base, then the branches with no folder. Never another worktree's work in progress.
// The base is the remote's, so new work is not behind from the start, unless the local one has commits of its own.
/** @param {{ items: WtItem[], base: WtBase | null }} params @returns {{ label: string, ref: string }[]} */
export const getStarts = ({ items, base }) => {
  const local = items.find((i) => i.isBase);
  const first = base ? [{ label: base.branch, ref: local?.unpushed ? base.branch : base.ref }] : [];
  return [...first, ...items.filter((i) => i.path === null && !i.isBase && i.branch !== null).map((i) => ({ label: i.name, ref: i.name }))];
};

// ── The demo world (checks and render scenes) ──

const DEMO_ROOT = "/demo/worktrees/gh44-omnia";
export const DEMO_MAIN = "/demo/gh44-omnia";
/** @typedef {{ b: string, ago: number, dir?: boolean, open?: boolean, changed?: number, unpushed?: number, behind?: number, pr?: [number, PrState], agents?: string[] }} DemoBranch */
/** @type {DemoBranch[]} */
const DEMO_BRANCHES = [
  { b: "main", ago: 2, dir: true, open: true },
  { b: "omnia-v2", ago: 0, dir: true, open: true, changed: 3, unpushed: 6, pr: [182, "draft"], agents: ["working", "needs", "working"] },
  { b: "fix-new-agent-focus", ago: 1, dir: true, open: true, behind: 5, pr: [179, "open"], agents: ["idle"] },
  { b: "pane-close-undo", ago: 48, dir: true, changed: 2, unpushed: 1, behind: 3 },
  { b: "rail-peek-delay", ago: 96, dir: true, behind: 8, pr: [176, "open"] },
  { b: "spike-read-view", ago: 72, dir: true, behind: 12, pr: [170, "merged"] },
  { b: "layout-recipe", ago: 120, dir: true, behind: 20, pr: [171, "merged"] },
  { b: "oncall-sentry", ago: 336, unpushed: 4, behind: 30 },
  { b: "terminals-guidelines", ago: 504, behind: 14, pr: [165, "closed"] },
];
const HOUR_S = 3600;

/** @param {{ now: number }} params */
export const getDemoWorktrees = ({ now }) => {
  const pathOf = (/** @type {DemoBranch} */ d) => (d.b === "main" ? DEMO_MAIN : `${DEMO_ROOT}/${d.b}`);
  const atOf = (/** @type {DemoBranch} */ d) => Math.round(now / 1000) - Math.max(d.ago * HOUR_S, 60);
  const folders = DEMO_BRANCHES.filter((d) => d.dir);
  const open = DEMO_BRANCHES.filter((d) => d.open);
  return {
    lists: {
      checkouts: folders.map((d) => ({ path: pathOf(d), branch: d.b, head: d.b, isMain: d.b === "main", isLocked: false, at: atOf(d) })),
      refs: DEMO_BRANCHES.map((d) => ({ name: d.b, at: atOf(d), head: d.b, upstream: null })), base: { ref: "origin/main", branch: "main" },
    },
    facts: /** @type {WtFacts} */ ({
      folders: Object.fromEntries(folders.map((d) => [pathOf(d), { changed: d.changed ?? 0, hasSubmodules: false }])),
      commits: Object.fromEntries(DEMO_BRANCHES.map((d) => [d.b, { unpushed: d.unpushed ?? 0, behind: d.behind ?? 0 }])),
      prs: Object.fromEntries(DEMO_BRANCHES.flatMap((d) => (d.pr ? [[d.b, { number: d.pr[0], state: d.pr[1], url: "", head: d.b }]] : []))),
    }),
    spaces: open.map((d) => ({ id: `demo-${d.b}`, machine: null, at: pathOf(d) })),
    members: open.flatMap((d) => (d.agents ?? []).map((state, n) => ({ id: `demo-${d.b}-${n}`, space: `demo-${d.b}`, state }))),
  };
};
