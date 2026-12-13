// Dragging an agent in the sidebar onto a lead or a group header: what the drag says over a
// target, when the list scrolls near its edges, and which group to scroll to. Pure, so tests/ can
// load it without Herdr.

// How far the pointer moves (px) before a press becomes a drag: a smaller move stays a click.
export const DRAG_THRESHOLD = 4;
// How close to the list's top or bottom (px) the pointer scrolls it, and how far past its edge.
export const EDGE_ZONE = 28;
const EDGE_REACH = 48;
// A folded lead opens after the pointer rests on it this long (ms).
export const EXPAND_MS = 500;

/** @typedef {{ status: "move", from: string | null, label: string } | { status: "same" | "cycle" | "remote" | "unknown" }} LeadMove */
/** @typedef {{ isAllowed: boolean, text: string }} DropHint */

/**
 * What the drag says over a target: the move it makes, or why it can't.
 * @param {{ move: LeadMove, toName: string | null, fromName: string | null }} params
 * @returns {DropHint}
 */
export const getDropHint = ({ move, toName, fromName }) => {
  switch (move.status) {
    case "move":
      return { isAllowed: true, text: toName ? `Move under ${toName}` : `Remove from ${fromName ?? "its lead"}` };
    case "same":
      return { isAllowed: false, text: toName ? `Already under ${toName}` : "Not under a lead" };
    case "cycle":
      return { isAllowed: false, text: "Can't go under its own agent" };
    case "remote":
      return { isAllowed: false, text: "Moves stay on this computer" };
    case "unknown":
      return { isAllowed: false, text: "This agent is gone" };
    default: {
      /** @type {never} */
      const unknownStatus = move;
      return unknownStatus;
    }
  }
};

/**
 * Whether the drag pointer is near enough to the list's top (-1) or bottom (1) to scroll it.
 * @param {{ y: number, height: number }} params y: the pointer against the list's top
 * @returns {-1 | 0 | 1}
 */
export const getEdgeDirection = ({ y, height }) => {
  if (height <= EDGE_ZONE * 2) return 0;
  if (y >= -EDGE_REACH && y < EDGE_ZONE) return -1;
  if (y > height - EDGE_ZONE && y <= height + EDGE_REACH) return 1;
  return 0;
};

/**
 * The group to reveal for one scroll step: the first one cut off below the view, or the last one
 * cut off above it. Herdr scrolls a list only to an item, so a step is one group.
 * @param {{ heights: number[], offset: number, viewport: number, direction: -1 | 1 }} params
 * @returns {number | null}
 */
export const getScrollStep = ({ heights, offset, viewport, direction }) => {
  let top = 0;
  const spans = heights.map((h) => {
    const span = { top, bottom: top + h };
    top += h;
    return span;
  });
  if (direction === 1) {
    const i = spans.findIndex((s) => s.bottom > offset + viewport + 1);
    return i === -1 ? null : i;
  }
  const above = spans.map((s, i) => (s.top < offset - 1 ? i : -1)).filter((i) => i !== -1);
  return above.length ? above[above.length - 1] : null;
};

/**
 * The toast after a move: what moved where.
 * @param {{ agentName: string, toName: string | null, fromName: string | null, isUndo?: boolean }} params
 */
export const getMoveToast = ({ agentName, toName, fromName, isUndo = false }) => {
  if (isUndo) return toName ? `Moved ${agentName} back under ${toName}` : `Moved ${agentName} back out of ${fromName ?? "its lead"}`;
  return toName ? `Moved ${agentName} under ${toName}` : `Removed ${agentName} from ${fromName ?? "its lead"}`;
};

// A lead's agent in By space, By lead or By machine moves only among its lead's agents: what the
// drag says anywhere else.
/** @param {{ leadName: string }} params @returns {DropHint} */
export const getStaysUnderHint = ({ leadName }) => ({ isAllowed: false, text: `Stays under ${leadName}` });
