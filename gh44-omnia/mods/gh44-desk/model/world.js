// Pure, so tests/ can load it.
// One Desk world from Herdr's live lists (05 §3.3, spike 0.2 changes 1 and 2): members come from
// terminals() (sub-agents without a pane are there, not in agents()); agents() only joins pane,
// space, tab, title and pinned by address; spaces() gives names, branches and machines. io/live.js
// reads the real lists, model/demo.js makes the comp's world in the same shapes.
import { getMemberState, STATE_RANK } from "./states.js";
import { getTeamMembers, getLabel, getRootOf } from "./team.js";
import { getLogo } from "./logos.js";
import { SPACE_HUES } from "./tokens.js";
import { HUES } from "../lib/spaces/spaceColors.js";

const SPACE_LABEL = "herdr.space";
const REVIVE_AGENT_LABEL = "revive.agent";

// Herdr's space colors (shared("space.colors"): a theme color name or gh44-spaces' hex) → Desk hue
// names, from gh44-spaces' own list (Seafoam → seafoam).
/** @type {Record<string, string>} */
const HUE_OF_COLOR = Object.fromEntries(HUES.map((h) => [h.id, h.label.toLowerCase()]));
// Spaces with no color take these in turn, as gh44-spaces offers them.
const DEFAULT_HUES = HUES.map((h) => h.label.toLowerCase());
export const LOCAL_MACHINE = "local";

/**
 * @typedef {{ agent?: boolean, key?: string, name?: string | null, icon?: string | null, tint?: boolean }} LiveProgram
 * @typedef {{ address: string, name?: string | null, parent?: string | null, state?: string, status?: string | null,
 *   report?: import("./states.js").Report | null, status_ms?: number | null, created_ms?: number | null, labels?: Record<string, string> | null,
 *   argv?: string[] | null, cwd?: string | null, program?: LiveProgram | null }} LiveTerminal
 * @typedef {{ address: string, pane?: string | null, space: string, tab?: string | null, title?: string | null,
 *   pane_name?: string | null, pinned?: boolean, program?: LiveProgram | null }} LiveAgent
 * @typedef {{ id: string, name: string, branch?: string | null, machine?: string | null, tabs?: { id: string, name: string }[] }} LiveSpace
 * @typedef {{ pane: string, branch?: string | null }} LivePane
 * @typedef {{ terminals: LiveTerminal[], agents: LiveAgent[], spaces: LiveSpace[], panes?: LivePane[],
 *   spaceColors?: Record<string, string> | null, quiet?: string[] | null, now: number }} LiveInput
 * @typedef {{ id: string, name: string, branch: string | null, machine: string, hue: string, index: number }} DeskSpace
 * @typedef {{ id: string, name: string, n: number | null, label: string, lead: string | null, root: string,
 *   isLeadRole: boolean, rank?: number | null, space: string | null, branch: string | null, pane: string | null, isPinned: boolean,
 *   state: string, reason: string | null, msg: string | null, since: number | null, labels: Record<string, string>,
 *   logo?: import("./logos.js").DeskLogo }} DeskMember
 * @typedef {{ spaces: DeskSpace[], members: DeskMember[], now: number }} DeskWorld
 */

// The render checks' probe agents (tools/desk-shot.sh, docs/redesign/spikes/c4/probe-agent.sh
// reports app "probe"): live Desk never lists them; demo mode maps them to the comp's team.
const PROBE_APP = "probe";
/** @param {any} t A terminal of terminals() or an agent of agents(). */
export const isProbeTerminal = (t) => t?.app === PROBE_APP || t?.agent === PROBE_APP
  || t?.report?.app === PROBE_APP || t?.report?.agent === PROBE_APP || t?.program?.agent === PROBE_APP;

// The render checks' scratch spaces: named desk-shot (desk-shot-<home> for a second scratch home),
// or holding only probe agents. Live Desk never lists them (round 8).
const PROBE_SPACE = /^desk-shot(-|$)/;
/** @param {{ space: { name: string, tabs?: { id: string }[] }, panes: { tab: string, terminal: string | null, app?: string | null }[] }} params */
export const isProbeSpace = ({ space, panes }) => {
  if (PROBE_SPACE.test(space.name)) return true;
  const tabs = new Set((space.tabs ?? []).map((t) => t.id));
  const own = panes.filter((p) => tabs.has(p.tab) && p.terminal);
  return own.length > 0 && own.every(isProbeTerminal);
};

// An agent: its program reports a status to hc, or Herdr knows it as one, or Omnia started it.
/** @param {LiveTerminal} t */
export const isAgentTerminal = (t) => Boolean(t.report) || Boolean(t.program?.agent) || Boolean(t.labels?.[REVIVE_AGENT_LABEL]);

// A space color as a Desk hue: a hue name as is, Herdr's color names and hex through the table.
/** @param {{ color: string | null | undefined, index: number }} params */
export const getSpaceHue = ({ color, index }) => {
  if (color && SPACE_HUES.includes(color)) return color;
  const mapped = color ? HUE_OF_COLOR[color] : null;
  return mapped ?? DEFAULT_HUES[index % DEFAULT_HUES.length];
};

/** @param {LiveInput} input @returns {DeskWorld} */
export const getDeskWorld = ({ terminals, agents, spaces, panes = [], spaceColors = null, quiet = null, now }) => {
  const agentOf = new Map(agents.map((a) => [a.address, a]));
  const branchOfPane = new Map(panes.map((p) => [p.pane, p.branch ?? null]));
  const quietSet = new Set(quiet ?? []);
  /** @type {DeskSpace[]} */
  const deskSpaces = spaces.map((s, index) => ({
    id: s.id,
    name: s.name,
    branch: s.branch ?? null,
    machine: s.machine ?? LOCAL_MACHINE,
    hue: getSpaceHue({ color: spaceColors?.[s.id], index }),
    index,
  }));
  const spaceById = new Map(deskSpaces.map((s) => [s.id, s]));
  const live = terminals.filter((t) => (t.state ?? "live") === "live" && isAgentTerminal(t));
  // A paned agent's title or pane name stands in when its terminal has no name. Round 7 item 1:
  // before its session has a title, its tab's name, unless Herdr numbered the tab, then its
  // program's, as gh44-agents names a row; its bare address only when it has none of these.
  const tabName = new Map(spaces.flatMap((s) => s.tabs ?? []).map((tab) => [tab.id, tab.name]));
  /** @param {LiveAgent | undefined} a */
  const wordsOf = (a) => {
    const tab = a?.tab ? tabName.get(a.tab) ?? "" : "";
    return (/^\d*$/.test(tab) ? a?.program?.name : tab) || null;
  };
  const named = live.map((t) => {
    const a = agentOf.get(t.address);
    return { ...t, name: t.name || a?.pane_name || a?.title || wordsOf(a) || t.address };
  });
  const team = getTeamMembers({ terminals: named });
  const teamOf = new Map(team.map((m) => [m.id, m]));
  // Its own space: its pane's, else the herdr.space label omnia-child sets.
  /** @param {string} id */
  const ownSpace = (id) => {
    const space = agentOf.get(id)?.space ?? live.find((t) => t.address === id)?.labels?.[SPACE_LABEL] ?? null;
    return space && spaceById.has(space) ? space : null;
  };
  /** @type {DeskMember[]} */
  const members = live.map((t) => {
    const m = /** @type {import("./team.js").TeamMember} */ (teamOf.get(t.address));
    const root = getRootOf({ members: team, id: m.id }) ?? m.id;
    // A paneless child without a space label sits in its lead's space, then its root's.
    const space = ownSpace(m.id) ?? (m.lead ? ownSpace(m.lead) : null) ?? ownSpace(root);
    const a = agentOf.get(m.id);
    // hc leaves status_ms null until an agent reports its first state (a fresh start, a revived
    // agent, a program without hooks): it has been in that state since its terminal started.
    const state = getMemberState({ status: t.status, report: t.report, labels: t.labels, statusMs: t.status_ms ?? t.created_ms ?? null, isQuiet: quietSet.has(m.id) });
    return {
      ...m,
      label: getLabel(m),
      root,
      space,
      branch: (a?.pane ? branchOfPane.get(a.pane) : null) ?? (space ? spaceById.get(space)?.branch ?? null : null),
      pane: a?.pane ?? null,
      isPinned: Boolean(a?.pinned),
      labels: t.labels ?? {},
      logo: getLogo(a?.program ?? t.program),
      ...state,
    };
  });
  // Round 8 item 8: ranked first by rank (a drag sets omnia.rank, gh44-agents' order), unranked
  // after in Herdr's order. Ranks only compare within a group, and a group keeps this order.
  const ordered = members.map((m, i) => ({ m, i })).sort((a, b) => (a.m.rank ?? Infinity) - (b.m.rank ?? Infinity) || a.i - b.i).map(({ m }) => m);
  return { spaces: deskSpaces, members: ordered, now };
};

/** @param {{ world: DeskWorld, id: string | null | undefined }} params */
export const getMember = ({ world, id }) => (id ? world.members.find((m) => m.id === id) ?? null : null);

// The team roots of one space, in member order.
/** @param {{ world: DeskWorld, space: string }} params */
export const getSpaceRoots = ({ world, space }) => world.members.filter((m) => m.root === m.id && m.space === space);

// Members whose space is not in spaces() (gone, or on a machine not connected): shown last.
/** @param {{ world: DeskWorld }} params */
export const getLooseRoots = ({ world }) => world.members.filter((m) => m.root === m.id && m.space === null);

// The most urgent of a list (comp worst()): blocked, needs, working, quiet, done, idle.
/** @param {{ members: DeskMember[] }} params */
export const getWorst = ({ members }) => members.reduce(
  (/** @type {DeskMember | null} */ worst, m) => (!worst || STATE_RANK[m.state] < STATE_RANK[worst.state] ? m : worst),
  null,
);

// Agents per state word (quiet counts as working), for tooltips and the status bar.
/** @param {{ members: { state: string }[] }} params */
export const getStateCounts = ({ members }) => {
  const counts = { working: 0, needs: 0, blocked: 0, done: 0, idle: 0 };
  for (const m of members) counts[/** @type {keyof typeof counts} */ (m.state === "quiet" ? "working" : m.state)] += 1;
  return counts;
};

// "1 need you · 1 blocked · 3 working · 1 done" (comp O.countsLine), zeros left out.
/** @param {{ members: { state: string }[] }} params */
export const getCountsLine = ({ members }) => {
  const c = getStateCounts({ members });
  return [
    c.needs ? `${c.needs} need you` : "",
    c.blocked ? `${c.blocked} blocked` : "",
    c.working ? `${c.working} working` : "",
    c.done ? `${c.done} done` : "",
    c.idle ? `${c.idle} idle` : "",
  ].filter(Boolean).join(" · ");
};
