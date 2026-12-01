// What changed on my PRs since the last check: GitHub's answer as a snapshot, and the events between
// two snapshots. Pure, so tests/ can load it; the watcher (main.mjs) does the I/O.

// My role on an item: a PR's author or reviewer, or a Linear issue's assignee.
/** @typedef {"author" | "reviewer" | "assignee"} Role */
/** @typedef {"open" | "merged" | "closed"} PullRequestState */
/** @typedef {{ author: string, isBot: boolean, createdAt: string, text: string }} WatchedComment */
/** @typedef {{ author: string, isBot: boolean, state: string, submittedAt: string, text: string }} WatchedReview */
/**
 * @typedef {{
 *   id: string, number: number, title: string, url: string, repo: string, branch: string, author: string, role: Role,
 *   isDraft: boolean, mergeable: string, reviewDecision: string | null, ci: "passing" | "failing" | "pending" | "none",
 *   headCommittedAt: string | null, updatedAt: string, state: PullRequestState, mergedBy: string | null, closedBy: string | null,
 *   reviews: WatchedReview[], comments: WatchedComment[], threads: import("../../filters.js").ReviewThread[],
 * }} WatchedPullRequest
 */
// settledCi: the last CI result that was not a run in progress, so a fix (failing, pending, passing) reads as one change.
/** @typedef {WatchedPullRequest & { version: string, settledCi: WatchedPullRequest["ci"] }} SnapshotItem */
/** @typedef {{ takenAt: string, login: string, items: Record<string, SnapshotItem> }} Snapshot */
/**
 * @typedef {"newComment" | "newReview" | "changesRequested" | "approved" | "ciFailed" | "ciRecovered" | "conflicts"
 *   | "merged" | "closed" | "reviewRequested" | "stateChanged" | "descriptionChanged" | "assigned"} EventKind
 */
/** @typedef {{ kind: EventKind, author: string | null, at: string | null, text: string | null }} WatchEvent */
// An event in an alert, with the check that found it.
/** @typedef {WatchEvent & { checkedAt: string }} AlertEvent */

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

// What changed on an item, in one short string: its last update, how many comments and reviews it
// has, and its states. Equal versions: nothing to look at again.
/** @param {WatchedPullRequest} item */
export const itemVersion = (item) => hash([
  item.updatedAt, item.comments.length, item.reviews.length, item.state, item.ci, item.mergeable, item.reviewDecision ?? "", item.isDraft,
].join("|"));

// GitHub works out whether a PR merges cleanly lazily, and says UNKNOWN meanwhile.
const UNKNOWN_MERGEABLE = "UNKNOWN";

// An UNKNOWN mergeable keeps the last check's value, so it never reads as a change; pending CI keeps
// the last settled result the same way.
/** @param {{ prs: WatchedPullRequest[], takenAt: string, login: string, previous?: Snapshot | null }} params @returns {Snapshot} */
export function toSnapshot({ prs, takenAt, login, previous = null }) {
  const items = prs.map((pr) => {
    const before = previous?.items[pr.id];
    const mergeable = pr.mergeable === UNKNOWN_MERGEABLE ? before?.mergeable ?? UNKNOWN_MERGEABLE : pr.mergeable;
    const settledCi = pr.ci === "pending" ? before?.settledCi ?? "none" : pr.ci;
    return { ...pr, mergeable, settledCi };
  });
  return { takenAt, login, items: Object.fromEntries(items.map((pr) => [pr.id, { ...pr, version: itemVersion(pr) }])) };
}

// The snapshot kept for the next check: merged and closed PRs leave it once their event is out.
/** @param {Snapshot} snapshot @returns {Snapshot} */
export const keepOpen = (snapshot) => ({ ...snapshot, items: Object.fromEntries(Object.entries(snapshot.items).filter(([, item]) => item.state === "open")) });

// A saved snapshot read back; null when there is none or it is broken (the next check is a new baseline).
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
/** @type {Record<string, PullRequestState>} */
const STATE_BY_GITHUB = { OPEN: "open", MERGED: "merged", CLOSED: "closed" };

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

// A PR as the watcher's GraphQL query answers it (main.mjs), and my role on it.
/** @param {{ node: Record<string, any>, role: Role }} params @returns {WatchedPullRequest} */
export function toWatchedPullRequest({ node, role }) {
  const threads = node.reviewThreads?.nodes ?? [];
  const threadComments = threads.flatMap((/** @type {any} */ t) => (t.recent?.nodes ?? []).map(toComment));
  const commit = node.commits?.nodes?.[0]?.commit;
  return {
    id: String(node.id), number: Number(node.number), title: String(node.title ?? ""), url: String(node.url ?? ""),
    repo: String(node.repository?.nameWithOwner ?? ""), branch: String(node.headRefName ?? ""), author: node.author?.login ?? "", role,
    isDraft: Boolean(node.isDraft), mergeable: String(node.mergeable ?? "UNKNOWN"), reviewDecision: node.reviewDecision || null,
    ci: CI_BY_ROLLUP[commit?.statusCheckRollup?.state] ?? "none", headCommittedAt: commit?.committedDate ?? null,
    updatedAt: String(node.updatedAt ?? ""), state: STATE_BY_GITHUB[node.state] ?? "open", mergedBy: node.mergedBy?.login ?? null,
    // Only the lookup of a PR that left the searches asks who closed it (its last ClosedEvent).
    closedBy: node.timelineItems?.nodes?.[0]?.actor?.login ?? null,
    reviews: (node.reviews?.nodes ?? []).map((/** @type {GithubEntry} */ r) => ({ ...toAuthor(r.author), state: r.state ?? "", submittedAt: r.submittedAt ?? "", text: cutText(r.bodyText) })),
    comments: [...(node.comments?.nodes ?? []).map(toComment), ...threadComments],
    threads: threads.map(toThread),
  };
}

// The PR as settings.js getGithubSituation reads it, for its case on the GitHub tab.
/** @param {WatchedPullRequest} item @returns {import("../../settings.js").PullRequestShape} */
export function toPullRequestShape(item) {
  // Each reviewer's latest review, newest first, like GitHub's latestReviews.
  const latest = [...item.reviews].reverse().filter((r, i, all) => all.findIndex((o) => o.author === r.author) === i);
  return {
    author: item.author, hasConflicts: item.mergeable === "CONFLICTING", ci: item.ci, decision: item.reviewDecision, isDraft: item.isDraft,
    reviews: latest.map((r) => ({ author: r.author, state: r.state, submittedAt: r.submittedAt })), headCommittedAt: item.headCommittedAt, threads: item.threads,
  };
}

// ---------- alerts ----------

// What an alert is on: a GitHub PR or a Linear issue.
/** @typedef {"pullRequest" | "issue"} AlertKind */
// An item with events: its facts, every event since it was last unchanged (since), and the model's
// verdict on them once there is one. version: the item's version at its newest events, so my own
// replies and pushes neither change it nor bring a dismissed alert back. ref: "#1291" or "WEB-431";
// repo: a PR's repo, an issue's team. heldAt: its macOS notification waits for a meeting to end.
/**
 * @typedef {{
 *   kind: AlertKind, id: string, ref: string, number: number, title: string, url: string, repo: string, role: Role, situation: string,
 *   version: string, since: string, changedAt: string, events: AlertEvent[],
 *   verdict: import("./verdict.mjs").Verdict | null, notifiedAt: string | null, heldAt?: string | null,
 * }} Alert
 */
// An item as alerts fold it: its facts, and whether it is still watched (an open PR, my open issue).
/**
 * @typedef {{ kind: AlertKind, ref: string, number: number, title: string, url: string, repo: string, role: Role, situation: string,
 *   version: string, isWatched: boolean }} AlertItem
 */

const MAX_ALERT_EVENTS = 20;
// An alert nothing new happened on for this long leaves Home.
const ALERT_KEEP_MS = 2 * 86_400_000;

// An alert saved before Linear was watched is a PR's.
/** @param {Record<string, any>} a @returns {Alert} */
export const withKind = (a) => ({ ...a, kind: a.kind === "issue" ? "issue" : "pullRequest", ref: typeof a.ref === "string" ? a.ref : `#${a.number}` });

/** @param {unknown} saved @returns {Record<string, Alert>} */
export function readAlerts(saved) {
  const items = saved && typeof saved === "object" && "items" in saved ? /** @type {any} */ (saved).items : null;
  if (!items || typeof items !== "object") return {};
  return Object.fromEntries(Object.entries(items)
    .filter(([, a]) => a && typeof a.id === "string" && typeof a.version === "string" && Array.isArray(a.events))
    .map(([id, a]) => [id, withKind(a)]));
}

// This check's events on one kind of item folded into the alerts: an item's new events join its
// alert (a new version, no verdict yet); its alerts on items gone from the watch, or quiet for
// ALERT_KEEP_MS, leave. Alerts of the other kind stay as they are. since: the last check's time.
/**
 * @param {{ alerts: Record<string, Alert>, kind: AlertKind, events: Record<string, WatchEvent[]>, items: Record<string, AlertItem>,
 *   since: string, now: string }} params
 * @returns {Record<string, Alert>}
 */
export function foldAlerts({ alerts, kind, events, items, since, now }) {
  /** @type {Record<string, Alert>} */
  const merged = {};
  for (const [id, alert] of Object.entries(alerts)) {
    const isKept = alert.kind !== kind || (items[id]?.isWatched && Date.parse(now) - Date.parse(alert.changedAt) < ALERT_KEEP_MS);
    if (isKept) merged[id] = alert;
  }
  for (const [id, found] of Object.entries(events)) {
    const item = items[id];
    if (!item) continue;
    // An alert that needed nothing starts over: its old events are not news.
    const before = merged[id]?.verdict?.urgency === "none" ? undefined : merged[id];
    merged[id] = {
      kind, id, ref: item.ref, number: item.number, title: item.title, url: item.url, repo: item.repo, role: item.role, situation: item.situation,
      version: item.version, since: before?.since ?? since, changedAt: now,
      events: [...(before?.events ?? []), ...found.map((e) => ({ ...e, checkedAt: now }))].slice(-MAX_ALERT_EVENTS), verdict: null, notifiedAt: null,
    };
  }
  return merged;
}

// The PR alerts after a GitHub check (foldAlerts with the snapshot's PRs).
/**
 * @param {{ alerts: Record<string, Alert>, events: Record<string, WatchEvent[]>, previous: Snapshot | null, next: Snapshot,
 *   situations: Record<string, string>, now: string }} params
 * @returns {Record<string, Alert>}
 */
export function mergeAlerts({ alerts, events, previous, next, situations, now }) {
  /** @type {Record<string, AlertItem>} */
  const items = Object.fromEntries(Object.values(next.items).map((item) => [item.id, {
    kind: /** @type {const} */ ("pullRequest"), ref: `#${item.number}`, number: item.number, title: item.title, url: item.url, repo: item.repo,
    role: item.role, situation: situations[item.id] ?? "", version: item.version, isWatched: item.state === "open",
  }]));
  return foldAlerts({ alerts, kind: "pullRequest", events, items, since: previous?.takenAt ?? now, now });
}

const IN_FLIGHT_MINUTES = 3;
const SETTLED_MINUTES = 15;

// In flight: checks still running on a PR, or items still waiting for the model. Then soon, else seldom.
/** @param {{ snapshot: Snapshot | null, waitingCount: number }} params */
export function getCheckMinutes({ snapshot, waitingCount }) {
  const isRunning = Object.values(snapshot?.items ?? {}).some((item) => item.ci === "pending");
  return isRunning || waitingCount > 0 ? IN_FLIGHT_MINUTES : SETTLED_MINUTES;
}

/** @type {Record<string, EventKind>} */
const REVIEW_EVENT = { APPROVED: "approved", CHANGES_REQUESTED: "changesRequested", COMMENTED: "newReview" };
const CONFLICTING = "CONFLICTING";

/** @param {{ kind: EventKind, author?: string | null, at?: string | null, text?: string | null }} params @returns {WatchEvent} */
const toEvent = ({ kind, author = null, at = null, text = null }) => ({ kind, author, at, text });

// Someone else's, not a bot's, and made after the last check: a comment or review seen for the first time.
/** @param {{ entry: { author: string, isBot: boolean }, at: string, seen: Set<string>, since: string, login: string }} params */
const isNew = ({ entry, at, seen, since, login }) => !entry.isBot && entry.author !== login && !seen.has(`${entry.author}@${at}`)
  && Date.parse(at) > Date.parse(since);

// GitHub makes an empty COMMENTED review for each thread reply or inline comment: its comment is the event.
/** @param {WatchedReview} review */
const isThreadReply = (review) => review.state === "COMMENTED" && !review.text;

// One open item's events against how it was at the last check.
/** @param {{ before: SnapshotItem, after: SnapshotItem, since: string, login: string }} params @returns {WatchEvent[]} */
function diffItem({ before, after, since, login }) {
  if (before.state !== "open") return [];
  if (after.state === "merged") return after.mergedBy === login ? [] : [toEvent({ kind: "merged", author: after.mergedBy })];
  if (after.state === "closed") return after.closedBy === login ? [] : [toEvent({ kind: "closed", author: after.closedBy })];
  const seenComments = new Set(before.comments.map((c) => `${c.author}@${c.createdAt}`));
  const seenReviews = new Set(before.reviews.map((r) => `${r.author}@${r.submittedAt}`));
  const comments = after.comments.filter((c) => isNew({ entry: c, at: c.createdAt, seen: seenComments, since, login }))
    .map((c) => toEvent({ kind: "newComment", author: c.author, at: c.createdAt, text: c.text }));
  const reviews = after.reviews.filter((r) => REVIEW_EVENT[r.state] && !isThreadReply(r) && isNew({ entry: r, at: r.submittedAt, seen: seenReviews, since, login }))
    .map((r) => toEvent({ kind: REVIEW_EVENT[r.state], author: r.author, at: r.submittedAt, text: r.text || null }));
  return [
    ...comments,
    ...reviews,
    ...(after.settledCi === "failing" && before.settledCi !== "failing" ? [toEvent({ kind: "ciFailed" })] : []),
    ...(after.settledCi === "passing" && before.settledCi === "failing" ? [toEvent({ kind: "ciRecovered" })] : []),
    ...(after.mergeable === CONFLICTING && before.mergeable !== CONFLICTING ? [toEvent({ kind: "conflicts" })] : []),
  ];
}

// A PR new to the review-requested set asks for my review; one new among mine is my own doing.
/** @param {SnapshotItem} item @returns {WatchEvent[]} */
const getArrivalEvents = (item) => (item.role === "reviewer" && item.state === "open" ? [toEvent({ kind: "reviewRequested", author: item.author })] : []);

// The events per item between two checks; only items with any. The first check (no previous) has none.
/** @param {{ previous: Snapshot | null, next: Snapshot, login: string }} params @returns {Record<string, WatchEvent[]>} */
export function diffSnapshots({ previous, next, login }) {
  if (!previous) return {};
  /** @type {Record<string, WatchEvent[]>} */
  const events = {};
  for (const after of Object.values(next.items)) {
    const before = previous.items[after.id];
    const found = before ? diffItem({ before, after, since: previous.takenAt, login }) : getArrivalEvents(after);
    if (found.length > 0) events[after.id] = found;
  }
  return events;
}
