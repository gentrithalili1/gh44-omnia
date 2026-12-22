// Render-check scenes of the worktrees and branches dialog, spread into parts/scenes.js: the demo
// repo over the comp's sidebar, at each step a menu opens it on.
import { openWorktrees } from "../io/worktrees.js";
import { getStoreDefault } from "../store.js";

/** @typedef {import("./scenes.js").SceneTools} SceneTools */

/** @param {Omit<Parameters<typeof openWorktrees>[0], "space">} at @returns {(tools: SceneTools) => void} */
const openAt = (at) => ({ run, writeStore }) => {
  writeStore({ name: "collapsed", value: false });
  writeStore({ name: "settings", value: getStoreDefault("settings") });
  run("layout.select", { stack: "side", child: "sidebar" });
  openWorktrees({ space: "demo-omnia-v2", ...at });
};

const manage = openAt({});
const removeOpen = openAt({ step: "remove", folder: "/demo/worktrees/gh44-omnia/omnia-v2" });
const removeClean = openAt({ step: "remove", folder: "/demo/worktrees/gh44-omnia/rail-peek-delay" });
const create = openAt({ step: "new" });

/** @type {Record<string, (tools: SceneTools) => void>} */
export const WORKTREE_SCENES = {
  worktrees: manage,
  "worktrees-light": manage,
  "worktrees-remove": removeOpen,
  "worktrees-remove-light": removeOpen,
  "worktrees-remove-clean": removeClean,
  "worktrees-new": create,
  "worktrees-new-light": create,
};
