// The agent a right-click menu acts on. readModel's list leaves out a lead's nested sub-agents (its
// tree shows them), so the menu looks in every agent, then in the live terminals: a child without
// a pane is closed by its terminal. Pure, so tests/ can load it without Herdr.

/** @typedef {{ address: string, pane: string | null, space: string | null, pinned: boolean }} MenuAgent */

/**
 * @param {{ agents: MenuAgent[], terminals: { address: string, state?: string }[], address: string }} params
 * @returns {MenuAgent | null}
 */
export const getMenuAgent = ({ agents, terminals, address }) => {
  const agent = agents.find((a) => a.address === address);
  if (agent) return agent;
  const isLive = terminals.some((k) => k.address === address && k.state === "live");
  return isLive ? { address, pane: null, space: null, pinned: false } : null;
};
