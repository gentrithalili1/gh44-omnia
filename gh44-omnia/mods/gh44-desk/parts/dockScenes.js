// Render-check scenes of the sidebar's docked sections (round 6 item 5, r6-sections-dock.png),
// spread into parts/scenes.js. All on the demo world, the Sections sidebar By space at 272px:
// sidebar-dock is Gentrit's (only Agents open: Terminals docks above the footer), sidebar-dock-two
// opens Spaces too (both share the height, Terminals still docks), sidebar-dock-folded folds all
// three (the heads stack on top), sidebar-dock-terms opens only Terminals (Spaces and Agents stay
// on top, Terminals takes the height). sidebar-dock-sized opens all three with Spaces and Agents
// resized by hand, the pointer on the line under Agents.
import { openTeam } from "../model/tabs.js";
import { FOLD } from "../model/sidebar.js";

/** @typedef {import("./scenes.js").SceneTools} SceneTools */

/** @param {{ spaces: boolean, agents: boolean, terms: boolean }} folded @returns {(tools: SceneTools) => void} */
const dockScene = (folded) => ({ run, writeStore }) => {
  writeStore({ name: "collapsed", value: false });
  run("layout.select", { stack: "side", child: "sidebar" });
  run("layout.resize", { id: "side", px: 272 });
  const state = ["t41", "t51", "t61"].reduce((s, root) => openTeam({ ...s, root }), { tabs: /** @type {any[]} */ ([]), active: null });
  writeStore({ name: "tabs", value: state.tabs });
  writeStore({ name: "active", value: "team:t51" });
  writeStore({ name: "side", value: "sections" });
  writeStore({ name: "lens", value: "spaces" });
  writeStore({ name: "seenDemo", value: null });
  writeStore({ name: "fold", value: { [FOLD.spaces]: folded.spaces, [FOLD.agents]: folded.agents, [FOLD.terms]: folded.terms } });
};

const AGENTS_ONLY = dockScene({ spaces: true, agents: false, terms: true });
const SPACES_AGENTS = dockScene({ spaces: false, agents: false, terms: true });
const ALL_FOLDED = dockScene({ spaces: true, agents: true, terms: true });
const TERMS_ONLY = dockScene({ spaces: true, agents: true, terms: false });

/** @param {SceneTools} tools */
const SIZED = (tools) => {
  dockScene({ spaces: false, agents: false, terms: false })(tools);
  tools.writeStore({ name: "sectionH", value: { "sec-spaces": 90, "sec-agents": 200 } });
  tools.writeStore({ name: "hoverDemo", value: "split-sec-agents" });
};

/** @type {Record<string, (tools: SceneTools) => void>} */
export const DOCK_SCENES = {
  "sidebar-dock": AGENTS_ONLY,
  "sidebar-dock-light": AGENTS_ONLY,
  "sidebar-dock-two": SPACES_AGENTS,
  "sidebar-dock-folded": ALL_FOLDED,
  "sidebar-dock-terms": TERMS_ONLY,
  "sidebar-dock-sized": SIZED,
};
