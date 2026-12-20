// Dragging an agent row in the sidebar (slice 2.9; desk.js drag handlers, dropFor; desk.css
// .dragging, .drop-ok, .drag-hint; RECIPE drag and drop): a row's press becomes a drag past
// DRAG_THRESHOLD; the list follows the pointer with its window events; each target row reports the
// drop under the pointer from its own on_mouse_move; release runs it (io/drop.js). The dragged row
// dims, the target gets the lavender ring (A11), the hint fades in near the pointer (A12), a folded
// lead opens after EXPAND_MS, the list scrolls at its edges, the moved row lights and fades (A17).
// The tab row reads omnia.desk.drag for its own drop (C12, parts/tabrow.js). The rules are
// model/drop.js; this file holds the pointer state of one sidebar copy.
import { div } from "gpui-kit";
import { settings } from "herdr";
import { hoverLayer, ringLayer } from "../ui/kit.js";
import { fadeIn } from "../ui/motion.js";
import {
  getDeskDrop, getRowTarget, getExpandKey, isDragStart, isInside, getEdgeDir, getEdgeStep, getHintSpot, isSceneHeld,
  EXPAND_MS, EDGE_STEP_MS, SETTLE_LIT_MS, SETTLE_FADE_MS, DRAG_DIM,
} from "../model/drop.js";
import { publishDrag, runDrop } from "../io/drop.js";
import { readStore, writeStore } from "../io/shared.js";

/** @typedef {import("../ui/kit.js").Ui} Ui */
/** @typedef {import("../model/sidebar.js").SidebarRow} SidebarRow */
/** @typedef {import("../model/drop.js").Drop} Drop */
/**
 * What the drop rules read, from the sidebar's last render (gh44-agents' this.model). Round 6 item 5:
 * paneAt gives the tree's pane under a point (window px down the tree), for the edge scroll.
 * @typedef {{ rows: SidebarRow[], lens: string, world: import("../model/world.js").DeskWorld, views: import("../model/views.js").DeskView[],
 *   tabs: { kind: string, root?: string | null }[], heights: Record<string, number>, paneAt: (y: number) => EdgePane | null }} DragEnv
 * A pane's scroll area: its handle, its rows, and where it starts and ends down the tree (window px).
 * @typedef {{ scroll: any, rows: SidebarRow[], bodyTop: number, bottom: number }} EdgePane
 * @typedef {{ key: string, row: SidebarRow, drop: Drop }} DropAt
 * The drag of one sidebar copy. press: the row pressed (window px); id: the agent dragged; x, y,
 * width, height: the pointer and the list in layout px; at: the target under the pointer; isJust:
 * a release just ended a drag, so the row's click that follows is no click; dir: edge scroll, of the
 * pane under the pointer (edge).
 * @typedef {{ press: { id: string, x: number, y: number } | null, id: string | null, x: number, y: number, width: number, height: number,
 *   at: DropAt | null, isJust: boolean, dir: -1 | 0 | 1, edge: EdgePane | null, settle: { id: string, isFading: boolean } | null, env: DragEnv | null }} DragData
 * A drag to draw: this copy's, or a scene's held one (omnia.desk.drag with isScene).
 * @typedef {{ id: string, x: number, y: number, width: number, at: DropAt | null }} HeldDrag
 */

/** @returns {DragData} */
export const emptyDrag = () => ({ press: null, id: null, x: 0, y: 0, width: 0, height: 0, at: null, isJust: false, dir: 0, edge: null, settle: null, env: null });

const zoomOf = () => Number(settings()?.zoom ?? 1) || 1;
// The sidebar's list is 272px less its 8px gutters: a scene's hint keeps inside it.
const SCENE_LIST_W = 256;

// The drop of the dragged agent on a row, over the last render's world.
/** @param {{ env: DragEnv | null, id: string, row: SidebarRow }} params @returns {DropAt | null} */
const dropOn = ({ env, id, row }) => {
  if (!env) return null;
  const target = getRowTarget({ row, lens: env.lens });
  const drop = target ? getDeskDrop({ drag: { id }, target, members: env.world.members, views: env.views, tabs: env.tabs }) : null;
  return drop ? { key: row.key, row, drop } : null;
};

// A row's press (on_mouse_down left): it becomes a drag once the pointer moves past DRAG_THRESHOLD.
/** @param {{ drag: DragData, id: string, e: any }} params */
export const pressRow = ({ drag, id, e }) => {
  drag.press = { id, x: e.position.x, y: e.position.y };
  drag.isJust = false;
};

// A row's click that ends a drag (released where it started) is no click: true then, once.
/** @param {DragData} drag */
export const isDragClick = (drag) => {
  const was = Boolean(drag.id) || drag.isJust;
  drag.isJust = false;
  return was;
};

// The pointer on a target row while a drag is on (its on_mouse_move): the drop there. A folded
// lead, group or section a drop moves into opens once the drag rests on it for EXPAND_MS.
/** @param {{ drag: DragData, row: SidebarRow, cx: any }} params */
const hoverRow = ({ drag, row, cx }) => {
  const id = drag.id;
  if (!id) return;
  cx.stop_propagation();
  if (drag.at?.key === row.key) return;
  drag.at = dropOn({ env: drag.env, id, row });
  const foldKey = getExpandKey(row);
  if (drag.at?.drop.isOk && foldKey) {
    cx.timer.after(EXPAND_MS, (/** @type {any} */ cx) => {
      if (drag.id !== id || drag.at?.key !== row.key) return;
      const fold = /** @type {Record<string, boolean>} */ (readStore("fold"));
      if (fold[foldKey]) writeStore({ name: "fold", value: { ...fold, [foldKey]: false } });
      cx.notify();
    });
  }
  cx.notify();
};

// The pointer over the list but on no target: nothing lit, no hint.
/** @param {{ drag: DragData, cx: any }} params */
export const handleListAway = ({ drag, cx }) => {
  if (!drag.id || !drag.at) return;
  drag.at = null;
  cx.notify();
};

// One edge-scroll step every EDGE_STEP_MS while the drag stays near the list's top or bottom.
/** @param {{ drag: DragData, cx: any }} params */
const startEdgeScroll = ({ drag, cx }) => {
  const id = drag.id;
  cx.spawn(async (/** @type {any} */ cx) => {
    while (drag.id === id) {
      const env = drag.env;
      const edge = drag.edge;
      if (drag.dir !== 0 && env && edge?.scroll) {
        const step = getEdgeStep({
          heights: edge.rows.map((r) => env.heights[r.key] ?? 0),
          offset: edge.scroll.offset().y,
          viewport: edge.scroll.viewport_size().height,
          dir: drag.dir,
        });
        if (step !== null) {
          edge.scroll.scroll_to_item(step);
          cx.notify();
        }
      }
      await cx.sleep(EDGE_STEP_MS);
    }
  });
};

// Every pointer move in the window (the list's on_window_mouse_move): starts the drag past the
// threshold, then follows it. Outside the list nothing is lit (the tab row takes over there).
/** @param {{ drag: DragData, e: any, cx: any }} params */
export const handleListMove = ({ drag, e, cx }) => {
  const isHeld = e.pressed_button === "left";
  if (drag.press && !drag.id) {
    if (!isHeld) {
      drag.press = null;
      return;
    }
    if (!isDragStart({ press: drag.press, at: e.position, zoom: zoomOf() })) return;
    drag.id = drag.press.id;
    drag.at = null;
    publishDrag({ kind: "agent", id: drag.id, at: Date.now() });
    startEdgeScroll({ drag, cx });
  }
  if (!drag.id) return;
  // The button came up where no release reached us (outside the window): the drag ends.
  if (!isHeld) {
    endDrag({ drag, cx });
    return;
  }
  if (!e.local_position || !e.bounds) return;
  const zoom = zoomOf();
  const at = { x: e.local_position.x / zoom, y: e.local_position.y / zoom, width: e.bounds.width / zoom, height: e.bounds.height / zoom };
  drag.x = at.x;
  drag.y = at.y;
  drag.width = at.width;
  drag.height = at.height;
  if (!isInside(at)) drag.at = null;
  // Round 6 item 5: each open section scrolls on its own, so the edges are the pane's under the pointer.
  const edge = drag.env?.paneAt(e.local_position.y) ?? null;
  drag.edge = edge;
  drag.dir = edge && at.x >= 0 && at.x <= at.width
    ? getEdgeDir({ y: at.y - edge.bodyTop / zoom, height: (edge.bottom - edge.bodyTop) / zoom })
    : 0;
  cx.notify();
};

/** @param {{ drag: DragData, cx: any }} params */
const endDrag = ({ drag, cx }) => {
  drag.press = null;
  drag.id = null;
  drag.at = null;
  drag.dir = 0;
  drag.edge = null;
  drag.isJust = true;
  publishDrag(null);
  cx.notify();
};

// The moved row lights, then fades (today's settle mark), and the list shows it.
/** @param {{ drag: DragData, id: string, cx: any }} params */
const settleRow = async ({ drag, id, cx }) => {
  drag.settle = { id, isFading: false };
  writeStore({ name: "treeReveal", value: { id, at: Date.now() } });
  cx.notify();
  await cx.sleep(SETTLE_LIT_MS);
  if (drag.settle?.id !== id) return;
  drag.settle = { id, isFading: true };
  cx.notify();
  await cx.sleep(SETTLE_FADE_MS);
  if (drag.settle?.id !== id || !drag.settle.isFading) return;
  drag.settle = null;
  cx.notify();
};

// The left button's release anywhere (the list's on_window_mouse_up): over a target, the drop is
// worked out again from the last render (the world can change during a drag) and runs if it still can.
/** @param {{ drag: DragData, cx: any }} params */
export const handleListUp = ({ drag, cx }) => {
  const id = drag.id;
  const at = drag.at;
  drag.press = null;
  if (!id) return;
  endDrag({ drag, cx });
  const now = at ? dropOn({ env: drag.env, id, row: at.row }) : null;
  const action = now?.drop.isOk ? now.drop.action : null;
  if (!action) return;
  cx.spawn(async (/** @type {any} */ cx) => {
    try {
      await runDrop({ action });
    } catch (error) {
      console.log(`gh44-desk: drop ${action.kind} failed: ${error}`);
      return;
    }
    if (action.kind === "reparent" || action.kind === "detach" || action.kind === "fileInto") await settleRow({ drag, id, cx });
  });
};

/**
 * The drag to draw: this copy's, else a scene's held one (omnia.desk.drag with isScene and the
 * row key it is over), so a render check can show the middle of a drag.
 * @param {{ drag: DragData, scene: any }} params @returns {HeldDrag | null}
 */
export const getHeld = ({ drag, scene }) => {
  if (drag.id) return { id: drag.id, x: drag.x, y: drag.y, width: drag.width, at: drag.at };
  if (!isSceneHeld({ scene, now: Date.now() })) return null;
  const row = drag.env?.rows.find((r) => r.key === scene.over) ?? null;
  return {
    id: scene.id, x: Number(scene.x ?? 0), y: Number(scene.y ?? 0), width: SCENE_LIST_W,
    at: row ? dropOn({ env: drag.env, id: scene.id, row }) : null,
  };
};

// A target cell while a drag is on: it reports the drop under the pointer, and shows the pointer a
// drop there grabs, or a not-allowed one (gh44-agents dropTarget).
/** @template T @param {T} el @param {{ drag: DragData, held: HeldDrag | null, row: SidebarRow }} params @returns {T} */
export const withDropTarget = (el, { drag, held, row }) => {
  if (!held || !drag.env || !getRowTarget({ row, lens: drag.env.lens })) return el;
  const at = held.at?.key === row.key ? held.at : null;
  return /** @type {any} */ (el)
    .when(at !== null, (/** @type {any} */ x) => (at?.drop.isOk ? x.cursor_grabbing() : x.cursor_not_allowed()))
    .on_mouse_move((/** @type {any} */ _e, /** @type {any} */ cx) => hoverRow({ drag, row, cx }));
};

// desk.css .drop-ok on a row: the lavender wash and the 2px focus ring inside it (A11, 120ms).
/** @param {{ ui: Ui, id: string, isLit: boolean, radius: number }} params */
export const dropLayers = ({ ui, id, isLit, radius }) => [
  hoverLayer({ id: `${id}-drop`, ui, isOn: isLit, color: ui.c.actionSubtle, radius }),
  ringLayer({ id: `${id}-dropring`, ui, isOn: isLit, radius, color: ui.c.focus }),
];

// Whether a row is lit as the drop target, or dimmed as the dragged one.
/** @param {{ held: HeldDrag | null, key: string }} params */
export const isDropLit = ({ held, key }) => Boolean(held?.at?.drop.isOk && held.at.key === key);

/** @param {{ held: HeldDrag | null, id: string }} params */
export const isDragged = ({ held, id }) => held?.id === id;

export { DRAG_DIM };

// The settle mark over a moved row: lit, then a 700ms fade (A17; reduced motion: gone at once).
/** @param {{ ui: Ui, id: string, settle: DragData["settle"], radius: number }} params */
export const settleLayer = ({ ui, id, settle, radius }) => fadeIn(
  div().id(`${id}-settle`).absolute().top(0).left(0).size_full().rounded(radius).bg(ui.c.actionTint),
  { isIn: Boolean(settle && !settle.isFading), motion: ui.motion, ms: ui.motion.isReduced ? 0 : SETTLE_FADE_MS },
);

// desk.css .drag-hint near the pointer: what a drop does there, or why not in fg-subtle. It fades
// in over a target and out between targets (A12).
/** @param {{ ui: Ui, held: HeldDrag }} params */
export const dragHint = ({ ui, held }) => {
  const { tokens, c } = ui;
  const drop = held.at?.drop ?? null;
  const text = drop?.hint ?? "";
  const spot = getHintSpot({ x: held.x, y: held.y, width: held.width || SCENE_LIST_W, text });
  return fadeIn(div().id("drag-hint").absolute().left(spot.left).top(spot.top).max_w(spot.width)
    .px(tokens.space.s4).py(tokens.space.s2).rounded(tokens.radius.md).bg(c.surface).border(1).border_color(c.border).shadow_lg()
    .text_size(tokens.type.xs).text_color(drop?.isOk ? c.text : c.textSubtle).whitespace_nowrap().truncate()
    .child(text), { isIn: drop !== null, motion: ui.motion });
};
