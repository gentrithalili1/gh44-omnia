// Pure, so tests/ can load it.
// hc status → Desk state (05 §3.3, Q8, Q9, Q26; spike 0.2 changes 1, 6, 7). Desk states:
// working, quiet (working with no new output for 10 minutes), needs (waits on the person: a
// permission or a question), blocked (red: hc's error, or a child whose last report to its lead was
// blocked), done and idle. Each comes with the reason tag the comp shows, the agent's own words
// (hc report.msg) and the time its state word last changed.
import { getOwnStatus } from "../lib/agents/leads.js";
import { MINUTE_MS, HOUR_MS, DAY_MS } from "../lib/omnia/time.js";

export const DESK_STATES = ["working", "quiet", "needs", "blocked", "done", "idle"];

// Quiet: working and no screen or msg change for this long (Q26).
export const QUIET_AFTER_MS = 10 * MINUTE_MS;

// omnia-alert labels a child with its last report to its lead: done, blocked or needs-permission.
export const REPORT_LABEL = "omnia.report";
const REPORT_BLOCKED = "blocked";

// The reason tag of an agent that waits (desk.js reason spans; comp data Permission, Question, Error).
export const REASONS = { permission: "Permission", question: "Question", auth: "Sign in", error: "Error" };

// Desk's order of urgency, most urgent first, as gh44-omnia's (round 8): needs you, then blocked
// (an error), then working, done and idle.
export const STATE_RANK = { needs: 0, blocked: 1, working: 2, quiet: 3, done: 4, idle: 5 };

/**
 * @typedef {{ app?: string, state?: string, kind?: string | null, msg?: string | null }} Report
 * @typedef {{ state: string, reason: string | null, msg: string | null, since: number | null }} MemberState
 */

/** @param {Report | null | undefined} report */
const msgOf = (report) => (typeof report?.msg === "string" && report.msg.trim() ? report.msg.trim() : null);

/**
 * One agent's Desk state.
 * status: hc's word (terminals()[].status: idle, working, done, blocked, error); report: hc's status
 * record; labels: its terminal labels; statusMs: terminals()[].status_ms; isQuiet: the quiet tracker
 * saw no new output for QUIET_AFTER_MS.
 * @param {{ status: string | null | undefined, report?: Report | null, labels?: Record<string, string> | null,
 *   statusMs?: number | null, isQuiet?: boolean }} params
 * @returns {MemberState}
 */
export const getMemberState = ({ status, report = null, labels = null, statusMs = null, isQuiet = false }) => {
  const word = report?.state === "error" ? "error" : getOwnStatus({ status: String(status ?? "idle"), report });
  const msg = msgOf(report);
  const since = typeof statusMs === "number" ? statusMs : null;
  switch (word) {
    case "error":
      return { state: "blocked", reason: REASONS.error, msg, since };
    case "blocked":
      return { state: "needs", reason: REASONS[report?.kind ?? ""] ?? null, msg, since };
    case "working":
      return { state: isQuiet ? "quiet" : "working", reason: null, msg, since };
    case "done":
    case "idle":
      // A child that ended its turn with a question to its lead (omnia-alert's blocked). Stale once
      // it works again, so only a finished turn counts.
      if (labels?.[REPORT_LABEL] === REPORT_BLOCKED) return { state: "blocked", reason: REASONS.question, msg, since };
      return { state: word, reason: null, msg, since };
    default:
      return { state: "idle", reason: null, msg, since };
  }
};

// Waiting on the person or on an error: the rows that show a wait time and a second line.
/** @param {string} state */
export const isAttention = (state) => state === "needs" || state === "blocked";

// The comp's wait time: 6m, 2h, 3d (since is epoch ms of the last state change).
/** @param {{ since: number | null, now: number }} params */
export const getWaitText = ({ since, now }) => {
  if (since === null) return "";
  const ms = Math.max(0, now - since);
  if (ms < HOUR_MS) return `${Math.floor(ms / MINUTE_MS)}m`;
  if (ms < DAY_MS) return `${Math.floor(ms / HOUR_MS)}h`;
  return `${Math.floor(ms / DAY_MS)}d`;
};

// The state word for tooltips (comp O.STATE_WORD).
export const STATE_WORDS = { working: "Working", quiet: "Working", needs: "Needs you", blocked: "Blocked", done: "Done", idle: "Idle" };

// ---------- Quiet tracker (Q26, spike 0.2 change 6) ----------
// Every 30s the tab row reads the last 3 screen lines of each working agent. An agent whose lines
// and report.msg have not changed for QUIET_AFTER_MS is quiet.

export const QUIET_READ_MS = 30_000;
export const QUIET_READ_LINES = 3;

/** @typedef {Record<string, { print: string, at: number }>} QuietTrack */

// The next track from this round's reads. A working agent with a new print starts over; agents no
// longer read (not working) drop out.
/** @param {{ track: QuietTrack, reads: { address: string, text: string, msg?: string | null }[], now: number }} params @returns {QuietTrack} */
export const getQuietTrack = ({ track, reads, now }) => Object.fromEntries(reads.map(({ address, text, msg = null }) => {
  const print = `${text}\u0000${msg ?? ""}`;
  const was = track[address];
  return [address, was && was.print === print ? was : { print, at: now }];
}));

// The quiet addresses, sorted (stored in omnia.desk.quiet, which re-renders every part on change).
/** @param {{ track: QuietTrack, now: number }} params @returns {string[]} */
export const getQuietAddresses = ({ track, now }) => Object.entries(track)
  .filter(([, entry]) => now - entry.at >= QUIET_AFTER_MS)
  .map(([address]) => address)
  .sort();
