// How many of a strip's labels fit by name on its meta line; the rest go in a "+N" tag. Pure, so
// tests/ can load it without Herdr. Widths are estimates in px of the 11px label tag.

const CHAR_WIDTH = 6.4;
// Tag padding (2 × 4), its dot (6) and the gap after the dot (4).
const TAG_CHROME = 18;
const TAG_GAP = 4;
const MORE_TAG_WIDTH = 26;
export const LABEL_NAME_MAX_WIDTH = 120;

/** @param {string} name */
export const getLabelTagWidth = (name) => Math.min(LABEL_NAME_MAX_WIDTH, TAG_CHROME + name.length * CHAR_WIDTH);

/**
 * The count of labels, in order, that show by name in `width` px; room for "+N" is kept when some
 * don't fit. An unmeasured slot (width 0) shows none.
 * @param {{ labels: string[], width: number }} params
 */
export const getFittingLabelCount = ({ labels, width }) => {
  const widths = labels.map(getLabelTagWidth);
  const total = (n) => widths.slice(0, n).reduce((sum, w) => sum + w, 0) + Math.max(0, n - 1) * TAG_GAP;
  if (total(labels.length) <= width) return labels.length;
  let n = labels.length - 1;
  while (n > 0 && total(n) + TAG_GAP + MORE_TAG_WIDTH > width) n -= 1;
  return n;
};
