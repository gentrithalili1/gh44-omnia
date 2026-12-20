// Render-check scenes of the canvas (slice 3.4), spread into parts/scenes.js. All on the demo world:
// Omnia redesign's team on the Stage layout with the lead on the stage, so guide lines tie its four
// children's tiles to it, and a hovered owner (omnia.desk.hl) lit on its tile or island.
import { openTeam } from "../model/tabs.js";
import { getStoreDefault } from "../store.js";

/** @typedef {import("./scenes.js").SceneTools} SceneTools */

/** @param {SceneTools & { isRightOpen: boolean, hl?: string | null }} params */
const showLead = ({ run, writeStore, isRightOpen, hl = null }) => {
  writeStore({ name: "collapsed", value: false });
  writeStore({ name: "right", value: isRightOpen ? "overview" : "closed" });
  run("layout.select", { stack: "side", child: "sidebar" });
  run("layout.resize", { id: "side", px: 272 });
  run(isRightOpen ? "layout.show" : "layout.hide", { id: "right" });
  run("layout.select", { stack: "stage-body", child: "term" });
  writeStore({ name: "fold", value: getStoreDefault("fold") });
  writeStore({ name: "tabs", value: openTeam({ tabs: [], active: null, root: "t41", focus: "t41" }).tabs });
  writeStore({ name: "active", value: "team:t41" });
  writeStore({ name: "toasts", value: [] });
  writeStore({ name: "hl", value: hl });
};

// Under the stage (right island open): a line drops from the lead's glyph and branches to each tile.
/** @param {SceneTools} tools */
const guidesStrip = (tools) => showLead({ ...tools, isRightOpen: true });

// Beside the stage (right island closed): the lines run down the gap like the sidebar tree.
/** @param {SceneTools} tools */
const guidesColumn = (tools) => showLead({ ...tools, isRightOpen: false });

// Hovering 2 · clean-view's plan step in Overview: its tile ringed, its guide lines lavender.
/** @param {SceneTools} tools */
const ownerHl = (tools) => showLead({ ...tools, isRightOpen: true, hl: "t43" });

// The same beside the stage, 3 · task-doc lit.
/** @param {SceneTools} tools */
const ownerHlColumn = (tools) => showLead({ ...tools, isRightOpen: false, hl: "t44" });

// Hovering the lead's own step: the stage island's line turns lavender.
/** @param {SceneTools} tools */
const ownerHlStage = (tools) => showLead({ ...tools, isRightOpen: true, hl: "t41" });

/** @type {Record<string, (tools: SceneTools) => void>} */
export const CANVAS_SCENES = {
  "guides-strip": guidesStrip,
  "guides-strip-light": guidesStrip,
  "guides-column": guidesColumn,
  "guides-column-light": guidesColumn,
  "owner-hl": ownerHl,
  "owner-hl-light": ownerHl,
  "owner-hl-column": ownerHlColumn,
  "owner-hl-stage": ownerHlStage,
};
