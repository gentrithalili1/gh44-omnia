// The Assist tab's smart actions: what to do next on my own work, from the service's snapshots of
// my PRs and Linear issues, the worktrees the panel knows, and the model's verdicts. Never about
// other people's PRs. Also which actions × hid, and which are new (a toast).
// Pure, so tests/ can load it without Herdr.
import { getGithubSituation, getLinearSituation } from "../settings.js";
import { getPullRequestGroup, getUnresolvedThreads } from "../filters.js";
import { toPullRequestShape } from "./service/watch.mjs";
import { verdictKey } from "./service/verdict.mjs";

/** @typedef {import("./service/watch.mjs").Snapshot} Snapshot */
/** @typedef {import("./service/watch.mjs").SnapshotItem} SnapshotItem */
/** @typedef {import("./service/watch-linear.mjs").IssueSnapshot} IssueSnapshot */
/** @typedef {import("./service/watch-linear.mjs").IssueSnapshotItem} IssueSnapshotItem */
/** @typedef {import("./service/verdict.mjs").Verdict} Verdict */
/** @typedef {{ path: string, branch: string, pr: number, prUrl: string | null }} MergedWorktree */
// branches: the branches checked out in the focused repo's worktrees and in open spaces.
/** @typedef {{ merged: MergedWorktree[], branches: string[] }} KnownWorktrees */
/** @typedef {"resolveConflicts" | "addressReview" | "readyToMerge" | "startTicket" | "cleanup"} AssistKind */
// id: one per kind and item, for toasts. dismissKeys: what × keeps; the action stays hidden while
// all of them are kept. reason: the model's for the item's current version, else the rules'.
/**
 * @typedef {{ id: string, reason: string, dismissKeys: string[] } & (
 *   | { kind: "resolveConflicts" | "addressReview" | "readyToMerge", pr: SnapshotItem }
 *   | { kind: "startTicket", issue: IssueSnapshotItem }
 *   | { kind: "cleanup", worktrees: MergedWorktree[] }
 * )} AssistAction
 */

// The order actions show in: what blocks first, the clean-up last.
/** @type {AssistKind[]} */
const ASSIST_KINDS = ["resolveConflicts", "addressReview", "readyToMerge", "startTicket", "cleanup"];
const CLEANUP_ID = "cleanup";
const MAX_SEEN_KEYS = 500;
const MERGE_GROUP = "merge";
const IN_PROGRESS_SITUATION = "inProgress";
const CONFLICT_REASON = "Merge conflicts";
const MERGE_REASON = "Approved, checks green";
const START_REASON = "In progress, no worktree yet";

/** @param {{ count: number, one: string, many: string }} params */
const plural = ({ count, one, many }) => `${count} ${count === 1 ? one : many}`;

// My PR's action and the rules' reason; null when it needs nothing from me.
/** @param {{ item: SnapshotItem, login: string }} params @returns {{ kind: "resolveConflicts" | "addressReview" | "readyToMerge", reason: string } | null} */
function getPullRequestNeed({ item, login }) {
  const pr = toPullRequestShape(item);
  const situation = getGithubSituation({ pr, login });
  switch (situation) {
    case "myConflicts": return { kind: "resolveConflicts", reason: CONFLICT_REASON };
    case "myChecksFailing": return { kind: "addressReview", reason: "Checks failing" };
    case "myChangesRequested": return { kind: "addressReview", reason: "Changes requested" };
    case "myUnresolvedComments": {
      const count = getUnresolvedThreads({ pr, login }).length;
      return { kind: "addressReview", reason: plural({ count, one: "new review comment", many: "new review comments" }) };
    }
    case "myApproved":
    case "myDraft":
    case "myPullRequest":
      return getPullRequestGroup({ pr, login }) === MERGE_GROUP ? { kind: "readyToMerge", reason: MERGE_REASON } : null;
    case "othersReadyToApprove":
    case "othersReplied":
    case "othersPullRequest":
      return null;
    default: {
      /** @type {never} */
      const unknownSituation = situation;
      return unknownSituation;
    }
  }
}

// Whether Assist shows a row for my PR, so the service asks the model for its reason.
/** @param {{ item: SnapshotItem, login: string }} params */
export const hasAssistNeed = ({ item, login }) => item.role === "author" && item.author === login && getPullRequestNeed({ item, login }) !== null;

// In Progress with no PR (the Linear tab's case): Assist offers to start it unless a worktree has
// its branch, which only the panel knows.
/** @param {IssueSnapshotItem} issue */
export const isAssistIssue = (issue) => getLinearSituation(issue) === IN_PROGRESS_SITUATION;

// In Progress with no PR, and neither its short branch nor Linear's is checked out.
/** @param {{ issue: IssueSnapshotItem, branches: string[] }} params */
const isUnstartedWork = ({ issue, branches }) => isAssistIssue(issue)
  && !branches.includes(issue.identifier.toLowerCase()) && !(issue.branch && branches.includes(issue.branch));

// The model's verdict on an item as it is now; null when it has none for this version.
/** @param {{ verdicts: Record<string, Verdict>, item: { id: string, version: string } }} params */
const getVerdict = ({ verdicts, item }) => verdicts[verdictKey(item)] ?? null;

/**
 * @param {{ snapshot: Snapshot | null, issues: IssueSnapshot | null, worktrees: KnownWorktrees, verdicts: Record<string, Verdict>, isWatching: boolean }} params
 * @returns {AssistAction[]}
 */
export function getAssistActions({ snapshot: lastSnapshot, issues: lastIssues, worktrees, verdicts, isWatching }) {
  // Off: the last check's files are left over; only the merged worktrees the panel knows count.
  const snapshot = isWatching ? lastSnapshot : null;
  const issues = isWatching ? lastIssues : null;
  const login = snapshot?.login ?? "";
  /** @type {AssistAction[]} */
  const fromPullRequests = Object.values(snapshot?.items ?? {})
    .filter((item) => item.role === "author" && item.author === login)
    .flatMap((item) => {
      const need = getPullRequestNeed({ item, login });
      const verdict = getVerdict({ verdicts, item });
      if (!need || verdict?.isIgnored) return [];
      const id = `${need.kind}:${item.id}`;
      return [{ kind: need.kind, id, reason: verdict?.reason || need.reason, dismissKeys: [`${id}@${item.version}`], pr: item }];
    });
  /** @type {AssistAction[]} */
  const fromIssues = Object.values(issues?.items ?? {})
    .filter((issue) => isUnstartedWork({ issue, branches: worktrees.branches }))
    .flatMap((issue) => {
      const verdict = getVerdict({ verdicts, item: issue });
      if (verdict?.isIgnored) return [];
      const id = `startTicket:${issue.id}`;
      return [{ kind: /** @type {const} */ ("startTicket"), id, reason: verdict?.reason || START_REASON, dismissKeys: [`${id}@${issue.version}`], issue }];
    });
  const merged = worktrees.merged;
  /** @type {AssistAction[]} */
  const cleanup = merged.length > 0 ? [{
    kind: "cleanup", id: CLEANUP_ID, reason: plural({ count: merged.length, one: "worktree merged", many: "worktrees merged" }),
    dismissKeys: merged.map((w) => `${CLEANUP_ID}@${w.path}`), worktrees: merged,
  }] : [];
  return [...fromPullRequests, ...fromIssues, ...cleanup].sort((a, b) => ASSIST_KINDS.indexOf(a.kind) - ASSIST_KINDS.indexOf(b.kind));
}

// The actions × has not hidden: one shows again once any of its dismiss keys is new.
/** @param {{ actions: AssistAction[], dismissed: string[] }} params */
export const getShownAssistActions = ({ actions, dismissed }) => actions.filter((a) => a.dismissKeys.some((key) => !dismissed.includes(key)));

// What a toast is about: the action, or for the clean-up each merged worktree, so a repo shown
// again does not toast its merged worktrees twice.
/** @param {AssistAction} action @returns {string[]} */
const getToastKeys = (action) => (action.kind === "cleanup" ? action.dismissKeys : [action.id]);

// The actions with something not seen before: each toasts once while it stays.
/** @param {{ actions: AssistAction[], seenKeys: string[] }} params */
export const getNewAssistActions = ({ actions, seenKeys }) => actions.filter((a) => getToastKeys(a).some((key) => !seenKeys.includes(key)));

// The toast keys to remember after a read: the actions there now, and every merged worktree seen
// (the panel knows only the shown repo's). An action that left is forgotten, so it toasts again on return.
/** @param {{ actions: AssistAction[], seenKeys: string[] }} params @returns {string[]} */
export function getSeenKeys({ actions, seenKeys }) {
  const keptWorktrees = seenKeys.filter((key) => key.startsWith(`${CLEANUP_ID}@`));
  return [...new Set([...keptWorktrees, ...actions.flatMap(getToastKeys)])].slice(-MAX_SEEN_KEYS);
}

// Where a PR's skill runs: its worktree, only when the PR is the shown repo's and one of the repo's
// worktrees is on its branch. Else the button opens the PR: never another repo, never "here".
/**
 * @param {{ pr: { repo: string, branch: string }, shownRepo: string | null, repoWorktrees: { path: string, branch: string }[] }} params
 * @returns {{ kind: "worktree", worktree: string } | { kind: "open" }}
 */
export function getPullRequestRun({ pr, shownRepo, repoWorktrees }) {
  const worktree = shownRepo === pr.repo ? repoWorktrees.find((w) => w.branch === pr.branch) : undefined;
  return worktree ? { kind: "worktree", worktree: worktree.path } : { kind: "open" };
}

// Whether a ticket's new worktree comes from the shown repo: only when the repo already has a
// branch for one of the ticket's team's tickets ("thu-12", or Linear's "mara/thu-12-…"), the one
// tie between a Linear team and a repo. Else the button opens the ticket: /gh44-plan never runs
// in the current folder.
/**
 * @param {{ issue: { identifier: string, team: string }, repoMain: string | null, repoBranches: string[] }} params
 * @returns {{ kind: "worktree", main: string } | { kind: "open" }}
 */
export function getTicketRun({ issue, repoMain, repoBranches }) {
  const team = issue.team.toLowerCase();
  const isTeamBranch = (/** @type {string} */ branch) => branch.split("/").some((part) => part.startsWith(`${team}-`) && /^\d/.test(part.slice(team.length + 1)));
  return repoMain && repoBranches.some(isTeamBranch) ? { kind: "worktree", main: repoMain } : { kind: "open" };
}
