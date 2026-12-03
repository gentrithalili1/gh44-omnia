// Leads: an agent that started sub-agents (herdr-child: Herdr records it as their parent) leads
// them. The crown, the Leads group and the By lead view come from that alone: no labels. A lead
// whose children are gone is a plain agent again. Pure, so tests/ can load it without Herdr.

const SKILL = "gh44-make-lead";

/** @typedef {{ address: string, space: string, name: string, followers: string[] }} Lead */
/** @typedef {{ address: string, space: string, title: string }} LeadAgent */
/** @typedef {{ address: string, parent?: string | null, state?: string }} ParentedTerminal */

/** @param {{ agents: LeadAgent[], terminals: ParentedTerminal[] }} params @returns {{ leads: Lead[], leadOf: Map<string, string> }} */
export const getLeadModel = ({ agents, terminals }) => {
  /** @type {Map<string, string[]>} */
  const childrenOf = new Map();
  for (const t of terminals) {
    if (!t.parent || (t.state && t.state !== "live")) continue;
    childrenOf.set(t.parent, [...(childrenOf.get(t.parent) ?? []), t.address]);
  }
  /** @type {Lead[]} */
  const leads = agents.filter((a) => childrenOf.has(a.address))
    .map((a) => ({ address: a.address, space: a.space, name: a.title, followers: childrenOf.get(a.address) ?? [] }));
  /** @type {Map<string, string>} */
  const leadOf = new Map(leads.flatMap((l) => l.followers.map((f) => /** @type {[string, string]} */ ([f, l.address]))));
  return { leads, leadOf };
};

// A lead's first message: the skill with its topic (the task as typed), so it leads from the start.
/** @param {{ task: string }} params */
export const getLeadPrompt = ({ task }) => `/${SKILL} ${task}`.trim();
