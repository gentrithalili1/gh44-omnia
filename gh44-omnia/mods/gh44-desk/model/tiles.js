// Pure, so tests/ can load it.
// The team tiles beside or under the stage (desk.js tile, desk.css .tile; 03 §4.4): which members
// get a tile, the note line (the Lead mark, or the reason tag plus the note) and the last lines of
// each member's terminal. Live lines come from `hc read` screen text, demo lines from the comp's
// sessions (desk.js lines()).
import { getTeam, isLead } from "./team.js";
import { isAttention, REASONS } from "./states.js";
import { getNoteText } from "./permission.js";

// The comp shows the last 10 lines; the strip under the stage only its last 2, and none on a tile
// that waits on you (its answer buttons take the room, 3.5).
export const TILE_LINES = 10;
export const STRIP_LINES = 2;
// Claude Code's spinner glyphs, in front of the working line ("✻ Working… (4m 12s · esc to interrupt)").
const SPINNER = /^\s*[●✻✢✳✶✽·*⏺]\s+\S.*…/;
// A solid rule across the screen: Claude Code's input box edges and the line over a prompt dialog.
const RULE = /^\s*─{4,}\s*$/;
// hc's own note under a read ("[hc] only its screen: …").
const HC_NOTE = /^\[hc\]/;
// hc marks a user prompt with a bar ("▏   ❯ Fix it").
const PROMPT_BAR = /^\s*▏\s*/;
// The input box sits in the last lines of the screen: two rules this close are its top and bottom.
const INPUT_BOX_SPAN = 6;

/** @typedef {{ text: string, isWorking: boolean }} TileLine */

// The members that get a tile: the team in tree order without the one on the stage.
/**
 * @template {{ id: string, lead: string | null }} M
 * @param {{ members: M[], root: string, focus: string | null }} params @returns {M[]}
 */
export const getTileMembers = ({ members, root, focus }) => {
  const byId = new Map(members.map((m) => [m.id, m]));
  return getTeam({ members: /** @type {any[]} */ (members), root })
    .filter((m) => m.id !== focus)
    .map((m) => /** @type {M} */ (byId.get(m.id)));
};

// How many lines a tile shows in this orientation and state.
/** @param {{ orientation: "strip" | "column", state: string }} params */
export const getTileLineLimit = ({ orientation, state }) => {
  if (orientation === "column") return TILE_LINES;
  return state === "needs" ? 0 : STRIP_LINES;
};

// Where the conversation ends on a screen: above Claude Code's input box, or above the rule over
// a permission or question dialog. The whole screen when there is no rule.
/** @param {string[]} lines */
const getContentEnd = (lines) => {
  const rules = lines.map((l, i) => (RULE.test(l) ? i : -1)).filter((i) => i >= 0);
  if (rules.length === 0) return lines.length;
  const last = rules[rules.length - 1];
  const before = rules.length > 1 ? rules[rules.length - 2] : -1;
  return before >= 0 && last - before <= INPUT_BOX_SPAN ? before : last;
};

// The last `n` lines worth showing from a terminal's screen text (`hc read`): no input box, no
// footer, no blank lines, no hc note. With isWorking, the last spinner line is the working line
// (drawn in the working color).
/** @param {{ text: string, n?: number, isWorking?: boolean }} params @returns {TileLine[]} */
export const getTailLines = ({ text, n = TILE_LINES, isWorking = false }) => {
  if (n <= 0) return [];
  const all = String(text ?? "").replace(/\r/g, "").split("\n").map((l) => l.replace(/\s+$/, "")).filter((l) => !HC_NOTE.test(l));
  const content = all.slice(0, getContentEnd(all))
    .map((l) => l.replace(PROMPT_BAR, ""))
    .filter((l) => l.trim() !== "" && !RULE.test(l));
  const tail = content.slice(-n);
  let working = -1;
  if (isWorking) {
    for (let i = tail.length - 1; i >= 0; i -= 1) {
      if (SPINNER.test(tail[i])) {
        working = i;
        break;
      }
    }
  }
  return tail.map((l, i) => ({ text: l, isWorking: i === working }));
};

// The comp strips markdown from a reply for its tile lines (desk.js plain).
/** @param {string} s */
const plain = (s) => s.replace(/\*\*(.+?)\*\*/g, "$1").replace(/`([^`]+)`/g, "$1").replace(/^- /gm, "").replace(/\*(.+?)\*/g, "$1");

/** @typedef {{ k: string, text?: string, name?: string, arg?: string, out?: string[], tool?: string }} SessionEntry */

// A demo member's last lines from its comp session (desk.js lines()).
/** @param {{ entries: SessionEntry[] | null | undefined, n?: number }} params @returns {TileLine[]} */
export const getSessionLines = ({ entries, n = TILE_LINES }) => {
  if (n <= 0) return [];
  /** @type {TileLine[]} */
  const out = [];
  /** @param {string} text @param {boolean} [isWorking] */
  const push = (text, isWorking = false) => out.push({ text, isWorking });
  for (const e of entries ?? []) {
    switch (e.k) {
      case "user":
      case "report":
        push(`> ${e.text ?? ""}`);
        break;
      case "think":
        push(`✻ ${e.text ?? ""}`);
        break;
      case "say":
        for (const line of plain(e.text ?? "").split(/\n+/)) if (line.trim()) push(`⏺ ${line}`);
        break;
      case "tool":
        push(`⏺ ${e.name ?? ""}(${e.arg ?? ""})`);
        for (const o of (e.out ?? []).slice(0, 1)) push(`  ⎿  ${o}`);
        break;
      case "ask":
        push(`? ${e.tool ?? ""} command · waiting for you`);
        break;
      case "status":
        push(`✻ ${e.text ?? ""}`, true);
        break;
      default:
        break;
    }
  }
  return out.slice(-n);
};

// What the note line under a working member says when its agent reported nothing (the comp's
// notes are the agent's own words; hc carries them as report.msg).
const FALLBACK_NOTES = { working: "Working", quiet: "Working, no output for a while", needs: "Waiting for you", blocked: "Blocked", done: "Turn ended", idle: "Turn ended" };

/**
 * @typedef {{ isLead: boolean, reason: { label: string, tone: "needs" | "blocked" } | null, text: string }} TileNote
 */

// The note line: the Lead mark where a child's reason tag sits, the reason tag on a member that
// waits (needs, blocked), then the note.
/**
 * @param {{ member: { id: string, state: string, reason: string | null, msg: string | null }, members: { id: string, lead: string | null, isLeadRole?: boolean }[] }} params
 * @returns {TileNote}
 */
export const getTileNote = ({ member, members }) => {
  const isLeadMember = isLead({ members: /** @type {any[]} */ (members), id: member.id });
  const tone = member.state === "blocked" ? "blocked" : "needs";
  const reason = isAttention(member.state)
    ? { label: member.reason ?? (member.state === "blocked" ? REASONS.error : "Needs you"), tone: /** @type {"needs" | "blocked"} */ (tone) }
    : null;
  const text = getNoteText(member.msg) ?? FALLBACK_NOTES[/** @type {keyof typeof FALLBACK_NOTES} */ (member.state)] ?? "";
  return { isLead: isLeadMember, reason, text };
};

// Members to read the screen of now: shown on a tile, never read yet, or working (their lines
// move), or changed state since the last read. Ordered as given.
/**
 * @param {{ members: { id: string, state: string }[], lastStates: Record<string, string> }} params @returns {string[]}
 */
export const getTailReads = ({ members, lastStates }) => members
  .filter((m) => !(m.id in lastStates) || m.state === "working" || m.state === "quiet" || lastStates[m.id] !== m.state)
  .map((m) => m.id);

// Guide lines (round 3, desk.css .tiles.linked; 03 §4.4). With the lead on the stage, lines in the
// tree-line color tie its children's tiles to it, in the 20px band between the stage and the tiles
// (the 8px gap plus the 12px link margin). Under the stage (strip) a line drops from the lead's
// glyph to the first tile's glyph and a bus 10px above the tiles branches to each tile's glyph;
// beside it (column) a line runs from the stage's edge to the first tile's head and a bus down the
// gap ticks into each tile. The tick sits on the glyphs: desk.css puts it 23px (x, strip) or 15px
// (y, column) inside the tile's 1px border; a Desk tile draws its border as a layer, so its content
// and glyph start at 0 and the tick at 23 or 15 hits the glyph's middle (16px padding + 7, 8 + 7),
// within a pixel of the stage head's glyph (checked in the guides-strip shot).
export const GUIDE_BAND = 20;
export const GUIDE_BUS = 10;
export const GUIDE_TICK = { strip: 23, column: 15 };

/**
 * One 1px line in the band. slot: in the band's part over tile `index` ("tile") or over the gap
 * after it ("gap"). dir: "across" runs from the stage toward the tiles, "along" runs the way the
 * tiles run. at: its position on the other axis. start, end: from and to along its own run, end
 * null for "to the slot's end". owner: the tile whose line it is (lit when that tile is lit).
 * @typedef {{ slot: "tile" | "gap", index: number, dir: "across" | "along", at: number, start: number, end: number | null, owner: number }} GuideSegment
 */

// The band's lines for `count` linked tiles, measured from each slot's start, so the band can lay
// its slots out as the tiles row does (equal tiles, 8px gaps) without knowing their size.
/** @param {{ count: number, orientation: "strip" | "column" }} params @returns {GuideSegment[]} */
export const getGuideSegments = ({ count, orientation }) => {
  const tick = GUIDE_TICK[orientation];
  /** @type {GuideSegment[]} */
  const out = [];
  for (let i = 0; i < count; i += 1) {
    // The tile's own tick: the first one from the stage's edge, the others from the bus.
    out.push({ slot: "tile", index: i, dir: "across", at: tick, start: i === 0 ? 0 : GUIDE_BUS, end: GUIDE_BAND, owner: i });
    // The bus from the tick before to this tick: its end in this slot belongs to this tile...
    if (i > 0) out.push({ slot: "tile", index: i, dir: "along", at: GUIDE_BUS, start: 0, end: tick + 1, owner: i });
    // ...its start in this slot and over the gap after it to the next tile.
    if (i < count - 1) {
      out.push({ slot: "tile", index: i, dir: "along", at: GUIDE_BUS, start: tick, end: null, owner: i + 1 });
      out.push({ slot: "gap", index: i, dir: "along", at: GUIDE_BUS, start: 0, end: null, owner: i + 1 });
    }
  }
  return out;
};
