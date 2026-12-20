// Pure, so tests/ can load it.
// The canvas part of the gh44-desk layout (05 §3.2, slice 3.1): the conductor (io/canvas.js) builds
// the `#canvas` subtree from Desk state and writes it with layout.set only when its shape key
// changes (spike 0.1 change 12). The stage shows its member through {agent:"focused"}, so a member
// change is an agent.focus, never a rewrite: the tree does not depend on the stage member.
//
// Shapes (round 6: no stage card and no tiles; the team is the tab's own panes):
// - empty: no tab. The empty desk shows; the stage body stays in the tree, hidden, because
//   agent.focus does not stick while it is gone (06 change 37).
// - stage and focus: the stage body's term block is Herdr's tab block, every pane framed with its
//   own Desk header (`pane.header`, part panehead), the lead on top and its children in one row of
//   equal widths under it (omnia-row arranges the tab, io/arrange.js). No card around them, and no
//   head above them. Focus zooms the stage member's pane (io/zoom.js).
// - a card (the clean view, a diff, a paneless agent's or shell's terminal): the canvas is one
//   island, the stage head (part stagehead) over the stage body.
// - shell (slice 3.6): a plain terminal's tab. With a pane it is the tab block as above; paneless,
//   the terminal in the term block, as a card. Demo terminals are the comp's ids, so demo mode draws
//   the comp's shell output there (part shell).
// - grid (slice 3.2): one island per member in tree order, 2 columns with the right island open and
//   3 closed (desk.css auto-fit minmax(360px, 1fr) at 1440), rows of equal height, 8px apart. Each
//   island is its own head (part gridhead) over a stack of the member's terminal and clean view.
//   With a diff on the stage, the stage island (showing the diff) is the first cell. The focused
//   member's island has the focus line, so a focus change in Grid is a rewrite (about 30 ms).
import { getTokens, SIZE } from "./tokens.js";
import { getTeam } from "./team.js";
import { TAB_LAYOUTS, DEFAULT_LAYOUT } from "./tabs.js";

const CANVAS_ID = "canvas";
export const NODE = {
  canvas: CANVAS_ID,
  // Grid only: the card that holds a diff as the grid's first cell (hidden without one).
  stageIsland: "stage-isl",
  stageHead: "stagehead",
  stageBody: "stage-body",
  term: "term",
  // A paneless agent's block or a paneless shell's terminal: never in "term", whose content the
  // Pane gaps option patches as a tab block (content.pane), or every write fails.
  solo: "solo",
  clean: "clean",
  diff: "diff",
  empty: "empty",
  right: "right",
};
const STAGE_BODY_CHILDREN = [NODE.term, NODE.clean, NODE.diff];
const TERM_CHILDREN = [NODE.term, NODE.solo];

const MOD = "gh44-desk";
// Herdr's theme names for what a layout file cannot blend (06 change 20): the keyboard-focus line.
const FOCUS_THEME_COLOR = "ansi5";
// Grid columns (desk.css .canvas[data-layout="grid"]: 360px minimum, so 2 beside the right island
// and 3 without it in the comp's 1440px window).
const GRID_COLUMNS_RIGHT_OPEN = 2;
const GRID_COLUMNS_RIGHT_CLOSED = 3;
// A grid island's node ids: grid-<address>, its head, its stack and the stack's two children.
export const GRID_PREFIX = "grid-";

/**
 * @typedef {{ id: string, kind: string, root?: string, term?: string, focus?: string | null, layout?: string, diff?: unknown }} CanvasTab
 * @typedef {{ shape: "empty" | "stage" | "focus" | "grid" | "shell", columns: number }} CanvasShape
 * @typedef {{ id: string, lead?: string | null }} CanvasMember
 */

// Grid columns: fewer beside the right island.
/** @param {{ isRightOpen: boolean }} params */
export const getGridColumns = ({ isRightOpen }) => (isRightOpen ? GRID_COLUMNS_RIGHT_OPEN : GRID_COLUMNS_RIGHT_CLOSED);

// The member on the stage: the tab's focus while it is in the team, else the lead (desk.js
// renderCanvas resets a lost focus to the root).
/** @param {{ tab: CanvasTab, team: { id: string }[] }} params @returns {string} */
export const getStageFocus = ({ tab, team }) => {
  const focus = tab.focus ?? tab.root ?? "";
  return team.some((m) => m.id === focus) ? focus : tab.root ?? "";
};

// What the canvas shows. team: the shown tab's members (any order).
/** @param {{ tab: CanvasTab | null, team: { id: string }[], isRightOpen: boolean }} params @returns {CanvasShape} */
export const getCanvasShape = ({ tab, team, isRightOpen }) => {
  if (tab?.kind === "shell" && tab.term) return { shape: "shell", columns: 0 };
  if (!tab || tab.kind !== "team" || team.length === 0) return { shape: "empty", columns: 0 };
  const layout = tab.layout ?? "stage";
  switch (layout) {
    case "focus":
      return { shape: "focus", columns: 0 };
    case "grid":
      return { shape: "grid", columns: getGridColumns({ isRightOpen }) };
    case "stage":
      return { shape: "stage", columns: 0 };
    default:
      throw new Error(`unknown tab layout: ${layout}`);
  }
};

// The stage's term block (round 4, native parity): Herdr's own tab block, so the stage is the stock
// terminal: real panes that split, zoom, close, swap and take the pane menu (right-click), each
// framed as in Herdr's flat main layout (1px lines between panes, the keyboard's pane lined in
// lavender, the others veiled). agent.focus and pane.focus pick the tab it shows.
// Round 6: every pane has its own Desk header (part panehead, the mod picks it from the header's
// { pane } props), as gh44-omnia's panes do: lead, children and splits alike. The frame's border and
// focus line come from the layout's Pane gaps option (gh44-desk.json `options.pane_gaps.set`, one of
// its choices is always selected), not from here, and the header's content names no part: either
// would put Stage and Focus over the 16 levels a `run` argument may nest (R5-P3), and every write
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

// The stage body: the stack of terminal, clean view and diff (C1). termContent: what the stage's
// terminal shows, Herdr's tab block (every pane with its own head) in "term", else a paneless
// agent's block or a paneless shell tab's terminal in "solo" (an empty part there otherwise).
/** @param {{ isHidden: boolean, stageBody: string, termContent: Record<string, unknown> }} params */
const stageBodyNode = ({ isHidden, stageBody, termContent }) => {
  const isTab = termContent.tab === TAB_CONTENT.tab;
  return {
  id: NODE.stageBody,
  type: "stack",
  size: { weight: 1 },
  hidden: isHidden,
  active: stageBody === NODE.term && !isTab ? NODE.solo : stageBody,
  children: [
    { id: NODE.term, type: "block", background: STAGE_TERM_BACKGROUND, content: TAB_CONTENT },
    { id: NODE.solo, type: "block", background: STAGE_TERM_BACKGROUND, content: isTab ? modContent({ part: "empty" }) : termContent },
    { id: NODE.clean, type: "block", content: modContent({ part: "clean" }) },
    { id: NODE.diff, type: "block", content: modContent({ part: "diff" }) },
  ],
  };
};

// The stage body's terminal child: the tab block, or a paneless agent's or shell's block.
/** @param {any} body */
const stageTermNode = (body) => {
  const active = body?.active ?? NODE.term;
  return findNode(body, TERM_CHILDREN.includes(active) ? active : NODE.term);
};

// A card's line: the comp's focus line (lavender 55% over border) in this appearance's hex; isHl (a
// plan owner or change author hovered in the right island is the stage member, desk.js .isl.hl)
// turns it lavender. The width stays 1px, so the terminal keeps its size.
/** @param {{ appearance: string, isHl: boolean }} params */
const cardLook = ({ appearance, isHl }) => ({
  radius: SIZE.islandRadius,
  border: { width: 1, color: isHl ? getTokens({ appearance }).color.focus : getTokens({ appearance }).color.focusLine },
  focus: { border: { width: 1, color: FOCUS_THEME_COLOR } },
});

/** @param {{ isHidden: boolean }} params */
const stageHeadNode = ({ isHidden }) => ({ id: NODE.stageHead, type: "block", size: { px: SIZE.headH }, hidden: isHidden, content: modContent({ part: "stagehead" }) });

// Grid's stage card: the head over the stage body, the grid's first cell while it holds a diff,
// else hidden (06 change 37).
/** @param {{ isHidden: boolean, stageBody: string, appearance: string }} params */
const stageCard = ({ isHidden, stageBody, appearance }) => ({
  id: NODE.stageIsland,
  type: "column",
  size: { weight: 1 },
  hidden: isHidden,
  ...cardLook({ appearance, isHl: false }),
  children: [stageHeadNode({ isHidden: false }), stageBodyNode({ isHidden: false, stageBody, termContent: TAB_CONTENT })],
});

// Is the stage a card (its head over one view) rather than the tab's own panes, each with its head?
// A card: the clean view, a diff, or a term block that is not the tab block (a paneless agent or
// shell, the demo shell part).
/** @param {{ stageBody: string, termContent: Record<string, unknown> }} params */
const isStageCard = ({ stageBody, termContent }) => stageBody !== NODE.term || termContent.tab !== TAB_CONTENT.tab;

/** @param {{ isHidden: boolean }} params */
const emptyBlock = ({ isHidden }) => ({
  id: NODE.empty,
  type: "block",
  size: { weight: 1 },
  hidden: isHidden,
  content: modContent({ part: "empty" }),
});

/** @param {string} member */
export const getGridIslandId = (member) => `${GRID_PREFIX}${member}`;
/** @param {string} member */
const getGridStackId = (member) => `${GRID_PREFIX}${member}-body`;

// A shell tab's terminal on the stage: its tab when it has a pane (pane.focus picks it), a paneless
// terminal's own block, or in demo mode the comp's output (the demo ids can match real terminals,
// 06 change 30).
/** @param {{ term: string, isDemo: boolean, isStageInTab: boolean }} params */
const shellContent = ({ term, isDemo, isStageInTab }) => {
  if (isDemo) return modContent({ part: "shell", extra: { term } });
  return isStageInTab ? TAB_CONTENT : { terminal: term };
};

// A member's terminal in a grid island. Demo members are the comp's ids, which can match real
// terminals (06 change 30), so in demo mode a look-alike part draws the comp's session instead.
/** @param {{ member: string, isDemo: boolean }} params */
const gridTermContent = ({ member, isDemo }) => (isDemo ? modContent({ part: "term", extra: { member } }) : { terminal: member });

// One grid island (desk.js island): the head, then the member's terminal or clean view. Its line
// is the focus line when it holds the tab's focus, else the island line (06 change 51); lavender
// while its member is the hovered owner (isHl, desk.js .isl.hl).
/** @param {{ member: string, isFocus: boolean, mode: string, appearance: string, isDemo: boolean, isHl?: boolean }} params */
const gridIsland = ({ member, isFocus, mode, appearance, isDemo, isHl = false }) => {
  const id = getGridIslandId(member);
  const { color } = getTokens({ appearance });
  return {
    id,
    type: "column",
    size: { weight: 1 },
    resizable: false,
    radius: SIZE.islandRadius,
    border: { width: 1, color: isHl ? color.focus : isFocus ? color.focusLine : color.islandBorder },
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
 * @param {{ tab: CanvasTab, team: CanvasMember[], columns: number, modes: Record<string, string>, appearance: string, isDemo: boolean, stage: any, hl: string | null }} params
 */
const gridRows = ({ tab, team, columns, modes, appearance, isDemo, stage, hl }) => {
  const order = getTeamOrder({ team, root: tab.root ?? "" });
  const focus = order.includes(tab.focus ?? "") ? tab.focus : tab.root;
  const islands = order.map((member) => gridIsland({ member, isFocus: !tab.diff && member === focus, mode: modes[member] ?? NODE.term, appearance, isDemo, isHl: member === hl }));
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
// conductor passes the current one; layout.select changes it without a rewrite while the canvas
// stays a card or stays the tab's panes). modes: Terminal or Clean per member (omnia.desk.modes),
// for the grid islands' stacks. isDemo: grid islands draw the comp's sessions instead of
// terminals. hl: the member a hovered owner in the right island names (omnia.desk.hl); its card's
// or island's line turns lavender.
/**
 * @param {{ tab: CanvasTab | null, team: CanvasMember[], isRightOpen: boolean, appearance?: string, stageBody?: string, modes?: Record<string, string> | null, isDemo?: boolean, hl?: string | null, isStageInTab?: boolean }} params
 */
export const getCanvasTree = ({ tab, team, isRightOpen, appearance = "dark", stageBody = NODE.term, modes = null, isDemo = false, hl = null, isStageInTab = true }) => {
  const { shape, columns } = getCanvasShape({ tab, team, isRightOpen });
  const body = STAGE_BODY_CHILDREN.includes(stageBody) ? stageBody : NODE.term;
  if (shape === "grid" && tab) {
    // The stage card shows only to hold a diff; hidden, it stays in the tree (06 change 37).
    const hasDiff = Boolean(tab.diff);
    const stage = stageCard({ isHidden: !hasDiff, stageBody: body, appearance });
    return {
      id: NODE.canvas,
      type: "column",
      size: { weight: 1 },
      gap: SIZE.gap,
      resizable: false,
      children: [
        ...gridRows({ tab, team, columns, modes: modes ?? {}, appearance, isDemo, stage, hl }),
        ...(hasDiff ? [] : [stage]),
        emptyBlock({ isHidden: true }),
      ],
    };
  }
  const isShell = shape === "shell" && Boolean(tab?.term);
  const termContent = isShell
    ? shellContent({ term: tab?.term ?? "", isDemo, isStageInTab })
    : isStageInTab ? TAB_CONTENT : AGENT_CONTENT;
  const stageAt = isShell ? NODE.term : body;
  const isEmpty = shape === "empty";
  const isCard = !isEmpty && isStageCard({ stageBody: stageAt, termContent });
  return {
    id: NODE.canvas,
    type: "column",
    size: { weight: 1 },
    ...(isCard ? cardLook({ appearance, isHl: isStageHl({ tab, team, hl }) }) : {}),
    children: [
      stageHeadNode({ isHidden: !isCard }),
      stageBodyNode({ isHidden: isEmpty, stageBody: stageAt, termContent }),
      emptyBlock({ isHidden: !isEmpty }),
    ],
  };
};

// Does the stage follow the window's focus (its tab block, or a paneless agent's block)? Not while
// the stage body is hidden (no tab), or its Grid card is (no diff), or it holds a paneless shell's
// terminal: the conductor puts the stage member back when this turns true (06 change 37).
/** @param {any} canvas */
export const isAgentOnStage = (canvas) => {
  const card = findNode(canvas, NODE.stageIsland);
  if (card?.hidden === true) return false;
  const body = findNode(canvas, NODE.stageBody);
  if (!body || body.hidden === true) return false;
  const content = stageTermNode(body)?.content;
  // A shell tab's tab block counts too: its refocus finds no team member and sends nothing.
  return content?.agent === AGENT_CONTENT.agent || content?.tab === TAB_CONTENT.tab;
};

// The stage's agent block is drawn: on the stage (above) and the stage body showing the terminal,
// not the clean view or a diff (slice 4.1). A stage body read back without `active` shows its
// first child, the terminal. While it is not drawn the window reports a fallback agent (06 change 103).
/** @param {any} canvas @returns {boolean} */
export const isAgentDrawn = (canvas) => isAgentOnStage(canvas)
  && TERM_CHILDREN.includes(findNode(canvas, NODE.stageBody)?.active ?? NODE.term);

// The live terminal a shell tab shows on the stage, else null (demo shells draw a part).
/** @param {any} canvas @returns {string | null} */
export const getStageTerminal = (canvas) => {
  const body = findNode(canvas, NODE.stageBody);
  if (!body || body.hidden === true || findNode(canvas, NODE.stageIsland)?.hidden === true) return null;
  const terminal = stageTermNode(body)?.content?.terminal;
  return typeof terminal === "string" ? terminal : null;
};

// Is the hovered owner the member the stage card shows? Not with a diff on it (the diff card
// names no member) or with no tab.
/** @param {{ tab: CanvasTab | null, team: { id: string }[], hl: string | null }} params */
const isStageHl = ({ tab, team, hl }) => Boolean(hl && tab && tab.kind === "team" && !tab.diff && getStageFocus({ tab, team }) === hl);

// Every stack the conductor selects without a rewrite: the stage body, and in Grid each island's
// terminal or clean view (layout.select {stack, child}).
/** @param {{ canvas: any, stageBody: string, modes?: Record<string, string> | null }} params @returns {{ stack: string, child: string }[]} */
export const getStackSelections = ({ canvas, stageBody, modes = null }) => {
  /** @type {{ stack: string, child: string }[]} */
  const active = findNode(canvas, NODE.stageBody)?.active;
  const body = STAGE_BODY_CHILDREN.includes(stageBody) ? stageBody : NODE.term;
  const out = [{ stack: NODE.stageBody, child: body === NODE.term && active === NODE.solo ? NODE.solo : body }];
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
  /** @param {any} node @param {import("./motion.js").Box} box */
  const place = (node, box) => {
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
      place(children.find((c) => c.id === node.active) ?? children[0], inner);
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
      place(child, isRow
        ? { x: at, y: inner.y, width: size, height: inner.height }
        : { x: inner.x, y: at, width: inner.width, height: size });
      at += size + spacing;
    }
  };
  place(layout, { x: 0, y: 0, width, height });
  return boxes;
};
