// The side's content while it slides (round 4, item 4; io/slide.js steps the side stack's width a
// frame at a time). The sidebar and its head keep the width they rest at, the rail and its head
// 56px, so their rows never squeeze or wrap as the edge moves: the edge uncovers or covers them, as
// the comp's grid column does. At rest the content follows the stack (a dragged sidebar width).
import { div } from "gpui-kit";
import { getSideContentWidth } from "../model/slide.js";
import { readStore } from "../io/shared.js";

/** @template T @param {T} el @param {{ id: string, isRail: boolean }} params */
export const sideSlide = (el, { id, isRail }) => {
  const width = getSideContentWidth({ slide: readStore("slide"), now: Date.now(), isRail, sidebarPx: Number(readStore("sidePx")) });
  return div().id(`${id}-slide`).flex().size_full().overflow_hidden()
    .child(width === null ? el : /** @type {any} */ (el).w(width).flex_none());
};
