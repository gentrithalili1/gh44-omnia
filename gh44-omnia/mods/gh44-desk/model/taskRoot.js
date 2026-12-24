// Pure, so tests/ can load it.
// The agent whose omnia.task label names the shown tab's task, from the terminals alone
// (io/task.js asks twice a second; building the world each time was most of Desk's idle work).
import { getParentOf } from "../lib/agents/leads.js";
import { isAgentTerminal } from "./world.js";

/** @typedef {{ status: "none" } | { status: "root", root: { id: string, labels: Record<string, string> } } | { status: "unknown" }} QuickTaskRoot */

// unknown: the world must tell. The tab's terminal ended, or its agent has a lead (the omnia.lead
// label wins over the terminal that started it), so the tab may stand for another team.
/** @param {{ tab: { kind: string, root?: string, term?: string }, terminals: any[] }} params @returns {QuickTaskRoot} */
export const getQuickTaskRoot = ({ tab, terminals }) => {
  const own = terminals.find((t) => t.state === "live" && t.address === (tab.root ?? tab.term));
  if (!own) return { status: "unknown" };
  if (tab.kind === "shell" && !isAgentTerminal(own)) return { status: "none" };
  if (getParentOf({ address: own.address, parent: own.parent ?? null, labels: own.labels ?? undefined })) return { status: "unknown" };
  return { status: "root", root: { id: own.address, labels: own.labels ?? {} } };
};
