// Pure, so tests/ can load it.
// The rows of a PR's details dialog: gh44-omnia's Status rows (row-action.js getPullRequestStatus)
// and its agent's. Rows without a value leave.
import { getAgentStatus, getAge } from "./githubList.js";

/** @typedef {import("./githubTypes.js").GithubPr} GithubPr */
/** @typedef {import("./githubList.js").GithubPart} GithubPart */
// parts: the value in pieces, drawn one after another with a space between; isMono: in the mono font.
/** @typedef {{ label: string, parts: GithubPart[], isMono: boolean }} GithubDetail */

/** @type {Record<string, GithubPart>} */
const CHECKS = { passing: { text: "passing", tone: "done" }, failing: { text: "failing", tone: "blockedText" }, pending: { text: "running", tone: "needsText" } };
/** @type {Record<string, GithubPart>} */
const DECISIONS = {
  APPROVED: { text: "approved", tone: "done" },
  CHANGES_REQUESTED: { text: "changes requested", tone: "blockedText" },
  REVIEW_REQUIRED: { text: "review required", tone: "needsText" },
};
/** @type {Record<string, string>} */
const REVIEW_WORD = { APPROVED: "approved", CHANGES_REQUESTED: "changes", COMMENTED: "commented", DISMISSED: "dismissed" };

/** @param {string} label @param {(GithubPart | string)[]} values @param {{ isMono?: boolean }} [options] @returns {GithubDetail[]} */
const toDetail = (label, values, { isMono = false } = {}) => {
  const parts = values.map((v) => (typeof v === "string" ? { text: v, tone: null } : v)).filter((p) => p.text !== "");
  return parts.length > 0 ? [{ label, parts, isMono }] : [];
};

/** @param {string | null} age */
const ago = (age) => (age ? `${age} ago` : "");

/** @param {{ pr: GithubPr, now: number }} params @returns {GithubDetail[]} */
export const getStatusDetails = ({ pr, now }) => {
  const checks = CHECKS[pr.ci] ?? { text: "none", tone: "textSubtle" };
  const failing = pr.ci === "failing" && pr.failingChecks.length > 0 ? ` · ${pr.failingChecks.join(", ")}` : "";
  const openThreads = pr.threads.filter((t) => !t.isResolved).length;
  return [
    ...toDetail("Merge", [pr.hasConflicts ? { text: "conflicts", tone: "blockedText" } : { text: "no conflicts", tone: "done" }]),
    ...toDetail("Checks", [{ ...checks, text: `${checks.text}${failing}` }]),
    ...toDetail("Review", [(pr.decision ? DECISIONS[pr.decision] : null) ?? { text: "no decision", tone: "textSubtle" }]),
    ...toDetail("Reviewers", [pr.reviews.map((r) => `${r.author} ${REVIEW_WORD[r.state] ?? r.state.toLowerCase()}`).join(", ")]),
    ...toDetail("Requested", [[...pr.requestedUsers, ...pr.requestedTeams.map((t) => t.label)].join(", ")]),
    ...toDetail("Threads", [{ text: openThreads > 0 ? `${openThreads} open` : "", tone: "needsText" }]),
    ...toDetail("Author", [pr.author]),
    ...toDetail("Opened", [ago(getAge({ iso: pr.createdAt, now }))]),
    ...toDetail("Last commit", [ago(getAge({ iso: pr.headCommittedAt, now }))]),
    ...toDetail("Size", [{ text: `+${pr.additions}`, tone: "add" }, { text: `−${pr.deletions}`, tone: "del" }], { isMono: true }),
    ...toDetail("Labels", [pr.labels.join(", ")]),
    ...toDetail("Branch", [pr.branch], { isMono: true }),
  ];
};

// worktree: the folder of the PR's own worktree while it is open, else null.
/** @param {{ agent: import("./githubList.js").GithubAgent | null, worktree: string | null, now: number }} params @returns {GithubDetail[]} */
export const getAgentDetails = ({ agent, worktree, now }) => [
  ...(agent ? [...toDetail("Status", [getAgentStatus({ agent, now })]), ...toDetail("Tab", [agent.name])] : []),
  ...toDetail("Worktree", [worktree ?? ""], { isMono: true }),
];
