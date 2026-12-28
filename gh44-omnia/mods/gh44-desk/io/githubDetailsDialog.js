// A PR's details dialog (parts/githubDetails.js): opened by a click on its row in the GitHub panel
// tab, one at a time. Thin.
import { openOverlay, closeOverlay, checking } from "herdr";
import { readStore, writeStore } from "./shared.js";

/** @typedef {{ id: string, number: number, title: string, url: string }} PrRef */

// The dialog's panel is this wide; it is as tall as its rows, up to the box, and scrolls past it.
export const GITHUB_DETAILS_BOX = { width: 560, height: 640 };

// pr: a row of the list or its PR. The dialog reads the rest live by its id, and shows these until
// then. A second open replaces the first.
/** @param {{ pr: PrRef }} params */
export const openGithubDetails = ({ pr }) => {
  if (checking()) return;
  closeGithubDetails();
  const { id, number, title, url } = pr;
  const overlay = openOverlay({
    mod: "gh44-desk", kind: "dialog", frame: "none", modal: true, ...GITHUB_DETAILS_BOX, props: { part: "githubDetails", pr: { id, number, title, url } },
  });
  writeStore({ name: "githubDetailsOverlay", value: overlay });
};

export const closeGithubDetails = () => {
  const open = readStore("githubDetailsOverlay");
  if (open) closeOverlay(String(open));
  writeStore({ name: "githubDetailsOverlay", value: null });
};

// The dialog went (×, esc, its action): forget its id if it is still this one.
/** @param {string | null} id */
export const forgetGithubDetails = (id) => {
  if (id && readStore("githubDetailsOverlay") === id) writeStore({ name: "githubDetailsOverlay", value: null });
};
