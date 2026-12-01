// The panel's side of a background AI service: finding node and claude, and the files it
// shares with the service in the service's data folder: dropped requests and the heartbeat.
import { exec } from "herdr";

// The service shares .js files with the panel, which Node reads as ES modules with a warning.
export const NODE_FLAGS = ["--disable-warning=MODULE_TYPELESS_PACKAGE_JSON"];
// The login shell's answer, for a program Herdr's own PATH lacks (fnm, nvm, asdf set PATH up there).
const FROM_LOGIN_SHELL = 'exec "${SHELL:-/bin/zsh}" -lic "$0" 2>/dev/null';
export const NO_NODE = "Node.js was not found. Install Node 22 or newer.";

/** @param {string} text */
export const lastLine = (text) => text.trim().split("\n").pop() ?? "";

// A program's absolute path: the saved one while it still runs, else Herdr's PATH, else the login shell's.
/** @param {{ saved: string | null, probe: string[] }} params @returns {Promise<string | null>} */
async function findProgram({ saved, probe }) {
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

// The real node binary, not a version manager's per-shell shim.
/** @param {{ nodePath: string | null }} config */
export const findNode = (config) => findProgram({ saved: config.nodePath, probe: ["node", "-p", "process.execPath"] });
/** @param {{ claudePath: string | null }} config */
export const findClaude = (config) => findProgram({ saved: config.claudePath, probe: ["command", "-v", "claude"] });
/** @param {{ ghPath: string | null }} config */
export const findGh = (config) => findProgram({ saved: config.ghPath, probe: ["command", "-v", "gh"] });

// The service picks a request up within seconds while it waits for its next check.
/** @param {{ folder: string, name: string }} params @returns {Promise<{ status: "error", reason: "failed", message: string } | { status: "success" }>} */
export async function sendRequest({ folder, name }) {
  const r = await exec("sh", ["-c", 'mkdir -p "$0" && : > "$0/$1"', `${folder}/requests`, name]);
  return r.code === 0 ? { status: "success" } : { status: "error", reason: "failed", message: r.stderr.trim() };
}

// Tells the service Herdr is open, so its alerts show as Herdr toasts instead of macOS ones.
/** @param {string} folder */
export const touchServiceHeartbeat = (folder) => exec("sh", ["-c", 'mkdir -p "$0" && touch "$1"', folder, `${folder}/heartbeat`]);
