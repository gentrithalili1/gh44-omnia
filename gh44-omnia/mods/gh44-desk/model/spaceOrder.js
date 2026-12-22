// Pure, so tests/ can load it.
// The Merged sidebar's order inside a space: its teams, terminals and worktrees are one list a drag
// can put in any order. The order is Desk's own (store spaceOrder: { [space]: [row key] }), since a
// worktree is no terminal and takes no omnia.rank label. Until a drag, a space shows its natural
// order: teams, terminals, worktrees.

// A lead's row takes a dragged agent as its sub agent; along its block's top or bottom edge, this
// many px, the agent lands before or after it instead (gh44-agents dragDrop.js LEAD_TOP_EDGE).
export const LEAD_TOP_EDGE = 8;

/**
 * A row of that list names the space it is ordered in (slot); rows under it (a lead's agents, a
 * worktree's own rows) belong to its block.
 * @typedef {Record<string, string[]>} SpaceOrder
 * @typedef {{ key: string, kind: string, depth: number, slot?: string }} SlotRow
 * lineKey: the row the line shows on. order: the space's keys after the drop, null: nothing moves.
 * @typedef {{ space: string, edge: "top" | "bottom", overKey: string, lineKey: string, order: string[] | null }} SlotDrop
 */

/** @param {unknown} value @returns {SpaceOrder} */
export const readSpaceOrder = (value) => (value && typeof value === "object" && !Array.isArray(value)
  ? Object.fromEntries(Object.entries(value).filter(([, keys]) => Array.isArray(keys)))
  : {});

// Items in their saved order. One the order does not name (started since the drag) goes right after
// the item it naturally follows, so a new agent joins the agents and not the end of the list.
/** @template {{ key: string }} T @param {{ items: T[], saved?: string[] }} params @returns {T[]} */
export const sortBySaved = ({ items, saved = [] }) => {
  const byKey = new Map(items.map((item) => [item.key, item]));
  const out = [...new Set(saved)].flatMap((key) => byKey.get(key) ?? []);
  if (out.length === 0) return items;
  const placed = new Set(out.map((item) => item.key));
  items.forEach((item, i) => {
    if (placed.has(item.key)) return;
    out.splice(i === 0 ? 0 : out.indexOf(items[i - 1]) + 1, 0, item);
    placed.add(item.key);
  });
  return out;
};

// The row of a space's list that row `at` belongs to: itself, or the nearest above it. null when it
// is not in that space.
/** @param {{ rows: SlotRow[], at: number, space: string }} params */
const getHeadIndex = ({ rows, at, space }) => {
  for (let i = at; i >= 0; i -= 1) {
    if (rows[i].slot === space) return i;
    if (rows[i].depth === 0) return -1;
  }
  return -1;
};

// The last row of the block at `head`: up to the next row of its list, or of the next space.
/** @param {{ rows: SlotRow[], head: number }} params */
const getBlockEnd = ({ rows, head }) => {
  let end = head;
  while (rows[end + 1] && rows[end + 1].slot !== rows[head].slot && rows[end + 1].depth > 0) end += 1;
  return end;
};

/**
 * Where a drag of row `source` over row `over` lands in its space's list: before or after the block
 * under the pointer. null: not a place in that list, so the other drop rules decide.
 * leads: the keys of lead rows; an agent over one goes under it, except along its block's edges.
 * An agent or terminal never lands by a row inside a worktree: that is another space.
 * @param {{ rows: SlotRow[], source: string, over: string, spot?: { y: number, height: number } | null, leads?: ReadonlySet<string> }} params
 * @returns {SlotDrop | null}
 */
export const getSlotDrop = ({ rows, source, over, spot = null, leads = new Set() }) => {
  const from = rows.find((r) => r.key === source && r.slot);
  const at = rows.findIndex((r) => r.key === over);
  if (!from?.slot || at < 0) return null;
  const space = from.slot;
  const head = getHeadIndex({ rows, at, space });
  if (head < 0 || rows[head].key === source) return null;
  if (rows[head].kind === "group" && head !== at && from.kind !== "group") return null;
  const end = getBlockEnd({ rows, head });
  const isTopHalf = head === at && spot !== null && spot.y < spot.height / 2;
  if (from.kind === "agent" && leads.has(rows[head].key)) {
    const isTopEdge = head === at && spot !== null && spot.y < LEAD_TOP_EDGE;
    const isBottomEdge = end === at && spot !== null && spot.y > spot.height - LEAD_TOP_EDGE;
    if (!isTopEdge && !isBottomEdge) return null;
  }
  const keys = rows.flatMap((r) => (r.slot === space ? [r.key] : []));
  const rest = keys.filter((key) => key !== source);
  rest.splice(rest.indexOf(rows[head].key) + (isTopHalf ? 0 : 1), 0, source);
  return {
    space, edge: isTopHalf ? "top" : "bottom", overKey: rows[head].key, lineKey: rows[isTopHalf ? head : end].key,
    order: rest.every((key, i) => key === keys[i]) ? null : rest,
  };
};
