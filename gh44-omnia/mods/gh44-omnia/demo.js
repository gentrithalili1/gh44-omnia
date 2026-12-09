// Made-up data for README screenshots: a fictional "Orbit" storefront team. Nothing here comes
// from GitHub, Linear or Sentry. Times are relative to now, so ages read the same on every run.
import { MINUTE_MS, HOUR_MS, DAY_MS } from "./time.js";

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

const DEMO_LOGIN = "mara-k";
const DEMO_REPO = "orbit-labs/storefront";
const DEMO_MAIN = "/demo/orbit-labs/storefront";
const DEMO_REPO_ID = `${DEMO_MAIN}/.git`;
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
  id: `${PULL_URL}/${number}`, number, title, url: `${PULL_URL}/${number}`, author, authorAvatarUrl: NO_TEXT, assignees: [author], branch, isDraft, hasConflicts,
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
    id: "9005", shortId: "ACCOUNT-1K", title: "Error: Invariant failed: missing session in ProfileForm", project: "account",
    priority: "high", count: 96, userCount: 58, age: 14 * MINUTE_MS, severity: "high", outcome: "reported", stage: "ai", isNotified: true,
    summary: "ProfileForm renders before the session loads after a login redirect. Wait for the session in the profile route loader.",
  }),
  toDecision({
    id: "9006", shortId: "STOREFRONT-3J", title: "TypeError: Failed to fetch (api/recommendations)", project: "storefront",
    priority: "medium", count: 62, userCount: 40, age: 27 * MINUTE_MS, severity: "medium", outcome: "reported", stage: "ai", isNotified: true,
    summary: "The recommendations call has no retry and fails on flaky mobile networks. Retry once and hide the carousel on failure.",
  }),
  toDecision({
    id: "9002", shortId: "STOREFRONT-3H", title: "ChunkLoadError: Loading chunk 812 failed", project: "storefront",
    priority: "medium", count: 41, userCount: 33, age: 48 * MINUTE_MS, severity: "medium", outcome: "reported", stage: "ai", isNotified: true,
    summary: "Old tabs request a chunk from the previous deploy. Reload once on ChunkLoadError instead of showing the error page.",
  }),
  toDecision({
    id: "9007", shortId: "ACCOUNT-1H", title: "RangeError: Invalid time value in formatInvoiceDate", project: "account",
    priority: "medium", count: 18, userCount: 11, age: 75 * MINUTE_MS, severity: "low", outcome: "reported", stage: "ai", isNotified: true,
    summary: "Invoices without a due date pass null to formatInvoiceDate. Show a dash when the date is missing.",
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

const DEMO_REFUSED = "Demo mode: nothing is saved or run.";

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
  // Demo worktrees and PRs are made up: Clean up skips every worktree (as dirty, so no space closes),
  // removing one is refused in case it is reached anyway, and nudging asks no one.
  isWorktreeDirty: async () => true,
  removeWorktree: async () => ({ status: "failed", reason: "dirty", message: DEMO_REFUSED }),
  nudgeReviewers: async () => ({ status: "error", reason: "failed", detail: DEMO_REFUSED }),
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
  refused: async () => ({ status: "error", reason: "failed", message: DEMO_REFUSED }),
};

// ---------- Overview tab ----------

const DEMO_TICKET = "WEB-412";
const DEMO_PULL_REQUEST = `${PULL_URL}/1284`;
const DEMO_SLACK = "https://orbit.slack.com/archives/C01CHECKOUT/p1796201000000100";

// What the demo agent's transcript tells: your first prompt, and the PR the session opened.
/** @type {import("./context/state.js").AgentTranscript} */
const DEMO_TRANSCRIPT = {
  sessionId: "demo",
  prompts: [
    `Pick up ${DEMO_TICKET}: the promo code is lost after a failed 3DS payment. Context in ${DEMO_SLACK} and the plan in https://linear.app/orbit/document/checkout-retry-plan-3f2a1b9c0d12`,
  ],
  promptTimes: [ago(3 * HOUR_MS)],
  madePullRequests: [DEMO_PULL_REQUEST],
  slackReads: {},
  activity: { lastReply: "The promo code now survives a failed 3DS challenge; the e2e test covers card payments.", tools: ["Edit cart-store.ts", "Bash pnpm test cart"] },
  // What the agent did since the prompt: the header's live line.
  work: {
    prompt: `Pick up ${DEMO_TICKET}: the promo code is lost after a failed 3DS payment`,
    promptAt: Date.now() - 14 * MINUTE_MS,
    events: [
      { title: "Read the checkout store and the 3DS return path", at: Date.now() - 13 * MINUTE_MS, count: 1 },
      { title: "The promo code is cleared when the payment fails", at: Date.now() - 9 * MINUTE_MS, count: 1 },
      { title: "Keep the promo code on retry", at: Date.now() - 6 * MINUTE_MS, count: 1 },
      { title: "Run the cart tests", at: Date.now() - 2 * MINUTE_MS, count: 1 },
    ],
    current: { kind: "tool", name: "Bash", activity: "working", text: "Running tests" },
    lastNote: "Keep the promo code on retry",
    children: [],
  },
};

// The demo ticket and PR as the Overview loads them: the lists' rows.
/** @type {import("./context/state.js").LinkedTicket} */
const DEMO_LINKED_TICKET = { status: "success", issue: ISSUES[0] };

/** @type {import("./context/state.js").LinkedPullRequest} */
const DEMO_LINKED_PULL_REQUEST = { status: "success", pr: PULL_REQUESTS[0], state: "open" };

export const demoContext = {
  // The demo agent works on WEB-412, whatever tab is shown.
  /** @param {import("./context/client.js").FocusedTab | null} focusedTab */
  toFocusedTab: (focusedTab) => (focusedTab ? { ...focusedTab, tabName: "plan", branch: "web-412-keep-promo-code", terminal: focusedTab.terminal ?? "demo" } : null),
  readLinkLabels: () => ({}),
  loadTranscript: async () => DEMO_TRANSCRIPT,
  loadLinkedTicket: async () => DEMO_LINKED_TICKET,
  loadLinkedPullRequest: async () => DEMO_LINKED_PULL_REQUEST,
  // The demo thread, as the Slack read would find it.
  loadSlackCache: async () => ({}),
  /** @returns {Promise<import("./context/state.js").SlackReadEntry>} */
  readSlackThread: async () => ({ status: "success", channel: "#checkout-team", author: "Lena (Product)", text: "PayPal returns may hit the same path, can you check both?" }),
  // No headline until the first run (the panel starts it); then the made-up one, kept for this load.
  /** @type {import("./context/state.js").Headline | null} */
  savedHeadline: null,
  loadHeadline: async () => demoContext.savedHeadline,
  /** @param {{ key: string, inputHash: string }} params */
  headline: ({ key, inputHash }) => {
    demoContext.savedHeadline = {
      key, inputHash, goal: "Keep the promo code through 3DS retries", madeAt: new Date().toISOString(),
    };
    return { status: /** @type {const} */ ("success"), headline: demoContext.savedHeadline };
  },
};
