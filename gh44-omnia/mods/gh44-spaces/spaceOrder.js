// Dragging a space onto another reorders it, inside its machine's block only (space.move keeps
// spaces there), and as the list's tree shows it: a checkout among the checkouts, a worktree among
// its checkout's worktrees. A drop is one space.move of the dragged space (Herdr keeps only the
// newest of simultaneous layout edits); syncOrder then brings a checkout's worktrees after it.
// Pure, so tests/ can load it without Herdr.

// parent: the checkout a worktree space sits under in the list; null or missing: a top-level row.
/** @typedef {{ id: string, machine: string | null, parent?: string | null }} OrderedSpace */
/** @typedef {{ id: string, edge: "top" | "bottom" }} SpaceDropLine */
// What a drag of one space over another's row does: its one space.move (index: from 1) and the row
// edge its drop line shows on, or why it can't go there. The row's line, the pointer and the
// release all go by this.
/**
 * @typedef {{ status: "move", id: string, index: number, line: SpaceDropLine }
 *   | { status: "refused", reason: "same" | "unknown" | "otherMachine" | "otherLevel" }} SpaceDrop
 */

// How far the pointer moves (px) before a press becomes a drag: a smaller move stays a click.
export const DRAG_THRESHOLD = 4;

/** @param {OrderedSpace} s */
const parentOf = (s) => s.parent ?? null;

// A space and, for a checkout, the worktrees under it, in list order.
/** @param {{ spaces: OrderedSpace[], id: string }} params */
const getBlock = ({ spaces, id }) => spaces.filter((s) => s.id === id || parentOf(s) === id).map((s) => s.id);

// It can't go onto itself, into another machine's block, or to another level of the tree (a
// checkout onto a worktree, a worktree out of its siblings). Moving down, it lands after the
// target's worktrees and the line shows below them; moving up, above the target.
/** @param {{ spaces: OrderedSpace[], from: string, to: string }} params @returns {SpaceDrop} */
export const getSpaceDrop = ({ spaces, from, to }) => {
  const fromIndex = spaces.findIndex((s) => s.id === from);
  const toIndex = spaces.findIndex((s) => s.id === to);
  if (fromIndex === -1 || toIndex === -1) return { status: "refused", reason: "unknown" };
  if (fromIndex === toIndex) return { status: "refused", reason: "same" };
  const [source, target] = [spaces[fromIndex], spaces[toIndex]];
  if ((source.machine ?? null) !== (target.machine ?? null)) return { status: "refused", reason: "otherMachine" };
  if (parentOf(source) !== parentOf(target)) return { status: "refused", reason: "otherLevel" };
  const rest = spaces.map((s) => s.id).filter((id) => id !== from);
  const isDown = fromIndex < toIndex;
  const lineId = isDown ? getBlock({ spaces, id: to }).at(-1) ?? to : to;
  const index = isDown ? rest.indexOf(lineId) + 2 : rest.indexOf(to) + 1;
  return { status: "move", id: from, index, line: { id: lineId, edge: isDown ? "bottom" : "top" } };
};

/** @param {{ from: { x: number, y: number }, to: { x: number, y: number }, zoom: number }} params */
export const isPastDragThreshold = ({ from, to, zoom }) => Math.hypot(to.x - from.x, to.y - from.y) >= DRAG_THRESHOLD * zoom;

// The left button's release: a press that never became a drag is a click, which selects its space;
// a drag over a row it can go to (getSpaceDrop, on the spaces as they are now) moves there;
// anything else does nothing.
/**
 * @param {{ spaces: OrderedSpace[], from: string, over: string | null, isDragging: boolean }} params
 * @returns {{ status: "select", id: string } | { status: "move", id: string, index: number } | { status: "none" }}
 */
export const getSpaceRelease = ({ spaces, from, over, isDragging }) => {
  if (!isDragging) return { status: "select", id: from };
  const drop = over === null ? null : getSpaceDrop({ spaces, from, to: over });
  return drop?.status === "move" ? { status: "move", id: drop.id, index: drop.index } : { status: "none" };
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

// The main checkout folder of each linked worktree whose repo has no main checkout open as a space,
// so Spaces can open it. `repo` is where()'s git key: [machine, git common dir]. Bare repos have no
// .git folder to name a checkout, so they are skipped.
/** @param {{ spaces: { machine: string | null, repo: string | null, linked: boolean }[] }} params @returns {{ key: string, folder: string, machine: string | null }[]} */
export const getMissingMains = ({ spaces }) => {
  const withMain = new Set(spaces.filter((s) => s.repo && !s.linked).map((s) => s.repo));
  /** @type {Map<string, { key: string, folder: string, machine: string | null }>} */
  const missing = new Map();
  for (const s of spaces) {
    if (!s.repo || !s.linked || withMain.has(s.repo) || missing.has(s.repo)) continue;
    const common = JSON.parse(s.repo)[1];
    if (!common.endsWith("/.git")) continue;
    missing.set(s.repo, { key: s.repo, folder: common.slice(0, -"/.git".length), machine: s.machine });
  }
  return [...missing.values()];
};

// A gone space's repo when git never answered for it: Herdr puts a worktree at
// <worktrees folder>/<repo name>/<folder>, so its parent folder names its checkout's repo.
/** @param {{ path: string, machine: string | null, mains: { machine: string | null, name: string, repo: string }[] }} params @returns {string | null} */
export const getGoneRepo = ({ path, machine, mains }) => {
  const parent = path.replace(/\/+$/, "").split("/").slice(-2, -1)[0];
  if (!parent) return null;
  return mains.find((m) => m.machine === machine && m.name === parent)?.repo ?? null;
};
