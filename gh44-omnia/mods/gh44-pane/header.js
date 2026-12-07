// The pane header's facts: what a pane is called, whether it runs an agent or a lead, and the
// folder shown beside the name. Pure, so tests/ can load it without Herdr.

// Copied from gh44-agents (names.js, leads.js): a mod can't import another mod's files.
export const AGENT_NAME_LABEL = "omnia.name";
export const ROLE_LABEL = "omnia.role";
export const LEAD_ROLE = "lead";

// A program that sets no title leaves the terminal's address ("t16"), which isn't a name.
const ADDRESS_TITLE = /^(?:[\w.-]+\/)?t\d+(?:r[0-9a-z]+)?$/;

/** @typedef {"agent" | "terminal" | "mod"} PaneKind */

/** @param {{ terminal: string | null, program?: { agent?: boolean } | null }} pane @returns {PaneKind} */
export const getPaneKind = (pane) => {
  if (!pane.terminal) return "mod";
  return pane.program?.agent ? "agent" : "terminal";
};

/** @param {{ labels: Record<string, string> | undefined }} params */
export const isLead = ({ labels }) => labels?.[ROLE_LABEL] === LEAD_ROLE;

// An agent: the name someone gave it (omnia.name), the pane's name, then its own title.
// A terminal: the pane's name, then its program ("zsh"), then "Terminal".
/**
 * @param {{
 *   pane: { terminal: string | null, name: string | null, title: string, program?: { name?: string, agent?: boolean, shell?: boolean } | null },
 *   labels: Record<string, string> | undefined,
 * }} params
 */
export const getPaneTitle = ({ pane, labels }) => {
  const title = pane.title && pane.title !== pane.terminal && !ADDRESS_TITLE.test(pane.title) ? pane.title : null;
  const kind = getPaneKind(pane);
  if (kind === "agent") return labels?.[AGENT_NAME_LABEL]?.trim() || pane.name || title || pane.program?.name || "Agent";
  if (kind === "mod") return pane.name || pane.title || "Panel";
  return pane.name || pane.program?.name || title || "Terminal";
};

// The folder beside the name: ~ for the home folder, then the branch.
/** @param {{ cwd: string | null, branch: string | null, home: string }} params */
export const getPaneFolder = ({ cwd, branch, home }) => {
  if (!cwd) return "";
  const folder = cwd === home ? "~" : cwd.startsWith(`${home}/`) ? `~${cwd.slice(home.length)}` : cwd;
  return branch ? `${folder} · ${branch}` : folder;
};
