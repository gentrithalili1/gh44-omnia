// The popups' requests to the list copy (shared("omnia.agents.request")): a queue, so two sent
// within one poll both run. Each has an id and when it was sent; a new one drops those older than
// REQUEST_KEEP_MS (the list polls far more often). Pure, so tests/ can load it without Herdr.

/** @typedef {{ id: string, at: number, kind?: string } & Record<string, unknown>} AgentRequest */

export const REQUEST_KEEP_MS = 10000;

/** @param {unknown} saved @returns {AgentRequest[]} */
export const readRequests = (saved) => (Array.isArray(saved)
  ? saved.filter((r) => typeof r === "object" && r !== null && typeof r.id === "string" && typeof r.at === "number")
  : []);

/** @param {{ saved: unknown, action: Record<string, unknown>, id: string, now: number }} params @returns {AgentRequest[]} */
export const addRequest = ({ saved, action, id, now }) => [...readRequests(saved).filter((r) => now - r.at <= REQUEST_KEEP_MS), { ...action, id, at: now }];

// The requests the list hasn't run yet, oldest first.
/** @param {{ saved: unknown, handled: Set<string> }} params */
export const getNewRequests = ({ saved, handled }) => readRequests(saved).filter((r) => !handled.has(r.id));
