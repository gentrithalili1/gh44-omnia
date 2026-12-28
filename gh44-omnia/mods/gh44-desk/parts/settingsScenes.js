// Render-check scenes of Settings (slice 6.2), spread into parts/scenes.js. All on the demo world:
// the comp's three tabs with Omnia redesign shown, settings at their defaults, then the dialog on
// one section; the desk with logos, and with astronaut icons. And the GitHub tab's PR details dialog
// over its open panel: a PR a skill runs on, and one with an agent.
import { openTeam } from "../model/tabs.js";
import { getStoreDefault } from "../store.js";
import { openSettings, closeSettings } from "../io/settings.js";
import { openGithubDetails, closeGithubDetails } from "../io/githubDetailsDialog.js";
import { DEMO_GITHUB_REPOS, getDemoPrs } from "../model/githubDemo.js";

/** @typedef {import("./scenes.js").SceneTools} SceneTools */

// The comp's tabs (Omnia redesign, State tokens, learn tidy), default settings.
/** @param {SceneTools} tools */
const base = ({ run, writeStore }) => {
  closeSettings();
  closeGithubDetails();
  writeStore({ name: "githubSkillsDemo", value: {} });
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

/** @param {{ number: number, skills?: Record<string, string> }} params @returns {(tools: SceneTools) => void} */
const details = ({ number, skills = {} }) => (tools) => {
  base(tools);
  tools.writeStore({ name: "panel", value: "github" });
  tools.writeStore({ name: "githubSkillsDemo", value: skills });
  const pr = getDemoPrs({ repo: DEMO_GITHUB_REPOS[0].repo, now: Date.now() }).find((p) => p.number === number);
  if (!pr) throw new Error(`no demo PR ${number}`);
  openGithubDetails({ pr });
};

/** @type {Record<string, (tools: SceneTools) => void>} */
export const SETTINGS_SCENES = Object.fromEntries([
  ...["general", "sidebar", "panel", "github", "newwork", "keyboard", "appearance"]
    .flatMap((tab) => [[`settings-${tab}`, onTab(tab)], [`settings-${tab}-light`, onTab(tab)]]),
  ...[["github-details", details({ number: 1281 })], ["github-details-agent", details({ number: 1284 })]]
    .flatMap(([name, scene]) => [[name, scene], [`${name}-light`, scene]]),
  ["github-details-missing", details({ number: 1277, skills: { myConflicts: "gh44-old-resolver" } })],
  ...["settings-github-changed", "settings-github-changed-light"].map((name) => [name, (/** @type {SceneTools} */ tools) => {
    onTab("github")(tools);
    tools.writeStore({ name: "settings", value: { ...getStoreDefault("settings"), githubFollow: false } });
    tools.writeStore({ name: "githubSkillsDemo", value: { myConflicts: "gh44-old-resolver", myDraft: "review-pr" } });
  }]),
  ["logos", logos],
  ["logos-light", logos],
  ["astronauts", astronauts],
  ["astronauts-light", astronauts],
]);
