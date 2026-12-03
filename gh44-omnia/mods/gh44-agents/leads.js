// Leads: a Claude session that follows some agents, in any space, on any machine. Two kinds:
// - made: its terminal has omnia.role=lead (and omnia.lead.name), set by Make lead or the New
//   agent box's "Start as lead". Each agent it follows has omnia.lead=<the lead's address as seen
//   from the agent's machine>: its bare id on the same machine, else "<machine>/<id>", "local/<id>"
//   for this computer.
// - auto: an agent with live children (the sub-agents it started with herdr-child). Its children
//   are its followers; agents dragged onto it get omnia.lead too.
// An agent follows at most one lead; a lead whose tab closed is gone, and its agents have no lead
// again. The mod also starts new agents (the New agent box); those wait in a pending list until
// their tab shows, so they get their labels. Pure, so tests/ can load it without Herdr.
import { AGENT_NAME_LABEL, getDisplayName } from "./names.js";

export const ROLE_LABEL = "omnia.role";
export const NAME_LABEL = "omnia.lead.name";
export const FOLLOW_LABEL = "omnia.lead";
const LEAD_ROLE = "lead";
// This computer, as a label read on another machine names it.
const LOCAL_MACHINE = "local";
const SKILL = "gh44-make-lead";
const PENDING_PREFIX = "pending:";
// A new agent's tab shows within this (from when its folder is known), and its Claude reports a status within READY_MS.
const OPEN_MS = 30_000;
const READY_MS = 90_000;

/** @typedef {"ready" | "starting" | "failed"} LeadState */
/** @typedef {"noTab" | "closed" | "noAgent" | "noLabel" | "noWork"} LeadFailure */
// isAuto: a lead only because it has children; it has no lead labels to take off.
/** @typedef {{ address: string, space: string, name: string, state: LeadState, followers: string[], isAuto?: boolean }} Lead */
/** @typedef {{ address: string, space: string, title: string }} LeadAgent */
/** @typedef {{ address: string, labels?: Record<string, string>, parent?: string | null, state?: string }} LabeledTerminal */
/**
 * A new agent the mod started and is waiting for. Where it opens: a tab in `space`, or (from
 * herdr-open-work) a pane whose folder is `folder`, null while that script still runs ("opening").
 * terminal: its terminal once labeled. knownTabs / knownTerminals: what was there before the
 * start; it is a new one. isNamed: someone typed its name (else it gets an automatic one).
 * @typedef {{ id: string, name: string, isNamed?: boolean, task?: string, lead?: string | null, asLead?: boolean,
 *   space: string | null, folder?: string | null, status: "opening" | "starting" | "failed", reason?: LeadFailure,
 *   startedAt: number, terminal: string | null, knownTabs?: string[], knownTerminals?: string[] }} PendingNew
 */
/**
 * A new agent being started, shown under its lead.
 * @typedef {{ address: string, lead: string, space: string, name: string, state: "starting" | "failed", reason?: LeadFailure, pendingId: string, terminal: string | null, knownTabs: string[] }} PendingAgent
 */
/** @typedef {{ terminal: string, labels: string[] }} LabelChange */

// "vps/t7" -> "t7": labels hold ids local to their machine.
/** @param {string} address */
export const getLocalId = (address) => address.slice(address.lastIndexOf("/") + 1);
/** @param {string} address */
const getMachine = (address) => (address.includes("/") ? address.slice(0, address.lastIndexOf("/")) : null);

// How `address` (as the app names it) reads on machine `from` (null: this computer).
/** @param {{ from: string | null, address: string }} params */
export const getRelativeAddress = ({ from, address }) => {
  const machine = getMachine(address);
  return machine === from ? getLocalId(address) : `${machine ?? LOCAL_MACHINE}/${getLocalId(address)}`;
};

// Back: a value read on machine `from` -> the address as the app names it.
/** @param {{ from: string | null, value: string }} params */
export const resolveRelativeAddress = ({ from, value }) => {
  if (!value.includes("/")) return from ? `${from}/${value}` : value;
  const machine = getMachine(value);
  return machine === LOCAL_MACHINE ? getLocalId(value) : `${machine}/${getLocalId(value)}`;
};

// The label on `follower` that names `lead`.
/** @param {{ lead: string | null, follower: string }} params */
export const getFollowLabel = ({ lead, follower }) => `${FOLLOW_LABEL}=${lead ? getRelativeAddress({ from: getMachine(follower), address: lead }) : ""}`;

/** @param {{ agents: LeadAgent[], terminals: LabeledTerminal[] }} params @returns {{ leads: Lead[], leadOf: Map<string, string> }} */
export const getLeadModel = ({ agents, terminals }) => {
  const labels = new Map(terminals.map((t) => [t.address, t.labels ?? {}]));
  const labelsOf = (/** @type {string} */ address) => labels.get(address) ?? {};
  /** @type {Map<string, string[]>} */
  const childrenOf = new Map();
  for (const t of terminals) {
    if (!t.parent || (t.state && t.state !== "live")) continue;
    childrenOf.set(t.parent, [...(childrenOf.get(t.parent) ?? []), t.address]);
  }
  const isMade = (/** @type {string} */ address) => labelsOf(address)[ROLE_LABEL] === LEAD_ROLE;
  const isLead = (/** @type {string} */ address) => isMade(address) || childrenOf.has(address);
  /** @type {Lead[]} */
  const leads = agents.filter((a) => isLead(a.address)).map((a) => ({
    address: a.address, space: a.space, name: getDisplayName({ labels: labelsOf(a.address), fallback: labelsOf(a.address)[NAME_LABEL] || a.title }), state: "ready",
    followers: [], ...(isMade(a.address) ? {} : { isAuto: true }),
  }));
  /** @type {Map<string, string>} */
  const leadOf = new Map();
  const follow = (/** @type {string} */ follower, /** @type {Lead | undefined} */ lead) => {
    if (!lead || leadOf.has(follower) || lead.address === follower) return;
    lead.followers.push(follower);
    leadOf.set(follower, lead.address);
  };
  // A label wins over a parent: someone moved it.
  for (const a of agents) {
    const follows = labelsOf(a.address)[FOLLOW_LABEL];
    if (!follows || isLead(a.address)) continue;
    const leadAddress = resolveRelativeAddress({ from: getMachine(a.address), value: follows });
    follow(a.address, leads.find((l) => l.address === leadAddress));
  }
  for (const lead of leads) for (const child of childrenOf.get(lead.address) ?? []) if (!isMade(child)) follow(child, lead);
  return { leads, leadOf };
};

// The lead's first message: the skill and its name.
/** @param {{ name: string }} params */
export const getLeadPrompt = ({ name }) => `/${SKILL} "${name.replaceAll('"', "")}"`;

// Making one agent a lead: the session itself becomes the lead (no new tab). It stops following
// any lead, and the skill's message loads the lead role in it.
/** @param {{ terminal: string, name: string }} params @returns {{ labels: LabelChange[], message: string }} */
export const getPromotePlan = ({ terminal, name }) => ({
  labels: [{ terminal, labels: [`${ROLE_LABEL}=${LEAD_ROLE}`, `${NAME_LABEL}=${name}`, `${FOLLOW_LABEL}=`] }],
  message: getLeadPrompt({ name }),
});

// The session keeps running; only the labels go.
/** @param {{ lead: { address: string, followers: string[] } }} params @returns {LabelChange[]} */
export const getStopLabels = ({ lead }) => [
  { terminal: lead.address, labels: [`${ROLE_LABEL}=`, `${NAME_LABEL}=`] },
  ...lead.followers.map((f) => ({ terminal: f, labels: [`${FOLLOW_LABEL}=`] })),
];

// A new agent's labels: the lead it follows, its name, and a lead's own labels when it starts as one.
/** @param {{ terminal: string, lead?: string | null, name: string, asLead?: boolean }} params @returns {LabelChange[]} */
export const getNewAgentLabels = ({ terminal, lead = null, name, asLead = false }) => [{
  terminal,
  labels: [
    ...(asLead ? [`${ROLE_LABEL}=${LEAD_ROLE}`, `${NAME_LABEL}=${name}`] : lead ? [getFollowLabel({ lead, follower: terminal })] : []),
    `${AGENT_NAME_LABEL}=${name}`,
  ],
}];

// The new agents being started under a lead, for the rows under it.
/** @param {{ pending: PendingNew[] }} params @returns {PendingAgent[]} */
export const getPendingAgents = ({ pending }) => pending.filter((p) => p.lead && p.space).map((p) => ({
  address: `${PENDING_PREFIX}${p.id}`, lead: p.lead ?? "", space: p.space ?? "", name: p.name,
  state: p.status === "failed" ? /** @type {const} */ ("failed") : /** @type {const} */ ("starting"),
  pendingId: p.id, terminal: p.terminal, knownTabs: p.knownTabs ?? [], ...(p.reason ? { reason: p.reason } : {}),
}));

/** @param {{ cwd: string | null | undefined, folder: string }} params */
const isInFolder = ({ cwd, folder }) => Boolean(cwd) && (cwd === folder || String(cwd).startsWith(`${folder.replace(/\/+$/, "")}/`));

/**
 * What a new agent needs next: label its terminal, be ready, fail, or wait. Its terminal is in a
 * new tab of its space named after it, or (opened in a folder) a new pane in that folder. Ready
 * once it is an agent (agentAddresses); a failed one that came up after all is ready too.
 * claimed: terminals other pending entries took.
 * @param {{ pending: PendingNew, now: number, spaces: { id: string, tabs: { id: string, name: string }[] }[], panes: { tab: string, terminal: string | null, cwd?: string | null }[], agentAddresses: Set<string>, claimed?: Set<string> }} params
 * @returns {{ kind: "label", terminal: string } | { kind: "ready" } | { kind: "fail", reason: LeadFailure } | { kind: "wait" }}
 */
export const getPendingStep = ({ pending, now, spaces, panes, agentAddresses, claimed = new Set() }) => {
  const isUp = (/** @type {string} */ terminal) => agentAddresses.has(terminal);
  if (pending.status === "opening") return { kind: "wait" };
  if (pending.status !== "starting") return pending.terminal && isUp(pending.terminal) ? { kind: "ready" } : { kind: "wait" };
  const age = now - pending.startedAt;
  if (!pending.terminal) {
    const isFree = (/** @type {{ terminal: string | null }} */ p) => Boolean(p.terminal) && !claimed.has(/** @type {string} */ (p.terminal));
    const folder = pending.folder;
    let terminal;
    if (folder) {
      const known = new Set(pending.knownTerminals ?? []);
      terminal = panes.find((p) => isFree(p) && !known.has(/** @type {string} */ (p.terminal)) && isInFolder({ cwd: p.cwd, folder }))?.terminal;
    } else {
      const known = new Set(pending.knownTabs ?? []);
      const tabs = new Set((spaces.find((s) => s.id === pending.space)?.tabs ?? []).filter((t) => !known.has(t.id) && t.name === pending.name).map((t) => t.id));
      terminal = panes.find((p) => tabs.has(p.tab) && isFree(p))?.terminal;
    }
    if (terminal) return { kind: "label", terminal };
    return age > OPEN_MS ? { kind: "fail", reason: "noTab" } : { kind: "wait" };
  }
  if (isUp(pending.terminal)) return { kind: "ready" };
  if (!panes.some((p) => p.terminal === pending.terminal)) return { kind: "fail", reason: "closed" };
  return age > READY_MS ? { kind: "fail", reason: "noAgent" } : { kind: "wait" };
};
