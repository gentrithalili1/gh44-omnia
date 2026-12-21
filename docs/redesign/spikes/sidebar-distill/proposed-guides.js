// Proposed copy of desk/model/treeGuides.js. Three numbers differ: plainIcon 10 to 16, flatIcon 20 to 16, sectionDot 8 to 14.
// Round 5 item 5: the sidebar's tree lines as original Omnia draws them (gh44-agents kids(),
// r5-tree-original-omnia.png). A parent's children hang off one line that drops from the middle of
// the parent's icon; each child branches off it with a rounded elbow that ends just before the
// child's chevron spot, and the line stops at the last child. A row's box
// (its hover and current fill) starts right of the line it hangs on, so no fill ever covers a line.
// Every level does it: machine > space > worktree, space > lead > child > grandchild, section >
// subsection > team. The rows stay one flat list (the keyboard tree and scroll_to_item need one
// child per row), so each row carries the pieces of line that cross it: rails (an ancestor's line
// running on past it), its elbow, and its stub (its own line, from under its icon to its bottom).

// px at zoom 1, from a row's left edge: gh44-omnia's tree grid (gh44-agents kids(), subRow()), the
// same at every level. A chevron (a twisty, or a head's) starts `mark` into its box and its icon
// `chevronSlot` further. A row with no chevron starts its icon half a slot in, centred over a
// sibling's chevron and icon; an agent's sub agent starts its icon where a chevron would (gh44-omnia's
// subRow). A parent's children hang off a line from its icon's middle, their box starts `boxGap`
// right of it, and every elbow ends `elbowGap` before the chevron's spot: the same width on every row.
export const TREE_GRID = {
  mark: 4,
  chevronSlot: 12,
  slotIcon: 16,
  plainIcon: 16,
  subIcon: 4,
  // A row with no guide line (search, Pinned): its icon keeps desk.css .row's 20px.
  flatIcon: 16,
  glyph: 14,
  headMark: 16,
  headMarkSize: 14,
  sectionDot: 14,
  boxGap: 8,
  elbowGap: 5,
  // The middle of a row's first line (its icon's), from the row's top: 28px rows, 4px padding.
  midY: 14,
  // A parent's stub starts this far under its icon.
  stubGap: 2,
  // Rows under a head with no mark (Pinned, Recently closed) keep the 18px indent.
  indent: 18,
};

/**
 * @typedef {{ x: number, toX: number, isLast: boolean }} TreeElbow
 * @typedef {{ x: number, fromY: number }} TreeStub
 * inset: where the row's box starts. iconPad: where its icon sits in the box. rails: x of each
 * ancestor line running past it.
 * @typedef {{ inset: number, iconPad: number, rails: number[], elbow: TreeElbow | null, stub: TreeStub | null }} TreeGuide
 * hasTile: a stateGroup head with a mark (By status, Unsorted), so its rows hang on its line.
 * @typedef {{ kind: string, depth: number, key: string, nest?: number, hasTwisty?: boolean, hasTile?: boolean }} GuideRow
 */

const HEAD_KINDS = ["machine", "group", "stateGroup"];
// Rows whose children hang on its line: the ones with an icon or mark to drop it from. A closed
// lead's closed agents hang off it as a live lead's do (round 9).
const GUIDE_KINDS = ["machine", "group", "viewSection", "space", "agent", "closed"];
// A state group draws its line only with a mark to drop it from: By status's and Unsorted's square
// (gh44-agents statusMark, sectionMark), not Pinned's bare head.
/** @param {GuideRow} r */
const isGuideRow = (r) => (r.kind === "stateGroup" ? Boolean(r.hasTile) : GUIDE_KINDS.includes(r.kind));
// Rows whose sub agents start their icon where a chevron would.
const AGENT_KINDS = ["agent", "closed"];

// Its level in the tree: a section resets the tree; heads start it; a worktree sits under its
// space; a worktree's space group under its checkout's (depth 1); a team member under its lead, one
// level per generation.
/** @param {GuideRow} r */
const levelOf = (r) => {
  switch (r.kind) {
    case "section": return -1;
    case "machine":
    case "stateGroup":
      return 0;
    case "group": return r.depth;
    case "worktree": return 2;
    case "agent":
    case "closed":
      return r.depth + (r.nest ?? 0);
    default: return r.depth;
  }
};

// A row that starts with a chevron: a twisty, or a head's (its mark sits about where a slot row's icon does).
/** @param {GuideRow} r */
const hasChevron = (r) => Boolean(r.hasTwisty) || HEAD_KINDS.includes(r.kind) || r.kind === "viewSection";

// The middle of a row's mark, from the row's left edge.
/** @param {{ r: GuideRow, inset: number, iconPad: number }} params */
const markMidOf = ({ r, inset, iconPad }) => {
  if (HEAD_KINDS.includes(r.kind)) return inset + TREE_GRID.headMark + TREE_GRID.headMarkSize / 2;
  if (r.kind === "viewSection") return inset + TREE_GRID.headMark + TREE_GRID.sectionDot / 2;
  return inset + iconPad + TREE_GRID.glyph / 2;
};

// The mark's half height, for where a stub starts under it.
/** @param {GuideRow} r */
const markHalfOf = (r) => (r.kind === "viewSection" ? TREE_GRID.sectionDot / 2 : TREE_GRID.glyph / 2);

// Each row with its tree guide. Rows of a search, or a flat list under a head with no mark, keep
// the 18px indent and draw no lines.
/** @template {GuideRow} R @param {R[]} rows @returns {(R & { guide: TreeGuide })[]} */
export const withTreeGuides = (rows) => {
  const levels = rows.map(levelOf);
  // Backward: whether a sibling follows (the same level, before any row of a lower level), and
  // whether a child follows right under it.
  const hasNext = rows.map(() => false);
  /** @type {boolean[]} */
  let seen = [];
  for (let i = rows.length - 1; i >= 0; i -= 1) {
    const level = levels[i];
    if (level < 0) {
      seen = [];
      continue;
    }
    hasNext[i] = Boolean(seen[level]) && rows[i].kind !== "empty";
    seen = seen.slice(0, level + 1);
    if (rows[i].kind !== "empty") seen[level] = true;
  }
  // The parent of each row: the nearest row above one level up (none across a section).
  /** @type {number[]} */
  const parentOf = rows.map(() => -1);
  /** @type {number[]} */
  let chain = [];
  rows.forEach((_r, i) => {
    const level = levels[i];
    if (level < 0) {
      chain = [];
      return;
    }
    parentOf[i] = level > 0 && chain[level - 1] !== undefined ? chain[level - 1] : -1;
    chain = chain.slice(0, level);
    chain[level] = i;
  });
  const isGuided = (/** @type {number} */ p) => p >= 0 && isGuideRow(rows[p]);
  // Where a guided row's icon starts: after its own chevron, else half a slot in (a sub agent of an
  // agent: at the chevron's spot). Per row, as gh44-omnia: a sibling's chevron never moves it.
  /** @param {{ r: GuideRow, p: number }} params */
  const iconPadOf = ({ r, p }) => {
    if (hasChevron(r)) return TREE_GRID.slotIcon;
    return AGENT_KINDS.includes(rows[p].kind) ? TREE_GRID.subIcon : TREE_GRID.plainIcon;
  };

  /** @type {TreeGuide[]} */
  const guides = [];
  // Per level, the x of a line that runs on past the rows under it (null: none).
  /** @type {(number | null)[]} */
  let open = [];
  rows.forEach((r, i) => {
    const level = levels[i];
    const p = parentOf[i];
    if (level < 0) {
      open = [];
      guides.push({ inset: 0, iconPad: TREE_GRID.flatIcon, rails: [], elbow: null, stub: null });
      return;
    }
    const isUnder = isGuided(p);
    const pg = isUnder ? guides[p] : null;
    const lineX = pg ? markMidOf({ r: rows[p], inset: pg.inset, iconPad: pg.iconPad }) : null;
    const inset = lineX !== null ? lineX + TREE_GRID.boxGap : r.depth * TREE_GRID.indent;
    const iconPad = isUnder ? iconPadOf({ r, p }) : TREE_GRID.flatIcon;
    open = open.slice(0, Math.max(level - 1, 0));
    const rails = open.filter((x) => typeof x === "number");
    const hasElbow = lineX !== null && r.kind !== "empty";
    // Every elbow ends before the chevron's spot, chevron or not: one width on every row.
    const elbow = hasElbow ? { x: lineX, toX: inset + TREE_GRID.mark - TREE_GRID.elbowGap, isLast: !hasNext[i] } : null;
    if (level > 0) open[level - 1] = hasElbow && hasNext[i] ? lineX : null;
    const next = rows[i + 1];
    const hasChild = Boolean(next) && isGuideRow(r) && levels[i + 1] === level + 1 && next.kind !== "empty";
    const stub = hasChild ? { x: markMidOf({ r, inset, iconPad }), fromY: TREE_GRID.midY + markHalfOf(r) + TREE_GRID.stubGap } : null;
    guides.push({ inset, iconPad, rails, elbow, stub });
  });
  return rows.map((r, i) => ({ ...r, guide: guides[i] }));
};
