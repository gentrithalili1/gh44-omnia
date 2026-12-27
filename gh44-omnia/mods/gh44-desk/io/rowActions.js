// The sidebar's row actions (slice 2.5, 04 ★2; desk.js rowMenu, termMenu, groupMenu, finishRename,
// togglePin, stopAgent, closeAgents): opening a menu overlay, and running what it picked. A menu
// overlay goes when it closes, so it queues its pick in omnia.desk.rowActs and runs
// gh44-desk.rowAct; the tab row (always shown) runs the queue with its own cx (06 change 60).
// Demo mode never reaches Herdr: its renames, pins, stops and closes live in omnia.desk.menuDemo
// and the demo world shows them (model/menus.js withDemoMenu). Thin: the item lists are model/menus.js.
import { run, openOverlay, closeOverlay, terminals, panes, spaces, focused, hc, checking, settings } from "herdr";
import {
  getRowMenu, getTermMenu, getSelectionMenu, getGroupMenu, getSpaceMenu, getCheckoutMenu, parseCheckoutMenuValue, getWorktreeMenu, parseWorktreeMenuValue, getMachineMenu, getClosedMenu, getMenuSize, CLOSED_HIDDEN_KEPT, getCloseSet, getCloseAsk, getSpaceCloseAsk, getCloseOrder, getSpaceCloseOrder, getPaneTitle, parseMenuKey,
  getMenuPoint, readMenuSpot, getLensMenu, getSelMoveMenu, getSectionRuleMenu, getPaneMenu, getSplitLead, parsePaneMenuValue, PANE_COMMANDS,
  readMenuDemo, addDemoClose, dropDemoClose, ROW_TOASTS, SESSION_LABEL,
} from "../model/menus.js";
import { getDeskTerminals, parseCheckoutSpaceId, FOLD, SIDE } from "../model/sidebar.js";
import { parseSelectionMenuValue } from "../model/treeNav.js";
import { LOCAL_MACHINE } from "../model/world.js";
import { getRuleFieldItems, getRuleValueItems, readRules } from "../model/rules.js";
import { getMember } from "../model/world.js";
import { openMainSpace } from "./mainSpaces.js";
import { MAIN_CHECKOUT, toWorktreeValue } from "../lib/agents/newAgent.js";
import { addRequest, getNewRequests } from "../lib/agents/requests.js";
import { readStore, writeStore } from "./shared.js";
import { readWorld, readInput, isDemo } from "./live.js";
import { putOnStage } from "./stage.js";
import { openNewWork } from "./newWork.js";
import { openFolderSpace, chooseReposFolder } from "./newPicker.js";
import { showToast } from "./toasts.js";
import { setLabels, interrupt, keys, send } from "./hc.js";
import { readClosed, reopenClosed } from "./closed.js";
import * as tabsIo from "./tabs.js";
import { addFilter } from "./search.js";
import {
  readViewList, readView, withClaims, setLens, openViewEditor, addSectionFromMenu, startFilterView, addRuleWithUndo, removeRulesWithUndo, setRest,
  moveTeamsWithUndo, openQuickView,
} from "./views.js";
import { getSelectedRoots, getMoveView } from "../model/views.js";
import { getActiveTab } from "../model/tabs.js";
import { readPaneMember } from "./paneMember.js";
import { getPaneClose } from "../model/paneClose.js";
import { endAgents } from "./paneClose.js";
import { openWorktrees, runWorktreeJob } from "./worktrees.js";

const NAME_LABEL = "omnia.name";
// What a Stop's Undo sends: a ctrl+c cannot be taken back, so Undo asks the agent to go on.
const RESUME_TEXT = "Continue where you left off.";
// A Restart waits this long after ctrl+c before it types the command again.
const RESTART_PAUSE_MS = 600;
// A close's Undo waits for hc to list the closed agents as finished: this often, this many times.
const REOPEN_WAIT = { everyMs: 500, tries: 12 };
// Close space waits this long for Herdr to end the space (10 seconds).
const SPACE_CLOSE_WAIT = { everyMs: 500, tries: 20 };
// The close dialog's box: its panel (parts/closeAsk.js) is centered in it, with room for its shadow.
const CLOSE_ASK_BOX = { width: 560, height: 360 };

/** @typedef {import("../model/menus.js").MenuAction} MenuAction */
/** @typedef {import("../model/menus.js").MenuEntry} MenuEntry */

// ── Opening a menu ──

// Shell tabs (slice 3.6): the terminal menu's Open uses them when they exist. Read when used, not
// at load: io/tabs.js and this file import each other through io/undo.js.
/** @returns {((p: { term: string }) => void) | null} */
const getOpenShellTab = () => {
  const open = /** @type {any} */ (tabsIo).openShellTab;
  return typeof open === "function" ? open : null;
};

// A terminal's pane, for its Rename… (Herdr's pane.rename asks for the name). Demo terminals have
// none: the demo menu shows Rename… as the live one does.
/** @param {string} id */
const readTermPane = (id) => /** @type {any[]} */ (panes() ?? []).find((p) => p.terminal === id)?.pane ?? null;

// The plain terminals among some ids (a selection holds agents and terminals).
/** @param {string[]} ids */
const readPickedTerms = (ids) => getDeskTerminals(readInput()).filter((t) => ids.includes(t.id));

/**
 * A menu's items, read fresh from the world: `agent:<id>`, `term:<id>`, `selection:<id>,<id>` (several selected rows), `space:<id>`, `wtrow:<space>`
 * (a worktree row open as a space), `wtfolder:<json>` (one that is not), `machine:<machine>`, `closed:<id>`, `status:<group>`, or the
 * search funnel's picker: `filter:pick` (the field), `filter:<field>` (its values; slice 2.7), or a
 * terminal pane's: `pane:<pane> <terminal>` (round 8).
 * ports: the terminal's port chips (the sidebar polls them), for `term:` menus; facts: the space's
 * repo and worktree (the sidebar polls io/git.js), for `space:` and `wtrow:` menus; closed: the Recently closed
 * row (the sidebar polls io/closed.js), for `closed:` menus.
 * @param {{ menuKey: string, ports?: number[], facts?: import("../model/menus.js").SpaceFacts | null,
 *   closed?: import("../model/sidebar.js").ClosedRow | null }} params @returns {MenuEntry[]}
 */
export const readMenuItems = ({ menuKey, ports = [], facts = null, closed = null }) => {
  const world = readWorld();
  const side = String(readStore("side"));
  const { kind, value } = parseMenuKey(menuKey);
  switch (kind) {
    case "agent": {
      const member = getMember({ world, id: value });
      return member ? getRowMenu({ member, members: world.members, side, canQuickView: true }) : [];
    }
    case "term": {
      const terminal = getDeskTerminals(readInput()).find((t) => t.id === value);
      return terminal ? getTermMenu({ terminal, ports, canOpen: getOpenShellTab() !== null, canRename: isDemo() || readTermPane(value) !== null }) : [];
    }
    // Several selected rows: only what fits them all.
    case "selection": {
      const picked = parseSelectionMenuValue(value);
      const terms = readPickedTerms(picked);
      const agents = world.members.filter((m) => picked.includes(m.id));
      return getSelectionMenu({ ids: [...agents, ...terms].map((x) => x.id), counts: { agents: agents.length, terminals: terms.length } });
    }
    case "space":
      return world.spaces.some((s) => s.id === value)
        ? getSpaceMenu({ space: value, members: world.members, side, canQuickView: true, facts: facts ?? undefined })
        : [];
    // A worktree row open as a space: its space's menu, New agent… on this checkout.
    case "wtrow":
      return world.spaces.some((s) => s.id === value)
        ? getSpaceMenu({ space: value, members: world.members, side, canQuickView: true, facts: facts ?? undefined, isWorktreeRow: true })
        : [];
    // A worktree row not open as a space: a menu on its folder.
    case "wtfolder": {
      const worktree = parseWorktreeMenuValue(value);
      return world.spaces.some((s) => s.id === worktree.space) ? getWorktreeMenu(worktree) : [];
    }
    case "checkout": {
      const { space, kids } = parseCheckoutMenuValue(value);
      const checkout = parseCheckoutSpaceId(space);
      if (!checkout) return [];
      return getCheckoutMenu({ folder: checkout.folder, kids: kids.filter((k) => world.spaces.some((s) => s.id === k)), members: world.members });
    }
    case "machine": {
      const machines = [...new Set(world.spaces.map((s) => s.machine))];
      return machines.includes(value) ? getMachineMenu({ machine: value, machines, fold: /** @type {Record<string, boolean>} */ (readStore("fold") ?? {}) }) : [];
    }
    case "closed":
      return closed && closed.id === value ? getClosedMenu({ row: closed }) : [];
    case "status":
      return getGroupMenu({ menuKey, members: world.members });
    case "filter":
      return /** @type {MenuEntry[]} */ (value === "pick" ? getRuleFieldItems({ hasClosed: true }) : getRuleValueItems({ field: value, world }));
    // Slice 2.8: the view menu, a section's or Unsorted's menu, the selection bar's Move, a section's rule picker.
    case "lens":
      return getLensMenu({ lens: String(readStore("lens")), views: readViewList() });
    case "section":
    case "unsorted": {
      const menuView = withClaims(readView(kind === "section" ? value.split("/")[0] : value));
      return getGroupMenu({ menuKey, members: world.members, menuView });
    }
    case "selmove": {
      const view = getMoveView({ views: readViewList(), lens: String(readStore("lens")) });
      const ids = /** @type {{ ids?: string[] } | null} */ (readStore("sel"))?.ids ?? [];
      return view ? getSelMoveMenu({ view, roots: getSelectedRoots({ ids, members: world.members }) }) : [];
    }
    case "pane":
      return readPaneMenu({ world, value });
    case "secrule": {
      const [viewId, sectionId, field = null] = value.split("/");
      const section = readView(viewId)?.sections.find((s) => s.id === sectionId);
      return section ? getSectionRuleMenu({ viewId, sectionId, sectionName: section.name, field, world }) : [];
    }
    default:
      return [];
  }
};

// Round 8: a terminal pane's menu, Herdr's with New sub agent… in place of the splits in a team tab.
/** @param {{ world: import("../model/world.js").DeskWorld, value: string }} params @returns {MenuEntry[]} */
const readPaneMenu = ({ world, value }) => {
  const { pane, terminal } = parsePaneMenuValue(value);
  const all = /** @type {any[]} */ (terminals() ?? []);
  const term = all.find((t) => t.address === terminal);
  if (!term) return [];
  const parent = term.parent ? all.find((t) => t.address === term.parent) ?? null : null;
  const own = /** @type {any[]} */ (panes() ?? []).find((p) => p.pane === pane) ?? null;
  const member = own ? readPaneMember({ world, pane: own }) : getMember({ world, id: terminal });
  const tab = getActiveTab({ tabs: readStore("tabs"), active: readStore("active") });
  return getPaneMenu({
    pane, terminal, isInTab: own !== null, isToProgram: term.labels?.["herdr.right-click"] === "program",
    parent: parent ? { name: parent.name || parent.address } : null, lead: getSplitLead({ members: world.members, member, tab }),
  });
};

// ⌘W and ⌘⇧W (gh44-desk.closeTab, gh44-desk.closePane). Unbound, Desk ran Herdr's own tab.close
// and pane.close, which end an agent without asking (tab.close asks only for a space's last tab).
// ⌘W closes the shown Desk tab, as its ×: its agents keep running, Undo brings it back. ⌘⇧W closes
// the focused pane as a window (closePane below): an agent's last pane asks first, with its sub agents.
export const closeFocusedTab = () => {
  if (checking()) return;
  // The shown tab as the tab row draws it: the stored one may be a tab whose team is gone.
  const { active } = tabsIo.readTabs();
  if (active) tabsIo.closeTabWithUndo({ id: active });
};

// A tab's × held (parts/tabHold.js): what the tab shows ends for good, a team with its lead or a
// terminal. The hold is the confirmation, so it does not ask; a team's toast has Undo.
/** @param {{ id: string }} params */
export const endTab = ({ id }) => {
  if (checking()) return;
  const tab = tabsIo.readTabs().tabs.find((t) => t.id === id);
  if (!tab) return;
  switch (tab.kind) {
    case "team":
      if (tab.root) closeAgents([tab.root]);
      return;
    case "shell":
      if (tab.term) closeTerm(tab.term);
      return;
    default:
      throw new Error(`unknown tab kind: ${/** @type {any} */ (tab).kind}`);
  }
};

/** @param {{ pane?: string | null }} [params] pane: closePane:<pane> names one; else the focused pane. */
export const closeFocusedPane = ({ pane = null } = {}) => {
  if (checking()) return;
  if (pane) {
    closePane({ pane });
    return;
  }
  const at = focused();
  closePane({ pane: at?.pane ?? null, terminal: at?.terminal ?? null });
};

// Round 9: a pane closes as a window does (model/paneClose.js): an agent's pane asks first, then
// ends it with its team. With no pane (the keyboard in an agent block) the terminal's agent is
// asked about. Demo panes are probes: an agent's asks, as before.
/** @param {{ pane: string | null, terminal?: string | null }} params */
const closePane = ({ pane: id, terminal = null }) => {
  const world = readWorld();
  const all = /** @type {import("../model/paneClose.js").ClosePane[]} */ (panes() ?? []);
  const own = id ? all.find((p) => p.pane === id) ?? null : null;
  const member = own ? readPaneMember({ world, pane: /** @type {any} */ (own) }) : terminal ? getMember({ world, id: terminal }) : null;
  if (!own || isDemo()) {
    if (member) askCloseAgents([member.id]);
    return;
  }
  const step = getPaneClose({ pane: own, member: member?.id ?? null, panes: all, spaces: /** @type {any[]} */ (spaces() ?? []) });
  switch (step.kind) {
    case "agent":
      askCloseAgents([step.id]);
      return;
    case "terminal":
      run("terminal.kill", { terminal: step.terminal });
      return;
    case "pane":
      run("pane.close", { pane: step.pane });
      return;
    default:
      throw new Error(`unknown pane close: ${/** @type {any} */ (step).kind}`);
  }
};

// Round 8: ⌘D and ⌘⇧D (gh44-desk.split:right|down). In a team tab the focused pane's split is New
// sub agent… under its lead, as the pane menu's; elsewhere Herdr's pane.split, as the global keys.
/** @param {{ direction: string | null }} params */
export const splitFocused = ({ direction }) => {
  if (checking()) return;
  const world = readWorld();
  const at = focused();
  const own = at?.pane ? /** @type {any[]} */ (panes() ?? []).find((p) => p.pane === at.pane) ?? null : null;
  const member = own ? readPaneMember({ world, pane: own }) : at?.terminal ? getMember({ world, id: at.terminal }) : null;
  const tab = getActiveTab({ tabs: readStore("tabs"), active: readStore("active") });
  const lead = getSplitLead({ members: world.members, member, tab });
  if (lead) {
    openNewWork({ lead });
    return;
  }
  if (!isDemo()) run("pane.split", { direction: direction === "down" ? "down" : "right" });
};

/**
 * Open a menu as a popup overlay (frame none: parts/menu.js draws the panel), at the pointer of a
 * right-click or under a box (a header's button, the keyboard's row). A second menu replaces the first.
 * @param {{ menuKey: string, spot: import("../model/menus.js").MenuSpot | null, ports?: number[], facts?: import("../model/menus.js").SpaceFacts | null,
 *   closed?: import("../model/sidebar.js").ClosedRow | null }} params
 */
export const openRowMenu = ({ menuKey, spot, ports = [], facts = null, closed = null }) => {
  if (checking()) return;
  const items = readMenuItems({ menuKey, ports, facts, closed });
  if (items.length === 0) return;
  closeRowMenu();
  const size = getMenuSize({ items });
  const zoom = Number(settings()?.zoom ?? 1) || 1;
  // spot rides along so a picker's second step opens where the first was (slice 2.7).
  const id = openOverlay({ mod: "gh44-desk", kind: "popup", frame: "none", ...size, at: spot ? getMenuPoint({ spot, width: size.width * zoom }) : "pointer", props: { part: "menu", menuKey, ports, facts, closed, spot } });
  writeStore({ name: "menuKey", value: menuKey });
  writeStore({ name: "menuOverlay", value: id });
};

export const closeRowMenu = () => {
  const open = readStore("menuOverlay");
  if (!open) return;
  writeStore({ name: "menuOverlay", value: null });
  closeOverlay(String(open));
};

// The menu overlay went on its own (esc, a click beside it): forget it if it is still the open one.
/** @param {string | null} id */
export const forgetRowMenu = (id) => {
  if (id && readStore("menuOverlay") === id) writeStore({ name: "menuOverlay", value: null });
};

// ── The queue ──

let seq = 0;

// Queue an action for the tab row and wake it.
/** @param {MenuAction} action */
export const queueRowAction = (action) => {
  if (checking()) return;
  seq += 1;
  const now = Date.now();
  // The action rides whole under `action`: the request's own id and at would overwrite its fields.
  writeStore({ name: "rowActs", value: addRequest({ saved: readStore("rowActs"), action: { action }, id: `act-${now}-${seq}`, now }) });
  run("gh44-desk.rowAct");
};

/** @type {Set<string>} */
const handled = new Set();

// The tab row's command: run every queued action once, each in its own task.
/** @param {{ cx: any }} params */
export const runQueuedRowActions = ({ cx }) => {
  const queue = getNewRequests({ saved: readStore("rowActs"), handled });
  if (queue.length === 0) return;
  for (const r of queue) handled.add(r.id);
  writeStore({ name: "rowActs", value: [] });
  for (const request of queue) {
    const action = /** @type {MenuAction} */ (request.action);
    if (!action || typeof action.kind !== "string") continue;
    cx.spawn(async (/** @type {any} */ cx) => {
      try {
        await runRowAction({ action, cx });
      } catch (error) {
        console.log(`gh44-desk: row action ${action.kind} failed: ${error}`);
        showToast({ text: firstLine(error) });
      }
    });
  }
};

/** @param {unknown} error */
const firstLine = (error) => String(error instanceof Error ? error.message : error).trim().split("\n")[0];

// ── Running one ──

/** @param {{ action: MenuAction, cx: any }} params */
const runRowAction = async ({ action, cx }) => {
  switch (action.kind) {
    case "open":
      putOnStage({ id: String(action.id) });
      return;
    case "rename":
      startRename(String(action.id));
      return;
    case "renameTo":
      await renameAgent({ id: String(action.id), name: String(action.name ?? ""), isUndo: action.isUndo === true });
      return;
    case "newChild":
      openNewWork({ lead: String(action.id) });
      return;
    // Round 8: the pane menu's Herdr items (model/menus.js getPaneMenu).
    case "herdrPane":
      if (!isDemo() && PANE_COMMANDS.includes(String(action.command))) run(String(action.command), /** @type {Record<string, unknown>} */ (action.args ?? {}));
      return;
    case "newWork":
      openNewWork({ space: String(action.space), checkout: typeof action.checkout === "string" ? action.checkout : null });
      return;
    case "pin":
      pinAgents({ ids: /** @type {string[]} */ (action.ids ?? []), isOn: action.isOn === true });
      return;
    case "stop":
      await stopAgent(String(action.id));
      return;
    case "resume":
      await resumeAgent(String(action.id));
      return;
    case "closePane":
      closePane({ pane: String(action.pane ?? "") || null });
      return;
    case "close":
      if (action.isConfirmed === true) closeAgents(/** @type {string[]} */ (action.ids ?? []));
      else askCloseAgents(/** @type {string[]} */ (action.ids ?? []));
      return;
    case "reopen":
      await reopenAgents({ ids: /** @type {string[]} */ (action.ids ?? []), cx });
      return;
    case "openTerm":
      getOpenShellTab()?.({ term: String(action.id) });
      return;
    case "restartTerm":
      await restartTerm({ id: String(action.id), cx });
      return;
    case "stopTerm":
      await stopTerm(String(action.id));
      return;
    case "renameTerm":
      renameTerm(String(action.id));
      return;
    case "closeTerm":
      closeTerm(String(action.id));
      return;
    // Round 6 item 6: a space's menu, as gh44-omnia's and Herdr's own (stock commands and dialogs).
    case "newTab":
      if (!isDemo()) run("tab.new", { space: String(action.space) });
      return;
    case "renameSpace":
      if (!isDemo()) run("space.rename", { id: String(action.space) });
      return;
    case "closeSpace":
      if (action.isConfirmed === true) await closeSpace({ space: String(action.space), cx });
      else askCloseSpace(String(action.space));
      return;
    // A main checkout not open as a space: open it, then Herdr asks for its name.
    case "renameCheckout": {
      const before = String(action.space);
      const id = isDemo() ? null : await openMainSpace({ folder: String(action.folder), machine: toHerdrMachine(readSpaceMachine(before)), before, cx });
      if (id) run("space.rename", { id });
      return;
    }
    case "worktree":
      openWorktrees({ space: String(action.space), step: String(action.step), folder: typeof action.folder === "string" ? action.folder : null });
      return;
    // The dialog's own changes, which outlive it (io/worktrees.js runInTabRow).
    case "worktreeJob":
      await runWorktreeJob({ id: String(action.id), cx });
      return;
    case "worktreeAgent":
      startInWorktree({ space: String(action.space), folder: String(action.folder), isMain: action.isMain === true });
      return;
    case "worktreeTab":
      if (!isDemo()) run("space.new", { folder: String(action.folder), machine: toHerdrMachine(readSpaceMachine(String(action.space))), focus: true });
      return;
    // Round 6: a machine head's menu and a Recently closed row's.
    case "newSpace":
      if (!isDemo()) run("space.new", { machine: toHerdrMachine(String(action.machine)) });
      return;
    // The New picker's folder picks (io/newPicker.js), which outlive its overlay.
    case "openFolderSpace":
      await openFolderSpace();
      return;
    case "chooseReposFolder":
      await chooseReposFolder();
      return;
    case "newWorkOn": {
      const space = readWorld().spaces.find((s) => s.machine === action.machine)?.id ?? null;
      openNewWork(space ? { space } : {});
      return;
    }
    case "renameMachine":
      renameMachine(String(action.machine));
      return;
    case "foldMachines": {
      const fold = /** @type {Record<string, boolean>} */ (readStore("fold") ?? {});
      const machines = /** @type {string[]} */ (action.machines ?? []);
      writeStore({ name: "fold", value: { ...fold, ...Object.fromEntries(machines.map((m) => [FOLD.machine(m), action.isFolded === true])) } });
      return;
    }
    case "reopenClosed":
      await reopenFromMenu({ id: String(action.id), name: String(action.name ?? action.id), scope: action.scope === "one" ? "one" : "all", cx });
      return;
    case "hideClosed":
      hideClosed(String(action.key));
      return;
    // Slice 2.7: the search funnel's picker, step two at the same spot, then the chip.
    case "ruleField":
      openRowMenu({
        menuKey: typeof action.menuKey === "string" ? action.menuKey : `filter:${String(action.field)}`,
        spot: readMenuSpot(action.spot),
      });
      return;
    // Slice 2.8: custom views (io/views.js).
    case "setLens":
      setLens(String(action.lens));
      return;
    case "editView":
      openViewEditor({ viewId: typeof action.viewId === "string" ? action.viewId : null, nameRuleFor: typeof action.nameRuleFor === "string" ? action.nameRuleFor : null });
      return;
    // A section's or Unsorted's menu (gh44-agents' place menu): New agent… lands there, New section
    // opens the editor on it, Delete section… opens it asking.
    case "newWorkIn":
      openNewWork({ place: { viewId: String(action.viewId), sectionId: typeof action.sectionId === "string" ? action.sectionId : null } });
      return;
    case "newSectionIn":
      addSectionFromMenu({ viewId: String(action.viewId), parentId: typeof action.parentId === "string" ? action.parentId : null });
      return;
    case "deleteSectionAsk":
      openViewEditor({ viewId: String(action.viewId), deleteSectionId: String(action.sectionId) });
      return;
    case "filterView":
      startFilterView();
      openRowMenu({ menuKey: "filter:pick", spot: readMenuSpot(action.spot) });
      return;
    case "sectionRulePick":
      openRowMenu({ menuKey: `secrule:${String(action.viewId)}/${String(action.sectionId)}`, spot: readMenuSpot(action.spot) });
      return;
    case "addSectionRule": {
      const [rule] = readRules([action.rule]);
      if (rule) addRuleWithUndo({ viewId: String(action.viewId), sectionId: String(action.sectionId), rule });
      return;
    }
    case "removeRules":
      removeRulesWithUndo({ viewId: String(action.viewId), sectionId: String(action.sectionId) });
      return;
    case "setRest":
      setRest({ viewId: String(action.viewId), rest: action.rest === "hide" ? "hide" : "show" });
      return;
    case "moveTeams":
      await moveTeamsWithUndo({ ids: /** @type {string[]} */ (action.ids ?? []), viewId: String(action.viewId), sectionId: String(action.sectionId) });
      return;
    // Slice 2.10: Quick view of this team or space (io/views.js).
    case "quickView":
      openQuickView({ scope: action.scope === "space" ? "space" : "team", id: String(action.id) });
      return;
    case "addFilter": {
      const [rule] = readRules([action.rule]);
      if (rule) addFilter(rule);
      return;
    }
    default:
      throw new Error(`gh44-desk: no row action "${action.kind}"`);
  }
};

// ── Rename (desk.js startRename, finishRename) ──

// The row turns into a field; in Sections the Agents section opens so the row shows.
/** @param {string} id */
export const startRename = (id) => {
  if (String(readStore("side")) === SIDE.sections) {
    const fold = /** @type {Record<string, boolean>} */ (readStore("fold"));
    if (fold[FOLD.agents]) writeStore({ name: "fold", value: { ...fold, [FOLD.agents]: false } });
  }
  writeStore({ name: "renaming", value: { id, at: Date.now() } });
};

// The name as Desk shows it before a rename: its omnia.name label, else none.
/** @param {string} id */
const readNameLabel = (id) => getMember({ world: readWorld(), id })?.labels?.[NAME_LABEL] ?? "";

/**
 * Name an agent: the omnia.name label (lib getRenameLabels' label) and its pane's title, numbered
 * as the lead brief titles children. An empty name gives it back its own name. Undo names it back.
 * @param {{ id: string, name: string, isUndo?: boolean }} params
 */
export const renameAgent = async ({ id, name, isUndo = false }) => {
  const world = readWorld();
  const member = getMember({ world, id });
  if (!member) return;
  const prev = readNameLabel(id);
  const next = name.trim();
  if (isDemo()) {
    const m = readMenuDemo(readStore("menuDemo"));
    const names = { ...m.names };
    if (next) names[id] = next;
    else delete names[id];
    writeStore({ name: "menuDemo", value: { ...m, names } });
  } else {
    try {
      await setLabels({ terminal: id, labels: { [NAME_LABEL]: next } });
      if (member.pane) run("pane.rename", { pane: member.pane, name: next ? getPaneTitle({ n: member.n, name: next }) : "" });
    } catch (error) {
      showToast({ text: ROW_TOASTS.failed({ what: "rename", name: member.label, reason: firstLine(error) }) });
      return;
    }
  }
  if (isUndo) return;
  showToast({ text: ROW_TOASTS.renamed(next), undo: { kind: "rowAct", action: { kind: "renameTo", id, name: prev, isUndo: true } } });
};

// ── Pin (desk.js togglePin): Herdr keeps pins with the terminal ──

/** @param {{ ids: string[], isOn: boolean }} params */
const pinAgents = ({ ids, isOn }) => {
  const world = readWorld();
  const names = ids.map((id) => getMember({ world, id })?.name).filter(Boolean);
  if (names.length === 0) return;
  if (isDemo()) {
    const m = readMenuDemo(readStore("menuDemo"));
    writeStore({ name: "menuDemo", value: { ...m, pinned: { ...m.pinned, ...Object.fromEntries(ids.map((id) => [id, isOn])) } } });
  } else {
    for (const id of ids) run("terminal.pin", { terminal: id, pinned: isOn });
  }
  showToast({ text: ROW_TOASTS.pinned({ isOn, name: String(names[0]), count: names.length }) });
};

// ── Copy session id (the menu copies it with its own cx: the clipboard wants a live call) ──

/** @param {string} id @returns {{ session: string, label: string } | null} */
export const readSession = (id) => {
  const member = getMember({ world: readWorld(), id });
  if (!member) return null;
  return { session: member.labels?.[SESSION_LABEL] ?? "", label: member.label };
};

// ── Stop (desk.js stopAgent): ctrl+c ends the turn, the session stays ──

/** @param {string} id */
const stopAgent = async (id) => {
  const member = getMember({ world: readWorld(), id });
  if (!member) return;
  if (isDemo()) {
    const m = readMenuDemo(readStore("menuDemo"));
    writeStore({ name: "menuDemo", value: { ...m, stopped: [...m.stopped.filter((x) => x !== id), id] } });
  } else {
    try {
      await interrupt({ terminal: id });
    } catch (error) {
      showToast({ text: ROW_TOASTS.failed({ what: "stop", name: member.label, reason: firstLine(error) }) });
      return;
    }
  }
  showToast({ text: ROW_TOASTS.stopped(member.label), undo: { kind: "rowAct", action: { kind: "resume", id } } });
};

// A Stop's Undo: the demo agent works again; a live one is asked to go on.
/** @param {string} id */
const resumeAgent = async (id) => {
  if (isDemo()) {
    const m = readMenuDemo(readStore("menuDemo"));
    writeStore({ name: "menuDemo", value: { ...m, stopped: m.stopped.filter((x) => x !== id) } });
    return;
  }
  await send({ terminal: id, text: RESUME_TEXT });
};

// ── Close (desk.js closeAgents): a lead takes its team; Undo reopens from Recently closed ──

// Round 8 item 6: every Close (a row menu, the selection bar, an agent's last pane) asks first in
// Desk's close dialog (parts/closeAsk.js). Its Close queues the same action with isConfirmed, so it
// ends what it asked about; Cancel closes nothing.
/** @param {string[]} ids */
const askCloseAgents = (ids) => {
  const ask = getCloseAsk({ members: readWorld().members, ids, terminals: readPickedTerms(ids) });
  if (!ask) return;
  openCloseAsk({ ask, action: { kind: "close", ids } });
};

// One close dialog at a time: a second replaces the first.
/** @param {{ ask: { title: string, detail: string }, action: MenuAction }} params */
const openCloseAsk = ({ ask, action }) => {
  const open = readStore("closeAskOverlay");
  if (open) closeOverlay(String(open));
  const id = openOverlay({ mod: "gh44-desk", kind: "dialog", frame: "none", modal: true, ...CLOSE_ASK_BOX, props: { part: "closeAsk", ask, action } });
  writeStore({ name: "closeAskOverlay", value: id });
};

// The dialog was answered or went: forget it if it is still the open one.
/** @param {string | null} id */
export const forgetCloseAsk = (id) => {
  if (id && readStore("closeAskOverlay") === id) writeStore({ name: "closeAskOverlay", value: null });
};

// ids: agents, and a selection's plain terminals; those have no Undo.
/** @param {string[]} ids */
const closeAgents = (ids) => {
  const world = readWorld();
  const { gone, tops } = getCloseSet({ members: world.members, ids });
  const terms = readPickedTerms(ids);
  if (gone.length === 0 && terms.length === 0) return;
  const name = getMember({ world, id: gone[0] })?.name ?? terms[0]?.name ?? gone[0];
  const text = terms.length > 0
    ? ROW_TOASTS.closedSelected({ agents: gone.length, terminals: terms.length })
    : ROW_TOASTS.closed({ name, count: gone.length });
  /** @type {{ undo?: import("../model/toasts.js").UndoAction }} */
  const undo = tops.length > 0 ? { undo: { kind: "rowAct", action: { kind: "reopen", ids: tops } } } : {};
  if (isDemo()) {
    const before = readStore("menuDemo");
    let m = readMenuDemo(before);
    const now = Date.now();
    for (const top of tops) {
      const member = getMember({ world, id: top });
      const ids = getCloseSet({ members: world.members, ids: [top] }).gone;
      const team = ids.map((id) => getMember({ world, id })).filter((x) => x !== null)
        .map((x) => ({ id: x.id, name: x.label ?? x.name, lead: x.lead ?? null }));
      m = addDemoClose({ menu: m, close: { id: top, name: member?.name ?? top, space: member?.space ?? null, at: now, ids, team } });
    }
    writeStore({ name: "menuDemo", value: m });
    showToast({ text, ...undo });
    return;
  }
  const termIds = terms.map((t) => t.id);
  tabsIo.dropEndedTabsNow({ gone: [...gone, ...termIds] });
  // Children first, so no lead ends with agents still under it; a lead's links band goes with it
  // (one left behind drew an empty pane).
  const failed = endAgents({ order: [...getCloseOrder({ members: world.members, gone }), ...termIds] });
  if (failed.length > 0) {
    showToast({ text: ROW_TOASTS.failed({ what: "close", name, reason: failed[0].reason }) });
    return;
  }
  showToast({ text, ...undo });
};

/** @param {string} space */
const askCloseSpace = (space) => {
  const world = readWorld();
  const name = world.spaces.find((s) => s.id === space)?.name;
  if (name === undefined) return;
  const terms = getDeskTerminals(readInput()).filter((t) => t.space === space);
  openCloseAsk({ ask: getSpaceCloseAsk({ name, space, members: world.members, terminals: terms }), action: { kind: "closeSpace", space } });
};

// Round 7 item 2: Close space ends all of its agents. Herdr ends the space's panes; once the space
// is gone, the agents it did not end (paneless sub agents, a team member paned elsewhere) end too,
// sub agents first.
/** @param {{ space: string, cx: any }} params */
const closeSpace = async ({ space, cx }) => {
  if (isDemo()) return;
  const order = getSpaceCloseOrder({ members: readWorld().members, space });
  run("space.close", { id: space, confirmed: true });
  if (order.length === 0) return;
  for (let i = 0; i < SPACE_CLOSE_WAIT.tries; i += 1) {
    await cx.sleep(SPACE_CLOSE_WAIT.everyMs);
    if (readInput().spaces.some((s) => s.id === space)) continue;
    const live = new Set(/** @type {any[]} */ (terminals() ?? []).filter((t) => (t.state ?? "live") === "live").map((t) => t.address));
    const failed = endAgents({ order: order.filter((id) => live.has(id)) });
    if (failed.length > 0) showToast({ text: ROW_TOASTS.failed({ what: "close", name: space, reason: failed[0].reason }) });
    return;
  }
};

// Reopen closed agents (a close's Undo): each with its team, once hc lists it finished.
/** @param {{ ids: string[], cx: any }} params */
const reopenAgents = async ({ ids, cx }) => {
  if (isDemo()) {
    let m = readMenuDemo(readStore("menuDemo"));
    for (const id of ids) m = dropDemoClose({ menu: m, id });
    writeStore({ name: "menuDemo", value: m });
    return;
  }
  const records = new Map();
  for (const id of ids) {
    for (let i = 0; i < REOPEN_WAIT.tries; i += 1) {
      const { model } = await readClosed({ records });
      if (model.agents.some((a) => a.address === id)) {
        const outcome = await reopenClosed({ model, address: id, cx });
        if (outcome.status === "failed") showToast({ text: ROW_TOASTS.failed({ what: "reopen", name: outcome.name, reason: outcome.reason }) });
        break;
      }
      await cx.sleep(REOPEN_WAIT.everyMs);
    }
  }
};

// Demo mode's Recently closed row: a close the menus made comes back.
/** @param {string} id */
export const reopenDemoClose = (id) => {
  const m = readMenuDemo(readStore("menuDemo"));
  if (!m.closed.some((c) => c.id === id)) return false;
  writeStore({ name: "menuDemo", value: dropDemoClose({ menu: m, id }) });
  return true;
};

// ── Terminals (desk.js termMenu) ──

/** @param {string} id */
const readTerm = (id) => {
  const terminal = getDeskTerminals(readInput()).find((t) => t.id === id) ?? null;
  const live = /** @type {any[]} */ (terminals() ?? []).find((t) => t.address === id) ?? null;
  return { terminal, live };
};

// Restart: ctrl+c, then the same command. A pane's shell gets the command typed again; a program
// hc ran on its own ends with the ctrl+c, so hc runs it again with the same name, folder and space.
/** @param {{ id: string, cx: any }} params */
const restartTerm = async ({ id, cx }) => {
  const { terminal, live } = readTerm(id);
  if (!terminal) return;
  if (isDemo()) {
    showToast({ text: ROW_TOASTS.restarted(terminal.name) });
    return;
  }
  try {
    await keys({ terminal: id, keys: ["ctrl+c"] });
    await cx.sleep(RESTART_PAUSE_MS);
    const isPaned = /** @type {any[]} */ (panes() ?? []).some((p) => p.terminal === id);
    const still = /** @type {any[]} */ (terminals() ?? []).find((t) => t.address === id);
    const isLive = (still?.state ?? "live") === "live" && Boolean(still);
    if (isLive && isPaned) {
      if (terminal.cmd) await send({ terminal: id, text: terminal.cmd });
    } else if (!isLive && Array.isArray(live?.argv) && live.argv.length > 0) {
      const space = live.labels?.["herdr.space"] ?? null;
      const result = await hc(["run", "--bg", ...(live.name ? ["--name", live.name] : []), ...(live.cwd ? ["--cwd", live.cwd] : []),
        ...(space ? ["--label", `herdr.space=${space}`] : []), "--", ...live.argv]);
      if ((result.code ?? 0) !== 0) throw new Error(String(result.stderr || result.stdout || "hc run failed.").trim());
    } else if (terminal.cmd) {
      await send({ terminal: id, text: terminal.cmd });
    }
  } catch (error) {
    showToast({ text: ROW_TOASTS.failed({ what: "restart", name: terminal.name, reason: firstLine(error) }) });
    return;
  }
  showToast({ text: ROW_TOASTS.restarted(terminal.name) });
};

/** @param {string} id */
const stopTerm = async (id) => {
  const { terminal } = readTerm(id);
  if (!terminal) return;
  if (!isDemo()) {
    try {
      await interrupt({ terminal: id });
    } catch (error) {
      showToast({ text: ROW_TOASTS.failed({ what: "stop", name: terminal.name, reason: firstLine(error) }) });
      return;
    }
  }
  showToast({ text: ROW_TOASTS.termStopped(terminal.name) });
};

// Rename… : Herdr asks for the name (pane.rename without one), as gh44-running's rename sets the
// pane's title. Demo terminals have no pane: nothing to rename.
/** @param {string} id */
const renameTerm = (id) => {
  const pane = readTermPane(id);
  if (isDemo() || !pane) return;
  run("pane.rename", { pane });
};

// Close: its pane goes (gh44-running's Close), or a terminal without one ends; a space's last pane
// ends with its terminal, so Herdr does not ask "Close space?" (model/paneClose.js getPaneClose).
/** @param {string} id */
const closeTerm = (id) => {
  const { terminal } = readTerm(id);
  if (!terminal) return;
  if (!isDemo()) {
    tabsIo.dropEndedTabsNow({ gone: [id] });
    const all = /** @type {import("../model/paneClose.js").ClosePane[]} */ (panes() ?? []);
    const own = all.find((p) => p.terminal === id) ?? null;
    const step = own ? getPaneClose({ pane: own, member: null, panes: all, spaces: /** @type {any[]} */ (spaces() ?? []) }) : null;
    if (step?.kind === "pane") run("pane.close", { pane: step.pane });
    else run("terminal.kill", { terminal: id });
  }
  showToast({ text: ROW_TOASTS.termClosed(terminal.name) });
};

// ── Spaces (round 6 item 6) ──

/** @param {string} space */
const readSpaceMachine = (space) => readWorld().spaces.find((s) => s.id === space)?.machine ?? LOCAL_MACHINE;

// New agent… on a worktree without a space: New work with that checkout picked. New work picks no
// checkout on another machine, so there Claude starts in the worktree right away, in a new space.
// isMain: the folder is the repo's main checkout, which New work picks by its own value.
/** @param {{ space: string, folder: string, isMain?: boolean }} params */
export const startInWorktree = ({ space, folder, isMain = false }) => {
  const machine = readSpaceMachine(space);
  if (machine === LOCAL_MACHINE) openNewWork({ space, checkout: isMain ? MAIN_CHECKOUT : toWorktreeValue(folder) });
  else if (!isDemo()) run("space.new", { folder, machine, argv: ["claude"], focus: true });
};

// ── Machines (round 6) ──

// Herdr names this computer "" in space.new; Desk calls it LOCAL_MACHINE.
/** @param {string} machine */
const toHerdrMachine = (machine) => (machine === LOCAL_MACHINE ? "" : machine);

// gh44-spaces' rename box writes the shared omnia.machine.names, which Desk's machine heads read.
const MACHINE_EDIT_BOX = { width: 360, height: 150 };

/** @param {string} machine */
const renameMachine = (machine) => {
  if (isDemo()) return;
  try {
    openOverlay({ mod: "gh44-spaces", kind: "popup", ...MACHINE_EDIT_BOX, props: { machineEdit: { machine: machine === LOCAL_MACHINE ? null : machine } } });
  } catch (error) {
    showToast({ text: ROW_TOASTS.failed({ what: "rename", name: machine, reason: firstLine(error) }) });
  }
};

// ── Recently closed (round 6) ──

// Reopen from a closed row's menu: the whole team (all) or only the lead (one). Demo: a close the
// row menu made comes back.
/** @param {{ id: string, name: string, scope: "all" | "one", cx: any }} params */
const reopenFromMenu = async ({ id, name, scope, cx }) => {
  showToast({ text: ROW_TOASTS.reopening(name) });
  if (isDemo()) {
    reopenDemoClose(id);
    return;
  }
  const { model } = await readClosed({ records: new Map() });
  const session = model.agents.find((a) => a.address === id)?.session ?? "";
  const outcome = await reopenClosed({ model, address: id, scope, cx });
  if (outcome.status === "failed") showToast({ text: ROW_TOASTS.failed({ what: "reopen", name: outcome.name, reason: outcome.reason }) });
  // A reopened session shows again when it closes again (gh44-agents unhideClosed).
  if (session) writeStore({ name: "closedHidden", value: readHidden().filter((k) => k !== session) });
};

/** @returns {string[]} */
const readHidden = () => {
  const v = readStore("closedHidden");
  return Array.isArray(v) ? v.filter((k) => typeof k === "string") : [];
};

// Remove from list: hides the row's session here; the terminal stays in hc.
/** @param {string} key */
const hideClosed = (key) => {
  if (!key) return;
  writeStore({ name: "closedHidden", value: [...readHidden().filter((k) => k !== key), key].slice(-CLOSED_HIDDEN_KEPT) });
};
