// New agent's settings, in hub/new-agent.json so Omnia's agent commands (bin/omnia-work,
// bin/omnia-child) read them too: { "reposFolder": "~/Programming" }. setup.sh asks for it.
import { appHome, home, exec, readTextFile, writeTextFile } from "herdr";
import { readReposFolder, setReposFolder } from "./repos-folder.js";

const getFile = () => `${appHome()}/hub/new-agent.json`;

/** @returns {Promise<string | null>} */
export async function loadReposFolder() {
  return readReposFolder(await readTextFile(getFile()));
}

/** @typedef {{ status: "success" } | { status: "failed", message: string }} SaveOutcome */

/** @param {string} folder @returns {Promise<SaveOutcome>} */
export async function saveReposFolder(folder) {
  try {
    await exec("mkdir", ["-p", `${appHome()}/hub`]);
    const before = await readTextFile(getFile());
    await writeTextFile(getFile(), setReposFolder({ text: before, folder, userHome: home() }), before);
    return { status: "success" };
  } catch (error) {
    return { status: "failed", message: String(error) };
  }
}
