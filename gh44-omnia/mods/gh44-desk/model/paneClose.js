// Pure, so tests/ can load it.
// Closing panes as windows close (round 9). A pane's × or ⌘⇧W on an agent's pane asks first and
// ends the agent with its team; any other pane closes as Herdr closes it, a space's last shell
// without Herdr's "Close space?" (getPaneClose). Ending a lead takes its links band along: one left
// behind drew an empty pane headed gh44-desk.
import { LINKS_PREFIX } from "./paneHead.js";

/** @typedef {import("./paneHead.js").HeadPane} ClosePane */
/** @typedef {{ id: string, tabs?: { id: string }[] }} CloseSpace */
/**
 * @typedef {{ kind: "pane", pane: string } | { kind: "terminal", terminal: string } | { kind: "agent", id: string }} PaneClose
 * @typedef {{ command: "pane.close", args: { pane: string } } | { command: "terminal.kill", args: { terminal: string } }
 *   | { command: "space.close", args: { id: string, confirmed: true } }} EndCall
 */

// A lead's links band (omnia-links:<lead>/…, omnia-row --links): drawn for its team, gone with it.
/** @param {{ pane: ClosePane, id: string }} params */
const isLinksOf = ({ pane, id }) => pane.pane.startsWith(`${LINKS_PREFIX}${id}/`);

// Whether `pane` is the only pane left in its space.
/** @param {{ pane: ClosePane, panes: ClosePane[], spaces: CloseSpace[] }} params */
const isLastOfSpace = ({ pane, panes, spaces }) => {
  const space = spaces.find((s) => (s.tabs ?? []).some((t) => t.id === pane.tab));
  if (!space) return false;
  const tabs = new Set((space.tabs ?? []).map((t) => t.id));
  return panes.every((p) => p.pane === pane.pane || !tabs.has(p.tab));
};

/**
 * What closing `pane` does. member: the agent it shows (asked about, then ended with its team), or
 * null (a plain terminal, a split, a mod pane: Herdr's pane.close). A plain terminal that is its
 * space's last pane ends with terminal.kill: pane.close there asks "Close space?", which holds only
 * that terminal (a main checkout's worktrees stay, under its stand-in), and Herdr closes a space
 * whose last terminal ended without asking, as an `exit` in it does.
 * @param {{ pane: ClosePane, member: string | null, panes?: ClosePane[], spaces?: CloseSpace[] }} params
 * @returns {PaneClose}
 */
export const getPaneClose = ({ pane, member, panes = [], spaces = [] }) => {
  if (member !== null) return { kind: "agent", id: member };
  if (pane.terminal && isLastOfSpace({ pane, panes, spaces })) return { kind: "terminal", terminal: pane.terminal };
  return { kind: "pane", pane: pane.pane };
};

// The panes that stand for agent `id` without its terminal: its links band (a lead).
/** @param {{ panes: ClosePane[], id: string }} params @returns {ClosePane[]} */
const getStandIns = ({ panes, id }) => panes.filter((p) => p.terminal === null && isLinksOf({ pane: p, id }));

/**
 * Taking away the stand-ins of agents that end or ended (`ids`): pane.close each. Herdr asks "Close
 * space?" when a space's last pane closes (after Desk's own ask, or out of nowhere for a sweep), so a
 * space left with no pane, a stand-in still in it, closes whole instead, as Herdr closes a space
 * whose last terminal ended. The agents' terminal panes count as gone: they go with the terminal.
 * @param {{ ids: string[], panes: ClosePane[], spaces: CloseSpace[] }} params
 * @returns {EndCall[]}
 */
const getStandInCalls = ({ ids, panes, spaces }) => {
  const gone = new Set(ids);
  /** @param {ClosePane} p */
  const isGone = (p) => gone.has(p.terminal ?? "") || ids.some((id) => getStandIns({ panes: [p], id }).length > 0);
  const spaceOf = new Map(spaces.flatMap((s) => (s.tabs ?? []).map((t) => [t.id, s.id])));
  const emptied = spaces.filter((s) => {
    const own = panes.filter((p) => spaceOf.get(p.tab ?? "") === s.id);
    return own.some((p) => p.terminal === null) && own.every(isGone);
  }).map((s) => s.id);
  /** @type {EndCall[]} */
  const closes = ids.flatMap((id) => getStandIns({ panes, id }))
    .filter((p) => !emptied.includes(spaceOf.get(p.tab ?? "") ?? ""))
    .map((p) => ({ command: "pane.close", args: { pane: p.pane } }));
  return [...closes, ...emptied.map((id) => /** @type {EndCall} */ ({ command: "space.close", args: { id, confirmed: true } }))];
};

/**
 * The Herdr calls a confirmed Close makes, for agents in close order (children first): each
 * terminal ends with terminal.kill and Herdr takes its own pane away with it (never pane.close
 * there: on a space's last pane Herdr asked "Close space?" again, and a Cancel left the agent
 * running), then their links bands go (one left behind drew an empty pane).
 * @param {{ order: string[], panes: ClosePane[], spaces?: CloseSpace[] }} params
 * @returns {EndCall[]}
 */
export const getEndCalls = ({ order, panes, spaces = [] }) => [
  ...order.map((id) => /** @type {EndCall} */ ({ command: "terminal.kill", args: { terminal: id } })),
  ...getStandInCalls({ ids: order, panes, spaces }),
];

/**
 * Links bands whose lead ended anyway (it exited on its own, or a layout write that read the document
 * before a Close's pane.close put its band back): the same calls, so no empty pane stays. Only an
 * agent hc lists as ended counts; a band of a live or unknown lead stays.
 * @param {{ panes: ClosePane[], terminals: { address: string, state?: string }[], spaces?: CloseSpace[] }} params
 * @returns {EndCall[]}
 */
export const getGhostCalls = ({ panes, terminals, spaces = [] }) => {
  const ended = terminals.filter((t) => (t.state ?? "live") !== "live" && getStandIns({ panes, id: t.address }).length > 0).map((t) => t.address);
  return ended.length === 0 ? [] : getStandInCalls({ ids: ended, panes, spaces });
};
