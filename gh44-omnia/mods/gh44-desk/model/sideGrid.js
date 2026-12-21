// Pure, so tests/ can load it.
// The sidebar's icon columns, in px at zoom 1 from the sidebar's left edge: head, the icons of New
// work, the search field and the section heads; label, where their text starts; fold, the chevrons of
// a section's groups; mark, the groups' and top rows' icons. end counts from the right edge: the
// funnel, the view control's chevron, the collapse button, a row's last icon.
export const SIDE_COLUMNS = { head: 22, label: 36, fold: 30, mark: 43, end: 21 };

// Icons of different sizes share a column by their middle, so each pads by its own size. from: where
// its box starts (or ends, for getEndPad), from the sidebar's edge.
/** @param {{ size: number, from: number }} params */
export const getHeadPad = ({ size, from }) => SIDE_COLUMNS.head - from - size / 2;

/** @param {{ size: number }} params the gap from a head icon to its label */
export const getLabelGap = ({ size }) => SIDE_COLUMNS.label - SIDE_COLUMNS.head - size / 2;

/** @param {{ size: number, from: number }} params */
export const getEndPad = ({ size, from }) => SIDE_COLUMNS.end - from - size / 2;
