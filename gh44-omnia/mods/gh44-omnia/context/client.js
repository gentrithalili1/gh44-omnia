// Overview I/O: the focused agent, its labels and Claude transcript (links), opening a link in its
// app, the summary (service/gather.mjs, one run per click), sending to the agent and running a row's
// action in it. Each link's PR or ticket loads through github.js and linear.js, as the lists' rows do.
import { spaces, panes, agents, terminals, terminalRows, exec, hc, home, appHome, readTextFile, writeTextFile, run } from "herdr";
import { findProgram, getDataFolder, lastLine, parseJson, NODE_PROBE, CLAUDE_PROBE, NODE_FLAGS, NO_NODE } from "../find-program.js";
import {
  readTranscript, readActivity, readSlackTeams, toAppUrl, readGather, readHeadline, readHeadlineRuns, getHeadlineUsageToday, readPromptPage, getNewRows, NO_TRANSCRIPT,
  readSlackAnswer, readSlackCache, mergeSlackRead, buildSlackReadArgs, getSlackThreadKeyOfUrl, readSendFailure, readWork,
} from "./state.js";

// The focused agent: the shown space's shown tab, its space's branch, and where its terminal runs.
// terminal: the agent's address (isAgent), else the tab's terminal. agent: the focused pane's, else the tab's first, whose
// rows run their actions in it.
/**
 * @typedef {{ spaceId: string, tabId: string, tabName: string, branch: string | null, folder: string | null, terminal: string | null, isAgent: boolean,
 *   agent: import("herdr").AgentInfo | null }} FocusedTab
 */

/** @returns {FocusedTab | null} */
export function readFocusedTab() {
  const space = spaces().find((s) => s.active);
  const tab = space?.tabs.find((tb) => tb.active);
  if (!space || !tab) return null;
  const tabPanes = panes().filter((p) => p.tab === tab.id && p.terminal);
  const focusedPane = tabPanes.find((p) => p.focused);
  const tabAgents = agents().filter((a) => a.tab === tab.id);
  // The focused pane's agent (a lead's child in the lead's tab, say), else the tab's first one.
  const agent = tabAgents.find((a) => a.pane === focusedPane?.pane) ?? tabAgents[0];
  const pane = tabPanes.find((p) => p.pane === agent?.pane) ?? focusedPane ?? tabPanes[0];
  return {
    // A named pane's agent goes by its pane's name ("plan-panel-ideas"), else the tab's.
    spaceId: space.id, tabId: tab.id, tabName: agent?.pane_name || tab.name, branch: space.branch ?? pane?.branch ?? null,
    folder: pane?.cwd ?? (space.folder || null), terminal: agent?.address ?? pane?.terminal ?? null, isAgent: Boolean(agent), agent: agent ?? null,
  };
}

// ---------- links ----------

// The agent's link.* labels (hc label <agent> link.pr=<url>), read live: a link set by hand shows at once.
/** @param {string} address @returns {Record<string, string>} */
export function readLinkLabels(address) {
  const labels = terminals().find((t) => t.address === address)?.labels;
  if (!labels || typeof labels !== "object") return {};
  return Object.fromEntries(Object.entries(labels).filter(([key, value]) => key.startsWith("link.") && typeof value === "string"));
}

// The interactive Claude Code session in a Herdr terminal: Claude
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
// Its size, then (when the size changed) only the lines links come from: your prompts, the calls that open a PR, tool results with a PR URL,
// and the agent's slack_read_thread calls and answers. Then, after TAIL_MARK, the agent's lines among
// the file's last ones: its last reply and tool calls (readActivity). Then, after WORK_MARK, your last
// prompt and the agent's lines after it, the newest WORK_LINES (readWork: the Steps).
const TAIL_MARK = "@@omnia-tail";
const WORK_MARK = "@@omnia-work";
const WORK_LINES = 400;
const READ_TRANSCRIPT = `size=$(wc -c < "$1" | tr -d ' ')
echo "$size"
[ "$size" = "$2" ] && exit 0
awk 'index($0, "\\"message\\":{\\"role\\":\\"user\\",\\"content\\":\\"") ||
  ((index($0, "gh pr create") || index($0, "create_pull_request")) && index($0, "\\"tool_use\\"")) ||
  (index($0, "\\"tool_result\\"") && index($0, "github.com/")) ||
  (index($0, "slack_read_thread") && index($0, "\\"tool_use\\"")) ||
  (index($0, "\\"tool_result\\"") && index($0, "THREAD PARENT MESSAGE"))' "$1"
echo "${TAIL_MARK}"
tail -n 60 "$1" | grep '"type":"assistant"'
echo "${WORK_MARK}"
awk -v max=${WORK_LINES} '
  index($0, "\\"message\\":{\\"role\\":\\"user\\",\\"content\\":\\"") && !index($0, "\\"isMeta\\":true") { k++; prompt[k] = $0; promptAt[k] = NR; keep = 1 }
  index($0, "\\"type\\":\\"assistant\\"") { keep = 1 }
  keep { m++; line[m % max] = $0; lineAt[m % max] = NR; keep = 0 }
  END {
    start = m > max ? m - max + 1 : 1; first = m > 0 ? lineAt[start % max] : NR + 1
    for (i = k; i >= 1 && c < 3; i--) if (promptAt[i] < first) older[++c] = i
    for (i = c; i >= 1; i--) print prompt[older[i]]
    for (i = start; i <= m; i++) print line[i % max]
  }' "$1"`;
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
  const tailAt = lines.indexOf(TAIL_MARK);
  const workAt = lines.indexOf(WORK_MARK);
  const linkLines = tailAt === -1 ? lines : lines.slice(0, tailAt);
  const tailLines = tailAt === -1 ? [] : lines.slice(tailAt + 1, workAt === -1 ? undefined : workAt);
  const workLines = workAt === -1 ? [] : lines.slice(workAt + 1);
  const transcript = same && size === same.size
    ? same.transcript
    : { ...readTranscript(linkLines.join("\n")), activity: readActivity(tailLines.join("\n")), work: readWork(workLines.join("\n")), sessionId };
  transcripts.set(address, { path, foundAt, size, transcript });
  return transcript;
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

// Opens a link in its app when installed (Linear, Slack), else in the browser.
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
// piped input otherwise) and the connector's tools load on demand.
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

// ---------- prompts in the terminal ----------

// Claude Code draws its chat on the alternate screen and scrolls it itself, so Herdr's history scroll
// can't reach a prompt: PgUp goes to Claude Code, and its screen is read after each page. Only whole
// pages: Claude Code speeds up line keys sent close together, so a line count lands somewhere
// different each time, while a page always moves half the screen.
const MAX_PAGES = 80;
// Claude Code repaints soon after a key: the screen is read every POLL_MS until it changed, at most
// MAX_POLLS times.
const POLL_MS = 16;
const MAX_POLLS = 12;
const MAX_ROWS = 128;

/** @param {{ cells: { text: string }[] }} row */
const toRowText = (row) => row.cells.map((cell) => cell.text || " ").join("");

/** @param {string} terminal @returns {string[] | null} */
const readScreen = (terminal) => {
  const size = terminalRows(terminal, 0, 0);
  if (!size) return null;
  const start = Math.max(0, size.total - MAX_ROWS);
  return terminalRows(terminal, start, size.total - start)?.rows.map(toRowText) ?? null;
};

/** @param {{ terminal: string, before: string[], sleep: (ms: number) => Promise<void> }} params */
const waitForRepaint = async ({ terminal, before, sleep }) => {
  for (let i = 0; i < MAX_POLLS; i++) {
    await sleep(POLL_MS);
    const next = readScreen(terminal);
    if (!next || next.some((row, r) => row !== before[r])) return next;
  }
  return readScreen(terminal);
};

// Scrolls the agent's chat to a prompt: PgUp in its terminal until the prompt's row shows (the same
// prompt sent later skipped). It stays where that page put it, in the screen's top half, or where it
// already was when on screen. Not found: paged back down. "noView": the terminal is not on screen;
// "notFound": not in the chat (cleared, compacted or shown shortened).
/**
 * @param {{ terminal: string, needle: string, skip: number, sleep: (ms: number) => Promise<void> }} params
 * @returns {Promise<{ status: "success" } | { status: "error", reason: "noView" | "notFound" }>}
 */
export async function scrollToPrompt({ terminal, needle, skip, sleep }) {
  let screen = readScreen(terminal);
  if (!screen) return { status: "error", reason: "noView" };
  run("agent.focus", { terminal });
  let page = readPromptPage({ fresh: screen, needle, left: skip });
  let pages = 0;
  while (page.status === "more" && pages < MAX_PAGES) {
    run("terminal.send_key", { keys: "pageup", terminal });
    pages++;
    const next = await waitForRepaint({ terminal, before: screen, sleep });
    if (!next) return { status: "error", reason: "noView" };
    page = readPromptPage({ fresh: getNewRows({ before: screen, after: next }), needle, left: page.left });
    screen = next;
  }
  if (page.status === "found") return { status: "success" };
  for (let i = 0; i < pages; i++) run("terminal.send_key", { keys: "pagedown", terminal });
  return { status: "error", reason: "notFound" };
}

// ---------- headline ----------

// macOS's Reduce Motion (System Settings › Accessibility › Display), what prefers-reduced-motion
// reads on the web. false when it is off, unset, or not macOS.
/** @returns {Promise<boolean>} */
export async function readReducedMotion() {
  try {
    const r = await exec("defaults", ["read", "com.apple.universalaccess", "reduceMotion"]);
    return r.code === 0 && r.stdout.trim() === "1";
  } catch {
    return false;
  }
}

/** @param {string} key */
const getHeadlineFile = (key) => `${getGatherFolder()}/${key}.headline.json`;
const getHeadlineScript = () => `${appHome()}/mods/gh44-omnia/context/service/headline.mjs`;
const HEADLINE_EXEC_TIMEOUT_MS = 45_000;
// The run log headline.mjs appends to (service/headline.mjs HEADLINE_RUNS_FILE).
const HEADLINE_RUNS_FILE = "headline-runs.jsonl";

// The saved headline under a key (getSummaryKey), or null.
/** @param {string} key @returns {Promise<import("./state.js").Headline | null>} */
export async function loadHeadline(key) {
  return readHeadline(parseJson(await readOptionalFile(getHeadlineFile(key)) ?? ""));
}

// Today's headline runs and their cost, from the run log headline.mjs writes.
/** @returns {Promise<{ runs: number, costUsd: number }>} */
export async function loadHeadlineUsageToday() {
  const text = await readOptionalFile(`${getGatherFolder()}/${HEADLINE_RUNS_FILE}`);
  return getHeadlineUsageToday({ runs: readHeadlineRuns(text ?? ""), now: new Date() });
}

// One headline run (service/headline.mjs, haiku, no tools), its input in a file as runGather's is.
/**
 * @param {{ key: string, inputHash: string, input: import("./state.js").HeadlineInput }} params
 * @returns {Promise<{ status: "success", headline: import("./state.js").Headline } | { status: "error", message: string }>}
 */
export async function runHeadline({ key, inputHash, input }) {
  const [node, claude] = await Promise.all([findProgram({ saved: null, probe: NODE_PROBE }), findProgram({ saved: null, probe: CLAUDE_PROBE })]);
  if (!node) return { status: "error", message: NO_NODE };
  if (!claude) return { status: "error", message: NO_CLAUDE };
  const inputFile = `${getGatherFolder()}/${key}-${Date.now()}-headline.input.json`;
  try {
    await ensureGatherFolder();
    await writeTextFile(inputFile, JSON.stringify(input), null);
    const args = [...NODE_FLAGS, getHeadlineScript(), "--key", key, "--hash", inputHash, "--input-file", inputFile, "--home", getDataFolder(), "--claude", claude];
    const r = await exec(node, args, { cwd: home(), timeout: HEADLINE_EXEC_TIMEOUT_MS });
    const outcome = parseJson(lastLine(r.stdout));
    const headline = outcome?.status === "success" ? readHeadline(outcome.headline) : null;
    if (headline) return { status: "success", headline };
    return { status: "error", message: String(outcome?.message ?? (lastLine(r.stderr) || `The headline exited with ${r.code}`)) };
  } catch (error) {
    return { status: "error", message: error instanceof Error ? error.message : String(error) };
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

// ---------- run in the agent ----------

// An Overview row's action: the agent's terminal takes the focus, then hc types the text and presses
// Enter, without the clipboard. A busy agent queues it. hc types nothing while the agent needs you
// (reason "blocked") or once its terminal is gone (reason "notFound").
/**
 * @param {{ terminal: string, text: string }} params
 * @returns {Promise<{ status: "success" } | { status: "error", reason: import("./state.js").SendFailureReason, message: string }>}
 */
export async function runInAgent({ terminal, text }) {
  run("agent.focus", { terminal });
  try {
    const r = await hc(["send", "--json", terminal, text]);
    if (r.code === 0) return { status: "success" };
    const failure = readSendFailure(r.stderr || r.stdout);
    return { status: "error", reason: failure.reason, message: failure.message || `hc send exited with ${r.code}` };
  } catch (error) {
    return { status: "error", reason: "failed", message: error instanceof Error ? error.message : String(error) };
  }
}
