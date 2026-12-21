// Pure, so tests/ can load it.
// Clean per pane, in place (round 7 item 11: the team stays as it is). A pane's Clean is one write
// of hc core's herdr-app document: the member's terminal block becomes its slot (a gh44-desk pane
// drawing its clean view) at the same place and size, under the same block id, so the pane keeps
// the keyboard; the terminal keeps running without a pane. Terminal is the slot back to the
// terminal's block. Herdr draws a document write in one step. The stock pane commands over9k uses
// drew every state between (round 8, tools/desk-shot.sh --toggle-kid): Clean split the pane (the
// row reflowed), then terminal.park in the background (it reflowed back); Terminal's
// terminal.keep put the terminal beside the clean pane or at the tab's end, then a swap and a close.
// Round 8: the write is computed here and sent by io/cleanPane.js, in place of gh44-omnia's
// omnia-pane clean / term, whose twenty hc and jq processes took ~175 ms a switch.
// Full screen is Herdr's zoom on whichever pane shows the member, carried across the switch.
import { getSlotMember, SLOT_PREFIX, ADOPT_PREFIX } from "./paneHead.js";

/** @typedef {{ pane: string, terminal: string | null, tab: string, mod?: string, zoomed?: boolean, focused?: boolean }} CleanPanePane */

/**
 * ⌘\ or a head's switch on a pane: a slot goes to Terminal, a member's terminal pane to Clean.
 * Null when the pane is neither. zoomed: the pane is full screen, so the one that takes its place
 * will be too.
 * @param {{ pane: CleanPanePane | null, memberOfTerminal: (terminal: string) => string | null }} params
 * @returns {{ kind: "clean" | "term", member: string, isZoomed: boolean } | null}
 */
export const getPaneModeStep = ({ pane, memberOfTerminal }) => {
  if (!pane) return null;
  const isZoomed = pane.zoomed === true;
  const slotMember = getSlotMember(pane);
  if (slotMember !== null) return { kind: "term", member: slotMember, isZoomed };
  const member = pane.terminal ? memberOfTerminal(pane.terminal) : null;
  return member === null ? null : { kind: "clean", member, isZoomed };
};

// The pane that shows a member once a switch is written: its slot after Clean, its terminal's
// pane after Terminal. Null until Herdr lists it.
/** @param {{ panes: CleanPanePane[], kind: "clean" | "term", member: string }} params @returns {CleanPanePane | null} */
export const getSwitchedPane = ({ panes, kind, member }) => {
  return panes.find((p) => (kind === "clean" ? getSlotMember(p) === member : p.terminal === member)) ?? null;
};

// Herdr's agents() lists only agents with a pane, so a member shown through its slot drops out:
// its pane's name, title, space, tab and pin with it, and the sidebar named it by something else
// and moved it until Terminal (round 8). Each slot's member is listed again from the last entry
// Desk saw for it, without a pane, in the slot's tab. One with no entry seen stays out.
/**
 * @template {{ address: string, pane?: string | null, tab?: string, focused?: boolean }} A
 * @param {{ agents: A[], panes: CleanPanePane[], last: Record<string, A> }} params
 * @returns {A[]}
 */
export const withSlotAgents = ({ agents, panes, last }) => {
  const listed = new Set(agents.map((a) => a.address));
  const shown = panes.flatMap((p) => {
    const member = getSlotMember(p);
    const seen = member === null || listed.has(member) ? undefined : last[member];
    return seen ? [{ ...seen, pane: null, tab: p.tab, focused: p.focused === true }] : [];
  });
  return shown.length === 0 ? agents : agents.concat(shown);
};

// ── The document write (round 8) ──

// The mod and part a slot block runs.
const SLOT_CONTENT_MOD = "gh44-desk";
const SLOT_PART = "clean";

/** @typedef {{ method: string, params: Record<string, unknown> }} CoreCall */
/**
 * @typedef {{ status: "write", value: any, before: CoreCall[], after: CoreCall[] }
 *   | { status: "same" }
 *   | { status: "missing", reason: string }} PaneModeWrite
 */

/** @param {unknown} node @returns {node is Record<string, any>} */
const isNode = (node) => typeof node === "object" && node !== null && !Array.isArray(node);

/** @param {unknown} node @param {string} t */
const isTermBlock = (node, t) => isNode(node) && node.content?.terminal === t;

/** @param {unknown} node @param {string} t */
const isSlotBlock = (node, t) => isNode(node) && node.type === "block" && (node.content?.terminal ?? null) === null
  && (node.id === `${SLOT_PREFIX}${t}` || node.id === `${ADOPT_PREFIX}${t}`);

// Every block of a tree, the root first (jq's `.. | objects | select(.type == "block")`).
/** @param {unknown} node @returns {Record<string, any>[]} */
const getBlocks = (node) => {
  if (Array.isArray(node)) return node.flatMap(getBlocks);
  if (!isNode(node)) return [];
  const own = node.type === "block" ? [node] : [];
  return own.concat(Object.values(node).flatMap(getBlocks));
};

// The first space and tab whose tree holds a block that `is` picks, or null.
/** @param {{ value: any, is: (node: unknown) => boolean }} params @returns {{ space: string, tab: string } | null} */
const findTab = ({ value, is }) => {
  for (const space of value?.spaces ?? []) {
    for (const tab of space?.tabs ?? []) {
      if (getBlocks(tab?.root).some(is)) return { space: space.id, tab: tab.id };
    }
  }
  return null;
};

// A tree with `change` applied to every node, children first (jq's walk).
/** @param {unknown} node @param {(node: any) => any} change @returns {any} */
const walkTree = (node, change) => {
  if (Array.isArray(node)) return change(node.map((n) => walkTree(n, change)));
  if (!isNode(node)) return change(node);
  return change(Object.fromEntries(Object.entries(node).map(([k, v]) => [k, walkTree(v, change)])));
};

// The tree without the blocks of terminal t: a split left with one child folds into it (the child
// takes its size), an empty one goes; the root keeps its split.
/** @param {{ node: any, t: string, isRoot: boolean }} params @returns {any} */
const dropTerminal = ({ node, t, isRoot }) => {
  if (isTermBlock(node, t)) return null;
  if (!isNode(node) || !Array.isArray(node.children)) return node;
  const kept = node.children.map((/** @type {any} */ child) => dropTerminal({ node: child, t, isRoot: false })).filter((/** @type {any} */ child) => child !== null);
  if (kept.length === 0 && !isRoot) return null;
  if (kept.length === 1 && !isRoot) {
    const { size: _size, ...child } = kept[0];
    return node.size == null ? child : { ...child, size: node.size };
  }
  return { ...node, children: kept };
};

// A block's size, border and radius (omnia-pane outline's frame), carried to what takes its place.
/** @param {Record<string, any>} node */
const getPlace = (node) => ({
  ...(node.size == null ? {} : { size: node.size }), ...(node.border == null ? {} : { border: node.border }), ...(node.radius == null ? {} : { radius: node.radius }),
});

/** @param {{ value: any, change: (root: any) => any }} params */
const withRoots = ({ value, change }) => ({
  ...value,
  spaces: (value.spaces ?? []).map((/** @type {any} */ space) => ({ ...space, tabs: (space.tabs ?? []).map((/** @type {any} */ tab) => ({ ...tab, root: change(tab.root) })) })),
});

/**
 * The write that shows member t's pane as Clean or as Terminal, from the document's value: its
 * new value, the core calls to send before it and after it. Clean: keep off and the tab labels
 * gone first, so Herdr does not give the terminal a new pane. Terminal: a terminal with a pane in
 * another tab moves here, its labels naming this tab before its old pane goes (or Herdr would give
 * it one back there); keep goes back on after. "same" when the pane shows it already.
 * @param {{ value: any, kind: "clean" | "term", member: string }} params
 * @returns {PaneModeWrite}
 */
export const getPaneModeWrite = ({ value, kind, member: t }) => {
  const terminalTab = findTab({ value, is: (n) => isTermBlock(n, t) });
  const slotTab = findTab({ value, is: (n) => isSlotBlock(n, t) });
  switch (kind) {
    case "clean": {
      if (!terminalTab) return slotTab ? { status: "same" } : { status: "missing", reason: `${t} has no pane` };
      const toSlot = (/** @type {any} */ node) => (isNode(node) && isTermBlock(node, t)
        ? { id: node.id === `${ADOPT_PREFIX}${t}` ? node.id : `${SLOT_PREFIX}${t}`, type: "block", content: { mod: SLOT_CONTENT_MOD, props: { part: SLOT_PART, member: t, slot: true } }, ...getPlace(node) }
        : node);
      return {
        status: "write",
        value: withRoots({ value, change: (root) => walkTree(root, toSlot) }),
        before: [
          { method: "terminal.keep", params: { terminal: t, keep: false } },
          { method: "terminal.label", params: { terminal: t, labels: { "herdr.space": "", "herdr.tab": "" } } },
        ],
        after: [],
      };
    }
    case "term": {
      if (!slotTab) return terminalTab ? { status: "same" } : { status: "missing", reason: `${t} has no slot` };
      const toTerminal = (/** @type {any} */ node) => (isNode(node) && isSlotBlock(node, t)
        ? { id: `${ADOPT_PREFIX}${t}`, type: "block", content: { terminal: t }, ...getPlace(node) }
        : node);
      const label = { method: "terminal.label", params: { terminal: t, labels: { "herdr.space": slotTab.space, "herdr.tab": slotTab.tab } } };
      const keep = { method: "terminal.keep", params: { terminal: t, keep: true } };
      return {
        status: "write",
        value: withRoots({ value, change: (root) => walkTree(dropTerminal({ node: root, t, isRoot: true }), toTerminal) }),
        before: terminalTab ? [label] : [],
        after: terminalTab ? [keep] : [label, keep],
      };
    }
    default:
      throw new Error(`unknown pane mode: ${/** @type {any} */ (kind)}`);
  }
};
