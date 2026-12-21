// Opening a space (desk.js openSpace): from a space row, a worktree row (slice 2.1) or a rail tile
// (slice 2.4). Its open tab, else its first team on the stage, else New work in that space. And a
// main checkout's stand-in, which opens that checkout as a space. Thin.
import { run } from "herdr";
import { getSpaceTarget, parseCheckoutSpaceId } from "../model/sidebar.js";
import { LOCAL_MACHINE } from "../model/world.js";
import { readWorld, isDemo } from "./live.js";
import { readStore } from "./shared.js";
import { putOnStage } from "./stage.js";
import { showTab } from "./tabs.js";
import { openNewWork } from "./newWork.js";

/** @param {{ space: string }} params */
export const openSpace = ({ space }) => {
  // A main checkout's stand-in (model/sidebar.js withCheckoutSpaces): open the checkout as a space.
  const checkout = parseCheckoutSpaceId(space);
  if (checkout) {
    if (!isDemo()) run("space.new", { folder: checkout.folder, machine: checkout.machine === LOCAL_MACHINE ? "" : checkout.machine, focus: true });
    return;
  }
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
