// The morph's io (slice 7.1, A10): the tab row's conductor (parts/conductor.js) sees the canvas
// state change between two renders; this file works out each named region's box before and after
// from the layout each state writes (the live layout() with the canvas swapped, as io/canvas.js
// writes it, over the window's size in layout units) and opens the ghost overlay (parts/ghost.js)
// with the planned ghosts. One morph at a time: a new one closes the running ghost and starts its
// moving regions where they are mid-flight (desk.js morph skips the running transition). Thin.
import { openOverlay, closeOverlay, checking, layout, settings } from "herdr";
import { getCanvasTree, replaceCanvas, findNode, getRegionBoxes, NODE } from "../model/deskLayout.js";
import { getMorphRegions, getMorphPlan, withFlight } from "../model/morph.js";
import { withSideWish } from "../model/sidebar.js";
import { FLIP_MS, MORPH_CLOSE_PAD_MS } from "../model/motion.js";
import { readStore } from "./shared.js";

/** @typedef {import("./canvas.js").CanvasWish} CanvasWish */
/** @typedef {import("../model/morph.js").Ghost} Ghost */
/** @typedef {{ width: number, height: number }} Size */

const MOD = "gh44-desk";

// The window's size in layout units (window points / zoom, spike C11), or null outside render.
/** @returns {Size | null} */
export const readWindowSize = () => {
  if (checking() || typeof window === "undefined") return null;
  const size = window.viewport_size();
  const zoom = Number(settings()?.zoom ?? 1) || 1;
  return size && size.width > 0 && size.height > 0 ? { width: size.width / zoom, height: size.height / zoom } : null;
};

// The named regions of a wished canvas: its tree written into the live layout as io/canvas.js
// writes it (right island and side stack from the store), laid out over the window.
/** @param {{ wish: CanvasWish, current: any, size: Size }} params */
const getRegions = ({ wish, current, size }) => {
  const replaced = replaceCanvas({ layout: current, canvas: getCanvasTree(wish), isRightOpen: wish.isRightOpen });
  if (!replaced) return [];
  const full = withSideWish({ layout: replaced, isCollapsed: readStore("collapsed") === true, sidebarPx: Number(readStore("sidePx")) });
  return getMorphRegions({ boxes: getRegionBoxes({ layout: full, ...size }), tab: wish.tab, team: wish.team, isRightOpen: wish.isRightOpen });
};

// The name the ghost's head shows: the member's label and state from either state's team, the
// diff's path, the shell's terminal name.
/** @param {{ g: Ghost, before: CanvasWish, after: CanvasWish, terminals: { address: string, name: string }[] }} params */
const getHead = ({ g, before, after, terminals }) => {
  switch (g.kind) {
    case "member": {
      const m = [...after.team, ...before.team].find((x) => x.id === g.id);
      return { label: m?.label ?? g.id, state: m?.state ?? "idle" };
    }
    case "diff":
      return { label: g.id, state: null };
    case "shell":
      return { label: terminals.find((t) => t.address === g.id)?.name ?? g.id, state: null };
    default:
      throw new Error(`unknown region kind: ${g.kind}`);
  }
};

// The ghosts from `before` to `after`, ready for the overlay's props; null when nothing moves or
// this is not the Desk layout. Call it in render (it reads the window's size).
/** @param {{ view: any, before: CanvasWish, after: CanvasWish, terminals: { address: string, name: string }[] }} params */
export const planMorph = ({ view, before, after, terminals }) => {
  const size = readWindowSize();
  const current = checking() ? null : layout();
  if (!size || !findNode(current, NODE.canvas)) return null;
  const now = Date.now();
  const ghosts = getMorphPlan({
    before: withFlight({ regions: getRegions({ wish: before, current, size }), flight: view.flight ?? null, now }),
    after: getRegions({ wish: after, current, size }),
  });
  if (ghosts.length === 0) return null;
  return ghosts.map((g) => ({ ...g, ...getHead({ g, before, after, terminals }) }));
};

// Open the ghost overlay (closing a running one) and remember the flight for a morph that cuts in.
/** @param {{ view: any, ghosts: Ghost[], duration: number }} params */
export const openMorph = ({ view, ghosts, duration }) => {
  if (checking() || duration <= 0) return;
  const running = view.flight?.overlay;
  // The running ghost closes itself once it lands; until then a new one replaces it.
  if (typeof running === "string" && Date.now() - view.flight.at < FLIP_MS + view.flight.duration + MORPH_CLOSE_PAD_MS) {
    try {
      closeOverlay(running);
    } catch (error) {
      console.log(`gh44-desk: could not close the running morph: ${error}`);
    }
  }
  const overlay = openOverlay({
    mod: MOD,
    props: { part: "ghost", ghosts, duration },
    kind: "window",
    frame: "none",
    at: { x: 0, y: 0 },
    width: 1,
    height: 1,
  });
  view.flight = { ghosts, at: Date.now(), duration, overlay };
};
