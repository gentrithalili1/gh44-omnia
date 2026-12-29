// Pure, so tests/ can load it.
// Demo mode's GitHub: sample PRs for every group, in the shape
// lib/omnia/github.js reads. People, repos and PRs are invented. The filters GitHub's search runs on
// the real list run here instead.
import { HOUR_MS } from "../lib/omnia/time.js";
import { PALETTE } from "./tokens.js";
import { NO_ASSIGNEE, SMALLEST_SORT, isTextMatch } from "./githubFilters.js";

/** @typedef {import("./githubTypes.js").GithubPr} GithubPr */
/** @typedef {import("./githubNews.js").GithubNewsKind} GithubNewsKind */

const OWNER = "orbit-labs";
export const DEMO_LOGIN = "mara-k";
const TEAM = { value: `${OWNER}/frontend-web`, label: "frontend-web", isMine: true };
export const DEMO_TEAMS = [TEAM, { value: `${OWNER}/design-system`, label: "design-system", isMine: false }, { value: `${OWNER}/growth`, label: "growth", isMine: false }];
export const DEMO_GITHUB_REPOS = ["storefront", "design-tokens", "payments-api"].map((name) => ({ repo: `${OWNER}/${name}`, name, main: `/demo/${name}`, machine: null, at: null, spaces: [] }));
// Which of them the agents of a demo space (model/demoData.js) work in; brain's have none on GitHub.
/** @type {Record<string, string>} */
export const DEMO_SPACE_REPOS = { omnia: `${OWNER}/storefront`, mods: `${OWNER}/storefront`, theme: `${OWNER}/design-tokens` };
export const DEMO_SKILLS = ["gh44-address-review", "gh44-code-review", "gh44-debug", "gh44-resolve-conflicts", "gh44-verify", "review-pr", "security-review"].map((name) => ({ name, description: "" }));
// By repo, as githubSets.js keeps them.
/** @type {Record<string, import("../lib/omnia/saved-filters.js").FilterSet[]>} */
export const DEMO_SAVED_SETS = {
  [`${OWNER}/storefront`]: [{ id: "demo-team-reviews", name: "Team reviews", filters: { scope: "review", teams: [TEAM.value], labels: ["ready-for-review"] } }],
};
// Demo agents (model/demo.js) at work on a sample PR, by PR number.
export const DEMO_PR_AGENTS = { 1284: "t71" };

const C = PALETTE.dark;
/** @type {Record<string, string>} */
const LABEL_COLORS = {
  refactor: C.lavender, cart: C.sky, checkout: C.ochre, "ready-for-review": C.sage, bug: C.red, "promo-codes": C.rose, payments: C.seafoam, search: C.skySolid, performance: C.clay,
  wishlist: C.roseSolid, tokens: C.lavenderSolid,
};

/**
 * @typedef {{ number: number, title: string, author: string, hours: number, size: [number, number], branch: string, repo?: string, labels?: string[],
 *   users?: string[], teams?: string[], ci?: GithubPr["ci"], failing?: string, isDraft?: boolean, hasConflicts?: boolean, decision?: string,
 *   reviews?: { author: string, state: string, hours: number }[], threads?: { authors: string[], count?: number, hours?: number }[], commitHours?: number,
 *   news?: { kind: GithubNewsKind, by: string, hours: number, team?: string } }} Sample
 */
/** @type {Sample[]} */
const SAMPLES = [
  { number: 1277, title: "Checkout: split the address form", author: DEMO_LOGIN, hours: 96, size: [611, 240], branch: "refactor/address-form", hasConflicts: true, labels: ["refactor"],
    news: { kind: "commented", by: "ines-m", hours: 0.4 } },
  {
    number: 1281, title: "Cart: show the free shipping bar", author: DEMO_LOGIN, hours: 72, size: [214, 38], branch: "feat/free-shipping-bar", labels: ["cart"],
    decision: "CHANGES_REQUESTED", reviews: [{ author: "jonas-b", state: "CHANGES_REQUESTED", hours: 1 }], threads: [{ authors: ["jonas-b"], count: 3 }],
    news: { kind: "changesRequested", by: "jonas-b", hours: 1 },
  },
  {
    number: 1279, title: "Cart drawer: skeleton while prices load", author: DEMO_LOGIN, hours: 26, size: [61, 12], branch: "feat/cart-skeleton", labels: ["cart", "ready-for-review"],
    decision: "APPROVED", reviews: [{ author: "priya-s", state: "APPROVED", hours: 3 }], news: { kind: "approved", by: "priya-s", hours: 3 },
  },
  {
    number: 1283, title: "Checkout: validate the postcode as you type", author: "theo-r", hours: 50, size: [97, 20], branch: "feat/postcode-check", labels: ["checkout"],
    decision: "CHANGES_REQUESTED", reviews: [{ author: DEMO_LOGIN, state: "CHANGES_REQUESTED", hours: 40 }], threads: [{ authors: [DEMO_LOGIN, "theo-r"], hours: 27 }],
    news: { kind: "replied", by: "theo-r", hours: 27 },
  },
  {
    number: 1287, title: "Payments: log declined cards", author: "theo-r", hours: 7, size: [52, 3], branch: "chore/decline-log", labels: ["payments"],
    reviews: [{ author: DEMO_LOGIN, state: "COMMENTED", hours: 5 }], commitHours: 1,
  },
  {
    number: 1291, title: "Search: debounce suggestions", author: "jonas-b", hours: 2, size: [33, 9], branch: "fix/search-debounce", labels: ["search", "ready-for-review"],
    users: [DEMO_LOGIN], reviews: [{ author: DEMO_LOGIN, state: "COMMENTED", hours: 1.9 }], news: { kind: "askedAgain", by: "jonas-b", hours: 1.5 },
  },
  { number: 1288, title: "Product page: lazy-load the gallery", author: "priya-s", hours: 3, size: [120, 44], branch: "perf/gallery-lazy", labels: ["performance", "ready-for-review"], users: [DEMO_LOGIN], ci: "pending",
    news: { kind: "asked", by: "priya-s", hours: 2.8 } },
  { number: 1284, title: "Checkout: keep the promo code on refresh", author: DEMO_LOGIN, hours: 25, size: [44, 6], branch: "fix/promo-refresh", labels: ["checkout", "bug", "ready-for-review", "promo-codes"], ci: "failing", failing: "e2e / checkout" },
  { number: 1276, title: "Account: move saved addresses", author: DEMO_LOGIN, hours: 98, size: [310, 285], branch: "refactor/addresses", labels: ["refactor"], users: ["theo-r"] },
  { number: 1290, title: "Header: smaller logo on phones", author: DEMO_LOGIN, hours: 1, size: [8, 8], branch: "fix/header-logo", labels: ["bug"], ci: "pending" },
  { number: 1269, title: "Wishlist: share a list by link", author: DEMO_LOGIN, hours: 144, size: [402, 17], branch: "feat/wishlist-share", labels: ["wishlist"], isDraft: true },
  { number: 1272, title: "Payments: retry a failed card once", author: "jonas-b", hours: 49, size: [156, 31], branch: "feat/card-retry", labels: ["payments", "ready-for-review"], teams: ["frontend-web"],
    news: { kind: "asked", by: "jonas-b", hours: 48, team: "frontend-web" } },
  { number: 1286, title: "Footer: lazy-load the payment icons", author: "ines-m", hours: 5, size: [38, 9], branch: "perf/footer-icons", labels: ["performance", "ready-for-review"], teams: ["frontend-web"],
    news: { kind: "asked", by: "ines-m", hours: 4.5, team: "frontend-web" } },
  { number: 1289, title: "Tokens: rename the spacing scale", author: "priya-s", hours: 1, size: [88, 88], branch: "chore/spacing-names", labels: ["refactor"], teams: ["design-system"], ci: "failing", failing: "lint" },
  { number: 1264, title: "Search: index product variants", author: "ines-m", hours: 190, size: [720, 94], branch: "feat/variant-index", labels: ["search"], ci: "failing", failing: "unit / search" },
  {
    number: 412, title: "Color tokens: add the sage scale", author: DEMO_LOGIN, hours: 30, size: [74, 10], branch: "feat/sage-scale", labels: ["tokens"], repo: "design-tokens",
    decision: "APPROVED", reviews: [{ author: "priya-s", state: "APPROVED", hours: 4 }],
  },
  { number: 415, title: "Export tokens for Figma", author: "priya-s", hours: 4, size: [180, 22], branch: "feat/figma-export", labels: ["tokens", "ready-for-review"], repo: "design-tokens", users: [DEMO_LOGIN] },
];

/** @param {{ sample: Sample, now: number }} params @returns {GithubPr} */
const toPr = ({ sample: s, now }) => {
  const url = `https://github.com/${OWNER}/${s.repo ?? "storefront"}/pull/${s.number}`;
  /** @param {number} hours */
  const at = (hours) => new Date(now - hours * HOUR_MS).toISOString();
  return {
    id: url, number: s.number, title: s.title, url, author: s.author, authorAvatarUrl: null, assignees: s.author === DEMO_LOGIN ? [DEMO_LOGIN] : [],
    branch: s.branch, isFork: false, isDraft: s.isDraft === true, hasConflicts: s.hasConflicts === true, labels: s.labels ?? [], labelColors: LABEL_COLORS,
    ci: s.ci ?? "passing", failingChecks: s.failing ? [s.failing] : [], requestedUsers: s.users ?? [],
    requestedTeams: (s.teams ?? []).map((label) => ({ value: `${OWNER}/${label}`, label })),
    reviewers: (s.reviews ?? []).map((r) => r.author), reviews: (s.reviews ?? []).map((r) => ({ author: r.author, state: r.state, submittedAt: at(r.hours) })),
    headCommittedAt: at(s.commitHours ?? s.hours), decision: s.decision ?? "REVIEW_REQUIRED", additions: s.size[0], deletions: s.size[1], createdAt: at(s.hours),
    threads: (s.threads ?? []).flatMap((t) => Array.from({ length: t.count ?? 1 }, () => ({
      isResolved: false, authors: t.authors, last: { author: t.authors[t.authors.length - 1], isBot: false, url, createdAt: at(t.hours ?? 1) },
    }))),
    acts: s.news ? [{ kind: s.news.kind, by: s.news.by, at: at(s.news.hours), team: s.news.team ? { value: `${OWNER}/${s.news.team}`, label: s.news.team } : null }] : [],
    mineAt: null,
  };
};

/** @param {{ repo: string, now: number }} params */
export const getDemoPrs = ({ repo, now }) => SAMPLES.filter((s) => `${OWNER}/${s.repo ?? "storefront"}` === repo).map((sample) => toPr({ sample, now }));

const MY_TEAMS = DEMO_TEAMS.filter((t) => t.isMine).map((t) => t.value);
/** @param {GithubPr} p */
const isAskingMe = (p) => p.requestedUsers.includes(DEMO_LOGIN);
/** @param {GithubPr} p */
const isReviewedByMe = (p) => p.reviewers.includes(DEMO_LOGIN);
/** @type {Record<string, (p: GithubPr) => boolean>} */
const IN_SCOPE = {
  all: () => true,
  mine: (p) => p.author === DEMO_LOGIN,
  assigned: (p) => p.assignees.includes(DEMO_LOGIN),
  involves: (p) => p.author === DEMO_LOGIN || isAskingMe(p) || isReviewedByMe(p),
  review: (p) => isAskingMe(p) || isReviewedByMe(p) || p.requestedTeams.some((t) => MY_TEAMS.includes(t.value)),
};
/** @type {Record<string, (p: GithubPr) => boolean>} */
const BY_REVIEW = {
  none: (p) => p.reviews.length === 0,
  required: (p) => p.decision === "REVIEW_REQUIRED",
  approved: (p) => p.decision === "APPROVED",
  changes: (p) => p.decision === "CHANGES_REQUESTED",
  byMe: isReviewedByMe,
  notByMe: (p) => !isReviewedByMe(p),
  awaitingMe: isAskingMe,
};

// What GitHub's search would answer for the filters, in their order.
/** @param {{ repo: string, filters: import("./githubFilters.js").GithubFilters, text: string, now: number }} params */
export const searchDemoPrs = ({ repo, filters: f, text, now }) => {
  /** @param {string[]} chosen @param {string[]} values */
  const hasAny = (chosen, values) => chosen.length === 0 || values.some((v) => chosen.includes(v));
  const found = getDemoPrs({ repo, now }).filter((p) => (IN_SCOPE[f.scope] ?? IN_SCOPE.all)(p)
    && hasAny(f.authors, [p.author]) && hasAny(f.labels, p.labels) && hasAny(f.teams, p.requestedTeams.map((t) => t.value))
    && hasAny(f.assignees, p.assignees.length > 0 ? p.assignees : [NO_ASSIGNEE])
    && (f.reviews.length === 0 || f.reviews.some((r) => BY_REVIEW[r](p))) && hasAny(f.checks, [p.ci]) && isTextMatch({ pr: p, text }));
  const direction = f.sort === "oldest" || f.sort === "stale" ? 1 : -1;
  if (f.sort === SMALLEST_SORT) return found;
  return found.sort((a, b) => direction * a.createdAt.localeCompare(b.createdAt));
};
