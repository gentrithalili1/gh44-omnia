// Pure, so tests/ can load it.
// Desk's demo world (05 Q18): the prototype's agents, spaces and terminals (model/demoData.js) in
// the shapes terminals(), agents(), spaces() and panes() return, so demo mode runs the same model
// as live data. Leads and lone agents get a pane; children are paneless sub-agents that carry
// herdr.space, as omnia-child starts them. Ages (6m, 1h) count back from `now`.
// Never pass a demo address to agent.focus or hc: they are the comp's ids, not real terminals.
import { DEMO_SHARED, DEMO_B } from "./demoData.js";
import { MINUTE_MS, HOUR_MS } from "../lib/omnia/time.js";

export { DEMO_SHARED, DEMO_B };

// The comp's reason words → hc's report kind.
const KIND_OF_REASON = { Permission: "permission", Question: "question" };
// The comp's states → hc's status words.
const STATUS_OF_STATE = { working: "working", needs: "blocked", blocked: "error", done: "done", idle: "idle" };
const DEMO_APP = "claude-code";
const UNIT_MS = { m: MINUTE_MS, h: HOUR_MS };
// Every demo agent has ended one turn (hc's turn counter); getDemoSeen sets who saw it.
const DEMO_TURN = 1;

// "6m", "1h" → ms; anything else 0.
/** @param {string | undefined} since */
export const getDemoAge = (since) => {
  const m = /^(\d+)([mh])$/.exec(since ?? "");
  return m ? Number(m[1]) * UNIT_MS[/** @type {"m" | "h"} */ (m[2])] : 0;
};

/** @param {any} a */
const reportOf = (a) => {
  switch (a.state) {
    case "needs":
      return { app: DEMO_APP, state: "blocked", kind: KIND_OF_REASON[/** @type {keyof typeof KIND_OF_REASON} */ (a.reason)] ?? null, msg: a.note };
    case "blocked":
      return { app: DEMO_APP, state: "error", msg: a.note };
    case "working":
    case "done":
    case "idle":
      return { app: DEMO_APP, state: a.state, msg: a.note };
    default:
      throw new Error(`demo agent ${a.id} has an unknown state ${a.state}`);
  }
};

/** @param {any} a */
const labelsOf = (a) => ({
  "herdr.space": a.space,
  "revive.agent": "claude",
  "revive.session": `${a.id}-session`,
  "omnia.task": a.task,
  ...(a.n ? { "omnia.n": String(a.n) } : {}),
  ...(a.role === "lead" ? { "omnia.role": "lead" } : {}),
});

// The demo world at `now`, as io/live.js reads the real one.
// Herdr's program table (programs.json) for the demo's agents: Claude Code but for two.
const DEMO_CLAUDE = { agent: true, key: "claude", name: "Claude Code", icon: "icons/claude.svg", tint: false };
const DEMO_CODEX = { agent: true, key: "codex", name: "Codex", icon: "icons/codex.svg", tint: false };
/** @type {Record<string, typeof DEMO_CLAUDE>} */
const DEMO_PROGRAMS = { t43: DEMO_CODEX, t51: DEMO_CODEX };

/** @param {{ now: number }} params @returns {import("./world.js").LiveInput} */
export const getDemoInput = ({ now }) => {
  const agents = DEMO_SHARED.agents;
  const paned = agents.filter((a) => !a.parent);
  const terminals = [
    ...agents.map((a) => ({
      address: a.id,
      name: a.name,
      parent: a.parent,
      state: "live",
      status: STATUS_OF_STATE[/** @type {keyof typeof STATUS_OF_STATE} */ (a.state)],
      report: reportOf(a),
      status_ms: now - getDemoAge(a.since),
      turn: DEMO_TURN,
      labels: labelsOf(a),
      program: DEMO_PROGRAMS[a.id] ?? DEMO_CLAUDE,
    })),
    ...DEMO_SHARED.terminals.map((t) => ({
      address: t.id,
      name: t.name,
      parent: null,
      state: "live",
      status: "idle",
      report: null,
      status_ms: null,
      labels: { "herdr.space": t.space },
      argv: t.cmd.split(" "),
      program: { agent: false },
    })),
  ];
  return {
    terminals,
    agents: paned.map((a) => ({ address: a.id, pane: `demo-p${a.id}`, space: a.space, tab: `demo-tab-${a.space}`, title: a.name, pane_name: null, pinned: false })),
    spaces: DEMO_SHARED.spaces.map((s, i) => ({ id: s.id, index: i + 1, name: s.name, branch: s.branch, machine: s.machine === "local" ? null : s.machine })),
    panes: [],
    spaceColors: Object.fromEntries(DEMO_SHARED.spaces.map((s) => [s.id, s.color])),
    quiet: agents.filter((a) => a.quiet).map((a) => a.id),
    now,
  };
};

// Every demo address (agents and plain terminals): agent.focus and hc must never get one.
export const DEMO_ADDRESSES = [...DEMO_SHARED.agents.map((a) => a.id), ...DEMO_SHARED.terminals.map((t) => t.id)];

// Agents finished or replied since they were last on the stage, as the comp starts (desk.js
// S.unseen): the done ones among them show done, the rest idle.
export const DEMO_UNSEEN = ["t42", "t46", "t62"];

// The demo's seen map before anyone opens an agent (omnia.desk.seenDemo, model/unseen.js): every
// agent seen at its turn, except DEMO_UNSEEN, seen one turn earlier.
/** @returns {Record<string, number>} */
export const getDemoSeen = () => Object.fromEntries(DEMO_SHARED.agents.map((a) => [a.id, DEMO_UNSEEN.includes(a.id) ? DEMO_TURN - 1 : DEMO_TURN]));

// The sidebar's extras in demo mode (slice 2.1): port chips, each space's checkouts and how far it
// is behind, and Recently closed, from the comp's world. Round 5: each space is its own repo's main
// checkout; a space a demo start opened (omnia.desk.nwDemo newSpace) with a parent is a linked
// worktree of that space's repo.
/** @param {{ started?: unknown }} [params] @returns {{ ports: Record<string, number[]>, git: Record<string, import("./sidebar.js").SpaceGit>, closed: import("./sidebar.js").ClosedRow[] }} */
export const getDemoSidebar = ({ started = [] } = {}) => {
  /** @param {string} space */
  const repoOf = (space) => JSON.stringify([null, `/demo/${space}/.git`]);
  /** @type {Record<string, import("./sidebar.js").SpaceGit>} */
  const git = Object.fromEntries(DEMO_SHARED.spaces.map((s) => {
    const wts = /** @type {Record<string, { b: string, cur?: boolean, behind?: number }[]>} */ (DEMO_B.worktrees)[s.id] ?? [];
    return [s.id, {
      worktrees: wts.map((w) => ({ branch: w.b, isCurrent: Boolean(w.cur), path: `/demo/worktrees/${s.id}/${w.b}`, isMain: w.b === "main" })),
      behind: wts.find((w) => w.behind)?.behind ?? 0,
      repo: repoOf(s.id), isLinked: false,
    }];
  }));
  const opened = (Array.isArray(started) ? started : []).flatMap((t) => (t?.newSpace?.parent ? [t.newSpace] : []));
  for (const sp of opened) git[sp.id] = { repo: repoOf(sp.parent), isLinked: true };
  return {
    ports: Object.fromEntries(DEMO_SHARED.terminals.filter((t) => t.port).map((t) => [t.id, [t.port]])),
    git,
    closed: DEMO_SHARED.closed.map((c) => ({ id: c.id, name: c.name, space: c.space, ago: c.ago })),
  };
};
