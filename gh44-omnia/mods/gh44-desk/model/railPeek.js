// Pure, so tests/ can load it.
// The rail's peek: one cell's group unfolded beside the rail. Its rows (a team each, or a lead with
// its children), how tall the panel is and where it opens. The panel is a window overlay, sized
// before it draws.
import { getWaitText, isAttention, STATE_RANK } from "./states.js";
import { getUrgentState } from "./urgent.js";
import { getNoteText, isPermissionWait } from "./permission.js";
import { getShortSpaceName } from "./sidebar.js";
import { getSeenState, PLAIN_LOGO } from "./logos.js";
import { SIZE } from "./tokens.js";

/** @typedef {import("./world.js").DeskMember} DeskMember */
/**
 * speaker: the agent whose words, screen and permission the row shows (the waiting one of a team).
 * @typedef {{ id: string, name: string, logo: import("./logos.js").DeskLogo, isLead: boolean, isChild: boolean, isCurrent: boolean, state: string, wait: string,
 *   note: string | null, speaker: string, isAsking: boolean, chip: string | null, segments: string[] }} PeekRow
 */

// The first peek opens after a short rest on a cell, so crossing the rail opens nothing; with one
// open, the next cell's opens at once. Leaving closes it after the time it takes to cross the gap.
export const PEEK_OPEN_MS = 250;
export const PEEK_HIDE_MS = 180;
export const PEEK_READ_MS = 2_000;
export const PEEK_LINES = 6;
// The input box and blank lines drop out of what is read.
export const PEEK_READ_LINES = 32;

export const PEEK_BOX = { width: 348, border: 1, headH: 36, rowH: 28, noteH: 16, askH: 30, rowsPad: 4, tailLineH: 16, tailPad: 8, tailGap: 8, minRowsH: 84 };
const PEEK_GAP = 4;
const PEEK_EDGE = 8;

const FALLBACK_NOTES = { working: "Working", quiet: "Working, no output for a while", needs: "Waiting for you", blocked: "Blocked", done: "Turn ended", idle: "Turn ended" };

/** @param {DeskMember} m */
const getNote = (m) => getNoteText(m.msg) ?? FALLBACK_NOTES[/** @type {keyof typeof FALLBACK_NOTES} */ (m.state)] ?? "";

// Who speaks for a team: its agent that waits on you, then its blocked one, else its first.
/** @param {DeskMember[]} team */
const getSpeaker = (team) => [...team].filter((m) => isAttention(m.state)).sort((a, b) => STATE_RANK[a.state] - STATE_RANK[b.state])[0] ?? team[0];

/**
 * @param {{ group: import("./rail.js").RailGroup, world: import("./world.js").DeskWorld, shownId?: string | null, unseen?: ReadonlySet<string> | null }} params
 * @returns {PeekRow[]}
 */
export const getPeekRows = ({ group, world, shownId = null, unseen = null }) => {
  /** @param {{ team: DeskMember[], isChild?: boolean, hasSegments?: boolean }} params @returns {PeekRow} */
  const toRow = ({ team, isChild = false, hasSegments = true }) => {
    const [first, ...rest] = team;
    const speaker = getSpeaker(team);
    const space = world.spaces.find((s) => s.id === first.space);
    const words = getNote(speaker);
    return {
      id: first.id, name: first.label, logo: first.logo ?? PLAIN_LOGO, isLead: world.members.some((m) => m.lead === first.id), isChild,
      isCurrent: first.id === shownId, state: getSeenState({ state: first.state, isUnseen: Boolean(unseen?.has(first.id)) }),
      wait: getWaitText({ since: speaker.since, now: world.now }),
      // A child under its lead speaks only when it waits, so a big team stays short.
      note: isChild && !isAttention(speaker.state) ? null : speaker === first ? words : `${speaker.label}: ${words}`,
      speaker: speaker.id, isAsking: isPermissionWait(speaker),
      chip: group.hasChip && !isChild && space ? getShortSpaceName(space.name) : null,
      segments: hasSegments ? rest.map((m) => getUrgentState({ members: [m], isOpen: false }) ?? m.state) : [],
    };
  };
  if (!group.isTeam) return group.teams.map((team) => toRow({ team }));
  const [lead, ...children] = group.teams[0];
  return [toRow({ team: [lead], hasSegments: false }), ...children.map((m) => toRow({ team: [m], isChild: true }))];
};

// The row whose last lines show first: the most urgent.
/** @param {PeekRow[]} rows */
export const getFirstPeekRow = (rows) => rows.find((r) => r.isAsking) ?? rows[0] ?? null;

/** @param {PeekRow} row */
export const getPeekRowHeight = (row) => PEEK_BOX.rowH + (row.note === null ? 0 : PEEK_BOX.noteH) + (row.isAsking ? PEEK_BOX.askH : 0);

const TAIL_H = PEEK_LINES * PEEK_BOX.tailLineH + PEEK_BOX.tailPad * 2 + PEEK_BOX.tailGap;

/**
 * The panel's height, held to the window: with more rows than fit, they scroll. viewportH is in
 * window points, the result in layout px.
 * @param {{ rows: PeekRow[], terminalCount: number, viewportH: number, zoom: number }} params
 */
export const getPeekHeight = ({ rows, terminalCount, viewportH, zoom }) => {
  const list = rows.reduce((h, r) => h + getPeekRowHeight(r), 0) + (rows.length === 0 ? PEEK_BOX.rowH : 0) + terminalCount * PEEK_BOX.rowH;
  const fixed = PEEK_BOX.border * 2 + PEEK_BOX.headH + PEEK_BOX.rowsPad + (rows.length > 0 ? TAIL_H : 0);
  const room = viewportH / zoom - PEEK_EDGE * 2;
  return Math.round(Math.max(fixed + Math.min(list, PEEK_BOX.minRowsH), Math.min(fixed + list, room)));
};

// Beside the rail, level with its cell and inside the window. In window points.
/** @param {{ cellTop: number, height: number, viewportH: number, zoom: number }} params */
export const getPeekSpot = ({ cellTop, height, viewportH, zoom }) => ({
  x: Math.round((SIZE.railW + PEEK_GAP) * zoom),
  y: Math.round(Math.max(PEEK_EDGE * zoom, Math.min(cellTop, viewportH - (height + PEEK_EDGE) * zoom))),
});

// Whether a leave closes it: not while the pointer is on the peek or on a cell.
/** @param {{ peek: { isHot?: boolean, cell?: string | null } | null }} params */
export const isPeekKept = ({ peek }) => Boolean(peek && (peek.isHot || peek.cell));
