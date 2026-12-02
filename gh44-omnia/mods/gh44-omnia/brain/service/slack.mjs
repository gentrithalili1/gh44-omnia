// The watcher's Slack reads, with the user token the panel saved (<home>/slack-token, readable only
// by the user): who I am, my mentions, my DMs and the watched channels since the last check, the
// names of the people in them and the messages' permalinks. Runs under plain Node, so it does not
// import herdr. The token is never logged.
import { readFile } from "node:fs/promises";
import {
  readSlackAnswer, planSourceRead, prepareCursors, getSearchOldest, getThreadLookback, getPausedUntil, isSlackPaused,
} from "./watch-slack.mjs";
import { toMessage } from "../../ai/service.mjs";

/** @typedef {import("./watch-slack.mjs").SlackMessage} SlackMessage */
/** @typedef {import("./watch-slack.mjs").SourceRead} SourceRead */
/** @typedef {import("./watch-slack.mjs").SlackAnswer} SlackAnswer */
/** @typedef {import("../config.js").SlackChannel} SlackChannel */
// What the watcher keeps between checks: whose token it is, where each source reads from, the
// names of the people seen, until when Slack asked to be left alone (a rate limit), and when the
// claude.ai connector last read Slack (slack-mcp.mjs).
/**
 * @typedef {{ userId: string, team: string, cursors: Record<string, string>, users: Record<string, string>, pausedUntil: string | null,
 *   readAt?: string | null }} SlackState
 */

const API_URL = "https://slack.com/api";
const TIMEOUT_MS = 30_000;
const NO_FILE = "ENOENT";
const SEARCH_COUNT = 100;
const HISTORY_LIMIT = 100;
const REPLIES_LIMIT = 100;
// Pages read per source (search, history, a thread's replies) per check; past it, the rest waits
// for the next check (advanceCursors).
const MAX_PAGES = 3;
// Threads with new replies read per channel per check.
const MAX_THREADS = 5;
// New names and permalinks looked up per check; the rest wait.
const MAX_USER_LOOKUPS = 20;
const MAX_PERMALINKS = 20;
const CHANNELS_PAGE = 200;
const MAX_CHANNEL_PAGES = 5;
// Message subtypes that are someone saying something; joins, leaves and topic changes are not.
const SPOKEN_SUBTYPES = [undefined, "bot_message", "thread_broadcast", "file_share", "me_message"];
const THREAD_TS = /[?&]thread_ts=([\d.]+)/;
const MENTIONS_SOURCE = "mentions";
// DMs and group DMs, through search: every conversation at once, read from the last check on.
const DMS_SOURCE = "dms";
const DMS_QUERY = "is:dm";

/** @param {string} message @returns {never} */
const failAuth = (message) => {
  throw Object.assign(new Error(message), { isSlackAuth: true });
};

// The token in the panel's token file. missing: no file, so no Slack. error: the file could not be read.
/** @param {string} path @returns {Promise<{ status: "missing" } | { status: "error", message: string } | { status: "found", token: string }>} */
export async function readSlackToken(path) {
  try {
    const token = (await readFile(path, "utf8")).trim();
    return token ? { status: "found", token } : { status: "missing" };
  } catch (error) {
    if (/** @type {NodeJS.ErrnoException} */ (error)?.code === NO_FILE) return { status: "missing" };
    return { status: "error", message: toMessage(error) };
  }
}

// One Web API call, as a form post with the token in the header.
/** @param {{ token: string, method: string, params?: Record<string, string | number | boolean> }} params @returns {Promise<SlackAnswer>} */
async function callSlack({ token, method, params = {} }) {
  try {
    const response = await fetch(`${API_URL}/${method}`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams(Object.entries(params).map(([key, value]) => [key, String(value)])).toString(),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const body = await response.json().catch(() => null);
    return readSlackAnswer({ httpStatus: response.status, retryAfter: response.headers.get("retry-after"), body });
  } catch (error) {
    return { status: "error", reason: "failed", message: toMessage(error), retryAfterSeconds: null };
  }
}

// The calls of one check: after a rate limit, none goes out until the next check, and the wait
// Slack asked for is kept (getPausedUntil).
/** @param {string} token */
export function createSlackClient(token) {
  /** @type {number | null} */
  let retryAfterSeconds = null;
  return {
    /** @param {string} method @param {Record<string, string | number | boolean>} [params] @returns {Promise<SlackAnswer>} */
    async call(method, params = {}) {
      if (retryAfterSeconds !== null) return { status: "error", reason: "rateLimited", message: "skipped after a rate limit", retryAfterSeconds };
      const answer = await callSlack({ token, method, params });
      if (answer.status === "error" && answer.reason === "rateLimited") retryAfterSeconds = answer.retryAfterSeconds;
      return answer;
    },
    isLimited: () => retryAfterSeconds !== null,
    /** @param {string} now @returns {string | null} */
    pausedUntil: (now) => (retryAfterSeconds === null ? null : getPausedUntil({ now, retryAfterSeconds })),
  };
}
/** @typedef {ReturnType<typeof createSlackClient>} SlackClient */

// Who the token is: auth.test. Also the panel's check of a pasted token.
/** @param {string} token @returns {Promise<{ status: "success", userId: string, user: string, team: string } | { status: "error", reason: "auth" | "rateLimited" | "failed", message: string }>} */
export async function getSlackAccount(token) {
  const r = await callSlack({ token, method: "auth.test" });
  if (r.status !== "success") return r;
  return { status: "success", userId: String(r.data.user_id ?? ""), user: String(r.data.user ?? ""), team: String(r.data.team ?? "") };
}

// The channels I am in, for the panel's channel picker.
/** @param {string} token @returns {Promise<{ status: "success", channels: SlackChannel[] } | { status: "error", reason: string, message: string }>} */
export async function listMemberChannels(token) {
  /** @type {SlackChannel[]} */
  const channels = [];
  let cursor = "";
  for (let page = 0; page < MAX_CHANNEL_PAGES; page += 1) {
    const r = await callSlack({
      token, method: "conversations.list",
      params: { types: "public_channel,private_channel", exclude_archived: true, limit: CHANNELS_PAGE, ...(cursor ? { cursor } : {}) },
    });
    if (r.status !== "success") return r;
    for (const c of r.data.channels ?? []) if (c?.is_member && typeof c.id === "string") channels.push({ id: c.id, name: String(c.name ?? c.id) });
    cursor = String(r.data.response_metadata?.next_cursor ?? "");
    if (!cursor) break;
  }
  return { status: "success", channels: channels.sort((a, b) => a.name.localeCompare(b.name)) };
}

/**
 * @param {{ raw: Record<string, any>, channel: string, channelName: string, isDm: boolean, users: Record<string, string> }} params
 * @returns {SlackMessage}
 */
const toMessageOf = ({ raw, channel, channelName, isDm, users }) => {
  const user = typeof raw.user === "string" ? raw.user : null;
  const isBot = Boolean(raw.bot_id) || raw.subtype === "bot_message";
  const permalink = typeof raw.permalink === "string" ? raw.permalink : null;
  const threadTs = typeof raw.thread_ts === "string" ? raw.thread_ts : permalink?.match(THREAD_TS)?.[1] ?? null;
  return {
    channel, channelName, isDm, ts: String(raw.ts), threadTs: threadTs === String(raw.ts) ? null : threadTs, user,
    userName: (user && users[user]) || raw.bot_profile?.name || raw.username || user || "someone",
    isBot, text: String(raw.text ?? ""), editedTs: typeof raw.edited?.ts === "string" ? raw.edited.ts : null, permalink,
  };
};

/** @param {Record<string, any>} raw */
const isSpoken = (raw) => typeof raw?.ts === "string" && SPOKEN_SUBTYPES.includes(raw.subtype);

/** @param {{ ts: string }[]} messages @returns {{ newestTs: string | null, oldestTs: string | null }} */
const spanOf = (messages) => {
  const sorted = messages.map((m) => m.ts).sort((a, b) => Number(a) - Number(b));
  return { oldestTs: sorted[0] ?? null, newestTs: sorted[sorted.length - 1] ?? null };
};

// One source's answer: auth stops Slack (thrown, caught by readSlack); any other error skips the
// source this check, logged.
/** @param {{ answer: SlackAnswer, source: string, log: (line: string) => void }} params @returns {Record<string, any> | null} */
const takeData = ({ answer, source, log }) => {
  if (answer.status === "success") return answer.data;
  if (answer.reason === "auth") failAuth(answer.message);
  log(`Slack ${source}: ${answer.message}, skipped this check`);
  return null;
};

/** @typedef {{ client: SlackClient, state: SlackState, log: (line: string) => void }} ReadContext */

// A cursor-paged list (history, replies), newest pages first, up to MAX_PAGES. null: a call failed.
// isCapped: it stopped at the cap with more left.
/**
 * @param {{ client: SlackClient, method: string, params: Record<string, string | number | boolean>, source: string, log: (line: string) => void }} params
 * @returns {Promise<{ raws: Record<string, any>[], isCapped: boolean } | null>}
 */
async function readPages({ client, method, params, source, log }) {
  /** @type {Record<string, any>[]} */
  const raws = [];
  let cursor = "";
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const data = takeData({ answer: await client.call(method, { ...params, ...(cursor ? { cursor } : {}) }), source, log });
    if (!data) return null;
    raws.push(...(data.messages ?? []).filter(isSpoken));
    cursor = data.has_more ? String(data.response_metadata?.next_cursor ?? "") : "";
    if (!cursor) return { raws, isCapped: false };
  }
  return { raws, isCapped: true };
}

// A search source (my mentions, my DMs): newest first, from a little before the cursor (the
// overlap), page by page up to MAX_PAGES.
/** @param {ReadContext & { id: string, query: string }} params @returns {Promise<{ read: SourceRead, messages: SlackMessage[] }>} */
async function readSearch({ client, state, log, id, query }) {
  const plan = planSourceRead({ cursors: state.cursors, id });
  if (!plan.oldest) return { read: { id, status: "read", newestTs: null }, messages: [] };
  const oldest = getSearchOldest(plan.oldest);
  /** @param {Record<string, any>} m */
  const isInRange = (m) => Number(m.ts) > Number(oldest) && (!plan.latest || Number(m.ts) < Number(plan.latest));
  /** @type {Record<string, any>[]} */
  const matches = [];
  let isCapped = false;
  for (let page = 1; page <= MAX_PAGES; page += 1) {
    const data = takeData({ answer: await client.call("search.messages", { query, sort: "timestamp", sort_dir: "desc", count: SEARCH_COUNT, page }), source: id, log });
    if (!data) return { read: { id, status: "skipped" }, messages: [] };
    /** @type {Record<string, any>[]} */
    const found = data.messages?.matches ?? [];
    matches.push(...found.filter((m) => isSpoken(m) && typeof m.channel?.id === "string" && isInRange(m)));
    const isPastOldest = found.length === 0 || Number(found[found.length - 1].ts) <= Number(oldest);
    if (isPastOldest || page >= Number(data.messages?.paging?.pages ?? 1)) break;
    isCapped = page === MAX_PAGES;
  }
  const messages = matches.map((m) => toMessageOf({
    raw: m, channel: m.channel.id, channelName: String(m.channel.name ?? m.channel.id), isDm: Boolean(m.channel.is_im || m.channel.is_mpim), users: state.users,
  }));
  return { read: { id, status: "read", ...spanOf(messages), isCapped }, messages };
}

// A watched channel: its new messages, then the new replies (each thread with its root) of up to
// MAX_THREADS threads, also threads started before the cursor (up to THREAD_LOOKBACK).
/** @param {ReadContext & { channel: SlackChannel }} params @returns {Promise<{ read: SourceRead, messages: SlackMessage[] }>} */
async function readChannel({ client, state, log, channel }) {
  const id = `channel:${channel.id}`;
  const plan = planSourceRead({ cursors: state.cursors, id });
  if (!plan.oldest) return { read: { id, status: "read", newestTs: null }, messages: [] };
  const cursor = plan.oldest;
  const source = `#${channel.name}`;
  const fresh = await readPages({
    client, method: "conversations.history", source, log,
    params: { channel: channel.id, oldest: cursor, limit: HISTORY_LIMIT, ...(plan.latest ? { latest: plan.latest } : {}) },
  });
  if (!fresh) return { read: { id, status: "skipped" }, messages: [] };
  /** @param {Record<string, any>} raw */
  const toChannelMessage = (raw) => toMessageOf({ raw, channel: channel.id, channelName: channel.name, isDm: false, users: state.users });
  const older = await readPages({
    client, method: "conversations.history", source: `${source} older threads`, log,
    params: { channel: channel.id, oldest: getThreadLookback(cursor), latest: cursor, limit: HISTORY_LIMIT },
  });
  const roots = [...fresh.raws, ...(older?.raws ?? [])]
    .filter((raw) => Number(raw.reply_count ?? 0) > 0 && Number(raw.latest_reply ?? 0) > Number(cursor)).slice(0, MAX_THREADS);
  const messages = fresh.raws.map(toChannelMessage);
  for (const root of roots) {
    const replies = await readPages({
      client, method: "conversations.replies", source: `${source} thread`, log, params: { channel: channel.id, ts: root.ts, oldest: cursor, limit: REPLIES_LIMIT },
    });
    if (replies) messages.push(...replies.raws.map(toChannelMessage));
  }
  // The span of the history read alone: replies are read again with their thread next time.
  const span = spanOf(fresh.raws.map(toChannelMessage));
  return { read: { id, status: "read", newestTs: spanOf(messages).newestTs, oldestTs: span.oldestTs, isCapped: fresh.isCapped }, messages };
}

// Names for the people new to the state, up to MAX_USER_LOOKUPS; a failed lookup leaves the id.
// None after a rate limit.
/** @param {{ client: SlackClient, users: Record<string, string>, ids: string[] }} params @returns {Promise<Record<string, string>>} */
async function lookUpUsers({ client, users, ids }) {
  const next = { ...users };
  for (const id of [...new Set(ids)].filter((u) => !next[u]).slice(0, MAX_USER_LOOKUPS)) {
    if (client.isLimited()) break;
    const r = await client.call("users.info", { user: id });
    if (r.status !== "success") continue;
    const profile = r.data.user?.profile ?? {};
    next[id] = String(profile.display_name || profile.real_name || r.data.user?.name || id);
  }
  return next;
}

// The permalink of a message without one (channel history has none), up to MAX_PERMALINKS a check.
// None after a rate limit.
/** @param {{ client: SlackClient, items: { channel: string, ts: string, permalink: string | null }[] }} params @returns {Promise<Record<string, string>>} */
export async function lookUpPermalinks({ client, items }) {
  /** @type {Record<string, string>} */
  const found = {};
  for (const item of items.filter((i) => !i.permalink).slice(0, MAX_PERMALINKS)) {
    if (client.isLimited()) break;
    const r = await client.call("chat.getPermalink", { channel: item.channel, message_ts: item.ts });
    if (r.status === "success" && typeof r.data.permalink === "string") found[`${item.channel}:${item.ts}`] = r.data.permalink;
  }
  return found;
}

// Everything new since the last check: mentions, DMs and the watched channels, each a source that
// an error skips alone. auth: the token was turned down. paused: a rate limit asked to wait.
/**
 * @param {{ client: SlackClient, token: string, saved: SlackState | null, channels: SlackChannel[], now: string, log: (line: string) => void }} params
 * @returns {Promise<{ status: "failed", reason: "auth" | "paused", message: string }
 *   | { status: "success", state: SlackState, messages: SlackMessage[], reads: SourceRead[] }>}
 */
export async function readSlack({ client, token, saved, channels, now, log }) {
  const pausedUntil = saved?.pausedUntil ?? null;
  if (isSlackPaused({ pausedUntil, now })) return { status: "failed", reason: "paused", message: `Slack asked to wait until ${pausedUntil}` };
  try {
    const account = await getSlackAccount(token);
    if (account.status !== "success") {
      if (account.reason === "auth") return { status: "failed", reason: "auth", message: account.message };
      throw new Error(account.message);
    }
    // Another account is a new baseline.
    const base = saved?.userId === account.userId ? saved : { userId: account.userId, team: account.team, cursors: {}, users: {}, pausedUntil: null };
    const state = { ...base, cursors: prepareCursors({ cursors: base.cursors, channelIds: channels.map((c) => c.id), now }) };
    const context = { client, state, log };
    const mentions = await readSearch({ ...context, id: MENTIONS_SOURCE, query: `<@${state.userId}>` });
    const dms = await readSearch({ ...context, id: DMS_SOURCE, query: DMS_QUERY });
    const watched = [];
    for (const channel of channels) watched.push(await readChannel({ ...context, channel }));
    const messages = [...mentions.messages, ...dms.messages, ...watched.flatMap((w) => w.messages)];
    // A DM is named by the other person's id until then.
    const ids = messages.flatMap((m) => [...(m.user ? [m.user] : []), ...(m.isDm ? [m.channelName] : [])]);
    const users = await lookUpUsers({ client, users: state.users, ids });
    const named = messages.map((m) => ({
      ...m, userName: (m.user && users[m.user]) || m.userName, channelName: (m.isDm && users[m.channelName]) || m.channelName,
    }));
    return {
      status: "success", state: { ...state, users, pausedUntil: client.pausedUntil(now) }, messages: named,
      reads: [mentions.read, dms.read, ...watched.map((w) => w.read)],
    };
  } catch (error) {
    if (/** @type {{ isSlackAuth?: boolean }} */ (error)?.isSlackAuth) return { status: "failed", reason: "auth", message: toMessage(error) };
    throw error;
  }
}

/** @param {unknown} saved @returns {SlackState | null} */
export function readSlackState(saved) {
  const s = /** @type {Record<string, any>} */ (saved && typeof saved === "object" ? saved : {});
  if (typeof s.userId !== "string" || !s.cursors || typeof s.cursors !== "object") return null;
  return {
    userId: s.userId, team: String(s.team ?? ""), cursors: s.cursors, users: s.users && typeof s.users === "object" ? s.users : {},
    pausedUntil: typeof s.pausedUntil === "string" ? s.pausedUntil : null, readAt: typeof s.readAt === "string" ? s.readAt : null,
  };
}
