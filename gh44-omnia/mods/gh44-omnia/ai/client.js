// The panel's side of a background AI service: finding node and claude, and the files it
// shares with the service in the service's data folder: dropped requests and the heartbeat, and its tokens.
import { exec, writeTextFile } from "herdr";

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

/** @param {unknown} error */
export const toMessage = (error) => (error instanceof Error ? error.message : String(error));

// A file's or command's JSON; null when there is none or it is broken.
/** @param {string | null} text */
export const parseJson = (text) => {
  try {
    return text ? JSON.parse(text) : null;
  } catch {
    return null;
  }
};

const MINUTE_MS = 60_000;
const HOUR_MS = 3_600_000;
// "just now", "4m ago", "2h ago"; null without a time.
/** @param {string | null} iso */
export const formatAgo = (iso) => {
  const ms = Date.now() - Date.parse(iso ?? "");
  if (!Number.isFinite(ms)) return null;
  if (ms < MINUTE_MS) return "just now";
  return ms < HOUR_MS ? `${Math.round(ms / MINUTE_MS)}m ago` : `${Math.round(ms / HOUR_MS)}h ago`;
};

// A token kept only once it works: written to its own pending file (two saves at once can't swap
// tokens) in a folder only the user can read (700), locked to 600, checked by `check` with that
// file's path, then moved in place. A failed step removes the pending file and returns its error.
/**
 * @template {{ status: "success" }} T
 * @template {{ status: "error" }} E
 * @param {{ folder: string, file: string, content: string, check: (pending: string) => Promise<T | E> }} params
 * @returns {Promise<T | E | { status: "error", reason: "failed", message: string }>}
 */
export async function saveSecretFile({ folder, file, content, check }) {
  const pending = `${file}.${Date.now()}-${Math.random().toString(36).slice(2)}.pending`;
  /** @template F @param {F} failure @returns {Promise<F>} */
  const fail = async (failure) => {
    await exec("rm", ["-f", pending]);
    return failure;
  };
  /** @param {string} message */
  const failed = (message) => fail({ status: /** @type {const} */ ("error"), reason: /** @type {const} */ ("failed"), message });
  try {
    const made = await exec("sh", ["-c", 'mkdir -p "$0" && chmod 700 "$0"', folder]);
    if (made.code !== 0) return await failed(made.stderr.trim());
    await writeTextFile(pending, content, null);
    const locked = await exec("chmod", ["600", pending]);
    if (locked.code !== 0) return await failed(locked.stderr.trim());
    const r = await check(pending);
    if (r.status !== "success") return await fail(r);
    const moved = await exec("mv", ["-f", pending, file]);
    if (moved.code !== 0) return await failed(moved.stderr.trim());
    return r;
  } catch (error) {
    return await failed(toMessage(error));
  }
}

// The service picks a request up within seconds while it waits for its next check.
/** @param {{ folder: string, name: string }} params @returns {Promise<{ status: "error", reason: "failed", message: string } | { status: "success" }>} */
export async function sendRequest({ folder, name }) {
  const r = await exec("sh", ["-c", 'mkdir -p "$0" && : > "$0/$1"', `${folder}/requests`, name]);
  return r.code === 0 ? { status: "success" } : { status: "error", reason: "failed", message: r.stderr.trim() };
}

// Tells the service Herdr is open, so its alerts show as Herdr toasts instead of macOS ones.
/** @param {string} folder */
export const touchServiceHeartbeat = (folder) => exec("sh", ["-c", 'mkdir -p "$0" && touch "$1"', folder, `${folder}/heartbeat`]);
