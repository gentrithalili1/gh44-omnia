// Pure, so tests/ can load it.
// The canvas part of the gh44-desk layout (05 §3.2, slice 3.1): the conductor (io/canvas.js) builds
// the `#canvas` subtree from Desk state and writes it with layout.set only when its shape key
// changes (spike 0.1 change 12). The stage shows its member through {agent:"focused"}, so a member
// change is an agent.focus, never a rewrite: the tree does not depend on the stage member.
//
// Shapes (round 6: no stage card and no tiles; the team is the tab's own panes):
// - empty: no tab. The empty desk shows; the stage body stays in the tree, hidden, because
//   agent.focus does not stick while it is gone (06 change 37).
// - stage: the stage body's term block is Herdr's tab block, every pane framed with its own Desk
//   header (`pane.header`, part panehead), the lead on top and its sub agents in one row of equal
//   widths under it (omnia-row arranges the tab, io/arrange.js). No card around them, and no head
//   above them. Round 8: the one team layout; a pane's full screen is Herdr's zoom (its head's ⤢).
// - a card (a paneless agent's or shell's terminal): the canvas is one
//   island, the stage head (part stagehead) over the stage body.
// - shell (slice 3.6): a plain terminal's tab. With a pane it is the tab block as above; paneless,
//   the terminal in the term block, as a card. Demo terminals are the comp's ids, so demo mode draws
//   the comp's shell output there (part shell).
// Round 7 removed Grid (one island per member), round 8 Focus: a tab's stored layout is not read.
import { getTokens, SIZE } from "./tokens.js";

const CANVAS_ID = "canvas";
export const NODE = {
  canvas: CANVAS_ID,
  stageHead: "stagehead",
  stageBody: "stage-body",
  term: "term",
  // A paneless agent's block or a paneless shell's terminal: never in "term", whose content the
  // Pane gaps option patches as a tab block (content.pane), or every write fails.
  solo: "solo",
  empty: "empty",
  // The right panel (model/panelTabs.js), beside the canvas in the desk row; hidden while closed.
  desk: "desk",
  right: "right",
};
// The right panel's width in px: as shipped, and how far its divider drags.
const PANEL_PX = { width: 360, min: 280, max: 640 };
const TERM_CHILDREN = [NODE.term, NODE.solo];

const MOD = "gh44-desk";
// Herdr's theme names for what a layout file cannot blend (06 change 20): the keyboard-focus line.
const FOCUS_THEME_COLOR = "ansi5";

/**
 * @typedef {{ id: string, kind: string, root?: string, term?: string, focus?: string | null }} CanvasTab
 * @typedef {{ shape: "empty" | "stage" | "shell" }} CanvasShape
 * @typedef {{ id: string, lead?: string | null }} CanvasMember
 */

// The member on the stage: the tab's focus while it is in the team, else the lead (desk.js
// renderCanvas resets a lost focus to the root).
/** @param {{ tab: CanvasTab, team: { id: string }[] }} params @returns {string} */
export const getStageFocus = ({ tab, team }) => {
  const focus = tab.focus ?? tab.root ?? "";
  return team.some((m) => m.id === focus) ? focus : tab.root ?? "";
};

// What the canvas shows. team: the shown tab's members (any order).
/** @param {{ tab: CanvasTab | null, team: { id: string }[] }} params @returns {CanvasShape} */
export const getCanvasShape = ({ tab, team }) => {
  if (tab?.kind === "shell" && tab.term) return { shape: "shell" };
  if (!tab || tab.kind !== "team" || team.length === 0) return { shape: "empty" };
  return { shape: "stage" };
};

// The stage's term block (round 4, native parity): Herdr's own tab block, so the stage is the stock
// terminal: real panes that split, zoom, close, swap and take the pane menu (right-click), each
// framed as in Herdr's flat main layout (1px lines between panes, the keyboard's pane lined in
// lavender, the others veiled). agent.focus and pane.focus pick the tab it shows.
// Round 6: every pane has its own Desk header (part panehead, the mod picks it from the header's
// { pane } props), as gh44-omnia's panes do: lead, children and splits alike. The frame's border and
// focus line come from the layout's Pane gaps option (gh44-desk.json `options.pane_gaps.set`, one of
// its choices is always selected), not from here, and the header's content names no part: either
// would put the stage over the 16 levels a `run` argument may nest (R5-P3), and every write
// would take the layout file (about 107 ms) instead of layout.set (30 ms).
export const STAGE_PANE = {
  gap: 1,
  background: "background",
  focus_lone: false,
  veil: 0.15,
  lone: true,
  header: { content: { mod: MOD }, height: SIZE.headH },
};
export const TAB_CONTENT = { tab: "active", pane: STAGE_PANE };
// A paneless sub-agent on the stage (06 change 2): the agent block, as a tab cannot show it.
const AGENT_CONTENT = { agent: "focused" };
// Behind the panes: what shows in the 1px gap between them.
const STAGE_TERM_BACKGROUND = "border";

/** @param {{ part: string, extra?: Record<string, unknown> }} params */
const modContent = ({ part, extra = {} }) => ({ mod: MOD, props: { part, ...extra } });

// The stage body (C1). termContent: what the stage's terminal shows, Herdr's tab block (every
// pane with its own head) in "term", else a paneless agent's block or a paneless shell tab's
// terminal in "solo" (an empty part there otherwise).
/** @param {{ isHidden: boolean, termContent: Record<string, unknown> }} params */
const stageBodyNode = ({ isHidden, termContent }) => {
  const isTab = termContent.tab === TAB_CONTENT.tab;
  return {
  id: NODE.stageBody,
  type: "stack",
  size: { weight: 1 },
  hidden: isHidden,
  active: isTab ? NODE.term : NODE.solo,
  children: [
    { id: NODE.term, type: "block", background: STAGE_TERM_BACKGROUND, content: TAB_CONTENT },
    { id: NODE.solo, type: "block", background: STAGE_TERM_BACKGROUND, content: isTab ? modContent({ part: "empty" }) : termContent },
  ],
  };
};

// The stage body's terminal child: the tab block, or a paneless agent's or shell's block.
/** @param {any} body */
const stageTermNode = (body) => {
  const active = body?.active ?? NODE.term;
  return findNode(body, TERM_CHILDREN.includes(active) ? active : NODE.term);
};

// A card's line: the comp's focus line (lavender 55% over border) in this appearance's hex.
/** @param {{ appearance: string }} params */
const cardLook = ({ appearance }) => ({
  radius: SIZE.islandRadius,
  border: { width: 1, color: getTokens({ appearance }).color.focusLine },
  focus: { border: { width: 1, color: FOCUS_THEME_COLOR } },
});

/** @param {{ isHidden: boolean }} params */
const stageHeadNode = ({ isHidden }) => ({ id: NODE.stageHead, type: "block", size: { px: SIZE.headH }, hidden: isHidden, content: modContent({ part: "stagehead" }) });

// Is the stage a card (its head over one view) rather than the tab's own panes, each with its head?
// A card: a term block that is not the tab block (a paneless agent or shell, the demo shell part).
/** @param {{ termContent: Record<string, unknown> }} params */
const isStageCard = ({ termContent }) => termContent.tab !== TAB_CONTENT.tab;

/** @param {{ isHidden: boolean }} params */
const emptyBlock = ({ isHidden }) => ({
  id: NODE.empty,
  type: "block",
  size: { weight: 1 },
  hidden: isHidden,
  content: modContent({ part: "empty" }),
});

// A shell tab's terminal on the stage: its tab when it has a pane (pane.focus picks it), a paneless
// terminal's own block, or in demo mode the comp's output (the demo ids can match real terminals,
// 06 change 30).
/** @param {{ term: string, isDemo: boolean, isStageInTab: boolean }} params */
const shellContent = ({ term, isDemo, isStageInTab }) => {
  if (isDemo) return modContent({ part: "shell", extra: { term } });
  return isStageInTab ? TAB_CONTENT : { terminal: term };
};

// The `#canvas` subtree for this state. isDemo: a shell tab draws the comp's output.
/**
 * @param {{ tab: CanvasTab | null, team: CanvasMember[], appearance?: string, isDemo?: boolean, isStageInTab?: boolean }} params
 */
export const getCanvasTree = ({ tab, team, appearance = "dark", isDemo = false, isStageInTab = true }) => {
  const { shape } = getCanvasShape({ tab, team });
  const isShell = shape === "shell" && Boolean(tab?.term);
  const termContent = isShell
    ? shellContent({ term: tab?.term ?? "", isDemo, isStageInTab })
    : isStageInTab ? TAB_CONTENT : AGENT_CONTENT;
  const isEmpty = shape === "empty";
  const isCard = !isEmpty && isStageCard({ termContent });
  return {
    id: NODE.canvas,
    type: "column",
    size: { weight: 1 },
    ...(isCard ? cardLook({ appearance }) : {}),
    children: [
      stageHeadNode({ isHidden: !isCard }),
      stageBodyNode({ isHidden: isEmpty, termContent }),
      emptyBlock({ isHidden: !isEmpty }),
    ],
  };
};

// Does the stage follow the window's focus (its tab block, or a paneless agent's block)? Not while
// the stage body is hidden (no tab), or it holds a paneless shell's terminal: the conductor puts
// the stage member back when this turns true (06 change 37).
/** @param {any} canvas */
export const isAgentOnStage = (canvas) => {
  const body = findNode(canvas, NODE.stageBody);
  if (!body || body.hidden === true) return false;
  const content = stageTermNode(body)?.content;
  // A shell tab's tab block counts too: its refocus finds no team member and sends nothing.
  return content?.agent === AGENT_CONTENT.agent || content?.tab === TAB_CONTENT.tab;
};

// The live terminal a shell tab shows on the stage, else null (demo shells draw a part).
/** @param {any} canvas @returns {string | null} */
export const getStageTerminal = (canvas) => {
  const body = findNode(canvas, NODE.stageBody);
  if (!body || body.hidden === true) return null;
  const terminal = stageTermNode(body)?.content?.terminal;
  return typeof terminal === "string" ? terminal : null;
};

// The stack the conductor selects without a rewrite: the stage body (layout.select {stack, child}).
/** @param {any} canvas @returns {{ stack: string, child: string }[]} */
export const getStackSelections = (canvas) => {
  const active = findNode(canvas, NODE.stageBody)?.active;
  return [{ stack: NODE.stageBody, child: active === NODE.solo ? NODE.solo : NODE.term }];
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

// The right panel's block, hidden while no tab is open. Its shown state and its width are saved
// clicks (layout.show, layout.hide, a drag of the divider), so the width stays through a close.
/** @param {{ isOpen: boolean }} params */
export const getRightNode = ({ isOpen }) => ({
  id: NODE.right,
  type: "block",
  size: { px: PANEL_PX.width },
  min: PANEL_PX.min,
  max: PANEL_PX.max,
  radius: SIZE.islandRadius,
  border: { width: 1, color: "hover" },
  hidden: !isOpen,
  content: modContent({ part: "right" }),
});

// Is the right panel shown in a layout read back from layout()? A layout without it counts as closed.
/** @param {any} layout */
export const isRightShown = (layout) => {
  const right = findNode(layout, NODE.right);
  return Boolean(right) && right.hidden !== true;
};

/** @param {{ node: any, isOpen: boolean, hasRight: boolean }} params @returns {any} */
const withRightIn = ({ node, isOpen, hasRight }) => {
  if (!node || typeof node !== "object") return node;
  if (node.id === NODE.right) return { ...node, hidden: !isOpen };
  if (!Array.isArray(node.children)) return node;
  const children = node.children.map((/** @type {any} */ child) => withRightIn({ node: child, isOpen, hasRight }));
  return { ...node, children: node.id === NODE.desk && !hasRight ? [...children, getRightNode({ isOpen })] : children };
};

// The layout with the right panel open or closed. One installed before the panel gets its block,
// last in the desk row. A new tree; the one passed in is not changed.
/** @param {{ layout: any, isOpen: boolean }} params */
export const withRight = ({ layout, isOpen }) => withRightIn({ node: layout, isOpen, hasRight: findNode(layout, NODE.right) !== null });

// One string per canvas shape: equal keys need no layout.set.
/** @param {any} canvas */
export const getShapeKey = (canvas) => JSON.stringify(shapeOf(canvas));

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

// The one layout Desk draws in. layout.set and saved clicks go to the shown layout, and right after
// a switch away layout() can still show Desk's tree: written then, Desk took over gh44-omnia.json,
// where the layout:gh44-desk keys never apply. So Desk writes only while its own layout shows.
export const DESK_LAYOUT = "gh44-desk";

/** @param {{ name: unknown, layout: any }} params */
export const canDeskWriteLayout = ({ name, layout }) => name === DESK_LAYOUT && findNode(layout, NODE.canvas) !== null;

/** @param {{ node: any, canvas: any }} params @returns {any} */
const withCanvasIn = ({ node, canvas }) => {
  if (!node || typeof node !== "object") return node;
  if (node.id === NODE.canvas) return canvas;
  const next = { ...node };
  if (Array.isArray(node.children)) next.children = node.children.map((/** @type {any} */ child) => withCanvasIn({ node: child, canvas }));
  if (Array.isArray(node.floating)) next.floating = node.floating.map((/** @type {any} */ child) => withCanvasIn({ node: child, canvas }));
  return next;
};

// The whole layout with `canvas` in place of its canvas node. A new tree: the one passed in is not
// changed. Null when the layout has no canvas (not Desk's).
/** @param {{ layout: any, canvas: any }} params */
export const replaceCanvas = ({ layout, canvas }) => (findNode(layout, NODE.canvas) ? withCanvasIn({ node: layout, canvas }) : null);

// How deep a value nests, each object and array one level: Herdr refuses a `run` argument deeper
// than HOST_ARG_MAX_DEPTH ("a host argument may not nest more than 16 levels deep"). The Desk
// layout with a stage canvas is exactly 16 deep.
export const HOST_ARG_MAX_DEPTH = 16;
/** @param {unknown} value @returns {number} */
export const getNestingDepth = (value) => {
  if (!value || typeof value !== "object") return 0;
  let deepest = 0;
  for (const child of Object.values(value)) deepest = Math.max(deepest, getNestingDepth(child));
  return 1 + deepest;
};

/** @param {{ node: any, box: import("./motion.js").Box, boxes: Record<string, import("./motion.js").Box> }} params */
const placeNode = ({ node, box, boxes }) => {
  if (!node || typeof node !== "object" || node.hidden === true) return;
  if (typeof node.id === "string") boxes[node.id] = box;
  const border = Number(node.border?.width ?? 0) || 0;
  const [padV, padH] = Array.isArray(node.padding) ? node.padding.map(Number) : [Number(node.padding ?? 0) || 0, Number(node.padding ?? 0) || 0];
  const inner = {
    x: box.x + border + padH,
    y: box.y + border + padV,
    width: Math.max(0, box.width - 2 * (border + padH)),
    height: Math.max(0, box.height - 2 * (border + padV)),
  };
  const children = (Array.isArray(node.children) ? node.children : []).filter((c) => c && typeof c === "object" && c.hidden !== true);
  if (node.type === "stack") {
    placeNode({ node: children.find((c) => c.id === node.active) ?? children[0], box: inner, boxes });
    return;
  }
  if (node.type !== "row" && node.type !== "column") return;
  const isRow = node.type === "row";
  const spacing = (Number(node.gap ?? 0) || 0) + (Number(node.divider?.width ?? 0) || 0);
  const fixed = children.reduce((sum, c) => sum + (c.size?.px !== undefined ? Number(c.size.px) : 0), 0);
  const weights = children.reduce((sum, c) => sum + (c.size?.px !== undefined ? 0 : Number(c.size?.weight ?? 1)), 0);
  const free = Math.max(0, (isRow ? inner.width : inner.height) - fixed - spacing * Math.max(0, children.length - 1));
  let at = isRow ? inner.x : inner.y;
  for (const child of children) {
    const size = child.size?.px !== undefined ? Number(child.size.px) : weights > 0 ? (free * Number(child.size?.weight ?? 1)) / weights : 0;
    placeNode({ node: child, boxes, box: isRow
      ? { x: at, y: inner.y, width: size, height: inner.height }
      : { x: inner.x, y: at, width: inner.width, height: size } });
    at += size + spacing;
  }
};

// Where each shown node of a layout sits in a window of `width` × `height` layout units (window
// points / zoom), by id, as Herdr lays it out (spike 0.3 change 15; slice 7.1's morph): rows and
// columns put fixed px children first and share the rest by weight (no size counts as weight 1),
// with `gap` plus a divider's width between children; `padding` (px or [vertical, horizontal])
// and a border's width inset the children; a stack shows its active child (else its first).
// Hidden nodes and a stack's other children get no box. Floating blocks are left out.
/** @param {{ layout: any, width: number, height: number }} params @returns {Record<string, import("./motion.js").Box>} */
export const getRegionBoxes = ({ layout, width, height }) => {
  /** @type {Record<string, import("./motion.js").Box>} */
  const boxes = {};
  placeNode({ node: layout, box: { x: 0, y: 0, width, height }, boxes });
  return boxes;
};
