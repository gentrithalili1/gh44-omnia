// How full an agent's context is, for the stage head (slice 3.1): the token counts of the last
// main-thread reply in its Claude transcript (lib/pane/context.js getContextTokens), as gh44-pane
// reads it. Thin. The transcript is found from the Claude process that carries the terminal's
// HC_TERMINAL_ID (its own session after a /clear too), else from the revive.session label.
// Agents on another machine (an address with a machine/ prefix) have no transcript here.
import { exec, checking } from "herdr";
import { getContextTokens } from "../lib/pane/context.js";
import { timeAsync } from "./perf.js";

const SCRIPT_TIMEOUT_MS = 5_000;
// A found transcript is trusted this long before it is looked up again (a /clear starts a new one).
const TRANSCRIPT_FIND_MS = 30_000;

// Prints the transcript's path, or nothing. $1 the terminal, $2 its revive.session label.
const FIND_TRANSCRIPT = `dir=\${CLAUDE_CONFIG_DIR:-$HOME/.claude}
for f in "$dir"/sessions/*.json; do
  [ -f "$f" ] || continue
  grep -q '"kind":"interactive"' "$f" || continue
  pid=$(basename "$f" .json)
  ps eww -o command= -p "$pid" 2>/dev/null | tr ' ' '\\n' | grep -qx "HC_TERMINAL_ID=$1" || continue
  sid=$(sed -n 's/.*"sessionId":"\\([A-Za-z0-9-]*\\)".*/\\1/p' "$f")
  [ -n "$sid" ] && ls "$dir"/projects/*/"$sid".jsonl 2>/dev/null | head -1
  exit 0
done
[ -n "$2" ] && ls "$dir"/projects/*/"$2".jsonl 2>/dev/null | head -1
exit 0`;
// The transcript's recent main-thread replies.
const READ_TAIL = `tail -c 400000 "$1" | grep '"type":"assistant"' | tail -n 20`;

/** @type {Map<string, { path: string | null, foundAt: number }>} */
const found = new Map();

/** @param {{ script: string, args: string[] }} params @returns {Promise<string | null>} */
const runScript = async ({ script, args }) => {
  try {
    const r = await timeAsync("context.script", () => exec("sh", ["-c", script, "sh", ...args], { timeout: SCRIPT_TIMEOUT_MS }));
    return (r.code ?? 0) === 0 ? String(r.stdout ?? "") : null;
  } catch (error) {
    console.log(`gh44-desk: context read failed: ${error}`);
    return null;
  }
};

// The agent's transcript path, or null (looked up again after TRANSCRIPT_FIND_MS). Clean mode
// (slice 4.1, io/transcript.js) reads the same file.
/** @param {{ terminal: string, session?: string | null }} params @returns {Promise<string | null>} */
export const findTranscript = async ({ terminal, session = null }) => {
  if (checking() || !terminal || terminal.includes("/")) return null;
  const now = Date.now();
  const kept = found.get(terminal);
  if (kept && now - kept.foundAt < TRANSCRIPT_FIND_MS) return kept.path;
  const path = (await runScript({ script: FIND_TRANSCRIPT, args: [terminal, session ?? ""] }))?.trim().split("\n")[0] || null;
  found.set(terminal, { path, foundAt: now });
  return path;
};

// Tokens in the agent's context, or null when unknown.
/** @param {{ terminal: string, session?: string | null }} params @returns {Promise<number | null>} */
export const readContextTokens = async ({ terminal, session = null }) => {
  const path = await findTranscript({ terminal, session });
  if (!path) return null;
  const tail = await runScript({ script: READ_TAIL, args: [path] });
  return tail === null ? null : getContextTokens(tail.split("\n"));
};
