// setup.sh talks to the panel through two files in hub/, since a shell cannot reach shared():
// it reads setup-state.json to pre-fill its questions, and writes setup-answers.json for the
// panel to apply and remove. `herdr-app do gh44-omnia.setup-state` / `gh44-omnia.setup-apply`.
import { appHome, exec, readTextFile, writeTextFile, shared } from "herdr";
import { getSettings, getSetupState, applySetupAnswers } from "./settings.js";
import { loadInstalledSkills, setOmniaSidebar } from "./actions.js";
import { OMNIA_SIDEBAR_STORE, isOmniaSidebarOn } from "./omnia-sidebar.js";

const getStateFile = () => `${appHome()}/hub/setup-state.json`;
const getAnswersFile = () => `${appHome()}/hub/setup-answers.json`;

/** @param {string} text @returns {unknown} */
const parseAnswers = (text) => {
  try {
    return JSON.parse(text);
  } catch {
    // A broken answers file applies nothing; it is removed like a good one.
    return {};
  }
};

/** @param {{ readSaved: () => unknown }} params */
export async function writeSetupState({ readSaved }) {
  const installedSkills = await loadInstalledSkills();
  const state = {
    ...getSetupState(getSettings({ saved: readSaved(), installedSkills })),
    sidebar: isOmniaSidebarOn(shared(OMNIA_SIDEBAR_STORE)),
  };
  const file = getStateFile();
  const text = `${JSON.stringify(state, null, 2)}\n`;
  await exec("mkdir", ["-p", `${appHome()}/hub`]);
  try {
    await writeTextFile(file, text, await readTextFile(file));
  } catch {
    // Another panel (a second window) wrote it in between: write over what is there now.
    await writeTextFile(file, text, await readTextFile(file));
  }
}

// Applies setup.sh's answers when there are any, then writes the new state for it to read back.
/** @param {{ readSaved: () => unknown, writeSaved: (settings: Record<string, unknown>) => void }} params */
export async function applySetupAnswersFile({ readSaved, writeSaved }) {
  const file = getAnswersFile();
  const text = await readTextFile(file);
  if (text === null) return;
  const answers = parseAnswers(text);
  writeSaved(applySetupAnswers({ saved: readSaved(), answers, installedSkills: await loadInstalledSkills() }));
  const sidebar = answers && typeof answers === "object" && "sidebar" in answers ? answers.sidebar : undefined;
  if (typeof sidebar === "boolean" && sidebar !== isOmniaSidebarOn(shared(OMNIA_SIDEBAR_STORE))) setOmniaSidebar(sidebar);
  await exec("rm", ["-f", file]);
  await writeSetupState({ readSaved });
}
