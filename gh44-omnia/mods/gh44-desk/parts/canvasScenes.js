// Render-check scenes of the canvas, spread into parts/scenes.js, all on the demo world. Round 6: a
// team on the Stage layout is its tab's panes, each with its own head (the lead's gold pill, the
// children's links to it); 2 · clean-view waits on a permission with Allow once and Deny in its
// head, and after an answer. Slice 3.6: the comp's two plain terminals open as shell tabs after
// Omnia redesign's.
import { openTeam, openShell } from "../model/tabs.js";
import { pushToast } from "../model/toasts.js";
import { getStoreDefault } from "../store.js";

/** @typedef {import("./scenes.js").SceneTools} SceneTools */

/** @param {SceneTools & { isRightOpen: boolean, hl?: string | null, answers?: Record<string, unknown>, focus?: string }} params */
const showLead = ({ run, writeStore, isRightOpen, hl = null, answers = {}, focus = "t41" }) => {
  writeStore({ name: "collapsed", value: false });
  writeStore({ name: "right", value: isRightOpen ? "overview" : "closed" });
  run("layout.select", { stack: "side", child: "sidebar" });
  run("layout.resize", { id: "side", px: 272 });
  run(isRightOpen ? "layout.show" : "layout.hide", { id: "right" });
  run("layout.select", { stack: "stage-body", child: "term" });
  writeStore({ name: "fold", value: getStoreDefault("fold") });
  writeStore({ name: "tabs", value: openTeam({ tabs: [], active: null, root: "t41", focus }).tabs });
  writeStore({ name: "active", value: "team:t41" });
  writeStore({ name: "toasts", value: [] });
  writeStore({ name: "hl", value: hl });
  writeStore({ name: "answerDemo", value: answers });
  writeStore({ name: "modes", value: {} });
};

// Round 6: the team is the probe tab's own panes, each with its head (tools/desk-shot.sh --kids n
// starts n probe children under the probe lead and lays the tab out with omnia-row; --split adds a
// split the person made). Lead + 2 is Factory's t51 with t52 and t53, lead + 4 is Omnia redesign.
/** @param {SceneTools & { root: string, isRightOpen: boolean, focus?: string, answers?: Record<string, unknown> }} params */
const showTeam = ({ root, focus = root, ...tools }) => {
  showLead({ ...tools, focus });
  tools.writeStore({ name: "tabs", value: openTeam({ tabs: [], active: null, root, focus }).tabs });
  tools.writeStore({ name: "active", value: `team:${root}` });
};

// 2 · clean-view waits on Bash: its head is outlined in ochre with Allow once and Deny; after an
// answer (demo mode plays session.js answer()) it works again, with the comp's toast.
/** @param {SceneTools & { choice: "once" | "deny" }} params */
const teamAnswered = ({ choice, ...tools }) => {
  const now = Date.now();
  showTeam({ ...tools, root: "t41", isRightOpen: false, answers: { t43: { choice, at: now } } });
  const key = choice === "deny" ? "3" : "1";
  tools.writeStore({ name: "toasts", value: pushToast({ id: `toast-scene-${now}`, text: `Sent ${key} to 2 · clean-view (hc keys, same terminal).`, now }) });
};

// Clean on a child's head: its clean view takes the stage in one card under its head (06 R6-H2).
/** @param {SceneTools} tools */
const teamClean = (tools) => {
  showTeam({ ...tools, root: "t41", focus: "t44", isRightOpen: false });
  tools.writeStore({ name: "modes", value: { t44: "clean" } });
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
export const CANVAS_SCENES = {
  "shell-tab": (tools) => shellTab({ ...tools, term: "t80", isRightOpen: true }),
  "shell-tab-light": (tools) => shellTab({ ...tools, term: "t80", isRightOpen: true }),
  "shell-tab-closed": (tools) => shellTab({ ...tools, term: "t80", isRightOpen: false }),
  "shell-tab-watch": (tools) => shellTab({ ...tools, term: "t81", isRightOpen: false }),
  "team-2": (tools) => showTeam({ ...tools, root: "t51", isRightOpen: false }),
  "team-2-light": (tools) => showTeam({ ...tools, root: "t51", isRightOpen: false }),
  "team-2-right": (tools) => showTeam({ ...tools, root: "t51", isRightOpen: true }),
  "team-4": (tools) => showTeam({ ...tools, root: "t41", isRightOpen: false }),
  "team-4-light": (tools) => showTeam({ ...tools, root: "t41", isRightOpen: false }),
  "team-4-right": (tools) => showTeam({ ...tools, root: "t41", isRightOpen: true }),
  "team-4-split": (tools) => showTeam({ ...tools, root: "t41", isRightOpen: false }),
  "team-4-split-light": (tools) => showTeam({ ...tools, root: "t41", isRightOpen: false }),
  "team-4-child": (tools) => showTeam({ ...tools, root: "t41", focus: "t44", isRightOpen: false }),
  // The pane states come from the harness: --clean-kid, --paneless-kid, --away-kid, --outline-kid.
  "team-4-clean": (tools) => showTeam({ ...tools, root: "t41", isRightOpen: false }),
  "team-4-clean-light": (tools) => showTeam({ ...tools, root: "t41", isRightOpen: false }),
  "team-4-slots": (tools) => showTeam({ ...tools, root: "t41", isRightOpen: false }),
  "team-4-slots-light": (tools) => showTeam({ ...tools, root: "t41", isRightOpen: false }),
  "team-needs-allowed": (tools) => teamAnswered({ ...tools, choice: "once" }),
  "team-clean": teamClean,
  "team-clean-light": teamClean,
};
