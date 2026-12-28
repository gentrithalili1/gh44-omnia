// Pure, so tests/ can load it.
// What the GitHub panel tab asks gh for, kept small for GitHub's rate limit (5,000 points an hour).
// The list reads only whether each review thread is open (4 points for 50 PRs); the second query,
// the PRs that may need you, also reads who commented (29 points), and its threads go into the list.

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
  labels(first: 5) { nodes { name color } }
  reviewRequests(first: 10) { nodes { requestedReviewer { ... on User { login } ... on Team { name combinedSlug } } } }
  latestReviews(first: 10) { nodes { author { login } state submittedAt } }
  commits(last: 1) { nodes { commit { committedDate statusCheckRollup { state contexts(first: ${CHECKS_FETCHED}) { nodes {
    ... on CheckRun { name conclusion } ... on StatusContext { context state }
  } } } } } }
  reviewThreads(last: ${THREADS_FETCHED}) { nodes {
    isResolved${hasComments ? ` recent: comments(last: ${THREAD_COMMENTS_FETCHED}) { nodes { author { login __typename } createdAt url } }` : ""}
  } }`;

// viewer: whose PRs are mine, so the login needs no call of its own.
/** @param {{ hasComments: boolean }} params */
export const getSearchDocument = ({ hasComments }) => `query($q: String!, $first: Int!, $after: String) {
  viewer { login }
  search(query: $q, type: ISSUE_ADVANCED, first: $first, after: $after) {
    issueCount
    pageInfo { hasNextPage endCursor }
    nodes { ... on PullRequest { ${getFields({ hasComments })} } }
  }
}`;

// The open PRs that can need me: mine, those that ask me, and those I reviewed (a reply, or a commit since).
/** @param {string} repo */
export const getNeedsQuery = (repo) => `repo:${repo} is:pr is:open (author:@me OR user-review-requested:@me OR reviewed-by:@me) sort:updated-desc`;

// lib/omnia/github.js leaves out which PRs come from a fork: read from GitHub's own nodes.
/** @param {{ prs: Omit<GithubPr, "isFork">[], nodes: { url?: string, isCrossRepository?: boolean }[] }} params @returns {GithubPr[]} */
export const withForks = ({ prs, nodes }) => {
  const forks = new Set(nodes.filter((n) => n.isCrossRepository).map((n) => n.url));
  return prs.map((pr) => ({ ...pr, isFork: forks.has(pr.url) }));
};

// The list's PRs with the threads the second query read; a PR it does not have needs no one's names.
/** @param {{ prs: GithubPr[], detailed: GithubPr[] }} params @returns {GithubPr[]} */
export const withThreads = ({ prs, detailed }) => {
  const threads = new Map(detailed.map((pr) => [pr.url, pr.threads]));
  return prs.map((pr) => ({ ...pr, threads: threads.get(pr.url) ?? pr.threads }));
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
