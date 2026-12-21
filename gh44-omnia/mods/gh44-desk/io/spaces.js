// A click on a space. A rail tile (openSpace, slice 2.4) goes to its open tab, else its first team on
// the stage, else New work in it. A Spaces row (startInSpace) always opens New work in it: its agents
// are one section below. A main checkout's stand-in opens that checkout as a space. Thin.
import { run } from "herdr";
import { getSpaceTarget, parseCheckoutSpaceId } from "../model/sidebar.js";
import { CURRENT_CHECKOUT } from "../model/newWork.js";
import { LOCAL_MACHINE } from "../model/world.js";
import { readWorld, isDemo } from "./live.js";
import { readStore } from "./shared.js";
import { putOnStage } from "./stage.js";
import { showTab } from "./tabs.js";
import { openNewWork } from "./newWork.js";
import { startInWorktree } from "./rowActions.js";

// A main checkout's stand-in (model/sidebar.js withCheckoutSpaces): open the checkout as a space.
// Returns whether `space` was one.
/** @param {string} space */
const openStandIn = (space) => {
  const checkout = parseCheckoutSpaceId(space);
  if (!checkout) return false;
  if (!isDemo()) run("space.new", { folder: checkout.folder, machine: checkout.machine === LOCAL_MACHINE ? "" : checkout.machine, focus: true });
  return true;
};

// folder: a worktree not open as a space, listed under `space`. isCheckoutRow: a worktree's row, so
// New work opens with that checkout picked.
/** @param {{ space: string, folder?: string | null, isCheckoutRow?: boolean }} params */
export const startInSpace = ({ space, folder = null, isCheckoutRow = false }) => {
  if (openStandIn(space)) return;
  if (folder) startInWorktree({ space, folder });
  else openNewWork({ space, checkout: isCheckoutRow ? CURRENT_CHECKOUT : null });
};

/** @param {{ space: string }} params */
export const openSpace = ({ space }) => {
  if (openStandIn(space)) return;
  const target = getSpaceTarget({ world: readWorld(), tabs: readStore("tabs"), space });
  switch (target.kind) {
    case "tab":
      showTab({ id: target.id });
      return;
    case "agent":
      putOnStage({ id: target.id });
      return;
    case "new":
      openNewWork({ space: target.space });
      return;
    default:
      throw new Error(`unknown space target ${JSON.stringify(target)}`);
  }
};
