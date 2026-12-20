// Pure, so tests/ can load it.
// Peek on hover (slice 2.11; desk.js showPeek, hidePeek and the tree's mouseover handlers,
// desk.css .peek): when a sidebar agent that is not on the desk may peek, what its head and note
// say, how tall the panel is and where it opens beside the sidebar, and whether a leave closes it.
import { getWaitText, isAttention } from "./states.js";
import { getTileNote } from "./tiles.js";
import { TYPE, SPACE, SIZE } from "./tokens.js";

// desk.js: the peek opens after 450ms on a row and closes 180ms after the pointer left the row
// and the peek. It shows the last 6 lines; live lines are read again every 2s while it shows.
export const PEEK_OPEN_MS = 450;
export const PEEK_HIDE_MS = 180;
export const PEEK_LINES = 6;
export const PEEK_READ_MS = 2_000;

// desk.js showPeek: 8px right of the sidebar, 10px above the row's top, at least 8px from the
// window's top and 36px clear of its bottom (the status bar and a margin).
const SIDE_GAP = 8;
const ROW_RISE = 10;
const TOP_MIN = 8;
const BOTTOM_ROOM = 36;

// desk.css .peek: a 40px head (.isl-head), the note (s4 above, one 18px line: the reason tag's
// height), the lines (mono xs at 1.55 with s4 above and below), the action row (s4, a 24px button,
// s4, and its 1px top line) and the panel's 1px border above and below.
const LINE_HEIGHT = 1.55;
const NOTE_LINE = SIZE.tagH;
const BORDER = 1;
export const PEEK_BOX = {
  width: SIZE.peekW,
  headH: SIZE.headH,
  noteTop: SPACE.s4,
  noteH: NOTE_LINE,
  bodyPad: SPACE.s4,
  lineH: TYPE.xs * LINE_HEIGHT,
  actH: SPACE.s4 * 2 + SIZE.ctlHSm + BORDER,
  border: BORDER,
};

/**
 * Whether a row's agent may peek now (desk.js: the Peek setting on, no drag, not on the desk; 2.10:
 * not while a view is named; Desk: not while a row is renamed, a menu is open or the sidebar is a rail).
 * @param {{ isPeekOn: boolean, isOnDesk: boolean, isDragging: boolean, isNaming: boolean, isRenaming: boolean, hasMenu: boolean, isCollapsed: boolean }} params
 */
export const canPeek = ({ isPeekOn, isOnDesk, isDragging, isNaming, isRenaming, hasMenu, isCollapsed }) => isPeekOn
  && !isOnDesk && !isDragging && !isNaming && !isRenaming && !hasMenu && !isCollapsed;

// An agent is on the desk when its team is the active tab (model/sidebar.js isOnDesk).
/** @param {{ tab: { kind?: string, root?: string | null } | null, root: string }} params */
export const isOnDesk = ({ tab, root }) => tab?.kind === "team" && Boolean(tab.root) && tab.root === root;

/**
 * The head and note (desk.js showPeek): "in <lead> · <space>" (a lead or solo agent: the space
 * only), the wait time (in the needs or blocked color while it waits on you), and the note line:
 * the reason tag on a member that waits, then the agent's own words.
 * @param {{ member: { id: string, lead: string | null, space: string | null, state: string, reason: string | null, msg: string | null, since: number | null },
 *   world: { members: { id: string, name: string, lead: string | null }[], spaces: { id: string, name: string }[], now: number } }} params
 */
export const getPeekInfo = ({ member, world }) => {
  const lead = member.lead ? world.members.find((m) => m.id === member.lead) ?? null : null;
  const space = member.space ? world.spaces.find((s) => s.id === member.space)?.name ?? "" : "";
  const place = [lead ? `in ${lead.name}` : "", space].filter(Boolean).join(" · ");
  const waitTone = isAttention(member.state) ? /** @type {"needs" | "blocked"} */ (member.state) : null;
  const note = getTileNote({ member, members: /** @type {any[]} */ (world.members) });
  return { place, wait: getWaitText({ since: member.since, now: world.now }), waitTone, reason: note.reason, note: note.text };
};

// The panel's height for its line count (the window overlay is sized before it draws).
/** @param {{ lineCount: number }} params */
export const getPeekHeight = ({ lineCount }) => {
  const lines = Math.max(0, Math.min(PEEK_LINES, lineCount));
  const body = lines > 0 ? PEEK_BOX.bodyPad * 2 + lines * PEEK_BOX.lineH : PEEK_BOX.bodyPad;
  return Math.ceil(PEEK_BOX.border * 2 + PEEK_BOX.headH + PEEK_BOX.noteTop + PEEK_BOX.noteH + body + PEEK_BOX.actH);
};

/**
 * Where the peek opens, in window points: beside the sidebar, its top 10px above the row's, kept
 * inside the window (desk.js: max(8, min(row.top - 10, innerHeight - height - 36))). Lengths in
 * layout px are scaled by the zoom; rowTop, sideRight and viewportH are window points.
 * @param {{ rowTop: number, sideRight: number, viewportH: number, height: number, zoom: number }} params
 */
export const getPeekSpot = ({ rowTop, sideRight, viewportH, height, zoom }) => ({
  x: Math.round(sideRight + SIDE_GAP * zoom),
  y: Math.round(Math.max(TOP_MIN * zoom, Math.min(rowTop - ROW_RISE * zoom, viewportH - (height + BOTTOM_ROOM) * zoom))),
});

/**
 * Whether a leave closes the open peek: not while the pointer is on the peek itself or on an agent
 * row again (desk.js: a row's mouseover and the peek's mouseenter clear the pending hide).
 * @param {{ peek: { isHot?: boolean, rowId?: string | null } | null }} params
 */
export const isPeekKept = ({ peek }) => Boolean(peek && (peek.isHot || peek.rowId));
