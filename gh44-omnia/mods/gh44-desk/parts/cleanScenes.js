// Render-check scenes of clean mode (slice 4.1), spread into parts/scenes.js. All on the demo world:
// Omnia redesign's tab with a member on the stage in Clean (the conductor selects the stage body's
// clean view; the terminal stays behind it).
import { openTeam } from "../model/tabs.js";
import { getStoreDefault } from "../store.js";

/** @typedef {import("./scenes.js").SceneTools} SceneTools */

/** @param {SceneTools & { focus: string, layout?: string, isRightOpen?: boolean, modes: Record<string, string> }} params */
const showClean = ({ run, writeStore, focus, layout = "stage", isRightOpen = true, modes }) => {
  writeStore({ name: "collapsed", value: false });
  writeStore({ name: "right", value: isRightOpen ? "overview" : "closed" });
  run("layout.select", { stack: "side", child: "sidebar" });
  run("layout.resize", { id: "side", px: 272 });
  run(isRightOpen ? "layout.show" : "layout.hide", { id: "right" });
  writeStore({ name: "fold", value: getStoreDefault("fold") });
  writeStore({ name: "tabs", value: openTeam({ tabs: [], active: null, root: "t41", focus, layout }).tabs });
  writeStore({ name: "active", value: "team:t41" });
  writeStore({ name: "toasts", value: [] });
  writeStore({ name: "hl", value: null });
  writeStore({ name: "answerDemo", value: {} });
  writeStore({ name: "modes", value: modes });
  writeStore({ name: "lastMode", value: "clean" });
};

/** @type {Record<string, (tools: SceneTools) => void>} */
export const CLEAN_SCENES = {
  // 2 · clean-view in Clean (05 4.1: demo `2 · clean-view`): prompt band, replies, tools hidden.
  clean: (tools) => showClean({ ...tools, focus: "t43", modes: { t43: "clean" } }),
  "clean-light": (tools) => showClean({ ...tools, focus: "t43", modes: { t43: "clean" } }),
  // The lead in Clean: a child report line, a list with code, the working line.
  "clean-lead": (tools) => showClean({ ...tools, focus: "t41", modes: { t41: "clean" } }),
  "clean-lead-light": (tools) => showClean({ ...tools, focus: "t41", modes: { t41: "clean" } }),
  // Grid with two members in Clean beside terminals (per-member mode, 03 §4.7).
  "clean-grid": (tools) => showClean({ ...tools, focus: "t41", layout: "grid", isRightOpen: false, modes: { t41: "clean", t43: "clean" } }),
};
