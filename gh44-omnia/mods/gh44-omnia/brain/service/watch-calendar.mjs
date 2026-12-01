// My calendar today and tomorrow, as the Calendar tab and Home show it: each event with the tickets
// and PRs it names, its action (the standup, a linked item's skill, its notes or call), the free
// blocks between meetings with the issue that fits them, whether I am in a meeting now, and how a
// fetch of the feed went. Pure, so tests/ can load it; the watcher (calendar.mjs, main.mjs) does the I/O.
import { findLinks } from "./watch-slack.mjs";
import { getIssueSituation } from "./watch-linear.mjs";
import { wallToMs, msToWall, parseIcs } from "./ics.mjs";
import { PRIORITY_OPTIONS } from "../../filters.js";

/** @typedef {import("./ics.mjs").Occurrence} Occurrence */
/** @typedef {import("./watch-slack.mjs").SlackLink} WorkLink */
/** @typedef {import("./watch-slack.mjs").WorkItem} WorkItem */
/** @typedef {import("./verdict.mjs").SkillLists} SkillLists */
/** @typedef {import("./watch-linear.mjs").IssueSnapshotItem} IssueSnapshotItem */
// What an event's button does: write my standup in a new Claude tab, run a skill on a linked item
// (or a free block's issue), open a link (its notes, its call, the event, a linked item), prepare
// for it in a new Claude tab (the model's pick), or nothing.
/**
 * @typedef {{ kind: "standup" }
 *   | { kind: "skill", skill: string, link: WorkLink }
 *   | { kind: "open", url: string, target: "notes" | "join" | "event" | "item" }
 *   | { kind: "prep" }
 *   | { kind: "none" }} CalendarAction
 */
// source: the rules'; the model's; or waiting: the rules can't tell and the model has not answered yet.
/** @typedef {"rule" | "model" | "waiting"} ActionSource */
// An event the panel shows. standupSince: a standup's previous one (or a day before), what its
// summary covers. why: the action's reason, in violet.
/**
 * @typedef {Occurrence & {
 *   day: "today" | "tomorrow", joinUrl: string | null, notesUrl: string | null, links: WorkLink[], standupSince: string | null,
 *   action: CalendarAction, why: string | null, actionSource: ActionSource,
 * }} CalendarEvent
 */
// Free time today between busy events. link: the issue that fits it (with its title), skill: what runs on it.
/** @typedef {{ id: string, start: string, end: string, link: WorkLink | null, title: string | null, skill: string | null, why: string | null }} FreeBlock */

const DAY_MS = 86_400_000;
const MINUTE_MS = 60_000;
// The days before today a standup looks back for the one before it.
const LOOKBACK_DAYS = 7;
// Free blocks: working hours on weekdays, and how long a gap is worth a suggestion.
const WORKDAY_START_HOUR = 9;
const WORKDAY_END_HOUR = 18;
const MIN_FREE_MINUTES = 60;
const WEEKEND = [0, 6];
const MAX_DESCRIPTION = 1_000;
const STANDUP_TITLE = /(?<![\w-])(?:stand-?up|daily|sync-up)(?![\w-])/i;
const URL_IN_TEXT = /https?:\/\/[^\s<>"')\]]+/g;
// Video call links: Meet, Zoom meetings, Teams, Webex, Whereby.
const JOIN_URL = /^https?:\/\/(?:meet\.google\.com\/|[\w-]+\.zoom\.us\/(?:j|my|w)\/|zoom\.us\/(?:j|my|w)\/|teams\.microsoft\.com\/l\/meetup-join|teams\.live\.com\/meet|[\w-]+\.webex\.com\/|whereby\.com\/)/i;
// Links an invite adds that are no notes: help pages, dial-in lists, redirects.
const NOISE_URL = /^https?:\/\/(?:support\.google\.com|tel\.meet|aka\.ms|go\.microsoft\.com|www\.google\.com\/url|calendar\.google\.com|[\w-]*\.?zoom\.us\/u\/)/i;
// Where Google's and Outlook's added call details start: the description ends there.
const INVITE_FOOTER = /\n?(?:-::~[:~]+-?|_{10,})[\s\S]*$/;
const TAG = /<[^>]+>/g;
const LINK_TAG = /<a\s[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi;
const BREAK_TAG = /<br\s*\/?>|<\/p>/gi;
/** @type {string[]} */
const FOCUS_SITUATIONS = ["inProgress", "todo"];

/** @param {string} title */
export const isStandupTitle = (title) => STANDUP_TITLE.test(title);

/** @param {{ ms: number, timeZone: string }} params */
const startOfDay = ({ ms, timeZone }) => wallToMs({ wall: { ...msToWall({ ms, timeZone }), hour: 0, minute: 0, second: 0 }, timeZone });

/** @param {{ dayMs: number, days: number, timeZone: string }} params A day's midnight days later (DST-safe). */
const addDays = ({ dayMs, days, timeZone }) => startOfDay({ ms: dayMs + days * DAY_MS + DAY_MS / 2, timeZone });

/** @param {number} ms */
const iso = (ms) => new Date(ms).toISOString();

// The days the watcher reads: today and tomorrow in the machine's zone, and the week before for the
// standup before today's.
/** @param {{ now: string, timeZone: string }} params @returns {{ lookback: string, today: string, tomorrow: string, end: string }} */
export function getCalendarWindow({ now, timeZone }) {
  const today = startOfDay({ ms: Date.parse(now), timeZone });
  return {
    lookback: iso(addDays({ dayMs: today, days: -LOOKBACK_DAYS, timeZone })), today: iso(today),
    tomorrow: iso(addDays({ dayMs: today, days: 1, timeZone })), end: iso(addDays({ dayMs: today, days: 2, timeZone })),
  };
}

// A description as people wrote it: HTML turned to text (a link keeps its address), the call details
// Google and Outlook add cut off.
/** @param {string} text */
const cleanDescription = (text) => text
  .replace(LINK_TAG, (_all, href, label) => (label.includes(href) ? label : `${label} ${href}`))
  .replace(BREAK_TAG, "\n").replace(TAG, "").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
  .replace(INVITE_FOOTER, "").trim().slice(0, MAX_DESCRIPTION);

/** @param {string} text */
const urlsIn = (text) => [...text.matchAll(URL_IN_TEXT)].map((m) => m[0].replace(/[.,;:]+$/, ""));

// The event's call link: in its location, its URL or anywhere in its description.
/** @param {Occurrence} o @returns {string | null} */
const findJoinUrl = (o) => [o.location, o.url ?? "", o.description].flatMap(urlsIn).find((url) => JOIN_URL.test(url)) ?? null;

// The first link in what people wrote that is no call and no invite noise: its notes or doc.
/** @param {string} description @returns {string | null} */
const findNotesUrl = (description) => urlsIn(description).find((url) => !JOIN_URL.test(url) && !NOISE_URL.test(url)) ?? null;

// Where a link shows first in the text: its ref or its url, else (a branch, a title) at the end.
/** @param {{ link: WorkLink, text: string }} params */
const positionOf = ({ link, text }) => Math.min(...[link.ref, link.url].map((s) => text.indexOf(s)).filter((i) => i >= 0), text.length);

// My work an event names, the way Slack messages link to it (no bare #n: an event has no channel),
// in the order the event names it.
/** @param {{ text: string, workItems: WorkItem[] }} params @returns {WorkLink[]} */
const findEventLinks = ({ text, workItems }) => findLinks({
  message: { channel: "", channelName: "", isDm: false, ts: "0", threadTs: null, user: null, userName: "", isBot: false, text, editedTs: null, permalink: null },
  items: workItems, channelRepos: [],
}).sort((a, b) => positionOf({ link: a, text }) - positionOf({ link: b, text }));

/** @param {{ link: WorkLink, skills: SkillLists }} params */
const caseDefaultOf = ({ link, skills }) => (link.kind === "issue" ? skills.linear : skills.github).defaults[link.situation] ?? null;

// The rules' action: a standup; a linked item's case default (the first item); its notes, its call or
// its own link. null: the rules can't tell, the model may.
/**
 * @param {{ title: string, links: WorkLink[], notesUrl: string | null, joinUrl: string | null, url: string | null, skills: SkillLists }} params
 * @returns {{ action: CalendarAction, why: string | null } | null}
 */
function getRuleAction({ title, links, notesUrl, joinUrl, url, skills }) {
  if (isStandupTitle(title)) return { action: { kind: "standup" }, why: "Write your standup from what changed" };
  const [first] = links;
  if (first) {
    const skill = caseDefaultOf({ link: first, skills });
    const why = `Has ${links.map((l) => l.ref).join(", ")}`;
    return { action: skill ? { kind: "skill", skill, link: first } : { kind: "open", url: first.url, target: "item" }, why };
  }
  if (notesUrl) return { action: { kind: "open", url: notesUrl, target: "notes" }, why: "Notes in the invite" };
  if (joinUrl) return { action: { kind: "open", url: joinUrl, target: "join" }, why: null };
  if (url) return { action: { kind: "open", url, target: "event" }, why: null };
  return null;
}

// A standup covers what changed since the standup before it (within the week read), else a day.
/** @param {{ occurrence: Occurrence, occurrences: Occurrence[] }} params */
const getStandupSince = ({ occurrence, occurrences }) => {
  const before = occurrences.filter((o) => o.start < occurrence.start && isStandupTitle(o.title)).map((o) => o.start).sort();
  return before[before.length - 1] ?? iso(Date.parse(occurrence.start) - DAY_MS);
};

/** @param {number} priority */
const priorityRank = (priority) => (priority > 0 ? priority : Number.MAX_SAFE_INTEGER);

// The issue a free block fits: my top Todo or In Progress one by priority (In Progress first on a
// tie, then the one updated last), with the model's pick for it, else its case default.
/**
 * @param {{ issues: IssueSnapshotItem[], picks: Record<string, { skill: string }>, skills: SkillLists }} params
 * @returns {Pick<FreeBlock, "link" | "title" | "skill" | "why">}
 */
function pickFocusIssue({ issues, picks, skills }) {
  const ranked = issues.map((issue) => ({ issue, situation: getIssueSituation(issue) }))
    .filter((c) => FOCUS_SITUATIONS.includes(c.situation))
    .sort((a, b) => priorityRank(a.issue.priority) - priorityRank(b.issue.priority)
      || FOCUS_SITUATIONS.indexOf(a.situation) - FOCUS_SITUATIONS.indexOf(b.situation)
      || b.issue.updatedAt.localeCompare(a.issue.updatedAt));
  const top = ranked[0];
  if (!top) return { link: null, title: null, skill: null, why: null };
  const { issue, situation } = top;
  const link = { kind: /** @type {const} */ ("issue"), url: issue.url, ref: issue.identifier, repo: issue.team, situation };
  const priority = PRIORITY_OPTIONS.find((p) => p.value === issue.priority && p.value > 0)?.label.toLowerCase();
  const stage = situation === "todo" ? "planned" : "in progress";
  return {
    link, title: issue.title, skill: picks[issue.url]?.skill ?? skills.linear.defaults[situation] ?? null,
    why: `Fits ${issue.identifier}: ${stage}${priority ? `, ${priority} priority` : ""}`,
  };
}

/** @param {Pick<Occurrence, "isAllDay" | "isFree">} o */
const takesTime = (o) => !o.isAllDay && !o.isFree;

// Today's gaps of MIN_FREE_MINUTES or more between busy events, within working hours on a weekday,
// from now on. A block's id is its gap's start, so it stays the same as now moves into it.
/** @param {{ occurrences: Occurrence[], now: string, timeZone: string }} params @returns {{ id: string, start: string, end: string }[]} */
function findFreeBlocks({ occurrences, now, timeZone }) {
  const nowMs = Date.parse(now);
  const today = msToWall({ ms: nowMs, timeZone });
  if (WEEKEND.includes(new Date(Date.UTC(today.year, today.month - 1, today.day)).getUTCDay())) return [];
  const workStart = wallToMs({ wall: { ...today, hour: WORKDAY_START_HOUR, minute: 0, second: 0 }, timeZone });
  const workEnd = wallToMs({ wall: { ...today, hour: WORKDAY_END_HOUR, minute: 0, second: 0 }, timeZone });
  const busy = occurrences.filter(takesTime).map((o) => ({ start: Date.parse(o.start), end: Date.parse(o.end) }))
    .filter((b) => b.end > workStart && b.start < workEnd).sort((a, b) => a.start - b.start);
  /** @type {{ id: string, start: string, end: string }[]} */
  const blocks = [];
  let cursor = workStart;
  for (const gap of [...busy, { start: workEnd, end: workEnd }]) {
    const from = Math.max(cursor, nowMs);
    if (gap.start - from >= MIN_FREE_MINUTES * MINUTE_MS) blocks.push({ id: `free@${iso(cursor)}`, start: iso(from), end: iso(gap.start) });
    cursor = Math.max(cursor, gap.end);
  }
  return blocks;
}

// Today's and tomorrow's events with their links and the rules' actions (waiting where the rules
// can't tell), and today's free blocks with the issue that fits them. occurrences: the window read,
// from the week before on.
/**
 * @param {{ occurrences: Occurrence[], now: string, timeZone: string, workItems: WorkItem[], skills: SkillLists,
 *   issues: IssueSnapshotItem[], picks: Record<string, { skill: string }> }} params
 * @returns {{ events: CalendarEvent[], freeBlocks: FreeBlock[] }}
 */
export function toCalendarDay({ occurrences, now, timeZone, workItems, skills, issues, picks }) {
  const window = getCalendarWindow({ now, timeZone });
  /** @param {Occurrence} o @returns {CalendarEvent["day"] | null} */
  const dayOf = (o) => {
    if (o.end <= window.today && o.start < window.today) return null;
    if (o.start < window.tomorrow) return "today";
    return o.start < window.end ? "tomorrow" : null;
  };
  /** @type {CalendarEvent[]} */
  const events = [];
  for (const o of occurrences) {
    const day = dayOf(o);
    if (!day) continue;
    const description = cleanDescription(o.description);
    const links = findEventLinks({ text: `${o.title}\n${description}`, workItems });
    const joinUrl = findJoinUrl(o);
    const notesUrl = findNotesUrl(description);
    const rule = getRuleAction({ title: o.title, links, notesUrl, joinUrl, url: o.url, skills });
    events.push({
      ...o, description, day, joinUrl, notesUrl, links,
      standupSince: isStandupTitle(o.title) ? getStandupSince({ occurrence: o, occurrences }) : null,
      action: rule?.action ?? { kind: "none" }, why: rule?.why ?? null, actionSource: rule ? "rule" : "waiting",
    });
  }
  const focus = pickFocusIssue({ issues, picks, skills });
  const todays = events.filter((e) => e.day === "today");
  const freeBlocks = findFreeBlocks({ occurrences: todays, now, timeZone }).map((block) => ({ ...block, ...focus }));
  return { events, freeBlocks };
}

// ---------- fetching the feed ----------

// The feed is fetched at most this often; between fetches, the last one read is used again.
export const CALENDAR_FETCH_MINUTES = 15;
const HTTP_OK = 200;
const HTTP_NOT_MODIFIED = 304;
const HTTP_NOT_FOUND = 404;
const HTTP_GONE = 410;
const DENIED_STATUSES = [401, 403];
const FEED_PROTOCOLS = ["https:", "http:"];

// Why a fetch failed. badUrl: no http(s) or webcal address. notFound, denied: the address no longer
// works (reset, unpublished). http: another status. badIcs: the answer is no calendar. timeout, network.
// unreadable: the address file could not be read.
/** @typedef {"badUrl" | "notFound" | "denied" | "http" | "badIcs" | "timeout" | "network" | "unreadable"} CalendarFailure */
/** @type {CalendarFailure[]} */
const CALENDAR_FAILURES = ["badUrl", "notFound", "denied", "http", "badIcs", "timeout", "network", "unreadable"];

// A failure reason saved in calendar.json, read back safely.
/** @param {unknown} value @returns {CalendarFailure | null} */
export const readCalendarFailure = (value) => CALENDAR_FAILURES.find((f) => f === value) ?? null;
/**
 * @typedef {{ status: "success", name: string | null, events: import("./ics.mjs").IcsEvent[], etag: string | null, lastModified: string | null }
 *   | { status: "notModified" }
 *   | { status: "failed", reason: CalendarFailure, message: string }} CalendarResponse
 */
// The last calendar read, kept between checks. urlKey: a hash of the address (the address itself stays
// in its secret file); etag and lastModified ask the server for changes only.
/**
 * @typedef {{ urlKey: string, name: string | null, events: import("./ics.mjs").IcsEvent[], fetchedAt: string, etag: string | null,
 *   lastModified: string | null }} CalendarSource
 */
// When the watcher last tried which address, so a failing one is not fetched every check either.
/** @typedef {{ urlKey: string, attemptedAt: string }} CalendarFetchState */

// The address the watcher fetches: http(s) as pasted, webcal(s) (Apple's and Outlook's) as https.
/** @param {string} text @returns {{ status: "success", url: string } | { status: "failed", reason: "badUrl" }} */
export function toFeedUrl(text) {
  const pasted = text.trim().replace(/^webcals?:\/\//i, "https://");
  try {
    const url = new URL(pasted);
    return FEED_PROTOCOLS.includes(url.protocol) && url.hostname ? { status: "success", url: pasted } : { status: "failed", reason: "badUrl" };
  } catch {
    return { status: "failed", reason: "badUrl" };
  }
}

// The feed's answer: its calendar, unchanged since the last fetch, or why it failed.
/** @param {{ httpStatus: number, body: string, etag: string | null, lastModified: string | null }} params @returns {CalendarResponse} */
export function readCalendarResponse({ httpStatus, body, etag, lastModified }) {
  if (httpStatus === HTTP_NOT_MODIFIED) return { status: "notModified" };
  if (httpStatus === HTTP_NOT_FOUND || httpStatus === HTTP_GONE) return { status: "failed", reason: "notFound", message: `The calendar answered ${httpStatus}` };
  if (DENIED_STATUSES.includes(httpStatus)) return { status: "failed", reason: "denied", message: `The calendar answered ${httpStatus}` };
  if (httpStatus !== HTTP_OK) return { status: "failed", reason: "http", message: `The calendar answered ${httpStatus}` };
  const parsed = parseIcs(body);
  if (!parsed.isCalendar) return { status: "failed", reason: "badIcs", message: "The address answered with something that is no calendar" };
  return { status: "success", name: parsed.name, events: parsed.events, etag, lastModified };
}

// A fetch that threw: it took too long, or the network failed.
/** @param {unknown} error @returns {CalendarFailure} */
export const toFetchFailure = (error) => {
  const name = /** @type {{ name?: unknown }} */ (error && typeof error === "object" ? error : {}).name;
  return name === "TimeoutError" || name === "AbortError" ? "timeout" : "network";
};

// The calendar after a fetch: the new one, the same one (unchanged), or the last one read when the
// fetch failed, with why. A failure on another address keeps nothing of the old one.
/**
 * @param {{ source: CalendarSource | null, response: CalendarResponse, urlKey: string, now: string }} params
 * @returns {{ source: CalendarSource | null, lastError: CalendarFailure | null }}
 */
export function nextCalendarSource({ source, response, urlKey, now }) {
  const same = source?.urlKey === urlKey ? source : null;
  switch (response.status) {
    case "success": return {
      source: { urlKey, name: response.name, events: response.events, fetchedAt: now, etag: response.etag, lastModified: response.lastModified }, lastError: null,
    };
    case "notModified": return { source: same ? { ...same, fetchedAt: now } : null, lastError: null };
    case "failed": return { source: same, lastError: response.reason };
    default: {
      /** @type {never} */
      const unknownStatus = response;
      return unknownStatus;
    }
  }
}

// Whether this check fetches the feed: a new address at once, else CALENDAR_FETCH_MINUTES after the last try.
/** @param {{ state: CalendarFetchState | null, urlKey: string, now: string }} params */
export const shouldFetchCalendar = ({ state, urlKey, now }) => !state || state.urlKey !== urlKey
  || Date.parse(now) - Date.parse(state.attemptedAt) >= CALENDAR_FETCH_MINUTES * MINUTE_MS;

// ---------- macOS notifications held in a meeting ----------

/** @typedef {{ title: string, subtitle: string, body: string }} MacNotification */
// A held alert or Slack item waiting to be notified once the meeting ends.
/** @typedef {{ kind: "alert" | "slack", id: string, notification: MacNotification }} PendingNotification */

const MAX_SUBTITLE = 120;
// The held notifications the summary's body names; the count names them all.
const MAX_NAMED = 3;

// What macOS shows for an alert on a PR or issue, and for a Slack message.
/** @param {import("./watch.mjs").Alert} alert @returns {MacNotification} */
export const toAlertNotification = (alert) => ({
  title: `${alert.ref} · ${alert.repo}`, subtitle: alert.title.slice(0, MAX_SUBTITLE), body: alert.verdict?.reason ?? "",
});
/** @param {import("./watch-slack.mjs").SlackItem} item @returns {MacNotification} */
export const toSlackNotification = (item) => ({
  title: `${item.author} · ${item.isDm ? "DM" : `#${item.channelName}`}`, subtitle: item.verdict?.reason ?? "", body: item.text.slice(0, MAX_SUBTITLE),
});

// The alerts and Slack items held during a meeting (heldAt) that still need me and were not notified.
/**
 * @param {{ alerts: import("./watch.mjs").Alert[], slackItems: import("./watch-slack.mjs").SlackItem[] }} params
 * @returns {PendingNotification[]}
 */
export function getPendingNotifications({ alerts, slackItems }) {
  /** @param {{ verdict: { needsYou: boolean } | null, notifiedAt: string | null, heldAt?: string | null }} item */
  const isPending = (item) => Boolean(item.heldAt) && !item.notifiedAt && Boolean(item.verdict?.needsYou);
  return [
    ...alerts.filter(isPending).map((alert) => ({ kind: /** @type {const} */ ("alert"), id: alert.id, notification: toAlertNotification(alert) })),
    ...slackItems.filter(isPending).map((item) => ({ kind: /** @type {const} */ ("slack"), id: item.id, notification: toSlackNotification(item) })),
  ];
}

// What macOS shows once the meeting ends: a single held one as it was, more as one summary, like the panel.
/** @param {{ pending: PendingNotification[], meetingTitle: string | null }} params @returns {MacNotification | null} */
export function toReleasedNotification({ pending, meetingTitle }) {
  const [first] = pending;
  if (!first) return null;
  if (pending.length === 1) return first.notification;
  return {
    title: `${pending.length} updates while you were in ${meetingTitle ?? "a meeting"}`,
    subtitle: pending.slice(0, MAX_NAMED).map((p) => p.notification.title).join(" · ").slice(0, MAX_SUBTITLE),
    body: pending.slice(0, MAX_NAMED).map((p) => p.notification.body || p.notification.subtitle).join(" · "),
  };
}

// Whether I am in a meeting now: a timed event, not shown as free, with someone besides me invited,
// that has started and not ended. A block of my own (lunch, focus, a reminder) is no meeting, busy
// or not. The meeting, or null.
/**
 * @param {{ events: Pick<Occurrence, "start" | "end" | "isAllDay" | "isFree" | "hasOtherAttendees" | "title" | "id">[], now: string }} params
 */
export function isInMeeting({ events, now }) {
  return events.find((e) => takesTime(e) && e.hasOtherAttendees && e.start <= now && now < e.end) ?? null;
}
