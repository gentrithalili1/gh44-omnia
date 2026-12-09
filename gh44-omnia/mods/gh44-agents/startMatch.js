// Finding the agent a start made: its match (a tab, a folder, a new space on another machine, a
// row's folder) and how long it is looked for. Pure, so tests/ can load it without Herdr; starts.js
// hands it Herdr's live agents and spaces.

import { getNewAgent } from "./handover.js";

// How a start's new agent is found: exactly (AgentMatch), or, for a new space on another machine
// (space.new prints nothing), as the agent in the space of that name there that wasn't there before.
/** @typedef {import("./handover.js").AgentMatch | { kind: "space", machine: string, name: string, knownSpaces: string[] }} StartMatch */
/** @typedef {{ id: string, machine?: string | null, name: string }} SeenSpace */

// How long a start's new agent is looked for (ms). A lead's crown or a section's place waits for
// its new tab or space only a while (watch): a tab opened by hand much later in that space is not
// it. Images, and a row's folder, wait up to handover: a new worktree may install first.
export const NEW_AGENT_WAIT_MS = { watch: 60_000, handover: 600_000 };

// labelNewLead's window: a row's folder names it exactly, however long it takes; a tab or space only for a while.
/** @param {{ rowId: string | null }} params */
export const getLeadWaitMs = ({ rowId }) => (rowId ? NEW_AGENT_WAIT_MS.handover : NEW_AGENT_WAIT_MS.watch);

// A new space on another machine as a tab match: the one space of that name there that wasn't
// there before; null until it shows, or while two do.
/** @param {{ machine: string, name: string, knownSpaces: string[], spaces: SeenSpace[] }} params @returns {import("./handover.js").AgentMatch | null} */
const toNewSpaceMatch = ({ machine, name, knownSpaces, spaces }) => {
  const found = spaces.filter((x) => x.machine === machine && x.name === name && !knownSpaces.includes(x.id));
  // Two new spaces of that name: either could be it, so neither is.
  return found.length === 1 ? { kind: "tab", space: found[0].id, knownTabs: [] } : null;
};

// The agent a start made, matched exactly (getNewAgent): by address, new tab, folder or new space.
// agents: every agent, isLocal when on this computer.
/** @param {{ known: string[], match: StartMatch, agents: import("./handover.js").SeenNewAgent[], spaces: SeenSpace[] }} params @returns {string | null} */
export const findStartAgent = ({ known, match, agents, spaces }) => {
  const exact = match.kind === "space" ? toNewSpaceMatch({ ...match, spaces }) : match;
  if (!exact) return null;
  // A tab's space is on one machine: an agent in it counts even on another machine (getNewAgent
  // takes only this computer's otherwise).
  const tabSpace = exact.kind === "tab" ? exact.space : null;
  const seen = agents.map((a) => ({ ...a, isLocal: a.isLocal || (tabSpace !== null && a.space === tabSpace) }));
  return getNewAgent({ known, agents: seen, match: exact });
};

// A row's start as gh44-omnia reports it (SHARED_KEYS.rowStarted): waiting until it names this
// row, then its folder as the match, or failed when it reports no folder.
/** @param {{ rowId: string, started: unknown }} params @returns {{ status: "waiting" } | { status: "failed" } | { status: "found", match: AgentMatch }} */
export const readRowMatch = ({ rowId, started }) => {
  const row = /** @type {{ id?: unknown, folder?: unknown } | null | undefined} */ (started);
  if (row?.id !== rowId) return { status: "waiting" };
  if (typeof row.folder !== "string" || !row.folder) return { status: "failed" };
  return { status: "found", match: { kind: "folder", folder: row.folder } };
};
