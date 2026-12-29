// A PR's details dialog (parts/githubDetails.js): opened by a click on its row in the GitHub panel
// tab, one at a time. Thin.
import { openOverlay, closeOverlay, checking } from "herdr";
import { markGithubSeen, readGithubDetails } from "./github.js";
import { readStore, writeStore } from "./shared.js";

/** @typedef {{ id: string, number: number, title: string, url: string }} PrRef */

// The dialog's box: its panel (parts/githubDetails.js) is centered in it, with room for its shadow.
const GITHUB_DETAILS_BOX = { width: 680, height: 760 };

// pr: a row of the list or its PR. The dialog opens with all the list knows of it (details), as it may
// run a newer build than the list's copy (io/buildShared.js), then reads it live by its id. A second open replaces the first.
/** @param {{ pr: PrRef }} params */
export const openGithubDetails = ({ pr }) => {
  if (checking()) return;
  closeGithubDetails();
  const { id, number, title, url } = pr;
  markGithubSeen(id);
  const details = readGithubDetails(id);
  const overlay = openOverlay({
    mod: "gh44-desk", kind: "dialog", frame: "none", modal: true, ...GITHUB_DETAILS_BOX, props: { part: "githubDetails", pr: { id, number, title, url }, details },
  });
  writeStore({ name: "githubDetailsOverlay", value: overlay });
};

export const closeGithubDetails = () => {
  const open = readStore("githubDetailsOverlay");
  if (open) closeOverlay(String(open));
  writeStore({ name: "githubDetailsOverlay", value: null });
};

// The GitHub list takes the keyboard again: Herdr itself gives it to its own focused pane, which is
// the terminal unless pane.go went onto the panel.
/** @param {string} id the PR's */
export const askGithubListFocus = (id) => writeStore({ name: "githubFocusAsk", value: { at: Date.now(), id } });

// The dialog went (×, esc, its action): forget its id if it is still this one.
/** @param {string | null} id */
export const forgetGithubDetails = (id) => {
  if (id && readStore("githubDetailsOverlay") === id) writeStore({ name: "githubDetailsOverlay", value: null });
};
