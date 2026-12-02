// Brain I/O for the panel: the saved setup, and starting or stopping the background service under
// herdr-core. The service (brain/service/main.mjs) reads GitHub and Linear; the panel reads the
// files it writes.
import { exec, hc, appHome, readTextFile, writeTextFile } from "herdr";
import { readBrainConfig, SERVICE_NAME } from "./config.js";
import { readSnapshot } from "./service/watch.mjs";
import { readIssueSnapshot } from "./service/watch-linear.mjs";
import { readVerdicts } from "./service/verdict.mjs";
import { findNode, findClaude, findGh, sendRequest, lastLine, toMessage, parseJson, NODE_FLAGS, NO_NODE } from "../ai/client.js";

const getDataFolder = () => `${appHome()}/hub`;
const getBrainFolder = () => `${getDataFolder()}/brain`;
const getConfigFile = () => `${getBrainFolder()}/config.json`;
const getStatusFile = () => `${getBrainFolder()}/status.json`;
const getSnapshotFile = () => `${getBrainFolder()}/snapshot.json`;
const getLinearSnapshotFile = () => `${getBrainFolder()}/linear-snapshot.json`;
const getVerdictsFile = () => `${getBrainFolder()}/verdicts.json`;
const getSkillsFile = () => `${getBrainFolder()}/skills.json`;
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
/**
 * @typedef {{ snapshot: import("./service/watch.mjs").Snapshot | null, issues: import("./service/watch-linear.mjs").IssueSnapshot | null,
 *   verdicts: Record<string, import("./service/verdict.mjs").Verdict> }} BrainFiles
 */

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

// Starts the service unless it runs already. Saves isOn, so Herdr starts it again after a restart.
// claude is optional: without it the Assist tab gives the rules' reasons.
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

// Off: saved first (the service also stops itself on its next turn), then the service ends.
/** @param {BrainConfig} config @returns {Promise<BrainError | { status: "success", config: BrainConfig }>} */
export async function stopBrain(config) {
  const next = { ...config, isOn: false };
  const saved = await saveBrainConfig(next);
  if (saved.status !== "success") return saved;
  if (await isServiceLive()) await hc(["kill", SERVICE_NAME]);
  return { status: "success", config: next };
}

// On when Herdr last closed, and the service is gone (a reboot, a crash): start it again.
/** @returns {Promise<BrainError | { status: "success" | "skipped" }>} */
export async function resumeBrain() {
  const config = await loadBrainConfig();
  if (!config.isOn || (await isServiceLive())) return { status: "skipped" };
  const r = await startBrain(config);
  return r.status === "success" ? { status: "success" } : r;
}

export const requestCheckNow = () => sendRequest({ folder: getBrainFolder(), name: "check-now" });

// The GitHub and Linear tabs' skills the model picks from (brain/picks.js getSkillLists).
/** @param {import("./service/verdict.mjs").SkillLists} lists */
export const saveSkillLists = (lists) => writeBrainFile({ file: getSkillsFile(), value: lists });

// What the service wrote at its last check: my PRs and review requests, my Linear issues and the
// model's verdicts. A missing or broken file reads as none.
/** @returns {Promise<BrainFiles>} */
export async function loadBrainFiles() {
  const [snapshot, issues, verdicts] = await Promise.all([getSnapshotFile(), getLinearSnapshotFile(), getVerdictsFile()].map(async (file) => parseJson(await readTextFile(file))));
  return { snapshot: readSnapshot(snapshot), issues: readIssueSnapshot(issues), verdicts: readVerdicts(verdicts) };
}
