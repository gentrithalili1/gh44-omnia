// A calendar's ICS feed (Google's secret iCal address, Outlook's published calendar) read without a
// library: its events, and their occurrences in a time window, recurring ones expanded. Pure, so
// tests/ can load it; the watcher (calendar.mjs) fetches the feed.
//
// Read: VEVENT with DTSTART and DTEND (UTC, TZID or floating, all-day dates) or DURATION, SUMMARY,
// DESCRIPTION, LOCATION, URL, STATUS, TRANSP, Outlook's busy status, LAST-MODIFIED, SEQUENCE, ATTENDEE
// (counted; mine by email for PARTSTAT), ORGANIZER, RRULE with FREQ DAILY or WEEKLY (INTERVAL, BYDAY,
// COUNT, UNTIL), EXDATE and RECURRENCE-ID overrides. Another FREQ counts as its first occurrence only.
import { hash } from "./watch.mjs";

// A time as the feed writes it: its wall clock (date only for an all-day one) and its zone. zone
// "UTC" for a time ending in Z; null for a floating time, read in the event's zone (the machine's
// for the event's own start).
/** @typedef {{ wall: Wall, zone: string | null, isDate: boolean }} IcsTime */
/** @typedef {{ year: number, month: number, day: number, hour: number, minute: number, second: number }} Wall */
/** @typedef {{ days: number, seconds: number }} IcsDuration */
// byDay: weekdays, 0 for Sunday.
/** @typedef {{ freq: "DAILY" | "WEEKLY" | "other", interval: number, byDay: number[], count: number | null, until: IcsTime | null }} Rrule */
/** @typedef {{ email: string, partstat: string }} Attendee */
/**
 * @typedef {{
 *   uid: string, recurrenceId: IcsTime | null, sequence: number, lastModified: string | null, summary: string, description: string, location: string,
 *   url: string | null, status: string, transp: string | null, busyStatus: string | null, start: IcsTime, end: IcsTime | null,
 *   duration: IcsDuration | null, rrule: Rrule | null, exdates: IcsTime[], attendees: Attendee[], organizer: string | null,
 * }} IcsEvent
 */
// One occurrence in a window. id: the event and its original start, so an override keeps it.
// version: what a verdict and a dismissal are kept by (eventVersion). isFree: shown as free (TRANSP
// TRANSPARENT, Outlook's FREE). hasOtherAttendees: someone besides me is invited (without my email:
// more than one attendee).
/**
 * @typedef {{
 *   id: string, uid: string, version: string, title: string, description: string, location: string, url: string | null,
 *   start: string, end: string, isAllDay: boolean, attendeeCount: number, hasOtherAttendees: boolean, organizer: string | null,
 *   isFree: boolean,
 * }} Occurrence
 */

const DAY_MS = 86_400_000;
const SECOND_MS = 1_000;
// Occurrences a rule is walked through before it gives up: years of a daily standup fit.
const MAX_RULE_STEPS = 20_000;
const WEEKDAYS = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];
const MONDAY = 1;
const DAYS_PER_WEEK = 7;
// Outlook's busy status that shows the time as free.
const FREE_STATUS = "FREE";
// Outlook's own zone names, the ones its published calendars use most.
/** @type {Record<string, string>} */
const WINDOWS_ZONES = {
  "W. Europe Standard Time": "Europe/Berlin", "Central Europe Standard Time": "Europe/Budapest", "Romance Standard Time": "Europe/Paris",
  "Central European Standard Time": "Europe/Warsaw", "GMT Standard Time": "Europe/London", "Greenwich Standard Time": "Atlantic/Reykjavik",
  "E. Europe Standard Time": "Europe/Chisinau", "FLE Standard Time": "Europe/Kiev", "GTB Standard Time": "Europe/Bucharest",
  "Eastern Standard Time": "America/New_York", "Central Standard Time": "America/Chicago", "Mountain Standard Time": "America/Denver",
  "Pacific Standard Time": "America/Los_Angeles", "India Standard Time": "Asia/Kolkata", "Tokyo Standard Time": "Asia/Tokyo",
  "AUS Eastern Standard Time": "Australia/Sydney", UTC: "UTC", "Coordinated Universal Time": "UTC",
};

/** @param {string} text */
const unfold = (text) => text.replace(/\r\n/g, "\n").replace(/\r/g, "\n").replace(/\n[ \t]/g, "");

/** @param {string} text */
const unescapeText = (text) => text.replace(/\\([\\;,nN])/g, (_all, c) => (c === "n" || c === "N" ? "\n" : c));

// "NAME;KEY=value;KEY2="a:b":value": its name, params and value, split at the first colon outside quotes.
/** @param {string} line @returns {{ name: string, params: Record<string, string>, value: string } | null} */
function parseLine(line) {
  let isQuoted = false;
  let colon = -1;
  for (let i = 0; i < line.length; i += 1) {
    if (line[i] === '"') isQuoted = !isQuoted;
    if (line[i] === ":" && !isQuoted) {
      colon = i;
      break;
    }
  }
  if (colon === -1) return null;
  const [name, ...rawParams] = line.slice(0, colon).split(";");
  /** @type {Record<string, string>} */
  const params = {};
  for (const raw of rawParams) {
    const at = raw.indexOf("=");
    if (at > 0) params[raw.slice(0, at).toUpperCase()] = raw.slice(at + 1).replace(/^"|"$/g, "");
  }
  return { name: name.toUpperCase(), params, value: line.slice(colon + 1) };
}

/** @param {string} zone */
const isKnownZone = (zone) => {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: zone });
    return true;
  } catch {
    return false;
  }
};

// A TZID as Intl knows it: IANA as is (also behind a "/mozilla.org/..." prefix), Outlook's names
// mapped; an unknown one reads as floating (the machine's zone).
/** @param {string} tzid @returns {string | null} */
function resolveZone(tzid) {
  const name = tzid.trim();
  if (WINDOWS_ZONES[name]) return WINDOWS_ZONES[name];
  const iana = name.match(/[A-Za-z]+\/[A-Za-z_]+(?:\/[A-Za-z_]+)?$/)?.[0] ?? name;
  return isKnownZone(iana) ? iana : null;
}

const TIME = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?$/;

/** @param {{ value: string, params: Record<string, string> }} params @returns {IcsTime | null} */
function parseTime({ value, params }) {
  const m = TIME.exec(value.trim());
  if (!m) return null;
  const isDate = params.VALUE === "DATE" || m[4] === undefined;
  const wall = { year: Number(m[1]), month: Number(m[2]), day: Number(m[3]), hour: Number(m[4] ?? 0), minute: Number(m[5] ?? 0), second: Number(m[6] ?? 0) };
  if (isDate) return { wall, zone: null, isDate: true };
  if (m[7]) return { wall, zone: "UTC", isDate: false };
  return { wall, zone: params.TZID ? resolveZone(params.TZID) : null, isDate: false };
}

const DURATION = /^([+-])?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/;

/** @param {string} value @returns {IcsDuration | null} */
function parseDuration(value) {
  const m = DURATION.exec(value.trim());
  if (!m) return null;
  const sign = m[1] === "-" ? -1 : 1;
  return {
    days: sign * (Number(m[2] ?? 0) * DAYS_PER_WEEK + Number(m[3] ?? 0)),
    seconds: sign * (Number(m[4] ?? 0) * 3_600 + Number(m[5] ?? 0) * 60 + Number(m[6] ?? 0)),
  };
}

/** @param {{ value: string, params: Record<string, string> }} params @returns {Rrule} */
function parseRrule({ value, params }) {
  /** @type {Record<string, string>} */
  const parts = Object.fromEntries(value.split(";").map((p) => p.split("=")).filter((p) => p.length === 2).map(([k, v]) => [k.toUpperCase(), v]));
  const freq = parts.FREQ === "DAILY" || parts.FREQ === "WEEKLY" ? parts.FREQ : "other";
  // "MO", also "1MO" (a monthly rule's): the weekday is its last two letters.
  const byDay = (parts.BYDAY ?? "").split(",").map((d) => WEEKDAYS.indexOf(d.trim().slice(-2).toUpperCase())).filter((d) => d >= 0);
  return {
    freq, interval: Math.max(1, Number(parts.INTERVAL) || 1), byDay,
    count: Number(parts.COUNT) > 0 ? Number(parts.COUNT) : null,
    until: parts.UNTIL ? parseTime({ value: parts.UNTIL, params: { ...params, TZID: "" } }) : null,
  };
}

/** @param {string} value */
const toEmail = (value) => value.replace(/^mailto:/i, "").trim().toLowerCase();

// The text's events. isCalendar: it is an ICS calendar at all (an HTML login page is not). name: X-WR-CALNAME.
/** @param {string} text @returns {{ isCalendar: boolean, name: string | null, events: IcsEvent[] }} */
export function parseIcs(text) {
  const lines = unfold(text).split("\n");
  const isCalendar = lines.some((l) => l.trim().toUpperCase() === "BEGIN:VCALENDAR");
  /** @type {IcsEvent[]} */
  const events = [];
  /** @type {string | null} */
  let name = null;
  /** @type {Record<string, any> | null} */
  let current = null;
  // Nested blocks (VALARM) inside an event are skipped.
  let depth = 0;
  for (const line of lines) {
    const prop = parseLine(line);
    if (!prop) continue;
    if (prop.name === "BEGIN") {
      if (prop.value.toUpperCase() === "VEVENT" && !current) {
        current = { exdates: [], attendees: [] };
        depth = 0;
      } else if (current) {
        depth += 1;
      }
      continue;
    }
    if (prop.name === "END") {
      if (current && depth > 0) depth -= 1;
      else if (current && prop.value.toUpperCase() === "VEVENT") {
        const event = toEvent(current);
        if (event) events.push(event);
        current = null;
      }
      continue;
    }
    if (!current) {
      if (prop.name === "X-WR-CALNAME") name = unescapeText(prop.value).trim() || null;
      continue;
    }
    if (depth > 0) continue;
    readProperty({ event: current, prop });
  }
  return { isCalendar, name, events };
}

/** @param {{ event: Record<string, any>, prop: { name: string, params: Record<string, string>, value: string } }} params */
function readProperty({ event, prop }) {
  switch (prop.name) {
    case "UID": event.uid = prop.value.trim(); break;
    case "SEQUENCE": event.sequence = Number(prop.value) || 0; break;
    case "LAST-MODIFIED": event.lastModified = prop.value.trim() || null; break;
    case "SUMMARY": event.summary = unescapeText(prop.value).trim(); break;
    case "DESCRIPTION": event.description = unescapeText(prop.value).trim(); break;
    case "LOCATION": event.location = unescapeText(prop.value).trim(); break;
    case "URL": event.url = prop.value.trim() || null; break;
    case "STATUS": event.status = prop.value.trim().toUpperCase(); break;
    case "TRANSP": event.transp = prop.value.trim().toUpperCase(); break;
    case "X-MICROSOFT-CDO-BUSYSTATUS": event.busyStatus = prop.value.trim().toUpperCase(); break;
    case "DTSTART": event.start = parseTime(prop); break;
    case "DTEND": event.end = parseTime(prop); break;
    case "DURATION": event.duration = parseDuration(prop.value); break;
    case "RRULE": event.rrule = parseRrule(prop); break;
    case "RECURRENCE-ID": event.recurrenceId = parseTime(prop); break;
    case "EXDATE":
      for (const value of prop.value.split(",")) {
        const time = parseTime({ value, params: prop.params });
        if (time) event.exdates.push(time);
      }
      break;
    case "ATTENDEE": event.attendees.push({ email: toEmail(prop.value), partstat: (prop.params.PARTSTAT ?? "NEEDS-ACTION").toUpperCase() }); break;
    case "ORGANIZER": event.organizer = prop.params.CN?.trim() || null; break;
    default: break;
  }
}

/** @param {Record<string, any>} e @returns {IcsEvent | null} */
const toEvent = (e) => (e.uid && e.start ? {
  uid: e.uid, recurrenceId: e.recurrenceId ?? null, sequence: e.sequence ?? 0, lastModified: e.lastModified ?? null, summary: e.summary ?? "",
  description: e.description ?? "", location: e.location ?? "", url: e.url ?? null, status: e.status ?? "CONFIRMED", transp: e.transp ?? null,
  busyStatus: e.busyStatus ?? null, start: e.start, end: e.end ?? null, duration: e.duration ?? null, rrule: e.rrule ?? null,
  exdates: e.exdates, attendees: e.attendees, organizer: e.organizer ?? null,
} : null);

// ---------- time zones ----------

// One formatter per zone: making one is slow, and a long rule asks thousands of times.
/** @type {Map<string, Intl.DateTimeFormat>} */
const formatters = new Map();
/** @param {string} timeZone */
const formatterOf = (timeZone) => {
  const known = formatters.get(timeZone);
  if (known) return known;
  const made = new Intl.DateTimeFormat("en-US", {
    timeZone, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", second: "numeric",
  });
  formatters.set(timeZone, made);
  return made;
};

/** @param {{ ms: number, timeZone: string }} params How far the zone's wall clock is ahead of UTC at ms. */
function zoneOffset({ ms, timeZone }) {
  const parts = formatterOf(timeZone).formatToParts(new Date(ms));
  /** @param {string} type */
  const part = (type) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  return Date.UTC(part("year"), part("month") - 1, part("day"), part("hour"), part("minute"), part("second")) - Math.floor(ms / SECOND_MS) * SECOND_MS;
}

/** @param {Wall} wall */
const wallAsUtc = (wall) => Date.UTC(wall.year, wall.month - 1, wall.day, wall.hour, wall.minute, wall.second);

// The zone's offset this far before and after a wall time: a DST change falls between them.
const DST_PROBE_MS = 12 * 3_600_000;

// A wall time in a zone as an instant. Read with the offset before and after a DST change, the ones
// that read back as the same wall time are real: in an overlap (it happens twice), the earlier one;
// in a gap (it never happens), the offset before the gap, so it moves forward (RFC 5545).
/** @param {{ wall: Wall, timeZone: string }} params */
export function wallToMs({ wall, timeZone }) {
  const guess = wallAsUtc(wall);
  const before = guess - zoneOffset({ ms: guess - DST_PROBE_MS, timeZone });
  const after = guess - zoneOffset({ ms: guess + DST_PROBE_MS, timeZone });
  const real = [before, after].filter((ms) => ms + zoneOffset({ ms, timeZone }) === guess);
  return real.length > 0 ? Math.min(...real) : before;
}

// An instant's wall time in a zone.
/** @param {{ ms: number, timeZone: string }} params @returns {Wall} */
export function msToWall({ ms, timeZone }) {
  const local = new Date(ms + zoneOffset({ ms, timeZone }));
  return {
    year: local.getUTCFullYear(), month: local.getUTCMonth() + 1, day: local.getUTCDate(),
    hour: local.getUTCHours(), minute: local.getUTCMinutes(), second: local.getUTCSeconds(),
  };
}

/** @param {{ time: IcsTime, timeZone: string }} params */
const toMs = ({ time, timeZone }) => wallToMs({ wall: time.wall, timeZone: time.zone ?? timeZone });

/** @param {{ wall: Wall, days: number }} params @returns {Wall} */
const addDays = ({ wall, days }) => {
  const d = new Date(wallAsUtc(wall) + days * DAY_MS);
  return { ...wall, year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate() };
};

/** @param {Wall} wall */
const weekdayOf = (wall) => new Date(wallAsUtc(wall)).getUTCDay();

// ---------- occurrences ----------

// The wall starts of an event's occurrences, in order, until one starts at or after toMs (or the rule
// ends). A rule without a count starts a little before fromMs: the ones before can't overlap the window.
/** @param {{ event: IcsEvent, fromMs: number, toMs: number, timeZone: string }} params @returns {Wall[]} */
function getStarts({ event, fromMs, toMs: endMs, timeZone }) {
  const rule = event.rrule;
  const first = event.start.wall;
  if (!rule || rule.freq === "other") return [first];
  const zone = event.start.zone ?? timeZone;
  // A floating UNTIL is in the event's zone.
  const untilMs = rule.until ? (rule.until.isDate ? wallToMs({ wall: rule.until.wall, timeZone: zone }) + DAY_MS - 1 : toMs({ time: rule.until, timeZone: zone })) : Infinity;
  /** @type {Wall[]} */
  const starts = [];
  /** @param {Wall} wall @returns {boolean} false: the rule ends here. */
  const take = (wall) => {
    const ms = wallToMs({ wall, timeZone: zone });
    if (ms > untilMs || ms >= endMs || (rule.count !== null && starts.length >= rule.count)) return false;
    starts.push(wall);
    return true;
  };
  // Whole periods (a day or a week times the interval) before the window, less one for a long event.
  const periodDays = rule.interval * (rule.freq === "DAILY" ? 1 : DAYS_PER_WEEK);
  const skipped = rule.count === null ? Math.max(0, Math.floor((fromMs - wallAsUtc(first)) / (periodDays * DAY_MS)) - 1) : 0;
  if (rule.freq === "DAILY") {
    for (let step = skipped; step < skipped + MAX_RULE_STEPS; step += 1) {
      const wall = addDays({ wall: first, days: step * rule.interval });
      if (rule.byDay.length > 0 && !rule.byDay.includes(weekdayOf(wall))) continue;
      if (!take(wall)) break;
    }
    return starts;
  }
  // Weekly: weeks start on Monday; the days of each week in order, from the first start on.
  const days = (rule.byDay.length > 0 ? rule.byDay : [weekdayOf(first)]).map((d) => (d - MONDAY + DAYS_PER_WEEK) % DAYS_PER_WEEK).sort((a, b) => a - b);
  const monday = addDays({ wall: first, days: -((weekdayOf(first) - MONDAY + DAYS_PER_WEEK) % DAYS_PER_WEEK) });
  for (let week = skipped; (week - skipped) * days.length < MAX_RULE_STEPS; week += 1) {
    let isOver = false;
    for (const offset of days) {
      const wall = addDays({ wall: monday, days: week * rule.interval * DAYS_PER_WEEK + offset });
      if (wallAsUtc(wall) < wallAsUtc(first)) continue;
      if (!take(wall)) {
        isOver = true;
        break;
      }
    }
    if (isOver) break;
  }
  return starts;
}

// An occurrence's end: DTEND as far from DTSTART as the event's own, else DURATION, else a day for
// an all-day event and no time for a timed one.
/** @param {{ event: IcsEvent, startMs: number, startWall: Wall, timeZone: string }} params */
function getEndMs({ event, startMs, startWall, timeZone }) {
  const zone = event.start.isDate ? timeZone : event.start.zone ?? timeZone;
  if (event.end) {
    if (event.start.isDate) {
      const days = Math.round((wallAsUtc(event.end.wall) - wallAsUtc(event.start.wall)) / DAY_MS);
      return wallToMs({ wall: addDays({ wall: startWall, days }), timeZone: zone });
    }
    return startMs + (toMs({ time: event.end, timeZone }) - toMs({ time: event.start, timeZone }));
  }
  if (event.duration) {
    const wall = addDays({ wall: startWall, days: event.duration.days });
    return wallToMs({ wall, timeZone: zone }) + event.duration.seconds * SECOND_MS;
  }
  return event.start.isDate ? wallToMs({ wall: addDays({ wall: startWall, days: 1 }), timeZone: zone }) : startMs;
}

/** @param {{ event: IcsEvent, myEmail: string | null }} params */
const isDeclined = ({ event, myEmail }) => myEmail !== null
  && event.attendees.some((a) => a.email === myEmail.trim().toLowerCase() && a.partstat === "DECLINED");

/** @param {{ event: IcsEvent, myEmail: string | null }} params */
const hasOthers = ({ event, myEmail }) => (myEmail === null
  ? event.attendees.length > 1
  : event.attendees.some((a) => a.email !== myEmail.trim().toLowerCase()));

/** @param {{ event: IcsEvent, startWall: Wall, originalMs: number, timeZone: string, myEmail: string | null }} params @returns {Occurrence} */
function toOccurrence({ event, startWall, originalMs, timeZone, myEmail }) {
  const zone = event.start.isDate ? timeZone : event.start.zone ?? timeZone;
  const startMs = wallToMs({ wall: startWall, timeZone: zone });
  return {
    id: `${event.uid}@${new Date(originalMs).toISOString()}`, uid: event.uid, version: eventVersion(event),
    title: event.summary, description: event.description, location: event.location, url: event.url,
    start: new Date(startMs).toISOString(), end: new Date(getEndMs({ event, startMs, startWall, timeZone })).toISOString(), isAllDay: event.start.isDate,
    attendeeCount: event.attendees.length, hasOtherAttendees: hasOthers({ event, myEmail }), organizer: event.organizer,
    isFree: event.transp === "TRANSPARENT" || event.busyStatus === FREE_STATUS,
  };
}

// What a verdict and a dismissal are kept by: uid, sequence and LAST-MODIFIED; without LAST-MODIFIED,
// a hash of what the event says. Not DTSTAMP: Google stamps every export anew.
/** @param {IcsEvent} event */
export const eventVersion = (event) => `${event.uid}:${event.sequence}:${event.lastModified ?? hash(JSON.stringify([
  event.start, event.end, event.duration, event.summary, event.description, event.location, event.url, event.status, event.rrule, event.exdates,
]))}`;

// The events worth keeping between checks: recurring ones and their overrides, and the others that
// end at or after `before` (the window's start). Old one-off meetings would only grow the file.
/** @param {{ events: IcsEvent[], before: string, timeZone: string }} params @returns {IcsEvent[]} */
export function pruneEvents({ events, before, timeZone }) {
  const beforeMs = Date.parse(before);
  return events.filter((event) => {
    if (event.rrule || event.recurrenceId) return true;
    const zone = event.start.isDate ? timeZone : event.start.zone ?? timeZone;
    const startMs = wallToMs({ wall: event.start.wall, timeZone: zone });
    return getEndMs({ event, startMs, startWall: event.start.wall, timeZone }) >= beforeMs;
  });
}

// The occurrences that overlap [from, to), oldest first: recurring events expanded, excluded dates
// and moved ones (RECURRENCE-ID) applied, cancelled ones and the ones I declined (myEmail) left out.
// timeZone: the machine's, for floating times and all-day dates.
/**
 * @param {{ events: IcsEvent[], from: string, to: string, timeZone: string, myEmail?: string | null }} params
 * @returns {Occurrence[]}
 */
export function expandEvents({ events, from, to, timeZone, myEmail = null }) {
  const fromMs = Date.parse(from);
  const endMs = Date.parse(to);
  const overrides = events.filter((e) => e.recurrenceId);
  /** @type {Occurrence[]} */
  const found = [];
  /** @param {Occurrence} o */
  const keep = (o) => {
    const isEmpty = o.start === o.end;
    if (Date.parse(o.start) < endMs && (Date.parse(o.end) > fromMs || (isEmpty && Date.parse(o.start) >= fromMs))) found.push(o);
  };
  for (const event of events.filter((e) => !e.recurrenceId)) {
    if (event.status === "CANCELLED" || isDeclined({ event, myEmail })) continue;
    const zone = event.start.isDate ? timeZone : event.start.zone ?? timeZone;
    // A floating EXDATE is in the event's zone.
    const excluded = event.exdates.map((time) => (time.isDate ? wallToMs({ wall: { ...time.wall }, timeZone: zone }) : toMs({ time, timeZone: zone })));
    const moved = overrides.filter((o) => o.uid === event.uid).map((o) => toMs({ time: /** @type {IcsTime} */ (o.recurrenceId), timeZone: zone }));
    for (const startWall of getStarts({ event, fromMs, toMs: endMs, timeZone })) {
      const originalMs = wallToMs({ wall: startWall, timeZone: zone });
      const isExcluded = excluded.some((ms) => (event.start.isDate ? ms === wallToMs({ wall: startWall, timeZone: zone }) : ms === originalMs));
      if (isExcluded || moved.includes(originalMs)) continue;
      keep(toOccurrence({ event, startWall, originalMs, timeZone, myEmail }));
    }
  }
  for (const event of overrides) {
    if (event.status === "CANCELLED" || isDeclined({ event, myEmail })) continue;
    const master = events.find((e) => e.uid === event.uid && !e.recurrenceId);
    const zone = master?.start.zone ?? event.start.zone ?? timeZone;
    const originalMs = toMs({ time: /** @type {IcsTime} */ (event.recurrenceId), timeZone: zone });
    keep(toOccurrence({ event: { ...event, rrule: null }, startWall: event.start.wall, originalMs, timeZone, myEmail }));
  }
  return found.sort((a, b) => a.start.localeCompare(b.start) || a.title.localeCompare(b.title));
}
