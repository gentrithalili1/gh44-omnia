// GitHub data through the user's own `gh` login: one search query per page of PRs.
// Filters run on GitHub's side (see buildPullRequestQuery), so a page is all we load.
import { exec, appHome } from "herdr";

export const PAGE_SIZE = 30;
// Checks per PR read for their names; a PR with more rarely fails past these.
const CHECKS_FETCHED = 30;
// The newest review threads per PR, and the last comments read of each: with the first one, enough to
// see who started a thread, who spoke last, and whether I did either.
const THREADS_FETCHED = 50;
const THREAD_LAST_COMMENTS_FETCHED = 5;
const GH_TIMEOUT_MS = 60_000;

// What a row reads of a PR. One CI state per PR (the last commit's rollup) and the names and results
// of its first checks, for the case rules on a failing check's name. Each review thread's state, first
// and last comments, for the comments to address and the replies to my reviews. When the head commit
// and each latest review were made, for whether there is something new to approve.
const PULL_REQUEST_FIELDS = `number title url isDraft createdAt additions deletions reviewDecision headRefName mergeable
  author { login avatarUrl(size: 40) }
  assignees(first: 5) { nodes { login } }
  labels(first: 5) { nodes { name color } }
  reviewRequests(first: 10) { nodes { requestedReviewer { ... on User { login } ... on Team { name combinedSlug } } } }
  latestReviews(first: 10) { nodes { author { login } state submittedAt } }
  commits(last: 1) { nodes { commit { committedDate statusCheckRollup { state contexts(first: ${CHECKS_FETCHED}) { nodes {
    ... on CheckRun { name conclusion } ... on StatusContext { context state }
  } } } } } }
  reviewThreads(last: ${THREADS_FETCHED}) { nodes {
    isResolved
    first: comments(first: 1) { nodes { author { login __typename } createdAt url } }
    recent: comments(last: ${THREAD_LAST_COMMENTS_FETCHED}) { nodes { author { login __typename } createdAt url } }
  } }`;

const SEARCH_QUERY = `query($q: String!, $first: Int!, $after: String) {
  search(query: $q, type: ISSUE_ADVANCED, first: $first, after: $after) {
    issueCount
    pageInfo { hasNextPage endCursor }
    nodes { ... on PullRequest { ${PULL_REQUEST_FIELDS} } }
  }
}`;

// One PR, as an Overview row: what a list row reads and its state (merged or closed too).
const PULL_REQUEST_QUERY = `query($owner: String!, $name: String!, $number: Int!) {
  repository(owner: $owner, name: $name) { pullRequest(number: $number) { ${PULL_REQUEST_FIELDS} state } }
}`;

const CI_BY_ROLLUP = { SUCCESS: "passing", FAILURE: "failing", ERROR: "failing", PENDING: "pending", EXPECTED: "pending" };
// A check run's conclusion or a status's state that fails the PR's checks.
const FAILED_CHECK = ["FAILURE", "ERROR", "TIMED_OUT", "CANCELLED", "STARTUP_FAILURE", "ACTION_REQUIRED"];

// The names of the last commit's failing checks: check runs and commit statuses.
/**
 * @param {{ contexts?: { nodes?: { name?: string, conclusion?: string, context?: string, state?: string }[] } } | null | undefined} rollup
 * @returns {string[]}
 */
const toFailingChecks = (rollup) => (rollup?.contexts?.nodes ?? [])
  .filter((c) => FAILED_CHECK.includes(c.conclusion ?? c.state))
  .map((c) => c.name ?? c.context)
  .filter(Boolean);

// GraphQL gives a bot author the Bot type; REST-style logins end in [bot].
const BOT_LOGIN = /\[bot\]$/;

/** @typedef {{ author?: { login?: string, __typename?: string } | null, url?: string, createdAt?: string }} ThreadComment */
/** @typedef {{ author: string, isBot: boolean, url: string, createdAt: string }} ThreadCommentFacts */
/** @typedef {import("./filters.js").ReviewThread} ReviewThread */

/** @param {ThreadComment} c @returns {ThreadCommentFacts} */
const toThreadComment = (c) => {
  const author = c.author?.login ?? "";
  return { author, isBot: c.author?.__typename === "Bot" || BOT_LOGIN.test(author), url: c.url ?? "", createdAt: c.createdAt ?? "" };
};

// A review thread: resolved or not, who started it or wrote its last comments (once each), its last comment.
/** @param {{ isResolved?: boolean, first?: { nodes?: ThreadComment[] }, recent?: { nodes?: ThreadComment[] } }} t @returns {ReviewThread} */
const toReviewThread = (t) => {
  const recent = (t.recent?.nodes ?? []).map(toThreadComment);
  const comments = [...(t.first?.nodes ?? []).map(toThreadComment), ...recent];
  return {
    isResolved: Boolean(t.isResolved),
    authors: [...new Set(comments.map((c) => c.author).filter(Boolean))],
    last: recent[recent.length - 1] ?? null,
  };
};

/** @param {{ nodes?: { author?: { login?: string } | null, state?: string, submittedAt?: string }[] } | null | undefined} reviews @returns {import("./filters.js").Review[]} */
const toReviews = (reviews) => (reviews?.nodes ?? []).filter((r) => r.author?.login)
  .map((r) => ({ author: r.author.login, state: r.state ?? "", submittedAt: r.submittedAt ?? "" }));

/** @typedef {ReturnType<typeof toPullRequest>} PullRequest */
/** @param {Record<string, any>} pr */
export const toPullRequest = (pr) => {
  const requested = (pr.reviewRequests?.nodes ?? []).map((r) => r.requestedReviewer).filter(Boolean);
  return {
    id: pr.url,
    number: pr.number,
    title: pr.title,
    url: pr.url,
    author: pr.author?.login ?? "",
    authorAvatarUrl: pr.author?.avatarUrl ?? null,
    assignees: (pr.assignees?.nodes ?? []).map((a) => a.login),
    branch: pr.headRefName,
    isDraft: pr.isDraft,
    hasConflicts: pr.mergeable === "CONFLICTING",
    labels: (pr.labels?.nodes ?? []).map((l) => l.name),
    // GitHub gives a label's color as hex without the "#".
    labelColors: Object.fromEntries((pr.labels?.nodes ?? []).map((l) => [l.name, `#${l.color}`])),
    ci: CI_BY_ROLLUP[pr.commits?.nodes?.[0]?.commit?.statusCheckRollup?.state] ?? "none",
    failingChecks: toFailingChecks(pr.commits?.nodes?.[0]?.commit?.statusCheckRollup),
    requestedUsers: requested.filter((r) => r.login).map((r) => r.login),
    requestedTeams: requested.filter((r) => r.combinedSlug).map((r) => ({ value: r.combinedSlug, label: r.name })),
    reviewers: (pr.latestReviews?.nodes ?? []).map((r) => r.author?.login).filter(Boolean),
    reviews: toReviews(pr.latestReviews),
    headCommittedAt: pr.commits?.nodes?.[0]?.commit?.committedDate ?? null,
    decision: pr.reviewDecision || null,
    additions: pr.additions ?? 0,
    deletions: pr.deletions ?? 0,
    createdAt: pr.createdAt,
    threads: (pr.reviewThreads?.nodes ?? []).map(toReviewThread),
  };
};

/** @param {string} stderr @returns {{ status: "error", reason: "auth" | "failed", message?: string }} */
const toFailure = (stderr) => {
  if (/gh auth login|authentication|401/i.test(stderr)) return { status: "error", reason: "auth" };
  return { status: "error", reason: "failed", message: stderr.trim().split("\n")[0] };
};

// The repo a folder belongs to: its shared git dir, the same for the main checkout and
// every worktree, so they all share one cache entry.
export async function loadRepoId({ folder, machine }) {
  if (!folder) return null;
  try {
    const r = await exec("git", ["rev-parse", "--path-format=absolute", "--git-common-dir"], { cwd: folder, on: machine });
    return r.code === 0 ? r.stdout.trim() : null;
  } catch {
    return null;
  }
}

// owner/name from a GitHub remote URL: git@github.com:o/n.git or https://github.com/o/n.
const GITHUB_REMOTE = /github\.com[:/]([^/\s]+\/[^/\s]+?)(?:\.git)?\/?$/;

// The origin remote answers locally in ~20ms; `gh repo view` (a network call, ~0.8s) only when it is not GitHub.
export async function loadRepoName({ folder, machine }) {
  try {
    const remote = await exec("git", ["remote", "get-url", "origin"], { cwd: folder, on: machine });
    const match = remote.code === 0 ? remote.stdout.trim().match(GITHUB_REMOTE) : null;
    if (match) return match[1];
    const r = await exec("gh", ["repo", "view", "--json", "nameWithOwner", "--jq", ".nameWithOwner"], { cwd: folder, on: machine });
    return r.code === 0 ? r.stdout.trim() : null;
  } catch {
    return null;
  }
}

// The repo's labels, for the Label filter (PRs on one page carry only a few).
export async function loadRepoLabels({ folder, machine }) {
  try {
    const r = await exec("gh", ["label", "list", "--limit", "200", "--json", "name", "--jq", ".[].name"], { cwd: folder, on: machine });
    return r.code === 0 ? r.stdout.split("\n").map((l) => l.trim()).filter(Boolean) : [];
  } catch {
    return [];
  }
}

// People who can be assigned in the repo, for the Author and Assignee filters: [{ login, name, avatarUrl }].
// The PRs on one page carry only a few authors, and only their logins.
const REPO_USERS_QUERY = "query($owner: String!, $name: String!, $endCursor: String) { repository(owner: $owner, name: $name) { assignableUsers(first: 100, after: $endCursor) { pageInfo { hasNextPage endCursor } nodes { login name avatarUrl(size: 40) } } } }";

export async function loadRepoUsers({ repo, machine }) {
  if (!repo) return [];
  try {
    const [owner, name] = repo.split("/");
    const r = await exec("gh", ["api", "graphql", "--paginate", "-f", `query=${REPO_USERS_QUERY}`, "-f", `owner=${owner}`, "-f", `name=${name}`,
      "--jq", ".data.repository.assignableUsers.nodes[] | [.login, .name // \"\", .avatarUrl // \"\"] | @tsv"], { on: machine, timeout: GH_TIMEOUT_MS });
    if (r.code !== 0) return [];
    return r.stdout.split("\n").filter(Boolean).map((line) => {
      const [login, fullName = "", avatarUrl = ""] = line.split("\t");
      return { login, name: fullName.trim(), avatarUrl: avatarUrl.trim() || null };
    });
  } catch {
    return [];
  }
}

// An org's teams, all pages, as tab-separated "org/team<TAB>name" lines; with a login, only that person's.
const ORG_TEAMS_QUERY = "query($org: String!, $logins: [String!], $endCursor: String) { organization(login: $org) { teams(first: 100, after: $endCursor, userLogins: $logins) { pageInfo { hasNextPage endCursor } nodes { name combinedSlug } } } }";

/** @param {{ org: string, login?: string }} params @returns {Promise<{ value: string, label: string }[]>} */
const loadTeams = async ({ org, login }) => {
  const r = await exec("gh", ["api", "graphql", "--paginate", "-f", `query=${ORG_TEAMS_QUERY}`, "-f", `org=${org}`,
    ...(login ? ["-f", `logins[]=${login}`] : []),
    "--jq", ".data.organization.teams.nodes[] | [.combinedSlug, .name] | @tsv"], { timeout: GH_TIMEOUT_MS });
  if (r.code !== 0) return [];
  return r.stdout.split("\n").filter(Boolean).map((line) => {
    const [value, label = ""] = line.split("\t");
    return { value, label: label.trim() || value.split("/").pop() || value };
  });
};

// The org's teams for the Team filter, mine marked: [{ value: "org/team", label: "team", isMine }].
/** @param {{ org: string, login: string }} params */
export async function loadOrgTeams({ org, login }) {
  try {
    const [all, mine] = await Promise.all([loadTeams({ org }), loadTeams({ org, login })]);
    const mySlugs = new Set(mine.map((t) => t.value));
    // A team hidden from the org list (secret) still shows when I'm in it.
    const byValue = new Map([...mine, ...all].map((t) => [t.value, { ...t, isMine: mySlugs.has(t.value) }]));
    return [...byValue.values()];
  } catch {
    return [];
  }
}

// The repo's linked worktrees with a branch: [{ path, branch }]. Skips the main checkout,
// detached and locked ones (another tool is using those).
export async function loadWorktrees({ main, machine }) {
  try {
    const r = await exec("git", ["worktree", "list", "--porcelain"], { cwd: main, on: machine });
    if (r.code !== 0) return [];
    return r.stdout.split(/\n\n+/).slice(1).map((block) => {
      const lines = block.split("\n");
      return {
        path: lines.find((l) => l.startsWith("worktree "))?.slice(9),
        branch: lines.find((l) => l.startsWith("branch "))?.slice(7).replace(/^refs\/heads\//, ""),
        head: lines.find((l) => l.startsWith("HEAD "))?.slice(5),
        isLocked: lines.some((l) => l.startsWith("locked")),
      };
    }).filter((w) => w.path && w.branch && !w.isLocked);
  } catch {
    return [];
  }
}

// Worktrees whose work is merged: the branch's latest merged PR contains the worktree's
// commit (the same commit, or an older one). A reused branch name alone is not enough.
export async function loadMergedWorktrees({ repo, main, worktrees, machine }) {
  if (worktrees.length === 0 || !repo) return [];
  try {
    const [owner, name] = repo.split("/");
    const fields = worktrees.map((w, i) => `b${i}: pullRequests(headRefName: ${JSON.stringify(w.branch)}, states: MERGED, first: 1, orderBy: { field: UPDATED_AT, direction: DESC }) { nodes { number url headRefOid } }`).join(" ");
    const query = `query($owner: String!, $name: String!) { repository(owner: $owner, name: $name) { ${fields} } }`;
    const r = await exec("gh", ["api", "graphql", "-f", `query=${query}`, "-f", `owner=${owner}`, "-f", `name=${name}`]);
    if (r.code !== 0) return [];
    const found = JSON.parse(r.stdout).data.repository;
    const merged = [];
    for (const [i, w] of worktrees.entries()) {
      const pr = found[`b${i}`]?.nodes?.[0];
      if (!pr) continue;
      if (w.head !== pr.headRefOid) {
        // The PR's last commit may have been pushed from elsewhere: fetch it to compare.
        const hasCommit = (await exec("git", ["cat-file", "-e", `${pr.headRefOid}^{commit}`], { cwd: main, on: machine })).code === 0;
        if (!hasCommit) await exec("git", ["fetch", "-q", "origin", `pull/${pr.number}/head`], { cwd: main, on: machine });
      }
      const isContained = w.head === pr.headRefOid
        || (await exec("git", ["merge-base", "--is-ancestor", w.head, pr.headRefOid], { cwd: main, on: machine })).code === 0;
      if (isContained) merged.push({ ...w, pr: pr.number, prUrl: pr.url });
    }
    return merged;
  } catch {
    return [];
  }
}

// Whether a worktree has uncommitted changes; an unreadable one counts as dirty.
/** @param {{ path: string, machine?: string }} params */
export async function isWorktreeDirty({ path, machine }) {
  try {
    const r = await exec("git", ["status", "--porcelain"], { cwd: path, on: machine });
    return r.code !== 0 || r.stdout.trim() !== "";
  } catch {
    return true;
  }
}

// Removes a merged worktree and its local branch. Refuses a worktree with uncommitted changes.
export async function removeWorktree({ main, path, branch, machine }) {
  const removed = await exec("git", ["worktree", "remove", path], { cwd: main, on: machine });
  if (removed.code !== 0) return { status: "failed", reason: "dirty", message: (removed.stderr || removed.stdout).trim().split("\n")[0] };
  await exec("git", ["branch", "-D", branch], { cwd: main, on: machine });
  return { status: "removed" };
}

// Which PR a URL names (https://github.com/o/n/pull/15); null for a URL that is not a PR's.
const PULL_REQUEST_URL = /^https:\/\/github\.com\/([\w.-]+)\/([\w.-]+)\/pull\/(\d+)/;
/** @param {string} url @returns {{ owner: string, name: string, number: number } | null} */
export function getPullRequestRef(url) {
  const match = PULL_REQUEST_URL.exec(url);
  return match ? { owner: match[1], name: match[2], number: Number(match[3]) } : null;
}

// The PR's own URL, rebuilt from what a link names (a Linear attachment's may carry more); null when it names none.
/** @param {string} url */
export function toPullRequestUrl(url) {
  const ref = getPullRequestRef(url);
  return ref ? `https://github.com/${ref.owner}/${ref.name}/pull/${ref.number}` : null;
}

// owner/name from a PR's URL.
/** @param {string} url @returns {string | null} */
export const getPullRequestRepo = (url) => {
  const ref = getPullRequestRef(url);
  return ref ? `${ref.owner}/${ref.name}` : null;
};

// Asks a PR's reviewers to review it again: GitHub requests their review anew. An error's detail is
// gh's raw output (or the bad URL); the caller picks the copy.
/** @typedef {"notPullRequest" | "auth" | "failed"} NudgeFailure */
/**
 * @param {{ pr: { url: string, number: number }, reviewers: string[] }} params
 * @returns {Promise<{ status: "success" } | { status: "error", reason: NudgeFailure, detail: string }>}
 */
export async function nudgeReviewers({ pr, reviewers }) {
  const repo = getPullRequestRepo(pr.url);
  if (!repo) return { status: "error", reason: "notPullRequest", detail: pr.url };
  try {
    const r = await exec("gh", ["pr", "edit", String(pr.number), "--repo", repo, "--add-reviewer", reviewers.join(",")], { timeout: GH_TIMEOUT_MS });
    if (r.code === 0) return { status: "success" };
    const detail = (r.stderr || r.stdout).trim();
    return { status: "error", reason: toFailure(detail).reason, detail };
  } catch (error) {
    return { status: "error", reason: "failed", detail: error instanceof Error ? error.message : String(error) };
  }
}

// Avatars live under the app's home, the root image() paths resolve against.
const AVATAR_DIR = "data/hub/avatars";
const AVATAR_TIMEOUT_MS = 15_000;

// File extension per avatar content type: GitHub serves each avatar in its uploaded format.
/** @type {Record<string, string>} */
const AVATAR_EXTENSIONS = { "image/jpeg": "jpg", "image/png": "png", "image/gif": "gif", "image/webp": "webp" };

// A login's avatar as an image() path, downloaded once. null: no avatar or the download failed.
/** @param {{ login: string, url: string }} params @returns {Promise<string | null>} */
export async function loadAvatar({ login, url }) {
  const base = `${AVATAR_DIR}/${login.replace(/[^\w.-]/g, "_")}`;
  const folder = `${appHome()}/${AVATAR_DIR}`;
  try {
    for (const extension of Object.values(AVATAR_EXTENSIONS)) {
      if ((await exec("test", ["-s", `${appHome()}/${base}.${extension}`])).code === 0) return `${base}.${extension}`;
    }
    await exec("mkdir", ["-p", folder]);
    const part = `${appHome()}/${base}.part`;
    const r = await exec("curl", ["-sfL", "--max-time", "10", "-o", part, "-w", "%{content_type}", url], { timeout: AVATAR_TIMEOUT_MS });
    const extension = AVATAR_EXTENSIONS[r.stdout.trim().split(";")[0]];
    if (r.code !== 0 || !extension) {
      await exec("rm", ["-f", part]);
      return null;
    }
    const path = `${base}.${extension}`;
    return (await exec("mv", [part, `${appHome()}/${path}`])).code === 0 ? path : null;
  } catch {
    return null;
  }
}

export async function loadGithubLogin() {
  try {
    const r = await exec("gh", ["api", "user", "--jq", ".login"]);
    return r.code === 0 ? r.stdout.trim() : null;
  } catch {
    return null;
  }
}

// A page of the search's answer (its data) as the list's items.
/**
 * @param {Record<string, any>} data
 * @returns {{ status: "success", items: PullRequest[], total: number, cursor: string | null, hasMore: boolean }}
 */
export function toPullRequestPage(data) {
  const search = data.search;
  return {
    status: "success",
    items: search.nodes.filter((n) => n.number).map(toPullRequest),
    total: search.issueCount,
    cursor: search.pageInfo.endCursor,
    hasMore: search.pageInfo.hasNextPage,
  };
}

// One page of PRs for a search query. `after` is the previous page's cursor.
export async function loadPullRequests({ query, after = null }) {
  try {
    const args = ["api", "graphql", "-f", `query=${SEARCH_QUERY}`, "-f", `q=${query}`, "-F", `first=${PAGE_SIZE}`, ...(after ? ["-f", `after=${after}`] : [])];
    const r = await exec("gh", args, { timeout: GH_TIMEOUT_MS });
    if (r.code !== 0) return toFailure(r.stderr || r.stdout);
    return toPullRequestPage(JSON.parse(r.stdout).data);
  } catch (error) {
    return { status: /** @type {const} */ ("error"), reason: /** @type {const} */ ("failed"), message: error instanceof Error ? error.message : String(error) };
  }
}

/** @typedef {import("./context/state.js").PullRequestState} PullRequestState */

// A PR's own state: merged and closed ones too, a draft as its own.
/** @param {{ state?: string, isDraft?: boolean }} pr @returns {PullRequestState} */
const toPullRequestState = (pr) => {
  if (pr.state === "MERGED") return "merged";
  if (pr.state === "CLOSED") return "closed";
  return pr.isDraft ? "draft" : "open";
};

// The single-PR query's answer (its data): the list's item and its state.
/**
 * @param {Record<string, any>} data
 * @returns {import("./context/state.js").LinkedPullRequest | { status: "error", reason: "notFound" }}
 */
export function toLinkedPullRequest(data) {
  const pr = data?.repository?.pullRequest;
  if (!pr) return { status: "error", reason: "notFound" };
  return { status: "success", pr: toPullRequest(pr), state: toPullRequestState(pr) };
}

// One PR by its URL (any repo), in the list's shape, for an Overview row.
/** @param {{ url: string }} params @returns {Promise<import("./context/state.js").LinkedPullRequestResult>} */
export async function loadPullRequest({ url }) {
  const ref = getPullRequestRef(url);
  if (!ref) return { status: "error", reason: "notFound" };
  try {
    const r = await exec("gh", ["api", "graphql", "-f", `query=${PULL_REQUEST_QUERY}`, "-f", `owner=${ref.owner}`, "-f", `name=${ref.name}`, "-F", `number=${ref.number}`], { timeout: GH_TIMEOUT_MS });
    if (r.code !== 0) return toFailure(r.stderr || r.stdout);
    return toLinkedPullRequest(JSON.parse(r.stdout).data);
  } catch (error) {
    return { status: "error", reason: "failed", message: error instanceof Error ? error.message : String(error) };
  }
}
