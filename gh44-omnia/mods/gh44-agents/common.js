// The agents list's shared parts: the constants, helpers and stores more than one of its files use
// (main.js and the method files it mixes in).

import { agents, terminals, panes, spaces, hc, notify, shared, setShared, exec, appHome, readTextFile, writeTextFile, settings } from "herdr";
import { getAgentsLayout, AGENTS_LAYOUT_STORE } from "./groupAgents.js";
import { addRequest } from "./requests.js";
import { readAgentViews, deleteView, AGENT_VIEWS_STORE, CUSTOM_LAYOUT_PREFIX } from "./views.js";
import { getLeadModel, getParentOf } from "./leads.js";
import { getDisplayName } from "./names.js";
import { readNewAgentSettings, changeNewAgentSettings } from "./newAgent.js";
import { getCrownGold } from "./crew.js";
import { isOmniaIconsShown } from "./crewIcon.js";
import { SHARED_KEYS } from "./stores.js";
import { leadPanes, title, getRowDetails } from "./rowNames.js";

// A section of the custom view on screen, as a drop target: its rows top to bottom with their ranks.
/** @typedef {{ viewId: string, sectionId: string | null, name: string, isUnsorted: boolean, rows: { address: string, rank: number | null }[] }} DropSection */
// Where New agent… from a custom view's menu (sectionId null) or a section's lands.
/** @typedef {{ viewId: string, sectionId: string | null }} NewAgentPlace */
/** @typedef {{ dir: string, files: string[], images: import("./handover.js").HandoverImage[], text: string }} ImageDelivery */

export const REQUEST_STORE = "omnia.agents.request";
export const MONO_FONT = "Lilex";
// A lead's crown on its agent icon (px).
export const LEAD_CROWN = 12;
// Every agent row's title (top level, grouped, lead, sub-agent), and every label on a row (space and
// branch chips, its lead's name).
export const ROW_TEXT = 13;
export const ROW_LABEL_TEXT = 11;
// A menu popup's width.
const MENU_WIDTH = 240;
// A menu's popup fits its items: rows of 28, a line of 9 between groups, 4 of padding each side, and the border.
export const MENU_ROW = 28;
export const MENU_LINE = 9;
const MENU_FRAME = 10;
/** @param {{ rows: number, lines: number }} params */
export const getMenuBox = ({ rows, lines }) => ({ width: MENU_WIDTH, height: rows * MENU_ROW + lines * MENU_LINE + MENU_FRAME });
// A row of the view menu.
export const VIEW_MENU_ROW = 26;
// The Move to section picker: a title, a row per section and Unsorted, a hint line.
export const SECTION_PICKER_BOX = { width: 240, row: 26, frame: 62 };
// The Edit view sheet's width: the dialog is as tall as its sections.
export const VIEW_SHEET_BOX = { width: 420 };
// Its width only: the dialog's height follows its content (the task's dragged height, Recent or not).
export const NEW_AGENT_BOX = { width: 660 };
// hub/new-agent.json's recent and pinned repos and folded folders, shared by the box and its menu.
export const NEW_AGENT_SETTINGS_STORE = "omnia.agents.new.settings";
// omnia-work (bin/) picks the repo, makes the worktree and opens Claude there; Haiku names a new tab.
// It lists the repos folder's repos for the Repo select too.
export const OPEN_WORK = "omnia-work";
// Start with pasted images: they go to a temporary folder (mktemp -d, its owner's only), each a
// PNG decoded from the box's base64 (DECODE_IMAGE: $1 the base64 file, deleted, $2 the PNG). The
// list copy pastes them into the new agent (deliverImages) and deletes each file once pasted, and
// the folder at the end or on any failure.
export const IMAGE_FOLDER_PREFIX = "omnia-images";
// A see-through border, so a chip's focus ring doesn't move it.
export const NO_RING = "#00000000";

export const icon = (name) => `mods/gh44-agents/icons/${name}.svg`;
export const chromeIcon = (name) => `mods/workspace-chrome/${name}.svg`;
// Keeps a mouse event from the element under it.
export const stop = (_e, cx) => cx.stop_propagation();
// An element's box (window px) from a pointer event on it; null before it is painted.
/** @param {{ position: { x: number, y: number }, local_position?: { x: number, y: number }, bounds?: { width: number, height: number } }} e @returns {{ left: number, top: number, width: number, height: number } | null} */
export const toPartBox = (e) => (e.local_position && e.bounds
  ? { left: e.position.x - e.local_position.x, top: e.position.y - e.local_position.y, width: e.bounds.width, height: e.bounds.height }
  : null);
// Event positions are window px; layout is in script px.
export const zoom = () => Number(settings().zoom) || 1;
// A dragged row's opacity, in the list and in the Edit view sheet.
export const DRAGGED_OPACITY = 0.4;
// How long a toast with Undo stays (ms).
export const UNDO_TOAST_MS = 8000;
// Recently closed (closed.js): the clock in the header swaps the list to the Claude agents closed
// in the last day, remembered. hc ls has no labels or finish time, so each finished Claude terminal
// gets one hc get, kept: read this often while the closed list shows, not at all while it is off
// (ms). Remove from list hides a session here only.
export const CLOSED_VIEW_KEY = "closedView";
export const CLOSED_HIDDEN_KEY = "closedHidden";
// A closed agent's Undo toast command ("undo-close-<id>").
export const UNDO_CLOSE_COMMAND = "undo-close-";
// Settings › General › Icons' "Use Omnia icons": every agent is an Omnia icon (crew.js).
export const isCrewOn = () => isOmniaIconsShown();
// A lead's crown: the theme's amber beside program icons, the Pilot's gold with Omnia icons.
export const crownColor = (t) => (isCrewOn() ? getCrownGold(t) : t.ansi3);
// An agent on this computer (a remote one's address is machine/terminal): omnia-child runs here.
/** @param {string} address */
export const isLocal = (address) => !address.includes("/");
// Terminals as the section label helpers read them: an address and its labels.
/** @param {any[]} list @returns {{ address: string, labels: Record<string, string> | undefined }[]} */
export const toLabeledTerminals = (list) => list.map((x) => ({ address: String(x.address), labels: x.labels }));
// A machine's name as the omnia spaces list shows it (its machineNames.js getMachineLabel; mods
// can't import each other's files).
export const machineName = (machine) => {
  const own = (shared(SHARED_KEYS.machineNames) ?? {})[machine ?? ""];
  return typeof own === "string" && own ? own : machine ?? "This computer";
};
// The custom views (views.js) and the picked view; a custom view that's gone is By status.
export const agentViews = () => readAgentViews(shared(AGENT_VIEWS_STORE));
/** @param {(views: import("./views.js").AgentView[]) => import("./views.js").AgentView[]} change */
export const saveAgentViews = (change) => setShared(AGENT_VIEWS_STORE, { views: change(agentViews()) });
/** @param {string} prefix */
export const newViewPartId = (prefix) => `${prefix}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
export const currentLayout = () => getAgentsLayout({ saved: shared(AGENTS_LAYOUT_STORE), views: agentViews() });
// Pinning only shows in By status, the one view with a Pinned group.
export const isPinnable = () => currentLayout() === "status";

// Hands an action to the list copy, which runs it (a popup closes before async work ends). A queue
// (requests.js): two sent within one poll both run, in order.
export const request = (action) => setShared(REQUEST_STORE, addRequest({
  saved: shared(REQUEST_STORE), action, id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, now: Date.now(),
}));

// Sets each terminal's labels; failed: the terminals hc refused.
export async function applyLabels(changes) {
  const failed = [];
  for (const c of changes) {
    try {
      const r = await hc(["label", c.terminal, ...c.labels]);
      if (r.code !== 0) failed.push(c.terminal);
    } catch {
      failed.push(c.terminal);
    }
  }
  return failed.length ? { status: "failed", failed } : { status: "done" };
}

// The live list's agents with what a row needs: its words, the lead model and the layout's sections.
export function readModel({ isCollapsed }) {
  let list = agents();
  const listed = new Map(list.map((a) => [a.address, a.status]));
  const all = terminals();
  // Under its lead: its hc parent, or the lead a drag moved it to. seen: a label loop can't recurse.
  const tree = (addr, lead = [], seen = new Set([addr])) => {
    const kids = all.filter((k) => getParentOf(k) === addr && k.state === "live" && !seen.has(k.address));
    return kids.flatMap((k, i) => {
      const last = i === kids.length - 1;
      return [{ t: k, lines: [...lead, last ? "└" : "├"] }, ...tree(k.address, [...lead, last ? "" : "│"], new Set([...seen, k.address]))];
    });
  };
  // A kept sub-agent (one with a pane) is in agents() too: where a tree shows
  // it, it gets no row of its own, unless it's pinned.
  const nested = new Set(isCollapsed ? [] : list.flatMap((a) => tree(a.address).map((s) => s.t.address)));
  list = list.filter((a) => a.pinned || !nested.has(a.address));
  // A row reads "space · detail": the detail is a tab someone named or the agent's own title,
  // never an automatic tab number unless two rows would otherwise read the same.
  const tabCounts = new Map();
  for (const a of list) tabCounts.set(a.tab, (tabCounts.get(a.tab) ?? 0) + 1);
  const tabLeads = leadPanes(panes());
  const tabs = new Map(spaces().flatMap((s) => s.tabs).map((tab) => [tab.id, tab]));
  const labels = new Map(list.map((a) => {
    const tab = tabs.get(a.tab);
    const many = tabCounts.get(a.tab) > 1;
    return [a.address, tab ? title(many ? { ...tab, named: false } : tab, many ? a : tabLeads.get(a.tab)) : (a.title || a.program?.name || "")];
  }));
  const label = (a) => labels.get(a.address) ?? "";
  const detail = getRowDetails({ list, label });
  const labelsOf = new Map(all.map((x) => [x.address, x.labels ?? {}]));
  // Its own title; a name someone gave it (omnia.name) wins.
  const autoWords = (a) => detail.get(a.address) ?? (/^\d+$/.test(label(a)) ? a.program?.name || label(a) : label(a));
  const words = (a) => getDisplayName({ labels: labelsOf.get(a.address), fallback: autoWords(a) });
  // A lead's tab holds its children's panes too, so its tab title follows whichever one shows:
  // a lead is named by its own session's title instead.
  const ownWords = (a) => getDisplayName({ labels: labelsOf.get(a.address), fallback: a.title || autoWords(a) });
  const model = getLeadModel({ agents: list.map((a) => ({ address: a.address, space: a.space, title: ownWords(a) })), terminals: all });
  return { list, all, listed, tree, label, detail, words, autoWords, labelsOf, leads: model.leads, leadOf: model.leadOf };
}

// Herdr's spaces as the views group them: a worktree space under its main checkout's.
export const groupSpaces = () => spaces().map((s) => ({ id: s.id, name: s.name, machine: s.machine ?? null, parent: (shared(SHARED_KEYS.spaceParents) ?? {})[s.id] ?? null }));

// Deletes a start's image folder: only a folder mktemp made for it.
/** @param {string} dir */
export async function removeImageFolder(dir) {
  if (!(dir.split("/").pop() ?? "").startsWith(`${IMAGE_FOLDER_PREFIX}.`)) return;
  await exec("rm", ["-rf", dir]).catch(() => null);
}

export const getNewAgentFile = () => `${appHome()}/hub/new-agent.json`;

// The last queued write: each change reads the file only after the one before it wrote, so two quick
// toggles don't race on the same text and fail the second write's check.
/** @type {Promise<void>} */
let newAgentFileWrites = Promise.resolve();

// Writes a change to hub/new-agent.json (omnia-work and setup.sh read its repos folder too).
/** @param {import("./newAgent.js").SettingsChange} change @returns {Promise<void>} */
export function changeNewAgentFile(change) {
  newAgentFileWrites = newAgentFileWrites.then(() => writeNewAgentChange(change));
  return newAgentFileWrites;
}

/** @param {import("./newAgent.js").SettingsChange} change */
async function writeNewAgentChange(change) {
  try {
    await exec("mkdir", ["-p", `${appHome()}/hub`]);
    const before = await readTextFile(getNewAgentFile());
    const next = changeNewAgentSettings({ text: before, change });
    await writeTextFile(getNewAgentFile(), next, before);
    setShared(NEW_AGENT_SETTINGS_STORE, readNewAgentSettings(next));
  } catch (error) {
    notify({ title: "Could not save the New agent settings", body: String(error), level: "warning" });
  }
}

// Deletes a view: the list falls back to By status, and its agents lose their section labels.
/** @param {string} viewId */
export const removeView = (viewId) => {
  saveAgentViews((views) => deleteView({ views, viewId }));
  if (shared(AGENTS_LAYOUT_STORE) === `${CUSTOM_LAYOUT_PREFIX}${viewId}`) setShared(AGENTS_LAYOUT_STORE, "status");
  request({ kind: "clearSectionLabels", viewId, sectionIds: null });
};
