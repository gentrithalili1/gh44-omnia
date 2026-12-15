// hub/new-agent.json: the New agent box's recent and pinned repos and folded folders, read by the
// box and written in order (changeNewAgentFile).

import { notify, shared, setShared, exec, appHome, readTextFile, writeTextFile } from "herdr";
import { listAgents, isDemo, getWorld } from "./live.js";
import { readNewAgentSettings, changeNewAgentSettings, getSeedRecent } from "./newAgent.js";

const NEW_AGENT_SETTINGS_STORE = "omnia.agents.new.settings";

const getNewAgentFile = () => `${appHome()}/hub/new-agent.json`;

// The New agent settings as last read or written; empty until the file is read.
/** @returns {import("./newAgent.js").NewAgentSettings} */
export const getNewAgentSettings = () => (isDemo() ? readDemoSettings() : /** @type {any} */ (shared(NEW_AGENT_SETTINGS_STORE)) ?? readNewAgentSettings(null));

// Demo mode's made-up settings; the real file is neither read nor written while it is on.
const readDemoSettings = () => readNewAgentSettings(JSON.stringify(getWorld().newAgentFile));

// Reads hub/new-agent.json; with no recent list yet, seeds one from the open spaces' repos.
/** @param {{ readSpaceRepos: () => import("./newAgent.js").SpaceRepo[] }} params @returns {Promise<import("./newAgent.js").NewAgentSettings>} */
export async function loadNewAgentSettings({ readSpaceRepos }) {
  if (isDemo()) return readDemoSettings();
  const settings = readNewAgentSettings(await readTextFile(getNewAgentFile()).catch(() => null));
  setShared(NEW_AGENT_SETTINGS_STORE, settings);
  if (settings.hasRecent) return settings;
  const repos = getSeedRecent({ spaceRepos: readSpaceRepos(), agents: listAgents() });
  if (repos.length === 0) return settings;
  await changeNewAgentFile({ kind: "seedRecent", repos });
  return getNewAgentSettings();
}

// The last queued write: each change reads the file only after the one before it wrote, so two quick
// toggles don't race on the same text and fail the second write's check.
/** @type {Promise<void>} */
let newAgentFileWrites = Promise.resolve();

// Writes a change to hub/new-agent.json (omnia-work and setup.sh read its repos folder too).
/** @param {import("./newAgent.js").SettingsChange} change @returns {Promise<void>} */
export function changeNewAgentFile(change) {
  if (isDemo()) return Promise.resolve();
  newAgentFileWrites = newAgentFileWrites.then(() => writeNewAgentChange(change));
  return newAgentFileWrites;
}

/** @param {import("./newAgent.js").SettingsChange} change */
async function writeNewAgentChange(change) {
  try {
    await exec("mkdir", ["-p", `${appHome()}/hub`]);
    const before = await readTextFile(getNewAgentFile());
    const next = changeNewAgentSettings({ text: before, change });
    await writeTextFile(getNewAgentFile(), next, before);
    setShared(NEW_AGENT_SETTINGS_STORE, readNewAgentSettings(next));
  } catch (error) {
    notify({ title: "Could not save the New agent settings", body: String(error), level: "warning" });
  }
}
