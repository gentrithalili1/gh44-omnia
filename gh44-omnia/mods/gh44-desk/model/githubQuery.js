// Pure, so tests/ can load it.
// What the GitHub panel tab asks gh for, kept small for GitHub's rate limit (5,000 points an hour).
// The list reads only whether each review thread is open (4 points for 50 PRs); the second query,
// the PRs that may need you, also reads who did what (29 points for a page of 50, 12 for one of 20:
// the page's size counts, not the PRs in it), and what it read goes into the list.
import { ACTS_FIELD, toPrActs } from "./githubNews.js";

/** @typedef {import("./githubTypes.js").GithubPr} GithubPr */
/** @typedef {"auth" | "missing" | "rateLimit" | "failed"} GithubFailure */

export const GITHUB_PAGE_SIZE = 50;
export const GITHUB_LIST_MAX = 100;
const CHECKS_FETCHED = 30;
const THREADS_FETCHED = 50;
// Enough to see who took part and who spoke last.
const THREAD_COMMENTS_FETCHED = 30;

// lib/omnia/github.js toPullRequest reads these fields.
/** @param {{ hasComments: boolean }} params */
const getFields = ({ hasComments }) => `number title url isDraft createdAt additions deletions reviewDecision headRefName isCrossRepository mergeable
  author { login avatarUrl(size: 40) }
  assignees(first: 5) { nodes { login } }
  labels(first: 20) { nodes { name color } }
  reviewRequests(first: 10) { nodes { requestedReviewer { ... on User { login } ... on Team { name combinedSlug } } } }
  latestReviews(first: 10) { nodes { author { login } state submittedAt } }
  commits(last: 1) { nodes { commit { committedDate statusCheckRollup { state contexts(first: ${CHECKS_FETCHED}) { nodes {
    ... on CheckRun { name conclusion } ... on StatusContext { context state }
  } } } } } }
  reviewThreads(last: ${THREADS_FETCHED}) { nodes {
    isResolved${hasComments ? ` recent: comments(last: ${THREAD_COMMENTS_FETCHED}) { nodes { author { login __typename } createdAt publishedAt url pullRequestReview { id } } }` : ""}
  } }${hasComments ? `
  ${ACTS_FIELD}` : ""}`;

// viewer: whose PRs are mine, so the login needs no call of its own.
/** @param {{ hasComments: boolean }} params */
export const getSearchDocument = ({ hasComments }) => `query($q: String!, $first: Int!, $after: String) {
  viewer { login }
  rateLimit { cost }
  search(query: $q, type: ISSUE_ADVANCED, first: $first, after: $after) {
    issueCount
    pageInfo { hasNextPage endCursor }
    nodes { ... on PullRequest { ${getFields({ hasComments })} } }
  }
}`;

// The open PRs that can need me: mine, those that ask me or a team of mine (review-requested), and those I reviewed (a reply, or a commit since).
/** @param {string} repo */
export const getNeedsQuery = (repo) => `repo:${repo} is:pr is:open (author:@me OR review-requested:@me OR reviewed-by:@me) sort:updated-desc`;

// What lib/omnia/github.js leaves out, read from GitHub's own nodes: which PRs come from a fork, and
// who did what on them (nothing in the list's query).
/** @param {{ prs: Omit<GithubPr, "isFork" | "acts" | "mineAt">[], nodes: Record<string, any>[], login: string | null }} params @returns {GithubPr[]} */
export const withNodes = ({ prs, nodes, login }) => {
  const byUrl = new Map(nodes.map((n) => [n.url, n]));
  return prs.map((pr) => {
    const node = byUrl.get(pr.url) ?? {};
    return { ...pr, isFork: node.isCrossRepository === true, ...toPrActs({ node, login }) };
  });
};

// How many PRs to ask for at once: a few more than there were, as a page costs by its size.
const FIRST_PAGE_SIZE = 20;
const PAGE_SPARE = 5;
/** @param {number | null} total null: not known yet. */
export const getNeedsPageSize = (total) => (total === null ? FIRST_PAGE_SIZE : Math.min(GITHUB_PAGE_SIZE, Math.max(PAGE_SPARE * 2, total + PAGE_SPARE)));

// The second query's share of the hour's points. A costly one refreshes less often to stay in it.
const NEEDS_POINTS_PER_HOUR = 900;
const HOUR_MS = 3_600_000;
/** @param {{ cost: number, maxAge: number }} params cost: the points its last load took. */
export const getNeedsMaxAge = ({ cost, maxAge }) => Math.max(maxAge, Math.ceil((cost / NEEDS_POINTS_PER_HOUR) * HOUR_MS));

// The lists of the repos not on screen, loaded ahead: this old at most, and older when together they
// cost more than their share of the hour's points.
const OTHERS_MAX_AGE = HOUR_MS / 4;
const OTHERS_POINTS_PER_HOUR = 300;
/** @param {number} cost of loading them all once */
export const getOthersMaxAge = (cost) => Math.max(OTHERS_MAX_AGE, Math.ceil((cost / OTHERS_POINTS_PER_HOUR) * HOUR_MS));

// The list's PRs with the threads and acts the second query read; a PR it does not have needs no one's names.
/** @param {{ prs: GithubPr[], detailed: GithubPr[] }} params @returns {GithubPr[]} */
export const withDetails = ({ prs, detailed }) => {
  const byUrl = new Map(detailed.map((pr) => [pr.url, pr]));
  return prs.map((pr) => {
    const known = byUrl.get(pr.url);
    return known ? { ...pr, threads: known.threads, acts: known.acts, mineAt: known.mineAt } : pr;
  });
};

const RATE_LIMIT = /rate limit|abuse detection/i;
const NOT_LOGGED_IN = /gh auth login|authentication|bad credentials|HTTP 401/i;
const NOT_INSTALLED = /command not found|no such file|ENOENT|not installed|couldn't start|could not start/i;

// Why gh failed. isThrown: Herdr could not start it.
/** @param {{ text: string, isThrown?: boolean }} params @returns {{ reason: GithubFailure, message: string }} */
export const getGithubFailure = ({ text, isThrown = false }) => {
  const message = text.trim().split("\n")[0] ?? "";
  if (RATE_LIMIT.test(text)) return { reason: "rateLimit", message };
  if (NOT_LOGGED_IN.test(text)) return { reason: "auth", message };
  if (isThrown && NOT_INSTALLED.test(text)) return { reason: "missing", message };
  return { reason: "failed", message: message || "gh gave no reason" };
};

const RETRY_FIRST_MS = 5_000;
const RETRY_MAX_MS = 120_000;
const RETRY_RATE_LIMIT_MS = 600_000;

// How long to wait after a failed load: longer after each one in a row, longest at the rate limit.
/** @param {{ reason: GithubFailure, failures: number }} params */
export const getRetryMs = ({ reason, failures }) => (reason === "rateLimit" ? RETRY_RATE_LIMIT_MS : Math.min(RETRY_MAX_MS, RETRY_FIRST_MS * 2 ** Math.max(0, failures - 1)));
