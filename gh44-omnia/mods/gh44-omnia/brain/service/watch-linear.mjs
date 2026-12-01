// What changed on my Linear issues since the last check: Linear's answer as a snapshot, and the
// events between two snapshots. Pure, so tests/ can load it; the watcher (main.mjs) does the I/O.
import { hash } from "./watch.mjs";
import { getIssuePullRequest } from "../../linear-issue.js";
import { getLinearSituation } from "../../settings.js";

/** @typedef {import("./watch.mjs").WatchEvent} WatchEvent */
// author null: an integration or a bot, not a person.
/** @typedef {{ id: string, author: string | null, isMe: boolean, isBot: boolean, createdAt: string, text: string }} IssueComment */
// One change in the issue's history: a move to a state (to: its name), a description edit, or an
// assignment to me. actor null: an automation or integration made it.
/** @typedef {{ kind: "state" | "description" | "assigned", actor: string | null, isMe: boolean, at: string, to: string | null }} IssueChange */
/**
 * @typedef {{
 *   id: string, identifier: string, number: number, title: string, url: string, team: string, branch: string,
 *   description: string, descriptionHash: string, state: string, stateType: string, priority: number, labels: string[],
 *   updatedAt: string, prUrl: string | null, isMyPullRequest: boolean, comments: IssueComment[], history: IssueChange[],
 * }} WatchedIssue
 */
// seenAt: the last check that fetched it; an issue kept after it left the top N keeps the old one.
/** @typedef {WatchedIssue & { version: string, seenAt?: string }} IssueSnapshotItem */
// viewerId: whose issues they are; another account is a new baseline.
/** @typedef {{ takenAt: string, viewerId: string, items: Record<string, IssueSnapshotItem> }} IssueSnapshot */

// The description in the prompt; longer ones are cut.
const MAX_DESCRIPTION = 1200;
const MAX_COMMENT = 280;

/** @param {string | null | undefined} text @param {number} max */
const cutText = (text, max) => (text ?? "").replace(/\s+/g, " ").trim().slice(0, max);

/** @param {Record<string, any>} c @returns {IssueComment} */
const toComment = (c) => ({
  id: String(c.id ?? ""), author: c.user?.name ?? null, isMe: c.user?.isMe === true, isBot: !c.user,
  createdAt: String(c.createdAt ?? ""), text: cutText(c.body, MAX_COMMENT),
});

// A history entry can hold several changes at once: each becomes its own.
/** @param {Record<string, any>} h @returns {IssueChange[]} */
const toChanges = (h) => {
  const base = { actor: h.actor?.name ?? null, isMe: h.actor?.isMe === true, at: String(h.createdAt ?? "") };
  return [
    ...(h.toState?.name ? [{ ...base, kind: /** @type {const} */ ("state"), to: String(h.toState.name) }] : []),
    ...(h.updatedDescription ? [{ ...base, kind: /** @type {const} */ ("description"), to: null }] : []),
    ...(h.toAssignee?.isMe ? [{ ...base, kind: /** @type {const} */ ("assigned"), to: null }] : []),
  ];
};

// An issue as the watcher's GraphQL query answers it (main.mjs).
/** @param {Record<string, any>} node @returns {WatchedIssue} */
export function toWatchedIssue(node) {
  const description = String(node.description ?? "");
  return {
    id: String(node.id), identifier: String(node.identifier ?? ""), number: Number(node.number ?? 0), title: String(node.title ?? ""),
    url: String(node.url ?? ""), team: String(node.team?.key ?? ""), branch: String(node.branchName ?? ""),
    description: cutText(description, MAX_DESCRIPTION), descriptionHash: hash(description),
    state: String(node.state?.name ?? ""), stateType: String(node.state?.type ?? ""), priority: Number(node.priority ?? 0),
    labels: (node.labels?.nodes ?? []).map((/** @type {{ name: string }} */ l) => String(l.name)),
    updatedAt: String(node.updatedAt ?? ""),
    // Only my issues are watched, so a PR without a creator is mine.
    ...getIssuePullRequest({ attachments: node.attachments?.nodes ?? [], isAssignedToMe: true }),
    // Oldest first, whatever order Linear gives them in.
    comments: (node.comments?.nodes ?? []).map(toComment).sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
    history: (node.history?.nodes ?? []).flatMap(toChanges).sort((a, b) => a.at.localeCompare(b.at)),
  };
}

// What the verdict reads of an issue, in one short string. Its update time alone is left out: Linear
// moves it for changes no verdict cares about.
/** @param {WatchedIssue} issue */
export const issueVersion = (issue) => hash([
  issue.title, issue.descriptionHash, issue.state, issue.priority, issue.labels.join(","), issue.comments.length,
  issue.comments[issue.comments.length - 1]?.createdAt ?? "", issue.prUrl ?? "",
].join("|"));

/** @param {{ issues: WatchedIssue[], takenAt: string, viewerId?: string }} params @returns {IssueSnapshot} */
export const toIssueSnapshot = ({ issues, takenAt, viewerId = "" }) => ({
  takenAt, viewerId, items: Object.fromEntries(issues.map((issue) => [issue.id, { ...issue, version: issueVersion(issue), seenAt: takenAt }])),
});

// A saved snapshot read back; null when there is none or it is broken (the next check is a new baseline).
/** @param {unknown} saved @returns {IssueSnapshot | null} */
export function readIssueSnapshot(saved) {
  const s = /** @type {Record<string, any>} */ (saved && typeof saved === "object" ? saved : {});
  return typeof s.takenAt === "string" && typeof s.viewerId === "string" && s.items && typeof s.items === "object" ? /** @type {IssueSnapshot} */ (s) : null;
}

// The issue's case on the Linear tab.
/** @param {WatchedIssue} issue */
export const getIssueSituation = (issue) => getLinearSituation(issue);

// The snapshot's issues as alerts fold them (foldAlerts): every one still mine and open.
/** @param {IssueSnapshot} snapshot @returns {Record<string, import("./watch.mjs").AlertItem>} */
export const toIssueAlertItems = (snapshot) => Object.fromEntries(Object.values(snapshot.items).map((issue) => [issue.id, {
  kind: /** @type {const} */ ("issue"), ref: issue.identifier, number: issue.number, title: issue.title, url: issue.url, repo: issue.team,
  role: /** @type {const} */ ("assignee"), situation: getIssueSituation(issue), version: issue.version, isWatched: true,
}]));

/** @param {{ kind: import("./watch.mjs").EventKind, author?: string | null, at?: string | null, text?: string | null }} params @returns {WatchEvent} */
const toEvent = ({ kind, author = null, at = null, text = null }) => ({ kind, author, at, text });

// The newest change of a kind, matching `to` when given.
/** @param {{ issue: WatchedIssue, kind: IssueChange["kind"], to?: string }} params */
const getLastChange = ({ issue, kind, to }) => [...issue.history].reverse().find((h) => h.kind === kind && (to === undefined || h.to === to)) ?? null;

// Someone else made it: a person, not me.
/** @param {IssueChange | null} change */
const isByOthers = (change) => Boolean(change?.actor) && !change?.isMe;

/** @param {{ change: IssueChange | null, kind: import("./watch.mjs").EventKind, text?: string | null }} params @returns {WatchEvent[]} */
const fromChange = ({ change, kind, text = null }) => (change && isByOthers(change) ? [toEvent({ kind, author: change.actor, at: change.at, text })] : []);

// One issue's events against how it was at the last check: someone else's new comments, their move
// to another state, their description edit.
/** @param {{ before: IssueSnapshotItem, after: IssueSnapshotItem, since: string }} params @returns {WatchEvent[]} */
function diffIssue({ before, after }) {
  // By id only: Linear's clock and this machine's may differ.
  const seen = new Set(before.comments.map((c) => c.id));
  const comments = after.comments.filter((c) => !c.isBot && !c.isMe && !seen.has(c.id))
    .map((c) => toEvent({ kind: "newComment", author: c.author, at: c.createdAt, text: c.text }));
  const moved = after.state === before.state ? [] : fromChange({ change: getLastChange({ issue: after, kind: "state", to: after.state }), kind: "stateChanged", text: after.state });
  const edited = after.descriptionHash === before.descriptionHash ? [] : fromChange({ change: getLastChange({ issue: after, kind: "description" }), kind: "descriptionChanged" });
  return [...comments, ...moved, ...edited];
}

// An assignment this long before the last check still counts as new: Linear's clock may run behind.
const ASSIGN_SKEW_MS = 10 * 60_000;

// An issue new to my assigned ones: an assignment to me by someone else since the last check. None
// in its history (I made it mine at its creation), mine, or older (reopened): no event.
/** @param {{ issue: IssueSnapshotItem, since: string }} params @returns {WatchEvent[]} */
const getArrivalEvents = ({ issue, since }) => {
  const change = getLastChange({ issue, kind: "assigned" });
  if (!change || change.isMe || Date.parse(change.at) <= Date.parse(since) - ASSIGN_SKEW_MS) return [];
  return [toEvent({ kind: "assigned", author: change.actor, at: change.at })];
};

// The events per issue between two checks; only issues with any. The first check (no previous) has none.
/** @param {{ previous: IssueSnapshot | null, next: IssueSnapshot }} params @returns {Record<string, WatchEvent[]>} */
export function diffIssueSnapshots({ previous, next }) {
  if (!previous) return {};
  /** @type {Record<string, WatchEvent[]>} */
  const events = {};
  for (const after of Object.values(next.items)) {
    const before = previous.items[after.id];
    const found = before ? diffIssue({ before, after }) : getArrivalEvents({ issue: after, since: previous.takenAt });
    if (found.length > 0) events[after.id] = found;
  }
  return events;
}

const UNSEEN_KEEP_MS = 7 * 86_400_000;

// The issues fetched, plus the last check's that left the fetched top N but are not closed (closedIds)
// and were seen in the last UNSEEN_KEEP_MS: they keep their alerts and never arrive as new again.
/** @param {{ previous: IssueSnapshot | null, next: IssueSnapshot, closedIds: string[], now: string }} params @returns {IssueSnapshot} */
export function keepUnseenIssues({ previous, next, closedIds, now }) {
  if (!previous) return next;
  const kept = Object.values(previous.items)
    .map((item) => ({ ...item, seenAt: item.seenAt ?? previous.takenAt }))
    .filter((item) => !next.items[item.id] && !closedIds.includes(item.id) && Date.parse(now) - Date.parse(item.seenAt) < UNSEEN_KEEP_MS);
  return { ...next, items: { ...next.items, ...Object.fromEntries(kept.map((item) => [item.id, item])) } };
}

const CLOSED_STATE_TYPES = ["completed", "canceled"];

// Of the issues looked up by id, the ones no longer mine and open: done, canceled, reassigned, or
// missing from Linear's answer (deleted, or out of reach).
/** @param {{ ids: string[], nodes: Record<string, any>[] }} params @returns {string[]} */
export function getClosedIssueIds({ ids, nodes }) {
  return ids.filter((id) => {
    const node = nodes.find((n) => n?.id === id);
    return !node || CLOSED_STATE_TYPES.includes(node.state?.type) || node.assignee?.isMe !== true;
  });
}
