// The rail (tokens railW, chrome): the collapsed sidebar. Expand, New and Search (the
// sidebar's order), a hairline, the view button, then one cell per group of the view the sidebar is
// on (model/rail.js): the group's mark with its most urgent state and how many agents are in it, its
// name, and a segment per team. A rest on a cell opens its peek (parts/railPeek.js); a click opens
// its space or its most urgent agent. New opens its picker beside it; Search expands the sidebar first. macOS keeps its
// window buttons over the rail's head (06 change 90), so the expand button heads the rail.
import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { checking, settings } from "herdr";
import { glyph } from "../ui/glyphs.js";
import { iconButton, hoverLayer, trackHover, isHovered } from "../ui/kit.js";
import { getCollapseCopy, getLensName } from "../model/sidebar.js";
import { getRailViewIcon } from "../model/rail.js";
import { PEEK_HIDE_MS, PEEK_OPEN_MS } from "../model/railPeek.js";
import { getGlyphLabel } from "../model/glyphs.js";
import { getMenuSpot } from "../model/menus.js";
import { NEW_PICKER_COPY } from "../model/newPicker.js";
import { readStore } from "../io/shared.js";
import { syncSeen } from "../io/seen.js";
import { openSpace } from "../io/spaces.js";
import { putOnStage } from "../io/stage.js";
import { openNewPicker } from "../io/newPicker.js";
import { openRowMenu } from "../io/rowActions.js";
import { toggleSidebar } from "../io/side.js";
import { focusSearch } from "../io/search.js";
import { readViewList } from "../io/views.js";
import { readRailGroups, readPeek, setPeekCell, openPeek, closePeek, closePeekUnlessKept } from "../io/railPeek.js";
import { sideSlide } from "./sideSlide.js";
import { railMark, segmentBar } from "./railMarks.js";

/** @typedef {import("../ui/kit.js").Ui} Ui */
/** @typedef {import("../model/rail.js").RailGroup} RailGroup */
// cell: the one the pointer is on; gen: bumped on each enter, leave and click, so an older timer does nothing.
/** @typedef {{ cell: string | null, gen: number, tops: Record<string, number>, viewportH: number, viewTop: { left: number, top: number, width: number, height: number } | null,
 *   newTop: { left: number, top: number, width: number, height: number } | null }} RailHover */

const HAIRLINE_W = 24;
const CELL = { w: 58, minH: 44, labelW: 54, lineH: 15, topH: 16, barW: 40, barMaxW: 14 };
const MARK_PX = 12;
const LENS_MENU = "lens:";
const COPY = { search: "Search  ⌘K", new: NEW_PICKER_COPY.button };

/** @param {any} view @returns {RailHover} */
const hoverOf = (view) => {
  view.railHover ??= { cell: null, gen: 0, tops: {}, viewportH: 0, viewTop: null, newTop: null };
  return view.railHover;
};

const zoomOf = () => Number(settings()?.zoom ?? 1) || 1;

// ── Handlers ──

/** @param {{ hover: RailHover, key: string, isOn: boolean, cx: any }} params */
const handleCellHover = ({ hover, key, isOn, cx }) => {
  if (checking()) return;
  if (isOn) {
    hover.cell = key;
    hover.gen += 1;
    const gen = hover.gen;
    const open = readPeek();
    if (open) setPeekCell(key);
    if (open?.key === key) return;
    cx.timer.after(open ? 0 : PEEK_OPEN_MS, () => {
      const cellTop = hover.tops[key];
      if (hover.gen === gen && cellTop !== undefined) openPeek({ key, cellTop, viewportH: hover.viewportH, zoom: zoomOf() });
    });
    return;
  }
  // The next cell's enter may come first: only the cell the pointer was last on lets go.
  if (hover.cell !== key) return;
  hover.cell = null;
  hover.gen += 1;
  if (!readPeek()) return;
  setPeekCell(null);
  cx.timer.after(PEEK_HIDE_MS, () => {
    if (hover.cell === null) closePeekUnlessKept();
  });
};

/** @param {{ hover: RailHover, group: RailGroup }} params */
const handleCellClick = ({ hover, group }) => {
  hover.gen += 1;
  closePeek();
  const { target } = group;
  if (target === null) return;
  switch (target.kind) {
    case "space":
      openSpace({ space: target.space });
      return;
    case "agent":
      putOnStage({ id: target.id });
      return;
    default:
      throw new Error(`unknown rail target ${JSON.stringify(target)}`);
  }
};

// ── Pieces ──

/** @param {{ group: RailGroup }} params */
const getCellLabel = ({ group }) => {
  const state = group.urgent === null ? "" : `, ${getGlyphLabel(group.urgent)} ${group.urgentCount}`;
  return `${group.name}${group.count === null ? state : `, ${group.count}`}`;
};

/** @param {{ ui: Ui, id: string, group: RailGroup }} params */
const cellTop = ({ ui, id, group }) => {
  const { tokens, c } = ui;
  // A lead's own icon carries its state; every other mark has it beside.
  const hasState = group.urgent !== null && group.count === null && group.mark.kind !== "agent";
  const number = (/** @type {number} */ n, /** @type {number} */ size) => div().flex_none().font_family(ui.mono).text_size(size).font_weight(group.count === null ? 400 : 600).text_color(c.text).child(String(n));
  return h_flex().flex_none().h(CELL.topH).items_center().justify_center().gap(tokens.space.s2)
    .child(railMark({ id: `${id}-mark`, ui, mark: group.mark, state: group.urgent }))
    .when(hasState, (el) => el.child(glyph({ id: `${id}-urgent`, state: group.urgent ?? "", tokens, motion: ui.motion, size: MARK_PX })))
    .when(hasState && group.urgentCount > 1, (el) => el.child(number(group.urgentCount, tokens.type.xs)))
    .when(group.count !== null, (el) => el.child(number(group.count ?? 0, tokens.type.md)));
};

/** @param {{ ui: Ui, hover: RailHover, group: RailGroup, isOpen: boolean }} params */
const cell = ({ ui, hover, group, isOpen }) => {
  const { tokens, c } = ui;
  const id = `rail-${group.key}`;
  const radius = tokens.radius.md;
  const isLit = isHovered({ ui, id }) || isOpen;
  const gaps = tokens.space.s1 * (group.segments.length - 1);
  const segmentW = Math.min(CELL.barMaxW, (CELL.barW - gaps) / group.segments.length);
  return trackHover(v_flex().id(id).relative().flex_none().w(CELL.w).min_h(CELL.minH).items_center().gap(tokens.space.s1).py(tokens.space.s3).rounded(radius).cursor_pointer()
    .role("button").accessibility_label(getCellLabel({ group }))
    .child(hoverLayer({ id: `${id}-cur`, ui, isOn: group.isCurrent, color: c.selected, radius }))
    .child(hoverLayer({ id: `${id}-hover`, ui, isOn: isLit && !group.isCurrent, color: c.hover, radius }))
    .child(cellTop({ ui, id, group }))
    .children(group.lines.map((line, i) => div().id(`${id}-l${i}`).flex_none().max_w(CELL.labelW).h(CELL.lineH).line_height(`${CELL.lineH}px`).truncate().text_size(tokens.type.xs)
      .font_weight(group.isCurrent ? 600 : 400).text_color(isLit || group.isCurrent ? c.text : c.textMuted).child(line)))
    .when(group.segments.length > 0, (el) => el.child(segmentBar({ ui, states: group.segments, width: segmentW })))
    // Where the peek opens: the cell's top in the window, known only from a pointer event.
    .on_mouse_move((/** @type {any} */ e) => {
      if (e.local_position) hover.tops[group.key] = e.position.y - e.local_position.y;
    })
    .on_click(() => handleCellClick({ hover, group })), { ui, id, onHover: (isOn, cx) => handleCellHover({ hover, key: group.key, isOn, cx }) });
};

// The view the cells follow; its menu is the sidebar's own.
/** @param {{ ui: Ui, hover: RailHover }} params */
const viewButton = ({ ui, hover }) => {
  const lens = String(readStore("lens"));
  const views = readViewList();
  const iconName = getRailViewIcon({ side: String(readStore("side")), lens, views });
  if (iconName === null) return null;
  const label = `View: ${getLensName(lens, views)}`;
  const isOpen = readStore("menuOverlay") !== null && readStore("menuKey") === LENS_MENU;
  return div().id("rail-view-box").flex_none()
    .on_mouse_move((/** @type {any} */ e) => {
      if (e.local_position && e.bounds) hover.viewTop = { left: e.position.x - e.local_position.x, top: e.position.y - e.local_position.y, width: e.bounds.width, height: e.bounds.height };
    })
    .child(iconButton({
      id: "rail-view", ui, iconName, isPressed: isOpen, tooltip: label, ariaLabel: label,
      onClick: () => openRowMenu({ menuKey: LENS_MENU, spot: hover.viewTop ? getMenuSpot({ box: hover.viewTop, pointer: null }) : null }),
    }));
};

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
  const hover = hoverOf(view);
  // A turn that ends on the stage while only the rail shows is seen, as with the sidebar (06 change 63).
  syncSeen({ view });
  // The window's height, for how tall a peek may be (measurements are legal in render).
  if (!checking() && typeof window !== "undefined") hover.viewportH = window.viewport_size().height;
  const groups = readRailGroups();
  const openKey = readPeek()?.key ?? null;
  const expand = getCollapseCopy(true);
  const viewEl = viewButton({ ui, hover });
  return sideSlide(v_flex().id("rail").size_full().bg(c.chrome).items_center().gap(tokens.space.s3).pt(tokens.space.s2).overflow_hidden()
    .child(iconButton({ id: "rail-expand", ui, iconName: "sidebar", tooltip: expand.tooltip, onClick: () => actAndForgetHover({ ui, then: toggleSidebar }) }))
    .child(div().id("rail-new-box").flex_none()
      .on_mouse_move((/** @type {any} */ e) => {
        if (e.local_position && e.bounds) hover.newTop = { left: e.position.x - e.local_position.x, top: e.position.y - e.local_position.y, width: e.bounds.width, height: e.bounds.height };
      })
      .child(iconButton({
        id: "rail-new", ui, iconName: "plus", tooltip: COPY.new, ariaLabel: COPY.new,
        onClick: () => openNewPicker({ spot: getMenuSpot({ box: hover.newTop, pointer: null }) }),
      })))
    .child(iconButton({ id: "rail-search", ui, iconName: "search", tooltip: COPY.search, onClick: () => actAndForgetHover({ ui, then: () => focusSearch() }) }))
    .child(div().flex_none().w(HAIRLINE_W).h(1).my(tokens.space.s2).bg(c.hairline))
    .when(viewEl !== null, (el) => el.child(viewEl))
    .child(v_flex().id("rail-groups").w_full().flex_1().min_h(0).overflow_y_scroll().items_center().gap(tokens.space.s1).pb(tokens.space.s4)
      // The cells move under the pointer: a peek beside the old place would name the wrong one.
      .on_scroll_wheel(() => void closePeek())
      .children(groups.map((group) => cell({ ui, hover, group, isOpen: openKey === group.key })))), { id: "rail", isRail: true });
};
