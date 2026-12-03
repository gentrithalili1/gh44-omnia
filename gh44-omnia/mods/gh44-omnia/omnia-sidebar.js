// Settings › General's "Omnia sidebar": the layout's two sidebar blocks (ids spaces and agents)
// show either the omnia mods (gh44-spaces, gh44-agents) or Herdr's own (sheet-side's spaces and agents
// parts, as in Herdr's main layout). One pair of blocks, its content
// swapped with layout.set, so the other pair never runs beside it (a hidden block still starts).
// The omnia-only block (id running, gh44-running) has no stock twin: it hides while the sidebar is off.
// Pure, so tests/ can load it without Herdr.

export const OMNIA_SIDEBAR_STORE = "omnia.sidebar";
/** @type {Record<string, { omnia: Record<string, unknown>, stock: Record<string, unknown> }>} */
const BLOCK_MODS = {
  spaces: { omnia: { mod: "gh44-spaces" }, stock: { mod: "sheet-side", props: { part: "spaces" } } },
  agents: { omnia: { mod: "gh44-agents" }, stock: { mod: "sheet-side", props: { part: "agents" } } },
};
const OMNIA_ONLY_BLOCKS = new Set(["running"]);

// Unset means on: installing gh44-omnia gives the omnia sidebar.
/** @param {unknown} saved */
export const isOmniaSidebarOn = (saved) => saved !== false;

/** @typedef {{ id?: string, type?: string, content?: Record<string, unknown>, children?: LayoutNode[] } & Record<string, unknown>} LayoutNode */

// The layout with the sidebar blocks' mods set; null when it has neither block (another layout).
/** @param {{ layout: unknown, isOmnia: boolean }} params @returns {LayoutNode | null} */
export const getSidebarLayout = ({ layout, isOmnia }) => {
  let isFound = false;
  /** @param {LayoutNode} node @returns {LayoutNode} */
  const swap = (node) => {
    const mods = node.type === "block" && node.id ? BLOCK_MODS[node.id] : undefined;
    if (mods) isFound = true;
    return {
      ...node,
      ...(mods ? { content: isOmnia ? mods.omnia : mods.stock } : {}),
      ...(node.type === "block" && node.id && OMNIA_ONLY_BLOCKS.has(node.id) ? { hidden: !isOmnia } : {}),
      ...(Array.isArray(node.children) ? { children: node.children.map(swap) } : {}),
    };
  };
  if (!layout || typeof layout !== "object") return null;
  const next = swap(/** @type {LayoutNode} */ (layout));
  return isFound ? next : null;
};
