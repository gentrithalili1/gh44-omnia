// The New work dialog's select menu (round 6, the New agent box's repo and type menus in Desk's
// look): an optional search field, then grouped rows (a title over each group), each with its icon,
// label, a muted hint and a check on the chosen one. ↑↓ move the highlight, ↵ or tab picks, esc
// closes; typing searches. The list scrolls past MENU_ROWS. A row with a repo to pin (option.pin)
// shows a pin at its end: lit while pinned, else on hover; a click pins or unpins without picking.
// A group with a fold (a repos folder) folds on a click on its title: a chevron before the title, its
// count after it while folded (the New agent box's repo menu). Its rows step in under its name, and in a menu with
// folders so do every titled group's (Pinned), so all icons line up.
// The New picker (parts/newPicker.js) adds onTab (tab, and a button on the lit row) and a footer line.
// Presentational: parts/newWork.js and parts/newPicker.js own the state (the highlight, the search
// and scroll handles) and pass the handlers.
import { div } from "gpui-kit";
import { v_flex, h_flex, Input } from "gpui-base";
import { hoverLayer, trackHover, isHovered } from "../ui/kit.js";
import { icon } from "../ui/icons.js";

/** @typedef {import("../ui/kit.js").Ui} Ui */
/** @typedef {import("../model/newWork.js").NwGroup} NwGroup */
/** @typedef {import("../model/newWork.js").NwOption} NwOption */

export const MENU_CONTEXT = "DeskNwMenu";
// A menu of lists side by side (columnsMenu): ← → go to the other list.
const COLUMNS_CONTEXT = "DeskNwColumns";
// Rows the list shows before it scrolls; a group title's height.
const MENU_ROWS = 9;
const TITLE_H = 24;
// The pin button: a square a little smaller than the row.
const PIN_BOX = 22;

const MENU_ACTIONS = [
  { keystroke: "up", action: "nw-menu-prev" },
  { keystroke: "down", action: "nw-menu-next" },
  { keystroke: "enter", action: "nw-menu-pick" },
  { keystroke: "tab", action: "nw-menu-tab" },
  { keystroke: "escape", action: "nw-menu-close" },
];
// The menu's keys: on the list (space picks too), and in its search field, where space types.
export const MENU_KEYS = [
  ...[...MENU_ACTIONS, { keystroke: "space", action: "nw-menu-pick" }].map((k) => ({ ...k, context: MENU_CONTEXT })),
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
 * @returns {{ items: (MenuTitle | { kind: "option", option: NwOption, n: number, isInset: boolean })[], options: NwOption[] }}
 */
export const getMenuItems = (groups) => {
  /** @type {(MenuTitle | { kind: "option", option: NwOption, n: number, isInset: boolean })[]} */
  const items = [];
  /** @type {NwOption[]} */
  const options = [];
  const hasFolders = groups.some((g) => g.fold);
  for (const g of groups) {
    const isFolded = Boolean(g.fold && g.isFolded);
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

// A row's pin: the accent while pinned, else shown on the lit row only. No hover of its own: the
// row keeps the one hover (ui.pointer), so the row stays lit under it.
/** @param {{ id: string, ui: Ui, repo: string, isPinned: boolean, isRowLit: boolean, onPin: any, pinCopy: { pin: string, unpin: string } }} params */
const pinButton = ({ id, ui, repo, isPinned, isRowLit, onPin, pinCopy }) => {
  const { tokens, c } = ui;
  const color = isPinned ? c.action : isRowLit ? c.textMuted : null;
  return div().id(id).relative().flex_none().size(PIN_BOX).flex().items_center().justify_center().rounded(tokens.radius.sm).cursor_pointer()
    .tooltip(isPinned ? pinCopy.unpin : pinCopy.pin)
    .when(color !== null, (/** @type {any} */ b) => b.child(icon({ name: "pin", size: tokens.size.iconSm, color: color ?? c.textMuted })))
    .on_mouse_down("left", (/** @type {any} */ _e, /** @type {any} */ cx) => cx.stop_propagation())
    .on_click((/** @type {any} */ _e, /** @type {any} */ cx) => {
      cx.stop_propagation();
      onPin(repo, cx);
    });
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
 *   onTab?: ((value: string, cx: any) => void) | null, tabAction?: { label: string, isShown: (value: string) => boolean } | null, maxRows?: number, footer?: string }} params
 */
export const selectMenu = ({
  id, ui, groups, value, index, search, searchPlaceholder = "", emptyText, focus, scroll, width, onMove, onPick, onClose, onMouseDownOut,
  onPin = null, pinCopy = { pin: "Pin", unpin: "Unpin" }, onFold = null,
  onTab = null, tabAction = null, maxRows = MENU_ROWS, footer = "",
}) => {
  const { tokens, c } = ui;
  const { items, options } = getMenuItems(groups);
  const lit = Math.min(index, options.length - 1);
  const rows = items.map((item) => {
    if (item.kind === "title") return titleRow({ id: `${id}-fold-${item.title}`, ui, item, onFold });
    const { option, n, isInset } = item;
    const rowId = `${id}-row-${n}`;
    const isChosen = option.value === value;
    const isLit = n === lit || isHovered({ ui, id: rowId });
    return trackHover(div().id(rowId).relative().flex_none().h(tokens.size.rowH).w_full().rounded(tokens.radius.sm).cursor_pointer()
      .child(hoverLayer({ id: `${rowId}-hover`, ui, isOn: isLit, color: c.hover, radius: tokens.radius.sm }))
      .child(h_flex().relative().size_full().min_w(0).items_center().gap(tokens.space.s4).px(tokens.space.s4).text_size(tokens.type.sm)
        // Past the chevron of a folder's title.
        .when(isInset, (/** @type {any} */ b) => b.pl(tokens.space.s4 + tokens.size.iconXs + tokens.space.s2))
        .child(div().flex_none().size(tokens.size.icon)
          .when(Boolean(option.icon), (/** @type {any} */ b) => b.child(icon({ name: option.icon ?? "folder", size: tokens.size.icon, color: option.icon === "crown" ? c.crown : c.textMuted }))))
        .child(div().flex_1().min_w(0).truncate().text_color(c.text).when(isChosen, (/** @type {any} */ b) => b.font_weight(600)).child(option.label))
        .when(Boolean(option.hint), (/** @type {any} */ b) => b.child(div().flex_none().max_w(120).truncate().text_size(tokens.type.xs).text_color(c.textSubtle).child(option.hint ?? "")))
        .when(isLit && Boolean(onTab && tabAction?.isShown(option.value)), (/** @type {any} */ b) => b.child(tabButton({
          id: `${rowId}-tab`, ui, label: tabAction?.label ?? "", onClick: (cx) => onTab?.(option.value, cx),
        })))
        .when(Boolean(option.pin && onPin), (/** @type {any} */ b) => b.child(pinButton({ id: `${rowId}-pin`, ui, repo: option.pin ?? "", isPinned: Boolean(option.isPinned), isRowLit: isLit, onPin, pinCopy })))
        .child(div().flex_none().size(tokens.size.icon)
          .when(isChosen, (/** @type {any} */ b) => b.child(icon({ name: "check", size: tokens.size.icon, color: c.action })))))
      .on_click((/** @type {any} */ _e, /** @type {any} */ cx) => onPick(option.value, cx)), { ui, id: rowId });
  });
  const titles = items.length - options.length;
  const listH = Math.min(options.length * tokens.size.rowH + titles * TITLE_H, maxRows * tokens.size.rowH + 2 * TITLE_H);
  const searchField = search
    ? h_flex().id(`${id}-search`).relative().flex_none().h(tokens.size.ctlH).mb(tokens.space.s2).px(tokens.space.s4).gap(tokens.space.s3).items_center()
      .rounded(tokens.radius.md).bg(c.island).border(1).border_color(c.fieldFocus)
      .child(icon({ name: "search", size: tokens.size.iconSm, color: c.textSubtle }))
      .child(div().relative().flex_1().min_w(0)
        .when(search.value() === "", (/** @type {any} */ b) => b.child(div().absolute().top(0).left(0).text_size(tokens.type.sm).text_color(c.textSubtle).whitespace_nowrap().child(searchPlaceholder)))
        .child(Input.new(search).w_full().text_size(tokens.type.sm).text_color(c.text)))
    : null;
  return v_flex().id(id).mt(tokens.space.s2).w(width).p(tokens.space.s2)
    .bg(c.surface).border(1).border_color(c.border).rounded(tokens.radius.lg).shadow_lg()
    .key_context(MENU_CONTEXT).track_focus(focus)
    .on_action("nw-menu-prev", (/** @type {any} */ _e, /** @type {any} */ cx) => onMove(-1, cx))
    .on_action("nw-menu-next", (/** @type {any} */ _e, /** @type {any} */ cx) => onMove(1, cx))
    .on_action("nw-menu-pick", (/** @type {any} */ _e, /** @type {any} */ cx) => {
      const option = options[lit];
      if (option) onPick(option.value, cx);
      else onClose(cx);
    })
    .on_action("nw-menu-tab", (/** @type {any} */ _e, /** @type {any} */ cx) => {
      const option = options[lit];
      if (option) (onTab ?? onPick)(option.value, cx);
      else onClose(cx);
    })
    .on_action("nw-menu-close", (/** @type {any} */ _e, /** @type {any} */ cx) => onClose(cx))
    .on_mouse_down_out((/** @type {any} */ _e, /** @type {any} */ cx) => onMouseDownOut(cx))
    .when(searchField !== null, (/** @type {any} */ el) => el.child(searchField))
    .child(items.length === 0
      ? div().h(tokens.size.rowH).px(tokens.space.s4).flex().items_center().text_size(tokens.type.sm).text_color(c.textMuted).child(emptyText)
      : v_flex().id(`${id}-list`).h(listH).overflow_y_scroll().track_scroll(scroll).children(rows))
    .when(footer !== "", (/** @type {any} */ el) => el.child(div().flex_none().h(tokens.size.ctlHSm).mt(tokens.space.s2).px(tokens.space.s4).pt(tokens.space.s2)
      .border_t(1).border_color(c.hairline).text_size(tokens.type.xs).text_color(c.textSubtle).whitespace_nowrap().child(footer)));
};

/**
 * Lists side by side in one menu, each with its title, rows and check, over one footer line. A pick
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
          .child(div().flex_1().min_w(0).truncate().text_color(c.text).when(isChosen, (/** @type {any} */ b) => b.font_weight(600)).child(option.label))
          .when(isChosen, (/** @type {any} */ b) => b.child(icon({ name: "check", size: tokens.size.icon, color: c.action }))))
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
