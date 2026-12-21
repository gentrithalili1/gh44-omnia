// The line between two open sections of the sidebar, dragged to change their heights (the rules are
// model/sectionSplit.js; parts/sidebar.js drawPanes draws them). The heights are saved on release
// (omnia.desk.sectionH); a double-click goes back to the automatic split.
import { div } from "gpui-kit";
import { isHovered, trackHover } from "../ui/kit.js";
import { getSplitKey, getSplitSizes, readSectionHeights, scaleHeights, startSplit } from "../model/sectionSplit.js";
import { readStore, writeStore } from "../io/shared.js";

/** @typedef {import("../ui/kit.js").Ui} Ui */
/** @typedef {{ split: import("../model/sectionSplit.js").SectionSplit | null, paneH: Record<string, number>, heights: Record<string, number> }} SplitTree */

// The grip lies over the line, half on each section; the line it shows is GRIP.line thick.
const GRIP = { h: 8, line: 2 };
const DOUBLE_CLICK = 2;

// The heights to draw, in window px: the drag's, else the saved ones.
/** @param {{ tree: SplitTree, zoom: number }} params */
export const readSplitHeights = ({ tree, zoom }) => tree.split?.sizes ?? scaleHeights({ heights: readSectionHeights(readStore("sectionH")), by: zoom });

// The grip on the top edge of panes[index], or null when that edge resizes nothing.
/** @param {{ ui: Ui, tree: SplitTree, panes: import("../model/sidebar.js").TreePane[], index: number }} params */
export const splitGrip = ({ ui, tree, panes, index }) => {
  const key = getSplitKey({ panes, index });
  if (!key) return null;
  const id = `split-${key}`;
  const isOn = isHovered({ ui, id }) || tree.split?.key === key;
  return trackHover(div().id(id).absolute().top(-GRIP.h / 2).left(0).right(0).h(GRIP.h).cursor_row_resize().flex().items_center()
    .child(div().w_full().h(GRIP.line).bg(ui.c.focusLine).opacity(isOn ? 1 : 0))
    .on_mouse_down("left", (/** @type {any} */ e, /** @type {any} */ cx) => {
      cx.stop_propagation();
      if (e.click_count === DOUBLE_CLICK) {
        tree.split = null;
        writeStore({ name: "sectionH", value: {} });
      } else {
        tree.split = startSplit({ panes, key, y: e.position.y, paneH: tree.paneH, heights: tree.heights });
      }
      cx.notify();
    }), { ui, id });
};

/** @param {{ tree: SplitTree, zoom: number, cx: any }} params */
export const handleSplitUp = ({ tree, zoom, cx }) => {
  if (!tree.split) return;
  const { sizes } = tree.split;
  tree.split = null;
  // Sections folded now keep the height they had.
  if (sizes) writeStore({ name: "sectionH", value: { ...readSectionHeights(readStore("sectionH")), ...scaleHeights({ heights: sizes, by: 1 / zoom }) } });
  cx.notify();
};

/** @param {{ tree: SplitTree, rowH: number, zoom: number, e: any, cx: any }} params */
export const handleSplitMove = ({ tree, rowH, zoom, e, cx }) => {
  if (!tree.split) return;
  // The button came up where no release reached us (outside the window).
  if (e.pressed_button !== "left") {
    handleSplitUp({ tree, zoom, cx });
    return;
  }
  if (!tree.split.sizes && e.position.y === tree.split.startY) return;
  tree.split.sizes = getSplitSizes({ split: tree.split, y: e.position.y, rowH });
  cx.notify();
};
