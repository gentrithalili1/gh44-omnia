// Pasted images reach a new agent as files: the box writes each PNG to a temporary folder the
// moment it is pasted, and its token's text names the file ([Image #2: /…/image-2.png]), so the
// path is in the task whatever happens to the token. Claude opens it with Read and a lead can hand
// the same path to its children. Pure, so tests/ can load it without Herdr.

// A pasted image in the task: its number and its file.
const IMAGE_FILE = /\[Image #\d+: ([^\]\n]+)\]/g;
export const IMAGE_NOTE = "Each [Image #n: path] is an image I pasted: open it with Read.";

// The task Claude gets: each pasted image renumbered in its order in the task, trimmed, and a
// note on how to open them. An [Image #n] with no file (typed by hand) stays as typed.
/** @param {string} task */
export function getImageTask(task) {
  let as = 0;
  const text = task.replace(IMAGE_FILE, (_m, file) => `[Image #${(as += 1)}: ${file}]`).trim();
  return as === 0 ? text : `${text}\n\n${IMAGE_NOTE}`;
}

// The task without the images' paths, for the agent's name and branch.
/** @param {string} task */
export const withoutImagePaths = (task) => task.replace(/\[Image #(\d+): [^\]\n]+\]/g, "[Image #$1]");

// How a start's new agent is known: the address its start printed (omnia-child), its tab in its
// space (not one of the space's tabs before the start), or the folder it opened in (omnia-work, a row).
/** @typedef {{ kind: "address", address: string } | { kind: "tab", space: string, knownTabs: string[] } | { kind: "folder", folder: string }} AgentMatch */
/** @typedef {{ address: string, space: string | null, tab: string | null, cwd: string | null, isLocal: boolean }} SeenNewAgent */

/** @param {string | null} path */
const trimFolder = (path) => path?.replace(/\/+$/, "") ?? null;

// The agent a start made, matched exactly; null until it shows. Only an agent on this computer
// that was not there before the start (known) can be it.
/** @param {{ known: string[], agents: SeenNewAgent[], match: AgentMatch }} params @returns {string | null} */
export const getNewAgent = ({ known, agents, match }) => {
  if (match.kind === "address") return agents.find((a) => a.address === match.address)?.address ?? null;
  const before = new Set(known);
  const fresh = agents.filter((a) => !before.has(a.address) && a.isLocal);
  switch (match.kind) {
    case "tab": return fresh.find((a) => a.space === match.space && a.tab !== null && !match.knownTabs.includes(a.tab))?.address ?? null;
    case "folder": return fresh.find((a) => trimFolder(a.cwd) === trimFolder(match.folder))?.address ?? null;
    default: {
      /** @type {never} */
      const unknownMatch = match;
      return unknownMatch;
    }
  }
};
