// The chips of the filters that are on, for the GitHub tab (parts/githubBar.js) and the sidebar
// (parts/sideFilters.js): one line that scrolls sideways and fades where more is past an edge. A
// chip's text opens that filter's own menu; its × turns the filter off.
import { div } from "gpui-kit";
import { h_flex } from "gpui-base";
import { withAlpha } from "../model/tokens.js";
import { hoverLayer, isHovered, ringLayer, trackHover } from "../ui/kit.js";
import { icon } from "../ui/icons.js";

/** @typedef {import("../ui/kit.js").Ui} Ui */
/** @typedef {(el: any) => any} Wrap */

export const CHIP_H = 22;
const CHIP_MAX_W = 220;
// Past an edge the chips fade into what is behind them, in steps: a background here has no gradient.
const FADE = { steps: 8, stepW: 3 };

/** @type {Wrap} */
const asIs = (el) => el;

/**
 * asOpen, asClear: make its two buttons Tab stops; ring: which of them the keyboard is on; withMenu: puts the menu under the text.
 * @param {{ id: string, ui: Ui, title: string, text: string, isOpen: boolean, onOpen: (cx: any) => void, onClear: (cx: any) => void,
 *   withMenu: Wrap, asOpen?: Wrap, asClear?: Wrap, ring?: "open" | "clear" | null }} params
 */
export const filterChip = ({ id, ui, title, text, isOpen, onOpen, onClear, withMenu, asOpen = asIs, asClear = asIs, ring = null }) => {
  const { tokens, c } = ui;
  const clearId = `${id}-clear`;
  const radius = tokens.radius.sm;
  const isClearHover = isHovered({ ui, id: clearId });
  const open = asOpen(trackHover(div().id(id).relative().min_w(0).h(CHIP_H).cursor_pointer()
    .role("button").accessibility_label(`${title}: ${text}`)
    .child(hoverLayer({ id: `${id}-hover`, ui, isOn: isHovered({ ui, id }) || isOpen, color: c.selected, radius }))
    .child(h_flex().relative().h_full().min_w(0).items_center().gap(tokens.space.s2).pl(tokens.space.s3).pr(tokens.space.s2).text_size(tokens.type.xs)
      .child(div().flex_none().text_color(c.textMuted).child(`${title}:`))
      .child(div().min_w(0).truncate().text_color(c.text).child(text)))
    .child(ringLayer({ id: `${id}-ring`, ui, isOn: ring === "open", radius }))
    .on_click((/** @type {any} */ _e, /** @type {any} */ cx) => onOpen(cx)), { ui, id }));
  const clear = asClear(trackHover(div().id(clearId).relative().flex_none().h(CHIP_H).w(CHIP_H - tokens.space.s1).flex().items_center().justify_center().cursor_pointer()
    .role("button").accessibility_label(`Clear ${title}`).tooltip(`Clear ${title}`)
    .child(hoverLayer({ id: `${clearId}-hover`, ui, isOn: isClearHover, color: c.selected, radius }))
    .child(icon({ name: "x", size: tokens.size.iconSm, color: isClearHover ? c.text : c.textSubtle }))
    .child(ringLayer({ id: `${clearId}-ring`, ui, isOn: ring === "clear", radius }))
    .on_click((/** @type {any} */ _e, /** @type {any} */ cx) => onClear(cx)), { ui, id: clearId }));
  return h_flex().id(`${id}-box`).flex_none().max_w(CHIP_MAX_W).h(CHIP_H).rounded(radius).bg(c.surface)
    .child(div().min_w(0).child(withMenu(open)))
    .child(clear);
};

// Over an edge of the chips' line; a press goes through it.
/** @param {{ behind: string, isRight: boolean }} params */
const edgeFade = ({ behind, isRight }) => {
  const steps = Array.from({ length: FADE.steps }, (_, i) => div().h_full().w(FADE.stepW).bg(withAlpha({ color: behind, amount: (isRight ? i + 1 : FADE.steps - i) / FADE.steps })));
  const el = h_flex().absolute().top(0).h_full().children(steps);
  return isRight ? el.right(0) : el.left(0);
};

// scroll: the line's ScrollHandle, null under check, as last laid out, so the part draws again after
// a change of the chips. behind: the color it fades into; hasFade false: a chip the keyboard is on
// is whole on the line, its × at the edge, and nothing covers it.
/** @param {{ id: string, ui: Ui, scroll: any | null, chips: any[], behind: string, hasFade?: boolean }} params */
export const chipLine = ({ id, ui, scroll, chips, behind, hasFade = true }) => {
  const x = scroll?.offset().x ?? 0;
  const more = scroll ? scroll.content_size().width - scroll.viewport_size().width - x : 0;
  return div().id(id).relative().w_full().h(CHIP_H)
    .on_scroll_wheel((/** @type {any} */ _e, /** @type {any} */ cx) => cx.notify())
    .child(h_flex().id(`${id}-line`).size_full().overflow_x_scroll().when(Boolean(scroll), (/** @type {any} */ el) => el.track_scroll(scroll)).gap(ui.tokens.space.s2).children(chips))
    .when(x > 1 && hasFade, (/** @type {any} */ el) => el.child(edgeFade({ behind, isRight: false })))
    .when(more > 1 && hasFade, (/** @type {any} */ el) => el.child(edgeFade({ behind, isRight: true })));
};
