// Leads: an agent that started sub-agents (omnia-child: Herdr records it as their parent) leads
// them. The crown, the Leads group and the By lead view come from that alone: no labels. A lead
// whose children are gone is a plain agent again. Pure, so tests/ can load it without Herdr.

// Where the lead brief lives, beside this file: what a lead does and how it reports. omnia-child
// (bin/) reads it too, when an agent becomes a lead by starting its first child.
export const LEAD_BRIEF_FILE = "mods/gh44-agents/lead-brief.md";
// Used only when the brief file cannot be read.
const FALLBACK_BRIEF = "You are a lead now. Never do the work yourself: every piece goes to a child agent (omnia-child --name <piece> \"<brief>\"). Report status to me as a table.";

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

// A lead's first message: the lead brief, then its topic (the task as typed), so it leads from the start.
/** @param {{ task: string, brief: string | null }} params */
export const getLeadPrompt = ({ task, brief }) => {
  const rules = brief?.trim() || FALLBACK_BRIEF;
  return task.trim() ? `${rules}\n\nYour topic: ${task.trim()}` : `${rules}\n\nAsk me what to lead.`;
};
