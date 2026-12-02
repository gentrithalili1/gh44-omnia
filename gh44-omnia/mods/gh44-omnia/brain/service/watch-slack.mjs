// What Slack said about me and my work since the last check: which messages link to my PRs and
// Linear issues in flight, which ones the watcher keeps (a mention, a DM, a link to my work), and the
// Slack items the panel shows, one per thread. Pure, so tests/ can load it; the watcher (main.mjs and
// slack.mjs) does the I/O.
import { getGithubSituation } from "../../settings.js";
import { toPullRequestShape } from "./watch.mjs";
import { getIssueSituation } from "./watch-linear.mjs";

// A message as the watcher reads it from Slack. user null: a bot or an integration without a user.
// threadTs: the thread it replies in; null for a message on its own (or a thread's root).
/**
 * @typedef {{
 *   channel: string, channelName: string, isDm: boolean, ts: string, threadTs: string | null, user: string | null, userName: string,
 *   isBot: boolean, text: string, editedTs: string | null, permalink: string | null,
 * }} SlackMessage
 */
// A PR or Linear issue in flight that a message can link to. ref: "#1279" or "WEB-427"; repo: a
// PR's "owner/name", an issue's team; situation: its case on its tab.
/**
 * @typedef {{ kind: "pullRequest" | "issue", url: string, ref: string, repo: string, number: number, title: string, branch: string,
 *   situation: string }} WorkItem
 */
/** @typedef {{ kind: WorkItem["kind"], url: string, ref: string, repo: string, situation: string }} SlackLink */
// Why a message stays: it mentions me, it is a DM to me, or it links to my work.
/** @typedef {"mention" | "dm" | "linked"} KeepReason */
/** @typedef {{ status: "kept", why: KeepReason } | { status: "dropped", reason: "mine" | "unrelated" }} KeepDecision */
// What the model makes of a Slack item (slack-verdict.mjs).
/** @typedef {import("./slack-verdict.mjs").SlackVerdict} SlackVerdict */
// One thread (or message on its own) the panel shows: its newest message from someone else, the
// messages before it (context), why it stays and what it links to (heldAt: its macOS notification
// waits for a meeting to end). version: the newest message
// and its edit, so an edit or a new reply is judged again.
/**
 * @typedef {{
 *   id: string, version: string, channel: string, channelName: string, isDm: boolean, ts: string, threadTs: string, author: string,
 *   authorId: string | null, isBot: boolean, text: string, context: string[], permalink: string | null, why: KeepReason,
 *   links: SlackLink[], at: string, changedAt: string, verdict: SlackVerdict | null, notifiedAt: string | null, heldAt?: string | null,
 * }} SlackItem
 */

// Titles shorter than this are too plain to match by their words alone.
const MIN_TITLE_LENGTH = 20;
// Branch names shorter than this are too plain too ("main", "fix").
const MIN_BRANCH_LENGTH = 8;
// The messages before a thread's newest one the prompt and the row read.
const MAX_CONTEXT = 2;
const SECOND_MS = 1_000;

const PULL_URL = /https?:\/\/github\.com\/([\w.-]+\/[\w.-]+)\/pull\/(\d+)/g;
const REPO_REF = /(?<![\w/.-])([\w.-]+\/[\w.-]+)#(\d+)(?!\d)/g;
// "#1279", not part of a word, a url or owner/repo#1279.
const BARE_REF = /(?<![\w/#&])#(\d+)(?!\d)/g;
const LINEAR_ID = /(?<![\w-])([A-Z][A-Z0-9]{1,9}-\d+)(?![\w-])/g;

/** @param {string} text */
const escapeRegExp = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** @param {RegExp} pattern @param {string} text */
const matchAll = (pattern, text) => [...text.matchAll(pattern)];

/** @param {WorkItem} item @returns {SlackLink} */
const toLink = (item) => ({ kind: item.kind, url: item.url, ref: item.ref, repo: item.repo, situation: item.situation });

/** @param {SlackMessage} message */
const threadKey = (message) => `${message.channel}:${message.threadTs ?? message.ts}`;

// The repos each channel links with a full PR url in this batch: a bare #n there means that repo.
/** @param {SlackMessage[]} messages @returns {Record<string, string[]>} */
export function getChannelRepos(messages) {
  /** @type {Record<string, string[]>} */
  const repos = {};
  for (const m of messages) {
    for (const [, repo] of matchAll(PULL_URL, m.text)) {
      const list = repos[m.channel] ?? [];
      if (!list.includes(repo)) repos[m.channel] = [...list, repo];
    }
  }
  return repos;
}

// A repo a message names by its name ("web" for orbit/web) or in full.
/** @param {{ text: string, repo: string }} params */
const namesRepo = ({ text, repo }) => {
  const name = repo.split("/").pop() ?? repo;
  return [repo, name].some((n) => new RegExp(`(?<![\\w-])${escapeRegExp(n)}(?![\\w-])`, "i").test(text));
};

// The bare #n refs that name one of my PRs: only in a repo the channel already linked in full, or,
// in a DM or mention to me, a repo the message names. Never by the number alone.
/** @param {{ text: string, prs: WorkItem[], channelRepos: string[], isToMe: boolean }} params @returns {WorkItem[]} */
const findBareRefs = ({ text, prs, channelRepos, isToMe }) => matchAll(BARE_REF, text).flatMap(([, number]) => {
  const inRepo = prs.filter((pr) => String(pr.number) === number
    && (channelRepos.includes(pr.repo) || (isToMe && namesRepo({ text, repo: pr.repo }))));
  return inRepo.length === 1 ? inRepo : [];
});

/** @param {{ text: string, branch: string }} params */
const hasBranch = ({ text, branch }) => branch.length >= MIN_BRANCH_LENGTH
  && new RegExp(`(?<![\\w/-])${escapeRegExp(branch)}(?![\\w-])`, "i").test(text);

// My work in flight a message links to, without a model: PR urls, owner/repo#n, a bare #n (see
// findBareRefs), Linear ids, branch names and long titles. Each item once, in the order found.
/** @param {{ message: SlackMessage, items: WorkItem[], channelRepos: string[], myUserId?: string }} params @returns {SlackLink[]} */
export function findLinks({ message, items, channelRepos, myUserId = "" }) {
  const text = message.text;
  const isToMe = message.isDm || (myUserId !== "" && isMentioned({ text, myUserId }));
  const lower = text.toLowerCase();
  const prs = items.filter((i) => i.kind === "pullRequest");
  const issues = items.filter((i) => i.kind === "issue");
  /** @param {{ repo: string, number: string }} ref */
  const byRepoRef = ({ repo, number }) => prs.filter((pr) => pr.repo.toLowerCase() === repo.toLowerCase() && String(pr.number) === number);
  const found = [
    ...matchAll(PULL_URL, text).flatMap(([, repo, number]) => byRepoRef({ repo, number })),
    ...matchAll(REPO_REF, text).flatMap(([, repo, number]) => byRepoRef({ repo, number })),
    ...findBareRefs({ text, prs, channelRepos, isToMe }),
    ...matchAll(LINEAR_ID, text).flatMap(([, id]) => issues.filter((issue) => issue.ref === id)),
    ...items.filter((item) => hasBranch({ text, branch: item.branch })),
    ...items.filter((item) => item.title.length >= MIN_TITLE_LENGTH && lower.includes(item.title.toLowerCase())),
  ];
  return found.filter((item, i) => found.findIndex((other) => other.url === item.url) === i).map(toLink);
}

/** @param {{ text: string, myUserId: string }} params */
const isMentioned = ({ text, myUserId }) => text.includes(`<@${myUserId}>`) || text.includes(`<@${myUserId}|`);

// Whether the watcher keeps a message: never my own; a mention or a DM from a person; anything,
// a bot's too, that links to my work.
/** @param {{ message: SlackMessage, myUserId: string, links: SlackLink[] }} params @returns {KeepDecision} */
export function classifyMessage({ message, myUserId, links }) {
  if (message.user === myUserId) return { status: "dropped", reason: "mine" };
  if (!message.isBot && isMentioned({ text: message.text, myUserId })) return { status: "kept", why: "mention" };
  if (!message.isBot && message.isDm) return { status: "kept", why: "dm" };
  return links.length > 0 ? { status: "kept", why: "linked" } : { status: "dropped", reason: "unrelated" };
}

/** @type {KeepReason[]} */
const KEEP_ORDER = ["mention", "dm", "linked"];

/** @param {string} ts */
const tsToIso = (ts) => new Date(Number(ts) * SECOND_MS).toISOString();

/** @param {string} a @param {string} b */
const compareTs = (a, b) => Number(a) - Number(b);

// The messages kept, one item per thread: the thread's messages deduped by channel and ts; kept when
// any of them is; told by its newest message from someone else, with the ones before as context.
// Newest first.
/** @param {{ messages: SlackMessage[], myUserId: string, items: WorkItem[], now: string }} params @returns {SlackItem[]} */
export function keepMessages({ messages, myUserId, items, now }) {
  const unique = messages.filter((m, i) => messages.findIndex((o) => o.channel === m.channel && o.ts === m.ts) === i);
  const channelRepos = getChannelRepos(unique);
  /** @type {Map<string, { message: SlackMessage, links: SlackLink[], decision: KeepDecision }[]>} */
  const threads = new Map();
  for (const message of [...unique].sort((a, b) => compareTs(a.ts, b.ts))) {
    const links = findLinks({ message, items, channelRepos: channelRepos[message.channel] ?? [], myUserId });
    const entry = { message, links, decision: classifyMessage({ message, myUserId, links }) };
    threads.set(threadKey(message), [...(threads.get(threadKey(message)) ?? []), entry]);
  }
  /** @type {SlackItem[]} */
  const kept = [];
  for (const [id, entries] of threads) {
    const reasons = entries.flatMap((e) => (e.decision.status === "kept" ? [e.decision.why] : []));
    const others = entries.filter((e) => e.message.user !== myUserId);
    const newest = others[others.length - 1];
    if (reasons.length === 0 || !newest) continue;
    const links = entries.flatMap((e) => e.links).filter((l, i, all) => all.findIndex((o) => o.url === l.url) === i);
    const m = newest.message;
    kept.push({
      id, version: `${m.channel}:${m.ts}:${m.editedTs ?? ""}`, channel: m.channel, channelName: m.channelName, isDm: m.isDm, ts: m.ts,
      threadTs: m.threadTs ?? m.ts, author: m.userName, authorId: m.user, isBot: m.isBot, text: m.text,
      context: entries.filter((e) => e !== newest).slice(-MAX_CONTEXT).map((e) => e.message.text), permalink: m.permalink,
      why: KEEP_ORDER.find((r) => reasons.includes(r)) ?? "linked", links, at: tsToIso(m.ts), changedAt: now, verdict: null, notifiedAt: null,
    });
  }
  return kept.sort((a, b) => compareTs(b.ts, a.ts));
}

const USER_TOKEN = /<@(\w+)(?:\|([^>]*))?>/g;
const CHANNEL_TOKEN = /<#\w+\|([^>]*)>/g;
const SPECIAL_TOKEN = /<!(\w+)(?:\|[^>]*)?>/g;
const LINK_TOKEN = /<((?:https?|mailto):[^|>]+)(?:\|([^>]*))?>/g;

// A message's text as Slack shows it: @names, #channels, link labels, and & < > unescaped.
/** @param {{ text: string, users: Record<string, string> }} params */
export const toDisplayText = ({ text, users }) => text
  .replace(USER_TOKEN, (_all, id, label) => `@${users[id] ?? label ?? id}`)
  .replace(CHANNEL_TOKEN, (_all, name) => `#${name}`)
  .replace(SPECIAL_TOKEN, (_all, name) => `@${name}`)
  .replace(LINK_TOKEN, (_all, url, label) => label || url)
  .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");

// ---------- Slack's answers and the check ----------

// Slack's answers that mean the token no longer works: Slack stops until a new one is saved.
const AUTH_ERRORS = ["invalid_auth", "not_authed", "token_revoked", "token_expired", "account_inactive"];
const HTTP_UNAUTHORIZED = 401;
const HTTP_TOO_MANY = 429;
const DEFAULT_RETRY_SECONDS = 60;
// A Slack item nothing new happened on for this long leaves the tab.
const ITEM_KEEP_MS = 2 * 86_400_000;

// auth: the token is turned down, Slack stops. rateLimited: wait retryAfterSeconds; failed: that call only.
/**
 * @typedef {{ status: "success", data: Record<string, any> }
 *   | { status: "error", reason: "auth" | "rateLimited" | "failed", message: string, retryAfterSeconds: number | null }} SlackAnswer
 */

// One Web API call's answer: its data, or why it failed. Slack answers most errors with 200 and ok false.
/** @param {{ httpStatus: number, retryAfter: string | null, body: unknown }} params @returns {SlackAnswer} */
export function readSlackAnswer({ httpStatus, retryAfter, body }) {
  if (httpStatus === HTTP_TOO_MANY) {
    const seconds = Number(retryAfter) > 0 ? Number(retryAfter) : DEFAULT_RETRY_SECONDS;
    return { status: "error", reason: "rateLimited", message: `Slack rate limit, retry in ${seconds}s`, retryAfterSeconds: seconds };
  }
  const b = /** @type {Record<string, any>} */ (body && typeof body === "object" ? body : {});
  if (httpStatus === HTTP_UNAUTHORIZED || AUTH_ERRORS.includes(b.error)) {
    return { status: "error", reason: "auth", message: String(b.error ?? "Slack turned the token down"), retryAfterSeconds: null };
  }
  if (b.ok === true) return { status: "success", data: b };
  return { status: "error", reason: "failed", message: typeof b.error === "string" ? b.error : `Slack answered ${httpStatus}`, retryAfterSeconds: null };
}

const MICROS = 6;
// An ISO time as a Slack ts: seconds since the epoch, with micro seconds.
/** @param {string} iso */
export const toSlackTs = (iso) => (Date.parse(iso) / SECOND_MS).toFixed(MICROS);

const HOUR_SECONDS = 3_600;
// Mentions and DMs are searched again this far before the cursor: search can index a message late,
// and the fold drops what was seen already (same version).
const SEARCH_OVERLAP_SECONDS = 10 * 60;
// A thread started up to this long before the cursor is still looked at for new replies.
const THREAD_LOOKBACK_SECONDS = 24 * HOUR_SECONDS;
// Kept beside a source's cursor while its last read hit the page cap: read up to latest (the
// oldest message read) next, then move on from top (the newest one read).
const LATEST_SUFFIX = "@latest";
const TOP_SUFFIX = "@top";

/** @param {{ ts: string, seconds: number }} params */
const tsMinus = ({ ts, seconds }) => (Number(ts) - seconds).toFixed(MICROS);
/** @param {string} cursor */
export const getSearchOldest = (cursor) => tsMinus({ ts: cursor, seconds: SEARCH_OVERLAP_SECONDS });
/** @param {string} cursor */
export const getThreadLookback = (cursor) => tsMinus({ ts: cursor, seconds: THREAD_LOOKBACK_SECONDS });

/** @param {(string | null | undefined)[]} list @returns {string | null} */
const maxTs = (list) => list.reduce((/** @type {string | null} */ top, ts) => (ts && (!top || compareTs(ts, top) > 0) ? ts : top), null);

// What a check did with one source (mentions, DMs, a watched channel): read (newestTs and oldestTs
// of what it read, null for none; isCapped: it stopped at the page cap with more left), or skipped
// (a rate limit, an error), so it is read again from the same place.
/**
 * @typedef {{ id: string, status: "read", newestTs: string | null, oldestTs?: string | null, isCapped?: boolean }
 *   | { id: string, status: "skipped" }} SourceRead
 */

// Where a source reads this check: after its cursor (null: first sight, a baseline), and before
// latest when its last read hit the page cap.
/** @param {{ cursors: Record<string, string>, id: string }} params @returns {{ oldest: string | null, latest: string | null }} */
export const planSourceRead = ({ cursors, id }) => ({ oldest: cursors[id] ?? null, latest: cursors[`${id}${LATEST_SUFFIX}`] ?? null });

// Where each source reads from next. A source read the first time starts now: its old messages are
// the baseline, never news. A read that hit the page cap (newest pages first) keeps its cursor and
// reads the rest, older than what it read, next check; only then does the cursor move past all of it.
/** @param {{ cursors: Record<string, string>, sources: SourceRead[], now: string }} params @returns {Record<string, string>} */
export function advanceCursors({ cursors, sources, now }) {
  const next = { ...cursors };
  for (const source of sources) {
    if (source.status === "skipped") continue;
    const from = cursors[source.id] ?? toSlackTs(now);
    const top = maxTs([cursors[`${source.id}${TOP_SUFFIX}`], source.newestTs]);
    delete next[`${source.id}${LATEST_SUFFIX}`];
    delete next[`${source.id}${TOP_SUFFIX}`];
    if (source.isCapped && source.oldestTs) {
      next[source.id] = from;
      next[`${source.id}${LATEST_SUFFIX}`] = source.oldestTs;
      next[`${source.id}${TOP_SUFFIX}`] = top ?? from;
    } else {
      next[source.id] = maxTs([from, top]) ?? from;
    }
  }
  return next;
}

/** @param {string} key */
const sourceOf = (key) => key.replace(LATEST_SUFFIX, "").replace(TOP_SUFFIX, "");

// The cursors a check starts from: none for channels no longer watched, nor for the DMs read one by
// one before; a source not read for ITEM_KEEP_MS starts over now instead of reading old messages.
/** @param {{ cursors: Record<string, string>, channelIds: string[], now: string }} params @returns {Record<string, string>} */
export function prepareCursors({ cursors, channelIds, now }) {
  const staleBefore = toSlackTs(new Date(Date.parse(now) - ITEM_KEEP_MS).toISOString());
  const stale = Object.keys(cursors).filter((key) => !key.includes("@") && compareTs(cursors[key], staleBefore) < 0);
  return Object.fromEntries(Object.entries(cursors).filter(([key]) => {
    const source = sourceOf(key);
    if (stale.includes(source) || source.startsWith("dm:")) return false;
    return !source.startsWith("channel:") || channelIds.includes(source.slice("channel:".length));
  }));
}

// After a rate limit, Slack is left alone until Retry-After has passed.
/** @param {{ now: string, retryAfterSeconds: number }} params */
export const getPausedUntil = ({ now, retryAfterSeconds }) => new Date(Date.parse(now) + retryAfterSeconds * SECOND_MS).toISOString();
/** @param {{ pausedUntil: string | null, now: string }} params */
export const isSlackPaused = ({ pausedUntil, now }) => pausedUntil !== null && Date.parse(pausedUntil) > Date.parse(now);

// This check's Slack part. off: no token saved. failed: the token was turned down, a rate limit
// pauses Slack, or it could not be read. waiting: the connector read Slack less than 10 minutes ago.
/**
 * @typedef {{ status: "off" } | { status: "waiting" } | { status: "failed", reason: "auth" | "rateLimited" | "failed" }
 *   | { status: "success", kept: SlackItem[] }} SlackCheck
 */

// A thread's new version keeps what the saved one linked to and the strongest reason it stayed.
/** @param {{ before: SlackItem, item: SlackItem }} params @returns {SlackItem} */
const mergeVersion = ({ before, item }) => ({
  ...item,
  links: [...before.links, ...item.links].filter((l, i, all) => all.findIndex((o) => o.url === l.url) === i),
  why: KEEP_ORDER.find((r) => r === before.why || r === item.why) ?? item.why,
});

// The Slack items after a check: this check's news folded in (an item's new version starts over
// without a verdict), quiet ones gone after ITEM_KEEP_MS; all gone once there is no token; as they
// were when Slack failed, so GitHub and Linear go on and Slack picks up again next check.
/** @param {{ saved: Record<string, SlackItem>, check: SlackCheck, now: string }} params @returns {Record<string, SlackItem>} */
export function foldSlackItems({ saved, check, now }) {
  switch (check.status) {
    case "off": return {};
    case "waiting":
    case "failed": return saved;
    case "success": {
      /** @type {Record<string, SlackItem>} */
      const merged = Object.fromEntries(Object.entries(saved).filter(([, item]) => Date.parse(now) - Date.parse(item.changedAt) < ITEM_KEEP_MS));
      for (const item of check.kept) {
        const before = merged[item.id];
        // Seen already, or an older message read again (the search overlap): the saved one stays.
        if (before && (before.version === item.version || compareTs(item.ts, before.ts) < 0)) continue;
        merged[item.id] = before ? mergeVersion({ before, item }) : item;
      }
      return merged;
    }
    default: {
      /** @type {never} */
      const unknownStatus = check;
      return unknownStatus;
    }
  }
}

// slack.json read back safely. lastError: why the last Slack check failed, for the panel.
/** @param {unknown} saved @returns {{ checkedAt: string | null, lastError: string | null, items: Record<string, SlackItem> }} */
export function readSlackFile(saved) {
  const s = /** @type {Record<string, any>} */ (saved && typeof saved === "object" ? saved : {});
  const items = s.items && typeof s.items === "object" ? Object.entries(s.items) : [];
  return {
    checkedAt: typeof s.checkedAt === "string" ? s.checkedAt : null,
    lastError: typeof s.lastError === "string" ? s.lastError : null,
    items: Object.fromEntries(items.filter(([, i]) => i && typeof i.id === "string" && typeof i.version === "string" && Array.isArray(i.links)
      && typeof i.text === "string" && typeof i.changedAt === "string")),
  };
}

// My work in flight as messages link to it: my open PRs and review requests, and my open issues.
/**
 * @param {{ prs: import("./watch.mjs").SnapshotItem[], issues: import("./watch-linear.mjs").IssueSnapshotItem[], login: string }} params
 * @returns {WorkItem[]}
 */
export const toWorkItems = ({ prs, issues, login }) => [
  ...prs.filter((pr) => pr.state === "open").map((pr) => ({
    kind: /** @type {const} */ ("pullRequest"), url: pr.url, ref: `#${pr.number}`, repo: pr.repo, number: pr.number, title: pr.title,
    branch: pr.branch ?? "", situation: getGithubSituation({ pr: toPullRequestShape(pr), login }),
  })),
  ...issues.map((issue) => ({
    kind: /** @type {const} */ ("issue"), url: issue.url, ref: issue.identifier, repo: issue.team, number: issue.number, title: issue.title,
    branch: issue.branch ?? "", situation: getIssueSituation(issue),
  })),
];
