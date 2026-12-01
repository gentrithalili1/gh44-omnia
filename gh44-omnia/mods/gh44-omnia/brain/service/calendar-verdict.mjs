// What to do about an event the rules can't place (no standup, no linked work, no link): the model's
// prompt for a batch of them and its answer, and which ones get asked this check. Calendar calls come
// last in the check's budget. Only titles, descriptions, times and attendee counts go to the model,
// never who the attendees are. Pure, so tests/ can load it; the watcher (main.mjs) runs the model.
import { fence, DATA_RULE, MAX_REASON_WORDS, MAX_REASON_CHARS } from "./verdict.mjs";

/** @typedef {import("./watch-calendar.mjs").CalendarEvent} CalendarEvent */
// standup: write my standup; prep: prepare for it in a new Claude tab; open: its link; none: nothing.
/** @typedef {"standup" | "prep" | "open" | "none"} CalendarVerdictAction */
/** @typedef {{ action: CalendarVerdictAction, reason: string }} CalendarVerdict */

/** @type {CalendarVerdictAction[]} */
const ACTIONS = ["standup", "prep", "open", "none"];
// Events per model call.
const BATCH_SIZE = 10;
const MAX_DESCRIPTION_TEXT = 400;
const MINUTE_MS = 60_000;

// The key a verdict is cached by: the event's version (ics.mjs eventVersion: uid, sequence and
// LAST-MODIFIED or a hash of its content); every occurrence of a recurring event shares it.
/** @param {{ version: string }} event */
export const calendarVerdictKey = (event) => event.version;

/** @param {CalendarEvent} event */
const linkOf = (event) => event.url ?? event.joinUrl ?? event.notesUrl;

/** @param {CalendarEvent} event */
const describeEvent = (event) => {
  const minutes = Math.round((Date.parse(event.end) - Date.parse(event.start)) / MINUTE_MS);
  return [
    `- id ${event.id} · ${event.day} · ${event.isAllDay ? "all day" : `${minutes} min`} · ${event.attendeeCount} attendees${linkOf(event) ? " · has a link" : ""}`,
    `  Title: ${fence(event.title)}`,
    ...(event.description ? [`  Description: ${fence(event.description.slice(0, MAX_DESCRIPTION_TEXT))}`] : []),
  ].join("\n");
};

// One prompt for a batch of events: what to decide, the actions, and each event.
/** @param {{ events: CalendarEvent[] }} params @returns {string} */
export function buildCalendarPrompt({ events }) {
  return [
    "Decide for each calendar event below what would help the engineer before it. Answer with one JSON array, one object per event, and nothing else:",
    '[{"id": "<the event id>", "action": "standup" | "prep" | "open" | "none", "reason": "<8 words at most>"}]',
    "",
    "- standup: a status meeting where they tell the team what they did and will do.",
    "- prep: a meeting worth preparing for (a review, a planning, an interview, a demo).",
    "- open: open the event's link (only when it has one).",
    "- none: nothing to do (lunch, a social, a reminder, focus time).",
    DATA_RULE,
    "",
    "Events:",
    ...events.map(describeEvent),
  ].join("\n");
}

/** @param {string} text @returns {unknown[]} */
const parseArray = (text) => {
  const match = text.match(/\[[\s\S]*\]/);
  if (!match) return [];
  try {
    const parsed = JSON.parse(match[0]);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
};

/** @param {string} reason */
const cutReason = (reason) => reason.trim().split(/\s+/).slice(0, MAX_REASON_WORDS).join(" ").slice(0, MAX_REASON_CHARS);

// The model's answer for a batch: a verdict per event id it answered well. open on an event without
// a link is none. Events it skipped or garbled are left out.
/** @param {{ text: string, events: CalendarEvent[] }} params @returns {Record<string, CalendarVerdict>} */
export function parseCalendarVerdicts({ text, events }) {
  /** @type {Record<string, CalendarVerdict>} */
  const verdicts = {};
  for (const raw of parseArray(text)) {
    const answer = /** @type {Record<string, unknown>} */ (raw && typeof raw === "object" ? raw : {});
    const event = events.find((e) => e.id === answer.id);
    const action = ACTIONS.find((a) => a === answer.action);
    if (!event || !action || typeof answer.reason !== "string") continue;
    verdicts[event.id] = { action: action === "open" && !linkOf(event) ? "none" : action, reason: cutReason(answer.reason) };
  }
  return verdicts;
}

// An event with the model's action and reason.
/** @param {{ event: CalendarEvent, verdict: CalendarVerdict }} params @returns {CalendarEvent} */
export function applyCalendarVerdict({ event, verdict }) {
  /** @returns {CalendarEvent["action"]} */
  const toAction = () => {
    switch (verdict.action) {
      case "standup": return { kind: "standup" };
      case "prep": return { kind: "prep" };
      case "open": {
        const url = linkOf(event);
        return url ? { kind: "open", url, target: url === event.joinUrl ? "join" : "event" } : { kind: "none" };
      }
      case "none": return { kind: "none" };
      default: {
        /** @type {never} */
        const unknownAction = verdict.action;
        return unknownAction;
      }
    }
  };
  return { ...event, action: toAction(), why: verdict.reason || null, actionSource: "model" };
}

// This check's calendar questions: waiting events without a verdict for their version, in batches of
// BATCH_SIZE, as many as the calls left. The rest wait for a later check.
/**
 * @param {{ events: CalendarEvent[], verdicts: Record<string, CalendarVerdict>, callsLeft: number }} params
 * @returns {{ batches: CalendarEvent[][] }}
 */
export function pickCalendarWork({ events, verdicts, callsLeft }) {
  const undecided = events.filter((e) => e.actionSource === "waiting");
  // One question per event version: occurrences of a recurring event are asked once.
  const open = undecided.filter((e, i) => !verdicts[calendarVerdictKey(e)] && undecided.findIndex((o) => o.version === e.version) === i);
  /** @type {CalendarEvent[][]} */
  const batches = [];
  for (let at = 0; at < open.length && batches.length < Math.max(0, callsLeft); at += BATCH_SIZE) batches.push(open.slice(at, at + BATCH_SIZE));
  return { batches };
}
