// Pure, so tests/ can load it.
// Clean is gone (2026-12): a pane left showing an agent's clean view (a slot: a gh44-desk block
// standing for the agent's terminal, from Desk's Clean or omnia-row --slots) shows its terminal
// again. One write of hc core's herdr-app document per slot: the slot becomes the terminal's block
// at the same place and size, under Herdr's adopted id, and the terminal gets its tab's labels and
// keep back (Clean took them away). A slot whose agent ended, or whose terminal has a pane
// already, goes, the split it sat in folding as Herdr folds it.

const SLOT_MOD = "gh44-desk";
const SLOT_PREFIX = "omnia-slot:";
const ADOPT_PREFIX = "adopt:p:";

/** @typedef {{ method: string, params: Record<string, unknown> }} CoreCall */
/** @typedef {{ value: any, after: CoreCall[] }} SlotRestoreWrite */

/** @param {unknown} node @returns {node is Record<string, any>} */
const isNode = (node) => typeof node === "object" && node !== null && !Array.isArray(node);

// The terminal a slot block stands for, or null for any other node.
/** @param {unknown} node @returns {string | null} */
export const getSlotTerminal = (node) => {
  if (!isNode(node) || node.type !== "block" || node.content?.terminal != null || node.content?.mod !== SLOT_MOD) return null;
  if (node.content?.props?.slot === true && typeof node.content.props.member === "string") return node.content.props.member;
  const id = typeof node.id === "string" ? node.id : "";
  const prefix = [SLOT_PREFIX, ADOPT_PREFIX].find((p) => id.startsWith(p));
  return prefix ? id.slice(prefix.length) || null : null;
};

// Every block of a tree, the root first.
/** @param {unknown} node @returns {Record<string, any>[]} */
const getBlocks = (node) => {
  if (Array.isArray(node)) return node.flatMap(getBlocks);
  if (!isNode(node)) return [];
  const own = node.type === "block" ? [node] : [];
  return own.concat(Object.values(node).flatMap(getBlocks));
};

/** @param {any} value @returns {{ space: string, tab: string, block: Record<string, any> }[]} */
const getTabBlocks = (value) => (value?.spaces ?? []).flatMap((/** @type {any} */ space) => (space?.tabs ?? [])
  .flatMap((/** @type {any} */ tab) => getBlocks(tab?.root).map((block) => ({ space: space.id, tab: tab.id, block }))));

// The tree with the node `target` replaced by `next`.
/** @param {{ node: any, target: any, next: any }} params @returns {any} */
const replaceNode = ({ node, target, next }) => {
  if (node === target) return next;
  if (Array.isArray(node)) return node.map((n) => replaceNode({ node: n, target, next }));
  if (!isNode(node)) return node;
  return Object.fromEntries(Object.entries(node).map(([k, v]) => [k, replaceNode({ node: v, target, next })]));
};

// The tree without the node `target`: a split left with one child folds into it (the child takes
// its size), an empty one goes; the root keeps its split.
/** @param {{ node: any, target: any, isRoot: boolean }} params @returns {any} */
const dropNode = ({ node, target, isRoot }) => {
  if (node === target) return null;
  if (!isNode(node) || !Array.isArray(node.children)) return node;
  const kept = node.children.map((/** @type {any} */ child) => dropNode({ node: child, target, isRoot: false })).filter((/** @type {any} */ child) => child !== null);
  if (kept.length === 0 && !isRoot) return null;
  if (kept.length === 1 && !isRoot) {
    const { size: _size, ...child } = kept[0];
    return node.size == null ? child : { ...child, size: node.size };
  }
  return { ...node, children: kept };
};

/** @param {{ value: any, change: (root: any) => any }} params */
const withRoots = ({ value, change }) => ({
  ...value,
  spaces: (value.spaces ?? []).map((/** @type {any} */ space) => ({ ...space, tabs: (space.tabs ?? []).map((/** @type {any} */ tab) => ({ ...tab, root: change(tab.root) })) })),
});

// A block's size, border and radius, carried to what takes its place.
/** @param {Record<string, any>} node */
const getPlace = (node) => ({
  ...(node.size == null ? {} : { size: node.size }), ...(node.border == null ? {} : { border: node.border }), ...(node.radius == null ? {} : { radius: node.radius }),
});

/**
 * The write that restores the document's first slot, or null when it has none. live: the addresses
 * of the terminals that still run.
 * @param {{ value: any, live: ReadonlySet<string> }} params
 * @returns {SlotRestoreWrite | null}
 */
export const getSlotRestoreWrite = ({ value, live }) => {
  const placed = getTabBlocks(value);
  const slot = placed.find((p) => getSlotTerminal(p.block) !== null);
  if (!slot) return null;
  const t = /** @type {string} */ (getSlotTerminal(slot.block));
  const hasPane = placed.some((p) => p.block.content?.terminal === t);
  if (!live.has(t) || hasPane) {
    return { value: withRoots({ value, change: (root) => dropNode({ node: root, target: slot.block, isRoot: true }) }), after: [] };
  }
  const next = { id: `${ADOPT_PREFIX}${t}`, type: "block", content: { terminal: t }, ...getPlace(slot.block) };
  return {
    value: withRoots({ value, change: (root) => replaceNode({ node: root, target: slot.block, next }) }),
    after: [
      { method: "terminal.label", params: { terminal: t, labels: { "herdr.space": slot.space, "herdr.tab": slot.tab } } },
      { method: "terminal.keep", params: { terminal: t, keep: true } },
    ],
  };
};
