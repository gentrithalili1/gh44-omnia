// My open PRs and my review requests as the service saw them at its last check: GitHub's answer as
// a snapshot, and how soon the next check runs. Pure, so tests/ can load it; the service (main.mjs) does the I/O.

// My role on a PR: its author, or a reviewer it asks for (only for the GitHub rows' picks).
/** @typedef {"author" | "reviewer"} Role */
/** @typedef {{ author: string, isBot: boolean, createdAt: string, text: string }} WatchedComment */
/** @typedef {{ author: string, isBot: boolean, state: string, submittedAt: string, text: string }} WatchedReview */
/**
 * @typedef {{
 *   id: string, number: number, title: string, url: string, repo: string, branch: string, author: string, role: Role,
 *   isDraft: boolean, mergeable: string, reviewDecision: string | null, ci: "passing" | "failing" | "pending" | "none",
 *   headCommittedAt: string | null, updatedAt: string,
 *   reviews: WatchedReview[], comments: WatchedComment[], threads: import("../../filters.js").ReviewThread[],
 * }} WatchedPullRequest
 */
// version: what the model judged, in one short string; an unchanged PR is never asked again.
/** @typedef {WatchedPullRequest & { version: string }} SnapshotItem */
/** @typedef {{ takenAt: string, login: string, items: Record<string, SnapshotItem> }} Snapshot */

// 32-bit FNV-1a, as hex: short and stable across runs, no crypto needed.
const FNV_OFFSET = 0x811c9dc5;
const FNV_PRIME = 0x01000193;
const HEX = 16;
/** @param {string} text */
export const hash = (text) => {
  let h = FNV_OFFSET;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, FNV_PRIME) >>> 0;
  }
  return h.toString(HEX);
};

// What changed on a PR, in one short string: its last update, how many comments and reviews it
// has, and its states. Equal versions: nothing to look at again.
/** @param {WatchedPullRequest} item */
const itemVersion = (item) => hash([
  item.updatedAt, item.comments.length, item.reviews.length, item.ci, item.mergeable, item.reviewDecision ?? "", item.isDraft,
].join("|"));

// GitHub works out whether a PR merges cleanly lazily, and says UNKNOWN meanwhile.
const UNKNOWN_MERGEABLE = "UNKNOWN";

// An UNKNOWN mergeable keeps the last check's value, so it never reads as a change.
/** @param {{ prs: WatchedPullRequest[], takenAt: string, login: string, previous?: Snapshot | null }} params @returns {Snapshot} */
export function toSnapshot({ prs, takenAt, login, previous = null }) {
  const items = prs.map((pr) => {
    const before = previous?.login === login ? previous.items[pr.id] : undefined;
    const mergeable = pr.mergeable === UNKNOWN_MERGEABLE ? before?.mergeable ?? UNKNOWN_MERGEABLE : pr.mergeable;
    return { ...pr, mergeable };
  });
  return { takenAt, login, items: Object.fromEntries(items.map((pr) => [pr.id, { ...pr, version: itemVersion(pr) }])) };
}

// A saved snapshot read back; null when there is none or it is broken.
/** @param {unknown} saved @returns {Snapshot | null} */
export function readSnapshot(saved) {
  const s = /** @type {Record<string, any>} */ (saved && typeof saved === "object" ? saved : {});
  return typeof s.takenAt === "string" && typeof s.login === "string" && s.items && typeof s.items === "object" ? /** @type {Snapshot} */ (s) : null;
}

// ---------- GitHub's answer ----------

// gh's stdout for a GraphQL call. An answer with errors (a SAML-protected org, a deleted PR) still
// has data for the rest: that is a success with its errors; only no data at all is a failure.
/** @param {string} stdout @returns {{ status: "success", data: Record<string, any>, errors: string[] } | { status: "error", message: string }} */
export function parseGraphqlAnswer(stdout) {
  /** @type {Record<string, any>} */
  let parsed;
  try {
    parsed = JSON.parse(stdout);
  } catch {
    return { status: "error", message: `GitHub gave no JSON: ${stdout.trim().slice(0, MAX_TEXT)}` };
  }
  const errors = Array.isArray(parsed?.errors) ? parsed.errors.map((/** @type {any} */ e) => String(e?.message ?? e)) : [];
  if (!parsed?.data || typeof parsed.data !== "object") return { status: "error", message: errors[0] ?? "GitHub gave no data" };
  return { status: "success", data: parsed.data, errors };
}

// A comment's text, cut for the snapshot and the prompt.
const MAX_TEXT = 280;
// GraphQL gives a bot author the Bot type; REST-style logins end in [bot].
const BOT_LOGIN = /\[bot\]$/;
/** @type {Record<string, WatchedPullRequest["ci"]>} */
const CI_BY_ROLLUP = { SUCCESS: "passing", FAILURE: "failing", ERROR: "failing", PENDING: "pending", EXPECTED: "pending" };

/** @typedef {{ author?: { login?: string, __typename?: string } | null, createdAt?: string, submittedAt?: string, bodyText?: string, state?: string }} GithubEntry */

/** @param {GithubEntry["author"]} author */
const toAuthor = (author) => {
  const login = author?.login ?? "";
  return { author: login, isBot: author?.__typename === "Bot" || BOT_LOGIN.test(login) };
};
/** @param {string | undefined} text */
const cutText = (text) => (text ?? "").replace(/\s+/g, " ").trim().slice(0, MAX_TEXT);
/** @param {GithubEntry} c @returns {WatchedComment} */
const toComment = (c) => ({ ...toAuthor(c.author), createdAt: c.createdAt ?? "", text: cutText(c.bodyText) });

/** @param {{ isResolved?: boolean, first?: { nodes?: GithubEntry[] }, recent?: { nodes?: GithubEntry[] } }} t @returns {import("../../filters.js").ReviewThread} */
const toThread = (t) => {
  const recent = (t.recent?.nodes ?? []).map(toComment);
  const authors = [...(t.first?.nodes ?? []).map(toComment), ...recent].map((c) => c.author).filter(Boolean);
  const last = recent[recent.length - 1];
  return { isResolved: Boolean(t.isResolved), authors: [...new Set(authors)], last: last ? { author: last.author, isBot: last.isBot, url: "", createdAt: last.createdAt } : null };
};

// A PR as the service's GraphQL query answers it (main.mjs), and my role on it.
/** @param {{ node: Record<string, any>, role: Role }} params @returns {WatchedPullRequest} */
export function toWatchedPullRequest({ node, role }) {
  const threads = node.reviewThreads?.nodes ?? [];
  const threadComments = threads.flatMap((/** @type {any} */ t) => (t.recent?.nodes ?? []).map(toComment));
  const commit = node.commits?.nodes?.[0]?.commit;
  return {
    id: String(node.id), number: Number(node.number), title: String(node.title ?? ""), url: String(node.url ?? ""),
    repo: String(node.repository?.nameWithOwner ?? ""), branch: String(node.headRefName ?? ""), author: node.author?.login ?? "", role,
    isDraft: Boolean(node.isDraft), mergeable: String(node.mergeable ?? UNKNOWN_MERGEABLE), reviewDecision: node.reviewDecision || null,
    ci: CI_BY_ROLLUP[commit?.statusCheckRollup?.state] ?? "none", headCommittedAt: commit?.committedDate ?? null,
    updatedAt: String(node.updatedAt ?? ""),
    reviews: (node.reviews?.nodes ?? []).map((/** @type {GithubEntry} */ r) => ({ ...toAuthor(r.author), state: r.state ?? "", submittedAt: r.submittedAt ?? "", text: cutText(r.bodyText) })),
    comments: [...(node.comments?.nodes ?? []).map(toComment), ...threadComments],
    threads: threads.map(toThread),
  };
}

// The PR as settings.js getGithubSituation and filters.js read it.
/** @param {WatchedPullRequest} item @returns {import("../../settings.js").PullRequestShape} */
export function toPullRequestShape(item) {
  // Each reviewer's latest review, newest first, like GitHub's latestReviews.
  const latest = [...item.reviews].reverse().filter((r, i, all) => all.findIndex((o) => o.author === r.author) === i);
  return {
    author: item.author, hasConflicts: item.mergeable === "CONFLICTING", ci: item.ci, decision: item.reviewDecision, isDraft: item.isDraft,
    reviews: latest.map((r) => ({ author: r.author, state: r.state, submittedAt: r.submittedAt })), headCommittedAt: item.headCommittedAt, threads: item.threads,
  };
}

const IN_FLIGHT_MINUTES = 3;

// In flight: checks still running on my PR, or items still waiting for the model. Then soon, else
// every settled minutes (the Brain setting).
/** @param {{ snapshot: Snapshot | null, waitingCount: number, settledMinutes: number }} params */
export function getCheckMinutes({ snapshot, waitingCount, settledMinutes }) {
  const isRunning = Object.values(snapshot?.items ?? {}).some((item) => item.role === "author" && item.ci === "pending");
  return isRunning || waitingCount > 0 ? Math.min(IN_FLIGHT_MINUTES, settledMinutes) : settledMinutes;
}
