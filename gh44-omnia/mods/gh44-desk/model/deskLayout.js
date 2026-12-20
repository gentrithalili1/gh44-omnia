// Pure, so tests/ can load it.
// The canvas part of the gh44-desk layout (05 §3.2, slice 3.1): the conductor (io/canvas.js) builds
// the `#canvas` subtree from Desk state and writes it with layout.set only when its shape key
// changes (spike 0.1 change 12). The stage shows its member through {agent:"focused"}, so a member
// change is an agent.focus, never a rewrite: the tree does not depend on the stage member.
//
// Shapes (the tiles block keeps its id and props in all of them, so its mod copy lives on, C9):
// - empty: no tab. The empty desk shows; the stage island stays in the tree, hidden, because
//   agent.focus does not stick while it is gone (06 change 37).
// - stage, right island open: a column, the stage over a 120px tiles strip (Q28, desk.css 900px block).
// - stage, right island closed: a row, the stage beside a 272px tiles column (+ the 8px gap the
//   tiles part draws itself).
// - focus: the stage alone. Grid arrives in slice 3.2; until then it draws as stage.
import { getTokens, SIZE } from "./tokens.js";

export const CANVAS_ID = "canvas";
export const NODE = {
  canvas: CANVAS_ID,
  stageIsland: "stage-isl",
  stageHead: "stagehead",
  stageBody: "stage-body",
  term: "term",
  clean: "clean",
  diff: "diff",
  tiles: "tiles",
  empty: "empty",
  right: "right",
};
export const STAGE_BODY_CHILDREN = [NODE.term, NODE.clean, NODE.diff];
export const CANVAS_SHAPES = ["empty", "stage", "focus"];
export const TILE_ORIENTATIONS = ["strip", "column"];

const MOD = "gh44-desk";
// The tiles block: the strip's 112px plus the 8px above it, the column's 272px plus the 8px beside it.
export const TILES_STRIP_PX = SIZE.tilesH + SIZE.gap;
export const TILES_COLUMN_PX = SIZE.tilesColW + SIZE.gap;
// Herdr's theme names for what a layout file cannot blend (06 change 20): the keyboard-focus line.
const FOCUS_THEME_COLOR = "ansi5";

/**
 * @typedef {{ id: string, kind: string, root?: string, term?: string, focus?: string | null, layout?: string, diff?: unknown }} CanvasTab
 * @typedef {{ shape: "empty" | "stage" | "focus", orientation: "strip" | "column" | null, hasTiles: boolean }} CanvasShape
 */

// Stage: tiles under the stage with the right island open, beside it when closed (Q28).
/** @param {{ isRightOpen: boolean }} params @returns {"strip" | "column"} */
export const getTileOrientation = ({ isRightOpen }) => (isRightOpen ? "strip" : "column");

// What the canvas shows. team: the shown tab's members (any order); one member leaves no tiles.
/** @param {{ tab: CanvasTab | null, team: { id: string }[], isRightOpen: boolean }} params @returns {CanvasShape} */
export const getCanvasShape = ({ tab, team, isRightOpen }) => {
  if (!tab || tab.kind !== "team" || team.length === 0) return { shape: "empty", orientation: null, hasTiles: false };
  const layout = tab.layout ?? "stage";
  switch (layout) {
    case "focus":
      return { shape: "focus", orientation: null, hasTiles: false };
    case "stage":
    case "grid": {
      const hasTiles = team.length > 1;
      return { shape: "stage", orientation: hasTiles ? getTileOrientation({ isRightOpen }) : null, hasTiles };
    }
    default:
      throw new Error(`unknown tab layout: ${layout}`);
  }
};

/** @param {{ part: string, extra?: Record<string, unknown> }} params */
const modContent = ({ part, extra = {} }) => ({ mod: MOD, props: { part, ...extra } });

// The stage island: its head and the stack of terminal, clean view and diff (C1). Its line is the
// comp's focus line (lavender 55% over border) in this appearance's hex, as the stage island is the
// shown one in Stage and Focus; keyboard focus brightens it to the theme's lavender.
/** @param {{ isHidden: boolean, stageBody: string, appearance: string }} params */
const stageIsland = ({ isHidden, stageBody, appearance }) => ({
  id: NODE.stageIsland,
  type: "column",
  size: { weight: 1 },
  hidden: isHidden,
  radius: SIZE.islandRadius,
  border: { width: 1, color: getTokens({ appearance }).color.focusLine },
  focus: { border: { width: 1, color: FOCUS_THEME_COLOR } },
  children: [
    { id: NODE.stageHead, type: "block", size: { px: SIZE.headH }, content: modContent({ part: "stagehead" }) },
    {
      id: NODE.stageBody,
      type: "stack",
      active: stageBody,
      children: [
        { id: NODE.term, type: "block", content: { agent: "focused" } },
        { id: NODE.clean, type: "block", content: modContent({ part: "clean" }) },
        { id: NODE.diff, type: "block", content: modContent({ part: "diff" }) },
      ],
    },
  ],
});

/** @param {{ isHidden: boolean, orientation: "strip" | "column" | null }} params */
const tilesBlock = ({ isHidden, orientation }) => ({
  id: NODE.tiles,
  type: "block",
  size: { px: orientation === "column" ? TILES_COLUMN_PX : TILES_STRIP_PX },
  resizable: false,
  hidden: isHidden,
  content: modContent({ part: "tiles" }),
});

/** @param {{ isHidden: boolean }} params */
const emptyBlock = ({ isHidden }) => ({
  id: NODE.empty,
  type: "block",
  size: { weight: 1 },
  hidden: isHidden,
  content: modContent({ part: "tiles", extra: { empty: true } }),
});

// Which child of the stage body shows: the tab's diff (5.4), the member's clean view (4.1), else
// its terminal.
/** @param {{ tab: CanvasTab | null, modes?: Record<string, string> | null }} params @returns {string} */
export const getStageBodyChild = ({ tab, modes = null }) => {
  if (!tab || tab.kind !== "team") return NODE.term;
  if (tab.diff) return NODE.diff;
  const focus = tab.focus ?? tab.root ?? "";
  return modes?.[focus] === "clean" ? NODE.clean : NODE.term;
};

// The `#canvas` subtree for this state. stageBody: the stage body's active child when written (the
// conductor passes the current one; layout.select changes it without a rewrite).
/**
 * @param {{ tab: CanvasTab | null, team: { id: string }[], isRightOpen: boolean, appearance?: string, stageBody?: string }} params
 */
export const getCanvasTree = ({ tab, team, isRightOpen, appearance = "dark", stageBody = NODE.term }) => {
  const { shape, orientation, hasTiles } = getCanvasShape({ tab, team, isRightOpen });
  return {
    id: NODE.canvas,
    type: orientation === "column" ? "row" : "column",
    size: { weight: 1 },
    children: [
      stageIsland({ isHidden: shape === "empty", stageBody: STAGE_BODY_CHILDREN.includes(stageBody) ? stageBody : NODE.term, appearance }),
      tilesBlock({ isHidden: !hasTiles, orientation }),
      emptyBlock({ isHidden: shape !== "empty" }),
    ],
  };
};

// The parts of a node that make its shape: what a rewrite would change. The stage body's active
// child, sizes a person dragged and look fields Herdr fills in are left out, so the key of a tree
// read back from layout() matches the key of the tree Desk wrote.
/** @param {any} node @returns {unknown} */
const shapeOf = (node) => {
  if (!node || typeof node !== "object") return null;
  return {
    id: node.id ?? null,
    type: node.type ?? null,
    hidden: node.hidden === true,
    size: node.type === "block" && node.size?.px !== undefined ? node.size.px : null,
    content: node.content ?? null,
    border: node.border?.color ?? null,
    children: Array.isArray(node.children) ? node.children.map(shapeOf) : [],
  };
};

// One string per canvas shape plus the right island's state: equal keys need no layout.set.
/** @param {{ canvas: any, isRightOpen: boolean }} params */
export const getShapeKey = ({ canvas, isRightOpen }) => JSON.stringify({ canvas: shapeOf(canvas), right: isRightOpen });

/** @param {any} node @param {string} id @returns {any} */
export const findNode = (node, id) => {
  if (!node || typeof node !== "object") return null;
  if (node.id === id) return node;
  for (const child of [...(node.children ?? []), ...(node.floating ?? [])]) {
    const hit = findNode(child, id);
    if (hit) return hit;
  }
  return null;
};

// The whole layout with `canvas` in place of its canvas node and the right island shown or hidden.
// A new tree: the one passed in is not changed. Null when the layout has no canvas (not Desk's).
/** @param {{ layout: any, canvas: any, isRightOpen: boolean }} params */
export const replaceCanvas = ({ layout, canvas, isRightOpen }) => {
  if (!findNode(layout, NODE.canvas)) return null;
  /** @param {any} node @returns {any} */
  const walk = (node) => {
    if (!node || typeof node !== "object") return node;
    if (node.id === NODE.canvas) return canvas;
    const next = { ...node };
    if (Array.isArray(node.children)) next.children = node.children.map(walk);
    if (Array.isArray(node.floating)) next.floating = node.floating.map(walk);
    if (node.id === NODE.right) next.hidden = !isRightOpen;
    return next;
  };
  return walk(layout);
};

// Is the right island shown in a layout read back from layout()? Missing counts as closed.
/** @param {any} layout */
export const isRightShown = (layout) => {
  const right = findNode(layout, NODE.right);
  return Boolean(right) && right.hidden !== true;
};
