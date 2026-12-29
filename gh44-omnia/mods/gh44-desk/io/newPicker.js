// The New picker at work (model/newPicker.js): open it under the New button or beside the rail's +,
// (⌘N opens it too), and run a pick: the repo's main checkout as a space, or the space it already
// has (io/openSpaces.js), or New work with the place picked. A folder pick outlives the picker, so the tab row runs it
// (io/rowActions.js). Demo mode opens nothing in Herdr. Thin.
import { run, openOverlay, checking, home, pickFolder } from "herdr";
import { readPick } from "../model/newPicker.js";
import { getRepoMain } from "../model/newWork.js";
import { getMenuPoint } from "../model/menus.js";
import { writeStore } from "./shared.js";
import { isDemo } from "./live.js";
import { closeRowMenu, queueRowAction } from "./rowActions.js";
import { openNewWork, readNwSourcesSeen, writeReposFolder, loadNwSources } from "./newWork.js";
import { showToast } from "./toasts.js";
import { openFolderAsSpace } from "./openSpaces.js";

export const NEW_MENU_KEY = "new:";
// The overlay's box: the panel and room for its shadow; the list scrolls inside it.
export const PICKER_BOX = { width: 392, height: 560 };
// Where ⌘N and a machine's New space open it: under the sidebar's head, whatever the pointer is on.
export const KEY_SPOT = { x: 8, y: 44 };

// press: a render-check scene opens it as if tab was pressed on the first match.
/** @param {{ spot: import("../model/menus.js").MenuSpot | null, query?: string, press?: "tab" | null }} params */
export const openNewPicker = ({ spot, query = "", press = null }) => {
  if (checking()) return;
  closeRowMenu();
  const id = openOverlay({
    mod: "gh44-desk", kind: "popup", frame: "none", ...PICKER_BOX, at: spot ? getMenuPoint({ spot, width: PICKER_BOX.width }) : "pointer",
    props: { part: "newPicker", query, ...(press ? { press } : {}) },
  });
  writeStore({ name: "menuKey", value: NEW_MENU_KEY });
  writeStore({ name: "menuOverlay", value: id });
};

// ↵ or a click on a row. The picker is closed already.
/** @param {{ value: string, query: string }} params */
export const runPick = ({ value, query }) => {
  const pick = readPick(value);
  switch (pick.kind) {
    case "work":
      openNewWork({ text: query.trim() || null });
      return;
    case "folder":
      queueRowAction({ kind: "openFolderSpace" });
      return;
    case "reposFolder":
      queueRowAction({ kind: "chooseReposFolder" });
      return;
    case "space":
      if (!isDemo()) run("space.select", { id: pick.space });
      return;
    case "machine":
      if (!isDemo()) run("space.new", { machine: pick.machine, focus: true });
      return;
    case "repo":
      openRepoSpace(pick.repo);
      return;
    default:
      throw new Error(`unknown pick ${JSON.stringify(pick)}`);
  }
};

// A repo's main checkout as a space, with a shell and no agent.
/** @param {string} repo */
const openRepoSpace = (repo) => {
  const sources = readNwSourcesSeen();
  const folder = sources ? getRepoMain({ repo, spaceRepos: sources.spaceRepos, listed: sources.listed, reposFolder: sources.reposFolder, userHome: home() }) : null;
  if (!folder) {
    showToast({ text: `Could not find ${repo} in the repos folder` });
    return;
  }
  openFolderAsSpace({ folder });
};

// Tab on a place, or its Write a task: New work with that place picked.
/** @param {{ value: string }} params */
export const writeTaskThere = ({ value }) => openNewWork({ where: value });

// Another folder…: Herdr's folder picker, then a space there.
export const openFolderSpace = async () => {
  if (isDemo()) return;
  const folder = await pickFolder({ prompt: "Open as space" });
  if (folder) openFolderAsSpace({ folder });
};

// Choose your repos folder…: the one Settings › New work shows.
export const chooseReposFolder = async () => {
  const folder = await pickFolder({ prompt: "Use this repos folder" });
  if (!folder) return;
  const written = await writeReposFolder(folder);
  if (written.status !== "success") return;
  const { listed } = await loadNwSources();
  showToast({ text: `Repos folder: ${written.folder} · ${listed.length} ${listed.length === 1 ? "repo" : "repos"}` });
};
