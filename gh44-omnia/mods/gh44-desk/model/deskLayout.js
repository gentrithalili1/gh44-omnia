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
// - focus: the stage alone.
// - grid (slice 3.2): one island per member in tree order, 2 columns with the right island open and
//   3 closed (desk.css auto-fit minmax(360px, 1fr) at 1440), rows of equal height, 8px apart. Each
//   island is its own head (part gridhead) over a stack of the member's terminal and clean view.
//   With a diff on the stage, the stage island (showing the diff) is the first cell. The focused
//   member's island has the focus line, so a focus change in Grid is a rewrite (about 30 ms).
import { getTokens, SIZE } from "./tokens.js";
import { getTeam } from "./team.js";
import { TAB_LAYOUTS, DEFAULT_LAYOUT } from "./tabs.js";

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
export const CANVAS_SHAPES = ["empty", "stage", "focus", "grid"];
export const TILE_ORIENTATIONS = ["strip", "column"];

const MOD = "gh44-desk";
// The tiles block: the strip's 112px plus the 8px above it, the column's 272px plus the 8px beside it.
export const TILES_STRIP_PX = SIZE.tilesH + SIZE.gap;
export const TILES_COLUMN_PX = SIZE.tilesColW + SIZE.gap;
// Herdr's theme names for what a layout file cannot blend (06 change 20): the keyboard-focus line.
const FOCUS_THEME_COLOR = "ansi5";
// Grid columns (desk.css .canvas[data-layout="grid"]: 360px minimum, so 2 beside the right island
// and 3 without it in the comp's 1440px window).
export const GRID_COLUMNS_RIGHT_OPEN = 2;
export const GRID_COLUMNS_RIGHT_CLOSED = 3;
// A grid island's node ids: grid-<address>, its head, its stack and the stack's two children.
export const GRID_PREFIX = "grid-";
export const GRID_BODY_CHILDREN = ["term", "clean"];

/**
 * @typedef {{ id: string, kind: string, root?: string, term?: string, focus?: string | null, layout?: string, diff?: unknown }} CanvasTab
 * @typedef {{ shape: "empty" | "stage" | "focus" | "grid", orientation: "strip" | "column" | null, hasTiles: boolean, columns: number }} CanvasShape
 * @typedef {{ id: string, lead?: string | null }} CanvasMember
 */

// Grid columns: fewer beside the right island.
/** @param {{ isRightOpen: boolean }} params */
export const getGridColumns = ({ isRightOpen }) => (isRightOpen ? GRID_COLUMNS_RIGHT_OPEN : GRID_COLUMNS_RIGHT_CLOSED);

// Stage: tiles under the stage with the right island open, beside it when closed (Q28).
/** @param {{ isRightOpen: boolean }} params @returns {"strip" | "column"} */
export const getTileOrientation = ({ isRightOpen }) => (isRightOpen ? "strip" : "column");

// What the canvas shows. team: the shown tab's members (any order); one member leaves no tiles.
/** @param {{ tab: CanvasTab | null, team: { id: string }[], isRightOpen: boolean }} params @returns {CanvasShape} */
export const getCanvasShape = ({ tab, team, isRightOpen }) => {
  if (!tab || tab.kind !== "team" || team.length === 0) return { shape: "empty", orientation: null, hasTiles: false, columns: 0 };
  const layout = tab.layout ?? "stage";
  switch (layout) {
    case "focus":
      return { shape: "focus", orientation: null, hasTiles: false, columns: 0 };
    case "grid":
      return { shape: "grid", orientation: null, hasTiles: false, columns: getGridColumns({ isRightOpen }) };
    case "stage": {
      const hasTiles = team.length > 1;
      return { shape: "stage", orientation: hasTiles ? getTileOrientation({ isRightOpen }) : null, hasTiles, columns: 0 };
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

/** @param {string} member */
export const getGridIslandId = (member) => `${GRID_PREFIX}${member}`;
/** @param {string} member */
export const getGridStackId = (member) => `${GRID_PREFIX}${member}-body`;

// A member's terminal in a grid island. Demo members are the comp's ids, which can match real
// terminals (06 change 30), so in demo mode a look-alike part draws the comp's session instead.
/** @param {{ member: string, isDemo: boolean }} params */
const gridTermContent = ({ member, isDemo }) => (isDemo ? modContent({ part: "term", extra: { member } }) : { terminal: member });

// One grid island (desk.js island): the head, then the member's terminal or clean view. Its line
// is the focus line when it holds the tab's focus, else the island line (06 change 51).
/** @param {{ member: string, isFocus: boolean, mode: string, appearance: string, isDemo: boolean }} params */
const gridIsland = ({ member, isFocus, mode, appearance, isDemo }) => {
  const id = getGridIslandId(member);
  const { color } = getTokens({ appearance });
  return {
    id,
    type: "column",
    size: { weight: 1 },
    resizable: false,
    radius: SIZE.islandRadius,
    border: { width: 1, color: isFocus ? color.focusLine : color.islandBorder },
    focus: { border: { width: 1, color: FOCUS_THEME_COLOR } },
    children: [
      { id: `${id}-head`, type: "block", size: { px: SIZE.headH }, content: modContent({ part: "gridhead", extra: { member } }) },
      {
        id: getGridStackId(member),
        type: "stack",
        active: mode === NODE.clean ? `${id}-clean` : `${id}-term`,
        children: [
          { id: `${id}-term`, type: "block", content: gridTermContent({ member, isDemo }) },
          { id: `${id}-clean`, type: "block", content: modContent({ part: "clean", extra: { member } }) },
        ],
      },
    ],
  };
};

// A team in tree order (the lead, then each child and its children), members the tree misses last.
/** @param {{ team: CanvasMember[], root: string }} params @returns {string[]} */
export const getTeamOrder = ({ team, root }) => {
  const ordered = getTeam({ members: /** @type {any[]} */ (team.map((m) => ({ ...m, lead: m.lead ?? null }))), root }).map((m) => m.id);
  return [...ordered, ...team.map((m) => m.id).filter((id) => !ordered.includes(id))];
};

// Cells into rows of `columns`. With more cells than columns the last row keeps the column width
// (fillers after it); one row stretches its cells (CSS grid auto-fit drops the empty tracks).
/** @template T @param {{ cells: T[], columns: number }} params @returns {{ cells: T[], fillers: number }[]} */
export const getGridRows = ({ cells, columns }) => {
  if (columns <= 0 || cells.length === 0) return [];
  if (cells.length <= columns) return [{ cells, fillers: 0 }];
  const rows = [];
  for (let at = 0; at < cells.length; at += columns) {
    const row = cells.slice(at, at + columns);
    rows.push({ cells: row, fillers: columns - row.length });
  }
  return rows;
};

// The grid's rows: the diff island first when the tab has one, then one island per member.
/**
 * @param {{ tab: CanvasTab, team: CanvasMember[], columns: number, modes: Record<string, string>, appearance: string, isDemo: boolean, stage: any }} params
 */
const gridRows = ({ tab, team, columns, modes, appearance, isDemo, stage }) => {
  const order = getTeamOrder({ team, root: tab.root ?? "" });
  const focus = order.includes(tab.focus ?? "") ? tab.focus : tab.root;
  const islands = order.map((member) => gridIsland({ member, isFocus: !tab.diff && member === focus, mode: modes[member] ?? NODE.term, appearance, isDemo }));
  const cells = tab.diff ? [stage, ...islands] : islands;
  return getGridRows({ cells, columns }).map((row, i) => ({
    id: `${GRID_PREFIX}row-${i}`,
    type: "row",
    size: { weight: 1 },
    gap: SIZE.gap,
    resizable: false,
    children: [
      ...row.cells,
      ...Array.from({ length: row.fillers }, (_, k) => ({ id: `${GRID_PREFIX}fill-${i}-${k}`, type: "row", size: { weight: 1 }, children: [] })),
    ],
  }));
};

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
// modes: Terminal or Clean per member (omnia.desk.modes), for the grid islands' stacks. isDemo:
// grid islands draw the comp's sessions instead of terminals.
/**
 * @param {{ tab: CanvasTab | null, team: CanvasMember[], isRightOpen: boolean, appearance?: string, stageBody?: string, modes?: Record<string, string> | null, isDemo?: boolean }} params
 */
export const getCanvasTree = ({ tab, team, isRightOpen, appearance = "dark", stageBody = NODE.term, modes = null, isDemo = false }) => {
  const { shape, orientation, hasTiles, columns } = getCanvasShape({ tab, team, isRightOpen });
  const body = STAGE_BODY_CHILDREN.includes(stageBody) ? stageBody : NODE.term;
  if (shape === "grid" && tab) {
    // The stage island shows only to hold a diff; hidden, it stays in the tree (06 change 37).
    const hasDiff = Boolean(tab.diff);
    const stage = stageIsland({ isHidden: !hasDiff, stageBody: body, appearance });
    return {
      id: NODE.canvas,
      type: "column",
      size: { weight: 1 },
      gap: SIZE.gap,
      resizable: false,
      children: [
        ...gridRows({ tab, team, columns, modes: modes ?? {}, appearance, isDemo, stage }),
        ...(hasDiff ? [] : [stage]),
        tilesBlock({ isHidden: true, orientation: null }),
        emptyBlock({ isHidden: true }),
      ],
    };
  }
  return {
    id: NODE.canvas,
    type: orientation === "column" ? "row" : "column",
    size: { weight: 1 },
    children: [
      stageIsland({ isHidden: shape === "empty", stageBody: body, appearance }),
      tilesBlock({ isHidden: !hasTiles, orientation }),
      emptyBlock({ isHidden: shape !== "empty" }),
    ],
  };
};

// Every stack the conductor selects without a rewrite: the stage body, and in Grid each island's
// terminal or clean view (layout.select {stack, child}).
/** @param {{ canvas: any, stageBody: string, modes?: Record<string, string> | null }} params @returns {{ stack: string, child: string }[]} */
export const getStackSelections = ({ canvas, stageBody, modes = null }) => {
  /** @type {{ stack: string, child: string }[]} */
  const out = [{ stack: NODE.stageBody, child: STAGE_BODY_CHILDREN.includes(stageBody) ? stageBody : NODE.term }];
  /** @param {any} node */
  const walk = (node) => {
    if (!node || typeof node !== "object") return;
    const id = String(node.id ?? "");
    if (node.type === "stack" && id.startsWith(GRID_PREFIX) && id.endsWith("-body")) {
      const member = id.slice(GRID_PREFIX.length, -"-body".length);
      out.push({ stack: id, child: `${getGridIslandId(member)}-${modes?.[member] === NODE.clean ? NODE.clean : NODE.term}` });
    }
    for (const child of node.children ?? []) walk(child);
  };
  walk(canvas);
  return out;
};

// The layout a tab goes to on ⌘⇧L: Stage, Grid, Focus, round (desk.js).
/** @param {string | null | undefined} layout */
export const getNextLayout = (layout) => {
  const at = TAB_LAYOUTS.indexOf(layout ?? DEFAULT_LAYOUT);
  return TAB_LAYOUTS[(at + 1) % TAB_LAYOUTS.length];
};

// ⤢: Focus, or back from Focus to the layout before it (desk.js data-maximize; Stage when the one
// before was Focus or unknown).
/** @param {{ layout?: string | null, prevLayout?: string | null }} tab */
export const getMaximizeLayout = ({ layout, prevLayout }) => {
  if (layout !== "focus") return "focus";
  return prevLayout && prevLayout !== "focus" && TAB_LAYOUTS.includes(prevLayout) ? prevLayout : DEFAULT_LAYOUT;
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

// How deep a value nests, each object and array one level: Herdr refuses a `run` argument deeper
// than HOST_ARG_MAX_DEPTH ("a host argument may not nest more than 16 levels deep"). The Desk
// layout with a Stage or Focus canvas is exactly 16 deep; Grid's rows make it 18.
export const HOST_ARG_MAX_DEPTH = 16;
/** @param {unknown} value @returns {number} */
export const getNestingDepth = (value) => {
  if (!value || typeof value !== "object") return 0;
  let deepest = 0;
  for (const child of Object.values(value)) deepest = Math.max(deepest, getNestingDepth(child));
  return 1 + deepest;
};

// Is the right island shown in a layout read back from layout()? Missing counts as closed.
/** @param {any} layout */
export const isRightShown = (layout) => {
  const right = findNode(layout, NODE.right);
  return Boolean(right) && right.hidden !== true;
};
