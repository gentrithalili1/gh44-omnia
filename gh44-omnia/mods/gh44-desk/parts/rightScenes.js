// Render-check scenes of the right island (slices 5.2, 5.3), spread into parts/scenes.js. All on the demo
// world: the comp's three tabs (Omnia redesign, State tokens, learn tidy), the sidebar open, the
// stage on its terminal, and one team shown with Overview or Factory in the right island.
import { openTeam } from "../model/tabs.js";
import { getStoreDefault } from "../store.js";

/** @typedef {import("./scenes.js").SceneTools} SceneTools */

/** @param {SceneTools & { root: string, right?: string }} params */
const showTeam = ({ run, writeStore, root, right = "overview" }) => {
  writeStore({ name: "collapsed", value: false });
  writeStore({ name: "right", value: right });
  run("layout.select", { stack: "side", child: "sidebar" });
  run("layout.resize", { id: "side", px: 272 });
  run("layout.show", { id: "right" });
  run("layout.select", { stack: "stage-body", child: "term" });
  const state = ["t41", "t51", "t61", root].reduce((s, r) => openTeam({ ...s, root: r }), { tabs: /** @type {any[]} */ ([]), active: null });
  writeStore({ name: "fold", value: getStoreDefault("fold") });
  writeStore({ name: "tabs", value: state.tabs });
  writeStore({ name: "active", value: state.tabs.find((t) => t.root === root)?.id ?? null });
  writeStore({ name: "toasts", value: [] });
  writeStore({ name: "hl", value: null });
};

// Omnia redesign's task (desk.js overviewHTML): plan, Needs you with Allow once and Deny for
// 2 · clean-view, no blockers, Next, Decided, Recent activity folded.
/** @param {SceneTools} tools */
const overview = (tools) => showTeam({ ...tools, root: "t41" });

// State tokens: a blocked step and its blocker with Open 2 · herdr-theme, nothing decided.
/** @param {SceneTools} tools */
const overviewBlocked = (tools) => showTeam({ ...tools, root: "t51" });

// fix new-agent focus, a solo agent without a plan: its first prompt, Now, "Want a plan here?".
/** @param {SceneTools} tools */
const overviewSolo = (tools) => showTeam({ ...tools, root: "t46" });

// The Factory placeholder (no icon tab in the comp; ⌘⇧O and ⌘⇧D never reach it).
/** @param {SceneTools} tools */
const factory = (tools) => showTeam({ ...tools, root: "t41", right: "factory" });

// Omnia redesign's changes (desk.js changesHTML): four groups, 3 · task-doc Ready for review with
// Ask for a PR, two In progress, 1 · audit Committed with its sha.
/** @param {SceneTools} tools */
const changes = (tools) => showTeam({ ...tools, root: "t41", right: "changes" });

// fix new-agent focus, a team with no changes: the comp's "No changes yet".
/** @param {SceneTools} tools */
const changesEmpty = (tools) => showTeam({ ...tools, root: "t46", right: "changes" });

/** @type {Record<string, (tools: SceneTools) => void>} */
export const RIGHT_SCENES = {
  overview,
  "overview-light": overview,
  "overview-blocked": overviewBlocked,
  "overview-blocked-light": overviewBlocked,
  "overview-solo": overviewSolo,
  "overview-solo-light": overviewSolo,
  factory,
  "factory-light": factory,
  changes,
  "changes-light": changes,
  "changes-empty": changesEmpty,
};
