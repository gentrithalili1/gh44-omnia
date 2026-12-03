// Overview I/O: the focused agent, its labels and Claude transcript (links), Linear's and gh's
// answers about each link, opening a link in its app, the summary (service/gather.mjs, one run
// per click) and sending to the agent.
import { spaces, panes, agents, terminals, exec, home, appHome, readTextFile, writeTextFile, run } from "herdr";
import { request as requestLinear } from "../linear.js";
import { findProgram, getDataFolder, lastLine, parseJson, NODE_PROBE, CLAUDE_PROBE, NODE_FLAGS, NO_NODE } from "../find-program.js";
import {
  toLinearContext, toPullRequestDetails, readTranscript, readSlackTeams, toAppUrl, readGather, NO_TRANSCRIPT,
  readSlackAnswer, readSlackCache, mergeSlackRead, buildSlackReadArgs, getSlackThreadKeyOfUrl,
} from "./state.js";

// The focused agent: the shown space's shown tab, its space's branch, and where its terminal runs.
// terminal: the agent's address (isAgent), else the tab's terminal.
/** @typedef {{ spaceId: string, tabId: string, tabName: string, branch: string | null, folder: string | null, terminal: string | null, isAgent: boolean }} FocusedTab */

/** @returns {FocusedTab | null} */
export function readFocusedTab() {
  const space = spaces().find((s) => s.active);
  const tab = space?.tabs.find((tb) => tb.active);
  if (!space || !tab) return null;
  const tabPanes = panes().filter((p) => p.tab === tab.id && p.terminal);
  const agent = agents().find((a) => a.tab === tab.id);
  const pane = tabPanes.find((p) => p.pane === agent?.pane) ?? tabPanes.find((p) => p.focused) ?? tabPanes[0];
  return {
    spaceId: space.id, tabId: tab.id, tabName: tab.name, branch: space.branch ?? pane?.branch ?? null,
    folder: pane?.cwd ?? (space.folder || null), terminal: agent?.address ?? pane?.terminal ?? null, isAgent: Boolean(agent),
  };
}

// ---------- links ----------

// The agent's link.* labels (herdr-link), read live: a link set by hand shows at once.
/** @param {string} address @returns {Record<string, string>} */
export function readLinkLabels(address) {
  const labels = terminals().find((t) => t.address === address)?.labels;
  if (!labels || typeof labels !== "object") return {};
  return Object.fromEntries(Object.entries(labels).filter(([key, value]) => key.startsWith("link.") && typeof value === "string"));
}

// The interactive Claude Code session in a Herdr terminal, as lasso-transcript finds it: Claude
// Code keeps sessions/<pid>.json, and its process has HC_TERMINAL_ID in its environment.
// Prints the transcript's path, or nothing.
const FIND_TRANSCRIPT = `dir=\${CLAUDE_CONFIG_DIR:-$HOME/.claude}
for f in "$dir"/sessions/*.json; do
  [ -f "$f" ] || continue
  grep -q '"kind":"interactive"' "$f" || continue
  pid=$(basename "$f" .json)
  ps eww -o command= -p "$pid" 2>/dev/null | tr ' ' '\\n' | grep -qx "HC_TERMINAL_ID=$1" || continue
  sid=$(sed -n 's/.*"sessionId":"\\([A-Za-z0-9-]*\\)".*/\\1/p' "$f")
  [ -n "$sid" ] && ls "$dir"/projects/*/"$sid".jsonl 2>/dev/null | head -1
  exit 0
done`;
// Its size, then (when the size changed) only the lines links come from, as lasso-session and
// lasso-session-prs read them: your prompts, the calls that open a PR, tool results with a PR URL,
// and the agent's slack_read_thread calls and answers.
const READ_TRANSCRIPT = `size=$(wc -c < "$1" | tr -d ' ')
echo "$size"
[ "$size" = "$2" ] && exit 0
awk 'index($0, "\\"message\\":{\\"role\\":\\"user\\",\\"content\\":\\"") ||
  ((index($0, "gh pr create") || index($0, "create_pull_request")) && index($0, "\\"tool_use\\"")) ||
  (index($0, "\\"tool_result\\"") && index($0, "github.com/")) ||
  (index($0, "slack_read_thread") && index($0, "\\"tool_use\\"")) ||
  (index($0, "\\"tool_result\\"") && index($0, "THREAD PARENT MESSAGE"))' "$1"`;
// A session can start in the terminal later (or /clear makes a new one): look again after this.
const TRANSCRIPT_FIND_MS = 30_000;
/** @typedef {import("./state.js").AgentTranscript} AgentTranscript */

/** @type {Map<string, { path: string | null, foundAt: number, size: string, transcript: AgentTranscript }>} */
const transcripts = new Map();

/** @param {{ script: string, args: string[] }} params @returns {Promise<string | null>} */
async function runScript({ script, args }) {
  try {
    const r = await exec("sh", ["-c", script, "sh", ...args]);
    return r.code === 0 ? r.stdout : null;
  } catch {
    return null;
  }
}

// ↻: the next loadTranscript looks for the terminal's session again (a /clear makes a new one).
/** @param {string} address */
export function forgetTranscript(address) {
  transcripts.delete(address);
}

// What the agent's transcript says about links. Read again only when the file grew; a terminal
// on another machine (its address has a machine/ prefix) has none here.
/** @param {string} address @returns {Promise<AgentTranscript>} */
export async function loadTranscript(address) {
  if (address.includes("/")) return NO_TRANSCRIPT;
  const now = Date.now();
  const kept = transcripts.get(address);
  const isFound = Boolean(kept) && now - (kept?.foundAt ?? 0) < TRANSCRIPT_FIND_MS;
  const path = isFound ? kept?.path ?? null : (await runScript({ script: FIND_TRANSCRIPT, args: [address] }))?.trim() || null;
  const foundAt = isFound ? kept?.foundAt ?? now : now;
  if (!path) {
    transcripts.set(address, { path: null, foundAt, size: "", transcript: NO_TRANSCRIPT });
    return NO_TRANSCRIPT;
  }
  const same = kept?.path === path ? kept : null;
  const output = await runScript({ script: READ_TRANSCRIPT, args: [path, same?.size ?? ""] });
  if (output === null) return same?.transcript ?? NO_TRANSCRIPT;
  const [size = "", ...lines] = output.split("\n");
  const sessionId = path.split("/").pop()?.replace(/\.jsonl$/, "") ?? null;
  const transcript = same && size === same.size ? same.transcript : { ...readTranscript(lines.join("\n")), sessionId };
  transcripts.set(address, { path, foundAt, size, transcript });
  return transcript;
}

// ---------- what Linear and gh say ----------

// What the links view and the summary need of a ticket.
const TICKET_QUERY = `query($id: String!) {
  issue(id: $id) {
    identifier title url description
    state { name }
    comments(first: 20) { nodes { body createdAt user { name } } }
  }
}`;
const PULL_REQUEST_FIELDS = "number,title,url,state,isDraft,reviewDecision,statusCheckRollup,body";
const GH_TIMEOUT_MS = 30_000;

// One ticket from Linear's API, or why there is none.
/** @param {string} id @returns {Promise<import("./state.js").LinearContext | import("./state.js").SourceError>} */
export async function loadTicket(id) {
  return toLinearContext(await requestLinear({ query: TICKET_QUERY, variables: { id } }));
}

// One PR from gh, by its URL (so any repo works, whatever the agent's folder).
/** @param {string} url @returns {Promise<import("./state.js").PullRequestDetails | import("./state.js").SourceError>} */
export async function loadPullRequest(url) {
  try {
    const r = await exec("gh", ["pr", "view", url, "--json", PULL_REQUEST_FIELDS], { timeout: GH_TIMEOUT_MS });
    return toPullRequestDetails(r.code === 0 ? r.stdout : null);
  } catch (error) {
    return { status: "error", reason: "failed", message: error instanceof Error ? error.message : String(error) };
  }
}

// ---------- open in app ----------

const getSlackStateFile = () => `${home()}/Library/Application Support/Slack/storage/root-state.json`;

/** @param {string} path @returns {Promise<string | null>} */
const readOptionalFile = async (path) => {
  try {
    return await readTextFile(path);
  } catch {
    return null;
  }
};

/** @param {string} target @returns {Promise<boolean>} */
const openTarget = async (target) => {
  try {
    return (await exec("open", [target])).code === 0;
  } catch {
    return false;
  }
};

// Opens a link in its app when installed (Linear, Slack: lasso-open's way), else in the browser.
// `open` fails when no app takes the link: then the browser does. false: nothing opened it.
/** @param {string} url @returns {Promise<boolean>} */
export async function openLink(url) {
  const slackTeams = url.includes(".slack.com/") ? readSlackTeams(await readOptionalFile(getSlackStateFile())) : {};
  const appUrl = toAppUrl({ url, slackTeams });
  if (appUrl && (await openTarget(appUrl))) return true;
  return openTarget(url);
}

// ---------- Slack threads ----------

const SLACK_READ_TIMEOUT_MS = 90_000;
// The saved reads' file text as last read or written: writeTextFile replaces it only if unchanged.
/** @type {string | null} */
let slackCacheText = null;
const getSlackCacheFile = () => `${getGatherFolder()}/slack-threads.json`;

// Every saved Slack read, by thread URL.
/** @returns {Promise<Record<string, import("./state.js").SlackReadEntry>>} */
export async function loadSlackCache() {
  slackCacheText = await readOptionalFile(getSlackCacheFile());
  return readSlackCache(slackCacheText);
}

// The data folder, made the user's alone (700) before anything is written in it.
const ensureGatherFolder = async () => {
  await exec("mkdir", ["-p", "-m", "700", getGatherFolder()]);
  await exec("chmod", ["700", getGatherFolder()]);
};

// Saves one read with the others. When another panel copy wrote the file since it was read, its
// reads are loaded, this one is added, and the write is tried once more. Returns every saved read.
/** @param {{ cache: Record<string, import("./state.js").SlackReadEntry>, url: string, entry: import("./state.js").SlackReadEntry }} params */
export async function saveSlackRead({ cache, url, entry }) {
  await ensureGatherFolder();
  const all = { ...cache, [url]: entry };
  try {
    await writeSlackCache({ cache: all, expected: slackCacheText });
    return all;
  } catch {
    const savedText = await readOptionalFile(getSlackCacheFile());
    const merged = mergeSlackRead({ savedText, url, entry });
    await writeSlackCache({ cache: merged, expected: savedText });
    return merged;
  }
}

/** @param {{ cache: Record<string, import("./state.js").SlackReadEntry>, expected: string | null }} params */
async function writeSlackCache({ cache, expected }) {
  const text = `${JSON.stringify(cache, null, 2)}\n`;
  await writeTextFile(getSlackCacheFile(), text, expected);
  slackCacheText = text;
}

// One read of a thread's first message through Claude's Slack connector (haiku, read tools only),
// in a fresh empty folder in the 700 data folder, removed after. stdin is closed (claude waits for
// piped input otherwise) and the connector's tools load on demand, as lasso-ask runs it.
// A failure is kept as one, so the thread waits a day.
/** @param {string} url @returns {Promise<import("./state.js").SlackReadEntry>} */
export async function readSlackThread(url) {
  /** @type {import("./state.js").SlackReadEntry} */
  const failed = { status: "failed", failedAt: Date.now() };
  const key = getSlackThreadKeyOfUrl(url);
  const claude = key ? await findProgram({ saved: null, probe: CLAUDE_PROBE }) : null;
  if (!key || !claude) return failed;
  const [channel = "", ts = ""] = key.split(":");
  let runFolder = "";
  try {
    await ensureGatherFolder();
    const made = await exec("mktemp", ["-d", `${getGatherFolder()}/slack-XXXXXX`]);
    runFolder = made.code === 0 ? made.stdout.trim() : "";
    if (!runFolder) return failed;
    const r = await exec("sh", ["-c", 'exec "$@" </dev/null', "sh", "env", "ENABLE_TOOL_SEARCH=true", claude, ...buildSlackReadArgs({ channel, ts })], { cwd: runFolder, timeout: SLACK_READ_TIMEOUT_MS });
    const outcome = parseJson(r.stdout);
    const info = r.code === 0 && outcome?.is_error !== true ? readSlackAnswer(String(outcome?.result ?? "")) : null;
    return info ? { status: "success", ...info } : failed;
  } catch {
    return failed;
  } finally {
    if (runFolder) await removeFolder(runFolder);
  }
}

// Removes a run folder. A failed rm only leaves an empty folder in the user's own 700 folder.
/** @param {string} path */
const removeFolder = async (path) => {
  try {
    await exec("rm", ["-rf", path]);
  } catch {
    // rm could not start: nothing else to do.
  }
};

// ---------- summary ----------

// The folder summaries and their input files live in: the user's alone.
const getGatherFolder = () => `${getDataFolder()}/context`;
/** @param {string} key */
const getGatherFile = (key) => `${getGatherFolder()}/${key}.json`;
const getGatherScript = () => `${appHome()}/mods/gh44-omnia/context/service/gather.mjs`;
// The script stops claude itself after 60 s; this only catches a script that hangs.
const GATHER_EXEC_TIMEOUT_MS = 90_000;
const NO_CLAUDE = "Claude Code (claude) was not found. Install it to summarize.";

/** @typedef {"timeout" | "noAnswer" | "failed"} GatherErrorReason */
/** @typedef {{ status: "error", reason: GatherErrorReason, message: string }} GatherError */
/** @type {readonly GatherErrorReason[]} */
const GATHER_ERROR_REASONS = ["timeout", "noAnswer", "failed"];

// The saved summary under a key (getSummaryKey), or null.
/** @param {string} key @returns {Promise<import("./state.js").Gather | null>} */
export async function loadGather(key) {
  return readGather(parseJson(await readTextFile(getGatherFile(key))));
}

// Removes a file if it is there. A failed rm only leaves a file in the user's own 0700 folder.
/** @param {string} path */
const removeFile = async (path) => {
  try {
    await exec("rm", ["-f", path]);
  } catch {
    // rm could not start: nothing else to do.
  }
};

// One summary run over the text the tab has: waits for service/gather.mjs, which saves a finished one.
// The input goes in a file in the 0700 folder, not in argv, where ps would show it; the script
// removes it, and so does this when the script did not start.
/**
 * @param {{ key: string, input: import("./state.js").GatherInput }} params
 * @returns {Promise<GatherError | { status: "success", gather: import("./state.js").Gather }>}
 */
export async function runGather({ key, input }) {
  const [node, claude] = await Promise.all([findProgram({ saved: null, probe: NODE_PROBE }), findProgram({ saved: null, probe: CLAUDE_PROBE })]);
  if (!node) return { status: "error", reason: "failed", message: NO_NODE };
  if (!claude) return { status: "error", reason: "failed", message: NO_CLAUDE };
  const folder = getGatherFolder();
  const inputFile = `${folder}/${key}-${Date.now()}.input.json`;
  try {
    await ensureGatherFolder();
    await writeTextFile(inputFile, JSON.stringify(input), null);
    const args = [...NODE_FLAGS, getGatherScript(), "--key", key, "--input-file", inputFile, "--home", getDataFolder(), "--claude", claude];
    const r = await exec(node, args, { cwd: home(), timeout: GATHER_EXEC_TIMEOUT_MS });
    const outcome = parseJson(lastLine(r.stdout));
    if (outcome?.status === "success") {
      const gather = readGather(outcome.gather);
      if (gather) return { status: "success", gather };
    }
    if (outcome?.status === "error") {
      const reason = GATHER_ERROR_REASONS.find((r) => r === outcome.reason) ?? "failed";
      return { status: "error", reason, message: String(outcome.message ?? "The summary failed") };
    }
    return { status: "error", reason: "failed", message: lastLine(r.stderr) || `The summary exited with ${r.code}` };
  } catch (error) {
    return { status: "error", reason: "failed", message: error instanceof Error ? error.message : String(error) };
  } finally {
    await removeFile(inputFile);
  }
}

// ---------- send to agent ----------

// Focuses the agent's terminal and pastes the clipboard there, without Enter: the person sends it.
// The caller has put the text on the clipboard.
/** @param {FocusedTab} focusedTab @returns {boolean} */
export function pasteIntoAgent(focusedTab) {
  if (!focusedTab.terminal) return false;
  run(focusedTab.isAgent ? "agent.focus" : "pane.focus", { terminal: focusedTab.terminal });
  run("terminal.paste");
  return true;
}
