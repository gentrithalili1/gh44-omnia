// What Linear and gh say about an agent's links: a linked ticket's or PR's details, or why they did
// not load. Types only.

/** @typedef {{ status: "error", reason: "auth" | "notFound" | "failed", message?: string }} SourceError */
/** @typedef {"open" | "draft" | "merged" | "closed"} PullRequestState */
// A linked ticket (linear.js loadIssue): the Linear list's issue.
/** @typedef {{ status: "success", issue: import("../linear.js").Issue }} LinkedTicket */
// A linked PR (github.js loadPullRequest): the GitHub list's item and its own state.
/** @typedef {{ status: "success", pr: import("../github.js").PullRequest, state: PullRequestState }} LinkedPullRequest */
/** @typedef {LinkedTicket | SourceError} LinkedTicketResult */
/** @typedef {LinkedPullRequest | SourceError} LinkedPullRequestResult */
/** @typedef {Record<string, LinkedTicketResult>} TicketDetails */
/** @typedef {Record<string, LinkedPullRequestResult>} PullRequestDetailsByUrl */

export {};
