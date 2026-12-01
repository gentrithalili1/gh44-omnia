// The watcher's calendar reads: the secret ICS address the panel saved (<home>/calendar-url, readable
// only by the user) and the feed behind it, asked for changes only (ETag, Last-Modified). Runs under
// plain Node, so it does not import herdr. The address is a secret: it is never logged, and a failure
// is told by its reason alone.
import { readFile } from "node:fs/promises";
import { readCalendarResponse, toFetchFailure } from "./watch-calendar.mjs";

/** @typedef {import("./watch-calendar.mjs").CalendarResponse} CalendarResponse */
/** @typedef {import("./watch-calendar.mjs").CalendarSource} CalendarSource */

const TIMEOUT_MS = 30_000;
const NO_FILE = "ENOENT";

// The address in the panel's file. missing: no file, so no calendar. error: the file could not be read.
/** @param {string} path @returns {Promise<{ status: "missing" } | { status: "error", message: string } | { status: "found", url: string }>} */
export async function readCalendarUrl(path) {
  try {
    const url = (await readFile(path, "utf8")).trim();
    return url ? { status: "found", url } : { status: "missing" };
  } catch (error) {
    if (/** @type {NodeJS.ErrnoException} */ (error)?.code === NO_FILE) return { status: "missing" };
    return { status: "error", message: error instanceof Error ? error.message : String(error) };
  }
}

// The feed's answer. With the last calendar read from this address, only a change is sent back.
/** @param {{ url: string, source: CalendarSource | null }} params @returns {Promise<CalendarResponse>} */
export async function fetchCalendar({ url, source }) {
  /** @type {Record<string, string>} */
  const headers = { Accept: "text/calendar, */*" };
  if (source?.etag) headers["If-None-Match"] = source.etag;
  if (source?.lastModified) headers["If-Modified-Since"] = source.lastModified;
  try {
    const response = await fetch(url, { headers, redirect: "follow", signal: AbortSignal.timeout(TIMEOUT_MS) });
    const body = response.ok ? await response.text() : "";
    return readCalendarResponse({ httpStatus: response.status, body, etag: response.headers.get("etag"), lastModified: response.headers.get("last-modified") });
  } catch (error) {
    // Only the reason: a fetch error can carry the address.
    const reason = toFetchFailure(error);
    return { status: "failed", reason, message: reason };
  }
}

// calendar-source.json read back safely: the last calendar read.
/** @param {unknown} saved @returns {CalendarSource | null} */
export function readCalendarSource(saved) {
  const s = /** @type {Record<string, any>} */ (saved && typeof saved === "object" ? saved : {});
  if (typeof s.urlKey !== "string" || !Array.isArray(s.events) || typeof s.fetchedAt !== "string") return null;
  return {
    urlKey: s.urlKey, name: typeof s.name === "string" ? s.name : null, events: s.events, fetchedAt: s.fetchedAt,
    etag: typeof s.etag === "string" ? s.etag : null, lastModified: typeof s.lastModified === "string" ? s.lastModified : null,
  };
}

// calendar-state.json read back safely: when which address was last fetched.
/** @param {unknown} saved @returns {import("./watch-calendar.mjs").CalendarFetchState | null} */
export function readFetchState(saved) {
  const s = /** @type {Record<string, any>} */ (saved && typeof saved === "object" ? saved : {});
  return typeof s.urlKey === "string" && typeof s.attemptedAt === "string" ? { urlKey: s.urlKey, attemptedAt: s.attemptedAt } : null;
}
