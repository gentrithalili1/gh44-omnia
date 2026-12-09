// New agent's repos folder in hub/new-agent.json text. Pure, so tests/ can load it without Herdr.
import { toRecord } from "./guards.js";

/** @param {string} text @returns {Record<string, unknown>} */
const parse = (text) => {
  try {
    return toRecord(JSON.parse(text));
  } catch {
    return {};
  }
};

/** @param {string | null} text @returns {string | null} */
export const readReposFolder = (text) => {
  const folder = text ? parse(text).reposFolder : null;
  return typeof folder === "string" && folder.trim() ? folder : null;
};

// The file's next text with the folder set, written under ~ when it is in the home folder.
/** @param {{ text: string | null, folder: string, userHome: string }} params */
export const setReposFolder = ({ text, folder, userHome }) => {
  const homeFolder = userHome.replace(/\/$/, "");
  const short = folder === homeFolder ? "~" : folder.startsWith(`${homeFolder}/`) ? `~${folder.slice(homeFolder.length)}` : folder;
  return `${JSON.stringify({ ...(text ? parse(text) : {}), reposFolder: short }, null, 2)}\n`;
};
