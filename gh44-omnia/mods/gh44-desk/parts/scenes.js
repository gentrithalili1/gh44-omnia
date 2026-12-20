// Render-check scenes (tools/desk-shot.sh <scene>, 05 §4): each sets Desk's store and layout to a
// known state on the demo world. Later slices append their scenes. A scene ending in -light is the
// same scene; desk-shot.sh switches the scratch window to light first.
import { openTeam } from "../model/tabs.js";
import { getStoreDefault } from "../store.js";

/** @typedef {{ run: (name: string, args?: Record<string, unknown>) => unknown, writeStore: (p: { name: string, value: unknown }) => void }} SceneTools */

// The default frame: sidebar open, Stage with Overview, the stage on its terminal.
/** @param {SceneTools} tools */
const frame = ({ run, writeStore }) => {
  writeStore({ name: "collapsed", value: false });
  writeStore({ name: "right", value: "overview" });
  run("layout.select", { stack: "side", child: "sidebar" });
  run("layout.resize", { id: "side", px: 272 });
  run("layout.show", { id: "right" });
  run("layout.select", { stack: "stage-body", child: "term" });
};

// Slice 1.2: Omnia redesign's 2 · clean-view on the stage, its team's tab open (demo world).
/** @param {SceneTools} tools */
const firstPath = (tools) => {
  frame(tools);
  const next = openTeam({ tabs: [], active: null, root: "t41", focus: "t43" });
  tools.writeStore({ name: "fold", value: getStoreDefault("fold") });
  tools.writeStore({ name: "tabs", value: next.tabs });
  tools.writeStore({ name: "active", value: next.active });
};

/** @type {Record<string, (tools: SceneTools) => void>} */
export const SCENES = {
  frame,
  "frame-light": frame,
  "first-path": firstPath,
  "first-path-light": firstPath,
};
