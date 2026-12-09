// The Overview tab's pure part. This file: what Linear and gh say about the links, the app link each
// opens with, the link rows' actions and hc send's errors. The rest lives beside it and is re-exported
// here: transcript.js (links, transcript, work, live line), slack.js, headline.js, terminal-prompts.js
// and agent-command.js. Pure, so tests/ can load it without Herdr.
import { toRecord, toText } from "../guards.js";

export {
  NO_ACTIVITY, NO_TRANSCRIPT, NO_WORK, findLinks, getSlackThreadKeyOfUrl, readTranscript, readActivity, readWork, formatShortElapsed,
  toToolActivity, getLiveLine,
} from "./transcript.js";
export { getSlackThreadTitle, readSlackAnswer, needsSlackRead, readSlackCache, mergeSlackRead, buildSlackReadArgs } from "./slack.js";
export {
  toHeadlineInput, getHeadlineHash, getPullRequestNote, getHeadlineFallback, buildHeadlinePrompt, readHeadlineAnswer, readHeadline,
  readHeadlineUsage, readHeadlineRuns, getHeadlineUsageToday, countPullRequestsToFix, getAgentKey, isAgentKey,
} from "./headline.js";
export { toPromptNeedle, findPromptRow, countPromptRows, getNewRows, readPromptPage, toTypedPrompt, countLaterSamePrompts } from "./terminal-prompts.js";
export { toAgentMarkdown, toAgentCommand, toCatchUpPrompt } from "./agent-command.js";

// The types callers name through this file.
/** @typedef {import("./transcript.js").TicketRef} TicketRef */
/** @typedef {import("./transcript.js").PullRequestLink} PullRequestLink */
/** @typedef {import("./transcript.js").SlackThreadLink} SlackThreadLink */
/** @typedef {import("./transcript.js").DocLink} DocLink */
/** @typedef {import("./transcript.js").AgentLinks} AgentLinks */
/** @typedef {import("./transcript.js").Transcript} Transcript */
/** @typedef {import("./transcript.js").AgentActivity} AgentActivity */
/** @typedef {import("./transcript.js").AgentTranscript} AgentTranscript */
/** @typedef {import("./transcript.js").Work} Work */
/** @typedef {import("./transcript.js").WorkEvent} WorkEvent */
/** @typedef {import("./transcript.js").ToolActivity} ToolActivity */
/** @typedef {import("./transcript.js").LiveKind} LiveKind */
/** @typedef {import("./transcript.js").LiveLine} LiveLine */
/** @typedef {import("./slack.js").SlackThreadInfo} SlackThreadInfo */
/** @typedef {import("./slack.js").SlackThreadsByUrl} SlackThreadsByUrl */
/** @typedef {import("./slack.js").SlackReadEntry} SlackReadEntry */
/** @typedef {import("./headline.js").HeadlinePullRequest} HeadlinePullRequest */
/** @typedef {import("./headline.js").HeadlineInput} HeadlineInput */
/** @typedef {import("./headline.js").HeadlineLines} HeadlineLines */
/** @typedef {import("./headline.js").Headline} Headline */
/** @typedef {import("./headline.js").HeadlineUsage} HeadlineUsage */
/** @typedef {import("./headline.js").HeadlineRun} HeadlineRun */

// ---------- what Linear and gh say ----------

// A ticket's or a PR's details are fetched again once older than this; switching agents shows the cache.
export const QUICK_CHECK_MS = 5 * 60_000;

/** @typedef {{ status: "error", reason: "auth" | "notFound" | "failed", message?: string }} SourceError */
/** @typedef {"open" | "draft" | "merged" | "closed"} PullRequestState */
// A linked ticket (linear.js loadIssue): the Linear list's issue.
/** @typedef {{ status: "success", issue: import("../linear.js").Issue }} LinkedTicket */
// A linked PR (github.js loadPullRequest): the GitHub list's item and its own state.
/** @typedef {{ status: "success", pr: import("../github.js").PullRequest, state: PullRequestState }} LinkedPullRequest */
/** @typedef {LinkedTicket | SourceError} LinkedTicketResult */
/** @typedef {LinkedPullRequest | SourceError} LinkedPullRequestResult */
/** @typedef {"ticket" | "pr" | "slack" | "doc"} LinkKind */
/** @typedef {Record<string, LinkedTicketResult>} TicketDetails */
/** @typedef {Record<string, LinkedPullRequestResult>} PullRequestDetailsByUrl */

// A fetch runs when its key (a ticket ID or a PR URL) has none yet, or its answer is older than
// QUICK_CHECK_MS, and none is on its way.
/** @param {{ checks: Record<string, { checkedAt: number }>, key: string, now: number, loading: Set<string> }} params */
export function needsQuickCheck({ checks, key, now, loading }) {
  if (loading.has(key)) return false;
  const check = checks[key];
  return !check || now - check.checkedAt > QUICK_CHECK_MS;
}

// ---------- open in app ----------

const LINEAR_LINK = /^https:\/\/linear\.app\/(.+)$/;
const SLACK_LINK = /^https:\/\/([a-z0-9-]+)\.slack\.com\/archives\/([A-Z0-9]+)\/p(\d{10})(\d{6})/;

// Slack's root-state.json: each workspace the app is signed in to, its domain to its team ID.
/** @param {string | null} text @returns {Record<string, string>} */
export function readSlackTeams(text) {
  let value;
  try {
    value = text === null ? null : JSON.parse(text);
  } catch {
    value = null;
  }
  // An object keyed by team id in the Slack app; a list is read the same.
  const workspaces = toRecord(value).workspaces;
  const list = Array.isArray(workspaces) ? workspaces : Object.values(toRecord(workspaces));
  return Object.fromEntries(list.map(toRecord).filter((w) => toText(w.domain) && toText(w.id)).map((w) => [toText(w.domain), toText(w.id)]));
}

// The link that opens a URL in its app: linear:// for Linear, slack:// for a
// Slack workspace the app is signed in to. null: the browser (GitHub has no app for PRs).
/** @param {{ url: string, slackTeams: Record<string, string> }} params @returns {string | null} */
export function toAppUrl({ url, slackTeams }) {
  const linear = LINEAR_LINK.exec(url);
  if (linear) return `linear://${linear[1]}`;
  const slack = SLACK_LINK.exec(url);
  const team = slack ? slackTeams[slack[1]] : undefined;
  return slack && team ? `slack://channel?team=${team}&id=${slack[2]}&message=${slack[3]}.${slack[4]}` : null;
}

// ---------- link rows ----------

// What a link row's button and ▾ menu do: catch up in the agent (a Slack thread), open its page in
// its app, or copy its link.
/** @typedef {"catchUp" | "open" | "copy"} LinkRowAction */
/** @typedef {{ id: LinkRowAction, label: string, icon: string, tip: string, style: import("../row-action.js").RowActionStyle }} LinkRowMain */

/** @param {LinkKind} kind */
const getLinkPage = (kind) => {
  switch (kind) {
    case "slack": return { label: "Open in Slack", icon: "slack" };
    case "pr": return { label: "Open on GitHub", icon: "github" };
    case "ticket":
    case "doc": return { label: "Open in Linear", icon: "linear" };
    default: {
      /** @type {never} */
      const unknownKind = kind;
      return unknownKind;
    }
  }
};

// A Slack thread's row catches up in the agent (when the tab has one); any other link row (a doc, a
// merged or closed PR, a PR or ticket that did not load) opens its page. The menu opens it or copies its link.
/** @param {{ kind: LinkKind, hasAgent: boolean }} params @returns {{ main: LinkRowMain, sections: import("../row-action.js").RowMenuSection[] }} */
export function getLinkRowActions({ kind, hasAgent }) {
  const page = getLinkPage(kind);
  /** @type {LinkRowMain} */
  const main = kind === "slack" && hasAgent
    ? { id: "catchUp", label: "catch up", icon: "play", style: "suggested", tip: "Ask the agent what this thread asks and what's new" }
    : { id: "open", label: "open", icon: page.icon, style: "quiet", tip: page.label };
  return {
    main,
    sections: [{ id: "links", title: null, items: [{ kind: "rowAction", id: "open", ...page }, { kind: "rowAction", id: "copy", label: "Copy link", icon: "link" }] }],
  };
}

// ---------- hc send ----------

// Why nothing was sent: the agent needs you (hc refuses a blocked program), its terminal is gone, or
// what hc said. hc prints its error as JSON ({ "error": { "kind", "message" } }) on stderr.
/** @typedef {"blocked" | "notFound" | "failed"} SendFailureReason */
/** @param {string} output @returns {{ reason: SendFailureReason, message: string }} */
export function readSendFailure(output) {
  let error;
  try {
    error = toRecord(toRecord(JSON.parse(output)).error);
  } catch {
    error = {};
  }
  const message = toText(error.message) || output.trim().split("\n")[0] || "";
  if (error.kind === "blocked") return { reason: "blocked", message };
  if (error.kind === "not_found") return { reason: "notFound", message };
  return { reason: "failed", message };
}
