// Drops in the tab row (slice 2.9; desk.js dragover on #tabrow and on a tab, desk.css .tab.dragging,
// .drop-before, .drop-ok): an agent dragged from the sidebar opens or shows its team's tab, and a tab
// dragged along the row lands before the tab it is dropped on, with a 2px line there. The sidebar
// publishes its drag in omnia.desk.drag (start and end only, C12); the tab row tracks the pointer with
// its own window events and draws its ring and hint. Behind IS_TABROW_DROP (06 change 16): when the
// morning pointer check fails, the sidebar's drop on the tab row is off and Open stays on the row's
// click and menu. Tab reorder is inside one block and does not depend on it.
import { div } from "gpui-kit";
import { settings } from "herdr";
import { hoverLayer, ringLayer } from "../ui/kit.js";
import { fadeIn } from "../ui/motion.js";
import { getDeskDrop, getHintSpot, getTabDropIndex, isDragStart, isInside, isSceneHeld, IS_TABROW_DROP, DRAG_DIM } from "../model/drop.js";
import { reorderTab } from "../model/tabs.js";
import { readDrag, runDrop } from "../io/drop.js";
import { readStore, writeStore } from "../io/shared.js";

/** @typedef {import("../ui/kit.js").Ui} Ui */
/**
 * press: a tab pressed (window px); tabId: the tab dragged; before: the tab it would land before;
 * isOver: a sidebar drag is over the row (agentId), x and width in layout px for the hint.
 * @typedef {{ press: { id: string, x: number, y: number } | null, tabId: string | null, before: string | null, isJust: boolean,
 *   isOver: boolean, agentId: string | null, x: number, width: number }} TabDrag
 * What the row draws: a sidebar drag over it, a dragged tab and where it lands.
 * @typedef {{ agent: { id: string, hint: string, x: number, width: number } | null, tabId: string | null, before: string | null }} TabHeld
 */

// The tab row's hint sits in its 40px height: centered on a 22px hint.
const HINT_TOP = 9;
// desk.css .tab.drop-before::before: 2px wide, 3px left of the tab, 6px in from top and bottom.
const DROP_LINE = { left: -3, inset: 6, width: 2 };
// Under check, an agent over the row and a tab dragged onto the first one.
const CHECK_HELD_ID = "t46";
// A scene's row width when it gives none: the tab row of a 1440px window beside the 272px sidebar.
const SCENE_ROW_W = 1168;

const zoomOf = () => Number(settings()?.zoom ?? 1) || 1;

/** @param {any} view @returns {TabDrag} */
export const tabDragOf = (view) => {
  view.tabDrag ??= { press: null, tabId: null, before: null, isJust: false, isOver: false, agentId: null, x: 0, width: 0 };
  return view.tabDrag;
};

// A tab's press: a drag once the pointer moves past DRAG_THRESHOLD.
/** @param {{ state: TabDrag, id: string, e: any }} params */
export const pressTab = ({ state, id, e }) => {
  state.press = { id, x: e.position.x, y: e.position.y };
  state.isJust = false;
};

// A tab's click that ends a drag is no click.
/** @param {TabDrag} state */
export const isTabDragClick = (state) => {
  const was = Boolean(state.tabId) || state.isJust;
  state.isJust = false;
  return was;
};

// The pointer on a tab while a tab is dragged (its on_mouse_move): it lands before that one.
/** @param {{ state: TabDrag, id: string, cx: any }} params */
export const hoverTab = ({ state, id, cx }) => {
  if (!state.tabId) return;
  cx.stop_propagation();
  const before = id === state.tabId ? null : id;
  if (state.before === before) return;
  state.before = before;
  cx.notify();
};

// The pointer on the row but on no tab: a dragged tab lands nowhere.
/** @param {{ state: TabDrag, cx: any }} params */
export const handleRowAway = ({ state, cx }) => {
  if (!state.tabId || state.before === null) return;
  state.before = null;
  cx.notify();
};

// Every pointer move in the window: a tab's drag starts past the threshold; a sidebar drag is over
// the row or not.
/** @param {{ state: TabDrag, e: any, cx: any }} params */
export const handleTabRowMove = ({ state, e, cx }) => {
  const isHeld = e.pressed_button === "left";
  if (state.press && !state.tabId) {
    if (!isHeld) {
      state.press = null;
      return;
    }
    if (!isDragStart({ press: state.press, at: e.position, zoom: zoomOf() })) return;
    state.tabId = state.press.id;
    state.before = null;
    cx.notify();
  }
  if (state.tabId) {
    if (!isHeld) endTabDrag({ state, cx });
    return;
  }
  if (!IS_TABROW_DROP) return;
  const drag = readDrag();
  const zoom = zoomOf();
  const local = e.local_position && e.bounds
    ? { x: e.local_position.x / zoom, y: e.local_position.y / zoom, width: e.bounds.width / zoom, height: e.bounds.height / zoom }
    : null;
  const isOver = Boolean(drag && !drag.isScene && isHeld && local && isInside(local));
  if (isOver !== state.isOver) {
    state.isOver = isOver;
    state.agentId = isOver ? drag?.id ?? null : null;
    cx.notify();
  }
  if (isOver && local) {
    state.x = local.x;
    state.width = local.width;
    cx.notify();
  }
};

/** @param {{ state: TabDrag, cx: any }} params */
const endTabDrag = ({ state, cx }) => {
  state.press = null;
  state.tabId = null;
  state.before = null;
  state.isJust = true;
  cx.notify();
};

// The left button's release anywhere: a dragged tab lands; a sidebar drag over the row opens its tab.
/** @param {{ state: TabDrag, cx: any, members: any[] }} params */
export const handleTabRowUp = ({ state, cx, members }) => {
  state.press = null;
  if (state.tabId) {
    const id = state.tabId;
    const before = state.before;
    endTabDrag({ state, cx });
    if (!before) return;
    const tabs = /** @type {any[]} */ (readStore("tabs"));
    const index = getTabDropIndex({ tabs, id, before });
    if (index !== null) writeStore({ name: "tabs", value: reorderTab({ tabs, id, index }) });
    return;
  }
  if (!state.isOver || !state.agentId) return;
  const id = state.agentId;
  state.isOver = false;
  state.agentId = null;
  cx.notify();
  const drop = getDeskDrop({ drag: { id }, target: { kind: "tabrow" }, members, tabs: /** @type {any[]} */ (readStore("tabs")) });
  if (drop?.isOk && drop.action) void runDrop({ action: drop.action });
};

/**
 * What to draw: this copy's drags, else a scene's held agent over the row (omnia.desk.drag with
 * isScene and isOverTabs).
 * @param {{ state: TabDrag, members: any[], isCheck: boolean, firstTab: string | null }} params @returns {TabHeld}
 */
export const getTabHeld = ({ state, members, isCheck, firstTab }) => {
  const tabs = /** @type {any[]} */ (readStore("tabs"));
  /** @param {string} id @param {number} x @param {number} width */
  const agentOver = (id, x, width) => {
    const drop = getDeskDrop({ drag: { id }, target: { kind: "tabrow" }, members, tabs });
    return drop ? { id, hint: drop.hint, x, width } : null;
  };
  if (isCheck) return { agent: agentOver(CHECK_HELD_ID, 200, 900), tabId: tabs[1]?.id ?? null, before: firstTab };
  if (state.isOver && state.agentId) return { agent: agentOver(state.agentId, state.x, state.width), tabId: state.tabId, before: state.before };
  const scene = /** @type {any} */ (readStore("drag"));
  const isScene = isSceneHeld({ scene, now: Date.now() });
  const agent = isScene && scene.isOverTabs ? agentOver(scene.id, Number(scene.x ?? 0), Number(scene.width ?? SCENE_ROW_W)) : null;
  const sceneTab = isScene && typeof scene.tabId === "string" ? scene : null;
  return { agent, tabId: state.tabId ?? sceneTab?.tabId ?? null, before: state.before ?? sceneTab?.before ?? null };
};

// desk.css .drop-ok on .tabs: the lavender wash and ring over the tabs while an agent is over the row.
/** @param {{ ui: Ui, isOver: boolean }} params */
export const tabsDropLayers = ({ ui, isOver }) => [
  hoverLayer({ id: "tabs-drop", ui, isOn: isOver, color: ui.c.actionSubtle, radius: ui.tokens.radius.md }),
  ringLayer({ id: "tabs-dropring", ui, isOn: isOver, radius: ui.tokens.radius.md, color: ui.c.focus }),
];

// The 2px line before the tab a dragged tab lands before; on the first tab it stays inside the clipped row.
/** @param {{ ui: Ui, id: string, isFirst: boolean }} params */
export const dropLine = ({ ui, id, isFirst }) => div().id(`${id}-before`).absolute().left(isFirst ? 0 : DROP_LINE.left).top(DROP_LINE.inset).bottom(DROP_LINE.inset)
  .w(DROP_LINE.width).rounded(DROP_LINE.width / 2).bg(ui.c.focus);

export { DRAG_DIM };

// The hint near the pointer inside the row (A12).
/** @param {{ ui: Ui, agent: NonNullable<TabHeld["agent"]> }} params */
export const tabRowHint = ({ ui, agent }) => {
  const { tokens, c } = ui;
  const spot = getHintSpot({ x: agent.x, y: 0, width: agent.width, text: agent.hint });
  return fadeIn(div().id("tabrow-hint").absolute().left(spot.left).top(HINT_TOP).max_w(spot.width)
    .px(tokens.space.s4).py(tokens.space.s2).rounded(tokens.radius.md).bg(c.surface).border(1).border_color(c.border).shadow_lg()
    .text_size(tokens.type.xs).text_color(c.text).whitespace_nowrap().truncate()
    .child(agent.hint), { isIn: true, motion: ui.motion });
};
