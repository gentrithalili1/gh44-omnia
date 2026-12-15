// The agents list's shared parts: the constants, helpers and stores more than one of its files use
// (main.js and the method files it mixes in).

import { hc, shared, setShared, settings } from "herdr";
import { listAgents, listTerminals, listPanes, listSpaces } from "./live.js";
import { addRequest } from "./requests.js";
import { getLeadModel, getOwnStatus, getParentOf } from "./leads.js";
import { getDisplayName } from "./names.js";
import { getCrownGold } from "./crew.js";
import { isOmniaIconsShown } from "./crewIcon.js";
import { SHARED_KEYS } from "./stores.js";
import { getLabelRank, sortByRank } from "./ranks.js";
import { leadPanes, title, getRowDetails } from "./rowNames.js";

// A section of the custom view on screen, as a drop target: its rows top to bottom with their ranks.
/** @typedef {{ viewId: string, sectionId: string | null, name: string, isUnsorted: boolean, rows: { address: string, rank: number | null }[] }} DropSection */
// Where New agent… from a custom view's menu (sectionId null) or a section's lands.
/** @typedef {{ viewId: string, sectionId: string | null }} NewAgentPlace */

export const REQUEST_STORE = "omnia.agents.request";
export const MONO_FONT = "Lilex";
// A lead's crown on its agent icon (px).
export const LEAD_CROWN = 12;
// Every agent row's title (top level, grouped, lead, sub-agent), and every label on a row (space and
// branch chips, its lead's name).
export const ROW_TEXT = 13;
export const ROW_LABEL_TEXT = 11;
// omnia-work (bin/) picks the repo, makes the worktree and opens Claude there; Haiku names a new tab.
// It lists the repos folder's repos for the Repo select too.
export const OPEN_WORK = "omnia-work";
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
// Recently closed (closed.js): the view menu's item swaps the list to the Claude agents closed
// in the last day, remembered. Remove from list hides a session here only.
export const CLOSED_VIEW_KEY = "closedView";
export const CLOSED_HIDDEN_KEY = "closedHidden";
// A closed agent's Undo toast command ("undo-close-<id>").
export const UNDO_CLOSE_COMMAND = "undo-close-";
// Settings › General › Sidebar's "Omnia icons": every agent is an Omnia icon (crew.js).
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
  const all = listTerminals();
  // Its own status: not working while it only waits on a background shell (leads.js getOwnStatus).
  const reports = new Map(all.map((x) => [x.address, x.report]));
  let list = listAgents().map((a) => ({ ...a, status: getOwnStatus({ status: a.status, report: reports.get(a.address) }) }));
  const listed = new Map(list.map((a) => [a.address, a.status]));
  // Under its lead: its hc parent, or the lead a drag moved it to. seen: a label loop can't recurse.
  const tree = (addr, lead = [], seen = new Set([addr])) => {
    // In their manual order (a drag among them sets it), unranked ones after in Herdr's.
    const kids = sortByRank({ items: all.filter((k) => getParentOf(k) === addr && k.state === "live" && !seen.has(k.address)), rankOf: (k) => getLabelRank(k.labels) });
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
  const tabLeads = leadPanes(listPanes());
  const tabs = new Map(listSpaces().flatMap((s) => s.tabs).map((tab) => [tab.id, tab]));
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
export const groupSpaces = () => listSpaces().map((s) => ({ id: s.id, name: s.name, machine: s.machine ?? null, parent: (shared(SHARED_KEYS.spaceParents) ?? {})[s.id] ?? null }));
