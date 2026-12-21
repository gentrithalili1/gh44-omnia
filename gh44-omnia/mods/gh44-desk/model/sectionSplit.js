// Pure, so tests/ can load it.
// Dragging the line between two open sections of the sidebar (Spaces, Agents, Terminals): the one
// above grows by what the next open one gives, and the third keeps its height. A height is a
// section's rows without its head; the last open section's is never kept, since it takes what is left
// (model/sidebar.js getPaneHeights).

// An open section keeps this many rows in view, unless the sidebar has no room for them.
export const MIN_ROWS = 2;

// Heights saved by hand, by pane key, in px at zoom 1. Anything else in the store is dropped.
/** @param {unknown} value @returns {Record<string, number>} */
export const readSectionHeights = (value) => {
  if (!value || typeof value !== "object") return {};
  return Object.fromEntries(Object.entries(value).filter(([, h]) => Number.isFinite(h) && h >= 0));
};

/** @param {{ heights: Record<string, number>, by: number }} params */
export const scaleHeights = ({ heights, by }) => Object.fromEntries(Object.entries(heights).map(([key, h]) => [key, h * by]));

// The open section whose bottom edge is the top of panes[index]: the line there resizes it. Null when
// the pane above is folded, or no open section is below to give or take the height.
/** @param {{ panes: import("./sidebar.js").TreePane[], index: number }} params @returns {string | null} */
export const getSplitKey = ({ panes, index }) => {
  const above = panes[index - 1];
  return above?.head && above.isOpen && !above.isLastOpen ? above.key : null;
};

/**
 * A drag of a section's bottom edge. startY and bodies (every open section's height) in window px,
 * as pressed; next: the open section below it; last: the last open one.
 * @typedef {{ key: string, next: string, last: string, startY: number, bodies: Record<string, number>, sizes: Record<string, number> | null }} SectionSplit
 */
/**
 * @param {{ panes: import("./sidebar.js").TreePane[], key: string, y: number, paneH: Record<string, number>, heights: Record<string, number> }} params
 * @returns {SectionSplit | null}
 */
export const startSplit = ({ panes, key, y, paneH, heights }) => {
  const open = panes.filter((p) => p.isOpen);
  const at = open.findIndex((p) => p.key === key);
  const next = open[at + 1];
  if (at < 0 || !next || open.some((p) => paneH[p.key] === undefined)) return null;
  const bodies = Object.fromEntries(open.map((p) => [p.key, Math.max(0, paneH[p.key] - (p.head ? heights[p.head.key] ?? 0 : 0))]));
  return { key, next: next.key, last: open[open.length - 1].key, startY: y, bodies, sizes: null };
};

// The heights with the pointer at y (window px). Each of the two keeps MIN_ROWS rows; one that has
// less already gives nothing.
/** @param {{ split: SectionSplit, y: number, rowH: number }} params @returns {Record<string, number>} */
export const getSplitSizes = ({ split, y, rowH }) => {
  const { key, next, last, startY, bodies } = split;
  const min = MIN_ROWS * rowH;
  const by = Math.min(Math.max(0, bodies[next] - min), Math.max(-Math.max(0, bodies[key] - min), y - startY));
  const { [last]: _last, ...sizes } = { ...bodies, [key]: bodies[key] + by, [next]: bodies[next] - by };
  return sizes;
};
