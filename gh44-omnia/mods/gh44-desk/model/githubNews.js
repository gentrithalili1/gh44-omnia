// Pure, so tests/ can load it.
// The news of a PR in the GitHub panel tab: the latest thing someone else did on it that concerns me,
// and whether I have seen it. Bots and my own acts never count.
//   asked            my review, or one of my teams' (team: its name), is requested and still open
//   askedAgain       my review is requested after I had reviewed
//   commented        on my PR: a plain comment or a review with comments only
//   replied          in a review thread, after a comment of mine
//   approved, changesRequested   a review of my PR
import { DAY_MS } from "../lib/omnia/time.js";
import { toRecord } from "../lib/omnia/guards.js";

/** @typedef {"asked" | "askedAgain" | "commented" | "replied" | "approved" | "changesRequested"} GithubNewsKind */
// What a PR keeps of its history: the latest act of each kind, and per team asked. at: ISO.
/** @typedef {{ kind: GithubNewsKind, by: string, at: string, team: { value: string, label: string } | null }} PrAct */
// A row's news. team: the name of my team that was asked, null when I was. isNew: not seen yet.
/** @typedef {{ kind: GithubNewsKind, by: string, at: string, team: string | null, isNew: boolean }} GithubNews */
// since: news up to then counts as seen; prs: the news last seen of each PR, by url. Both ISO.
/** @typedef {{ since: string | null, prs: Record<string, string> }} GithubSeen */

const ACTS_FETCHED = 50;
// The field that holds the requests, reviews and plain comments. It adds nothing to the query's rate-limit cost.
export const ACTS_FIELD = `timelineItems(last: ${ACTS_FETCHED}, itemTypes: [REVIEW_REQUESTED_EVENT, PULL_REQUEST_REVIEW, ISSUE_COMMENT]) { nodes { __typename
    ... on ReviewRequestedEvent { createdAt actor { login __typename } requestedReviewer { ... on User { login } ... on Team { name combinedSlug } } }
    ... on PullRequestReview { id state submittedAt author { login __typename } }
    ... on IssueComment { createdAt author { login __typename } }
  } }`;

/** @param {string | null | undefined} iso */
const toMs = (iso) => Date.parse(iso ?? "") || 0;
/** @param {(string | null | undefined)[]} dates @returns {string | null} */
const getLatest = (dates) => dates.reduce((/** @type {string | null} */ last, d) => (d && toMs(d) > toMs(last) ? d : last), null);

const BOT_LOGIN = /\[bot\]$/;
// A deleted account has no login, so there is no one to name.
/** @param {{ login?: string, __typename?: string } | null | undefined} who */
const isPerson = (who) => Boolean(who?.login) && who?.__typename !== "Bot" && !BOT_LOGIN.test(who?.login ?? "");

/** @type {Record<string, GithubNewsKind>} */
const REVIEW_KIND = { APPROVED: "approved", CHANGES_REQUESTED: "changesRequested", COMMENTED: "commented" };

// A PR's acts from GitHub's own node (ACTS_FIELD and its review threads), and when I last did something
// on it. A review that only answers in my threads is a reply, not a comment too.
/** @param {{ node: Record<string, any>, login: string | null }} params @returns {{ acts: PrAct[], mineAt: string | null }} */
export const toPrActs = ({ node, login }) => {
  if (!login) return { acts: [], mineAt: null };
  /** @type {any[]} */
  const items = (node.timelineItems?.nodes ?? []).filter(Boolean);
  const reviews = items.filter((i) => i.__typename === "PullRequestReview" && i.submittedAt);
  const comments = items.filter((i) => i.__typename === "IssueComment");
  /** @type {any[][]} */
  const threads = (node.reviewThreads?.nodes ?? []).map((/** @type {any} */ t) => t.recent?.nodes ?? []);
  const isMine = node.author?.login === login;
  /** @param {any} i */
  const isByMe = (i) => i.author?.login === login;
  // publishedAt: a comment written in a review shows when the review is sent.
  /** @param {any} c @returns {string} */
  const getShownAt = (c) => c.publishedAt ?? c.createdAt;

  const myReviews = reviews.filter(isByMe).map((r) => r.submittedAt);
  const requested = (node.reviewRequests?.nodes ?? []).map((/** @type {any} */ r) => r.requestedReviewer).filter(Boolean);
  /** @type {PrAct[]} */
  const acts = [];
  for (const { actor, createdAt, requestedReviewer: asked } of items.filter((i) => i.__typename === "ReviewRequestedEvent")) {
    if (!isPerson(actor) || actor.login === login) continue;
    if (asked?.login === login && requested.some((/** @type {any} */ r) => r.login === login)) {
      acts.push({ kind: myReviews.some((at) => toMs(at) < toMs(createdAt)) ? "askedAgain" : "asked", by: actor.login, at: createdAt, team: null });
    } else if (asked?.combinedSlug && requested.some((/** @type {any} */ r) => r.combinedSlug === asked.combinedSlug)) {
      acts.push({ kind: "asked", by: actor.login, at: createdAt, team: { value: asked.combinedSlug, label: asked.name } });
    }
  }
  // Reviews that say more than their comments.
  const verdicts = new Set(isMine ? reviews.filter((r) => r.state === "APPROVED" || r.state === "CHANGES_REQUESTED").map((r) => r.id) : []);
  const answering = new Set();
  for (const thread of threads) {
    const first = thread.findIndex(isByMe);
    if (first < 0) continue;
    for (const c of thread.slice(first + 1)) {
      if (isByMe(c) || !isPerson(c.author) || verdicts.has(c.pullRequestReview?.id)) continue;
      answering.add(c.pullRequestReview?.id);
      acts.push({ kind: "replied", by: c.author.login, at: getShownAt(c), team: null });
    }
  }
  if (isMine) {
    for (const r of reviews) {
      const kind = REVIEW_KIND[r.state];
      if (kind && !isByMe(r) && isPerson(r.author) && !answering.has(r.id)) acts.push({ kind, by: r.author.login, at: r.submittedAt, team: null });
    }
    for (const c of comments) if (!isByMe(c) && isPerson(c.author)) acts.push({ kind: "commented", by: c.author.login, at: c.createdAt, team: null });
  }

  /** @type {Map<string, PrAct>} */
  const latest = new Map();
  for (const act of acts) {
    const key = `${act.kind}|${act.team?.value ?? ""}`;
    if (toMs(act.at) >= toMs(latest.get(key)?.at)) latest.set(key, act);
  }
  const mineAt = getLatest([...myReviews, ...comments.filter(isByMe).map((c) => c.createdAt), ...threads.flat().filter(isByMe).map(getShownAt)]);
  return { acts: [...latest.values()], mineAt };
};

// ── Seen ──

// On the first run only the last day's news is new.
const FIRST_RUN_MS = DAY_MS;
const SEEN_LIMIT = 300;

/** @param {{ stored: unknown, now: number }} params @returns {{ since: string, prs: Record<string, string> }} */
export const getSeen = ({ stored, now }) => {
  const saved = toRecord(stored);
  const prs = Object.fromEntries(Object.entries(toRecord(saved.prs)).flatMap(([url, at]) => (typeof at === "string" ? [[url, at]] : [])));
  return { since: typeof saved.since === "string" ? saved.since : new Date(now - FIRST_RUN_MS).toISOString(), prs };
};

// The store once a PR's news is seen. Past the limit the oldest leave, and news as old as theirs
// counts as seen, so a PR that left is not new again.
/** @param {{ stored: unknown, url: string, at: string, now: number }} params @returns {GithubSeen} */
export const markSeen = ({ stored, url, at, now }) => {
  const { since, prs } = getSeen({ stored, now });
  const kept = Object.entries({ ...prs, [url]: getLatest([prs[url], at]) ?? at }).sort(([, a], [, b]) => toMs(b) - toMs(a));
  return { since: getLatest([since, ...kept.slice(SEEN_LIMIT).map(([, old]) => old)]) ?? since, prs: Object.fromEntries(kept.slice(0, SEEN_LIMIT)) };
};

// teams: mine. What I did on the PR after the news shows I saw it.
/** @param {{ pr: { url: string, acts: PrAct[], mineAt: string | null }, teams: string[], seen: { since: string, prs: Record<string, string> } }} params @returns {GithubNews | null} */
export const getPrNews = ({ pr, teams, seen }) => {
  if (pr.acts.length === 0) return null;
  // Asked by name goes before a team asked in the same moment.
  const mine = pr.acts.filter((a) => !a.team || teams.includes(a.team.value)).sort((a, b) => toMs(b.at) - toMs(a.at) || Number(a.team !== null) - Number(b.team !== null));
  if (mine.length === 0) return null;
  const { kind, by, at, team } = mine[0];
  return { kind, by, at, team: team?.label ?? null, isNew: toMs(at) > toMs(getLatest([seen.since, seen.prs[pr.url], pr.mineAt])) };
};
