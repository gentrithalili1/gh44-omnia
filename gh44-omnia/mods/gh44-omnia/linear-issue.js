// A Linear issue's shape as Linear's API answers it, shared by the panel (linear.js) and the Brain
// watcher. Pure, so tests/ and the Node service can load it without Herdr.

const PULL_REQUEST_URL = /github\.com\/.+\/pull\/\d+/;
const CLOSED_PULL_REQUEST = ["merged", "closed"];

// A Linear issue's PR from its attachments: the newest open one, else the newest. Mine when its
// Linear creator (the PR author's linked account) is me; without a creator, when the issue is mine.
/** @typedef {{ url: string, creator: { isMe: boolean } | null, metadata: { createdAt?: string, status?: string } | null }} IssueAttachment */
/** @param {{ attachments: IssueAttachment[], isAssignedToMe: boolean }} params @returns {{ prUrl: string | null, isMyPullRequest: boolean }} */
export function getIssuePullRequest({ attachments, isAssignedToMe }) {
  const prs = attachments
    .filter((a) => PULL_REQUEST_URL.test(a.url))
    .sort((a, b) => String(b.metadata?.createdAt ?? "").localeCompare(String(a.metadata?.createdAt ?? "")));
  const pr = prs.find((a) => !CLOSED_PULL_REQUEST.includes(a.metadata?.status ?? "")) ?? prs[0];
  if (!pr) return { prUrl: null, isMyPullRequest: isAssignedToMe };
  return { prUrl: pr.url, isMyPullRequest: pr.creator ? Boolean(pr.creator.isMe) : isAssignedToMe };
}
