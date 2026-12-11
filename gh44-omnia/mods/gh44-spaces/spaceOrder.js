// Dragging a space onto another reorders it, inside its machine's block only (space.move keeps
// spaces there), and as the list's tree shows it: a checkout among the checkouts, taking its
// worktrees along; a worktree among its checkout's worktrees. So syncOrder never undoes a move.
// Pure, so tests/ can load it without Herdr.

// parent: the checkout a worktree space sits under in the list; null or missing: a top-level row.
/** @typedef {{ id: string, machine: string | null, parent?: string | null }} OrderedSpace */
// index: space.move's, from 1. Run in order.
/** @typedef {{ id: string, index: number }} SpaceMoveStep */
/** @typedef {{ status: "move", moves: SpaceMoveStep[] } | { status: "none" }} SpaceMove */
/** @typedef {{ id: string, edge: "top" | "bottom" }} SpaceDropLine */

// How far the pointer moves (px) before a press becomes a drag: a smaller move stays a click.
export const DRAG_THRESHOLD = 4;

/** @param {OrderedSpace} s */
const parentOf = (s) => s.parent ?? null;

// A space and, for a checkout, the worktrees under it, in list order.
/** @param {{ spaces: OrderedSpace[], id: string }} params */
const getBlock = ({ spaces, id }) => spaces.filter((s) => s.id === id || parentOf(s) === id).map((s) => s.id);

// The list after the drop and the row whose edge shows it; null where it can't go: itself, another
// machine, or another level of the tree (a checkout onto a worktree, a worktree out of its siblings).
/** @param {{ spaces: OrderedSpace[], from: string, to: string }} params */
const getDrop = ({ spaces, from, to }) => {
  const fromIndex = spaces.findIndex((s) => s.id === from);
  const toIndex = spaces.findIndex((s) => s.id === to);
  if (fromIndex === -1 || toIndex === -1 || fromIndex === toIndex) return null;
  const [source, target] = [spaces[fromIndex], spaces[toIndex]];
  if ((source.machine ?? null) !== (target.machine ?? null) || parentOf(source) !== parentOf(target)) return null;
  const block = getBlock({ spaces, id: from });
  const rest = spaces.map((s) => s.id).filter((id) => !block.includes(id));
  const isDown = fromIndex < toIndex;
  const lineId = isDown ? getBlock({ spaces, id: to }).at(-1) ?? to : to;
  const at = isDown ? rest.indexOf(lineId) + 1 : rest.indexOf(to);
  /** @type {SpaceDropLine} */
  const line = { id: lineId, edge: isDown ? "bottom" : "top" };
  return { ids: [...rest.slice(0, at), ...block, ...rest.slice(at)], line };
};

// The space.move steps that turn one order into another, each index counting the steps before it.
/** @param {{ current: string[], target: string[] }} params @returns {SpaceMoveStep[]} */
const getMoveSteps = ({ current, target }) => {
  const order = [...current];
  /** @type {SpaceMoveStep[]} */
  const moves = [];
  target.forEach((id, i) => {
    const at = order.indexOf(id);
    if (at === i) return;
    moves.push({ id, index: i + 1 });
    order.splice(i, 0, ...order.splice(at, 1));
  });
  return moves;
};

/** @param {{ spaces: OrderedSpace[], from: string, to: string }} params @returns {SpaceMove} */
export const getSpaceMove = ({ spaces, from, to }) => {
  const drop = getDrop({ spaces, from, to });
  const moves = drop ? getMoveSteps({ current: spaces.map((s) => s.id), target: drop.ids }) : [];
  return moves.length ? { status: "move", moves } : { status: "none" };
};

// Where the drop line goes: below the target (after its worktrees) moving down, above it moving up.
/** @param {{ spaces: OrderedSpace[], from: string, to: string }} params @returns {SpaceDropLine | null} */
export const getDropLine = ({ spaces, from, to }) => getDrop({ spaces, from, to })?.line ?? null;

/** @param {{ from: { x: number, y: number }, to: { x: number, y: number }, zoom: number }} params */
export const isPastDragThreshold = ({ from, to, zoom }) => Math.hypot(to.x - from.x, to.y - from.y) >= DRAG_THRESHOLD * zoom;

// The left button's release: a press that never became a drag is a click, which selects its space;
// a drag over a row it can go to moves there; anything else does nothing.
/**
 * @param {{ spaces: OrderedSpace[], from: string, over: string | null, isDragging: boolean }} params
 * @returns {{ status: "select", id: string } | SpaceMove}
 */
export const getSpaceRelease = ({ spaces, from, over, isDragging }) => {
  if (!isDragging) return { status: "select", id: from };
  return over === null ? { status: "none" } : getSpaceMove({ spaces, from, to: over });
};

// Each worktree space's main checkout space, for the agents list to nest it under: a linked
// worktree whose repo has a main checkout open as a space. The first such space wins.
/** @param {{ spaces: { id: string, repo: string | null, linked: boolean }[] }} params @returns {Record<string, string>} */
export const getWorktreeParents = ({ spaces }) => {
  /** @type {Map<string, string>} */
  const mainOf = new Map();
  for (const s of spaces) if (s.repo && !s.linked && !mainOf.has(s.repo)) mainOf.set(s.repo, s.id);
  return Object.fromEntries(spaces.filter((s) => s.repo && s.linked && mainOf.has(s.repo)).map((s) => [s.id, /** @type {string} */ (mainOf.get(s.repo ?? ""))]));
};

// A gone space's repo when git never answered for it: Herdr puts a worktree at
// <worktrees folder>/<repo name>/<folder>, so its parent folder names its checkout's repo.
/** @param {{ path: string, machine: string | null, mains: { machine: string | null, name: string, repo: string }[] }} params @returns {string | null} */
export const getGoneRepo = ({ path, machine, mains }) => {
  const parent = path.replace(/\/+$/, "").split("/").slice(-2, -1)[0];
  if (!parent) return null;
  return mains.find((m) => m.machine === machine && m.name === parent)?.repo ?? null;
};
