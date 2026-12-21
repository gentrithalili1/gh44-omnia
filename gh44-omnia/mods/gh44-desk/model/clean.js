// Pure, so tests/ can load it.
// Clean mode (03 §2.4, §4.7; comps/shared/clean.js): a member's session as a reading view on the
// terminal's own surface. Only your prompts, the agent's replies, sub agent reports as reply cards,
// the skills it ran and a working line; tool calls, tool output and thinking are left out. Live sessions come from the
// Claude transcript (JSONL, getTranscriptEntries); demo sessions are the comp's entries already.

/**
 * @typedef {{ k: string, text?: string, command?: string, note?: NoteKind, from?: string }} SessionEntry The comp's
 *   session entry (user, say, report, skill, note, tool, think, ask, status); clean mode reads user,
 *   say, report, skill and note. A user entry typed as a slash command carries it (`/gh44-plan`); a
 *   skill entry's text is the skill's name; a note is text Omnia or another agent typed in (`from`
 *   its sender's `<address> <name>`), not you.
 * @typedef {"brief" | "message"} NoteKind
 * @typedef {"done" | "blocked" | "needs"} ReportState
 * @typedef {{ name: string, address: string, state: ReportState, word: string, result: string }} ChildReport
 * @typedef {{ kind: "prompt", id: string, lines: string[], command: string | null, images: PromptImage[] }
 *   | { kind: "reply", id: string, text: string }
 *   | { kind: "report", id: string, state: ReportState, label: string, address: string, word: string, result: string }
 *   | { kind: "skill", id: string, name: string }
 *   | { kind: "note", id: string, note: NoteKind, from: string | null, text: string }
 *   | { kind: "working", id: string, state: "working" | "quiet", text: string }} CleanBlock
 * @typedef {"plain" | "strong" | "em" | "code" | "link" | "image"} RunStyle
 * @typedef {{ text: string, style: RunStyle, href?: string, n?: number }} Run An image run is a prompt's [Image #n] chip.
 */
/** @typedef {{ n: number, file: string }} PromptImage A pasted image of a prompt: its [Image #n] and its file. */

import { IMAGE_NOTE } from "../lib/agents/handover.js";

// The newest blocks drawn: a long session keeps its end (clean mode sticks to the bottom).
export const MAX_BLOCKS = 300;
// Session entries kept per member between transcript reads.
export const MAX_ENTRIES = 600;

const ENTRY = { user: "user", say: "say", report: "report", skill: "skill", note: "note" };
const REPORT_STATE = { done: "done", blocked: "blocked", "needs-permission": "needs" };

// The comp's report regex (clean.js reportLine), with Overview's address shape (machine/ prefix).
// bin/omnia-alert writes "child"; "sub agent" is read too, for when the wire format is renamed.
const CHILD_REPORT = /\[omnia\] (?:child|sub agent) (.+?) \(((?:[a-z0-9_-]+\/)?t[0-9a-z]+)\) (done|blocked|needs-permission)(?::[ \t]*([\s\S]*))?/;
const REPORT_START = /^\s*\[omnia\] (?:child|sub agent) /;
// The sub agent's own lead-in to its result ("Summary for lead: …"): the card says who it is from.
const RESULT_LEAD_IN = /^summary for (?:the )?lead:\s*/i;
// An hc message from another terminal: <hc from="t13c name">…</hc> (spike 0.2, C10). Desk's own
// input sends with no sender (io/hc.js send), so a sender means another agent typed it.
const HC_WRAP = /^\s*<hc from="([^"]*)">([\s\S]*?)<\/hc>\s*$/;
// The lead brief Omnia types into a new lead (gh44-agents/lead-brief.md, its fallbacks in leads.js
// and bin/omnia-child), then the topic you typed, which stays a prompt.
const LEAD_BRIEF = /^You are a lead\b[^\n]*?\bnow\b/;
const BRIEF_TOPIC = /\n\nYour topic: ([\s\S]+)$/;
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

// What a user string shows as: a prompt, a report, a note (the lead brief, another agent's
// message), or nothing (Claude Code's own notes). The lead brief's topic stays your prompt.
/** @param {string} raw @returns {SessionEntry[]} */
const getUserEntries = (raw) => {
  if (NOT_PROMPT.test(raw) || INTERRUPTED.test(raw.trim())) return [];
  const command = COMMAND_NAME.exec(raw);
  if (command) {
    const args = (COMMAND_ARGS.exec(raw)?.[1] ?? "").trim();
    return [{ k: ENTRY.user, text: args ? `${command[1]} ${args}` : command[1], command: command[1] }];
  }
  const wrap = HC_WRAP.exec(raw);
  const from = wrap?.[1].trim() ?? "";
  const text = (wrap?.[2] ?? raw).replace(SYSTEM_REMINDER, "").replace(PASTED_TAG, "").replace(/^\n+|\s+$/g, "");
  if (!text) return [];
  if (REPORT_START.test(text) && parseChildReport(text)) return [{ k: ENTRY.report, text }];
  if (LEAD_BRIEF.test(text)) {
    const topic = BRIEF_TOPIC.exec(text);
    const brief = topic ? text.slice(0, topic.index) : text;
    return [
      { k: ENTRY.note, note: "brief", text: brief },
      ...(topic ? [{ k: ENTRY.user, text: topic[1].trim() }] : []),
    ];
  }
  if (from) return [{ k: ENTRY.note, note: "message", from, text }];
  return [{ k: ENTRY.user, text }];
};

// A user entry's content: a string, or parts (text and images; tool results are not prompts).
/** @param {unknown} content @returns {SessionEntry[]} */
const getUserContent = (content) => {
  if (typeof content === "string") return getUserEntries(content);
  if (!Array.isArray(content)) return [];
  const parts = content.filter(isObject);
  if (parts.some((p) => p.type === "tool_result")) return [];
  let images = 0;
  const texts = parts.flatMap((p) => {
    if (p.type === "text" && typeof p.text === "string") return [p.text];
    if (p.type === "image") {
      images += 1;
      return [`[Image #${images}]`];
    }
    return [];
  });
  return texts.length ? getUserEntries(texts.join("\n")) : [];
};

// A message typed while the agent works (yours, or a sub agent's report through hc send) is not a
// user entry: Claude Code records it as a queued_command attachment when the turn takes it in.
/** @param {Record<string, any>} entry @returns {SessionEntry[]} */
const getQueuedEntries = (entry) => {
  const a = entry.attachment;
  if (!isObject(a) || a.type !== "queued_command" || typeof a.prompt !== "string") return [];
  if (a.commandMode !== undefined && a.commandMode !== "prompt") return [];
  return getUserEntries(a.prompt);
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
  if (entry.type === "attachment") return getQueuedEntries(entry);
  if (entry.type === "user") return getUserContent(content);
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
        if (text.trim()) {
          const prompt = getPromptImages(text);
          blocks.push({ kind: "prompt", id, lines: prompt.text.split("\n"), command: e.command ?? null, images: prompt.images });
        }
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
      case ENTRY.note: {
        // The sender by its pane title (`1 · audit`), else the name it gave, never the address.
        const [address = "", ...name] = (e.from ?? "").split(" ");
        const from = e.from ? labels[address] ?? (name.join(" ") || null) : null;
        if (text.trim()) blocks.push({ kind: "note", id, note: e.note === "brief" ? "brief" : "message", from, text });
        return;
      }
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
// [text](url) links. Code inside strong stays code. A bare web address (https://…, or a local
// server as localhost:4444) is a link too, and so is a code span that holds only one.
const INLINE = /\*\*(.+?)\*\*|`([^`]+)`|(^|[^*\w])\*(?![\s*])([^*\n]+?)\*(?!\*)|\[([^\]\n]+)\]\((https?:\/\/[^)\s]+)\)|(^|[^\w/.:@-])((?:https?:\/\/|(?:localhost|127\.0\.0\.1|0\.0\.0\.0):\d)[^\s<>"'`]*)/g;
// A web address: http(s), or a local server with its port.
const WEB_ADDRESS = /^(?:https?:\/\/\S+|(?:localhost|127\.0\.0\.1|0\.0\.0\.0):\d+(?:[/?#]\S*)?)$/;
// What ends a sentence after an address is not part of it.
const ADDRESS_TAIL = /[.,;:!?'")\]]+$/;

// A bare address as its words and where it goes (a local server gets http://); the sentence's
// closing punctuation after it stays text. A ")" stays when the address opened one.
/** @param {string} raw @returns {{ text: string, href: string, rest: string }} */
export const getAddressLink = (raw) => {
  let text = raw.replace(ADDRESS_TAIL, "");
  const opens = (text.match(/\(/g) ?? []).length;
  if (opens > (text.match(/\)/g) ?? []).length && raw.slice(text.length).startsWith(")")) text += ")";
  return { text, href: /^https?:\/\//.test(text) ? text : `http://${text}`, rest: raw.slice(text.length) };
};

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
      for (const run of getInlineRuns(m[1])) push(run.text, run.href ? "link" : run.style === "code" ? "code" : "strong", run.href);
    } else if (m[2] !== undefined) {
      push(text.slice(at, start), "plain");
      if (WEB_ADDRESS.test(m[2])) push(m[2], "link", getAddressLink(m[2]).href);
      else push(m[2], "code");
    } else if (m[5] !== undefined) {
      push(text.slice(at, start), "plain");
      push(m[5], "link", m[6]);
    } else if (m[8] !== undefined) {
      const link = getAddressLink(m[8]);
      push(text.slice(at, start) + (m[7] ?? ""), "plain");
      push(link.text, "link", link.href);
      push(link.rest, "plain");
    } else {
      push(text.slice(at, start) + (m[3] ?? ""), "plain");
      push(m[4] ?? "", "em");
    }
    at = start + m[0].length;
  }
  push(text.slice(at), "plain");
  return runs;
};

// A pasted image in a prompt, with its file ([Image #2: /…/image-2.png], what New work and Clean's
// input send) or without (an image pasted in the terminal: Claude Code keeps it in the transcript).
const IMAGE_REF = /\[Image #(\d+)(?:: ([^\]\n]+))?\]/g;
const IMAGE_CHIP = /\[Image #(\d+)\]/g;

// A prompt as Clean shows it: each [Image #n: path] as [Image #n], the line that tells Claude to
// open them gone, and the images that have a file, in order (one per number).
/** @param {string} text @returns {{ text: string, images: PromptImage[] }} */
export const getPromptImages = (text) => {
  /** @type {PromptImage[]} */
  const images = [];
  const shown = text.replace(IMAGE_NOTE, "").replace(IMAGE_REF, (_m, n, file) => {
    const number = Number(n);
    if (file?.trim() && !images.some((x) => x.n === number)) images.push({ n: number, file: file.trim() });
    return `[Image #${n}]`;
  }).replace(/\s+$/, "");
  return { text: shown, images };
};

// A prompt's line as runs: its words, its web addresses as links, each [Image #n] a chip. No
// markdown: a prompt is what you typed.
/** @param {string} line @returns {Run[]} */
export const getPromptRuns = (line) => line.split(IMAGE_CHIP).flatMap((piece, i) => {
  if (i % 2 === 1) return [{ text: `[Image #${piece}]`, style: /** @type {RunStyle} */ ("image"), n: Number(piece) }];
  return getAddressRuns(piece);
});

// Plain text with its bare web addresses as links.
const BARE_ADDRESS = /(^|[^\w/.:@-])((?:https?:\/\/|(?:localhost|127\.0\.0\.1|0\.0\.0\.0):\d)[^\s<>"'`]*)/g;
/** @param {string} text @returns {Run[]} */
const getAddressRuns = (text) => {
  /** @type {Run[]} */
  const runs = [];
  let at = 0;
  for (const m of text.matchAll(BARE_ADDRESS)) {
    const start = (m.index ?? 0) + m[1].length;
    const link = getAddressLink(m[2]);
    if (start > at) runs.push({ text: text.slice(at, start), style: "plain" });
    runs.push({ text: link.text, style: "link", href: link.href });
    at = start + link.text.length;
  }
  if (at < text.length) runs.push({ text: text.slice(at), style: "plain" });
  return runs;
};

// A thumbnail under a prompt: the image whole, at most THUMB.h high and THUMB.maxW wide; its box is
// never narrower than THUMB.minW (a very tall image sits centered in it).
export const THUMB = { h: 88, maxW: 264, minW: 24 };

/** @param {{ width: number, height: number }} size @returns {{ width: number, height: number }} */
export const getThumbSize = ({ width, height }) => {
  if (!(width > 0 && height > 0)) return { width: THUMB.h, height: THUMB.h };
  const scale = Math.min(THUMB.h / height, THUMB.maxW / width);
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
};

const FENCE = /^\s*(```|~~~)/;
// In a reply line: a markdown link or <autolink> (kept), a code span (a link when it holds only a web
// address), or a bare web address.
const REPLY_INLINE = /\[[^\]\n]+\]\([^)\s]+\)|<[^>\s]+>|`([^`]+)`|(^|[^\w/.:@-])((?:https?:\/\/|(?:localhost|127\.0\.0\.1|0\.0\.0\.0):\d)[^\s<>"'`]*)/g;
// Markdown's punctuation, escaped in text that is not markdown (a prompt is what you typed).
const MARKDOWN_PUNCT = /[\\`*_{}[\]<>()#+\-.!|~&]/g;
// A markdown line break: a source line break stays one, as Claude Code's terminal shows it.
const HARD_BREAK = "  ";

/** @param {{ text: string, href: string }} link */
const toMarkdownLink = ({ text, href }) => `[${escapeMarkdown(text)}](${href})`;

// Text that is not markdown, as markdown that shows it as is: punctuation escaped, leading spaces
// kept (four would start a code block), an empty line as one space.
/** @param {string} text */
export const escapeMarkdown = (text) => {
  const escaped = text.replace(MARKDOWN_PUNCT, "\\$&");
  const lead = escaped.length - escaped.trimStart().length;
  return "\u00A0".repeat(lead) + escaped.slice(lead) || "\u00A0";
};

// A reply as the markdown Clean's selectable text view draws (round 8): each source line break kept,
// a bare web address (https://…, localhost:4444) or a code span that holds only one as a link, code
// fences untouched.
/** @param {string} text */
export const getReplyMarkdown = (text) => {
  let isFence = false;
  return text.replace(/\r/g, "").split("\n").map((line) => {
    if (FENCE.test(line)) {
      isFence = !isFence;
      return line;
    }
    if (isFence || !line.trim()) return line;
    const linked = line.replace(REPLY_INLINE, (m, code, before, address) => {
      if (code !== undefined) return WEB_ADDRESS.test(code) ? toMarkdownLink({ text: code, href: getAddressLink(code).href }) : m;
      if (address === undefined) return m;
      const link = getAddressLink(address);
      return `${before}${toMarkdownLink(link)}${link.rest}`;
    });
    return `${linked}${HARD_BREAK}`;
  }).join("\n");
};

// A prompt's line (its runs, no image chip) as markdown: its words as typed, its addresses as links.
/** @param {Run[]} runs */
export const getPromptMarkdown = (runs) => {
  const text = runs.map((r) => (r.style === "link" && r.href ? toMarkdownLink({ text: r.text, href: r.href }) : escapeMarkdown(r.text))).join("");
  return text || "\u00A0";
};

// A link's words in markdown this file made: what a click on `url` names (its address when not found).
/** @param {{ markdown: string, url: string }} params */
export const getMarkdownLinkText = ({ markdown, url }) => {
  const end = markdown.indexOf(`](${url})`);
  const start = end < 0 ? -1 : markdown.lastIndexOf("[", end);
  if (start < 0) return url;
  return markdown.slice(start + 1, end).replace(/\\(.)/g, "$1");
};

// Runs as words for a wrapping row: each word keeps its style (a link's words their href) and
// whether a space follows it.
/** @typedef {{ text: string, style: RunStyle, isSpaced: boolean, href?: string, n?: number }} RunWord */
/** @param {Run[]} runs @returns {RunWord[]} */
export const getRunWords = (runs) => {
  /** @type {RunWord[]} */
  const words = [];
  for (const run of runs) {
    // An image chip is one piece: its words never wrap apart.
    if (run.style === "image") {
      words.push({ text: run.text, style: run.style, isSpaced: false, ...(run.n !== undefined ? { n: run.n } : {}) });
      continue;
    }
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

// The image viewer fits an image in its area, never past its actual size (its points: a Retina
// screenshot shows at the size it was on screen). zoom is the share of the actual size, in percent.
/** @param {{ points: { width: number, height: number }, area: { width: number, height: number } }} params @returns {{ width: number, height: number, zoom: number }} */
export const getViewerFit = ({ points, area }) => {
  if (!(points.width > 0 && points.height > 0)) return { width: 0, height: 0, zoom: 100 };
  const scale = Math.min(1, Math.max(0, area.width) / points.width, Math.max(0, area.height) / points.height);
  return { width: Math.round(points.width * scale), height: Math.round(points.height * scale), zoom: Math.round(scale * 100) };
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
