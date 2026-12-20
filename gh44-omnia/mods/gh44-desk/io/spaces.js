// Opening a space (desk.js openSpace): from a space row, a worktree row (slice 2.1) or a rail tile
// (slice 2.4). Its open tab, else its first team on the stage, else New work in that space. Thin.
import { getSpaceTarget } from "../model/sidebar.js";
import { readWorld } from "./live.js";
import { readStore } from "./shared.js";
import { putOnStage } from "./stage.js";
import { showTab } from "./tabs.js";
import { openNewWork } from "./newWork.js";

/** @param {{ space: string }} params */
export const openSpace = ({ space }) => {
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
