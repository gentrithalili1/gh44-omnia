// Pure, so tests/ can load it.
// Closing panes as windows close (round 9). An agent can show in more than one pane: its terminal's
// pane, and slots (its Clean view, model/cleanPane.js) that stand for it, in its lead's tab or as a
// stray copy in another tab. A pane's × or ⌘⇧W on one of several views closes only that view and the
// agent keeps running, as closing one of an app's windows. Its last view asks first and ends the
// agent with its team. Ending an agent takes every view of it along: a slot left behind drew an
// empty pane headed gh44-desk.
import { getSlotMember, LINKS_PREFIX } from "./paneHead.js";

/** @typedef {import("./paneHead.js").HeadPane} ClosePane */
/** @typedef {{ id: string, tabs?: { id: string }[] }} CloseSpace */
/**
 * @typedef {{ kind: "pane", pane: string }
 *   | { kind: "view", pane: string }
 *   | { kind: "park", terminal: string }
 *   | { kind: "agent", id: string }} PaneClose
 * @typedef {{ command: "pane.close", args: { pane: string } } | { command: "terminal.kill", args: { terminal: string } }
 *   | { command: "space.close", args: { id: string, confirmed: true } }} EndCall
 */

// A lead's links band (omnia-links:<lead>/…, omnia-row --links): drawn for its team, gone with it.
/** @param {{ pane: ClosePane, id: string }} params */
const isLinksOf = ({ pane, id }) => pane.pane.startsWith(`${LINKS_PREFIX}${id}/`);

// Every pane that shows agent `id`: its terminal's pane and each slot standing for it.
/** @param {{ panes: ClosePane[], id: string }} params @returns {ClosePane[]} */
export const getMemberPanes = ({ panes, id }) => panes.filter((p) => p.terminal === id || getSlotMember(p) === id);

/**
 * What closing `pane` does. member: the agent it shows, or null (a plain terminal, a split, a mod
 * pane: Herdr's pane.close). One of several views: a slot goes alone (it ends nothing); the
 * terminal's own pane is parked, since pane.close would end the terminal the other views show.
 * @param {{ pane: ClosePane, panes: ClosePane[], member: string | null }} params
 * @returns {PaneClose}
 */
export const getPaneClose = ({ pane, panes, member }) => {
  if (member === null) return { kind: "pane", pane: pane.pane };
  const others = getMemberPanes({ panes, id: member }).filter((p) => p.pane !== pane.pane);
  if (others.length === 0) return { kind: "agent", id: member };
  return pane.terminal === member ? { kind: "park", terminal: member } : { kind: "view", pane: pane.pane };
};

// The panes that stand for agent `id` without its terminal: its slots, and its links band (a lead).
/** @param {{ panes: ClosePane[], id: string }} params @returns {ClosePane[]} */
const getStandIns = ({ panes, id }) => panes.filter((p) => p.terminal === null && (getSlotMember(p) === id || isLinksOf({ pane: p, id })));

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
 * running), then their slots and links bands go (a slot left behind drew an empty pane).
 * @param {{ order: string[], panes: ClosePane[], spaces?: CloseSpace[] }} params
 * @returns {EndCall[]}
 */
export const getEndCalls = ({ order, panes, spaces = [] }) => [
  ...order.map((id) => /** @type {EndCall} */ ({ command: "terminal.kill", args: { terminal: id } })),
  ...getStandInCalls({ ids: order, panes, spaces }),
];

/**
 * Stand-ins whose agent ended anyway (it exited on its own, or a layout write that read the document
 * before a Close's pane.close put its slot back): the same calls, so no empty pane stays. Only an
 * agent hc lists as ended counts; a slot of a live or unknown agent stays.
 * @param {{ panes: ClosePane[], terminals: { address: string, state?: string }[], spaces?: CloseSpace[] }} params
 * @returns {EndCall[]}
 */
export const getGhostCalls = ({ panes, terminals, spaces = [] }) => {
  const ended = terminals.filter((t) => (t.state ?? "live") !== "live" && getStandIns({ panes, id: t.address }).length > 0).map((t) => t.address);
  return ended.length === 0 ? [] : getStandInCalls({ ids: ended, panes, spaces });
};
