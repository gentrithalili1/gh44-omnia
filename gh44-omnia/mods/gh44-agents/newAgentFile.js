// hub/new-agent.json: the New agent box's recent and pinned repos and folded folders, read by the
// box and written in order (changeNewAgentFile).

import { notify, setShared, exec, appHome, readTextFile, writeTextFile } from "herdr";
import { readNewAgentSettings, changeNewAgentSettings } from "./newAgent.js";

// Shared by the box and its menu.
export const NEW_AGENT_SETTINGS_STORE = "omnia.agents.new.settings";

export const getNewAgentFile = () => `${appHome()}/hub/new-agent.json`;

// The last queued write: each change reads the file only after the one before it wrote, so two quick
// toggles don't race on the same text and fail the second write's check.
/** @type {Promise<void>} */
let newAgentFileWrites = Promise.resolve();

// Writes a change to hub/new-agent.json (omnia-work and setup.sh read its repos folder too).
/** @param {import("./newAgent.js").SettingsChange} change @returns {Promise<void>} */
export function changeNewAgentFile(change) {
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
