// The New work dialog's select menu (round 6, the New agent box's repo and type menus in Desk's
// look): an optional search field, then grouped rows (a title over each group), each with its icon,
// label and a muted hint, after a radio that is on for the chosen one. ↑↓ move the highlight, ↵ or tab picks, esc
// closes; typing searches. The list scrolls past MENU_ROWS. A row with a repo to pin (option.pin)
// shows a pin at its end: lit while pinned, else on hover; a click pins or unpins without picking.
// A group with a fold (a repos folder) folds on a click on its title: a chevron before the title, its
// count after it while folded (the New agent box's repo menu). Its rows step in under its name, and in a menu with
// folders so do every titled group's (Pinned), so all icons line up.
// The New picker (parts/newPicker.js) adds onTab (tab, and a button on the lit row) and a footer line.
// The GitHub tab (parts/githubMenus.js) adds checkboxes, avatars and a × per row, a strip under a list
// of several (PickStrip), and accordionMenu: sections that open one at a time, over a row of buttons.
// Presentational: the parts own the state (the highlight, the search and scroll handles) and pass
// the handlers.
import { div, image, svg } from "gpui-kit";
import { v_flex, h_flex, Input } from "gpui-base";
import { checkboxMark, hoverLayer, trackHover, isHovered, radioMark } from "../ui/kit.js";
import { icon, iconPath } from "../ui/icons.js";

/** @typedef {import("../ui/kit.js").Ui} Ui */
/** @typedef {import("../model/newWork.js").NwGroup} NwGroup */
// isChecked: a row of a list where several can be picked, with a checkbox in place of the radio.
// avatar: the letter on a person's disc; avatarUrl: their picture's file, drawn over it once there. tip, isDisabled: a row that acts. isRemovable: a × at the row's end (onRemove). isRenamable: a pencil before it (onRename).
/** @typedef {import("../model/newWork.js").NwOption & { isChecked?: boolean, avatar?: string, avatarUrl?: string | null, tip?: string | null, isDisabled?: boolean, isRemovable?: boolean, isRenamable?: boolean }} NwOption */

// A window keeps every binding it ever loaded until it restarts, a mod's reload included: a key taken
// off this context needs a new name for it. "DeskNwMenu" had space in the text fields too.
export const MENU_CONTEXT = "DeskSelectMenu";
// A menu of lists side by side (columnsMenu): ← → go to the other list.
const COLUMNS_CONTEXT = "DeskNwColumns";
// Rows the list shows before it scrolls; a group title's height.
const MENU_ROWS = 9;
const TITLE_H = 24;
// A line between two groups, with the room around it.
const LINE_H = 9;
// A row's button (pin, pencil, ×): a square as the view menu's pen (parts/menu.js TRAIL_BOX).
const ROW_BUTTON = 20;
// A person's disc and the letter on it.
const AVATAR = { size: 16, type: 9 };
// Options an open section of accordionMenu shows before they scroll.
const SECTION_ROWS = 8;

const REMOVE_KEYS = ["backspace", "delete"];

const MENU_ACTIONS = [
  { keystroke: "up", action: "nw-menu-prev" },
  { keystroke: "down", action: "nw-menu-next" },
  { keystroke: "enter", action: "nw-menu-pick" },
  { keystroke: "tab", action: "nw-menu-tab" },
  { keystroke: "escape", action: "nw-menu-close" },
];
// The menu's keys: on the list (space picks too), and in its text fields, where space types. A context
// also holds inside the fields under it, so space has to leave them out by name.
export const MENU_KEYS = [
  ...MENU_ACTIONS.map((k) => ({ ...k, context: MENU_CONTEXT })),
  { keystroke: "space", action: "nw-menu-pick", context: `${MENU_CONTEXT} && !Input` },
  { keystroke: "f2", action: "nw-menu-rename", context: `${MENU_CONTEXT} && !Input` },
  ...MENU_ACTIONS.map((k) => ({ ...k, context: `${MENU_CONTEXT} > Input` })),
  ...[
    ...MENU_ACTIONS, { keystroke: "space", action: "nw-menu-pick" },
    { keystroke: "left", action: "nw-menu-left" }, { keystroke: "right", action: "nw-menu-right" },
  ].map((k) => ({ ...k, context: COLUMNS_CONTEXT })),
];

/** @typedef {{ kind: "title", title: string, fold: string | null, isFolded: boolean, count: number }} MenuTitle */
/**
 * The menu's children in order: a title per titled group, a row per option (none in a folded group).
 * n: the option's place among the options (the highlight's index); child: its place among the list's
 * children (scrolling). isInset: the row steps in as a folder's do.
 * @param {NwGroup[]} groups
 * @returns {{ items: (MenuTitle | { kind: "line" } | { kind: "option", option: NwOption, n: number, isInset: boolean })[], options: NwOption[] }}
 */
export const getMenuItems = (groups) => {
  /** @type {(MenuTitle | { kind: "line" } | { kind: "option", option: NwOption, n: number, isInset: boolean })[]} */
  const items = [];
  /** @type {NwOption[]} */
  const options = [];
  const hasFolders = groups.some((g) => g.fold);
  for (const g of groups) {
    const isFolded = Boolean(g.fold && g.isFolded);
    if (/** @type {{ hasLine?: boolean }} */ (g).hasLine) items.push({ kind: "line" });
    if (g.title) items.push({ kind: "title", title: g.title, fold: g.fold ?? null, isFolded, count: g.options.length });
    if (isFolded) continue;
    for (const option of g.options) {
      items.push({ kind: "option", option, n: options.length, isInset: hasFolders && Boolean(g.title) });
      options.push(option);
    }
  }
  return { items, options };
};

// The list child an option sits at, for scroll_to_item.
/** @param {{ groups: NwGroup[], n: number }} params */
export const getMenuChild = ({ groups, n }) => getMenuItems(groups).items.findIndex((i) => i.kind === "option" && i.n === n);

// A small button at a row's end, drawn as the view menu's pen (parts/menu.js trailButton). color null:
// its icon is not shown, but it can still be pressed.
/** @param {{ id: string, ui: Ui, iconName: string, color: string | null, tip: string, label?: string, onClick: (cx: any) => void }} params label: what VoiceOver says, else the tip. */
const rowButton = ({ id, ui, iconName, color, tip, label = tip, onClick }) => {
  const { tokens, c } = ui;
  return div().id(id).flex_none().size(ROW_BUTTON).flex().items_center().justify_center().rounded(tokens.radius.sm).cursor_pointer()
    .text_color(color ?? c.textMuted).hover((/** @type {any} */ s) => s.bg(c.border).when(color !== c.action, (/** @type {any} */ x) => x.text_color(c.text)))
    .role("button").accessibility_label(label).tooltip(tip)
    .on_mouse_down("left", (/** @type {any} */ _e, /** @type {any} */ cx) => cx.stop_propagation())
    .on_click((/** @type {any} */ _e, /** @type {any} */ cx) => {
      cx.stop_propagation();
      onClick(cx);
    })
    .when(color !== null, (/** @type {any} */ b) => b.child(svg(iconPath(iconName)).size(tokens.size.iconSm)));
};

// The buttons of a row: the pin (the accent while pinned, else on the lit row only), a saved row's pencil and ×.
/** @param {{ id: string, ui: Ui, option: NwOption, isRowLit: boolean, pinCopy: { pin: string, unpin: string }, removeTip: string, onPin: any, onRename: ((value: string, cx: any) => void) | null, onRemove: ((value: string, cx: any) => void) | null }} params */
const rowButtons = ({ id, ui, option, isRowLit, pinCopy, removeTip, onPin, onRename, onRemove }) => {
  const { c } = ui;
  const buttons = [
    ...(option.pin && onPin ? [rowButton({
      id: `${id}-pin`, ui, iconName: "pin", color: option.isPinned ? c.action : isRowLit ? c.textMuted : null, tip: option.isPinned ? pinCopy.unpin : pinCopy.pin,
      onClick: (cx) => onPin(option.pin, cx),
    })] : []),
    ...(option.isRenamable && onRename ? [rowButton({ id: `${id}-edit`, ui, iconName: "pencil", color: c.textMuted, tip: "Rename", label: `Rename ${option.label}`, onClick: (cx) => onRename(option.value, cx) })] : []),
    ...(option.isRemovable && onRemove ? [rowButton({ id: `${id}-remove`, ui, iconName: "x", color: c.textMuted, tip: removeTip, label: `${removeTip} ${option.label}`, onClick: (cx) => onRemove(option.value, cx) })] : []),
  ];
  return buttons.length === 0 ? [] : [h_flex().flex_none().items_center().gap(ui.tokens.space.s1).children(buttons)];
};

// The lit row's second action (tab's), as a small text button; no hover of its own, as the pin.
/** @param {{ id: string, ui: Ui, label: string, onClick: (cx: any) => void }} params */
const tabButton = ({ id, ui, label, onClick }) => {
  const { tokens, c } = ui;
  return div().id(id).flex_none().px(tokens.space.s2).text_size(tokens.type.xs).text_color(c.textMuted).whitespace_nowrap().cursor_pointer()
    .on_mouse_down("left", (/** @type {any} */ _e, /** @type {any} */ cx) => cx.stop_propagation())
    .on_click((/** @type {any} */ _e, /** @type {any} */ cx) => {
      cx.stop_propagation();
      onClick(cx);
    })
    .child(label);
};

// The mark before a row; null in a menu whose rows act (value null), where nothing stays chosen.
/** @param {{ ui: Ui, option: NwOption, value: string | null }} params */
const pickMark = ({ ui, option, value }) => {
  if (option.isChecked !== undefined) return checkboxMark({ ui, isOn: option.isChecked });
  return value === null ? null : radioMark({ ui, isOn: option.value === value });
};

// A menu's text button: a hover, and lit while the keyboard is on it.
/** @param {{ id: string, ui: Ui, label: string, isLit: boolean, isWide?: boolean, onClick: (cx: any) => void }} params */
const textButton = ({ id, ui, label, isLit, isWide = false, onClick }) => {
  const { tokens, c } = ui;
  return trackHover(div().id(id).relative().flex_none().h(tokens.size.ctlHSm).rounded(tokens.radius.sm).cursor_pointer().when(isWide, (/** @type {any} */ b) => b.w_full())
    .role("button").accessibility_label(label)
    .child(hoverLayer({ id: `${id}-hover`, ui, isOn: isLit || isHovered({ ui, id }), color: c.selected, radius: tokens.radius.sm }))
    .child(h_flex().relative().h_full().min_w(0).px(tokens.space.s4).items_center().text_size(tokens.type.sm).font_weight(500).text_color(c.text).child(div().min_w(0).truncate().child(label)))
    .on_click((/** @type {any} */ _e, /** @type {any} */ cx) => onClick(cx)), { ui, id });
};

// Under a list where several can be picked: how many are, with Clear, and over that whether all its
// options are there. foot: the button the keyboard is on. count null: a pick of one, no "N picked" line.
/**
 * @typedef {{ count: number | null, foot: "retry" | "clear" | null, note: { text: string, isError: boolean } | null,
 *   onFoot: (foot: "retry" | "clear", cx: any) => void }} PickStrip
 */
/** @param {{ id: string, ui: Ui, strip: PickStrip }} params */
const pickStrip = ({ id, ui, strip }) => {
  const { tokens, c } = ui;
  const { count, foot, note, onFoot } = strip;
  const line = () => h_flex().flex_none().w_full().h(tokens.size.ctlH).pl(tokens.space.s4).items_center().justify_between().gap(tokens.space.s4).text_size(tokens.type.sm);
  return v_flex().flex_none().w_full()
    .when(note !== null, (/** @type {any} */ el) => el.child(line().text_color(note?.isError ? c.blockedText : c.textMuted)
      .child(div().min_w(0).truncate().child(note?.text ?? ""))
      .when(note?.isError === true, (/** @type {any} */ b) => b.child(textButton({ id: `${id}-retry`, ui, label: "Try again", isLit: foot === "retry", onClick: (cx) => onFoot("retry", cx) })))))
    .when(count !== null, (/** @type {any} */ el) => el.child(line().mt(tokens.space.s2).pt(tokens.space.s2).h(tokens.size.ctlH + tokens.space.s2).border_t(1).border_color(c.hairline).text_color(c.textMuted)
      .child(count ? `${count} picked` : "None picked")
      .when(Boolean(count), (/** @type {any} */ b) => b.child(textButton({ id: `${id}-clear`, ui, label: "Clear", isLit: foot === "clear", onClick: (cx) => onFoot("clear", cx) })))));
};

// A person: their picture, or their letter until it is there. path: a file on this computer.
/** @param {{ ui: Ui, letter: string, path?: string | null, size?: number }} params */
export const avatarDisc = ({ ui, letter, path = null, size = AVATAR.size }) => {
  const disc = div().flex_none().size(size).rounded(size / 2).overflow_hidden();
  return path ? disc.child(image(path).size(size).rounded(size / 2))
    : disc.flex().items_center().justify_center().bg(ui.c.border).text_size(AVATAR.type).font_weight(600).text_color(ui.c.text).child(letter);
};

/** @typedef {{ value: string, input: any, error: string | null }} RowRename */
// A row while its name is edited in place, over why the name was refused.
/** @param {{ id: string, ui: Ui, rename: RowRename }} params */
const renameRow = ({ id, ui, rename }) => {
  const { tokens, c } = ui;
  return v_flex().id(id).flex_none().w_full().gap(tokens.space.s1)
    .child(h_flex().w_full().h(tokens.size.rowH).px(tokens.space.s4).items_center().rounded(tokens.radius.sm).bg(c.island).border(1).border_color(rename.error ? c.blockedLine : c.fieldFocus)
      .child(Input.new(rename.input).w_full().text_size(tokens.type.sm).text_color(c.text)))
    .when(rename.error !== null, (/** @type {any} */ el) => el.child(div().px(tokens.space.s4).pb(tokens.space.s2).text_size(tokens.type.xs).text_color(c.blockedText).child(rename.error ?? "")));
};

/** @param {{ id: string, ui: Ui, search: any, placeholder: string }} params */
const searchBox = ({ id, ui, search, placeholder }) => {
  const { tokens, c } = ui;
  return h_flex().id(id).relative().flex_none().h(tokens.size.ctlH).mb(tokens.space.s2).px(tokens.space.s4).gap(tokens.space.s3).items_center()
    .rounded(tokens.radius.md).bg(c.island).border(1).border_color(c.fieldFocus)
    .child(icon({ name: "search", size: tokens.size.iconSm, color: c.textSubtle }))
    .child(div().relative().flex_1().min_w(0)
      .when(search.value() === "", (/** @type {any} */ b) => b.child(div().absolute().top(0).left(0).text_size(tokens.type.sm).text_color(c.textSubtle).whitespace_nowrap().child(placeholder)))
      .child(Input.new(search).w_full().text_size(tokens.type.sm).text_color(c.text)));
};

const GOLD_ICONS = ["crown", "star"];

// A group's title; a folder's folds on a click (chevron, and its count while folded).
/** @param {{ id: string, ui: Ui, item: MenuTitle, onFold: ((fold: string, cx: any) => void) | null }} params */
const titleRow = ({ id, ui, item, onFold }) => {
  const { tokens, c } = ui;
  const row = h_flex().flex_none().h(TITLE_H).pt(tokens.space.s3).px(tokens.space.s4).gap(tokens.space.s2).items_center()
    .text_size(tokens.type.xs).text_color(c.textSubtle).whitespace_nowrap();
  const { fold } = item;
  if (!fold || !onFold) return row.child(item.title);
  const isHover = isHovered({ ui, id });
  const color = isHover ? c.text : c.textSubtle;
  return trackHover(row.id(id).cursor_pointer().text_color(color)
    .child(icon({ name: item.isFolded ? "right" : "down", size: tokens.size.iconXs, color }))
    .child(div().flex_1().min_w(0).truncate().child(item.title))
    .when(item.isFolded, (/** @type {any} */ b) => b.child(div().flex_none().font_family(ui.mono).text_color(c.textFaint).child(String(item.count))))
    .on_mouse_down("left", (/** @type {any} */ _e, /** @type {any} */ cx) => cx.stop_propagation())
    .on_click((/** @type {any} */ _e, /** @type {any} */ cx) => onFold(fold, cx)), { ui, id });
};

/**
 * @param {{ id: string, ui: Ui, groups: NwGroup[], value: string | null, index: number, search: any | null, searchPlaceholder?: string,
 *   emptyText: string, focus: any, scroll: any, width: number, onMove: (step: number, cx: any) => void, onPick: (value: string, cx: any) => void,
 *   onClose: (cx: any) => void, onMouseDownOut: (cx: any) => void, onPin?: ((repo: string, cx: any) => void) | null, pinCopy?: { pin: string, unpin: string },
 *   onFold?: ((fold: string, cx: any) => void) | null,
 *   onTab?: ((value: string, cx: any) => void) | null, tabAction?: { label: string, isShown: (value: string) => boolean } | null, maxRows?: number, footer?: string,
 *   hasIconColumn?: boolean, onRemove?: ((value: string, cx: any) => void) | null, removeTip?: string,
 *   onRename?: ((value: string, cx: any) => void) | null, rename?: RowRename | null, strip?: PickStrip | null }} params value null: the rows act, none is chosen. hasIconColumn false: a row without an icon keeps no room for one. onRemove: the ×, and ⌫ or ⌦ on the lit row. onRename: the pencil, and F2; rename: the row whose name is being edited.
 */
export const selectMenu = ({
  id, ui, groups, value, index, search, searchPlaceholder = "", emptyText, focus, scroll, width, onMove, onPick, onClose, onMouseDownOut,
  onPin = null, pinCopy = { pin: "Pin", unpin: "Unpin" }, onFold = null,
  onTab = null, tabAction = null, maxRows = MENU_ROWS, footer = "", hasIconColumn = true, onRemove = null, removeTip = "Delete", onRename = null, rename = null, strip = null,
}) => {
  const { tokens, c } = ui;
  const { items, options } = getMenuItems(groups);
  const lit = strip?.foot ? -1 : Math.min(index, options.length - 1);
  const rows = items.map((item) => {
    if (item.kind === "title") return titleRow({ id: `${id}-fold-${item.title}`, ui, item, onFold });
    if (item.kind === "line") return div().flex_none().w_full().h(LINE_H).py((LINE_H - 1) / 2).child(div().w_full().h(1).bg(c.border));
    const { option, n, isInset } = item;
    const isOff = option.isDisabled === true;
    const rowId = `${id}-row-${n}`;
    if (rename?.value === option.value) return renameRow({ id: `${rowId}-rename`, ui, rename });
    const isChosen = option.value === value;
    const isLit = !isOff && ((n === lit && rename === null) || isHovered({ ui, id: rowId }));
    const row = div().id(rowId).relative().flex_none().h(tokens.size.rowH).w_full().rounded(tokens.radius.sm);
    if (option.tip) row.tooltip(option.tip);
    if (!isOff) row.cursor_pointer();
    return trackHover(row
      .child(hoverLayer({ id: `${rowId}-hover`, ui, isOn: isLit, color: c.hover, radius: tokens.radius.sm }))
      .child(h_flex().relative().size_full().min_w(0).items_center().gap(tokens.space.s4).px(tokens.space.s4).text_size(tokens.type.sm)
        // Past the chevron of a folder's title.
        .when(isInset, (/** @type {any} */ b) => b.pl(tokens.space.s4 + tokens.size.iconXs + tokens.space.s2))
        .children([pickMark({ ui, option, value })].filter(Boolean))
        .when(option.avatar !== undefined, (/** @type {any} */ b) => b.child(avatarDisc({ ui, letter: option.avatar ?? "", path: option.avatarUrl })))
        .when(hasIconColumn || Boolean(option.icon), (/** @type {any} */ b) => b.child(div().flex_none().size(tokens.size.icon)
          .when(Boolean(option.icon), (/** @type {any} */ x) => x.child(icon({ name: option.icon ?? "folder", size: tokens.size.icon, color: GOLD_ICONS.includes(option.icon ?? "") ? c.crown : isOff ? c.textDisabled : c.textMuted })))))
        .child(div().flex_1().min_w(0).truncate().text_color(isOff ? c.textDisabled : c.text).when(isChosen, (/** @type {any} */ b) => b.font_weight(600)).child(option.label))
        .when(Boolean(option.hint), (/** @type {any} */ b) => b.child(div().flex_none().max_w(120).truncate().text_size(tokens.type.xs).text_color(c.textSubtle).child(option.hint ?? "")))
        .when(isLit && Boolean(onTab && tabAction?.isShown(option.value)), (/** @type {any} */ b) => b.child(tabButton({
          id: `${rowId}-tab`, ui, label: tabAction?.label ?? "", onClick: (cx) => onTab?.(option.value, cx),
        })))
        .children(rowButtons({ id: rowId, ui, option, isRowLit: isLit, pinCopy, removeTip, onPin, onRename, onRemove })))
      .on_click((/** @type {any} */ _e, /** @type {any} */ cx) => {
        if (!isOff) onPick(option.value, cx);
      }), { ui, id: rowId });
  });
  const lines = items.filter((i) => i.kind === "line").length;
  const titles = items.length - options.length - lines;
  const listH = Math.min(options.length * tokens.size.rowH + titles * TITLE_H + lines * LINE_H + (rename?.error ? tokens.size.rowH : 0), maxRows * tokens.size.rowH + 2 * TITLE_H);
  const searchField = search ? searchBox({ id: `${id}-search`, ui, search, placeholder: searchPlaceholder }) : null;
  return v_flex().id(id).mt(tokens.space.s2).w(width).p(tokens.space.s2)
    .bg(c.surface).border(1).border_color(c.border).rounded(tokens.radius.lg).shadow_lg()
    .key_context(MENU_CONTEXT).track_focus(focus)
    .on_action("nw-menu-prev", (/** @type {any} */ _e, /** @type {any} */ cx) => onMove(-1, cx))
    .on_action("nw-menu-next", (/** @type {any} */ _e, /** @type {any} */ cx) => onMove(1, cx))
    .on_action("nw-menu-pick", (/** @type {any} */ _e, /** @type {any} */ cx) => {
      const option = options[lit];
      if (strip?.foot) strip.onFoot(strip.foot, cx);
      else if (option) {
        if (!option.isDisabled) onPick(option.value, cx);
      } else onClose(cx);
    })
    // Never while a field in the menu has the keyboard, nor on a key held down.
    .when(onRemove !== null, (/** @type {any} */ el) => el.on_key_down((/** @type {any} */ e, /** @type {any} */ cx) => {
      const option = options[lit];
      if (!REMOVE_KEYS.includes(e.key) || e.is_held || !option?.isRemovable || !focus.is_focused()) return;
      cx.stop_propagation();
      onRemove?.(option.value, cx);
    }))
    .on_action("nw-menu-rename", (/** @type {any} */ _e, /** @type {any} */ cx) => {
      const option = options[lit];
      if (option?.isRenamable) onRename?.(option.value, cx);
    })
    .on_action("nw-menu-tab", (/** @type {any} */ _e, /** @type {any} */ cx) => {
      const option = options[lit];
      if (strip) onTab?.("", cx);
      else if (option) (onTab ?? onPick)(option.value, cx);
      else onClose(cx);
    })
    .on_action("nw-menu-close", (/** @type {any} */ _e, /** @type {any} */ cx) => onClose(cx))
    .on_mouse_down_out((/** @type {any} */ _e, /** @type {any} */ cx) => onMouseDownOut(cx))
    .when(searchField !== null, (/** @type {any} */ el) => el.child(searchField))
    .when(items.length > 0 || !strip?.note, (/** @type {any} */ el) => el.child(items.length === 0
      ? div().h(tokens.size.rowH).px(tokens.space.s4).flex().items_center().text_size(tokens.type.sm).text_color(c.textMuted).child(emptyText)
      : v_flex().id(`${id}-list`).h(listH).overflow_y_scroll().track_scroll(scroll).children(rows)))
    .when(strip !== null, (/** @type {any} */ el) => el.child(pickStrip({ id, ui, strip: /** @type {PickStrip} */ (strip) })))
    .when(footer !== "", (/** @type {any} */ el) => el.child(div().flex_none().h(tokens.size.ctlHSm).mt(tokens.space.s2).px(tokens.space.s4).pt(tokens.space.s2)
      .border_t(1).border_color(c.hairline).text_size(tokens.type.xs).text_color(c.textSubtle).whitespace_nowrap().child(footer)));
};

/**
 * Lists side by side in one menu, each with its title, rows and radios, over one footer line. A pick
 * keeps it open, so each list can be set in one go. column, index: the highlight's list and row.
 * @param {{ id: string, ui: Ui, columns: { key: string, title: string, options: NwOption[], value: string }[], column: number, index: number, focus: any, width: number,
 *   footer: string, onMove: (step: number, cx: any) => void, onSide: (step: number, cx: any) => void, onPick: (key: string, value: string, cx: any) => void,
 *   onClose: (cx: any) => void, onMouseDownOut: (cx: any) => void }} params
 */
export const columnsMenu = ({ id, ui, columns, column, index, focus, width, footer, onMove, onSide, onPick, onClose, onMouseDownOut }) => {
  const { tokens, c } = ui;
  const lists = columns.map((col, at) => v_flex().id(`${id}-${col.key}`).flex_1().min_w(0).p(tokens.space.s2)
    .when(at > 0, (/** @type {any} */ el) => el.border_l(1).border_color(c.border))
    .child(h_flex().flex_none().h(tokens.size.rowH).px(tokens.space.s4).items_center().text_size(tokens.type.xs).text_color(c.textSubtle).child(col.title))
    .children(col.options.map((option, n) => {
      const rowId = `${id}-${col.key}-${n}`;
      const isChosen = option.value === col.value;
      const isLit = (at === column && n === index) || isHovered({ ui, id: rowId });
      return trackHover(div().id(rowId).relative().flex_none().h(tokens.size.rowH).w_full().rounded(tokens.radius.sm).cursor_pointer()
        .child(hoverLayer({ id: `${rowId}-hover`, ui, isOn: isLit, color: c.hover, radius: tokens.radius.sm }))
        .child(h_flex().relative().size_full().min_w(0).items_center().gap(tokens.space.s4).px(tokens.space.s4).text_size(tokens.type.sm)
          .child(radioMark({ ui, isOn: isChosen }))
          .child(div().flex_1().min_w(0).truncate().text_color(c.text).when(isChosen, (/** @type {any} */ b) => b.font_weight(600)).child(option.label)))
        .on_click((/** @type {any} */ _e, /** @type {any} */ cx) => onPick(col.key, option.value, cx)), { ui, id: rowId });
    })));
  const on = (/** @type {(cx: any) => void} */ run) => (/** @type {any} */ _e, /** @type {any} */ cx) => run(cx);
  return v_flex().id(id).mt(tokens.space.s2).w(width)
    .bg(c.surface).border(1).border_color(c.border).rounded(tokens.radius.lg).shadow_lg()
    .key_context(COLUMNS_CONTEXT).track_focus(focus)
    .on_action("nw-menu-prev", on((cx) => onMove(-1, cx)))
    .on_action("nw-menu-next", on((cx) => onMove(1, cx)))
    .on_action("nw-menu-left", on((cx) => onSide(-1, cx)))
    .on_action("nw-menu-right", on((cx) => onSide(1, cx)))
    .on_action("nw-menu-pick", on((cx) => {
      const col = columns[column];
      onPick(col.key, col.options[index].value, cx);
    }))
    .on_action("nw-menu-tab", on(onClose))
    .on_action("nw-menu-close", on(onClose))
    .on_mouse_down_out(on(onMouseDownOut))
    .child(h_flex().w_full().items_stretch().children(lists))
    .child(h_flex().flex_none().h(tokens.size.rowH).px(tokens.space.s5).items_center().border_t(1).border_color(c.border)
      .text_size(tokens.type.xs).text_color(c.textSubtle).whitespace_nowrap().child(footer));
};

/** @typedef {{ kind: "section", key: string } | { kind: "option", key: string, value: string } | { kind: "action", key: string }} AccordionItem */
/** @typedef {{ key: string, title: string, count: number, isOpen: boolean, options: NwOption[], value: string | null, hasSearch: boolean }} AccordionSection */
// strip: under the open section, where several can be picked.
/**
 * Sections that open one at a time, each with its options (checkboxes, or radios), its
 * search when long, and how many are picked; then a row of buttons, or a field to name something
 * in. index: the highlight, over items (every section, the open one's options, the buttons, in order).
 * @param {{ id: string, ui: Ui, sections: AccordionSection[], actions: { key: string, label: string, isWide?: boolean }[], items: AccordionItem[], index: number,
 *   note: string, emptyText: string, strip: PickStrip | null, search: any, searchPlaceholder: string, naming: { input: any, placeholder: string } | null, focus: any, scroll: any, width: number,
 *   onMove: (step: number, cx: any) => void, onPick: (item: AccordionItem, cx: any) => void, onEnter: (cx: any) => void, onTab: (cx: any) => void,
 *   onClose: (cx: any) => void, onMouseDownOut: (cx: any) => void, top?: any }} params note: the last row's text when there is no button. isWide: a button on a line of its own, over the others. top: drawn over the sections (the sidebar's Name contains).
 */
export const accordionMenu = ({
  id, ui, sections, actions, items, index, note, emptyText, strip, search, searchPlaceholder, naming, focus, scroll, width,
  onMove, onPick, onEnter, onTab, onClose, onMouseDownOut, top = null,
}) => {
  const { tokens, c } = ui;
  const { rowH } = tokens.size;
  const lit = strip?.foot ? null : items[index] ?? null;
  /** @param {AccordionItem} item */
  const isSame = (item) => lit?.kind === item.kind && lit.key === item.key && (item.kind !== "option" || (lit.kind === "option" && lit.value === item.value));
  // One row of any kind: the hover and highlight look of selectMenu's rows.
  /** @param {{ item: AccordionItem, rowId: string, children: any[] }} params */
  const menuRow = ({ item, rowId, children }) => trackHover(div().id(rowId).relative().flex_none().h(rowH).w_full().rounded(tokens.radius.sm).cursor_pointer()
    .child(hoverLayer({ id: `${rowId}-hover`, ui, isOn: (naming === null && isSame(item)) || isHovered({ ui, id: rowId }), color: c.hover, radius: tokens.radius.sm }))
    .child(h_flex().relative().size_full().min_w(0).items_center().gap(tokens.space.s4).px(tokens.space.s4).text_size(tokens.type.sm).children(children))
    .on_click((/** @type {any} */ _e, /** @type {any} */ cx) => onPick(item, cx)), { ui, id: rowId });
  /** @param {AccordionSection} section */
  const sectionHead = (section) => menuRow({
    item: { kind: "section", key: section.key }, rowId: `${id}-${section.key}`,
    children: [
      div().flex_none().text_color(section.count > 0 || section.isOpen ? c.text : c.textMuted).when(section.isOpen, (/** @type {any} */ b) => b.font_weight(600)).child(section.title),
      div().flex_1().min_w(0).font_family(ui.mono).text_size(tokens.type.xs).text_color(c.textSubtle).child(section.count > 0 ? String(section.count) : ""),
      icon({ name: section.isOpen ? "down" : "right", size: tokens.size.iconSm, color: c.textSubtle }),
    ],
  });
  /** @param {AccordionSection} section */
  const sectionBody = (section) => v_flex().id(`${id}-${section.key}-body`).flex_none().pl(tokens.space.s4).pt(tokens.space.s1).pb(tokens.space.s3)
    .when(section.hasSearch, (/** @type {any} */ el) => el.child(searchBox({ id: `${id}-search`, ui, search, placeholder: searchPlaceholder })))
    .when(section.options.length > 0 || !strip?.note, (/** @type {any} */ el) => el.child(section.options.length === 0
      ? div().h(rowH).px(tokens.space.s4).flex().items_center().text_size(tokens.type.sm).text_color(c.textMuted).child(emptyText)
      : v_flex().id(`${id}-${section.key}-list`).h(Math.min(section.options.length, SECTION_ROWS) * rowH).overflow_y_scroll().track_scroll(scroll)
        .children(section.options.map((option, n) => menuRow({
          item: { kind: "option", key: section.key, value: option.value }, rowId: `${id}-${section.key}-${n}`,
          children: [
            ...[pickMark({ ui, option, value: section.value })].filter(Boolean),
            ...(option.avatar === undefined ? [] : [avatarDisc({ ui, letter: option.avatar, path: option.avatarUrl })]),
            div().flex_1().min_w(0).truncate().text_color(c.text).when(option.value === section.value, (/** @type {any} */ b) => b.font_weight(600)).child(option.label),
          ],
        })))))
    .when(strip !== null, (/** @type {any} */ el) => el.child(pickStrip({ id: `${id}-${section.key}`, ui, strip: /** @type {PickStrip} */ (strip) })));
  /** @param {{ key: string, label: string, isWide?: boolean }} action */
  const actionButton = ({ key, label, isWide = false }) => textButton({
    id: `${id}-do-${key}`, ui, label, isWide, isLit: naming === null && isSame({ kind: "action", key }), onClick: (cx) => onPick({ kind: "action", key }, cx),
  });
  const wide = actions.filter((a) => a.isWide);
  const foot = h_flex().flex_none().w_full().h(tokens.size.ctlH + tokens.space.s3).items_center().justify_between().gap(tokens.space.s2);
  const on = (/** @type {(cx: any) => void} */ run) => (/** @type {any} */ _e, /** @type {any} */ cx) => run(cx);
  return v_flex().id(id).mt(tokens.space.s2).w(width).p(tokens.space.s2)
    .bg(c.surface).border(1).border_color(c.border).rounded(tokens.radius.lg).shadow_lg()
    .key_context(MENU_CONTEXT).track_focus(focus)
    .on_action("nw-menu-prev", on((cx) => onMove(-1, cx)))
    .on_action("nw-menu-next", on((cx) => onMove(1, cx)))
    .on_action("nw-menu-pick", on(onEnter))
    .on_action("nw-menu-tab", on(onTab))
    .on_action("nw-menu-close", on(onClose))
    .on_mouse_down_out(on(onMouseDownOut))
    .when(top !== null, (/** @type {any} */ el) => el.child(top))
    .children(sections.flatMap((section) => (section.isOpen ? [sectionHead(section), sectionBody(section)] : [sectionHead(section)])))
    .child(v_flex().flex_none().w_full().mt(tokens.space.s2).border_t(1).border_color(c.border)
      .when(wide.length > 0, (/** @type {any} */ el) => el.child(div().w_full().pt(tokens.space.s2).children(wide.map(actionButton))))
      .child(naming
        ? foot.child(h_flex().flex_1().min_w(0).h(tokens.size.ctlH).px(tokens.space.s4).items_center().rounded(tokens.radius.md).bg(c.island).border(1).border_color(c.fieldFocus)
        .child(div().relative().flex_1().min_w(0)
          .when(naming.input.value() === "", (/** @type {any} */ b) => b.child(div().absolute().top(0).left(0).text_size(tokens.type.sm).text_color(c.textSubtle).whitespace_nowrap().child(naming.placeholder)))
          .child(Input.new(naming.input).w_full().text_size(tokens.type.sm).text_color(c.text))))
        .children(actions.map(actionButton))
        : actions.length === 0
        ? foot.px(tokens.space.s4).text_size(tokens.type.xs).text_color(c.textSubtle).child(note)
        : foot.children(actions.filter((a) => !a.isWide).map(actionButton))));
};
