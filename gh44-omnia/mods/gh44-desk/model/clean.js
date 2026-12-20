// Pure, so tests/ can load it.
// Clean mode (03 §2.4, §4.7; comps/shared/clean.js): a member's session as a reading view on the
// terminal's own surface. Only your prompts, the agent's replies, sub agent reports as reply cards,
// the skills it ran and a working line; tool calls, tool output and thinking are left out. Live sessions come from the
// Claude transcript (JSONL, getTranscriptEntries); demo sessions are the comp's entries already.

/**
 * @typedef {{ k: string, text?: string, command?: string }} SessionEntry The comp's session entry (user, say,
 *   report, skill, tool, think, ask, status); clean mode reads user, say, report and skill. A user entry
 *   typed as a slash command carries it (`/gh44-plan`); a skill entry's text is the skill's name.
 * @typedef {"done" | "blocked" | "needs"} ReportState
 * @typedef {{ name: string, address: string, state: ReportState, word: string, result: string }} ChildReport
 * @typedef {{ kind: "prompt", id: string, lines: string[], command: string | null }
 *   | { kind: "reply", id: string, text: string }
 *   | { kind: "report", id: string, state: ReportState, label: string, address: string, word: string, result: string }
 *   | { kind: "skill", id: string, name: string }
 *   | { kind: "working", id: string, state: "working" | "quiet", text: string }} CleanBlock
 * @typedef {"plain" | "strong" | "em" | "code" | "link"} RunStyle
 * @typedef {{ text: string, style: RunStyle, href?: string }} Run
 * @typedef {{ kind: "p", lines: Run[][] } | { kind: "list", items: Run[][] } | { kind: "code", lines: string[] }} ReplyPart
 */

// The newest blocks drawn: a long session keeps its end (clean mode sticks to the bottom).
export const MAX_BLOCKS = 300;
// Session entries kept per member between transcript reads.
export const MAX_ENTRIES = 600;

const ENTRY = { user: "user", say: "say", report: "report", skill: "skill" };
const REPORT_STATE = { done: "done", blocked: "blocked", "needs-permission": "needs" };

// The comp's report regex (clean.js reportLine), with Overview's address shape (machine/ prefix).
// bin/omnia-alert writes "child"; "sub agent" is read too, for when the wire format is renamed.
const CHILD_REPORT = /\[omnia\] (?:child|sub agent) (.+?) \(((?:[a-z0-9_-]+\/)?t[0-9a-z]+)\) (done|blocked|needs-permission)(?::[ \t]*([\s\S]*))?/;
const REPORT_START = /^\s*\[omnia\] (?:child|sub agent) /;
// The sub agent's own lead-in to its result ("Summary for lead: …"): the card says who it is from.
const RESULT_LEAD_IN = /^summary for (?:the )?lead:\s*/i;
// An hc message from another terminal: <hc from="t13c name">…</hc> (spike 0.2, C10).
const HC_WRAP = /^\s*<hc from="[^"]*">([\s\S]*?)<\/hc>\s*$/;
// Strings Claude Code writes as user entries that are not a prompt you typed.
const NOT_PROMPT = /^\s*<(local-command-stdout|local-command-stderr|local-command-caveat|task-notification|system-reminder|bash-stdout|bash-stderr|user-memory-input)\b/;
const INTERRUPTED = /^\[Request interrupted by user/;
const SYSTEM_REMINDER = /<system-reminder>[\s\S]*?<\/system-reminder>/g;
const PASTED_TAG = /<\/?pasted_content[^>]*>/g;
const COMMAND_NAME = /<command-name>([^<]*)<\/command-name>/;
const COMMAND_ARGS = /<command-args>([\s\S]*?)<\/command-args>/;

/** @param {unknown} value @returns {value is Record<string, any>} */
const isObject = (value) => typeof value === "object" && value !== null;

// A child report in a text, or null: `[omnia] child <name> (<address>) done|blocked|needs-permission: <result>`.
/** @param {string} text @returns {ChildReport | null} */
export const parseChildReport = (text) => {
  const m = CHILD_REPORT.exec(text);
  if (!m) return null;
  const word = m[3];
  return {
    name: m[1],
    address: m[2],
    state: /** @type {ReportState} */ (REPORT_STATE[/** @type {keyof typeof REPORT_STATE} */ (word)]),
    // The comp's words: "needs permission".
    word: word.replace("-", " "),
    result: (m[4] ?? "").replace(/<\/hc>\s*$/, "").replace(/\s+/g, " ").trim().replace(RESULT_LEAD_IN, ""),
  };
};

// What a user string shows as: a prompt, a report, or nothing (Claude Code's own notes).
/** @param {string} raw @returns {SessionEntry | null} */
const getUserEntry = (raw) => {
  if (NOT_PROMPT.test(raw) || INTERRUPTED.test(raw.trim())) return null;
  const command = COMMAND_NAME.exec(raw);
  if (command) {
    const args = (COMMAND_ARGS.exec(raw)?.[1] ?? "").trim();
    return { k: ENTRY.user, text: args ? `${command[1]} ${args}` : command[1], command: command[1] };
  }
  const inner = HC_WRAP.exec(raw)?.[1] ?? raw;
  const text = inner.replace(SYSTEM_REMINDER, "").replace(PASTED_TAG, "").replace(/^\n+|\s+$/g, "");
  if (!text) return null;
  if (REPORT_START.test(text) && parseChildReport(text)) return { k: ENTRY.report, text };
  return { k: ENTRY.user, text };
};

// A user entry's content: a string, or parts (text and images; tool results are not prompts).
/** @param {unknown} content @returns {SessionEntry | null} */
const getUserContent = (content) => {
  if (typeof content === "string") return getUserEntry(content);
  if (!Array.isArray(content)) return null;
  const parts = content.filter(isObject);
  if (parts.some((p) => p.type === "tool_result")) return null;
  let images = 0;
  const texts = parts.flatMap((p) => {
    if (p.type === "text" && typeof p.text === "string") return [p.text];
    if (p.type === "image") {
      images += 1;
      return [`[Image #${images}]`];
    }
    return [];
  });
  return texts.length ? getUserEntry(texts.join("\n")) : null;
};

// A message typed while the agent works (yours, or a sub agent's report through hc send) is not a
// user entry: Claude Code records it as a queued_command attachment when the turn takes it in.
/** @param {Record<string, any>} entry @returns {SessionEntry | null} */
const getQueuedEntry = (entry) => {
  const a = entry.attachment;
  if (!isObject(a) || a.type !== "queued_command" || typeof a.prompt !== "string") return null;
  if (a.commandMode !== undefined && a.commandMode !== "prompt") return null;
  return getUserEntry(a.prompt);
};

// An assistant content part as entries: its text, or the skill a Skill tool call runs.
/** @param {unknown} p @returns {SessionEntry[]} */
const getAssistantPart = (p) => {
  if (!isObject(p)) return [];
  if (p.type === "tool_use" && p.name === "Skill" && typeof p.input?.skill === "string" && p.input.skill.trim()) {
    return [{ k: ENTRY.skill, text: p.input.skill.trim().replace(/^\//, "") }];
  }
  if (p.type !== "text" || typeof p.text !== "string") return [];
  const text = p.text.trim();
  return text && text !== "(no content)" ? [{ k: ENTRY.say, text }] : [];
};

// Transcript entries (parsed JSONL objects, or lines to parse) as the comp's session entries: your
// prompts (user strings, not tool results, not meta, and messages queued mid-turn), sub agent
// reports, the agent's text replies and the skills it ran. Sidechains, thinking and other tool
// calls are dropped.
/** @param {unknown[]} lines @returns {SessionEntry[]} */
export const getTranscriptEntries = (lines) => lines.flatMap((line) => {
  /** @type {unknown} */
  let entry = line;
  if (typeof line === "string") {
    try {
      entry = JSON.parse(line);
    } catch {
      return [];
    }
  }
  if (!isObject(entry) || entry.isSidechain === true || entry.isMeta === true || entry.isCompactSummary === true) return [];
  const content = entry.message?.content;
  if (entry.type === "attachment") {
    const e = getQueuedEntry(entry);
    return e ? [e] : [];
  }
  if (entry.type === "user") {
    const e = getUserContent(content);
    return e ? [e] : [];
  }
  if (entry.type !== "assistant") return [];
  return (Array.isArray(content) ? content : typeof content === "string" ? [{ type: "text", text: content }] : []).flatMap(getAssistantPart);
});

// The working line under the session (clean.js): "Working · 6m", or "Working, no output for 12m"
// for a quiet member. null when the member is not working.
/** @param {{ state: string, wait: string }} params @returns {{ state: "working" | "quiet", text: string } | null} */
export const getWorkingLine = ({ state, wait }) => {
  if (state === "working") return { state: "working", text: wait ? `Working · ${wait}` : "Working" };
  if (state === "quiet") return { state: "quiet", text: wait ? `Working, no output for ${wait}` : "Working, no output" };
  return null;
};

/**
 * The blocks clean mode draws, oldest first, the newest MAX_BLOCKS of them. `labels` names sub agents
 * by address (`2 · clean-view`, their pane title), else a report shows the name it carries, never
 * the address. `showReports` is Settings
 * › Child reports in clean mode. `wait` is the member's time in its state (`6m`).
 * @param {{ entries: SessionEntry[], state: string, wait?: string, showReports?: boolean, labels?: Record<string, string> }} params
 * @returns {CleanBlock[]}
 */
export const getCleanBlocks = ({ entries, state, wait = "", showReports = true, labels = {} }) => {
  /** @type {CleanBlock[]} */
  const blocks = [];
  entries.forEach((e, i) => {
    const id = `b${i}`;
    const text = e.text ?? "";
    switch (e.k) {
      case ENTRY.user:
        if (text.trim()) blocks.push({ kind: "prompt", id, lines: text.split("\n"), command: e.command ?? null });
        return;
      case ENTRY.say:
        if (text.trim()) blocks.push({ kind: "reply", id, text });
        return;
      case ENTRY.report: {
        const report = showReports ? parseChildReport(text) : null;
        if (report) blocks.push({ kind: "report", id, state: report.state, label: labels[report.address] ?? report.name, address: report.address, word: report.word, result: report.result });
        return;
      }
      case ENTRY.skill:
        if (text) blocks.push({ kind: "skill", id, name: text });
        return;
      default:
        // Tool calls, thinking, status lines and asks: not part of the reading view (4.2 draws asks).
        return;
    }
  });
  const shown = blocks.slice(-MAX_BLOCKS);
  const working = getWorkingLine({ state, wait });
  if (working) shown.push({ kind: "working", id: "working", ...working });
  return shown;
};

// Inline marks the comp's markdown knows (session.js inline): **strong**, *em*, `code`, and
// [text](url) links. Code inside strong stays code.
const INLINE = /\*\*(.+?)\*\*|`([^`]+)`|(^|[^*\w])\*(?![\s*])([^*\n]+?)\*(?!\*)|\[([^\]\n]+)\]\((https?:\/\/[^)\s]+)\)/g;

/** @param {string} text @returns {Run[]} */
export const getInlineRuns = (text) => {
  /** @type {Run[]} */
  const runs = [];
  /** @param {string} t @param {RunStyle} style @param {string} [href] */
  const push = (t, style, href) => {
    if (!t) return;
    const last = runs[runs.length - 1];
    if (href) runs.push({ text: t, style, href });
    else if (last && last.style === style && !last.href) last.text += t;
    else runs.push({ text: t, style });
  };
  let at = 0;
  for (const m of text.matchAll(INLINE)) {
    const start = m.index ?? 0;
    if (m[1] !== undefined) {
      push(text.slice(at, start), "plain");
      for (const run of getInlineRuns(m[1])) push(run.text, run.style === "code" ? "code" : "strong");
    } else if (m[2] !== undefined) {
      push(text.slice(at, start), "plain");
      push(m[2], "code");
    } else if (m[5] !== undefined) {
      push(text.slice(at, start), "plain");
      push(m[5], "link", m[6]);
    } else {
      push(text.slice(at, start) + (m[3] ?? ""), "plain");
      push(m[4] ?? "", "em");
    }
    at = start + m[0].length;
  }
  push(text.slice(at), "plain");
  return runs;
};

const FENCE = /^\s*```/;
const LIST_ITEM = /^\s*[-*] /;
const HEADING = /^#{1,6}\s+/;

// A reply as the comp's markdown draws it (session.js markdown): paragraphs split by blank lines,
// a run of `- ` lines as a list, code fences kept line by line, headings as strong lines.
/** @param {string} text @returns {ReplyPart[]} */
export const getReplyParts = (text) => {
  /** @type {ReplyPart[]} */
  const parts = [];
  /** @type {ReplyPart | null} */
  let open = null;
  const close = () => {
    if (open) parts.push(open);
    open = null;
  };
  let isFence = false;
  for (const line of text.replace(/\r/g, "").split("\n")) {
    if (FENCE.test(line)) {
      if (isFence) {
        isFence = false;
        close();
      } else {
        close();
        isFence = true;
        open = { kind: "code", lines: [] };
      }
      continue;
    }
    if (isFence && open?.kind === "code") {
      open.lines.push(line);
      continue;
    }
    if (!line.trim()) {
      close();
      continue;
    }
    if (LIST_ITEM.test(line)) {
      if (open?.kind !== "list") {
        close();
        open = { kind: "list", items: [] };
      }
      open.items.push(getInlineRuns(line.replace(LIST_ITEM, "")));
      continue;
    }
    if (open?.kind !== "p") {
      close();
      open = { kind: "p", lines: [] };
    }
    const heading = HEADING.test(line);
    open.lines.push(heading ? [{ text: line.replace(HEADING, ""), style: "strong" }] : getInlineRuns(line));
  }
  close();
  return parts;
};

// Runs as words for a wrapping row: each word keeps its style (a link's words their href) and
// whether a space follows it.
/** @param {Run[]} runs @returns {{ text: string, style: RunStyle, isSpaced: boolean, href?: string }[]} */
export const getRunWords = (runs) => {
  /** @type {{ text: string, style: RunStyle, isSpaced: boolean, href?: string }[]} */
  const words = [];
  for (const run of runs) {
    const pieces = run.text.split(/( +)/);
    for (const piece of pieces) {
      if (!piece) continue;
      if (/^ +$/.test(piece)) {
        const last = words[words.length - 1];
        if (last) last.isSpaced = true;
        continue;
      }
      words.push(run.href ? { text: piece, style: run.style, isSpaced: false, href: run.href } : { text: piece, style: run.style, isSpaced: false });
    }
  }
  return words;
};

// Reading the transcript (06 change 5, C6): the first read opens 2 MB before the end (its first,
// partial line dropped), later reads go on from the byte offset read up to. A file shorter than
// that offset is a new one. io/transcript.js reads only when the file ends on a whole line.
const FIRST_READ_BYTES = 2_097_152;

// Where the next read starts, or null when nothing new was written.
/** @param {{ size: number, offset: number | null }} params @returns {{ from: number, isFirst: boolean } | null} */
export const getTranscriptStep = ({ size, offset }) => {
  if (offset === null || size < offset) return { from: Math.max(0, size - FIRST_READ_BYTES), isFirst: true };
  return size > offset ? { from: offset, isFirst: false } : null;
};

// Terminal or Clean per member (omnia.desk.modes): `term` unless set to `clean`.
export const MODE = { term: "term", clean: "clean" };

/** @param {{ modes: unknown, id: string }} params @returns {"term" | "clean"} */
export const getMemberMode = ({ modes, id }) => (modes && typeof modes === "object" && /** @type {Record<string, unknown>} */ (modes)[id] === MODE.clean ? "clean" : "term");

// ⌘\ (desk.js mod+\): the shown team tab's stage member flips between Terminal and Clean. Nothing
// on a shell tab or with a diff on the stage.
/** @param {{ tab: { kind: string, root?: string | null, focus?: string | null, diff?: unknown } | null, modes: unknown }} params @returns {{ id: string, mode: "term" | "clean" } | null} */
export const getModeToggle = ({ tab, modes }) => {
  if (!tab || tab.kind !== "team" || tab.diff) return null;
  const id = tab.focus ?? tab.root ?? null;
  if (!id) return null;
  return { id, mode: getMemberMode({ modes, id }) === MODE.clean ? "term" : "clean" };
};
