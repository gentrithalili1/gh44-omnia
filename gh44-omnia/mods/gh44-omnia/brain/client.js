// Brain I/O for the panel: the saved setup, and starting or stopping the background watcher under
// herdr-core. The watcher (brain/service/main.mjs) reads GitHub and Linear and asks the model; the
// panel reads the files it writes and hands it the GitHub and Linear tabs' skills.
import { exec, hc, appHome, readTextFile, writeTextFile } from "herdr";
import { readBrainConfig, SERVICE_NAME } from "./config.js";
import { readAlertsFile, readPicksFile } from "./alerts.js";
import { readAgentRuns } from "./agent-runs.js";
import { findNode, findClaude, findGh, sendRequest, touchServiceHeartbeat, lastLine, NODE_FLAGS, NO_NODE } from "../ai/client.js";

const getDataFolder = () => `${appHome()}/hub`;
const getBrainFolder = () => `${getDataFolder()}/brain`;
const getConfigFile = () => `${getBrainFolder()}/config.json`;
const getStatusFile = () => `${getBrainFolder()}/status.json`;
const getAlertsFile = () => `${getBrainFolder()}/alerts.json`;
const getSkillsFile = () => `${getBrainFolder()}/skills.json`;
const getPicksFile = () => `${getBrainFolder()}/picks.json`;
const getAgentRunsFile = () => `${getBrainFolder()}/agent-runs.json`;
const getServiceFile = () => `${appHome()}/mods/gh44-omnia/brain/service/main.mjs`;
const NO_GH = "The GitHub CLI (gh) was not found. Install it and run gh auth login.";

/** @typedef {import("./config.js").BrainConfig} BrainConfig */
/** @typedef {{ status: "error", reason: "failed" | "noNode", message: string }} BrainError */
/**
 * @typedef {{
 *   isRunning: boolean, startedAt: string | null, lastCheckAt: string | null, nextCheckAt: string | null,
 *   lastError: { reason: string, message: string } | null,
 * }} BrainStatus
 */

/** @param {unknown} error */
const toMessage = (error) => (error instanceof Error ? error.message : String(error));

/** @param {string | null} text */
const parseJson = (text) => {
  try {
    return text ? JSON.parse(text) : null;
  } catch {
    return null;
  }
};

/** @returns {Promise<BrainConfig>} */
export async function loadBrainConfig() {
  return readBrainConfig(parseJson(await readTextFile(getConfigFile())));
}

// A file in the Brain folder, written whole; the folder is the user's alone.
/** @param {{ file: string, value: unknown }} params @returns {Promise<BrainError | { status: "success" }>} */
async function writeBrainFile({ file, value }) {
  try {
    const made = await exec("sh", ["-c", 'mkdir -p "$0" && chmod 700 "$1" "$0"', getBrainFolder(), getDataFolder()]);
    if (made.code !== 0) return { status: "error", reason: "failed", message: made.stderr.trim() };
    await writeTextFile(file, `${JSON.stringify(value, null, 2)}\n`, await readTextFile(file));
    return { status: "success" };
  } catch (error) {
    return { status: "error", reason: "failed", message: toMessage(error) };
  }
}

/** @param {BrainConfig} config */
export const saveBrainConfig = (config) => writeBrainFile({ file: getConfigFile(), value: config });

const isServiceLive = async () => {
  const r = await hc(["get", SERVICE_NAME, "--json"]);
  return r.code === 0 && parseJson(r.stdout)?.state === "live";
};

/** @returns {Promise<BrainStatus>} */
export async function loadBrainStatus() {
  const [isRunning, saved] = await Promise.all([isServiceLive(), readTextFile(getStatusFile()).then(parseJson)]);
  const s = saved ?? {};
  return {
    isRunning,
    startedAt: isRunning ? s.startedAt ?? null : null,
    lastCheckAt: s.lastCheckAt ?? null,
    nextCheckAt: isRunning ? s.nextCheckAt ?? null : null,
    lastError: s.lastError ? { reason: String(s.lastError.reason), message: String(s.lastError.message ?? "") } : null,
  };
}

// Starts the watcher unless it runs already. Saves isOn, so Herdr starts it again after a restart.
// claude is optional: without it the watcher judges by its rules alone.
/** @param {BrainConfig} config @returns {Promise<BrainError | { status: "success", config: BrainConfig }>} */
export async function startBrain(config) {
  const node = await findNode(config);
  if (!node) return { status: "error", reason: "noNode", message: NO_NODE };
  const gh = await findGh(config);
  if (!gh) return { status: "error", reason: "failed", message: NO_GH };
  const next = { ...config, isOn: true, nodePath: node, ghPath: gh, claudePath: await findClaude(config) };
  const saved = await saveBrainConfig(next);
  if (saved.status !== "success") return saved;
  if (await isServiceLive()) return { status: "success", config: next };
  const r = await hc(["run", "--bg", "--rm", "--no-parent", "--name", SERVICE_NAME, "--cwd", getBrainFolder(), "--json", "--",
    node, ...NODE_FLAGS, getServiceFile(), "run", "--home", getDataFolder()]);
  if (r.code !== 0) return { status: "error", reason: "failed", message: lastLine(r.stderr) || lastLine(r.stdout) || "hc run failed" };
  return { status: "success", config: next };
}

// Off: saved first (the watcher also stops itself on its next turn), then the watcher ends.
/** @param {BrainConfig} config @returns {Promise<BrainError | { status: "success", config: BrainConfig }>} */
export async function stopBrain(config) {
  const next = { ...config, isOn: false };
  const saved = await saveBrainConfig(next);
  if (saved.status !== "success") return saved;
  if (await isServiceLive()) await hc(["kill", SERVICE_NAME]);
  return { status: "success", config: next };
}

// On when Herdr last closed, and the watcher is gone (a reboot, a crash): start it again.
/** @returns {Promise<BrainError | { status: "success" | "skipped" }>} */
export async function resumeBrain() {
  const config = await loadBrainConfig();
  if (!config.isOn || (await isServiceLive())) return { status: "skipped" };
  const r = await startBrain(config);
  return r.status === "success" ? { status: "success" } : r;
}

/** @returns {Promise<{ checkedAt: string | null, alerts: import("./service/watch.mjs").Alert[] }>} */
export async function loadAlerts() {
  return readAlertsFile(parseJson(await readTextFile(getAlertsFile())));
}

// The model's skill per GitHub PR and Linear issue, by url, for the rows.
/** @returns {Promise<Record<string, import("../row-action.js").ModelPick>>} */
export async function loadPicks() {
  return readPicksFile(parseJson(await readTextFile(getPicksFile())));
}

// The GitHub and Linear tabs' skills and case defaults, for the watcher to pick from.
/** @param {import("./service/verdict.mjs").SkillLists} lists */
export const saveSkillLists = (lists) => writeBrainFile({ file: getSkillsFile(), value: lists });

export const requestCheckNow = () => sendRequest({ folder: getBrainFolder(), name: "check-now" });

export const touchHeartbeat = () => touchServiceHeartbeat(getBrainFolder());

// The agent runs the panel saw (agent-runs.js), for the standup.
export const loadAgentRuns = async () => readAgentRuns(parseJson(await readTextFile(getAgentRunsFile())));

/** @param {import("./agent-runs.js").AgentRun[]} runs */
export const saveAgentRuns = (runs) => writeBrainFile({ file: getAgentRunsFile(), value: { runs } });
