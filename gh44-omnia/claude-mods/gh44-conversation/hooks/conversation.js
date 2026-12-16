// Pure helpers for the conversation rows: who a message is from, the child report in it, the
// spacing between bands, the tool group's summary and the turn's divider.

// Quiet text: durations, tool summaries, background-command lines.
export const NOISE_COLOR = "#5c5f66";
export const DIVIDER_COLOR = "#2f3136";
const CHIP_TEXT = "#0d0d0d";
/** @type {Record<ChildStatus, string>} */
const STATUS_COLORS = { done: "#4eba65", blocked: "#e5a54b", "needs-permission": "#e2716b" };

/** @typedef {"done" | "blocked" | "needs-permission"} ChildStatus */
/** @typedef {{ name: string, id: string, status: ChildStatus, summary: string }} ChildReport */

const HC_MESSAGE = /^<hc from="([^"]*)">([\s\S]*)<\/hc>$/;
const CHILD_REPORT = /^\[omnia\] child (\S+) \(([^)]+)\) (done|blocked|needs-permission): ([\s\S]*)$/;

// hc send wraps a message in <hc from="t4s lead-name">…</hc>, once per hop. from: the innermost sender.
/** @param {string} text @returns {{ from: string | null, body: string }} */
export const unwrapMessage = (text) => {
  const match = HC_MESSAGE.exec(text.trim());
  if (!match) return { from: null, body: text };
  const inner = unwrapMessage(match[2]);
  return { from: inner.from ?? match[1], body: inner.body };
};

// "[omnia] child review-feedback (t4j) done: Next: …", as omnia-child types it into its parent.
/** @param {string} body @returns {ChildReport | null} */
export const parseChildReport = (body) => {
  const match = CHILD_REPORT.exec(body.trim());
  if (!match) return null;
  return { name: match[1], id: match[2], status: /** @type {ChildStatus} */ (match[3]), summary: match[4].trim() };
};

/** @param {{ chip: "single" | "status", chipHex: string, status: ChildStatus }} params */
export const getChipColors = ({ chip, chipHex, status }) => ({ background: chip === "single" ? chipHex : STATUS_COLORS[status], text: CHIP_TEXT });

// The rows between bands are built from half rows, top to bottom. A half carries its band's color
// and its block's edge color (null: the terminal's own background, or no edge). Two halves make one
// row: ▀ or ▄ in the colored half, a colored blank when both match. A band's padding is one half
// row of its color.
/** @typedef {{ band: string | null, edge: string | null }} Half */
/** @typedef {{ glyph: string, color: string | null, background: string | null }} Cell */
/** @typedef {Cell & { edgeCell: Cell | null }} HalfRow */

/** @type {Half} */
const BLANK_HALF = { band: null, edge: null };

/** @param {{ count: number }} params @returns {Half[]} */
const blankHalves = ({ count }) => Array.from({ length: Math.round(count) }, () => BLANK_HALF);

// Above a prompt: the gap between turns, then the prompt band's top padding. An odd count gets one
// more blank half at the top, so the prompt starts on a whole row.
/** @param {{ gap: number, band: string | null, edge: string | null }} params @returns {Half[]} */
export const getHalvesAbove = ({ gap, band, edge }) => {
  const halves = [...blankHalves({ count: gap * 2 }), ...(band ? [{ band, edge }] : [])];
  return halves.length % 2 ? [BLANK_HALF, ...halves] : halves;
};

// Below a prompt: the band's bottom padding, the prompt-to-reply gap, then the reply band's top
// padding, so the gap comes before whatever row follows (a tool row or the reply). An odd count
// gets one more blank half in the gap.
/**
 * @param {{ promptGap: number, band: string | null, edge: string | null, replyBand: string | null, replyEdge: string | null }} params
 * @returns {Half[]}
 */
export const getHalvesBelow = ({ promptGap, band, edge, replyBand, replyEdge }) => {
  const top = band ? [{ band, edge }] : [];
  const gap = blankHalves({ count: promptGap * 2 });
  const bottom = replyBand ? [{ band: replyBand, edge: replyEdge }] : [];
  const isOdd = (top.length + gap.length + bottom.length) % 2 === 1;
  return [...top, ...gap, ...(isOdd ? [BLANK_HALF] : []), ...bottom];
};

/** @param {{ top: string | null, bottom: string | null }} params @returns {Cell} */
const getHalfCell = ({ top, bottom }) => {
  if (top === bottom) return { glyph: " ", color: null, background: top };
  if (top === null) return { glyph: "▄", color: bottom, background: null };
  return { glyph: "▀", color: top, background: bottom };
};

// The edge column's cell: a right-half bar in each half whose block has an edge, flush against
// the band. A half without one shows its band, so a block without an edge still reaches column 0.
/** @param {{ top: Half, bottom: Half }} params @returns {Cell | null} */
export const getEdgeCell = ({ top, bottom }) => {
  if (top.edge === null && bottom.edge === null) return null;
  if (top.edge !== null && bottom.edge !== null) return { glyph: "▐", color: top.edge, background: null };
  if (top.edge !== null) return { glyph: "▝", color: top.edge, background: bottom.band };
  return { glyph: "▗", color: bottom.edge, background: top.band };
};

/** @param {Half[]} halves @returns {HalfRow[]} */
export const packHalves = (halves) => {
  /** @type {HalfRow[]} */
  const rows = [];
  for (let i = 0; i < halves.length; i += 2) {
    const top = halves[i] ?? BLANK_HALF;
    const bottom = halves[i + 1] ?? BLANK_HALF;
    rows.push({ ...getHalfCell({ top: top.band, bottom: bottom.band }), edgeCell: getEdgeCell({ top, bottom }) });
  }
  return rows;
};

// "3s", "1m 4s", "1h 2m", as the engine words a turn.
/** @param {number} ms */
export const formatDuration = (ms) => {
  const seconds = Math.max(0, Math.round(ms / 1000));
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ${seconds % 60}s`;
  return `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
};

/** @typedef {{ tool: string, isErrored: boolean, isInterrupted: boolean, isRunning: boolean }} GroupCall */
/** @type {{ tools: string[], one: string, many: string, verb: string }[]} */
const TOOL_KINDS = [
  { tools: ["Bash", "BashOutput", "PowerShell"], verb: "Ran", one: "shell command", many: "shell commands" },
  { tools: ["Read", "NotebookRead"], verb: "Read", one: "file", many: "files" },
  { tools: ["Edit", "MultiEdit", "Write", "NotebookEdit"], verb: "Edited", one: "file", many: "files" },
  { tools: ["Grep", "Glob"], verb: "Searched", one: "pattern", many: "patterns" },
  { tools: ["WebFetch", "WebSearch"], verb: "Looked up", one: "page", many: "pages" },
];

// "Ran 2 shell commands, read 1 file". Null when a call is still running, errored or was
// interrupted: the engine's own rows show those.
/** @param {readonly GroupCall[]} calls @returns {string | null} */
export const getToolSummary = (calls) => {
  if (calls.length === 0 || calls.some((c) => c.isRunning || c.isErrored || c.isInterrupted)) return null;
  /** @type {Map<string, number>} */
  const counts = new Map();
  for (const call of calls) {
    const kind = TOOL_KINDS.find((k) => k.tools.includes(call.tool));
    const key = kind ? kind.verb : "Used";
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const parts = [...counts].map(([verb, count]) => {
    const kind = TOOL_KINDS.find((k) => k.verb === verb);
    const noun = kind ? (count === 1 ? kind.one : kind.many) : (count === 1 ? "tool" : "tools");
    return `${verb} ${count} ${noun}`;
  });
  return parts.map((p, i) => (i === 0 ? p : p.charAt(0).toLowerCase() + p.slice(1))).join(", ");
};

// The divider's label and the time beside it: inline joins them, right puts the time at the end.
/** @param {{ word: string, durationMs: number, clock: string | null, time: "inline" | "right" }} params */
export const getDividerText = ({ word, durationMs, clock, time }) => {
  const duration = `✻ ${word} for ${formatDuration(durationMs)}`;
  if (!clock) return { label: duration, right: null };
  return time === "inline" ? { label: `${duration} · done ${clock}`, right: null } : { label: duration, right: clock };
};
