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

// Guide lines (round 5, item 3; was round 3's glyph ticks, desk.css .tiles.linked). With the lead
// on the stage, lines in the tree-line color tie its children's cards to it in the 20px band
// between the stage and the cards (the 8px gap plus the 12px link margin), as a tree reads: a stub
// leaves the middle of the stage's side, a trunk 10px out runs from the first card's middle to the
// last one's, and a tick branches into the middle of each card. Beside the stage (column) the side
// is its right edge and the middles are vertical; under it (strip) the bottom edge and horizontal.
// The stage spans the band's whole length, so its middle is the band's middle, always within the
// trunk. The band lays its slots out as the cards do (equal cards, 8px gaps), so a card's middle is
// its slot's middle at any size: the part splits each card slot into two equal halves around a 1px
// tick, and needs no card size.
export const GUIDE_BAND = 20;
export const GUIDE_BUS = 10;

/**
 * One slot of the band, in the cards' order. tile: over card `index`; the trunk runs through its
 * first half (isTrunkBefore: a card before it) and its second half (isTrunkAfter: a card after it);
 * its tick runs from the trunk to the card. gap: over the 8px gap after card `index`, the trunk
 * through all of it.
 * @typedef {{ kind: "tile", index: number, isTrunkBefore: boolean, isTrunkAfter: boolean } | { kind: "gap", index: number }} GuideSlot
 */

// The band's slots for `count` linked cards; none for none.
/** @param {{ count: number }} params @returns {GuideSlot[]} */
export const getGuideSlots = ({ count }) => {
  /** @type {GuideSlot[]} */
  const out = [];
  for (let i = 0; i < count; i += 1) {
    out.push({ kind: "tile", index: i, isTrunkBefore: i > 0, isTrunkAfter: i < count - 1 });
    if (i < count - 1) out.push({ kind: "gap", index: i });
  }
  return out;
};
