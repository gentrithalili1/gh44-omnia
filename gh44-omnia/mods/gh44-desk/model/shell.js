// Pure, so tests/ can load it.
// Shell tabs (slice 3.6, desk.js shellIsland): a plain terminal alone on the stage. Its head names
// the terminal, "terminal in <space>", its command, its first port as a chip and Open, which opens
// localhost on that port. Demo mode draws the comp's shell output (DEMO_B.shells) in its place, the
// command line brighter than its output.

/**
 * @typedef {{ id: string, name: string, cmd: string, space: string | null, machine?: string | null }} ShellTerminal
 * @typedef {{ id: string, name: string }} ShellSpace
 * @typedef {{ name: string, place: string, cmd: string, port: number | null, url: string | null }} ShellHead
 * @typedef {{ text: string, isCommand: boolean }} ShellLine
 */

const LOCALHOST = "http://localhost";

// The page Open shows for a port (desk.js: http://localhost:<port>/).
/** @param {number} port */
export const getLocalUrl = (port) => `${LOCALHOST}:${port}/`;

// "terminal in gh44-omnia", or "terminal" when its space is not known.
/** @param {string | null} spaceName */
export const getShellPlace = (spaceName) => (spaceName ? `terminal in ${spaceName}` : "terminal");

// The head of a shell tab: name, place, command, the first port it listens on and Open's page.
// A terminal gone from the lists keeps the head drawable with its address.
/**
 * @param {{ term: string, terminals: ShellTerminal[], spaces: ShellSpace[], ports?: Record<string, number[]> }} params
 * @returns {ShellHead}
 */
export const getShellHead = ({ term, terminals, spaces, ports = {} }) => {
  const t = terminals.find((x) => x.id === term) ?? null;
  const space = t?.space ? spaces.find((s) => s.id === t.space) ?? null : null;
  const port = (ports[term] ?? []).find((p) => Number.isInteger(p) && p > 0) ?? null;
  return {
    name: t?.name || term,
    place: getShellPlace(space?.name ?? null),
    cmd: t?.cmd ?? "",
    port,
    url: port === null ? null : getLocalUrl(port),
  };
};

// The comp's shell output for a demo terminal: the first line is the command (desk.js .shell .cmd).
/** @param {string[] | null | undefined} lines @returns {ShellLine[]} */
export const getShellLines = (lines) => (lines ?? []).map((text, i) => ({ text, isCommand: i === 0 }));

// The space a shell tab's terminal runs in, for the status bar (desk.js renderStatus shell branch).
/** @param {{ term: string | null, terminals: ShellTerminal[] }} params @returns {string | null} */
export const getShellSpace = ({ term, terminals }) => (term ? terminals.find((t) => t.id === term)?.space ?? null : null);
