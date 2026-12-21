// Render-check scenes of Settings (slice 6.2), spread into parts/scenes.js. All on the demo world:
// the comp's three tabs with Omnia redesign shown, settings at their defaults, then the dialog on
// one section; the stop-the-team question; the desk with logos, and with astronaut icons.
import { openTeam } from "../model/tabs.js";
import { getStoreDefault } from "../store.js";
import { closeTabWithUndo } from "../io/tabs.js";
import { openSettings, closeSettings } from "../io/settings.js";

/** @typedef {import("./scenes.js").SceneTools} SceneTools */

// The comp's tabs (Omnia redesign, State tokens, learn tidy), default settings.
/** @param {SceneTools} tools */
const base = ({ run, writeStore }) => {
  closeSettings();
  writeStore({ name: "collapsed", value: false });
  run("layout.select", { stack: "side", child: "sidebar" });
  const state = ["t41", "t51", "t61"].reduce((s, root) => openTeam({ ...s, root }), { tabs: /** @type {any[]} */ ([]), active: null });
  writeStore({ name: "fold", value: getStoreDefault("fold") });
  writeStore({ name: "tabs", value: state.tabs });
  writeStore({ name: "active", value: "team:t41" });
  writeStore({ name: "toasts", value: [] });
  writeStore({ name: "side", value: "sections" });
  writeStore({ name: "lens", value: "spaces" });
  writeStore({ name: "settings", value: getStoreDefault("settings") });
};

/** @param {string} tab @returns {(tools: SceneTools) => void} */
const onTab = (tab) => (tools) => {
  base(tools);
  openSettings({ tab });
};

// General with "Ask to stop the team", then × on Omnia redesign's tab: the question shows.
/** @param {SceneTools} tools */
const stopTeam = (tools) => {
  base(tools);
  tools.writeStore({ name: "settings", value: { ...getStoreDefault("settings"), closeLeadTab: "ask" } });
  closeTabWithUndo({ id: "team:t41" });
};

// Agent icons on Astronauts: Omnia redesign on the Stage, its children as tiles, the sidebar's rows.
/** @param {SceneTools} tools */
const astronauts = (tools) => {
  base(tools);
  tools.writeStore({ name: "tabs", value: openTeam({ tabs: [], active: null, root: "t41", focus: "t41" }).tabs });
  tools.writeStore({ name: "settings", value: { ...getStoreDefault("settings"), icons: "astronauts" } });
};

// Agent icons on Logos: a Claude lead, a Codex lead and an agent alone, in tabs and rows.
/** @param {SceneTools} tools */
const logos = (tools) => {
  base(tools);
  tools.writeStore({ name: "settings", value: { ...getStoreDefault("settings"), icons: "logos" } });
};

/** @type {Record<string, (tools: SceneTools) => void>} */
export const SETTINGS_SCENES = Object.fromEntries([
  ...["general", "sidebar", "newwork", "keyboard", "appearance"]
    .flatMap((tab) => [[`settings-${tab}`, onTab(tab)], [`settings-${tab}-light`, onTab(tab)]]),
  ["settings-stop-team", stopTeam],
  ["settings-stop-team-light", stopTeam],
  ["logos", logos],
  ["logos-light", logos],
  ["astronauts", astronauts],
  ["astronauts-light", astronauts],
]);
