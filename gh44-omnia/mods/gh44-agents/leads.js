// Leads: an agent that started sub-agents (omnia-child: Herdr records it as their parent) leads
// them. hc sets a parent once, at start, so a drag in the sidebar moves an agent with a label:
// omnia.lead=<lead> puts it under that lead, omnia.lead=none takes it from its hc parent. The crown,
// its row in By status and the By lead view come from that lead. An agent started as a lead (the New
// agent box, omnia-work --lead) or that started its first child (omnia-child) carries
// omnia.role=lead: it is a lead from the start, with no agents yet. One without that label whose
// children are gone is a plain agent again. Pure, so tests/ can load it without Herdr.

import { SHARED_KEYS } from "./stores.js";
import { getLabelRank } from "./ranks.js";

// Where the lead brief lives, beside this file: what a lead does and how it reports. omnia-child
// (bin/) reads it too, when an agent becomes a lead by starting its first child.
export const LEAD_BRIEF_FILE = "mods/gh44-agents/lead-brief.md";
// Used only when the brief file cannot be read.
const FALLBACK_BRIEF = "You are a lead now. Never do the work yourself: every piece goes to a child agent (omnia-child --name <piece> \"<brief>\"). Report status to me as one short line per child: status emoji, child, PR and next step.";

/** @typedef {{ address: string, space: string, name: string, followers: string[] }} Lead */
/** @typedef {{ address: string, space: string, title: string }} LeadAgent */
/** @typedef {{ address: string, parent?: string | null, state?: string, labels?: Record<string, string> }} ParentedTerminal */

// The label a drag sets on an agent: its lead's address, or NO_LEAD to leave its hc parent.
export const LEAD_LABEL = SHARED_KEYS.leadLabel;
const NO_LEAD = "none";
// The label that makes an agent a lead, with or without agents under it.
export const ROLE_LABEL = SHARED_KEYS.roleLabel;
export const LEAD_ROLE = SHARED_KEYS.leadRole;
export const LEAD_ROLE_LABEL = `${ROLE_LABEL}=${LEAD_ROLE}`;

// Its lead: the label when set, else the terminal that started it.
/** @param {ParentedTerminal} terminal @returns {string | null} */
export const getParentOf = (terminal) => {
  const label = terminal.labels?.[LEAD_LABEL];
  if (label === NO_LEAD) return null;
  return label || terminal.parent || null;
};

// The sub-agents under a row as its tree shows them (in order, each with its parent): each one's
// siblings, its parent's sub-agents with their ranks. A drag of one orders it among them.
/**
 * @param {{ tree: { address: string, parent: string | null, labels?: Record<string, string> }[] }} params
 * @returns {Map<string, import("./ranks.js").RankedRow[]>}
 */
export const getSubRowSiblings = ({ tree }) => {
  /** @type {Map<string | null, import("./ranks.js").RankedRow[]>} */
  const byParent = new Map();
  for (const s of tree) byParent.set(s.parent, [...(byParent.get(s.parent) ?? []), { id: s.address, rank: getLabelRank(s.labels) }]);
  return new Map(tree.map((s) => [s.address, byParent.get(s.parent) ?? []]));
};

// Claude Code keeps reporting working after its turn ends while a background shell runs, e.g. a
// lead's `hc wait` on a working child: that is the child's work, so the agent itself is idle.
const SHELLS_ONLY_MSG = /^\d+ shells? still running$/;
/** @param {{ status: string, report?: { msg?: string | null } | null }} params @returns {string} */
export const getOwnStatus = ({ status, report = null }) => (status === "working" && SHELLS_ONLY_MSG.test(report?.msg ?? "") ? "idle" : status);

// A closed lead's team: every live terminal under it, its agents' too, by hc parent or by label.
// hc ends its own children with the lead; dragged-in ones and those started to outlive it stay
// unless stopped. seen: a lead label loop can't spin.
/** @param {{ lead: string, terminals: ParentedTerminal[] }} params @returns {string[]} */
export const getTeamToStop = ({ lead, terminals }) => {
  const live = terminals.filter((t) => (t.state ?? "live") === "live");
  const seen = new Set([lead]);
  /** @type {string[]} */
  const team = [];
  for (let found = [lead]; found.length > 0;) {
    const next = live.filter((t) => !seen.has(t.address) && found.includes(getParentOf(t) ?? ""));
    for (const t of next) { seen.add(t.address); team.push(t.address); }
    found = next.map((t) => t.address);
  }
  return team;
};

/** @param {{ agents: LeadAgent[], terminals: ParentedTerminal[] }} params @returns {{ leads: Lead[], leadOf: Map<string, string> }} */
export const getLeadModel = ({ agents, terminals }) => {
  /** @type {Map<string, string[]>} */
  const childrenOf = new Map();
  for (const t of terminals) {
    const parent = getParentOf(t);
    if (!parent || (t.state && t.state !== "live")) continue;
    childrenOf.set(parent, [...(childrenOf.get(parent) ?? []), t.address]);
  }
  const labeledLeads = new Set(terminals.filter((t) => t.labels?.[ROLE_LABEL] === LEAD_ROLE).map((t) => t.address));
  /** @type {Lead[]} */
  const leads = agents.filter((a) => childrenOf.has(a.address) || labeledLeads.has(a.address))
    .map((a) => ({ address: a.address, space: a.space, name: a.title, followers: childrenOf.get(a.address) ?? [] }));
  /** @type {Map<string, string>} */
  const leadOf = new Map(leads.flatMap((l) => l.followers.map((f) => /** @type {[string, string]} */ ([f, l.address]))));
  return { leads, leadOf };
};

// The count next to a lead's name: its agents (rows under it) and its sub-agents (its tree), each
// once. A pinned sub-agent is in both.
/** @param {{ rows: string[], subAgents: string[] }} params @returns {number} */
export const getLeadCount = ({ rows, subAgents }) => new Set([...rows, ...subAgents]).size;

// A lead's first message: the lead brief, then its topic (the task as typed), so it leads from the start.
/** @param {{ task: string, brief: string | null }} params */
export const getLeadPrompt = ({ task, brief }) => {
  const rules = brief?.trim() || FALLBACK_BRIEF;
  return task.trim() ? `${rules}\n\nYour topic: ${task.trim()}` : `${rules}\n\nAsk me what to lead.`;
};

// A machine's terminal has the address machine/t7: moves stay on this computer, like omnia-child.
/** @param {string} address */
const isLocal = (address) => !address.includes("/");

/**
 * The label that moves an agent under a lead (to), or out of its lead (to: null). A lead can't go
 * under itself or under one of its own agents.
 * @param {{ terminals: ParentedTerminal[], agent: string, to: string | null }} params
 * @returns {{ status: "move", from: string | null, label: string } | { status: "same" | "cycle" | "remote" | "unknown" }}
 */
export const getLeadMove = ({ terminals, agent, to }) => {
  if (!isLocal(agent) || (to && !isLocal(to))) return { status: "remote" };
  const byAddress = new Map(terminals.map((t) => [t.address, t]));
  const terminal = byAddress.get(agent);
  if (!terminal) return { status: "unknown" };
  const from = getParentOf(terminal);
  if (from === to) return { status: "same" };
  /** @type {Set<string>} */
  const seen = new Set();
  for (let at = to; at && !seen.has(at); at = getParentOf(byAddress.get(at) ?? { address: at })) {
    if (at === agent) return { status: "cycle" };
    seen.add(at);
  }
  // Back under its hc parent, or out with no hc parent: no label needed.
  const value = to === null ? (terminal.parent ? NO_LEAD : "") : (terminal.parent === to ? "" : to);
  return { status: "move", from, label: `${LEAD_LABEL}=${value}` };
};

/** @typedef {{ address: string, name: string }} NamedAgent */

// Quotes would end the tag's attribute.
/** @param {NamedAgent} a */
const named = (a) => (a.name && a.name !== a.address ? `${a.address} (${a.name.replace(/"/g, "'")})` : a.address);

/**
 * The notes a move sends, as hc tags its messages. The agent reports to its new lead with hc send.
 * A moved agent is the lead's by label, not an hc child: hc wait --children skips it, but its hc
 * send to the lead ends the lead's wait, and hc still sends its blocked and exit notes to its old
 * hc parent.
 * @param {{ agent: NamedAgent, to: NamedAgent | null, from: NamedAgent | null }} params
 * @returns {{ terminal: string, text: string }[]}
 */
export const getMoveNotes = ({ agent, to, from }) => {
  /** @type {{ terminal: string, text: string }[]} */
  const notes = [];
  if (to) {
    notes.push({
      terminal: agent.address,
      text: `<hc from="${named(to)}" reach="hc send ${to.address} when done or stuck">You now report to ${named(to)}, your lead. `
        + `Send it a one-line status now with hc send ${to.address} "<status>", and again when done or stuck.</hc>`,
    });
    notes.push({
      terminal: to.address,
      text: `<hc from="omnia">${named(agent)} now reports to you${from ? `, moved from ${named(from)}` : ""}. It is in your team by its ${LEAD_LABEL} label, `
        + `not as an hc child: hc wait --children skips it (its hc send to you still ends your wait). Follow it with hc read ${agent.address} and hc wait ${agent.address}.</hc>`,
    });
  } else if (from) {
    notes.push({
      terminal: agent.address,
      text: `<hc from="omnia">You no longer report to ${named(from)}. Carry on with your task; report here, in this session.</hc>`,
    });
  }
  if (from) {
    notes.push({
      terminal: from.address,
      text: `<hc from="omnia">${named(agent)} no longer reports to you${to ? `; it now reports to ${named(to)}` : ""}. Drop it from your status report and ignore hc's notes about it.</hc>`,
    });
  }
  return notes;
};
