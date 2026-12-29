// Dragging an agent row in the sidebar (slice 2.9; desk.js drag handlers, dropFor; desk.css
// .dragging, .drop-ok, .drag-hint; RECIPE drag and drop): a row's press becomes a drag past
// DRAG_THRESHOLD; the list follows the pointer with its window events; each target row reports the
// drop under the pointer from its own on_mouse_move; release runs it (io/drop.js). The dragged row
// dims, the target gets the lavender ring (A11), the hint fades in near the pointer (A12), a folded
// lead opens after EXPAND_MS, the list scrolls at its edges, the moved row lights and fades (A17).
// The tab row reads omnia.desk.drag for its own drop (C12, parts/tabrow.js). The rules are
// model/drop.js; this file holds the pointer state of one sidebar copy. Round 8 item 8 (gh44-omnia):
// a Spaces row or a space group's head drags its space, a terminal row its terminal, and an agent
// row reorders among its siblings; a reorder shows a 2px line on the row edge it lands at, a space's
// on the edge of all the space there holds. In Merged a
// space's agents, terminals and worktrees reorder as one list, and so do a custom view
// section's teams (model/spaceOrder.js). A custom view's section head drags its section among the
// sections beside it. A press on one of several selected rows drags them all (model/drop.js
// getDragSource): they all dim, the hint counts them, and the drop clears the selection.
import { div } from "gpui-kit";
import { settings } from "herdr";
import { hoverLayer, ringLayer } from "../ui/kit.js";
import { fadeIn } from "../ui/motion.js";
import {
  getDeskDrop, getDragSource, getRowTarget, getRowSource, getExpandKey, isDragStart, isInside, getEdgeDir, getEdgeStep, getHintSpot, isSceneHeld, getOrderedSpaces,
  getOrderDrop, getSectionDrop, getSpaceRowDrop, EXPAND_MS, EDGE_STEP_MS, SETTLE_LIT_MS, SETTLE_FADE_MS, DRAG_DIM,
} from "../model/drop.js";
import { LEAD_TOP_EDGE } from "../model/spaceOrder.js";
import { getDeskTerminals, getSpaceParents, isMerged, withCheckoutSpaces, withSharedFolders } from "../model/sidebar.js";
import { getView, getViewClaims } from "../model/views.js";
import { getLabelRank } from "../lib/agents/ranks.js";
import { publishDrag, runDrop } from "../io/drop.js";
import { readInput } from "../io/live.js";
import { readSelection, clearSelection } from "../io/tree.js";
import { readStore, writeStore } from "../io/shared.js";

/** @typedef {import("../ui/kit.js").Ui} Ui */
/** @typedef {import("../model/sidebar.js").SidebarRow} SidebarRow */
/** @typedef {import("../model/drop.js").Drop} Drop */
/**
 * What the drop rules read, from the sidebar's last render (gh44-agents' this.model). Round 6 item 5:
 * paneAt gives the tree's pane under a point (window px down the tree), for the edge scroll. side
 * and git: the layout (Merged's agent rows reorder) and the repos (a worktree space's checkout).
 * @typedef {{ rows: SidebarRow[], lens: string, world: import("../model/world.js").DeskWorld, views: import("../model/views.js").DeskView[],
 *   tabs: { kind: string, root?: string | null }[], heights: Record<string, number>, paneAt: (y: number) => EdgePane | null,
 *   side?: string, git?: Record<string, import("../model/sidebar.js").SpaceGit> }} DragEnv
 * A pane's scroll area: its handle, its rows, and where it starts and ends down the tree (window px).
 * @typedef {{ scroll: any, rows: SidebarRow[], bodyTop: number, bottom: number }} EdgePane
 * The target under a drag: its row (key; for a block, its head), the row the pointer is on (over)
 * and where on it (zone, spot), the drop, and the row its line is on.
 * @typedef {{ key: string, row: SidebarRow, over: string, zone: string, spot: import("../model/drop.js").RowSpot | null, drop: Drop,
 *   lineKey: string | null }} DropAt
 * @typedef {"agent" | "space" | "terminal" | "section"} DragKind
 * The drag of one sidebar copy. press: the row pressed (window px); id, kind: what is dragged; ids: all that move with it (itself too); x, y,
 * width, height: the pointer and the list in layout px; at: the target under the pointer; isJust:
 * a release just ended a drag (at endedAt), so the row's click that follows is no click; dir: edge scroll, of the
 * pane under the pointer (edge).
 * @typedef {{ press: { id: string, kind: DragKind, x: number, y: number } | null, id: string | null, ids: string[], kind: DragKind, x: number, y: number, width: number, height: number,
 *   at: DropAt | null, isJust: boolean, endedAt: number, dir: -1 | 0 | 1, edge: EdgePane | null, settle: { ids: string[], isFading: boolean } | null, env: DragEnv | null }} DragData
 * A drag to draw: this copy's, or a scene's held one (omnia.desk.drag with isScene).
 * @typedef {{ id: string, ids: string[], kind: DragKind, x: number, y: number, width: number, at: DropAt | null }} HeldDrag
 */

/** @returns {DragData} */
export const emptyDrag = () => ({
  press: null, id: null, ids: [], kind: "agent", x: 0, y: 0, width: 0, height: 0, at: null, isJust: false, endedAt: 0, dir: 0, edge: null, settle: null, env: null,
});

const zoomOf = () => Number(settings()?.zoom ?? 1) || 1;
// A click this soon after a drag's end is that drag's release (ms).
const CLICK_AFTER_DRAG_MS = 400;
// The sidebar's list is 272px less its 8px gutters: a scene's hint keeps inside it.
const SCENE_LIST_W = 256;

// Where on a row the pointer is: its top or bottom edge (a lead's), its top or bottom half; mid: no
// pointer (a scene).
/** @param {import("../model/drop.js").RowSpot | null} spot */
const zoneOf = (spot) => {
  if (!spot) return "mid";
  if (spot.y < LEAD_TOP_EDGE) return "edge";
  if (spot.y > spot.height - LEAD_TOP_EDGE) return "end";
  return spot.y < spot.height / 2 ? "top" : "bottom";
};

// A space's drop beside the spaces the tree shows (model/sidebar.js getSidebarTree's own spaces).
/** @param {{ env: DragEnv, id: string, over: string, spot: import("../model/drop.js").RowSpot | null }} params */
const spaceDropOn = ({ env, id, over, spot }) => {
  const shown = withCheckoutSpaces(withSharedFolders({ world: env.world, git: env.git ?? {} }));
  const spaces = getOrderedSpaces({ spaces: shown.world.spaces, parents: getSpaceParents({ spaces: shown.world.spaces, git: shown.git }) });
  return getSpaceRowDrop({ rows: env.rows, spaces, ids: env.world.spaces.map((s) => s.id), id, over, spot });
};

// Agent rows reorder by rank in By space and Merged. A custom view's teams have an order of their own
// (getOrderDrop), but a lead's agents keep their rank everywhere.
/** @param {{ env: DragEnv, source: { id: string } }} params */
const isRankedTree = ({ env, source }) => isMerged(env.side) || !getView({ views: env.views, id: env.lens })
  || Boolean(env.world.members.find((m) => m.id === source.id)?.lead);

// The terminals as the list shows them, each with its rank (model/sidebar.js getDeskTerminals).
const readOrderedTerminals = () => {
  const input = readInput();
  const labelsOf = new Map(input.terminals.map((t) => [t.address, t.labels ?? undefined]));
  return getDeskTerminals(input).map((t) => ({ id: t.id, name: t.name, space: t.space, rank: getLabelRank(labelsOf.get(t.id)) }));
};

// Unsorted's view's claims, so a drop there knows a team already in it (null: another target).
/** @param {{ env: DragEnv, target: import("../model/drop.js").DropTarget }} params */
const claimsFor = ({ env, target }) => {
  if (target.kind !== "unsorted") return null;
  const view = getView({ views: env.views, id: target.viewId });
  return view ? getViewClaims({ view, world: env.world }) : null;
};

// The drop of what is dragged on a row, over the last render's world. spot: where on the row.
/**
 * @param {{ env: DragEnv | null, source: { id: string, ids: string[], kind: DragKind }, row: SidebarRow, spot?: import("../model/drop.js").RowSpot | null }} params
 * @returns {DropAt | null}
 */
const dropOn = ({ env, source, row, spot = null }) => {
  if (!env) return null;
  const ordered = source.kind === "section"
    ? getSectionDrop({ rows: env.rows, view: getView({ views: env.views, id: env.lens }), id: source.id, over: row.key, spot })
    : getOrderDrop({ rows: env.rows, drag: source, over: row.key, spot, members: env.world.members })
      ?? (source.kind === "space" ? spaceDropOn({ env, id: source.id, over: row.key, spot }) : null);
  if (ordered) {
    const { drop, overKey, lineKey } = ordered;
    return { key: overKey, row, over: row.key, zone: zoneOf(spot), spot, drop, lineKey: drop.isOk ? lineKey : null };
  }
  if (source.kind === "section" || source.kind === "space") return null;
  const target = getRowTarget({ row, lens: env.lens, isRanked: isRankedTree({ env, source }), spot });
  if (!target) return null;
  const terminals = source.kind === "terminal" ? readOrderedTerminals() : [];
  const drop = getDeskDrop({ drag: source, target, members: env.world.members, views: env.views, tabs: env.tabs, terminals, claims: claimsFor({ env, target }) });
  if (!drop) return null;
  return { key: row.key, row, over: row.key, zone: zoneOf(spot), spot, drop, lineKey: drop.line ? row.key : null };
};

// A row's press (on_mouse_down left): it becomes a drag once the pointer moves past DRAG_THRESHOLD.
// kind: an agent row's, or a space's, terminal's or section's (withDropTarget).
/** @param {{ drag: DragData, id: string, e: any, kind?: DragKind }} params */
export const pressRow = ({ drag, id, e, kind = "agent" }) => {
  drag.press = { id, kind, x: e.position.x, y: e.position.y };
  drag.isJust = false;
};

// A row's click that ends a drag (released where it started) is no click: true then, once. The
// click comes with the release, so only right after a drag's end (a row without a press of its own
// never clears isJust).
/** @param {DragData} drag */
export const isDragClick = (drag) => {
  const was = Boolean(drag.id) || (drag.isJust && Date.now() - drag.endedAt < CLICK_AFTER_DRAG_MS);
  drag.isJust = false;
  return was;
};

// The pointer on a target row while a drag is on (its on_mouse_move): the drop there. A folded
// lead, group or section an agent's drop moves into opens once the drag rests on it for EXPAND_MS
// (a space's or terminal's drag never unfolds one, as gh44-agents' header drag; nor does a reorder).
/** @param {{ drag: DragData, row: SidebarRow, e: any, cx: any }} params */
const hoverRow = ({ drag, row, e, cx }) => {
  const id = drag.id;
  if (!id) return;
  cx.stop_propagation();
  const zoom = zoomOf();
  const spot = e?.local_position && e?.bounds ? { y: e.local_position.y / zoom, height: e.bounds.height / zoom } : null;
  if (drag.at?.over === row.key && drag.at.zone === zoneOf(spot)) return;
  drag.at = dropOn({ env: drag.env, source: { id, ids: drag.ids, kind: drag.kind }, row, spot });
  const foldKey = drag.kind === "agent" ? getExpandKey(row) : null;
  if (drag.at?.drop.isOk && !drag.at.drop.line && foldKey) {
    cx.timer.after(EXPAND_MS, (/** @type {any} */ cx) => {
      if (drag.id !== id || drag.at?.over !== row.key) return;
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
    const { id, kind } = drag.press;
    const source = drag.env ? getDragSource({ source: { id, kind }, selIds: readSelection().ids, rows: drag.env.rows, members: drag.env.world.members }) : { id, kind, ids: [id] };
    drag.id = source.id;
    drag.ids = source.ids;
    drag.kind = kind;
    drag.at = null;
    // Only an agent's drag reaches the tab row.
    if (drag.kind === "agent") publishDrag({ kind: "agent", id: drag.id, at: Date.now() });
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
  drag.ids = [];
  drag.at = null;
  drag.dir = 0;
  drag.edge = null;
  drag.isJust = true;
  drag.endedAt = Date.now();
  if (drag.kind === "agent") publishDrag(null);
  cx.notify();
};

// The moved rows light, then fade (today's settle mark), and the list shows the first.
/** @param {{ drag: DragData, ids: string[], cx: any }} params */
const settleRows = async ({ drag, ids, cx }) => {
  const lit = { ids, isFading: false };
  const fading = { ids, isFading: true };
  drag.settle = lit;
  writeStore({ name: "treeReveal", value: { id: ids[0], at: Date.now() } });
  cx.notify();
  await cx.sleep(SETTLE_LIT_MS);
  if (drag.settle !== lit) return;
  drag.settle = fading;
  cx.notify();
  await cx.sleep(SETTLE_FADE_MS);
  if (drag.settle !== fading) return;
  drag.settle = null;
  cx.notify();
};

// The left button's release anywhere (the list's on_window_mouse_up): over a target, the drop is
// worked out again from the last render (the world can change during a drag) and runs if it still can.
/** @param {{ drag: DragData, cx: any }} params */
export const handleListUp = ({ drag, cx }) => {
  const { id, ids, at } = drag;
  const isAgent = drag.kind === "agent";
  drag.press = null;
  if (!id) return;
  endDrag({ drag, cx });
  const now = at ? dropOn({ env: drag.env, source: { id, ids, kind: drag.kind }, row: at.row, spot: at.spot }) : null;
  const action = now?.drop.isOk ? now.drop.action : null;
  if (!action) return;
  cx.spawn(async (/** @type {any} */ cx) => {
    try {
      await runDrop({ action });
    } catch (error) {
      console.log(`gh44-desk: drop ${action.kind} failed: ${error}`);
      return;
    }
    if (ids.length > 1) clearSelection();
    if (action.kind === "reparent" || action.kind === "fileInto" || action.kind === "rank" || (action.kind === "spaceOrder" && isAgent)) await settleRows({ drag, ids, cx });
  });
};

/**
 * The drag to draw: this copy's, else a scene's held one (omnia.desk.drag with isScene and the
 * row key it is over), so a render check can show the middle of a drag.
 * @param {{ drag: DragData, scene: any }} params @returns {HeldDrag | null}
 */
export const getHeld = ({ drag, scene }) => {
  if (drag.id) return { id: drag.id, ids: drag.ids, kind: drag.kind, x: drag.x, y: drag.y, width: drag.width, at: drag.at };
  if (!isSceneHeld({ scene, now: Date.now() })) return null;
  const row = drag.env?.rows.find((r) => r.key === scene.over) ?? null;
  /** @type {DragKind} */
  const kind = scene.source === "space" || scene.source === "terminal" || scene.source === "section" ? scene.source : "agent";
  const spot = typeof scene.spotY === "number" ? { y: scene.spotY, height: Number(scene.spotH ?? 32) } : null;
  const ids = Array.isArray(scene.ids) ? scene.ids : [scene.id];
  return {
    id: scene.id, ids, kind, x: Number(scene.x ?? 0), y: Number(scene.y ?? 0), width: SCENE_LIST_W,
    at: row ? dropOn({ env: drag.env, source: { id: scene.id, ids, kind }, row, spot }) : null,
  };
};

// The 2px line on the row edge a reorder lands at (gh44-agents slotLine, gh44-spaces dropLine), in
// the focus color as the tab row's (parts/tabDrag.js dropLine).
/** @param {{ ui: Ui, id: string, edge: "top" | "bottom" }} params */
const reorderLine = ({ ui, id, edge }) => div().id(`${id}-dropline`).absolute().left(ui.tokens.space.s2).right(ui.tokens.space.s2).h(2).rounded(1).bg(ui.c.focus)
  .when(edge === "top", (x) => x.top(-1))
  .when(edge === "bottom", (x) => x.bottom(-1));

// Whether a drag takes this row: agents and terminals selected together move as one.
/** @param {{ held: HeldDrag, kind: DragKind, id: string }} params */
const isHeldRow = ({ held, kind, id }) => held.ids.includes(id) && (held.kind === kind || (held.ids.length > 1 && (kind === "agent" || kind === "terminal")));

// A cell of the tree: a space's, terminal's or section's row starts a drag on its press (an agent row's own
// press does: parts/sidebar.js itemRow), the dragged row dims, and a reorder's line shows on its
// edge. While a drag is on, a target cell reports the drop under the pointer, and shows the
// pointer a drop there grabs, or a not-allowed one (gh44-agents dropTarget).
/** @template T @param {T} el @param {{ drag: DragData, held: HeldDrag | null, row: SidebarRow, ui: Ui }} params @returns {T} */
export const withDropTarget = (el, { drag, held, row, ui }) => {
  const source = getRowSource(row);
  /** @type {any} */
  const cell = source ? /** @type {any} */ (el).on_mouse_down("left", (/** @type {any} */ e) => pressRow({ drag, id: source.id, kind: source.kind, e })) : el;
  if (!held || !drag.env) return cell;
  const isSource = source !== null && isHeldRow({ held, kind: source.kind ?? "agent", id: source.id });
  const line = held.at?.drop.isOk && held.at.lineKey === row.key ? held.at.drop.line ?? null : null;
  const marked = cell.when(isSource, (/** @type {any} */ x) => x.opacity(DRAG_DIM))
    .when(line !== null, (/** @type {any} */ x) => x.child(reorderLine({ ui, id: row.key, edge: /** @type {"top" | "bottom"} */ (line) })));
  const isTarget = Boolean(getRowTarget({ row, lens: drag.env.lens })) || held.kind === "space";
  if (!isTarget) return marked;
  const at = held.at?.over === row.key ? held.at : null;
  return marked
    .when(at !== null, (/** @type {any} */ x) => (at?.drop.isOk ? x.cursor_grabbing() : x.cursor_not_allowed()))
    .on_mouse_move((/** @type {any} */ e, /** @type {any} */ cx) => hoverRow({ drag, row, e, cx }));
};

// desk.css .drop-ok on a row: the lavender wash and the 2px focus ring inside it (A11, 120ms).
/** @param {{ ui: Ui, id: string, isLit: boolean, radius: number }} params */
export const dropLayers = ({ ui, id, isLit, radius }) => (isLit
  ? [
    hoverLayer({ id: `${id}-drop`, ui, isOn: true, color: ui.c.actionSubtle, radius }),
    ringLayer({ id: `${id}-dropring`, ui, isOn: true, radius, color: ui.c.focus }),
  ]
  : []);

// Whether a row is lit as the drop target (a reorder shows its line instead), or dimmed as the
// dragged agent.
/** @param {{ held: HeldDrag | null, key: string }} params */
export const isDropLit = ({ held, key }) => Boolean(held?.at?.drop.isOk && !held.at.drop.line && held.at.key === key);

/** @param {{ held: HeldDrag | null, id: string }} params */
export const isDragged = ({ held, id }) => held !== null && isHeldRow({ held, kind: "agent", id });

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
