// Render-check scenes of the canvas (slice 3.4), spread into parts/scenes.js. All on the demo world:
// Omnia redesign's team on the Stage layout with the lead on the stage, so guide lines tie its four
// children's tiles to it, and a hovered owner (omnia.desk.hl) lit on its tile or island. Slice 3.5:
// 2 · clean-view's tile waits on a permission with Allow once and Deny, and after each answer.
// Slice 3.6: the comp's two plain terminals open as shell tabs after Omnia redesign's.
// Slice 7.1: morph-slow plays the next morphs slower for render checks.
import { openTeam, openShell } from "../model/tabs.js";
import { pushToast } from "../model/toasts.js";
import { getStoreDefault } from "../store.js";

/** @typedef {import("./scenes.js").SceneTools} SceneTools */

/** @param {SceneTools & { isRightOpen: boolean, hl?: string | null, answers?: Record<string, unknown> }} params */
const showLead = ({ run, writeStore, isRightOpen, hl = null, answers = {} }) => {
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
  writeStore({ name: "answerDemo", value: answers });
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

// 2 · clean-view waits on Bash: its tile carries Allow once and Deny (strip: under the note).
/** @param {SceneTools} tools */
const tilePermission = (tools) => showLead({ ...tools, isRightOpen: true });

// The same beside the stage (column: the buttons under its last lines).
/** @param {SceneTools} tools */
const tilePermissionColumn = (tools) => showLead({ ...tools, isRightOpen: false });

// After Allow once (demo mode plays session.js answer()): the tile works again, the comp's toast.
/** @param {SceneTools & { choice: "once" | "deny" }} params */
const tileAnswered = ({ choice, ...tools }) => {
  const now = Date.now();
  showLead({ ...tools, isRightOpen: false, answers: { t43: { choice, at: now } } });
  const key = choice === "deny" ? "3" : "1";
  tools.writeStore({ name: "toasts", value: pushToast({ id: `toast-scene-${now}`, text: `Sent ${key} to 2 · clean-view (hc keys, same terminal).`, now }) });
};

// A terminal row clicked with Omnia redesign's tab shown: its shell tab opens after it (desk.js
// openShell). t80 omnia-decision serves the comps on :4444 (chip and Open); t81 theme-watch has no port.
/** @param {SceneTools & { term: string, isRightOpen: boolean }} params */
const shellTab = ({ term, isRightOpen, ...tools }) => {
  showLead({ ...tools, isRightOpen });
  const state = openShell({ ...openTeam({ tabs: [], active: null, root: "t41", focus: "t41" }), term });
  tools.writeStore({ name: "tabs", value: state.tabs });
  tools.writeStore({ name: "active", value: state.active });
};

/** @type {Record<string, (tools: SceneTools) => void>} */
// How much slower morph-slow plays the morph (5.2s for the 260ms flight).
const MORPH_SLOW_FACTOR = 20;

export const CANVAS_SCENES = {
  "shell-tab": (tools) => shellTab({ ...tools, term: "t80", isRightOpen: true }),
  "shell-tab-light": (tools) => shellTab({ ...tools, term: "t80", isRightOpen: true }),
  "shell-tab-closed": (tools) => shellTab({ ...tools, term: "t80", isRightOpen: false }),
  "shell-tab-watch": (tools) => shellTab({ ...tools, term: "t81", isRightOpen: false }),
  "guides-strip": guidesStrip,
  "guides-strip-light": guidesStrip,
  "guides-column": guidesColumn,
  "guides-column-light": guidesColumn,
  "owner-hl": ownerHl,
  "owner-hl-light": ownerHl,
  "owner-hl-column": ownerHlColumn,
  "owner-hl-stage": ownerHlStage,
  "tile-permission": tilePermission,
  "tile-permission-light": tilePermission,
  "tile-permission-column": tilePermissionColumn,
  "tile-permission-column-light": tilePermissionColumn,
  "tile-permission-allowed": (tools) => tileAnswered({ ...tools, choice: "once" }),
  "tile-permission-denied": (tools) => tileAnswered({ ...tools, choice: "deny" }),
  // Slice 7.1: the next morphs play 20 times slower for a minute, so a shot catches the ghost
  // mid-flight. Run it after a scene: --do gh44-desk.scene:morph-slow --do gh44-desk.stage:t43.
  "morph-slow": ({ writeStore }) => writeStore({ name: "morphSlow", value: { factor: MORPH_SLOW_FACTOR, at: Date.now() } }),
};
