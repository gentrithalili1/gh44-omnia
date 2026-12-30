// The sizes of the GitHub list's rows and group heads, shared by the list, its skeleton and a group's drag.
export const LINE_H = 18;
export const LINE_GAP = 3;
// The column before the text: the state beside the title, the person's picture beside their name.
export const GUTTER_W = 16;
// The picture, as wide as the state icons' ring draws in its 16 box (13.5), centered in the column.
export const DISC_SIZE = 14;
export const ICON_GAP = 8;
export const ROW_PAD = { x: 12, y: 10 };
export const ROW_GAP = 4;
export const ROW_H = 2 * LINE_H + LINE_GAP + 2 * ROW_PAD.y;
export const ACTION_H = 24;
// The title gives way to the button down to this, where a name, what they did and when fit; then the skill's name does.
export const TEXT_MIN = 158;
// Far more over a group than between its rows, so the rows read as one block under their name.
// A head's outer element holds it as padding, the last row's ROW_GAP counted in.
export const GROUP_GAP = 24;
// Under a head, before its first row.
export const HEAD_GAP = 5;
