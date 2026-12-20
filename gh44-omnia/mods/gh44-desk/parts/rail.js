// The rail (56px, chrome; desk.js renderRail, desk.css .rail): the collapsed sidebar. Expand, Search
// and New work, a hairline, then one tile per space with its two letters, its most urgent state and
// the current marker on the space of the shown team. Search and New work expand the sidebar first,
// as the comp does; a tile opens its space. macOS keeps its window buttons over the rail's head
// (06 change 90), so the expand button heads the rail instead of sitting in the head.
import { div } from "gpui-kit";
import { v_flex } from "gpui-base";
import { glyph } from "../ui/glyphs.js";
import { iconButton, hoverLayer, trackHover, isHovered } from "../ui/kit.js";
import { fadeIn } from "../ui/motion.js";
import { getSpaceColors, mixColors } from "../model/tokens.js";
import { getRailTiles, getCollapseCopy } from "../model/sidebar.js";
import { getActiveTab } from "../model/tabs.js";
import { readWorld } from "../io/live.js";
import { readStore } from "../io/shared.js";
import { readUnseen, syncSeen } from "../io/seen.js";
import { openSpace } from "../io/spaces.js";
import { openNewWork } from "../io/newWork.js";
import { setCollapsed, toggleSidebar } from "../io/side.js";
import { focusSearch } from "../io/search.js";
import { sideFade } from "./sideFade.js";

/** @typedef {import("../ui/kit.js").Ui} Ui */

// desk.css: the initials are the space color at 82% over the text color; the state badge is a 12px
// chrome disc 4px out of the tile's top right corner; the hairline is 24px wide with 4px around it.
const TILE_TEXT_AMOUNT = 0.82;
const BADGE = { size: 12, out: -4 };
const HAIRLINE_W = 24;
// Copy from comps/b/desk.js renderRail, verbatim.
const COPY = { search: "Search  ⌘K", newWork: "New work  ⌘⇧N" };

// One space tile (desk.css .rail .sp): 36px, radius md, the space's subtle color; the border shows
// on hover (border) and on the current space (the focus line).
/** @param {{ ui: Ui, tile: import("../model/sidebar.js").RailTile }} params */
const spaceTile = ({ ui, tile }) => {
  const { tokens, c } = ui;
  const id = `rail-sp-${tile.space}`;
  const colors = getSpaceColors({ hue: tile.hue, appearance: tokens.appearance });
  const radius = tokens.radius.md;
  const isHover = isHovered({ ui, id });
  const line = (/** @type {string} */ key, /** @type {string} */ color, /** @type {boolean} */ isOn) => fadeIn(
    div().id(`${id}-${key}`).absolute().top(0).left(0).size_full().rounded(radius).border(1).border_color(color),
    { isIn: isOn, motion: ui.motion },
  );
  return trackHover(div().id(id).relative().flex_none().size(tokens.size.railTile).rounded(radius).bg(colors.subtle).cursor_pointer()
    .child(line("hover", c.border, isHover && !tile.isCurrent))
    .child(line("cur", c.focusLine, tile.isCurrent))
    .child(div().absolute().top(0).left(0).size_full().flex().items_center().justify_center()
      .font_family(ui.mono).text_size(tokens.type.sm).font_weight(600)
      .text_color(mixColors({ a: colors.color, b: c.text, amount: TILE_TEXT_AMOUNT })).child(tile.short))
    .when(tile.urgent !== null, (el) => el.child(div().absolute().top(BADGE.out).right(BADGE.out).size(BADGE.size).rounded(BADGE.size / 2).bg(c.chrome)
      .child(glyph({ id: `${id}-urgent`, state: tile.urgent ?? "", tokens, motion: ui.motion, size: BADGE.size, isLabelled: true }))))
    .tooltip(tile.tooltip)
    .on_click(() => openSpace({ space: tile.space })), { ui, id });
};

const expandSidebar = () => setCollapsed({ isCollapsed: false });

// A rail button that expands the sidebar hides the rail under the pointer, which then never sees the
// pointer leave: forget the hover, so the button is not lit when the rail shows again.
/** @param {{ ui: Ui, then: () => void }} params */
const actAndForgetHover = ({ ui, then }) => {
  ui.pointer.hovered = null;
  then();
};

/** @param {{ view: any, ui: Ui }} params */
export const render = ({ view, ui }) => {
  const { tokens, c } = ui;
  // A turn that ends on the stage while only the rail shows is seen, as with the sidebar (06 change 63).
  syncSeen({ view });
  const tiles = getRailTiles({
    world: readWorld(), tab: getActiveTab({ tabs: readStore("tabs"), active: readStore("active") }), unseen: readUnseen(),
  });
  const expand = getCollapseCopy(true);
  return sideFade(v_flex().id("rail").size_full().bg(c.chrome).items_center().gap(tokens.space.s3).pt(tokens.space.s2).pb(tokens.space.s4).overflow_hidden()
    .child(iconButton({ id: "rail-expand", ui, iconName: "sidebar", tooltip: expand.tooltip, onClick: () => actAndForgetHover({ ui, then: toggleSidebar }) }))
    .child(iconButton({ id: "rail-search", ui, iconName: "search", tooltip: COPY.search, onClick: () => actAndForgetHover({ ui, then: () => focusSearch() }) }))
    .child(iconButton({
      id: "rail-new", ui, iconName: "plus", tooltip: COPY.newWork,
      onClick: () => actAndForgetHover({ ui, then: () => {
        expandSidebar();
        openNewWork();
      } }),
    }))
    .child(div().flex_none().w(HAIRLINE_W).h(1).my(tokens.space.s2).bg(c.hairline))
    // Room for the badges that stick out 4px above and right of each tile.
    .child(v_flex().id("rail-spaces").w_full().flex_1().min_h(0).overflow_y_scroll().items_center().gap(tokens.space.s3).pt(-BADGE.out)
      .children(tiles.map((tile) => spaceTile({ ui, tile })))), { view, motion: ui.motion, isShown: readStore("collapsed") === true });
};
