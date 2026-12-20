// Opening a space (desk.js openSpace): from a space row, a worktree row (slice 2.1) or a rail tile
// (slice 2.4). Its open tab, else its first team on the stage, else New work in that space. And a
// worktree's main checkout when no space has it (round 7 item 5). Thin.
import { run } from "herdr";
import { getSpaceTarget, getMissingMains } from "../model/sidebar.js";
import { readWorld, isDemo } from "./live.js";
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

// Repos whose main checkout this run asked Herdr to open: once each, as gh44-spaces does.
/** @type {Set<string>} */
const requestedMains = new Set();

// Round 7 item 5: a worktree's space nests under its repo's main checkout's space, so a main
// checkout no space has opens as one (gh44-spaces openMain; the Desk layout has no gh44-spaces).
// focus false keeps the shown space.
/** @param {{ spaces: { id: string, machine?: string | null }[], git: Record<string, import("../model/sidebar.js").SpaceGit> }} params */
export const openMissingMains = ({ spaces, git }) => {
  if (isDemo()) return;
  for (const main of getMissingMains({ spaces, git })) {
    if (requestedMains.has(main.key)) continue;
    requestedMains.add(main.key);
    run("space.new", { folder: main.folder, machine: main.machine ?? "", focus: false });
  }
};
