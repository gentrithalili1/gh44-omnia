// Made-up data for README screenshots: a fictional "Orbit" storefront team. Nothing here comes
// from GitHub, Linear or Sentry. Times are relative to now, so ages read the same on every run.

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;

/** @param {number} ms */
const ago = (ms) => new Date(Date.now() - ms).toISOString();

// Typed empties, so the made-up objects match the real shapes.
/** @type {{ value: string, label: string }[]} */
const NO_TEAMS = [];
/** @type {string | null} */
const NO_TEXT = null;
/** @type {import("./filters.js").ReviewThread[]} */
const NO_THREADS = [];
/** @type {{ shortId: string, title: string } | null} */
const NO_CURRENT = null;
/** @type {{ reason: string, message: string } | null} */
const NO_ERROR = null;

export const DEMO_LOGIN = "mara-k";
export const DEMO_REPO = "orbit-labs/storefront";
const DEMO_MAIN = "/demo/orbit-labs/storefront";
export const DEMO_REPO_ID = `${DEMO_MAIN}/.git`;
const PULL_URL = `https://github.com/${DEMO_REPO}/pull`;
const LINEAR_URL = "https://linear.app/orbit/issue";

// reviewedAge, committedAge: how long ago the reviewers reviewed (half its age by default) and its last
// commit was made (when it was opened by default).
/**
 * @param {{ number: number, title: string, author: string, branch: string, age: number, ci?: string, decision?: string | null,
 *   isDraft?: boolean, hasConflicts?: boolean, labels?: Record<string, string>, reviewers?: string[], requestedUsers?: string[],
 *   additions: number, deletions: number, failingChecks?: string[], threads?: import("./filters.js").ReviewThread[],
 *   reviewedAge?: number, committedAge?: number }} pr
 */
const toPullRequest = ({ number, title, author, branch, age, ci = "passing", decision = null, isDraft = false, hasConflicts = false,
  labels = {}, reviewers = [], requestedUsers = [], additions, deletions, failingChecks = [], threads = NO_THREADS, reviewedAge = age / 2, committedAge = age }) => ({
  id: `${PULL_URL}/${number}`, number, title, url: `${PULL_URL}/${number}`, author, assignees: [author], branch, isDraft, hasConflicts,
  labels: Object.keys(labels), labelColors: labels, ci, failingChecks, requestedUsers, requestedTeams: NO_TEAMS, reviewers, decision,
  reviews: reviewers.map((login) => ({ author: login, state: decision === "APPROVED" ? "APPROVED" : "COMMENTED", submittedAt: ago(reviewedAge) })),
  headCommittedAt: ago(committedAge), additions, deletions, createdAt: ago(age), threads,
});

// A review thread on a demo PR: who commented, in order; the last one wrote its newest comment, `age` ago.
/** @param {{ number: number, authors: string[], isResolved?: boolean, comment: number, age?: number }} params */
const toThread = ({ number, authors, isResolved = false, comment, age = HOUR_MS }) => ({
  isResolved, authors: [...new Set(authors)],
  last: { author: authors[authors.length - 1], isBot: false, url: `${PULL_URL}/${number}#discussion_r${comment}`, createdAt: ago(age) },
});

const PULL_REQUESTS = [
  toPullRequest({
    number: 1284, title: "Checkout: keep the promo code after a failed payment", author: DEMO_LOGIN, branch: "web-412-keep-promo-code",
    age: 3 * HOUR_MS, ci: "failing", failingChecks: ["e2e / checkout"], labels: { checkout: "#d4a72c" }, additions: 142, deletions: 38,
  }),
  toPullRequest({
    number: 1279, title: "Cart drawer: skeleton while prices load", author: DEMO_LOGIN, branch: "web-398-cart-skeleton",
    age: 26 * HOUR_MS, decision: "APPROVED", reviewers: ["jonas-b"], labels: { ui: "#5b8def" }, additions: 87, deletions: 21,
  }),
  toPullRequest({
    number: 1291, title: "Search: debounce suggestions and cancel stale requests", author: "jonas-b", branch: "web-420-search-debounce",
    age: 45 * MINUTE_MS, reviewers: [DEMO_LOGIN], requestedUsers: [DEMO_LOGIN], additions: 64, deletions: 19,
    threads: [toThread({ number: 1291, authors: [DEMO_LOGIN], comment: 5030 })],
  }),
  toPullRequest({
    number: 1286, title: "Footer: lazy-load the payment method icons", author: "jonas-b", branch: "web-417-footer-icons",
    age: 5 * HOUR_MS, reviewers: [DEMO_LOGIN], reviewedAge: 3 * HOUR_MS, committedAge: HOUR_MS, additions: 38, deletions: 9,
    threads: [toThread({ number: 1286, authors: [DEMO_LOGIN, "jonas-b"], isResolved: true, comment: 5020 })],
  }),
  toPullRequest({
    number: 1283, title: "Checkout: validate the postcode as you type", author: "theo-r", branch: "web-410-postcode-validation",
    age: 7 * HOUR_MS, ci: "pending", reviewers: [DEMO_LOGIN], additions: 121, deletions: 33,
    threads: [toThread({ number: 1283, authors: [DEMO_LOGIN, "theo-r"], comment: 5041, age: 25 * MINUTE_MS })],
  }),
  toPullRequest({
    number: 1288, title: "Product page: lazy-load the review gallery", author: "priya-s", branch: "web-415-lazy-gallery",
    age: 2 * HOUR_MS, requestedUsers: [DEMO_LOGIN], labels: { performance: "#2da44e" }, additions: 211, deletions: 96,
  }),
  toPullRequest({
    number: 1281, title: "Cart: show the free shipping threshold in the drawer", author: DEMO_LOGIN, branch: "web-409-free-shipping-threshold",
    age: 9 * HOUR_MS, reviewers: ["priya-s"], additions: 73, deletions: 12,
    threads: [toThread({ number: 1281, authors: ["priya-s"], comment: 5011 }), toThread({ number: 1281, authors: [DEMO_LOGIN, "priya-s"], comment: 5014 })],
  }),
  toPullRequest({
    number: 1276, title: "Account: move saved addresses to TanStack Query", author: DEMO_LOGIN, branch: "web-389-addresses-query",
    age: 2 * DAY_MS, ci: "pending", requestedUsers: ["priya-s"], additions: 318, deletions: 274,
  }),
  toPullRequest({
    number: 1293, title: "Wishlist: share a list by link", author: "theo-r", branch: "web-424-share-wishlist",
    age: 20 * MINUTE_MS, isDraft: true, additions: 56, deletions: 4,
  }),
];

/**
 * @param {{ number: number, title: string, branch: string, state: string, stateType: string, priority: number, age: number,
 *   project?: string | null, labels?: Record<string, string>, prNumber?: number }} issue
 */
const toIssue = ({ number, title, branch, state, stateType, priority, age, project = null, labels = {}, prNumber }) => ({
  id: `web-${number}`, identifier: `WEB-${number}`, title, url: `${LINEAR_URL}/WEB-${number}`, branch, priority,
  createdAt: ago(age * 3), updatedAt: ago(age), state, stateType, team: "WEB", teamId: "team-web", project,
  assignee: "Mara K", labels: Object.keys(labels), labelColors: labels,
  prUrl: prNumber ? `${PULL_URL}/${prNumber}` : null, isMyPullRequest: Boolean(prNumber),
});

const ISSUES = [
  toIssue({
    number: 412, title: "Checkout: keep the promo code after a failed payment", branch: "web-412-keep-promo-code", state: "In Progress",
    stateType: "started", priority: 1, age: 2 * HOUR_MS, project: "Checkout v2", labels: { Bug: "#eb5757" }, prNumber: 1284,
  }),
  toIssue({
    number: 398, title: "Cart drawer: show a skeleton while prices load", branch: "web-398-cart-skeleton", state: "In Review",
    stateType: "started", priority: 3, age: 20 * HOUR_MS, project: "Checkout v2", labels: { Improvement: "#4ea7fc" }, prNumber: 1279,
  }),
  toIssue({
    number: 427, title: "Order history: filter by status and date", branch: "web-427-order-history-filters", state: "Todo",
    stateType: "unstarted", priority: 2, age: 5 * HOUR_MS, project: "Account", labels: { Feature: "#bb87fc" },
  }),
  toIssue({
    number: 431, title: "Product page: size guide opens behind the sticky header", branch: "web-431-size-guide-z-index", state: "Todo",
    stateType: "unstarted", priority: 1, age: 40 * MINUTE_MS, labels: { Bug: "#eb5757" },
  }),
  toIssue({
    number: 433, title: "Newsletter banner: respect the dismissed state across tabs", branch: "web-433-newsletter-dismiss", state: "Backlog",
    stateType: "backlog", priority: 4, age: 3 * DAY_MS, labels: { Improvement: "#4ea7fc" },
  }),
];

const WORKTREES = [
  { path: `${DEMO_MAIN}/.worktrees/web-412-keep-promo-code`, branch: "web-412-keep-promo-code", head: "a1", isLocked: false },
  { path: `${DEMO_MAIN}/.worktrees/web-405-free-shipping-bar`, branch: "web-405-free-shipping-bar", head: "b2", isLocked: false },
  { path: `${DEMO_MAIN}/.worktrees/web-401-gift-card-balance`, branch: "web-401-gift-card-balance", head: "c3", isLocked: false },
];
const MERGED_WORKTREES = [
  { ...WORKTREES[1], pr: 1268, prUrl: `${PULL_URL}/1268` },
  { ...WORKTREES[2], pr: 1262, prUrl: `${PULL_URL}/1262` },
];

// Agents on rows, as findAgentFor returns them; `since` stands in for the tab's times.
const AGENTS = [
  { label: "WEB-412", branch: "web-412-keep-promo-code", status: "working", tab_name: "WEB-412 implement", since: 12 * MINUTE_MS },
  { label: "#1291", status: "blocked", tab_name: "#1291 code-review", since: 4 * MINUTE_MS },
  { label: "WEB-398", status: "done", tab_name: "WEB-398 address-review", since: 0 },
  { label: "WEB-427", branch: "web-427-order-history-filters", status: "working", tab_name: "WEB-427 implement", since: 6 * MINUTE_MS },
].map((a, i) => ({ ...a, space: "demo-space", tab: `demo-tab-${i}`, seq: i, since: a.status === "done" ? null : Date.now() - a.since }));

/** @param {{ label: string, branch?: string | null }} params */
export const findDemoAgent = ({ label, branch }) => AGENTS.find((a) => a.label === label || (branch && a.branch === branch)) ?? null;

const SENTRY_URL = "https://orbit.sentry.io/issues";

/**
 * @param {{ id: string, shortId: string, title: string, project: string, priority: string, count: number, userCount: number,
 *   age: number, severity: string | null, outcome: string, stage: string, summary: string, isNotified?: boolean, trigger?: string }} d
 */
const toDecision = ({ id, shortId, title, project, priority, count, userCount, age, severity, outcome, stage, summary, isNotified = false, trigger = "new" }) => ({
  issueId: id, shortId, title, project, url: `${SENTRY_URL}/${id}/`, kind: "ongoing", priority, count, userCount,
  lastSeen: ago(age), decidedAt: ago(age), trigger, severity, matchedRule: NO_TEXT, sessionId: NO_TEXT, reportPath: NO_TEXT, cwd: NO_TEXT,
  costUsd: outcome === "reported" ? 0.18 : null, isNotified, stage, outcome, summary,
});

const DECISIONS = [
  toDecision({
    id: "9001", shortId: "STOREFRONT-3K", title: "TypeError: Cannot read properties of undefined (reading 'currency')", project: "storefront",
    priority: "high", count: 214, userCount: 87, age: 6 * MINUTE_MS, severity: "high", outcome: "reported", stage: "ai", isNotified: true,
    summary: "Checkout summary crashes when a cart line has no price yet: 214 events, 87 users since v12.4.0. Guard the price in CartSummary.",
  }),
  toDecision({
    id: "9002", shortId: "STOREFRONT-3H", title: "ChunkLoadError: Loading chunk 812 failed", project: "storefront",
    priority: "medium", count: 41, userCount: 33, age: 48 * MINUTE_MS, severity: "medium", outcome: "reported", stage: "ai", isNotified: true,
    summary: "Old tabs request a chunk from the previous deploy. Reload once on ChunkLoadError instead of showing the error page.",
  }),
  toDecision({
    id: "9003", shortId: "ACCOUNT-1F", title: "ApolloError: Response not successful: 502", project: "account",
    priority: "medium", count: 3, userCount: 2, age: 2 * HOUR_MS, severity: null, outcome: "held", stage: "impact",
    summary: "Waiting for impact: 3 events, 2 users",
  }),
  toDecision({
    id: "9004", shortId: "STOREFRONT-3D", title: "ResizeObserver loop completed with undelivered notifications", project: "storefront",
    priority: "low", count: 1290, userCount: 640, age: 3 * HOUR_MS, severity: null, outcome: "ignored", stage: "priority",
    summary: "Sentry priority low; the AI looks at high, medium",
  }),
];

/**
 * @param {{ number: number, title: string, role: "author" | "reviewer", situation: string, age: number, sinceAge: number,
 *   events: { kind: import("./brain/service/watch.mjs").EventKind, author: string, text?: string }[],
 *   urgency: "now" | "today", skill: string | null, reason: string }} a
 * @returns {import("./brain/service/watch.mjs").Alert}
 */
const toBrainAlert = ({ number, title, role, situation, age, sinceAge, events, urgency, skill, reason }) => ({
  kind: "pullRequest", id: `${PULL_URL}/${number}`, ref: `#${number}`, number, title, url: `${PULL_URL}/${number}`, repo: DEMO_REPO, role, situation,
  version: `demo-${number}`, since: ago(sinceAge), changedAt: ago(age), notifiedAt: NO_TEXT,
  events: events.map((e) => ({ kind: e.kind, author: e.author, at: ago(age), text: e.text ?? NO_TEXT, checkedAt: ago(age) })),
  verdict: { needsYou: true, urgency, skill, reason, source: "model", skillSource: "model" },
});

// What the Brain watcher found: made up like the PRs above.
const BRAIN_ALERTS = [
  toBrainAlert({
    number: 1291, title: "Search: debounce suggestions and cancel stale requests", role: "reviewer", situation: "othersReplied", age: 6 * MINUTE_MS, sinceAge: 40 * MINUTE_MS,
    events: [{ kind: "newComment", author: "jonas-b", text: "useDeferredValue drops the stale results we need. Keeping the AbortController, ok?" }],
    urgency: "now", skill: "gh44-code-review", reason: "Jonas pushed back on your debounce comment",
  }),
  toBrainAlert({
    number: 1279, title: "Cart drawer: skeleton while prices load", role: "author", situation: "myApproved", age: 25 * MINUTE_MS, sinceAge: 3 * HOUR_MS,
    events: [{ kind: "approved", author: "jonas-b" }], urgency: "today", skill: NO_TEXT, reason: "Approved by Jonas, ready to merge",
  }),
  toBrainAlert({
    number: 1288, title: "Product page: lazy-load the review gallery", role: "reviewer", situation: "othersPullRequest", age: 50 * MINUTE_MS, sinceAge: 2 * HOUR_MS,
    events: [{ kind: "reviewRequested", author: "priya-s" }], urgency: "today", skill: "gh44-code-review", reason: "Priya asked for your review",
  }),
  {
    kind: "issue", id: ISSUES[0].id, ref: ISSUES[0].identifier, number: 412, title: ISSUES[0].title, url: ISSUES[0].url, repo: "WEB", role: "assignee",
    situation: "inProgressWithPullRequest", version: "demo-412", since: ago(2 * HOUR_MS), changedAt: ago(15 * MINUTE_MS), notifiedAt: NO_TEXT,
    events: [{ kind: "newComment", author: "Jonas B", at: ago(15 * MINUTE_MS), text: "Does this cover Apple Pay too?", checkedAt: ago(15 * MINUTE_MS) }],
    verdict: { needsYou: true, urgency: "today", skill: "gh44-implement", reason: "Jonas asks whether Apple Pay is covered", source: "model", skillSource: "model" },
  },
];

// The model's skills for some rows, as the watcher's picks.json holds them.
/** @param {{ url: string, skill: string, reason: string, updatedAt?: string | null }} params */
const toDemoPick = ({ url, skill, reason, updatedAt = null }) => [url, { skill, reason, updatedAt }];
const BRAIN_PICKS = Object.fromEntries([
  toDemoPick({ url: `${PULL_URL}/1276`, skill: "ask", reason: "Only a question" }),
  toDemoPick({ url: ISSUES[3].url, skill: "gh44-implement", reason: "Clear repro steps, small scope", updatedAt: ISSUES[3].updatedAt }),
  toDemoPick({ url: ISSUES[4].url, skill: "gh44-clarify", reason: "No acceptance criteria yet", updatedAt: ISSUES[4].updatedAt }),
]);

const SLACK_URL = "https://orbit.slack.com/archives";
/** @param {number} number @returns {import("./brain/service/watch-slack.mjs").SlackLink} */
const toPullRequestLink = (number) => {
  const pr = PULL_REQUESTS.find((p) => p.number === number);
  return { kind: "pullRequest", url: `${PULL_URL}/${number}`, ref: `#${number}`, repo: DEMO_REPO, situation: pr?.author === DEMO_LOGIN ? "myApproved" : "othersPullRequest" };
};
/** @param {{ number: number, situation: string }} params @returns {import("./brain/service/watch-slack.mjs").SlackLink} */
const toIssueLink = ({ number, situation }) => ({ kind: "issue", url: `${LINEAR_URL}/WEB-${number}`, ref: `WEB-${number}`, repo: "WEB", situation });

/**
 * @param {{ channel: string, channelName: string, author: string, isBot?: boolean, isDm?: boolean, why: "mention" | "dm" | "linked", age: number,
 *   text: string, context?: string[], links?: import("./brain/service/watch-slack.mjs").SlackLink[],
 *   verdict: Omit<import("./brain/service/slack-verdict.mjs").SlackVerdict, "source"> }} m
 * @returns {import("./brain/service/watch-slack.mjs").SlackItem}
 */
const toSlackItem = ({ channel, channelName, author, isBot = false, isDm = false, why, age, text, context = [], links = [], verdict }) => {
  const ts = ((Date.now() - age) / 1000).toFixed(6);
  return {
    id: `${channel}:${ts}`, version: `${channel}:${ts}:`, channel, channelName, isDm, ts, threadTs: ts, author, authorId: isBot ? NO_TEXT : author, isBot, text,
    context, permalink: `${SLACK_URL}/${channel}/p${ts.replace(".", "")}`, why, links, at: ago(age), changedAt: ago(age), verdict: { ...verdict, source: "model" }, notifiedAt: NO_TEXT,
  };
};

// What the Brain watcher kept from Slack: made up like the PRs above.
const SLACK_ITEMS = [
  toSlackItem({
    channel: "C01", channelName: "deploys", author: "deploy-bot", isBot: true, why: "linked", age: 8 * MINUTE_MS, links: [toPullRequestLink(1279)],
    text: "Staging deploy failed: storefront@web-398-cart-skeleton (#1279). e2e / cart-drawer timed out after 3 retries.",
    verdict: { intent: "problem", needsYou: true, urgency: "now", action: "gh44-debug", reason: "Staging deploy with #1279 failed", knowledge: "The staging deploy of #1279 failed on the e2e cart-drawer test." },
  }),
  toSlackItem({
    channel: "C02", channelName: "team-web", author: "mara-l", why: "linked", age: 35 * MINUTE_MS, links: [toIssueLink({ number: 427, situation: "todo" })],
    context: ["For WEB-427, do we keep the filters in local state or in the URL?"],
    text: "Decided with design: filters go in the URL, so a filtered order history can be shared.",
    verdict: { intent: "decided", needsYou: false, urgency: "none", action: "tellAgent", reason: "Filters for WEB-427 go in the URL", knowledge: "Order history filters live in the URL, so a filtered view can be shared." },
  }),
  toSlackItem({
    channel: "C02", channelName: "team-web", author: "anna-k", why: "mention", age: 50 * MINUTE_MS, links: [toPullRequestLink(1288)],
    text: "@mara-k could you review #1288 today? The gallery change blocks the product page release.",
    verdict: { intent: "asksYou", needsYou: true, urgency: "today", action: "gh44-code-review", reason: "Anna asks you to review #1288", knowledge: NO_TEXT },
  }),
  toSlackItem({
    channel: "C03", channelName: "release", author: "anna-k", why: "mention", age: 70 * MINUTE_MS,
    text: "@mara-k is the deploy freeze still on Thursday? Marketing wants the banner live Friday.",
    verdict: { intent: "asksYou", needsYou: true, urgency: "today", action: "reply", reason: "Asks if the freeze is still Thursday", knowledge: NO_TEXT },
  }),
  toSlackItem({
    channel: "C04", channelName: "bugs", author: "sam-t", why: "mention", age: 2 * HOUR_MS,
    text: "@mara-k checkout shows VAT twice for Austrian addresses since this morning, can you take a look?",
    verdict: { intent: "problem", needsYou: true, urgency: "today", action: "gh44-debug", reason: "Checkout shows VAT twice for Austria", knowledge: NO_TEXT },
  }),
  toSlackItem({
    channel: "C02", channelName: "team-web", author: "mara-l", why: "linked", age: 3 * HOUR_MS, links: [toIssueLink({ number: 398, situation: "reviewMine" })],
    text: "For WEB-398 we keep the spinner on the checkout button and only skeleton the price rows.",
    verdict: { intent: "decided", needsYou: false, urgency: "none", action: "gh44-clarify", reason: "Spinner stays for WEB-398", knowledge: "The checkout button keeps its spinner; only the price rows get a skeleton." },
  }),
];

// The facts the decisions above added, per item, as knowledge.json holds them.
const SLACK_KNOWLEDGE = Object.fromEntries(SLACK_ITEMS.flatMap((item) => (item.verdict?.knowledge ? item.links.map((link) => [link.url, [{
  fact: item.verdict?.knowledge ?? "", author: item.author, channel: item.channelName, permalink: item.permalink, at: item.at,
}]]) : [])));

/** @param {number} ms */
const later = (ms) => new Date(Math.floor((Date.now() + ms) / MINUTE_MS) * MINUTE_MS).toISOString();
// Tomorrow at a local hour.
/** @param {number} hour */
const tomorrowAt = (hour) => {
  const date = new Date();
  date.setDate(date.getDate() + 1);
  date.setHours(hour, 0, 0, 0);
  return date.toISOString();
};

/**
 * @param {{ id: string, title: string, start: string, minutes: number, attendees: number, day?: "today" | "tomorrow", description?: string,
 *   links?: import("./brain/service/watch-slack.mjs").SlackLink[], joinUrl?: string | null, notesUrl?: string | null,
 *   action: import("./brain/service/watch-calendar.mjs").CalendarAction, why?: string | null }} e
 * @returns {import("./brain/service/watch-calendar.mjs").CalendarEvent}
 */
const toCalendarEvent = ({ id, title, start, minutes, attendees, day = "today", description = "", links = [], joinUrl = NO_TEXT, notesUrl = NO_TEXT, action, why = NO_TEXT }) => ({
  id: `${id}@${start}`, uid: id, version: `${id}:0:demo`, title, description, location: "", url: NO_TEXT, start,
  end: new Date(Date.parse(start) + minutes * MINUTE_MS).toISOString(), isAllDay: false, attendeeCount: attendees, hasOtherAttendees: attendees > 1,
  organizer: "Mara K", isFree: false, day, joinUrl, notesUrl, links,
  standupSince: action.kind === "standup" ? ago(DAY_MS) : NO_TEXT, action, why, actionSource: "rule",
});

const REFINE_LINKS = [toIssueLink({ number: 431, situation: "todo" }), toIssueLink({ number: 433, situation: "backlog" })];
// The calendar the Brain watcher read: made up like the PRs above.
const CALENDAR_EVENTS = [
  toCalendarEvent({
    id: "standup", title: "Daily standup", start: later(14 * MINUTE_MS), minutes: 15, attendees: 7, joinUrl: "https://meet.google.com/orb-dail-y01",
    action: { kind: "standup" }, why: "Write your standup from what changed",
  }),
  toCalendarEvent({
    id: "refinement", title: "Refinement", start: later(4 * HOUR_MS + 14 * MINUTE_MS), minutes: 60, attendees: 6, description: "Agenda: WEB-431, WEB-433",
    links: REFINE_LINKS, action: { kind: "skill", skill: "gh44-clarify", link: REFINE_LINKS[0] }, why: "Has WEB-431, WEB-433",
  }),
  toCalendarEvent({
    id: "one-on-one", title: "1:1 Mara / Jonas", start: later(5 * HOUR_MS + 44 * MINUTE_MS), minutes: 30, attendees: 2,
    notesUrl: "https://docs.google.com/document/d/orbit-1on1", joinUrl: "https://meet.google.com/orb-1on1-mj",
    action: { kind: "open", url: "https://docs.google.com/document/d/orbit-1on1", target: "notes" }, why: "Notes in the invite",
  }),
  toCalendarEvent({
    id: "sprint-review", title: "Sprint review", start: tomorrowAt(11), minutes: 60, attendees: 14, day: "tomorrow",
    joinUrl: "https://meet.google.com/orb-revw-49", action: { kind: "prep" }, why: "Bring the checkout demo",
  }),
];
const FOCUS_START = later(6 * HOUR_MS + 14 * MINUTE_MS);
const CALENDAR_FREE = [{
  id: `free@${FOCUS_START}`, start: FOCUS_START, end: new Date(Date.parse(FOCUS_START) + 2 * HOUR_MS).toISOString(),
  link: toIssueLink({ number: 427, situation: "todo" }), title: ISSUES[2].title, skill: "gh44-implement", why: "Fits WEB-427: planned, high priority",
}];

export const demo = {
  loadRepoId: async () => DEMO_REPO_ID,
  loadRepoName: async () => DEMO_REPO,
  loadRepoLabels: async () => ["checkout", "ui", "performance", "dependencies"],
  loadRepoUsers: async () => [
    { login: DEMO_LOGIN, name: "Mara K" }, { login: "jonas-b", name: "Jonas B" }, { login: "priya-s", name: "Priya S" }, { login: "theo-r", name: "Theo R" },
  ],
  loadOrgTeams: async () => [{ value: "orbit-labs/web", label: "web", isMine: true }, { value: "orbit-labs/platform", label: "platform", isMine: false }],
  loadGithubLogin: async () => DEMO_LOGIN,
  loadWorktrees: async () => WORKTREES,
  loadMergedWorktrees: async () => MERGED_WORKTREES,
  loadPullRequests: async () => ({ status: "success", items: PULL_REQUESTS, total: PULL_REQUESTS.length, cursor: NO_TEXT, hasMore: false }),
  loadIssues: async () => ({ status: "success", items: ISSUES, isCapped: false }),
  loadLinearMeta: async () => ({
    status: "success",
    teams: [{ value: "team-web", label: "Web (WEB)" }],
    projects: [{ id: "p-checkout", name: "Checkout v2", teamIds: ["team-web"] }, { id: "p-account", name: "Account", teamIds: ["team-web"] }],
  }),
  loadDecisions: async () => DECISIONS,
  loadServiceStatus: async () => ({
    isRunning: true, startedAt: ago(5 * HOUR_MS), lastPollAt: ago(20_000), nextPollAt: new Date(Date.now() + 40_000).toISOString(),
    alertCount: 2, current: NO_CURRENT, lastError: NO_ERROR,
  }),
  hasTrackerToken: async () => true,
  loadBrainAlerts: async () => ({ checkedAt: ago(2 * MINUTE_MS), alerts: BRAIN_ALERTS }),
  loadBrainPicks: async () => BRAIN_PICKS,
  hasSlackSource: async () => true,
  loadSlackItems: async () => ({ checkedAt: ago(2 * MINUTE_MS), lastError: NO_TEXT, items: Object.fromEntries(SLACK_ITEMS.map((item) => [item.id, item])) }),
  loadKnowledge: async () => SLACK_KNOWLEDGE,
  hasCalendarUrl: async () => true,
  loadAgentRuns: async () => AGENTS.map((a) => ({
    id: a.tab, name: a.tab_name, ref: a.label, startedAt: ago(3 * HOUR_MS), endedAt: a.status === "done" ? ago(HOUR_MS) : NO_TEXT,
    status: a.status === "done" ? /** @type {const} */ ("done") : /** @type {const} */ ("working"),
  })),
  loadCalendar: async () => ({ checkedAt: ago(2 * MINUTE_MS), lastError: NO_TEXT, name: "Mara K", events: CALENDAR_EVENTS, freeBlocks: CALENDAR_FREE }),
  loadBrainStatus: async () => ({
    isRunning: true, startedAt: ago(5 * HOUR_MS), lastCheckAt: ago(2 * MINUTE_MS), nextCheckAt: new Date(Date.now() + MINUTE_MS).toISOString(), lastError: NO_ERROR,
  }),
};

const DEMO_ORG = { slug: "orbit", name: "Orbit", apiUrl: "https://sentry.io" };
const DEMO_PROJECTS = [{ id: "1", slug: "storefront" }, { id: "2", slug: "account" }, { id: "3", slug: "admin" }];
const DEMO_FOLDER = "~/code/storefront";

// On-call settings for the demo: the real ones with a made-up org, projects, checkout and repo profile.
/** @param {Record<string, any>} config */
export const toDemoOncallConfig = (config) => ({
  ...config,
  isOn: true,
  org: DEMO_ORG,
  projects: DEMO_PROJECTS,
  projectsByOrg: { [DEMO_ORG.slug]: DEMO_PROJECTS },
  codeFolder: DEMO_FOLDER,
  domain: "Storefront and account pages: checkout, cart, product, search.",
  nudgeRules: [{ id: "nudge-checkout", text: "Anything that breaks checkout or payment", isOn: true }],
  repoProfile: {
    folder: DEMO_FOLDER,
    scannedAt: ago(DAY_MS),
    costUsd: 0.03,
    summary: "## Apps and areas\n- `apps/storefront`: product, cart and checkout pages. `@orbit-labs/web`.\n- `apps/account`: sign-in, orders, addresses. `@orbit-labs/web`.\n- `packages/ui`: shared components. `@orbit-labs/design`.",
    codeowners: "* @orbit-labs/web\n/packages/ui/ @orbit-labs/design",
    noiseRules: { ignoreErrors: ["/ResizeObserver loop/"] },
    setupFiles: ["apps/storefront/src/sentry.ts", "apps/account/src/sentry.ts"],
  },
});

// Settings while in demo mode: who the keys belong to, and writes that do nothing.
export const demoSettings = {
  loadLinearViewer: async () => ({ status: "success", name: "Mara K" }),
  loadTrackerAccount: async () => ({ status: "success", user: "Mara K", orgs: [DEMO_ORG] }),
  loadTrackerProjects: async () => ({ status: "success", projects: DEMO_PROJECTS }),
  loadSlackAccount: async () => ({ status: "success", user: DEMO_LOGIN, team: "Orbit" }),
  loadSlackChannels: async () => ({ status: "success", channels: [{ id: "C01", name: "deploys" }, { id: "C02", name: "team-web" }, { id: "C03", name: "release" }, { id: "C04", name: "bugs" }] }),
  loadCalendarInfo: async () => ({ status: "success", name: "Mara K", eventCount: 42 }),
  refused: async () => ({ status: "error", reason: "failed", message: "Demo mode: nothing is saved or run." }),
};
