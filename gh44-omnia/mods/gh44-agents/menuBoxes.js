// The agents list's popup and dialog sizes (px): menus, the view menu, the Move to section picker,
// the Edit view sheet and the New agent box.

// A menu popup's width.
const MENU_WIDTH = 240;
// A menu's popup fits its items: rows of 28, a line of 9 between groups, 4 of padding each side, and the border.
export const MENU_ROW = 28;
export const MENU_LINE = 9;
const MENU_FRAME = 10;
/** @param {{ rows: number, lines: number }} params */
export const getMenuBox = ({ rows, lines }) => ({ width: MENU_WIDTH, height: rows * MENU_ROW + lines * MENU_LINE + MENU_FRAME });
// A row of the view menu.
export const VIEW_MENU_ROW = 26;
// The view menu's padding, and its rows' inset inside it: icons sit as far from the left edge
// (pad + inset) as the last row's text from the bottom edge (pad + the row's own space).
export const VIEW_MENU_PAD = 6;
export const VIEW_MENU_INSET = 6;
// The Move to section picker: a title, a row per section and Unsorted, a hint line.
export const SECTION_PICKER_BOX = { width: 240, row: 26, frame: 62 };
// The Edit view sheet's width: the dialog is as tall as its sections.
export const VIEW_SHEET_BOX = { width: 420 };
// Its width only: the dialog's height follows its content (the task's dragged height, Recent or not).
export const NEW_AGENT_BOX = { width: 660 };
