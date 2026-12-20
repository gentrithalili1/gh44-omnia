// Recently closed: the Claude agents closed in the last day, so a mistaken close is one click
// away. A finished terminal keeps its labels: revive.session is the Claude session Reopen resumes
// (claude --resume), revive.flags its flags, herdr.space and herdr.tab where it was. Pure, so
// tests/ can load it without Herdr.

import { getParentOf, ROLE_LABEL, LEAD_ROLE, LEAD_LABEL } from "./leads.js";
import { getDisplayName, AGENT_NAME_LABEL } from "./names.js";

const CLAUDE = "claude";
const AGENT_LABEL = "revive.agent";
const SESSION_LABEL = "revive.session";
const CWD_LABEL = "revive.cwd";
const FLAGS_LABEL = "revive.flags";
const SPACE_LABEL = "herdr.space";
const TAB_LABEL = "herdr.tab";
// A row's name when it has none of its own.
const CLAUDE_NAME = "Claude";
// A sub agent's number under its lead: its name reads "<n> · <name>", as in the live list.
const NUMBER_LABEL = "omnia.n";
// A lead's count of the sub agents it started, so a restored lead numbers its next one on.
const CHILDREN_LABEL = "omnia.children";
// A space's name when where doesn't say, and the id of a space an agent had no label for.
const UNKNOWN_SPACE = "Unknown space";
const UNLABELED_SPACE_PREFIX = "unlabeled:";
// Kept: the last day's closes, the newest this many; a closed lead counts once and keeps its team.
const CLOSED_KEPT_MS = 24 * 60 * 60 * 1000;
const CLOSED_KEPT_MAX = 5;

/** @typedef {{ address: string, state?: string, parent?: string | null, name?: string | null, cwd?: string, where?: string, finished_ms?: number, labels?: Record<string, string> }} ClosedTerminal */
// lead: its closed lead, the row it sits under. liveLead: its lead still runs (or runs again, its
// session restored under a new address), so it sits under No lead and names it. space: where it was
// (herdr.space); spaceName from where, for a space now gone.
/**
 * @typedef {{ address: string, session: string, name: string, space: string, spaceName: string, tab: string, cwd: string,
 *   finishedAt: number, lead: string | null, liveLead: string | null, labels: Record<string, string>, hcName: string | null }} ClosedAgent
 */
/** @typedef {import("./leads.js").Lead} ClosedLead */
// A sub agent of a closed lead whose session runs again on its own (Herdr's Revive resumed it, out
// of its team): address, the live terminal; lead, its closed lead; n, its number under it.
/** @typedef {{ address: string, lead: string, n: string }} RevivedAgent */

/** @param {ClosedTerminal} t */
const whereOf = (t) => t.where ?? t.labels?.where ?? "";
/** @param {ClosedTerminal} t */
const sessionOf = (t) => t.labels?.[SESSION_LABEL] ?? "";
// A machine's terminal has the address machine/t7: Reopen runs here, so only this computer's.
/** @param {string} address */
const isLocal = (address) => !address.includes("/");
/** @param {ClosedTerminal} t */
const isClosedClaude = (t) => t.state === "finished" && t.labels?.[AGENT_LABEL] === CLAUDE && Boolean(t.labels?.[SESSION_LABEL]);

// What a session was called, from any of its closed terminals, newest first: a terminal Herdr
// revived (claude --resume after a restart) keeps neither the hc name nor omnia.n of the one it
// replaced, and its close is the one kept.
/** @param {ClosedTerminal[]} closed @returns {Map<string, { hcName: string | null, nameLabel: string, n: string }>} */
const getSessionNames = (closed) => {
  /** @type {Map<string, { hcName: string | null, nameLabel: string, n: string }>} */
  const names = new Map();
  for (const t of [...closed].sort((a, b) => (b.finished_ms ?? 0) - (a.finished_ms ?? 0))) {
    const was = names.get(sessionOf(t)) ?? { hcName: null, nameLabel: "", n: "" };
    names.set(sessionOf(t), {
      hcName: was.hcName ?? (t.name || null),
      nameLabel: was.nameLabel || (t.labels?.[AGENT_NAME_LABEL]?.trim() ?? ""),
      n: was.n || (t.labels?.[NUMBER_LABEL] ?? ""),
    });
  }
  return names;
};

// A tab's automatic number ("omnia-v2 / 1"): no name.
const TAB_NUMBER = /^\d*$/;

/**
 * titles: Claude's session titles by session (a /rename, else its own), for agents with no name.
 * @param {{ terminals: ClosedTerminal[], now: number, hidden: string[], titles?: Record<string, string> }} params
 * @returns {{ agents: ClosedAgent[], leads: ClosedLead[], revived: RevivedAgent[] }}
 */
export const getClosedModel = ({ terminals, now, hidden, titles = {} }) => {
  const live = terminals.filter((t) => (t.state ?? "live") === "live");
  const liveSessions = new Set(live.map(sessionOf).filter(Boolean));
  const skipped = new Set([...liveSessions, ...hidden]);
  const closed = terminals.filter((t) => isClosedClaude(t) && isLocal(t.address));
  const sessionNames = getSessionNames(closed);
  const recent = closed
    .filter((t) => !skipped.has(sessionOf(t)) && now - (t.finished_ms ?? 0) <= CLOSED_KEPT_MS)
    .sort((a, b) => (b.finished_ms ?? 0) - (a.finished_ms ?? 0));
  // Newest first, so a session reopened and closed again keeps its last close.
  /** @type {Map<string, ClosedTerminal>} */
  const bySession = new Map();
  for (const t of recent) if (!bySession.has(sessionOf(t))) bySession.set(sessionOf(t), t);
  const kept = keepNewestCloses([...bySession.values()]);
  const closedAt = new Set(kept.map((t) => t.address));
  const liveAt = new Set(live.map((t) => t.address));
  /** @type {Map<string, ClosedTerminal>} */
  const liveBySession = new Map(live.filter((t) => sessionOf(t)).map((t) => [sessionOf(t), t]));
  const sessionAt = new Map(terminals.map((t) => [t.address, sessionOf(t)]));
  // A lead that runs: at its address, or at the one its session was restored to.
  /** @param {string} address */
  const liveOf = (address) => (liveAt.has(address) ? address : liveBySession.get(sessionAt.get(address) || "")?.address ?? null);
  /** @type {ClosedAgent[]} */
  const agents = kept.map((t) => {
    const parent = getParentOf(t);
    const labels = t.labels ?? {};
    const [whereSpace = "", detail = ""] = whereOf(t).split(/ \/ \d+ · | \/ /);
    const spaceName = whereSpace.trim() || UNKNOWN_SPACE;
    // Its name as the live list read it: omnia.name, the hc name, the session's title, a tab's name.
    const was = sessionNames.get(sessionOf(t));
    const hcName = t.name || was?.hcName || null;
    const n = labels[NUMBER_LABEL] || was?.n || "";
    const tabName = TAB_NUMBER.test(detail.trim()) ? "" : detail.trim();
    const name = getDisplayName({ labels, fallback: was?.nameLabel || hcName || titles[sessionOf(t)] || tabName || CLAUDE_NAME });
    return {
      address: t.address, session: sessionOf(t), labels, hcName,
      name: n ? `${n} · ${name}` : name,
      space: labels[SPACE_LABEL] || `${UNLABELED_SPACE_PREFIX}${spaceName}`, spaceName, tab: labels[TAB_LABEL] ?? "", cwd: labels[CWD_LABEL] || t.cwd || "",
      finishedAt: t.finished_ms ?? 0,
      lead: parent && closedAt.has(parent) ? parent : null,
      liveLead: parent && !closedAt.has(parent) ? liveOf(parent) : null,
    };
  });
  /** @type {ClosedLead[]} */
  const leads = agents.filter((a) => a.labels[ROLE_LABEL] === LEAD_ROLE || agents.some((c) => c.lead === a.address))
    .map((a) => ({ address: a.address, space: a.space, name: a.name, followers: agents.filter((c) => c.lead === a.address).map((c) => c.address) }));
  return { agents, leads, revived: getRevived({ closed, closedAt, liveBySession, liveAt }) };
};

// The sub agents of a listed closed lead that run again out of its team: a closed terminal under it
// whose session is live, in a terminal under no live lead. Restoring the lead takes them back.
/**
 * @param {{ closed: ClosedTerminal[], closedAt: Set<string>, liveBySession: Map<string, ClosedTerminal>, liveAt: Set<string> }} params
 * @returns {RevivedAgent[]}
 */
const getRevived = ({ closed, closedAt, liveBySession, liveAt }) => {
  /** @type {Map<string, RevivedAgent>} */
  const revived = new Map();
  for (const t of [...closed].sort((a, b) => (b.finished_ms ?? 0) - (a.finished_ms ?? 0))) {
    const lead = getParentOf(t);
    const now = liveBySession.get(sessionOf(t));
    if (!lead || !closedAt.has(lead) || !now || revived.has(now.address)) continue;
    const nowLead = getParentOf(now);
    if (nowLead && liveAt.has(nowLead)) continue;
    revived.set(now.address, { address: now.address, lead, n: t.labels?.[NUMBER_LABEL] ?? "" });
  }
  return [...revived.values()];
};

// The newest CLOSED_KEPT_MAX closes: a close is an agent whose lead isn't closed too, with every
// closed agent under it. recent: newest first, one per session.
/** @param {ClosedTerminal[]} recent @returns {ClosedTerminal[]} */
const keepNewestCloses = (recent) => {
  const byAddress = new Map(recent.map((t) => [t.address, t]));
  // Its close: the top closed agent up its lead chain; in a lead label loop, the loop's first address.
  /** @param {ClosedTerminal} t */
  const rootOf = (t) => {
    const path = [t.address];
    for (let up = byAddress.get(getParentOf(t) ?? ""); up; up = byAddress.get(getParentOf(up) ?? "")) {
      const loopAt = path.indexOf(up.address);
      if (loopAt >= 0) return path.slice(loopAt).sort()[0];
      path.push(up.address);
    }
    return path[path.length - 1];
  };
  const roots = new Set(recent.filter((t) => rootOf(t) === t.address).slice(0, CLOSED_KEPT_MAX).map((t) => t.address));
  return recent.filter((t) => roots.has(rootOf(t)));
};

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
// A row's time: "4m ago", in its largest unit (the list already says these are closed).
/** @param {{ finishedAt: number, now: number }} params */
export const formatClosedAgo = ({ finishedAt, now }) => {
  const ms = Math.max(0, now - finishedAt);
  if (ms < MINUTE_MS) return "just now";
  if (ms < HOUR_MS) return `${Math.floor(ms / MINUTE_MS)}m ago`;
  return `${Math.floor(ms / HOUR_MS)}h ago`;
};

// The labels a reopened agent gets back: its name, its role, its number under its lead, a lead's
// count of sub agents, and its links. Herdr's and revive's come back on their own; its lead is its
// new parent.
const CARRIED_LABELS = [ROLE_LABEL, AGENT_NAME_LABEL, NUMBER_LABEL, CHILDREN_LABEL];
const LINK_PREFIX = "link.";

// Flags that pick a session: Reopen picks its own, so these go, with their value when they take one.
const SESSION_FLAGS = new Map([["--resume", true], ["-r", true], ["--session-id", true], ["--continue", false], ["-c", false]]);

/** @param {string | undefined} text @returns {string[]} */
const readFlags = (text) => {
  let flags;
  try {
    flags = JSON.parse(text ?? "[]");
  } catch {
    return []; // Not JSON: Claude's defaults.
  }
  if (!Array.isArray(flags) || !flags.every((f) => typeof f === "string")) return [];
  /** @type {string[]} */
  const kept = [];
  for (let i = 0; i < flags.length; i += 1) {
    // --resume=<id> carries its value in the flag.
    const takesValue = SESSION_FLAGS.has(flags[i].split("=", 1)[0]) && flags[i].includes("=") ? false : SESSION_FLAGS.get(flags[i]);
    if (takesValue === undefined) kept.push(flags[i]);
    else if (takesValue) i += 1;
  }
  return kept;
};

// parent: the step it reopens under (an earlier step's old address), null for none. liveLead: a
// step with no parent step whose lead runs: it may reopen under that one. isMoved: it was dragged
// under its lead (an omnia.lead label), so it gets the label again.
/**
 * @typedef {{ address: string, session: string, cwd: string, space: string, tab: string, parent: string | null, liveLead: string | null,
 *   isMoved: boolean, argv: string[], labels: string[], name: string | null }} ReopenStep
 */

/**
 * What Reopen starts: the agent; with scope all, a lead and everything under it, each lead before
 * its agents. One reopened alone has no lead. liveNames: hc names taken by live terminals.
 * @param {{ model: { agents: ClosedAgent[] }, address: string, scope: "all" | "one", liveNames: string[] }} params
 * @returns {ReopenStep[]}
 */
export const getReopenPlan = ({ model, address, scope, liveNames }) => {
  const taken = new Set(liveNames);
  /** @param {ClosedAgent} a @param {string | null} parent @returns {ReopenStep} */
  const step = (a, parent) => ({
    address: a.address, session: a.session, cwd: a.cwd, space: a.space, tab: a.tab, parent, liveLead: parent ? null : a.liveLead,
    isMoved: Boolean(parent) && a.labels[LEAD_LABEL] === parent,
    argv: [CLAUDE, ...readFlags(a.labels[FLAGS_LABEL]), "--resume", a.session],
    labels: Object.entries(a.labels).filter(([k, v]) => v && (CARRIED_LABELS.includes(k) || k.startsWith(LINK_PREFIX))).map(([k, v]) => `${k}=${v}`),
    name: a.hcName && !taken.has(a.hcName) ? a.hcName : null,
  });
  /** @type {Set<string>} */
  const seen = new Set();
  // seen: a lead label loop can't recurse.
  /** @param {ClosedAgent} a @returns {ReopenStep[]} */
  const withTeam = (a) => {
    seen.add(a.address);
    return [step(a, a.address === address ? null : a.lead),
      ...model.agents.filter((c) => c.lead === a.address && !seen.has(c.address)).flatMap(withTeam)];
  };
  const target = model.agents.find((a) => a.address === address);
  if (!target) return [];
  return scope === "all" ? withTeam(target) : [step(target, null)];
};

/**
 * The sub agents a Reopen all takes back without starting them: those of the team that run again
 * on their own (model.revived), each with the labels that put it under its lead's new terminal
 * (the omnia.lead label, since hc sets a parent only at the start, and its number).
 * @param {{ model: { agents: ClosedAgent[], revived?: RevivedAgent[] }, address: string, scope: "all" | "one" }} params
 * @returns {{ address: string, lead: string, labels: string[] }[]}
 */
export const getRejoinPlan = ({ model, address, scope }) => {
  if (scope !== "all" || !model.agents.some((a) => a.address === address)) return [];
  const team = new Set([address]);
  for (let grew = true; grew;) {
    grew = false;
    for (const a of model.agents) if (a.lead && team.has(a.lead) && !team.has(a.address)) { team.add(a.address); grew = true; }
  }
  return (model.revived ?? []).filter((r) => team.has(r.lead))
    .map((r) => ({ address: r.address, lead: r.lead, labels: r.n ? [`${NUMBER_LABEL}=${r.n}`] : [] }));
};

/**
 * The hc run arguments for a step: a pane in that tab (placement: its own, or its new lead's),
 * under its new lead (parent) or none. Under a lead, it ends when the lead does.
 * @param {{ step: ReopenStep, placement: { space: string, tab: string }, parent: string | null }} params
 * @returns {string[]}
 */
export const getReopenArgs = ({ step, placement, parent }) => [
  "run", "--json", "--bg", "--keep", "--cwd", step.cwd,
  "--label", `${SPACE_LABEL}=${placement.space}`, "--label", `${TAB_LABEL}=${placement.tab}`,
  ...(parent ? ["--parent", parent] : ["--no-parent"]),
  // Its number only under a lead: one reopened alone reads as its name.
  ...step.labels.filter((l) => parent || !l.startsWith(`${NUMBER_LABEL}=`)).flatMap((l) => ["--label", l]),
  ...(parent && step.isMoved ? ["--label", `${LEAD_LABEL}=${parent}`] : []),
  ...(step.name ? ["--name", step.name] : []),
  "--", ...step.argv,
];

// hc ls --all --json lists finished terminals without their labels or finish time: the ones worth
// an hc get are this computer's finished Claude terminals.
/** @param {string} text @returns {string[]} */
export const readClosedCandidates = (text) => {
  try {
    const terminals = JSON.parse(text)?.terminals;
    if (!Array.isArray(terminals)) return [];
    return terminals
      .filter((t) => t?.state === "finished" && typeof t.address === "string" && isLocal(t.address) && String(t.agent ?? "").startsWith(CLAUDE))
      .map((t) => t.address);
  } catch {
    return [];
  }
};

/** @typedef {{ id: string, name: string, machine: string | null, parent?: string | null }} ClosedSpace */

/** @typedef {import("./groupAgents.js").AgentRow} ClosedRow */
/** @typedef {import("./groupAgents.js").AgentGroup} ClosedGroup */

// The closed list's groups with each closed lead's agents under it, as a live lead's sub-agents
// are, in every view: a row whose closed lead is in the same group moves under it, nested as deep
// as the team goes. A child names neither its lead (it sits under it) nor its space, unless that
// differs from its lead's.
/** @param {{ groups: ClosedGroup[], model: { agents: ClosedAgent[], leads: ClosedLead[] } }} params @returns {ClosedGroup[]} */
export const nestClosedGroups = ({ groups, model }) => {
  const leadOf = new Map(model.agents.map((a) => [a.address, a.lead]));
  /** @param {ClosedRow} r */
  const addressOf = (r) => (r.kind === "lead" ? r.lead.address : r.agent.address);
  /** @param {ClosedRow} r */
  const spaceOf = (r) => (r.kind === "lead" ? r.lead.space : r.agent.space);
  /** @param {ClosedRow[]} rows @returns {ClosedRow[]} */
  const flatten = (rows) => rows.flatMap((r) => [r, ...(r.kind === "lead" ? flatten(r.children) : [])]);
  /** @param {ClosedGroup} g @returns {ClosedGroup} */
  const nest = (g) => {
    const flat = flatten(g.rows);
    const here = new Set(flat.map(addressOf));
    // Its parent here: its closed lead when that row is in this group too.
    /** @param {ClosedRow} r */
    const parentHere = (r) => {
      const lead = leadOf.get(addressOf(r)) ?? null;
      return lead && here.has(lead) && lead !== addressOf(r) ? lead : null;
    };
    /** @type {Set<string>} */
    const seen = new Set();
    // parentSpace: its parent row's space, null at the top.
    /** @param {ClosedRow} r @param {string | null} parentSpace @returns {ClosedRow} */
    const build = (r, parentSpace) => {
      const address = addressOf(r);
      seen.add(address);
      const isCross = parentSpace === null ? r.isCross : spaceOf(r) !== parentSpace;
      const children = flat.filter((c) => parentHere(c) === address && !seen.has(addressOf(c))).map((c) => build(c, spaceOf(r)));
      if (r.kind === "lead") return { ...r, isCross, children };
      if (children.length === 0) return { ...r, isCross, lead: parentSpace === null ? r.lead : null };
      const lead = model.leads.find((l) => l.address === address) ?? { address, space: r.agent.space, name: address, followers: [] };
      return { kind: "lead", lead, isCross, children, followers: [] };
    };
    const rows = flat.filter((r) => !parentHere(r)).map((r) => build(r, null));
    // A lead label loop has no top: its rows show flat.
    for (const r of flat) if (!seen.has(addressOf(r))) rows.push(build(r, null));
    const groups = g.groups.map(nest);
    const count = flatten(rows).length + groups.reduce((n, x) => n + x.count, 0);
    return { ...g, rows, groups, count };
  };
  return groups.map(nest);
};

// Herdr's spaces, then the gone ones its closed agents were in, named as they were (where).
/** @param {{ agents: ClosedAgent[], spaces: ClosedSpace[] }} params @returns {ClosedSpace[]} */
export const getClosedSpaces = ({ agents, spaces }) => {
  const known = new Set(spaces.map((s) => s.id));
  /** @type {Map<string, ClosedSpace>} */
  const gone = new Map();
  for (const a of agents) if (!known.has(a.space) && !gone.has(a.space)) gone.set(a.space, { id: a.space, name: a.spaceName, machine: null });
  return [...spaces, ...gone.values()];
};

// The sessions a closed list names by title: its agents with no name of their own.
/** @param {{ agents: ClosedAgent[] }} model @returns {string[]} */
export const getUntitledSessions = (model) => model.agents
  .filter((a) => !a.labels[AGENT_NAME_LABEL]?.trim() && !a.hcName).map((a) => a.session);

// readSessionTitles' input: "<session>\t<transcript line>" per session, the line its last /rename
// (custom-title) or else its last ai-title. Returns the titles by session.
/** @param {string} text @returns {Record<string, string>} */
export const readSessionTitles = (text) => {
  /** @type {Record<string, string>} */
  const titles = {};
  for (const row of text.split("\n")) {
    const cut = row.indexOf("\t");
    if (cut < 0) continue;
    try {
      const entry = JSON.parse(row.slice(cut + 1));
      const title = String(entry?.customTitle ?? entry?.aiTitle ?? "").trim();
      if (title) titles[row.slice(0, cut)] = title;
    } catch {
      // Not a whole JSON line (a transcript mid-write): no title for it.
    }
  }
  return titles;
};

// hc run --json's answer: the reopened terminal's address, or null.
/** @param {string} stdout @returns {string | null} */
export const readReopenedAddress = (stdout) => {
  try {
    const address = JSON.parse(stdout)?.address;
    return typeof address === "string" && address ? address : null;
  } catch {
    return null; // Not JSON: hc said why on stderr.
  }
};

// A live Claude agent as the list last saw it: enough to name it in a toast and reopen it.
/** @typedef {{ address: string, session: string, name: string, lead: string | null, leadName: string | null }} SeenAgent */

// The agents gone since the last look, each worth an Undo toast. A lead's agents die with it, at
// once or a moment later (recent: the leads closed a moment ago): its one toast stands for them
// (its Undo reopens them all).
/** @param {{ before: SeenAgent[], after: SeenAgent[], recent: string[] }} params @returns {SeenAgent[]} */
export const getJustClosed = ({ before, after, recent }) => {
  const live = new Set(after.map((a) => a.address));
  const gone = before.filter((a) => !live.has(a.address));
  const leadsGone = new Set([...gone.map((a) => a.address), ...recent]);
  return gone.filter((a) => !(a.lead && leadsGone.has(a.lead)));
};

// A live Claude agent's session on this computer, or null: what an Undo toast reopens.
/** @param {ClosedTerminal} t @returns {string | null} */
export const getLiveSession = (t) => ((t.state ?? "live") === "live" && isLocal(t.address) && t.labels?.[AGENT_LABEL] === CLAUDE && sessionOf(t)) || null;

// Whether Reopen must not start: a step's session is live again, or was started after its last
// close (startedAt: session → when Reopen started it), so a second claude --resume would race it.
/** @param {{ steps: { session: string, finishedAt: number }[], liveSessions: Set<string>, startedAt: Map<string, number> }} params */
export const isReopenBusy = ({ steps, liveSessions, startedAt }) =>
  steps.some((s) => liveSessions.has(s.session) || (startedAt.get(s.session) ?? -Infinity) > s.finishedAt);

// A closing lead's team: every live agent under it at the last look (its agents', too), whose
// sessions Undo waits to see finished, so the lead comes back with them.
/** @param {{ lead: string, seen: SeenAgent[] }} params @returns {string[]} */
export const getTeamSessions = ({ lead, seen }) => {
  const inTeam = new Set([lead]);
  /** @type {string[]} */
  const sessions = [];
  for (let found = [lead]; found.length > 0;) {
    const next = seen.filter((a) => a.lead && found.includes(a.lead) && !inTeam.has(a.address));
    for (const a of next) { inTeam.add(a.address); sessions.push(a.session); }
    found = next.map((a) => a.address);
  }
  return sessions;
};

// The team's sessions not yet shown finished: Undo waits on these (up to a time limit).
/** @param {{ team: string[], finished: Set<string> }} params @returns {string[]} */
export const getPendingTeam = ({ team, finished }) => team.filter((s) => !finished.has(s));
