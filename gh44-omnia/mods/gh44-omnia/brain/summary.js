// The violet line at the top of the GitHub, Linear and Slack lists: what needs you there, from the AI
// watcher's alerts, picks and Slack verdicts, without another model call.
// Pure, so tests/ can load it without Herdr.
import { shortSkill } from "../settings.js";
import { getStartsIn } from "../calendar/events.js";

/** @typedef {import("./service/watch.mjs").Alert} Alert */
/** @typedef {import("./service/watch.mjs").EventKind} EventKind */
/** @typedef {{ ref: string, url: string, groupId: string, createdAt: string | null }} GithubSummaryRow */
// pick: the row's main skill when the model picked it, else null.
/** @typedef {{ ref: string, url: string, defaultSkill: string | null, pick: string | null }} LinearSummaryRow */

// The line fits one row of the panel.
const MAX_SUMMARY = 140;
const DAY_MS = 86_400_000;
// A PR waiting on my review this long gets a mention.
const WAIT_MIN_DAYS = 1;
// The event an alert is told by: the most pressing one it has.
/** @type {EventKind[]} */
const EVENT_ORDER = [
  "changesRequested", "ciFailed", "conflicts", "newComment", "newReview", "approved", "reviewRequested", "assigned", "stateChanged",
  "descriptionChanged", "ciRecovered", "merged", "closed",
];

// An alert in a few words: "new comments", "can merge", "moved to In Review".
/** @param {{ alert: Alert, groupId: string | null }} params */
function describeAlert({ alert, groupId }) {
  const kind = EVENT_ORDER.find((k) => alert.events.some((e) => e.kind === k));
  const count = alert.events.filter((e) => e.kind === kind).length;
  switch (kind) {
    case "newComment": return count === 1 ? "new comment" : "new comments";
    case "newReview": return "new review";
    case "changesRequested": return "changes requested";
    case "approved": return groupId === "merge" ? "can merge" : "approved";
    case "ciFailed": return "checks failing";
    case "ciRecovered": return "checks passing";
    case "conflicts": return "has conflicts";
    case "merged": return "merged";
    case "closed": return "closed";
    case "reviewRequested": return "wants your review";
    case "stateChanged": return `moved to ${[...alert.events].reverse().find((e) => e.kind === kind)?.text ?? "another state"}`;
    case "descriptionChanged": return "description changed";
    case "assigned": return "assigned to you";
    case undefined: return "changed";
    default: {
      /** @type {never} */
      const unknownKind = kind;
      return unknownKind;
    }
  }
}

const ELLIPSIS = "…";

// Sentences up to MAX_SUMMARY: whole items only; a sentence whose items don't fit leaves. The very
// first item, when it alone is too long, is cut with an ellipsis instead.
/** @param {{ head: string, items: string[], separator: string }[]} sentences @returns {string | null} */
function fitSentences(sentences) {
  /** @type {string[]} */
  const done = [];
  for (const sentence of sentences) {
    /** @type {string[]} */
    const fitting = [];
    for (const item of sentence.items) {
      const next = `${sentence.head}${[...fitting, item].join(sentence.separator)}.`;
      if ([...done, next].join(" ").length > MAX_SUMMARY) break;
      fitting.push(item);
    }
    if (fitting.length > 0) done.push(`${sentence.head}${fitting.join(sentence.separator)}.`);
    const first = sentence.items[0];
    if (done.length === 0 && first !== undefined) {
      return `${sentence.head}${first}`.slice(0, MAX_SUMMARY - ELLIPSIS.length) + ELLIPSIS;
    }
  }
  return done.length > 0 ? done.join(" ") : null;
}

// "2 need you: #1291 new comments, #1279 can merge": the alerts on the shown rows, in the order given.
/** @param {{ alerts: Alert[], groupOf: (url: string) => string | null | undefined }} params */
function needsYou({ alerts, groupOf }) {
  const shown = alerts.filter((a) => groupOf(a.url) !== undefined);
  const head = `${shown.length} ${shown.length === 1 ? "needs" : "need"} you: `;
  return { head, items: shown.map((a) => `${a.ref} ${describeAlert({ alert: a, groupId: groupOf(a.url) ?? null })}`), separator: ", " };
}

// A GitHub list's summary: what needs you, then the PR waiting longest on your review. now: ms.
/** @param {{ rows: GithubSummaryRow[], alerts: Alert[], now: number }} params @returns {string | null} */
export function getGithubSummary({ rows, alerts, now }) {
  /** @param {string} url */
  const groupOf = (url) => rows.find((r) => r.url === url)?.groupId;
  const waiting = rows
    .filter((r) => r.groupId === "review" && !alerts.some((a) => a.url === r.url))
    .map((r) => ({ ref: r.ref, days: Math.floor((now - Date.parse(r.createdAt ?? "")) / DAY_MS) }))
    .filter((r) => Number.isFinite(r.days) && r.days >= WAIT_MIN_DAYS)
    .sort((a, b) => b.days - a.days)
    .slice(0, 1)
    .map((r) => `${r.ref} waits on your review ${r.days} ${r.days === 1 ? "day" : "days"}`);
  return fitSentences([needsYou({ alerts, groupOf }), { head: "", items: waiting, separator: ". " }]);
}

// What the model's pick says against the case default: "can skip planning", "needs clarifying".
/** @param {{ pick: string, defaultSkill: string | null }} params */
function describePick({ pick, defaultSkill }) {
  const isPlanDefault = defaultSkill !== null && shortSkill(defaultSkill) === "plan";
  switch (shortSkill(pick)) {
    case "clarify": return "needs clarifying";
    case "plan": return "needs a plan";
    case "implement": return isPlanDefault ? "can skip planning" : "is ready to implement";
    case "ask": return "only needs an answer";
    case "code-review": return "needs your review";
    case "address-review": return "has review to address";
    default: return `fits ${shortSkill(pick)}`;
  }
}

// A Linear list's summary: what needs you, then each issue where the model's pick differs from its
// case default.
/** @param {{ rows: LinearSummaryRow[], alerts: Alert[] }} params @returns {string | null} */
export function getLinearSummary({ rows, alerts }) {
  /** @param {string} url */
  const groupOf = (url) => (rows.some((r) => r.url === url) ? null : undefined);
  const picks = rows.flatMap((r) => (r.pick && r.pick !== r.defaultSkill ? [`${r.ref} ${describePick({ pick: r.pick, defaultSkill: r.defaultSkill })}`] : []));
  return fitSentences([needsYou({ alerts, groupOf }), { head: "", items: picks, separator: ". " }]);
}

// The Slack list's summary: what needs you now, how many people ask you something, what was decided
// on your work.
/** @param {{ items: import("./service/watch-slack.mjs").SlackItem[] }} params @returns {string | null} */
export function getSlackSummary({ items }) {
  const now = items.flatMap((i) => (i.verdict?.needsYou && i.verdict.urgency === "now" ? [i.verdict.reason] : []));
  const askers = new Set(items.filter((i) => i.verdict?.needsYou && i.verdict.intent === "asksYou").map((i) => i.author));
  const asks = askers.size === 0 ? [] : [`${askers.size} ${askers.size === 1 ? "person asks" : "people ask"} you something`];
  const decided = [...new Set(items.filter((i) => i.verdict?.intent === "decided").flatMap((i) => i.links.map((l) => l.ref)))];
  return fitSentences([
    { head: "", items: now, separator: ". " },
    { head: "", items: asks, separator: ". " },
    { head: "Decided on ", items: decided, separator: ", " },
  ]);
}

// The next event's start told as "in 14 min" up to this far ahead, else by its time.
const SOON_MINUTES = 60;

// The Calendar list's summary: what is next today, which later meetings have my work, and when I am
// free. formatTime: a time as the panel shows it ("14:00").
/**
 * @param {{ events: import("./service/watch-calendar.mjs").CalendarEvent[], freeBlocks: import("./service/watch-calendar.mjs").FreeBlock[],
 *   now: string, formatTime: (iso: string) => string }} params
 * @returns {string | null}
 */
export function getCalendarSummary({ events, freeBlocks, now, formatTime }) {
  const today = events.filter((e) => e.day === "today" && !e.isAllDay && e.end > now);
  const [next, ...later] = today;
  /** @param {import("./service/watch-calendar.mjs").CalendarEvent} event */
  const whenOf = (event) => {
    const startsIn = getStartsIn({ start: event.start, end: event.end, now });
    if (startsIn.kind !== "in") return "now";
    return startsIn.minutes <= SOON_MINUTES ? `in ${startsIn.minutes} min` : `at ${formatTime(event.start)}`;
  };
  const linked = later.filter((e) => e.links.length > 0).map((e) => `${e.title} ${whenOf(e)} has ${e.links.map((l) => l.ref).join(", ")}`);
  return fitSentences([
    { head: "", items: next ? [`${next.title} ${whenOf(next)}`] : [], separator: ". " },
    { head: "", items: linked, separator: ". " },
    { head: "Free ", items: freeBlocks.map((b) => `${formatTime(b.start)}-${formatTime(b.end)}`), separator: ", " },
  ]);
}
