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
