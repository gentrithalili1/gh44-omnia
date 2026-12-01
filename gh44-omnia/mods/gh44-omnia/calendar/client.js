// Calendar I/O for the panel: the secret ICS address, the calendar behind it, my email, and the file
// the Brain watcher writes about my calendar (calendar.json). The address gives read access to the
// whole calendar: it sits in a file only the user can read, like the Slack token, and the watcher's
// own Node script fetches it, so it never shows in the process list or a log.
import { exec, appHome, readTextFile } from "herdr";
import { loadBrainConfig, saveBrainConfig } from "../brain/client.js";
import { toCalendarEmail } from "../brain/config.js";
import { toFeedUrl } from "../brain/service/watch-calendar.mjs";
import { readCalendarFile } from "./events.js";
import { findNode, lastLine, saveSecretFile, NODE_FLAGS, NO_NODE } from "../ai/client.js";

const getDataFolder = () => `${appHome()}/hub`;
const getUrlFile = () => `${getDataFolder()}/calendar-url`;
const getCalendarFile = () => `${getDataFolder()}/brain/calendar.json`;
const getServiceFile = () => `${appHome()}/mods/gh44-omnia/brain/service/main.mjs`;
const SERVICE_TIMEOUT_MS = 60_000;

/** @typedef {{ status: "error", reason: string, message?: string }} CalendarError */
/** @typedef {{ status: "success", name: string | null, eventCount: number }} CalendarInfo */

/** @param {string | null} text */
const parseJson = (text) => {
  try {
    return text ? JSON.parse(text) : null;
  } catch {
    return null;
  }
};

export const hasCalendarUrl = async () => Boolean((await readTextFile(getUrlFile()))?.trim());

// The watcher's check of an address file: the calendar's name and event count, or why it failed.
/** @param {string[]} args @returns {Promise<CalendarError | CalendarInfo>} */
async function runCalendarCheck(args) {
  const node = await findNode(await loadBrainConfig());
  if (!node) return { status: "error", reason: "noNode", message: NO_NODE };
  const r = await exec(node, [...NODE_FLAGS, getServiceFile(), "calendar-check", ...args, "--home", getDataFolder()], { timeout: SERVICE_TIMEOUT_MS });
  const answer = parseJson(lastLine(r.stdout));
  if (answer?.status === "success") return { status: "success", name: typeof answer.name === "string" ? answer.name : null, eventCount: Number(answer.eventCount) || 0 };
  return { status: "error", reason: String(answer?.reason ?? "failed"), message: answer?.message ?? (lastLine(r.stderr) || `The watcher exited with ${r.code}`) };
}

// Fetches the calendar first and keeps the address only when it is one. The folder is the user's
// alone (700) before the address is written, and the file then 600.
/** @param {string} pasted @returns {Promise<CalendarError | CalendarInfo>} */
export async function saveCalendarUrl(pasted) {
  const feed = toFeedUrl(pasted);
  if (feed.status === "failed") return { status: "error", reason: "badUrl", message: "Paste the calendar's secret address in iCal format (https:// or webcal://)" };
  return saveSecretFile({
    folder: getDataFolder(), file: getUrlFile(), content: `${pasted.trim()}\n`,
    check: (pending) => runCalendarCheck(["--url-file", pending]),
  });
}

/** @returns {Promise<CalendarError | { status: "success" }>} */
export async function removeCalendarUrl() {
  const r = await exec("rm", ["-f", getUrlFile()]);
  return r.code === 0 ? { status: "success" } : { status: "error", reason: "failed", message: r.stderr.trim() };
}

// The calendar behind the saved address. missing: none saved.
/** @returns {Promise<CalendarError | CalendarInfo>} */
export async function loadCalendarInfo() {
  if (!(await hasCalendarUrl())) return { status: "error", reason: "missing" };
  return runCalendarCheck([]);
}

// My email in the Brain config, which the watcher reads each check. Empty clears it.
/** @param {string} text @returns {Promise<CalendarError | { status: "success" }>} */
export async function saveCalendarEmail(text) {
  const email = toCalendarEmail(text);
  if (text.trim() && !email) return { status: "error", reason: "failed", message: "That is not an email address" };
  return saveBrainConfig({ ...(await loadBrainConfig()), calendarEmail: email });
}

export const loadCalendar = async () => readCalendarFile(parseJson(await readTextFile(getCalendarFile())));
