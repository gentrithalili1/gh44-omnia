// Where a head's pane works: its folder's repo and worktree, read from git at that folder on its
// machine when the folder changes and every 30s (io/git.js GIT_EVERY_MS). Thin: what the head
// shows of it is model/paneHead.js getHeadPlace.
import { checking, home } from "herdr";
import { getHeadPlace, getDemoRepoPlace } from "../model/paneHead.js";
import { readRepoPlace, GIT_EVERY_MS } from "./git.js";
import { isDemo } from "./live.js";

/** @typedef {{ cwd: string | null, on: string | null }} HeadFolder */

/** @param {HeadFolder} folder */
const getFolderKey = ({ cwd, on }) => JSON.stringify([on, cwd]);

/** @param {{ view: any, cx: any, folder: HeadFolder | null }} params */
const refreshPlace = async ({ view, cx, folder }) => {
  if (checking() || isDemo() || !folder?.cwd) return;
  const key = getFolderKey(folder);
  const last = view.place?.key === key ? view.place.repoPlace : null;
  /** @type {import("../model/paneHead.js").RepoPlace | null} */
  let repoPlace = last;
  try {
    repoPlace = await readRepoPlace({ cwd: folder.cwd, on: folder.on });
  } catch (error) {
    // A machine that is away: what it said last time, and the next look tries again.
    console.log(`gh44-desk: git for ${folder.cwd}: ${error}`);
  }
  // The pane moved to another folder meanwhile: that folder's own read answers.
  if (view.placeFor !== key) return;
  if (view.place?.key === key && JSON.stringify(last) === JSON.stringify(repoPlace)) return;
  view.place = { key, repoPlace };
  cx.notify();
};

// The head's place, for a render: git is asked once per folder, then the answer is drawn. Until it
// comes only the branch shows. In demo mode the place is made from the member's space and branch.
/** @param {{ view: any, folder: HeadFolder | null, branch: string | null, demoRepo?: string | null }} params */
export const readHeadPlace = ({ view, folder, branch, demoRepo = null }) => {
  if (checking() || isDemo()) return getHeadPlace({ repoPlace: getDemoRepoPlace({ repo: demoRepo, branch }), cwd: null, home: null, branch });
  if (!folder?.cwd) return getHeadPlace({ repoPlace: null, cwd: null, home: null, branch });
  const key = getFolderKey(folder);
  if (view.placeFor !== key && view.asyncCx) {
    view.placeFor = key;
    view.asyncCx.timer.after(0, (/** @type {any} */ cx) => void refreshPlace({ view, cx, folder }));
  }
  const isRead = view.place?.key === key;
  return getHeadPlace({ repoPlace: isRead ? view.place.repoPlace : null, cwd: isRead ? folder.cwd : null, home: home() ?? null, branch });
};

/** @param {{ view: any, cx: any, readFolder: () => HeadFolder | null }} params */
export const startPlaceReads = ({ view, cx, readFolder }) => {
  if (checking()) return;
  cx.timer.every(GIT_EVERY_MS, (/** @type {any} */ cx) => void refreshPlace({ view, cx, folder: readFolder() }));
};
