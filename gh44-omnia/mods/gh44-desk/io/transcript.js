// Clean mode's transcript tail (slice 4.1, 03 §2.4, 06 change 5): the member's Claude transcript
// (found as io/context.js finds it: the Claude process carrying HC_TERMINAL_ID, else revive.session),
// read from the last byte offset through `exec` (readTextFile stops at 1 MiB). The first read opens
// 2 MB before the end (06 change 5 said 256 KB: too few turns of a busy agent; 2 MB filtered is
// about 100 ms, once per member). Only prompt, queued message (a sub agent's report mid-turn), reply
// and Skill call lines cross `exec`: tool results, other tool calls, thinking-only lines and api
// blobs are filtered in the shell. Parsing is model/clean.js.
import { exec, checking } from "herdr";
import { getTranscriptEntries, getTranscriptStep, MAX_ENTRIES } from "../model/clean.js";
import { findTranscript } from "./context.js";
import { timeAsync } from "./perf.js";

const SCRIPT_TIMEOUT_MS = 5_000;
const SESSION_LABEL = "revive.session";

// $1 the transcript, $2 the byte offset to read from, $3 1 to drop the first (partial) line.
// Prints the file's size, then the kept lines from the offset to that size. Reads nothing (only
// "-") while the file does not end on a whole line: Claude is still writing it.
const READ_TAIL = `size=$(wc -c < "$1" | tr -d ' ')
if [ "$size" -gt 0 ] && [ -n "$(tail -c 1 "$1" | tr -d '\\n')" ]; then echo "-"; exit 0; fi
echo "$size"
[ "$size" -gt "$2" ] || exit 0
tail -c +$(($2 + 1)) "$1" | head -c $((size - $2)) | awk -v skip="$3" '
  NR == 1 && skip == 1 { next }
  index($0, "{\\"type\\":\\"api-") == 1 { next }
  index($0, "\\"type\\":\\"user\\"") && !index($0, "\\"type\\":\\"tool_result\\"") && !index($0, "\\"isMeta\\":true") { print; next }
  index($0, "\\"type\\":\\"attachment\\"") && index($0, "\\"type\\":\\"queued_command\\"") { print; next }
  index($0, "\\"type\\":\\"assistant\\"") && (index($0, "\\"type\\":\\"text\\"") || index($0, "\\"name\\":\\"Skill\\"")) && !index($0, "\\"isSidechain\\":true") { print }'`;

/**
 * What clean mode keeps per member: the transcript, the offset read up to, and the session entries.
 * @typedef {{ path: string | null, offset: number | null, entries: import("../model/clean.js").SessionEntry[] }} CleanRead
 */

/** @param {{ path: string, from: number, isFirst: boolean }} params @returns {Promise<{ size: number, lines: string[] } | null>} */
const readTail = async ({ path, from, isFirst }) => {
  try {
    const r = await timeAsync("transcript.tail", () => exec("sh", ["-c", READ_TAIL, "sh", path, String(from), isFirst && from > 0 ? "1" : "0"], { timeout: SCRIPT_TIMEOUT_MS }));
    if ((r.code ?? 0) !== 0) return null;
    const out = String(r.stdout ?? "");
    const end = out.indexOf("\n");
    const head = (end < 0 ? out : out.slice(0, end)).trim();
    const size = Number(head);
    if (head === "-" || !Number.isFinite(size)) return null;
    return { size, lines: end < 0 ? [] : out.slice(end + 1).split("\n").filter(Boolean) };
  } catch (error) {
    console.log(`gh44-desk: clean view could not read ${path}: ${error}`);
    return null;
  }
};

// The file's size, to know where the next read starts.
/** @param {string} path @returns {Promise<number | null>} */
const readSize = async (path) => {
  try {
    const r = await timeAsync("transcript.size", () => exec("sh", ["-c", `wc -c < "$1" | tr -d ' '`, "sh", path], { timeout: SCRIPT_TIMEOUT_MS }));
    const size = Number(String(r.stdout ?? "").trim());
    return (r.code ?? 0) === 0 && Number.isFinite(size) ? size : null;
  } catch (error) {
    console.log(`gh44-desk: clean view could not size ${path}: ${error}`);
    return null;
  }
};

// Read what the member's transcript gained since `read`. Returns the new read, or the same object
// when nothing changed (so callers can compare by identity).
/** @param {{ member: { id: string, labels?: Record<string, string> }, read: CleanRead | null }} params @returns {Promise<CleanRead>} */
export const readCleanSession = async ({ member, read }) => {
  const empty = /** @type {CleanRead} */ ({ path: null, offset: null, entries: [] });
  if (checking()) return read ?? empty;
  const path = await findTranscript({ terminal: member.id, session: member.labels?.[SESSION_LABEL] ?? null });
  if (!path) return read?.path === null ? read : empty;
  // A new transcript (a /clear, a resume): start over on it.
  const base = read && read.path === path ? read : { ...empty, path };
  // Round 5: a transcript read before is read from its offset in one exec (the script prints the
  // size first and reads only what was added), not a size exec and then a tail exec each second.
  if (base.offset !== null) {
    const tail = await readTail({ path, from: base.offset, isFirst: false });
    if (!tail || tail.size === base.offset) return base === read ? read : base;
    if (tail.size > base.offset) {
      const entries = [...base.entries, ...getTranscriptEntries(tail.lines)];
      return { path, offset: tail.size, entries: entries.slice(-MAX_ENTRIES) };
    }
    // The file shrank (rewritten): read it again from 2 MB before its end, below.
  }
  const size = await readSize(path);
  if (size === null) return base === read ? read : base;
  const step = getTranscriptStep({ size, offset: base.offset });
  if (!step) return base === read ? read : base;
  const tail = await readTail({ path, from: step.from, isFirst: step.isFirst });
  if (!tail) return base === read ? read : base;
  const added = getTranscriptEntries(tail.lines);
  const entries = step.isFirst ? added : [...base.entries, ...added];
  return { path, offset: tail.size, entries: entries.slice(-MAX_ENTRIES) };
};
