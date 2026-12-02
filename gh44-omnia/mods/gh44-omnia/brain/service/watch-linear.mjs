// My open Linear issues as the service saw them at its last check: Linear's answer as a snapshot.
// Pure, so tests/ can load it; the service (main.mjs) does the I/O.
import { hash } from "./watch.mjs";
import { getIssuePullRequest } from "../../linear-issue.js";

// author null: an integration or a bot, not a person.
/** @typedef {{ id: string, author: string | null, isMe: boolean, createdAt: string, text: string }} IssueComment */
/**
 * @typedef {{
 *   id: string, identifier: string, title: string, url: string, team: string, branch: string | null,
 *   description: string, state: string, stateType: string, priority: number, labels: string[],
 *   updatedAt: string, prUrl: string | null, isMyPullRequest: boolean, comments: IssueComment[],
 * }} WatchedIssue
 */
/** @typedef {WatchedIssue & { version: string }} IssueSnapshotItem */
/** @typedef {{ takenAt: string, items: Record<string, IssueSnapshotItem> }} IssueSnapshot */

// The description in the prompt; longer ones are cut.
const MAX_DESCRIPTION = 1200;
const MAX_COMMENT = 280;

/** @param {string | null | undefined} text @param {number} max */
const cutText = (text, max) => (text ?? "").replace(/\s+/g, " ").trim().slice(0, max);

/** @param {Record<string, any>} c @returns {IssueComment} */
const toComment = (c) => ({
  id: String(c.id ?? ""), author: c.user?.name ?? null, isMe: c.user?.isMe === true, createdAt: String(c.createdAt ?? ""), text: cutText(c.body, MAX_COMMENT),
});

// An issue as the service's GraphQL query answers it (main.mjs).
/** @param {Record<string, any>} node @returns {WatchedIssue} */
export function toWatchedIssue(node) {
  return {
    id: String(node.id), identifier: String(node.identifier ?? ""), title: String(node.title ?? ""), url: String(node.url ?? ""),
    team: String(node.team?.key ?? ""), branch: typeof node.branchName === "string" && node.branchName ? node.branchName : null,
    description: cutText(node.description, MAX_DESCRIPTION),
    state: String(node.state?.name ?? ""), stateType: String(node.state?.type ?? ""), priority: Number(node.priority ?? 0),
    labels: (node.labels?.nodes ?? []).map((/** @type {{ name: string }} */ l) => String(l.name)),
    updatedAt: String(node.updatedAt ?? ""),
    // Only my issues are read, so a PR without a creator is mine.
    ...getIssuePullRequest({ attachments: node.attachments?.nodes ?? [], isAssignedToMe: true }),
    // Oldest first, whatever order Linear gives them in.
    comments: (node.comments?.nodes ?? []).map(toComment).sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
  };
}

// What the model reads of an issue, in one short string. Its update time alone is left out: Linear
// moves it for changes no verdict cares about.
/** @param {WatchedIssue} issue */
const issueVersion = (issue) => hash([
  issue.title, hash(issue.description), issue.state, issue.priority, issue.labels.join(","), issue.comments.length,
  issue.comments[issue.comments.length - 1]?.createdAt ?? "", issue.prUrl ?? "",
].join("|"));

/** @param {{ issues: WatchedIssue[], takenAt: string }} params @returns {IssueSnapshot} */
export const toIssueSnapshot = ({ issues, takenAt }) => ({
  takenAt, items: Object.fromEntries(issues.map((issue) => [issue.id, { ...issue, version: issueVersion(issue) }])),
});

// A saved snapshot read back; null when there is none or it is broken.
/** @param {unknown} saved @returns {IssueSnapshot | null} */
export function readIssueSnapshot(saved) {
  const s = /** @type {Record<string, any>} */ (saved && typeof saved === "object" ? saved : {});
  return typeof s.takenAt === "string" && s.items && typeof s.items === "object" ? /** @type {IssueSnapshot} */ (s) : null;
}
