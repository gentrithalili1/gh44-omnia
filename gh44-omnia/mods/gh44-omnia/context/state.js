// The Context tab's pure part: which ticket the focused agent works on, its quick check turned into
// one context object, the cache rule, the stale hint and the markdown sent to the agent.
// Pure, so tests/ can load it without Herdr.
import { formatElapsed } from "../row-action.js";

// A Linear key: 2 to 6 letters, a dash, a number ("WEB-412"). Tab names and titles write it in
// capitals; branches often in lower case ("gentrit/thu-123-fix").
const TICKET_KEY = "[A-Z]{2,6}-\\d+";
const TICKET_ID = new RegExp(`\\b(${TICKET_KEY})\\b`);
const TICKET_ID_ANY_CASE = new RegExp(`\\b(${TICKET_KEY})\\b`, "gi");
const WHOLE_TICKET_ID = new RegExp(`^${TICKET_KEY}$`);
// A tab the panel started on a PR: "#1284 code-review".
const PULL_REQUEST_TAB = /^#(\d+)\s/;

/** @typedef {{ number: number, branch: string | null, title: string }} PullRequestRef */

// A whole ticket ID as the tab finds it ("WEB-412"): safe as a file name and a CLI argument.
/** @param {string} text */
export const isTicketId = (text) => WHOLE_TICKET_ID.test(text);

// The ID as a whole word, any case: WEB-41 is not in "web-412-cart".
/** @param {{ id: string, text: string }} params */
const isAboutTicket = ({ id, text }) => new RegExp(`(?<![A-Za-z0-9])${id}(?![0-9])`, "i").test(text);

// Any case: the last key, as a branch names the ticket after a version ("bump-react-19-thu-123").
/** @param {{ text: string | null | undefined, isAnyCase?: boolean }} params */
const findId = ({ text, isAnyCase = false }) => {
  if (!text) return null;
  const match = isAnyCase ? [...text.matchAll(TICKET_ID_ANY_CASE)].pop() : TICKET_ID.exec(text);
  return match ? match[1].toUpperCase() : null;
};

/** @param {PullRequestRef | undefined} pr */
const findPullRequestId = (pr) => (pr ? findId({ text: pr.branch, isAnyCase: true }) ?? findId({ text: pr.title }) : null);

// The focused agent's ticket: its tab name, then its space's branch, then the PR its tab or branch
// is about (that PR's branch, then its title). null: no ticket.
/** @param {{ tabName: string | null, branch: string | null, pullRequests?: PullRequestRef[] }} params @returns {string | null} */
export function getContextTicketId({ tabName, branch, pullRequests = [] }) {
  const fromTab = findId({ text: tabName });
  if (fromTab) return fromTab;
  const fromBranch = findId({ text: branch, isAnyCase: true });
  if (fromBranch) return fromBranch;
  const number = tabName ? PULL_REQUEST_TAB.exec(tabName)?.[1] : undefined;
  const pr = (number ? pullRequests.find((p) => String(p.number) === number) : undefined)
    ?? (branch ? pullRequests.find((p) => p.branch === branch) : undefined);
  return findPullRequestId(pr);
}

// ---------- quick check ----------

// A ticket's quick check is fetched again once older than this; switching agents shows the cache.
export const QUICK_CHECK_MS = 5 * 60_000;
// git log's field separator (--format=%H%x1f%s%x1f%cI).
export const FIELD_SEPARATOR = "\u001f";
const NO_AUTHOR = "Someone";
const LINEAR_KEY_MESSAGE = "Add your Linear key in ⚙ › Linear to see the ticket.";

/** @typedef {{ id: string, title: string, url: string, state: string }} TicketLink */
/** @typedef {{ id: string, author: string, body: string, createdAt: string, url: string }} LinearComment */
/** @typedef {{ status: "error", reason: "auth" | "notFound" | "failed", message: string }} SourceError */
/**
 * @typedef {{ status: "success", ticket: { id: string, title: string, state: string, stateType: string, url: string },
 *   comments: LinearComment[], parent: TicketLink | null, related: TicketLink[], attachments: { title: string, url: string }[], count: number }} LinearContext
 */
/** @typedef {{ number: number, title: string, url: string, state: string, isDraft: boolean, branch: string }} GithubPullRequest */
/** @typedef {{ number: number, title: string, url: string, state: string }} GithubIssue */
/** @typedef {{ sha: string, subject: string, date: string }} GitCommit */
/**
 * @typedef {{ status: "success", pullRequests: GithubPullRequest[], issues: GithubIssue[], commits: GitCommit[], branches: string[], count: number }} GithubContext
 */
/**
 * @typedef {{ id: string, title: string | null, state: string | null, url: string | null, linear: LinearContext | SourceError,
 *   github: GithubContext | SourceError, counts: { linear: number | null, github: number | null }, checkedAt: number }} TicketContext
 */

/** @param {unknown} value @returns {Record<string, any>} */
const toRecord = (value) => (value && typeof value === "object" && !Array.isArray(value) ? Object.fromEntries(Object.entries(value)) : {});
/** @param {unknown} value @returns {any[]} */
const toList = (value) => (Array.isArray(value) ? value : []);
/** @param {unknown} value */
const toText = (value) => (typeof value === "string" ? value : "");

/** @param {unknown} node @returns {TicketLink | null} */
const toTicketLink = (node) => {
  const n = toRecord(node);
  return n.identifier ? { id: toText(n.identifier), title: toText(n.title), url: toText(n.url), state: toText(toRecord(n.state).name) } : null;
};

// Linear's answer to the ticket query (client.js), or why there is none.
/** @param {{ status: "success", data: unknown } | { status: "error", reason: string, message?: string }} result @returns {LinearContext | SourceError} */
export function toLinearContext(result) {
  if (result.status === "error") {
    if (result.reason === "auth") return { status: "error", reason: "auth", message: result.message ? `${result.message}. ${LINEAR_KEY_MESSAGE}` : LINEAR_KEY_MESSAGE };
    return { status: "error", reason: "failed", message: result.message || "Linear did not answer" };
  }
  const issue = toRecord(result.data).issue;
  if (!issue || typeof issue !== "object") return { status: "error", reason: "notFound", message: "Linear has no ticket with this ID" };
  const n = toRecord(issue);
  const comments = toList(toRecord(n.comments).nodes).map((c) => ({
    id: toText(c?.id), author: toText(c?.user?.name) || NO_AUTHOR, body: toText(c?.body), createdAt: toText(c?.createdAt), url: toText(c?.url),
  }));
  const related = [
    ...toList(toRecord(n.relations).nodes).map((r) => toTicketLink(r?.relatedIssue)),
    ...toList(toRecord(n.inverseRelations).nodes).map((r) => toTicketLink(r?.issue)),
  ].filter((r) => r !== null);
  const attachments = toList(toRecord(n.attachments).nodes).map((a) => ({ title: toText(a?.title) || toText(a?.url), url: toText(a?.url) })).filter((a) => a.url);
  const parent = toTicketLink(n.parent);
  const state = toRecord(n.state);
  return {
    status: "success",
    ticket: { id: toText(n.identifier), title: toText(n.title), state: toText(state.name), stateType: toText(state.type), url: toText(n.url) },
    comments, parent, related, attachments,
    count: comments.length + related.length + attachments.length + (parent ? 1 : 0),
  };
}

/** @param {string | null} text @returns {unknown[] | null} */
const parseList = (text) => {
  try {
    const value = text === null ? null : JSON.parse(text);
    return Array.isArray(value) ? value : null;
  } catch {
    return null;
  }
};

// gh's PRs and issues found by the ticket ID, git's commits naming it and the remote branches with it.
// pullRequests null: gh failed (not a GitHub repo, not logged in). issues null alone: the repo
// has issues turned off, so it has none.
/** @param {{ id: string, pullRequests: string | null, issues: string | null, commits: string, branches: string }} params @returns {GithubContext | SourceError} */
export function toGithubContext({ id, pullRequests, issues, commits, branches }) {
  const prList = parseList(pullRequests);
  const issueList = parseList(issues) ?? [];
  if (!prList) return { status: "error", reason: "failed", message: "gh could not search this repo. Is it a GitHub repo, and are you logged in to gh?" };
  const prs = prList.map((p) => {
    const r = toRecord(p);
    return { number: Number(r.number), title: toText(r.title), url: toText(r.url), state: toText(r.state), isDraft: r.isDraft === true, branch: toText(r.headRefName) };
  });
  const issueItems = issueList.map((i) => {
    const r = toRecord(i);
    return { number: Number(r.number), title: toText(r.title), url: toText(r.url), state: toText(r.state) };
  });
  // git's --grep matches part of a word too: WEB-41 finds WEB-412's commits.
  const commitItems = commits.split("\n").filter((line) => line.trim()).map((line) => {
    const [sha = "", subject = "", date = ""] = line.split(FIELD_SEPARATOR);
    return { sha, subject, date };
  }).filter((c) => isAboutTicket({ id, text: c.subject }));
  const branchNames = branches.split("\n").map((b) => b.trim()).filter((b) => b && isAboutTicket({ id, text: b }));
  return {
    status: "success", pullRequests: prs, issues: issueItems, commits: commitItems, branches: branchNames,
    count: prs.length + issueItems.length + commitItems.length + branchNames.length,
  };
}

// One quick check: the ticket's header from Linear, and what each source found.
/** @param {{ id: string, linear: LinearContext | SourceError, github: GithubContext | SourceError, checkedAt: number }} params @returns {TicketContext} */
export function toTicketContext({ id, linear, github, checkedAt }) {
  const ticket = linear.status === "success" ? linear.ticket : null;
  return {
    id, title: ticket?.title ?? null, state: ticket?.state ?? null, url: ticket?.url ?? null, linear, github,
    counts: { linear: linear.status === "success" ? linear.count : null, github: github.status === "success" ? github.count : null },
    checkedAt,
  };
}

// A check is kept per ticket and agent folder: the same ticket in another repo finds other PRs.
/** @param {{ id: string, folder: string | null }} params */
export const getQuickCheckKey = ({ id, folder }) => `${id}|${folder ?? ""}`;

// A check runs when its key has none yet, or its check is older than QUICK_CHECK_MS, and none is on its way.
/** @param {{ checks: Record<string, { checkedAt: number }>, key: string, now: number, loading: Set<string> }} params */
export function needsQuickCheck({ checks, key, now, loading }) {
  if (loading.has(key)) return false;
  const check = checks[key];
  return !check || now - check.checkedAt > QUICK_CHECK_MS;
}

const MINUTE_MS = 60_000;

// "2h ago" in its largest whole unit, or "just now" under a minute (and for a missing or future date).
/** @param {{ at: string, now: number }} params */
export function formatAgo({ at, now }) {
  const ms = now - Date.parse(at);
  return Number.isFinite(ms) && ms >= MINUTE_MS ? `${formatElapsed(ms)} ago` : "just now";
}

// ---------- AI gather ----------

/** @typedef {"linear" | "github" | "slack"} SourceKind */
/** @typedef {"decided" | "open" | "risk"} PointKind */
/** @typedef {{ kind: SourceKind, label: string, url: string | null }} SourceRef */
/** @typedef {{ kind: PointKind, text: string, source: SourceRef | null }} GatherPoint */
/** @typedef {{ kind: SourceKind, label: string, url: string }} GatherLink */
/** @typedef {{ summary: string, points: GatherPoint[], nextStep: string, links: GatherLink[] }} GatherBody */
/** @typedef {{ linear: number | null, github: number | null }} SourceCounts */
// A saved gather (hub/context/<ID>.json): the AI's answer, when, and the quick check's counts then.
/** @typedef {GatherBody & { id: string, gatheredAt: string, counts: SourceCounts, costUsd: number | null }} Gather */

/** @type {readonly SourceKind[]} */
export const SOURCE_KINDS = ["linear", "github", "slack"];
/** @type {readonly PointKind[]} */
export const POINT_KINDS = ["decided", "open", "risk"];
/** @type {Record<PointKind, string>} */
export const POINT_HEADINGS = { decided: "Decided", open: "Open", risk: "Risk" };

/** @param {unknown} value @returns {SourceRef | null} */
const readSource = (value) => {
  const s = toRecord(value);
  const kind = SOURCE_KINDS.find((k) => k === s.kind);
  const label = toText(s.label).trim();
  return kind && label ? { kind, label, url: toText(s.url).trim() || null } : null;
};

// The AI's answer, checked field by field: points of an unknown kind or without text, and links
// without a URL, are dropped. null: no summary or no list of points.
/** @param {unknown} value @returns {GatherBody | null} */
export function readGatherBody(value) {
  const v = toRecord(value);
  const summary = toText(v.summary).trim();
  if (!summary || !Array.isArray(v.points)) return null;
  const points = v.points.flatMap((p) => {
    const r = toRecord(p);
    const kind = POINT_KINDS.find((k) => k === r.kind);
    const text = toText(r.text).trim();
    return kind && text ? [{ kind, text, source: readSource(r.source) }] : [];
  });
  const links = toList(v.links).flatMap((l) => {
    const source = readSource(l);
    return source?.url ? [{ kind: source.kind, label: source.label, url: source.url }] : [];
  });
  return { summary, points, nextStep: toText(v.nextStep).trim(), links };
}

/** @param {unknown} value */
const toCount = (value) => (typeof value === "number" && Number.isFinite(value) ? value : null);

// A saved gather, or null when the file is missing or broken.
/** @param {unknown} saved @returns {Gather | null} */
export function readGather(saved) {
  const s = toRecord(saved);
  const body = readGatherBody(s);
  const id = toText(s.id);
  const gatheredAt = toText(s.gatheredAt);
  if (!body || !id || !gatheredAt) return null;
  const counts = toRecord(s.counts);
  return { id, gatheredAt, ...body, counts: { linear: toCount(counts.linear), github: toCount(counts.github) }, costUsd: toCount(s.costUsd) };
}

// One gather at a time, for any ticket: a click while one runs does nothing.
/** @param {{ running: string | null }} params */
export const canStartGather = ({ running }) => running === null;

// ---------- stale hint ----------

// How many Linear and GitHub items the quick check has more than the last gather saw. 0: no hint
// (no gather yet, nothing new, or a source either side could not count). Slack has no free count.
/** @param {{ counts: SourceCounts, gather: { counts: SourceCounts } | null }} params */
export function getNewSinceGather({ counts, gather }) {
  if (!gather) return 0;
  /** @param {number | null} now @param {number | null} then */
  const added = (now, then) => (now === null || then === null ? 0 : Math.max(0, now - then));
  return added(counts.linear, gather.counts.linear) + added(counts.github, gather.counts.github);
}

// ---------- send to agent ----------



/** @param {{ label: string, url: string | null }} link */
const toMarkdownLink = ({ label, url }) => (url ? `[${label}](${url})` : label);

// The quick check's links: the ticket, its parent and related tickets, the PRs and issues.
/** @param {TicketContext} context @returns {{ label: string, url: string }[]} */
const getCheckLinks = (context) => {
  const { linear, github } = context;
  return [
    ...(context.url ? [{ label: context.id, url: context.url }] : []),
    ...(linear.status === "success" ? [...(linear.parent ? [linear.parent] : []), ...linear.related].map((r) => ({ label: r.id, url: r.url })) : []),
    ...(github.status === "success" ? [...github.pullRequests, ...github.issues].map((p) => ({ label: `#${p.number}`, url: p.url })) : []),
  ];
};

// What Send to agent pastes: the ticket, then the gather's summary, points and next step when there
// is one, then every link once.
/** @param {{ context: TicketContext, gather: Gather | null }} params */
export function toAgentMarkdown({ context, gather }) {
  const title = context.title ? `## ${context.id}: ${context.title}` : `## ${context.id}`;
  const links = [...getCheckLinks(context), ...(gather?.links ?? [])].filter((link, i, all) => link.url && all.findIndex((l) => l.url === link.url) === i);
  const summary = gather
    ? [
      "", gather.summary,
      ...POINT_KINDS.flatMap((kind) => {
        const points = gather.points.filter((p) => p.kind === kind);
        return points.length ? ["", `**${POINT_HEADINGS[kind]}**`, ...points.map((p) => `- ${p.text}${p.source ? ` (${toMarkdownLink(p.source)})` : ""}`)] : [];
      }),
      ...(gather.nextStep ? ["", `**Next step:** ${gather.nextStep}`] : []),
    ]
    : [];
  return [title, ...summary, ...(links.length ? ["", "**Links**", ...links.map((link) => `- ${toMarkdownLink(link)}`)] : [])].join("\n");
}
