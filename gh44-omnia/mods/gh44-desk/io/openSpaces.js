// Opens a folder as a space, or goes to the one it already has (model/openSpaces.js). Every place
// in Desk that adds a space by its folder comes through here. Demo mode opens nothing. Thin.
import { run, spaces } from "herdr";
import { findOpenSpace } from "../model/openSpaces.js";
import { isDemo } from "./live.js";

/** @param {{ folder: string, machine?: string | null }} params machine: Herdr's name for it, "" or null for this computer */
export const readOpenSpace = ({ folder, machine = null }) => findOpenSpace({ spaces: spaces() ?? [], folder, machine });

/** @param {{ folder: string, machine?: string | null, focus?: boolean }} params */
export const openFolderAsSpace = ({ folder, machine = null, focus = true }) => {
  if (isDemo()) return;
  const open = readOpenSpace({ folder, machine });
  if (!open) run("space.new", { folder, machine: machine ?? "", focus });
  else if (focus) run("space.select", { id: open.id });
};
