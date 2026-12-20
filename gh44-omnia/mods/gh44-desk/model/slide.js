// Pure, so tests/ can load it.
// The side and right island slide (round 4, item 4; desk.css .desk and .work transition
// grid-template-columns over --t-base with --ease). Herdr sizes nodes at once (06 changes 11, A8),
// so Desk steps a width itself, one layout.resize per frame, on the comp's curve. The canvas is
// pinned to the px width it has at rest after the slide, so the terminals in it keep their size
// while the edge beside them moves: they reflow once, when the slide starts, never per frame.
// A node pinned wider than the space left is clipped at the window's edge (spike, round 4).
// - Side: the stack steps from its width to the other one (sidebar ↔ 56px rail).
// - Right island: it keeps its width and a hidden spacer column in front of it (`right-slide`)
//   pushes it past the window's right edge, then shrinks to let it in (or grows to push it out).
import { findNode, getRegionBoxes, NODE } from "./deskLayout.js";
import { DURATION } from "./motion.js";
import { SIDE_STACK, SIDE_PX } from "./sidebar.js";

export const SLIDE = {
  // The comp's --t-base.
  ms: DURATION.base,
  // One step a frame at 60fps.
  frameMs: 16,
  // A slide left in the store this long (Herdr quit mid-slide) no longer holds the canvas back.
  staleMs: 2000,
  // How long a slide waits for its first layout write to land (Grid writes the file, about 107ms).
  landMs: 600,
  spacer: "right-slide",
};

// isLaidOpen (right slides): is the right island open in the layout as it is now? The store's wish
// flips at once; the layout follows a write later, and the tiles follow the layout (parts/tiles.js).
/** @typedef {{ id: string, kind: "side" | "right", at: number, isLaidOpen?: boolean }} Slide */
/** @typedef {{ width: number, height: number }} Size */

// The comp's --ease, cubic-bezier(0.2, 0, 0, 1), at time t (0..1): Newton steps on x(u), then
// bisection if they stall.
const P1X = 0.2;
const P2X = 0;
const P1Y = 0;
const P2Y = 1;
/** @param {number} u @param {number} p1 @param {number} p2 */
const bezier = (u, p1, p2) => 3 * (1 - u) ** 2 * u * p1 + 3 * (1 - u) * u ** 2 * p2 + u ** 3;
/** @param {number} u @param {number} p1 @param {number} p2 */
const bezierSlope = (u, p1, p2) => 3 * (1 - u) ** 2 * p1 + 6 * (1 - u) * u * (p2 - p1) + 3 * u ** 2 * (1 - p2);
const EPSILON = 1e-6;
const NEWTON_STEPS = 8;
const BISECT_STEPS = 30;

/** @param {number} t */
export const getCompEase = (t) => {
  const x = Math.min(1, Math.max(0, t));
  if (x === 0 || x === 1) return x;
  let u = x;
  for (let i = 0; i < NEWTON_STEPS; i += 1) {
    const err = bezier(u, P1X, P2X) - x;
    if (Math.abs(err) < EPSILON) return bezier(u, P1Y, P2Y);
    const slope = bezierSlope(u, P1X, P2X);
    if (Math.abs(slope) < EPSILON) break;
    u -= err / slope;
  }
  let lo = 0;
  let hi = 1;
  u = x;
  for (let i = 0; i < BISECT_STEPS; i += 1) {
    if (bezier(u, P1X, P2X) < x) lo = u;
    else hi = u;
    u = (lo + hi) / 2;
  }
  return bezier(u, P1Y, P2Y);
};

// The value `elapsed` ms into a slide from `from` to `to`, in whole px. No duration: already there.
/** @param {{ from: number, to: number, elapsed: number, duration?: number }} params */
export const getSlideAt = ({ from, to, elapsed, duration = SLIDE.ms }) => (duration > 0
  ? Math.round(from + (to - from) * getCompEase(elapsed / duration))
  : to);

/** @param {{ slide: unknown, now: number }} params @returns {boolean} */
export const isSlideActive = ({ slide, now }) => {
  const s = /** @type {Slide | null} */ (slide);
  return Boolean(s) && typeof s?.id === "string" && Number.isFinite(s?.at) && now - s.at < SLIDE.staleMs;
};

// Is the right island open as laid out? While a right slide runs, its isLaidOpen; else the wish.
/** @param {{ slide: unknown, isOpen: boolean, now: number }} params */
export const isRightLaidOpen = ({ slide, isOpen, now }) => {
  const s = /** @type {Slide | null} */ (slide);
  if (!s || s.kind !== "right" || typeof s.isLaidOpen !== "boolean" || !isSlideActive({ slide: s, now })) return isOpen;
  return s.isLaidOpen;
};

// The tree with node `id` patched (a new tree; the one passed in is not changed).
/** @param {any} layout @param {string} id @param {(node: any) => any} patch @returns {any} */
const patchNode = (layout, id, patch) => {
  /** @param {any} node @returns {any} */
  const walk = (node) => {
    if (!node || typeof node !== "object") return node;
    if (node.id === id) return patch(node);
    if (!Array.isArray(node.children)) return node;
    return { ...node, children: node.children.map(walk) };
  };
  return walk(layout);
};

/** @param {any} layout */
const withCanvasAtRest = (layout) => patchNode(layout, NODE.canvas, (n) => ({ ...n, size: { weight: 1 } }));

// The spacer hidden and at 0, as every rest state has it (io/canvas.js writes trees through this).
/** @param {any} layout */
export const withSlideRest = (layout) => (findNode(layout, SLIDE.spacer)
  ? patchNode(layout, SLIDE.spacer, (n) => ({ ...n, hidden: true, size: { px: 0 } }))
  : layout);

/** @param {{ layout: any, size: Size }} params */
const getBoxes = ({ layout, size }) => getRegionBoxes({ layout, width: size.width, height: size.height });

// The desk row's spacing between two children: its gap plus its divider.
/** @param {any} layout */
const getDeskSpacing = (layout) => {
  const desk = findNode(layout, "desk");
  return (Number(desk?.gap ?? 0) || 0) + (Number(desk?.divider?.width ?? 0) || 0);
};

// Collapse or expand: the side stack's child to show at once, its width now and after, and the
// canvas's width at rest after the slide (pinned while it runs). Null outside the Desk layout.
/**
 * @param {{ layout: any, isCollapsed: boolean, sidebarPx?: number | null, size: Size }} params
 * @returns {{ child: string, from: number, to: number, pin: number } | null}
 */
export const getSideSlide = ({ layout, isCollapsed, sidebarPx = null, size }) => {
  const side = findNode(layout, SIDE_STACK.id);
  if (!side || !findNode(layout, NODE.canvas)) return null;
  const child = isCollapsed ? SIDE_STACK.rail : SIDE_STACK.sidebar;
  const to = isCollapsed ? SIDE_PX.rail : sidebarPx && sidebarPx > SIDE_PX.rail ? sidebarPx : SIDE_PX.sidebar;
  const from = typeof side.size?.px === "number" ? side.size.px : to;
  const after = withSlideRest(withCanvasAtRest(patchNode(layout, SIDE_STACK.id, (n) => ({ ...n, active: child, size: { ...(n.size ?? {}), px: to } }))));
  const pin = getBoxes({ layout: after, size }).canvas?.width;
  if (!Number.isFinite(pin)) return null;
  return { child, from, to, pin: Math.round(/** @type {number} */ (pin)) };
};

// Opening: the tree to write first (the open layout with the canvas pinned at its width there
// and the spacer pushing the island just past the window's edge) and the island's way in, as an
// offset from where it rests: `from` (out of sight) to 0. `spacing` is what the shown spacer adds
// by itself (the desk row's gap and divider): offsets under it show the spacer hidden.
/**
 * @param {{ layout: any, size: Size }} params
 * @returns {{ layout: any, from: number, spacing: number } | null}
 */
export const getRightOpenStart = ({ layout, size }) => {
  const rest = withSlideRest(withCanvasAtRest(layout));
  if (!findNode(rest, SLIDE.spacer)) return null;
  const boxes = getBoxes({ layout: rest, size });
  if (!boxes.canvas || !boxes[NODE.right]) return null;
  const spacing = getDeskSpacing(rest);
  const from = Math.ceil(size.width - boxes[NODE.right].x);
  const pinned = patchNode(rest, NODE.canvas, (n) => ({ ...n, size: { px: Math.round(boxes.canvas.width) } }));
  return { layout: patchNode(pinned, SLIDE.spacer, (n) => ({ ...n, hidden: false, size: { px: Math.max(0, from - spacing) } })), from, spacing };
};

// Closing: the canvas pinned at its width now, and the island's way out, offsets from where it
// rests now: `spacing` (the spacer shown at 0) to `to` (out of sight).
/**
 * @param {{ layout: any, size: Size }} params
 * @returns {{ pin: number, to: number, spacing: number } | null}
 */
export const getRightCloseStart = ({ layout, size }) => {
  const rest = withSlideRest(withCanvasAtRest(layout));
  const boxes = getBoxes({ layout: rest, size });
  if (!findNode(rest, SLIDE.spacer) || !boxes.canvas || !boxes[NODE.right]) return null;
  return { pin: Math.round(boxes.canvas.width), to: Math.ceil(size.width - boxes[NODE.right].x), spacing: getDeskSpacing(rest) };
};

// The spacer for an island offset: shown at `offset - spacing` px, or hidden under `spacing`.
/** @param {{ offset: number, spacing: number }} params @returns {{ isShown: boolean, px: number }} */
export const getSpacerAt = ({ offset, spacing }) => (offset >= spacing
  ? { isShown: true, px: Math.round(offset - spacing) }
  : { isShown: false, px: 0 });

// The px width the side's content keeps while a collapse or expand slides (parts/sideSlide.js), or
// null at rest: the rail's 56, or the width the sidebar rests at (the one it was dragged to).
/** @param {{ slide: unknown, now: number, isRail: boolean, sidebarPx?: number | null }} params @returns {number | null} */
export const getSideContentWidth = ({ slide, now, isRail, sidebarPx = null }) => {
  if (!isSlideActive({ slide, now }) || /** @type {Slide} */ (slide).kind !== "side") return null;
  if (isRail) return SIDE_PX.rail;
  return sidebarPx && sidebarPx > SIDE_PX.rail ? sidebarPx : SIDE_PX.sidebar;
};
