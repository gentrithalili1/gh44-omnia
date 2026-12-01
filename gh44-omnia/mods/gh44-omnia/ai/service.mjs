// The service's side of a background AI service (On-call, Brain): its JSON files, the panel's
// dropped requests, whether the panel's heartbeat is fresh, and a macOS notification for when Herdr
// is closed. Runs under plain Node, so it does not import herdr.
import { readdir, rm, stat, readFile, writeFile, rename, mkdir } from "node:fs/promises";
import { execFile } from "node:child_process";
import { join, dirname } from "node:path";

/** @param {unknown} error */
export const toMessage = (error) => (error instanceof Error ? error.message : String(error));

/** @param {number} ms */
export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// A JSON file's value; null when it is missing or broken.
/** @param {string} path */
export async function readJson(path) {
  try {
    return JSON.parse(await readFile(path, "utf8"));
  } catch {
    return null;
  }
}

// Written to a temp file first, so the panel never reads half a file. Readable only by the user.
/** @param {string} path @param {unknown} value */
export async function writeJson(path, value) {
  await mkdir(dirname(path), { recursive: true });
  const temp = `${path}.${process.pid}.tmp`;
  await writeFile(temp, `${JSON.stringify(value, null, 2)}\n`, { mode: 0o600 });
  await rename(temp, path);
}

// The panel touches the heartbeat while Herdr runs; older than this, alerts go to macOS instead.
const HEARTBEAT_STALE_MS = 45_000;
const OSASCRIPT = "/usr/bin/osascript";

// The panel's requests in a folder, taken (deleted) as they are read: their file names.
/** @param {string} folder @returns {Promise<string[]>} */
export async function takeRequests(folder) {
  const names = await readdir(folder).catch(() => []);
  await Promise.all(names.map((name) => rm(join(folder, name), { force: true })));
  return names;
}

// Herdr is open: the panel touched the heartbeat file lately.
/** @param {string} file */
export async function isHeartbeatFresh(file) {
  const beat = await stat(file).catch(() => null);
  return Boolean(beat) && Date.now() - (beat?.mtimeMs ?? 0) < HEARTBEAT_STALE_MS;
}

// A macOS notification; a failure is ignored, like a notification nobody sees.
/** @param {{ title: string, subtitle: string, body: string, isSoundOn: boolean }} params */
export async function showMacNotification({ title, subtitle, body, isSoundOn }) {
  const script = `display notification ${JSON.stringify(body)} with title ${JSON.stringify(title)} subtitle ${JSON.stringify(subtitle)}${isSoundOn ? ' sound name "Glass"' : ""}`;
  await new Promise((resolve) => execFile(OSASCRIPT, ["-e", script], () => resolve(null)));
}
