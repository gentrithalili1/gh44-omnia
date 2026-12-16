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
/** @typedef {Cell & { edgeCell: Cell | null, corner: Cell | null }} HalfRow */

/** @type {Half} */
const BLANK_HALF = { band: null, edge: null };

/** @param {{ count: number }} params @returns {Half[]} */
const blankHalves = ({ count }) => Array.from({ length: Math.round(count) }, () => BLANK_HALF);

// A gap of half rows sits between two whole-row edges. When its halves and the bands' padding halves
// beside it come to an odd count, the band after the gap gets one more padding half (else the one
// before it), so every half step of the gap shows. With no band beside it a half gap can't be drawn
// and rounds up.
/** @param {{ before: Half | null, count: number, after: Half | null }} params @returns {Half[]} */
const joinHalves = ({ before, count, after }) => {
  const head = before ? [before] : [];
  const gap = blankHalves({ count });
  const tail = after ? [after] : [];
  if ((head.length + gap.length + tail.length) % 2 === 0) return [...head, ...gap, ...tail];
  if (after) return [...head, ...gap, after, after];
  if (before) return [before, before, ...gap];
  return [BLANK_HALF, ...gap];
};

// After a reply band's last row: its bottom padding half, then the gap's first half when that leaves
// an even count for the next prompt; else a second padding half.
/** @param {{ gap: number, band: string | null, replyBand: string | null }} params */
const isClosingGap = ({ gap, band, replyBand }) => replyBand !== null && Math.round(gap * 2) % 2 === (band ? 0 : 1) && gap > 0;

/** @param {{ gap: number, band: string | null, replyBand: string | null, replyEdge: string | null }} params @returns {Half[]} */
export const getClosingHalves = ({ gap, band, replyBand, replyEdge }) => {
  if (replyBand === null) return [];
  const padding = { band: replyBand, edge: replyEdge };
  return [padding, isClosingGap({ gap, band, replyBand }) ? BLANK_HALF : padding];
};

// Above a prompt: the rest of the gap between turns, then the prompt band's top padding.
/** @param {{ gap: number, band: string | null, edge: string | null, replyBand: string | null }} params @returns {Half[]} */
export const getHalvesAbove = ({ gap, band, edge, replyBand }) => joinHalves({
  before: null,
  count: Math.round(gap * 2) - (isClosingGap({ gap, band, replyBand }) ? 1 : 0),
  after: band ? { band, edge } : null,
});

// Below a prompt: the band's bottom padding, the prompt-to-reply gap, then the reply band's top
// padding, so the gap comes before whatever row follows (a tool row or the reply).
/**
 * @param {{ promptGap: number, band: string | null, edge: string | null, replyBand: string | null, replyEdge: string | null }} params
 * @returns {Half[]}
 */
export const getHalvesBelow = ({ promptGap, band, edge, replyBand, replyEdge }) => joinHalves({
  before: band ? { band, edge } : null,
  count: Math.round(promptGap * 2),
  after: replyBand ? { band: replyBand, edge: replyEdge } : null,
});

/** @param {{ top: string | null, bottom: string | null }} params @returns {Cell} */
const getHalfCell = ({ top, bottom }) => {
  if (top === bottom) return { glyph: " ", color: null, background: top };
  if (top === null) return { glyph: "▄", color: bottom, background: null };
  return { glyph: "▀", color: top, background: bottom };
};

// The edge column's cell: the bar in the right half of each half whose block has an edge, over its
// band, as beside the band's rows. A cell holds two colors, so at a cap the other half's color fills
// the rest of the cell (a quarter notch at the band's outer corner, never a sliver of another color
// beside the bar). Where two blocks' edges of different colors meet in one cell, the lower block's
// edge wins and the upper one stops half a row short.
/** @param {{ top: Half, bottom: Half }} params @returns {Cell | null} */
export const getEdgeCell = ({ top, bottom }) => {
  if (top.edge === null && bottom.edge === null) return null;
  if (bottom.edge === null) return { glyph: "▝", color: top.edge, background: bottom.band };
  if (top.edge === bottom.edge && top.band === bottom.band) return { glyph: "▐", color: bottom.edge, background: bottom.band };
  return { glyph: "▗", color: bottom.edge, background: top.band };
};

// Rounded corners: a cell can't draw a radius, so a band's outer corner cell drops a quarter row at its
// edge, one cell wide (about 8 by 5 px where Islands rounds 10 px). Only against the terminal's own
// background: where a band touches another, the corner stays square.
const CORNER_GLYPHS = { midTop: "▂", midBottom: "\u{1FB82}", cellTop: "▆", cellBottom: "\u{1FB85}" };

/** @param {{ top: string | null, bottom: string | null, prev: string | null, next: string | null }} params @returns {Cell | null} */
export const getCornerCell = ({ top, bottom, prev, next }) => {
  if (top === null && bottom !== null) return { glyph: CORNER_GLYPHS.midTop, color: bottom, background: null };
  if (top !== null && bottom === null) return { glyph: CORNER_GLYPHS.midBottom, color: top, background: null };
  if (top === null || top !== bottom) return null;
  if (prev === null && next !== null) return { glyph: CORNER_GLYPHS.cellTop, color: top, background: null };
  if (next === null && prev !== null) return { glyph: CORNER_GLYPHS.cellBottom, color: top, background: null };
  return null;
};

// Two halves make one row. before and after: the band of what sits above and below these halves (null:
// the terminal's background), so a full padding row knows which of its edges is the band's outer one.
/**
 * @param {{ halves: Half[], before?: string | null, after?: string | null, isRounded?: boolean }} params
 * @returns {HalfRow[]}
 */
export const packHalves = ({ halves, before = null, after = null, isRounded = false }) => {
  /** @type {HalfRow[]} */
  const rows = [];
  for (let i = 0; i < halves.length; i += 2) {
    const top = halves[i] ?? BLANK_HALF;
    const bottom = halves[i + 1] ?? BLANK_HALF;
    const prev = i === 0 ? before : halves[i - 1].band;
    const next = i + 2 >= halves.length ? after : halves[i + 2].band;
    const corner = isRounded ? getCornerCell({ top: top.band, bottom: bottom.band, prev, next }) : null;
    rows.push({ ...getHalfCell({ top: top.band, bottom: bottom.band }), edgeCell: getEdgeCell({ top, bottom }), corner });
  }
  return rows;
};

// The Omnia Pilot as a reply marker, two cells of text: a terminal row can't show Omnia's picture
// (Herdr's terminal doesn't answer Claude Code's image query). A white helmet whose visor takes the
// state's color, as Omnia's dark Pilot: blue while working, green when done.
/** @typedef {"working" | "done"} PilotState */
const PILOT_SHELL = "#ffffff";
/** @type {Record<PilotState, string>} */
const PILOT_VISORS = { working: "#5b9cff", done: "#4fbf86" };
/** @param {PilotState} state @returns {{ glyph: string, color: string, background: string }} */
export const getPilotHead = (state) => ({ glyph: "▛▜", color: PILOT_SHELL, background: PILOT_VISORS[state] });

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
