// What a space row says about its agents: how many and whether one needs you. Pure, so tests/ can
// load it without Herdr.

/** @typedef {"blocked" | "done" | "working" | "idle"} AgentStatus */
/** @typedef {{ total: number, isBlocked: boolean }} SpaceSummary */

/**
 * @param {{ agents: { address: string, space: string, status: AgentStatus }[] }} params
 * @returns {Map<string, SpaceSummary>}
 */
export const getSpaceSummaries = ({ agents }) => {
  /** @type {Map<string, SpaceSummary>} */
  const summaries = new Map();
  for (const a of agents) {
    const s = summaries.get(a.space) ?? { total: 0, isBlocked: false };
    summaries.set(a.space, { total: s.total + 1, isBlocked: s.isBlocked || a.status === "blocked" });
  }
  return summaries;
};
