// New work's drafts rail (slice 3 of the compose plan): the saved prompts beside the dialog. Shown
// while there is at least one draft, or one just deleted. A row opens its draft, its trash deletes it
// (Undo in the rail, ⌘Z), New starts a blank prompt. Tab reaches the rail: ↑ ↓ walk New and the
// rows, ↵ opens, ⌫ deletes. parts/newWork.js owns the handlers and the keys; this draws.
import { div } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { NEW_WORK_COPY } from "../model/newWork.js";
import { button, iconButton, hoverLayer, ringLayer, trackHover, isHovered } from "../ui/kit.js";

/** @typedef {import("../ui/kit.js").Ui} Ui */
/** @typedef {import("../model/newWork.js").NwDraftRow} NwDraftRow */

export const RAIL_W = 220;
// The keyboard's place in the rail: New, then the rows (row i at RAIL_FIRST_ROW + i).
export const RAIL_NEW = 0;
export const RAIL_FIRST_ROW = 1;

/**
 * @param {{ ui: Ui, rows: NwDraftRow[], openId: string | null, focusIndex: number | null, hasDeleted: boolean,
 *   onOpen: (id: string, cx: any) => void, onDelete: (id: string, cx: any) => void, onNew: (cx: any) => void, onUndo: (cx: any) => void }} params
 */
export const draftRail = ({ ui, rows, openId, focusIndex, hasDeleted, onOpen, onDelete, onNew, onUndo }) => {
  const { tokens, c } = ui;
  return v_flex().id("nw-rail").flex_none().w(RAIL_W).self_stretch().bg(c.chrome).border_r(1).border_color(c.hairline).rounded_l(tokens.radius.lg)
    .child(h_flex().id("nw-rail-head").flex_none().h(tokens.size.headH).w_full().items_center().gap(tokens.space.s3).pl(tokens.space.s5).pr(tokens.space.s3)
      .border_b(1).border_color(c.hairline)
      .child(div().text_size(tokens.type.sm).font_weight(600).text_color(c.textMuted).child(NEW_WORK_COPY.drafts))
      .child(div().font_family(ui.mono).text_size(tokens.type.xs).text_color(c.textSubtle).child(String(rows.length)))
      .child(div().flex_1())
      .child(button({
        id: "nw-rail-new", ui, label: NEW_WORK_COPY.newDraft, iconName: "plus", variant: "ghost", size: "sm", isFocused: focusIndex === RAIL_NEW, onClick: (cx) => onNew(cx),
      })))
    .child(v_flex().id("nw-rail-list").flex_1().min_h(0).w_full().overflow_y_scroll().p(tokens.space.s3).gap(tokens.space.s1)
      .when(hasDeleted, (/** @type {any} */ el) => el.child(undoRow({ ui, onUndo })))
      .children(rows.map((row, i) => draftRow({ ui, row, isOpen: row.id === openId, isFocused: focusIndex === RAIL_FIRST_ROW + i, onOpen, onDelete }))));
};

// The deleted draft's way back, in the rail: a toast would sit under the dialog.
/** @param {{ ui: Ui, onUndo: (cx: any) => void }} params */
const undoRow = ({ ui, onUndo }) => {
  const { tokens, c } = ui;
  return h_flex().id("nw-rail-undo").w_full().items_center().gap(tokens.space.s3).pl(tokens.space.s4).pr(tokens.space.s2).py(tokens.space.s2)
    .rounded(tokens.radius.sm).border(1).border_dashed().border_color(c.hairline)
    .child(div().flex_1().min_w(0).truncate().text_size(tokens.type.xs).text_color(c.textMuted).child(NEW_WORK_COPY.draftDeleted))
    .child(button({ id: "nw-rail-undo-btn", ui, label: NEW_WORK_COPY.draftUndo, variant: "ghost", size: "sm", kbdText: "⌘Z", onClick: (cx) => onUndo(cx) }));
};

/**
 * @param {{ ui: Ui, row: NwDraftRow, isOpen: boolean, isFocused: boolean, onOpen: (id: string, cx: any) => void, onDelete: (id: string, cx: any) => void }} params
 */
const draftRow = ({ ui, row, isOpen, isFocused, onOpen, onDelete }) => {
  const { tokens, c } = ui;
  const id = `nw-draft-${row.id}`;
  const isHover = isHovered({ ui, id }) || isHovered({ ui, id: `${id}-del` });
  return trackHover(div().id(id).relative().w_full().rounded(tokens.radius.sm).cursor_pointer()
    .child(hoverLayer({ id: `${id}-sel`, ui, isOn: isOpen, color: c.selected, radius: tokens.radius.sm }))
    .child(hoverLayer({ id: `${id}-hover`, ui, isOn: isHover && !isOpen, color: c.hover, radius: tokens.radius.sm }))
    .child(ringLayer({ id: `${id}-ring`, ui, isOn: isFocused, radius: tokens.radius.sm }))
    .child(h_flex().relative().w_full().items_center().gap(tokens.space.s3).pl(tokens.space.s4).pr(tokens.space.s2).py(tokens.space.s3)
      .child(v_flex().flex_1().min_w(0).gap(tokens.space.s1)
        .child(div().truncate().text_size(tokens.type.sm).font_weight(row.isNamed ? 500 : 400).text_color(row.isNamed || isOpen ? c.text : c.textMuted).child(row.title))
        .child(div().truncate().text_size(tokens.type.xs).text_color(c.textSubtle).child(`${row.where} · ${row.age}`)))
      // On hover, or on the keyboard's row (⌫ deletes it).
      .when(isHover || isFocused, (/** @type {any} */ el) => el.child(iconButton({
        id: `${id}-del`, ui, iconName: "trash", size: "sm", idleColor: c.textSubtle, tooltip: NEW_WORK_COPY.deleteDraft,
        // The row under it does not open the draft it deletes.
        onClick: (cx) => {
          cx.stop_propagation();
          onDelete(row.id, cx);
        },
      }))))
    .on_mouse_down("left", (/** @type {any} */ _e, /** @type {any} */ cx) => cx.stop_propagation())
    .on_click((/** @type {any} */ _e, /** @type {any} */ cx) => onOpen(row.id, cx)), { ui, id });
};
