// The focused agent's links (from terminal labels, its Claude transcript and its branch), what its
// transcript says it did (activity, work since the last prompt), and the header's live line. Pure.
import { formatElapsed } from "../row-action.js";
import { toRecord, toText } from "../guards.js";
import { SECOND_MS, MINUTE_MS } from "../time.js";
import { toTypedPrompt, HC_NOTE } from "./terminal-prompts.js";

// A Linear key: 2 to 6 letters, a dash, a number ("WEB-412").
export const WHOLE_TICKET_ID = /^[A-Z]{2,6}-\d+$/;
// Bare IDs in a prompt count in uppercase only: "ABC-4601", not "utf-8".
const BARE_TICKET_IDS = /\b[A-Z]{2,6}-\d+\b/g;
const TICKET_IN_TITLE = /\b[A-Z]{2,6}-\d+\b/;
// A branch's ticket starts it or follows a "/": "abc-12-fix", "me/ABC-12", not "release-2024-10".
const TICKET_IN_BRANCH = /(?:^|\/)([a-z]{2,6}-\d+)(?=-|$)/i;
// Every link a prompt can hold: a Linear issue, project or document, a GitHub PR, a Slack message.
const LINK_URLS = /https:\/\/(?:linear\.app\/[a-z0-9-]+\/(?:issue|project|document)\/[A-Za-z0-9-]+|github\.com\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+\/pull\/\d+|[a-z0-9-]+\.slack\.com\/archives\/[A-Z0-9]+\/p\d+(?:\?[^\s)>"'\]]*)?)/g;
const PULL_REQUEST_URLS = /https:\/\/github\.com\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+\/pull\/\d+/g;
// A Bash call that opens a PR, or an MCP tool that does.
const CREATES_PULL_REQUEST = /\bgh pr create\b/;
const CREATE_PULL_REQUEST_TOOL = /create_pull_request/i;
// User lines Claude Code writes itself: shell and slash-command output.
const NOT_TYPED = /^\s*<(bash-input|bash-stdout|bash-stderr|local-command-stdout|local-command-stderr)>/;
// A slash command's record: only its args are what you typed ("/debug <Slack link>").
const SLASH_COMMAND = /^\s*<command-(?:name|message|args)>/;
const COMMAND_ARGS = /<command-args>([\s\S]*?)<\/command-args>/;
// The link.* label value for "not this one".
const UNLINKED = "none";

/** @param {unknown} value @returns {any[]} */
const toList = (value) => (Array.isArray(value) ? value : []);

/** @typedef {{ id: string, url: string | null }} TicketRef */
/** @typedef {{ url: string, repo: string, number: number }} PullRequestLink */
/** @typedef {{ url: string, at: number }} SlackThreadLink */
/** @typedef {{ url: string, title: string }} DocLink */
/** @typedef {{ ticket: TicketRef | null, pullRequests: PullRequestLink[], slackThreads: SlackThreadLink[], docs: DocLink[] }} AgentLinks */
/**
 * @typedef {{ kind: "ticket", ticket: TicketRef } | { kind: "pr", pullRequest: PullRequestLink }
 *   | { kind: "slack", thread: SlackThreadLink } | { kind: "doc", doc: DocLink }} ParsedLink
 */
// What an agent read of a Slack thread's first message: who wrote it and its text, one short line.
/** @typedef {{ author: string, text: string }} SlackThreadRead */
// slackReads: by getSlackThreadKey ("<channel>:<ts>"). promptTimes: each prompt's ISO time, or null.
/** @typedef {{ prompts: string[], promptTimes: (string | null)[], madePullRequests: string[], slackReads: Record<string, SlackThreadRead> }} Transcript */
// What the agent did last, from the transcript's tail: its last text reply and its last tool calls.
/** @typedef {{ lastReply: string, tools: string[] }} AgentActivity */
// A terminal's transcript, its last activity, and its Claude session (the file's name), which keys
// its headline.
/** @typedef {Transcript & { activity: AgentActivity, work: Work, sessionId: string | null }} AgentTranscript */
/** @type {AgentActivity} */
export const NO_ACTIVITY = { lastReply: "", tools: [] };
/** @type {AgentTranscript} */
export const NO_TRANSCRIPT = { prompts: [], promptTimes: [], madePullRequests: [], slackReads: {}, activity: NO_ACTIVITY, work: { prompt: "", promptAt: null, events: [], current: null, lastNote: "", children: [] }, sessionId: null };

// One link (or a bare ticket ID) as the tab keeps it, or null.
/** @param {string} text @returns {ParsedLink | null} */
function parseLink(text) {
  if (WHOLE_TICKET_ID.test(text)) return { kind: "ticket", ticket: { id: text, url: null } };
  const issue = /^(https:\/\/linear\.app\/[^/]+\/issue\/)([A-Za-z]{2,6}-\d+)/.exec(text);
  if (issue) {
    const id = issue[2].toUpperCase();
    return { kind: "ticket", ticket: { id, url: `${issue[1]}${id}` } };
  }
  const doc = /^https:\/\/linear\.app\/[^/]+\/(?:project|document)\/([A-Za-z0-9-]+)/.exec(text);
  if (doc) {
    // "checkout-retry-plan-3f2a1b9c0d12" reads "Checkout retry plan".
    const name = doc[1].replace(/-[0-9a-f]{8,}$/, "").replace(/-/g, " ");
    return { kind: "doc", doc: { url: doc[0], title: name.charAt(0).toUpperCase() + name.slice(1) } };
  }
  const pr = /^https:\/\/github\.com\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)\/pull\/(\d+)/.exec(text);
  if (pr) {
    const [, owner, repo, number] = pr;
    return { kind: "pr", pullRequest: { url: `https://github.com/${owner}/${repo}/pull/${number}`, repo: `${owner}/${repo}`, number: Number(number) } };
  }
  const slack = /^(https:\/\/[a-z0-9-]+\.slack\.com\/archives\/[A-Z0-9]+\/p)(\d{10})(\d{6})/.exec(text);
  if (slack) {
    // A reply's link names its thread in thread_ts: the thread is the one meant.
    const thread = /[?&]thread_ts=(\d{10})\.(\d{6})/.exec(text);
    const [seconds, micros] = thread ? [thread[1], thread[2]] : [slack[2], slack[3]];
    return { kind: "slack", thread: { url: `${slack[1]}${seconds}${micros}`, at: Number(seconds) * SECOND_MS } };
  }
  return null;
}

// The links in your prompts, in order; then the bare ticket IDs they name.
/** @param {string[]} prompts @returns {ParsedLink[]} */
const findPromptLinks = (prompts) => {
  const text = prompts.join("\n");
  return [...(text.match(LINK_URLS) ?? []), ...(text.match(BARE_TICKET_IDS) ?? [])]
    .map(parseLink)
    .filter((link) => link !== null);
};

/** @param {ParsedLink} link */
const getLinkKey = (link) => {
  switch (link.kind) {
    case "ticket": return `ticket:${link.ticket.id}`;
    case "pr": return `pr:${link.pullRequest.url.toLowerCase()}`;
    case "slack": return `slack:${link.thread.url}`;
    case "doc": return `doc:${link.doc.url}`;
    default: {
      /** @type {never} */
      const unknownLink = link;
      return unknownLink;
    }
  }
};

/** @template {ParsedLink} T @param {T[]} links @returns {T[]} */
const toUnique = (links) => links.filter((link, i) => links.findIndex((l) => getLinkKey(l) === getLinkKey(link)) === i);

// A label wins: "none" hides the slot, a link replaces what was found. undefined: no label.
/** @param {{ labels: Record<string, string>, slot: "ticket" | "pr" | "slack" }} params @returns {ParsedLink[] | undefined} */
const readLabel = ({ labels, slot }) => {
  const value = labels[`link.${slot}`];
  if (value === undefined) return undefined;
  const link = value === UNLINKED ? null : parseLink(value);
  return link ? [link] : [];
};

// The agent's links. In priority order: its link.* labels (hc label), the transcript (your
// prompts and the PRs the session opened), then its branch (the PR on it). The ticket goes as
// detectLinks: a label, a Linear issue your prompts link, the branch's, a bare ID your
// prompts name, then its PR's title. So "SHA-256" in a prompt does not hide the branch's ticket.
/**
 * @param {Transcript & { labels: Record<string, string>, branch: string | null, pullRequests: { branch: string, url: string, title: string }[] }} params
 * @returns {AgentLinks}
 */
export function findLinks({ labels, prompts, madePullRequests, branch, pullRequests }) {
  const fromPrompts = findPromptLinks(prompts);
  const branchPullRequest = branch ? pullRequests.find((p) => p.branch === branch)?.url : undefined;
  const pullRequestLinks = readLabel({ labels, slot: "pr" }) ?? [
    ...[...madePullRequests].reverse(),
    ...(branchPullRequest ? [branchPullRequest] : []),
  ].map(parseLink).concat(fromPrompts);
  const foundPullRequests = toUnique(pullRequestLinks.filter((l) => l !== null)).flatMap((l) => (l.kind === "pr" ? [l.pullRequest] : []));
  const branchTicket = branch ? TICKET_IN_BRANCH.exec(branch)?.[1]?.toUpperCase() : undefined;
  const pullRequestTitle = pullRequests.find((p) => p.url === foundPullRequests[0]?.url)?.title ?? "";
  const titleTicket = TICKET_IN_TITLE.exec(pullRequestTitle)?.[0];
  const ticketLinks = readLabel({ labels, slot: "ticket" }) ?? [
    ...fromPrompts.filter((l) => l.kind === "ticket" && l.ticket.url),
    ...(branchTicket ? [parseLink(branchTicket)] : []),
    ...fromPrompts.filter((l) => l.kind === "ticket" && !l.ticket.url),
    ...(titleTicket ? [parseLink(titleTicket)] : []),
  ];
  const slackLinks = readLabel({ labels, slot: "slack" }) ?? fromPrompts;
  const ticket = ticketLinks.find((l) => l?.kind === "ticket");
  return {
    ticket: ticket?.kind === "ticket" ? ticket.ticket : null,
    pullRequests: foundPullRequests,
    slackThreads: toUnique(slackLinks).flatMap((l) => (l.kind === "slack" ? [l.thread] : [])),
    docs: toUnique(fromPrompts).flatMap((l) => (l.kind === "doc" ? [l.doc] : [])),
  };
}

/** @param {string} line @returns {Record<string, any> | null} */
const parseLine = (line) => {
  try {
    const value = JSON.parse(line);
    return value && typeof value === "object" && !Array.isArray(value) ? value : null;
  } catch {
    return null;
  }
};

/** @param {unknown} content */
const toResultText = (content) => (typeof content === "string" ? content : toList(content).map((c) => toText(c?.text)).join("\n"));

const SLACK_READ_THREAD_TOOL = /slack_read_thread$/;
const THREAD_PARENT = "=== THREAD PARENT MESSAGE ===";
// Slack text is someone else's: kept as one short line, shown and quoted, never followed.
export const MAX_SLACK_TEXT = 120;
export const MAX_SLACK_NAME = 60;

/** @param {{ text: string, max: number }} params */
export const toShortLine = ({ text, max }) => {
  // Control and format characters first (ESC, bidi overrides, zero-width): a row or a terminal
  // paste must not act on them.
  const line = text.replace(/[\p{Cc}\p{Cf}]+/gu, (chars) => (/[\t\n\r]/.test(chars) ? " " : "")).replace(/\s+/g, " ").trim();
  return line.length > max ? `${line.slice(0, max - 1).trimEnd()}…` : line;
};

// "C0FAKE123:1700000000.123456": a thread by its channel and ts, or null when either is not one.
/** @param {{ channel: string, ts: string }} params */
export const getSlackThreadKey = ({ channel, ts }) => (/^[A-Z0-9]+$/.test(channel) && /^\d{10}\.\d{6}$/.test(ts) ? `${channel}:${ts}` : null);

// The key of a thread link, as getSlackThreadKey makes it.
/** @param {string} url */
export const getSlackThreadKeyOfUrl = (url) => {
  const match = /\/archives\/([A-Z0-9]+)\/p(\d{10})(\d{6})/.exec(url);
  return match ? getSlackThreadKey({ channel: match[1], ts: `${match[2]}.${match[3]}` }) : null;
};

// The parent message of the Slack connector's slack_read_thread answer: its author and text.
/** @param {string} result @returns {SlackThreadRead | null} */
function readThreadParent(result) {
  let messages = result;
  try {
    const value = JSON.parse(result);
    if (typeof value?.messages === "string") messages = value.messages;
  } catch {
    // Not JSON: the answer is the text itself.
  }
  const start = messages.indexOf(THREAD_PARENT);
  if (start === -1) return null;
  const [parent = ""] = messages.slice(start + THREAD_PARENT.length).split(/\n===/);
  const lines = parent.split("\n");
  const from = lines.find((line) => line.startsWith("From:"))?.slice("From:".length) ?? "";
  const author = toShortLine({ text: from.replace(/<[^>]*>|\([^)]*\)/g, ""), max: MAX_SLACK_NAME });
  const text = toShortLine({ text: lines.filter((line) => line.startsWith(">")).map((line) => line.replace(/^>\s?/, "")).join(" "), max: MAX_SLACK_TEXT });
  return author && text ? { author, text } : null;
}

// What a Claude transcript (JSONL) tells about links: the prompts you typed (not the skill text,
// command output or compact summaries Claude Code adds), and the PR URL each `gh pr create` or create_pull_request call returned.
/** @param {string} text @returns {Transcript} */
export function readTranscript(text) {
  /** @type {string[]} */
  const prompts = [];
  /** @type {(string | null)[]} */
  const promptTimes = [];
  const createIds = new Set();
  /** @type {string[]} */
  const madePullRequests = [];
  // slack_read_thread calls by id: the thread each one read.
  /** @type {Map<string, string>} */
  const threadReads = new Map();
  /** @type {Record<string, SlackThreadRead>} */
  const slackReads = {};
  for (const line of text.split("\n")) {
    const entry = parseLine(line);
    const content = entry?.message?.content;
    if (!entry || !content) continue;
    if (entry.type === "user" && typeof content === "string") {
      if (entry.isMeta === true || entry.isCompactSummary === true || NOT_TYPED.test(content)) continue;
      const typed = SLASH_COMMAND.test(content) ? (COMMAND_ARGS.exec(content)?.[1] ?? "").trim() : content;
      if (typed) {
        prompts.push(typed);
        promptTimes.push(toText(entry.timestamp) || null);
      }
      continue;
    }
    for (const part of toList(content)) {
      const isCreate = part?.type === "tool_use"
        && ((part.name === "Bash" && CREATES_PULL_REQUEST.test(toText(part.input?.command))) || CREATE_PULL_REQUEST_TOOL.test(toText(part.name)));
      if (isCreate) createIds.add(part.id);
      if (part?.type === "tool_use" && SLACK_READ_THREAD_TOOL.test(toText(part.name))) {
        const key = getSlackThreadKey({ channel: toText(part.input?.channel_id), ts: toText(part.input?.message_ts) });
        if (key) threadReads.set(part.id, key);
      }
      const threadKey = part?.type === "tool_result" && part.is_error !== true ? threadReads.get(part.tool_use_id) : undefined;
      if (threadKey) {
        const read = readThreadParent(toResultText(part.content));
        if (read) slackReads[threadKey] = read;
      }
      if (part?.type === "tool_result" && createIds.has(part.tool_use_id)) {
        const url = toResultText(part.content).match(PULL_REQUEST_URLS)?.pop();
        if (url && !madePullRequests.includes(url)) madePullRequests.push(url);
      }
    }
  }
  return { prompts, promptTimes, madePullRequests, slackReads };
}

const MAX_REPLY = 280;
const MAX_TOOL = 80;
const MAX_TOOLS = 5;

// One tool call as a short line: "Edit view.js", "Bash gh pr checks 61", "Slack read thread".
/** @param {{ name: string, input: Record<string, any> }} params */
const toToolLine = ({ name, input }) => {
  const file = toText(input.file_path || input.notebook_path || input.path).split("/").pop() ?? "";
  const detail = file || toText(input.command || input.pattern || input.description || input.query || input.url);
  const short = name.replace(/^mcp__(?:claude_ai_)?/, "").replace(/__/g, " ").replace(/_/g, " ");
  return toShortLine({ text: detail ? `${short} ${detail}` : short, max: MAX_TOOL });
};

// What the transcript's last lines say the agent did: its last text reply and its last tool calls,
// oldest first. Lines cut short by the tail are skipped.
/** @param {string} text @returns {AgentActivity} */
export function readActivity(text) {
  let lastReply = "";
  /** @type {string[]} */
  const tools = [];
  for (const line of text.split("\n")) {
    const entry = parseLine(line);
    if (entry?.type !== "assistant") continue;
    for (const part of toList(entry.message?.content)) {
      if (part?.type === "text" && toText(part.text).trim()) lastReply = toShortLine({ text: toText(part.text), max: MAX_REPLY });
      if (part?.type === "tool_use") tools.push(toToolLine({ name: toText(part.name), input: toRecord(part.input) }));
    }
  }
  return { lastReply, tools: tools.slice(-MAX_TOOLS) };
}

// ---------- Work since the last prompt ----------

// What the agent did since your last prompt: the prompt, then each short note it wrote and
// each call it described (a command's description, a skill, a sub-agent), from its transcript.
// count: how many times the agent did it (a step done again moves to its newest place).
/** @typedef {{ title: string, at: number | null, count: number }} WorkEvent */
// current: the newest thing the agent did since the prompt (a call or a note), for the header's live
// line. lastNote: its newest note's first sentence. children: the child agents it started (omnia-child --name).
/** @typedef {({ kind: "tool", name: string } & ToolActivity) | { kind: "note", text: string }} CurrentAction */
/**
 * @typedef {{ prompt: string, promptAt: number | null, events: WorkEvent[], current: CurrentAction | null, lastNote: string,
 *   children: string[] }} Work
 */
/** @type {Work} */
export const NO_WORK = { prompt: "", promptAt: null, events: [], current: null, lastNote: "", children: [] };
const MAX_STEP = 90;
// A note's first sentence: up to its first ".", "!" or "?" before a space, or its line end. A question
// or exclamation keeps its mark; a period goes.
const FIRST_SENTENCE = /^(.+?)(?:\.(?:\s|$)|([?!])(?:\s|$)|\n|$)/;

/** @param {unknown} value */
const toMs = (value) => {
  const ms = typeof value === "string" ? Date.parse(value) : NaN;
  return Number.isFinite(ms) ? ms : null;
};

/** @param {string} text */
const toStepTitle = (text) => {
  const plain = text.replace(/[*_`#>]+/g, "").trim();
  const match = FIRST_SENTENCE.exec(plain);
  const sentence = match ? `${match[1]}${match[2] ?? ""}` : plain;
  return toShortLine({ text: sentence, max: MAX_STEP });
};

// A typed prompt as one line: a slash command keeps its name ("/gh44-clarify THU-5091").
/** @param {string} content */
const toPromptLine = (content) => {
  if (SLASH_COMMAND.test(content)) {
    const name = /<command-name>([\s\S]*?)<\/command-name>/.exec(content)?.[1]?.trim() ?? "";
    const args = (COMMAND_ARGS.exec(content)?.[1] ?? "").trim();
    return toShortLine({ text: `${name} ${args}`, max: MAX_STEP });
  }
  // A note from another agent (hc) is a prompt too; Claude Code's own notices are not.
  const typed = toTypedPrompt(content) ?? HC_NOTE.exec(content)?.[1]?.trim() ?? "";
  return typed ? toShortLine({ text: typed, max: MAX_STEP }) : "";
};

// A tool call as a step, only when it says what it is for.
/** @param {{ name: string, input: Record<string, any> }} params */
const toToolStep = ({ name, input }) => {
  if (name === "Skill") return toText(input.skill) ? `Run /${toText(input.skill)}` : "";
  return toStepTitle(toText(input.description));
};

// The transcript's lines from the last prompt on (client.js keeps them): the prompt, then its work.
/** @param {string} text @returns {Work} */
export function readWork(text) {
  /** @type {Work} */
  const work = { ...NO_WORK, events: [], children: [] };
  for (const line of text.split("\n")) {
    const entry = parseLine(line);
    if (!entry) continue;
    const content = entry.message?.content;
    if (entry.type === "user" && typeof content === "string") {
      if (entry.isMeta === true || entry.isCompactSummary === true || NOT_TYPED.test(content)) continue;
      const prompt = toPromptLine(content);
      if (!prompt) continue;
      work.prompt = prompt;
      work.promptAt = toMs(entry.timestamp);
      work.events = [];
      work.current = null;
      work.lastNote = "";
      continue;
    }
    if (entry.type !== "assistant") continue;
    const at = toMs(entry.timestamp);
    for (const part of toList(content)) {
      if (part?.type === "tool_use") {
        const name = toText(part.name);
        const input = toRecord(part.input);
        const child = CHILD_NAME.exec(toText(input.command))?.[1];
        if (child && !work.children.includes(child)) work.children.push(child);
        work.current = { kind: "tool", name, ...toToolActivity({ name, input, children: work.children }) };
      }
      if (part?.type === "text" && toStepTitle(toText(part.text))) {
        work.lastNote = toStepTitle(toText(part.text));
        work.current = { kind: "note", text: work.lastNote };
      }
      const title = part?.type === "text" ? toStepTitle(toText(part.text))
        : part?.type === "tool_use" ? toToolStep({ name: toText(part.name), input: toRecord(part.input) }) : "";
      // The same step said twice in a row is one; said again later, it moves to the end and counts.
      if (!title || work.events.at(-1)?.title === title) continue;
      const earlier = work.events.findIndex((event) => event.title === title);
      const count = earlier === -1 ? 1 : (work.events[earlier]?.count ?? 0) + 1;
      if (earlier !== -1) work.events.splice(earlier, 1);
      work.events.push({ title, at, count });
    }
  }
  return work;
}

// A time in the header: seconds under a minute ("12s"), then as the rows show it ("4m", "2h").
/** @param {number} ms */
export const formatShortElapsed = (ms) => (ms < MINUTE_MS ? `${Math.max(1, Math.round(ms / SECOND_MS))}s` : formatElapsed(ms));

// ---------- the header's live line ----------

// What a call says the agent is doing: working on it, waiting on something else (a child agent, a
// sub-agent, a background task), or asking you (AskUserQuestion).
/** @typedef {"working" | "waiting" | "asking"} ToolActivityKind */
/** @typedef {{ activity: ToolActivityKind, text: string }} ToolActivity */
// The header's second line: what the agent does this moment. kind picks its glyph: a spinner only for "working".
/** @typedef {"working" | "waiting" | "blocked" | "idle"} LiveKind */
/** @typedef {{ kind: LiveKind, text: string }} LiveLine */

const MAX_LIVE = 90;
const MAX_LIVE_DETAIL = 60;
const CHILD_NAME = /\bomnia-child\b[^\n]*?--name[= ]+["']?([\w.-]+)/;
const HC_WAIT = /\bhc wait\b/;
const TEST_RUN = /\b(?:test|tests|vitest|jest|pytest|playwright|node --test|test:light)\b/;
const LINT_RUN = /\b(?:lint|eslint|oxlint|tsc|typecheck)\b/;
const SLEEP_RUN = /^\s*sleep\b/;
// Calls that only wait for work running elsewhere.
const WAIT_TOOLS = ["TaskOutput", "BashOutput", "Monitor"];
const EDIT_TOOLS = ["Edit", "MultiEdit", "NotebookEdit"];
const SEARCH_TOOLS = ["Grep", "Glob", "ToolSearch"];
const SUB_AGENT_TOOLS = ["Agent", "Task"];

// A file as the line names it: its folder and name ("context/view.js").
/** @param {string} path */
const toShortPath = (path) => path.split("/").filter(Boolean).slice(-2).join("/");

/** @param {string} text */
const toDetail = (text) => toShortLine({ text, max: MAX_LIVE_DETAIL });

// A Bash call in plain words: waits (hc wait, sleep) wait; tests and lint say so; else its description.
/** @param {{ input: Record<string, any>, children: string[] }} params @returns {ToolActivity} */
const toBashActivity = ({ input, children }) => {
  const command = toText(input.command);
  if (HC_WAIT.test(command)) return { activity: "waiting", text: `Waiting on ${children.length ? children.join(", ") : "child agents"}` };
  if (SLEEP_RUN.test(command)) return { activity: "waiting", text: "Waiting" };
  if (/\bgit commit\b/.test(command)) return { activity: "working", text: "Committing" };
  if (/\bgit push\b/.test(command)) return { activity: "working", text: "Pushing" };
  if (/\bgh pr create\b/.test(command)) return { activity: "working", text: "Opening a PR" };
  if (TEST_RUN.test(command)) return { activity: "working", text: "Running tests" };
  if (LINT_RUN.test(command)) return { activity: "working", text: "Running lint and types" };
  const description = toText(input.description);
  if (description) return { activity: "working", text: toDetail(description) };
  const program = command.trim().split(/\s+/).slice(0, 2).join(" ");
  return { activity: "working", text: program ? `Running ${toDetail(program)}` : "Running a command" };
};

// One call in plain words: "Editing context/view.js", "Running tests", "Waiting on omnia-rule-hook".
/** @param {{ name: string, input: Record<string, any>, children: string[] }} params @returns {ToolActivity} */
export function toToolActivity({ name, input, children }) {
  const file = toShortPath(toText(input.file_path || input.notebook_path || input.path));
  /** @param {string} text @returns {ToolActivity} */
  const working = (text) => ({ activity: "working", text });
  if (name === "Bash") return toBashActivity({ input, children });
  if (EDIT_TOOLS.includes(name)) return working(file ? `Editing ${file}` : "Editing");
  if (name === "Write") return working(file ? `Writing ${file}` : "Writing");
  if (name === "Read") return working(file ? `Reading ${file}` : "Reading");
  if (SEARCH_TOOLS.includes(name)) {
    const pattern = toText(input.pattern || input.query);
    return working(pattern ? `Searching for ${toDetail(pattern)}` : "Searching");
  }
  if (name === "WebSearch") return working(`Searching the web${input.query ? ` for ${toDetail(toText(input.query))}` : ""}`);
  if (name === "WebFetch") {
    const host = /^https?:\/\/([^/]+)/.exec(toText(input.url))?.[1];
    return working(host ? `Reading ${host}` : "Reading a page");
  }
  if (name === "Skill") return working(input.skill ? `Running /${toText(input.skill)}` : "Running a skill");
  if (name === "TodoWrite") {
    const doing = toList(input.todos).map(toRecord).find((todo) => todo.status === "in_progress");
    return working(doing ? toDetail(toText(doing.activeForm || doing.content)) : "Planning");
  }
  if (SUB_AGENT_TOOLS.includes(name)) {
    const what = toText(input.description || input.subagent_type);
    return { activity: "waiting", text: what ? `Waiting on agent: ${toDetail(what)}` : "Waiting on a sub-agent" };
  }
  if (WAIT_TOOLS.includes(name)) return { activity: "waiting", text: "Waiting on a background task" };
  if (name === "AskUserQuestion") {
    const question = toText(toRecord(toList(input.questions)[0]).question);
    return { activity: "asking", text: question ? toDetail(question) : "a question" };
  }
  const mcp = /^mcp__(?:claude_ai_)?([^_]+(?:_[^_]+)*?)__(.+)$/.exec(name);
  if (mcp) return working(`Using ${mcp[1].replace(/_/g, " ")}: ${mcp[2].replace(/_/g, " ")}`);
  return working(name ? `Using ${name}` : "Working");
}

/** @param {string} text */
const lowerFirst = (text) => text.charAt(0).toLowerCase() + text.slice(1);

// The header's live line, without AI: the agent's status from Herdr and its newest action from the transcript.
// Working: the running call said plainly, else its newest note. Blocked: what it waits on you for.
// Idle (and done): what it finished last.
/** @param {{ agentStatus: import("herdr").Status | null, work: Work }} params @returns {LiveLine} */
export function getLiveLine({ agentStatus, work }) {
  const { current } = work;
  const line = (/** @type {LiveKind} */ kind, /** @type {string} */ text) => ({ kind, text: toShortLine({ text, max: MAX_LIVE }) });
  switch (agentStatus) {
    case "blocked": {
      if (current?.kind === "tool" && current.activity === "asking") return line("blocked", `Needs you: ${current.text}`);
      if (current?.kind === "tool") return line("blocked", `Needs you: allow ${lowerFirst(current.text)}`);
      return line("blocked", current ? `Needs you: ${current.text}` : "Needs you");
    }
    case "working": {
      if (current?.kind === "tool" && current.activity === "asking") return line("blocked", `Needs you: ${current.text}`);
      if (current?.kind === "tool") return line(current.activity === "waiting" ? "waiting" : "working", current.text);
      return line("working", current?.text || "Thinking");
    }
    case "done":
    case "idle":
    case null: {
      const last = work.lastNote || work.prompt;
      return line("idle", last ? `Idle · last: ${last}` : "Idle");
    }
    default: {
      /** @type {never} */
      const unknownStatus = agentStatus;
      return unknownStatus;
    }
  }
}
