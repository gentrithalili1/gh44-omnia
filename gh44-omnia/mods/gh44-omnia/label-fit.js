// How many of a strip's meta chips fit on its line; the rest go in a "+N" chip. Pure, so tests/ can
// load it without Herdr. Widths are estimates in px of the 11px chips.

const CHAR_WIDTH = 6.4;
// A chip's padding (2 × 6) around its content.
const CHIP_CHROME = 12;
const CHIP_GAP = 4;
const MORE_CHIP_WIDTH = 32;
export const CHIP_MAX_WIDTH = 220;

// A text chip's width; extra: what sits beside the text (a label's dot, an avatar).
/** @param {{ text: string, extra?: number }} params */
export const getChipWidth = ({ text, extra = 0 }) => Math.min(CHIP_MAX_WIDTH, CHIP_CHROME + extra + text.length * CHAR_WIDTH);

// A plain meta item's width (the author, a ref, a fact): its text, what sits beside it, and the
// "·" before it with its gap when it is not the first.
const SEPARATOR_WIDTH = 4 + CHIP_GAP;
/** @param {{ text: string, extra?: number, hasSeparator?: boolean }} params */
export const getMetaTextWidth = ({ text, extra = 0, hasSeparator = false }) =>
  Math.min(CHIP_MAX_WIDTH, extra + text.length * CHAR_WIDTH) + (hasSeparator ? SEPARATOR_WIDTH : 0);

/**
 * The count of chips, in order, that fit in `width` px; room for "+N" is kept when some don't fit.
 * @param {{ widths: number[], width: number }} params
 */
export const getFittingCount = ({ widths, width }) => {
  /** @param {number} n */
  const total = (n) => widths.slice(0, n).reduce((sum, w) => sum + w, 0) + Math.max(0, n - 1) * CHIP_GAP;
  if (total(widths.length) <= width) return widths.length;
  let n = widths.length - 1;
  while (n > 0 && total(n) + CHIP_GAP + MORE_CHIP_WIDTH > width) n -= 1;
  return n;
};

// ---------- header tabs ----------

// A header tab's width estimate in px: its padding, icon, label in the 13.5px font and its count.
const TAB_GAP_INSIDE = 6;
const TAB_CHROME = 2 * 4 + 2 * 8 + 15 + TAB_GAP_INSIDE;
const TAB_CHAR_WIDTH = 7.1;
const COUNT_CHROME = TAB_GAP_INSIDE;
const COUNT_CHAR_WIDTH = 6.6;
const TAB_GAP = 2;

/** @param {{ label: string, count: number | null }} tab */
export const getTabWidth = ({ label, count }) => TAB_CHROME + label.length * TAB_CHAR_WIDTH
  + (count === null ? 0 : COUNT_CHROME + String(count).length * COUNT_CHAR_WIDTH);

// Every header tab fits in `width` px with its label.
/** @param {{ tabs: { label: string, count: number | null }[], width: number }} params */
export const doTabsFit = ({ tabs, width }) => tabs.reduce((sum, tab) => sum + getTabWidth(tab), 0) + Math.max(0, tabs.length - 1) * TAB_GAP <= width;
