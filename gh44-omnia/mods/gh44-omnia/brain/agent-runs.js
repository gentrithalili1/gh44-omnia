// The agent runs the panel saw, for the standup: each Claude tab from when it started working to when
// it turned done or blocked, with the PR or issue its name starts with. Kept a week, at most
// MAX_RUNS, in brain/agent-runs.json. Pure, so tests/ can load it without Herdr.

// id: the agent's tab. ref: "WEB-412" or "#1291" when the tab is named after one. endedAt and the
// final status once it turned done or blocked, or its tab went away (closed).
/**
 * @typedef {{ id: string, name: string, ref: string | null, startedAt: string, endedAt: string | null,
 *   status: "working" | "done" | "blocked" | "closed" }} AgentRun
 */
// An agent as Herdr lists it: its tab, the tab's name, and how it is doing.
/** @typedef {{ tab: string, name: string, status: string }} SeenAgent */

const KEEP_DAYS = 7;
const DAY_MS = 86_400_000;
export const MAX_RUNS = 200;
const ITEM_REF = /^(#\d+|[A-Z][A-Z0-9]{1,9}-\d+)(?=\s|$)/;
/** @type {Record<string, AgentRun["status"]>} */
const ENDED = { done: "done", blocked: "blocked" };

/** @param {string} name */
const refOf = (name) => ITEM_REF.exec(name.trim())?.[1] ?? null;

/** @param {AgentRun} run */
const lastAt = (run) => run.endedAt ?? run.startedAt;

// The runs after the agents seen now: a working agent without an open run starts one; an open run
// ends when its agent turns done or blocked, or is gone. Runs older than KEEP_DAYS leave, and only
// the MAX_RUNS newest stay. changed: anything to save.
/** @param {{ runs: AgentRun[], agents: SeenAgent[], now: string }} params @returns {{ runs: AgentRun[], changed: boolean }} */
export function recordAgentRuns({ runs, agents, now }) {
  let changed = false;
  const next = runs.map((run) => {
    if (run.endedAt) return run;
    const agent = agents.find((a) => a.tab === run.id);
    const status = agent ? ENDED[agent.status] : "closed";
    if (!status) return run;
    changed = true;
    return { ...run, endedAt: now, status };
  });
  for (const agent of agents) {
    const isOpen = next.some((run) => run.id === agent.tab && !run.endedAt);
    if (agent.status !== "working" || isOpen) continue;
    changed = true;
    next.push({ id: agent.tab, name: agent.name, ref: refOf(agent.name), startedAt: now, endedAt: null, status: "working" });
  }
  const keepAfter = new Date(Date.parse(now) - KEEP_DAYS * DAY_MS).toISOString();
  const kept = next.filter((run) => lastAt(run) >= keepAfter).sort((a, b) => a.startedAt.localeCompare(b.startedAt)).slice(-MAX_RUNS);
  return { runs: kept, changed: changed || kept.length !== runs.length };
}

// The runs a standup covers: still working, or ended since the standup before.
/** @param {{ runs: AgentRun[], since: string }} params @returns {AgentRun[]} */
export const getRunsSince = ({ runs, since }) => runs.filter((run) => !run.endedAt || run.endedAt >= since);

/** @type {AgentRun["status"][]} */
const STATUSES = ["working", "done", "blocked", "closed"];

// agent-runs.json read back safely.
/** @param {unknown} saved @returns {AgentRun[]} */
export function readAgentRuns(saved) {
  const s = /** @type {Record<string, any>} */ (saved && typeof saved === "object" ? saved : {});
  return (Array.isArray(s.runs) ? s.runs : []).flatMap((r) => {
    const status = STATUSES.find((x) => x === r?.status);
    if (!status || typeof r.id !== "string" || typeof r.startedAt !== "string") return [];
    return [{
      id: r.id, name: typeof r.name === "string" ? r.name : "agent", ref: typeof r.ref === "string" ? r.ref : null,
      startedAt: r.startedAt, endedAt: typeof r.endedAt === "string" ? r.endedAt : null, status,
    }];
  });
}
