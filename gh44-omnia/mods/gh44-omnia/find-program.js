// What the panel needs to run its node scripts (On-call's service, the Overview tab's headline): where
// node and claude are, the data folder they share, and reading the one JSON line a script prints.
// Herdr's own PATH often lacks node and claude: fnm, nvm and asdf set them up in the login shell.
import { exec, appHome } from "herdr";

// The mod's data folder: tokens, On-call's files, saved headlines.
export const getDataFolder = () => `${appHome()}/hub`;
// The scripts import the panel's .js files, which Node reads as ES modules with a warning.
export const NODE_FLAGS = ["--disable-warning=MODULE_TYPELESS_PACKAGE_JSON"];
export const NO_NODE = "Node.js was not found. Install Node 22 or newer.";

// The login shell's answer, for a program Herdr's own PATH lacks (or its environment): sh -c FROM_LOGIN_SHELL <line>.
export const FROM_LOGIN_SHELL = 'exec "${SHELL:-/bin/zsh}" -lic "$0" 2>/dev/null';
// The real node binary, not a version manager's per-shell shim.
export const NODE_PROBE = ["node", "-p", "process.execPath"];
const CLAUDE_PROBE = ["command", "-v", "claude"];
// Callers add what claude is for: `${NO_CLAUDE_BASE} Install it for the headline.`
export const NO_CLAUDE_BASE = "Claude Code (claude) was not found.";

/** @param {string} text */
export const lastLine = (text) => text.trim().split("\n").pop() ?? "";

// The last lines of a failed command's output, for its error message.
const ERROR_TAIL_LINES = 3;
/** @param {string} output */
export const lastLines = (output) => output.trim().split("\n").slice(-ERROR_TAIL_LINES).join("\n");

/** @param {string | null} text */
export const parseJson = (text) => {
  try {
    return text ? JSON.parse(text) : null;
  } catch {
    return null;
  }
};

// The saved path while it still runs, else Herdr's PATH, else the login shell's.
/** @param {{ saved: string | null, probe: string[] }} params @returns {Promise<string | null>} */
export async function findProgram({ saved, probe }) {
  if (saved && (await exec("test", ["-x", saved])).code === 0) return saved;
  /** @returns {null} */
  const none = () => null;
  const line = probe.join(" ");
  const direct = await exec("sh", ["-c", line]).catch(none);
  const directPath = direct?.code === 0 ? lastLine(direct.stdout) : "";
  if (directPath.startsWith("/")) return directPath;
  const shell = await exec("sh", ["-c", FROM_LOGIN_SHELL, line]).catch(none);
  const path = shell ? lastLine(shell.stdout) : "";
  return path.startsWith("/") ? path : null;
}

// claude: the saved path while it still runs, else found as findProgram finds it.
/** @param {{ saved: string | null }} params */
export const findClaude = ({ saved }) => findProgram({ saved, probe: CLAUDE_PROBE });
