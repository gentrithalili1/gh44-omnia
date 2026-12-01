// The Calendar tab's view of the watcher's calendar.json: the groups a view and search show, the
// events Home shows and the reminders it toasts, the standup prompt, and what a row's ▾ menu runs.
// Pure, so tests/ can load it without Herdr.
import { fence, DATA_RULE } from "../brain/service/verdict.mjs";
import { isStandupTitle } from "../brain/service/watch-calendar.mjs";
import { getRunsSince } from "../brain/agent-runs.js";

/** @typedef {import("../brain/service/watch-calendar.mjs").CalendarEvent} CalendarEvent */
/** @typedef {import("../brain/service/watch-calendar.mjs").FreeBlock} FreeBlock */
/** @typedef {import("../brain/service/watch.mjs").Alert} Alert */
/** @typedef {import("../brain/alerts.js").Dismissal} Dismissal */
/** @typedef {import("../brain/service/verdict.mjs").SkillLists} SkillLists */
/** @typedef {"today" | "tomorrow"} CalendarViewId */
// A row of the tab: an event, or a free block (shown like an event, "Focus time").
/** @typedef {{ kind: "event", event: CalendarEvent } | { kind: "free", block: FreeBlock }} CalendarRow */
/** @typedef {{ id: "next" | "later" | "tomorrow", label: string, rows: CalendarRow[] }} CalendarGroup */
/** @typedef {{ checkedAt: string | null, lastError: string | null, name: string | null, events: CalendarEvent[], freeBlocks: FreeBlock[] }} CalendarFile */

/** @type {{ id: CalendarViewId, label: string }[]} */
export const CALENDAR_VIEWS = [
  { id: "today", label: "Today" },
  { id: "tomorrow", label: "Tomorrow" },
];
// Home shows an event this long before it starts; a toast reminds of it this long before.
export const HOME_SOON_MINUTES = 30;
export const REMINDER_MINUTES = 10;
const MINUTE_MS = 60_000;

// How soon a span starts, for the copy to word: it ended, it runs now, or in so many minutes (at least 1).
/**
 * @param {{ start: string, end: string, now: string }} params
 * @returns {{ kind: "past" } | { kind: "now" } | { kind: "in", minutes: number }}
 */
export function getStartsIn({ start, end, now }) {
  if (start <= now) return end > now ? { kind: "now" } : { kind: "past" };
  return { kind: "in", minutes: Math.max(1, Math.round((Date.parse(start) - Date.parse(now)) / MINUTE_MS)) };
}

/** @param {unknown} value @returns {CalendarViewId} */
export const readCalendarView = (value) => CALENDAR_VIEWS.find((v) => v.id === value)?.id ?? "today";

// The watcher's calendar.json read back safely.
/** @param {unknown} saved @returns {CalendarFile} */
export function readCalendarFile(saved) {
  const s = /** @type {Record<string, any>} */ (saved && typeof saved === "object" ? saved : {});
  return {
    checkedAt: typeof s.checkedAt === "string" ? s.checkedAt : null,
    lastError: typeof s.lastError === "string" ? s.lastError : null,
    name: typeof s.name === "string" ? s.name : null,
    events: (Array.isArray(s.events) ? s.events : []).filter((e) => e && typeof e.id === "string" && typeof e.start === "string"
      && typeof e.end === "string" && Array.isArray(e.links) && e.action && typeof e.action.kind === "string"),
    freeBlocks: (Array.isArray(s.freeBlocks) ? s.freeBlocks : []).filter((b) => b && typeof b.id === "string" && typeof b.start === "string"),
  };
}

// A row closed with ×: an event by its id and version (stable across exports: no DTSTAMP in it), a
// free block by its end. A row that changes comes back.
/** @param {CalendarRow} row @returns {Dismissal} */
export const toCalendarDismissal = (row) => (row.kind === "event"
  ? { id: row.event.id, version: row.event.version, changedAt: row.event.start }
  : { id: row.block.id, version: row.block.end, changedAt: row.block.start });

/** @param {{ row: CalendarRow, dismissed: Dismissal[] }} params */
const isDismissed = ({ row, dismissed }) => {
  const d = toCalendarDismissal(row);
  return dismissed.some((o) => o.id === d.id && o.version === d.version);
};

/** @param {{ row: CalendarRow, search: string }} params */
const isFound = ({ row, search }) => {
  const words = search.trim().toLowerCase();
  if (!words) return true;
  const text = row.kind === "event"
    ? [row.event.title, row.event.location, row.event.description, ...row.event.links.map((l) => l.ref), row.event.why ?? ""]
    : ["focus time", row.block.link?.ref ?? "", row.block.title ?? ""];
  return text.join(" ").toLowerCase().includes(words);
};

/** @param {CalendarEvent} event @returns {CalendarRow} */
export const toEventRow = (event) => ({ kind: "event", event });
/** @param {FreeBlock} block @returns {CalendarRow} */
const toFreeRow = (block) => ({ kind: "free", block });

/** @param {CalendarRow} row */
const startOf = (row) => (row.kind === "event" ? row.event.start : row.block.start);
/** @param {CalendarRow} row */
const isAllDayRow = (row) => row.kind === "event" && row.event.isAllDay;
// All-day events first, then by start.
/** @param {CalendarRow} a @param {CalendarRow} b */
const byStart = (a, b) => Number(isAllDayRow(b)) - Number(isAllDayRow(a)) || startOf(a).localeCompare(startOf(b));

// The tab's groups: Today shows Next (the first timed event that has not ended), Later today (the
// rest, all-day ones first, with the free blocks) and Tomorrow; Tomorrow shows only tomorrow. Rows
// that ended, closed with × or not matching the search leave; empty groups too.
/**
 * @param {{ events: CalendarEvent[], freeBlocks: FreeBlock[], view: CalendarViewId, search: string, dismissed: Dismissal[], now: string }} params
 * @returns {CalendarGroup[]}
 */
export function groupCalendar({ events, freeBlocks, view, search, dismissed, now }) {
  /** @param {CalendarRow} row */
  const isShown = (row) => !isDismissed({ row, dismissed }) && isFound({ row, search });
  const rows = [...events.map(toEventRow), ...freeBlocks.map(toFreeRow)].filter(isShown).sort(byStart);
  const tomorrow = rows.filter((r) => r.kind === "event" && r.event.day === "tomorrow");
  if (view === "tomorrow") return tomorrow.length > 0 ? [{ id: "tomorrow", label: "Tomorrow", rows: tomorrow }] : [];
  const today = rows.filter((r) => (r.kind === "free" || r.event.day === "today") && (r.kind === "free" ? r.block.end : r.event.end) > now);
  const next = today.find((r) => r.kind === "event" && !r.event.isAllDay);
  /** @type {CalendarGroup[]} */
  const groups = [
    { id: "next", label: "Next", rows: next ? [next] : [] },
    { id: "later", label: "Later today", rows: today.filter((r) => r !== next) },
    { id: "tomorrow", label: "Tomorrow", rows: tomorrow },
  ];
  return groups.filter((g) => g.rows.length > 0);
}

/** @param {{ event: CalendarEvent, now: string, minutes: number }} params */
const startsWithin = ({ event, now, minutes }) => {
  const until = Date.parse(event.start) - Date.parse(now);
  return !event.isAllDay && !event.isFree && until > 0 && until <= minutes * MINUTE_MS;
};

// What Home shows of the calendar: timed, busy events starting within HOME_SOON_MINUTES, not closed with ×.
/** @param {{ events: CalendarEvent[], dismissed: Dismissal[], now: string }} params @returns {CalendarEvent[]} */
export const getCalendarSoon = ({ events, dismissed, now }) => events
  .filter((event) => startsWithin({ event, now, minutes: HOME_SOON_MINUTES }) && !isDismissed({ row: toEventRow(event), dismissed }));

// A reminder toasted once per event and start.
/** @param {CalendarEvent} event */
export const reminderKey = (event) => `${event.id}@${event.start}`;

// The events to remind of now: starting within REMINDER_MINUTES, not reminded yet.
/** @param {{ events: CalendarEvent[], reminded: string[], now: string }} params @returns {CalendarEvent[]} */
export const getDueReminders = ({ events, reminded, now }) => events
  .filter((event) => startsWithin({ event, now, minutes: REMINDER_MINUTES }) && !reminded.includes(reminderKey(event)));

// ---------- the standup ----------

/** @param {import("../brain/service/watch.mjs").WatchEvent} e */
const describeChange = (e) => (e.kind === "stateChanged" ? `moved to ${e.text ?? "another state"}` : e.kind);

// The prompt of the standup tab: what changed on my PRs and issues since the standup before
// (the watcher's alerts), the agent runs since then and the agents in Herdr now, fenced as data, and
// the summary to write.
/**
 * @param {{ since: string, alerts: Alert[], runs: import("../brain/agent-runs.js").AgentRun[], agents: { name: string, status: string }[] }} params
 * @returns {string}
 */
export function buildStandupPrompt({ since, alerts, runs, agents }) {
  const changed = alerts.flatMap((alert) => {
    const recent = alert.events.filter((e) => (e.at ?? e.checkedAt) >= since);
    if (recent.length === 0) return [];
    return [`- ${alert.ref} ${fence(alert.title)}: ${[...new Set(recent.map(describeChange))].join(", ")}`];
  });
  const ran = getRunsSince({ runs, since }).map((run) => `- ${fence(run.name)}${run.ref ? ` on ${run.ref}` : ""}: started ${run.startedAt}, ${
    run.endedAt ? `${run.status} ${run.endedAt}` : "still working"}`);
  return [
    `Write my standup update from what changed since ${since}. ${DATA_RULE}`,
    "",
    "My PRs and Linear issues:",
    ...(changed.length > 0 ? changed : ["- (nothing the watcher saw)"]),
    "",
    "Agent runs since then:",
    ...(ran.length > 0 ? ran : ["- (none seen)"]),
    "",
    "Agent tabs in Herdr now:",
    ...(agents.length > 0 ? agents.map((a) => `- ${fence(a.name)} (${a.status})`) : ["- (none)"]),
    "",
    "Write a short standup I can paste: Yesterday, Today and Blockers, a few bullets each, plain words. Look at the PRs and issues with gh or Linear if you need more. Don't change any code.",
  ].join("\n");
}

// The event as a new Claude tab reads it to prepare: its title, times, description and linked work,
// fenced as data. Never who is invited.
/** @param {CalendarEvent} event */
export const getEventText = (event) => [
  `A meeting on my calendar, from ${event.start} to ${event.end}. ${DATA_RULE}`,
  `Title: ${fence(event.title)}`,
  ...(event.description ? [`Description: ${fence(event.description)}`] : []),
  ...(event.links.length > 0 ? [`My work it names: ${event.links.map((l) => `${l.ref} (${l.url})`).join(", ")}`] : []),
].join("\n");

// ---------- the ▾ menu ----------

// What a ▾ menu entry runs, as the menu hands it back to the row: "skill|<skill>|<item url>",
// "standup", "prep". Links (call, notes, event) open from the menu itself.
/** @typedef {{ kind: "skill", skill: string, url: string } | { kind: "standup" } | { kind: "prep" }} CalendarEntry */
const ENTRY_SEPARATOR = "|";

/** @param {CalendarEntry} entry */
export const toCalendarEntry = (entry) => {
  switch (entry.kind) {
    case "skill": return ["skill", entry.skill, entry.url].join(ENTRY_SEPARATOR);
    case "standup": return "standup";
    case "prep": return "prep";
    default: {
      /** @type {never} */
      const unknownKind = entry;
      return unknownKind;
    }
  }
};

/** @param {string} text @returns {CalendarEntry | null} */
export const readCalendarEntry = (text) => {
  const [kind, skill = "", ...rest] = text.split(ENTRY_SEPARATOR);
  if (kind === "standup") return { kind: "standup" };
  if (kind === "prep") return { kind: "prep" };
  if (kind === "skill" && skill && rest.length > 0) return { kind: "skill", skill, url: rest.join(ENTRY_SEPARATOR) };
  return null;
};

/** @param {{ link: import("../brain/service/watch-slack.mjs").SlackLink, skills: SkillLists }} params */
const tabNames = ({ link, skills }) => (link.kind === "issue" ? skills.linear : skills.github).names;

// An event's ▾ menu: each linked item's skills (labeled with the item), then the standup (on a
// standup), Prepare, and its call, notes and own link.
/** @param {{ event: CalendarEvent, skills: SkillLists }} params @returns {import("../row-action.js").RowMenuSection[]} */
export function getCalendarMenu({ event, skills }) {
  /** @param {{ entry: string, label: string, icon: string, url?: string | null }} params @returns {import("../row-action.js").RowMenuItem} */
  const toItem = ({ entry, label, icon, url = null }) => ({ kind: "linkEntry", entry, label, icon, tip: label, url, key: null, reason: null });
  const skillItems = event.links.flatMap((link) => tabNames({ link, skills })
    .map((skill) => toItem({ entry: toCalendarEntry({ kind: "skill", skill, url: link.url }), label: `${skill} · ${link.ref}`, icon: "play" })));
  const actions = [
    ...(isStandupTitle(event.title) || event.action.kind === "standup" ? [toItem({ entry: "standup", label: "Write the standup", icon: "play" })] : []),
    toItem({ entry: "prep", label: "Prepare in a new tab", icon: "play" }),
    ...(event.joinUrl ? [toItem({ entry: "join", label: "Join the call", icon: "link", url: event.joinUrl })] : []),
    ...(event.notesUrl ? [toItem({ entry: "notes", label: "Open the notes", icon: "link", url: event.notesUrl })] : []),
    ...(event.url ? [toItem({ entry: "event", label: "Open the event", icon: "link", url: event.url })] : []),
  ];
  return [
    ...(skillItems.length > 0 ? [{ id: /** @type {const} */ ("suggested"), title: null, items: skillItems }] : []),
    { id: /** @type {const} */ ("links"), title: null, items: actions },
  ];
}
