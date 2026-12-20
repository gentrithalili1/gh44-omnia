// The sidebar's row actions (slice 2.5, 04 ★2; desk.js rowMenu, termMenu, groupMenu, finishRename,
// togglePin, stopAgent, closeAgents): opening a menu overlay, and running what it picked. A menu
// overlay goes when it closes, so it queues its pick in omnia.desk.rowActs and runs
// gh44-desk.rowAct; the tab row (always shown) runs the queue with its own cx (06 change 60).
// Demo mode never reaches Herdr: its renames, pins, stops and closes live in omnia.desk.menuDemo
// and the demo world shows them (model/menus.js withDemoMenu). Thin: the item lists are model/menus.js.
import { run, openOverlay, closeOverlay, terminals, panes, hc, checking } from "herdr";
import {
  getRowMenu, getTermMenu, getGroupMenu, getMenuSize, getCloseSet, getCloseOrder, getPaneTitle, parseMenuKey,
  getLensMenu, getSelMoveMenu, getSectionRuleMenu,
  readMenuDemo, addDemoClose, dropDemoClose, ROW_TOASTS, SESSION_LABEL,
} from "../model/menus.js";
import { getDeskTerminals, FOLD, SIDE } from "../model/sidebar.js";
import { getRuleFieldItems, getRuleValueItems, readRules } from "../model/rules.js";
import { getMember } from "../model/world.js";
import { addRequest, getNewRequests } from "../lib/agents/requests.js";
import { readStore, writeStore } from "./shared.js";
import { readWorld, readInput, isDemo } from "./live.js";
import { putOnStage } from "./stage.js";
import { openNewWork } from "./newWork.js";
import { markSeenNow, readUnseen } from "./seen.js";
import { showToast } from "./toasts.js";
import { setLabels, interrupt, keys, send } from "./hc.js";
import { readClosed, reopenClosed } from "./closed.js";
import * as tabsIo from "./tabs.js";
import { addFilter } from "./search.js";
import {
  readViewList, readView, readMoveView, withClaims, setLens, openViewEditor, startFilterView, addRuleWithUndo, removeRulesWithUndo, setRest,
  fileIntoWithUndo, moveTeamsWithUndo, openQuickView,
} from "./views.js";
import { getSelectedRoots, getMoveView } from "../model/views.js";

const NAME_LABEL = "omnia.name";
// What a Stop's Undo sends: a ctrl+c cannot be taken back, so Undo asks the agent to go on.
export const RESUME_TEXT = "Continue where you left off.";
// A Restart waits this long after ctrl+c before it types the command again.
const RESTART_PAUSE_MS = 600;
// A close's Undo waits for hc to list the closed agents as finished: this often, this many times.
const REOPEN_WAIT = { everyMs: 500, tries: 12 };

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

/**
 * A menu's items, read fresh from the world: `agent:<id>`, `term:<id>`, `space:<id>`, `status:<group>`,
 * or the search funnel's picker: `filter:pick` (the field), `filter:<field>` (its values; slice 2.7).
 * ports: the terminal's port chips (the sidebar polls them), for `term:` menus.
 * @param {{ menuKey: string, ports?: number[] }} params @returns {MenuEntry[]}
 */
export const readMenuItems = ({ menuKey, ports = [] }) => {
  const world = readWorld();
  const side = String(readStore("side"));
  const { kind, value } = parseMenuKey(menuKey);
  switch (kind) {
    case "agent": {
      const member = getMember({ world, id: value });
      return member ? getRowMenu({ member, members: world.members, side, canQuickView: true, moveView: readMoveView() }) : [];
    }
    case "term": {
      const terminal = getDeskTerminals(readInput()).find((t) => t.id === value);
      return terminal ? getTermMenu({ terminal, ports, canOpen: getOpenShellTab() !== null }) : [];
    }
    case "space":
    case "status": {
      const spaceName = kind === "space" ? world.spaces.find((s) => s.id === value)?.name ?? null : null;
      return getGroupMenu({ menuKey, members: world.members, unseen: readUnseen(), side, spaceName, canQuickView: kind === "space" });
    }
    case "filter":
      return /** @type {MenuEntry[]} */ (value === "pick" ? getRuleFieldItems() : getRuleValueItems({ field: value, world }));
    // Slice 2.8: the view menu, a section's or Unsorted's menu, the selection bar's Move, a section's rule picker.
    case "lens":
      return getLensMenu({ lens: String(readStore("lens")), views: readViewList() });
    case "section":
    case "unsorted": {
      const menuView = withClaims(readView(kind === "section" ? value.split("/")[0] : value));
      return getGroupMenu({ menuKey, members: world.members, unseen: readUnseen(), side, menuView });
    }
    case "selmove": {
      const view = getMoveView({ views: readViewList(), lens: String(readStore("lens")) });
      const ids = /** @type {{ ids?: string[] } | null} */ (readStore("sel"))?.ids ?? [];
      return view ? getSelMoveMenu({ view, roots: getSelectedRoots({ ids, members: world.members }) }) : [];
    }
    case "secrule": {
      const [viewId, sectionId, field = null] = value.split("/");
      const section = readView(viewId)?.sections.find((s) => s.id === sectionId);
      return section ? getSectionRuleMenu({ viewId, sectionId, sectionName: section.name, field, world }) : [];
    }
    default:
      return [];
  }
};

/**
 * Open a menu as a popup overlay (frame none: parts/menu.js draws the panel), under its ⋯ or at
 * the pointer. A second menu replaces the first.
 * @param {{ menuKey: string, spot: { x: number, y: number } | null, ports?: number[] }} params
 */
export const openRowMenu = ({ menuKey, spot, ports = [] }) => {
  if (checking()) return;
  const items = readMenuItems({ menuKey, ports });
  if (items.length === 0) return;
  closeRowMenu();
  const size = getMenuSize({ items });
  // spot rides along so a picker's second step opens where the first was (slice 2.7).
  const id = openOverlay({ mod: "gh44-desk", kind: "popup", frame: "none", ...size, at: spot ?? "pointer", props: { part: "menu", menuKey, ports, spot } });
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
export const runRowAction = async ({ action, cx }) => {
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
    case "newWork":
      openNewWork({ space: String(action.space) });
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
    case "close":
      closeAgents(/** @type {string[]} */ (action.ids ?? []));
      return;
    case "reopen":
      await reopenAgents({ ids: /** @type {string[]} */ (action.ids ?? []), cx });
      return;
    case "markSeen":
      markSeenNow({ ids: /** @type {string[]} */ (action.ids ?? []) });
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
    // Slice 2.7: the search funnel's picker, step two at the same spot, then the chip.
    case "ruleField":
      openRowMenu({
        menuKey: typeof action.menuKey === "string" ? action.menuKey : `filter:${String(action.field)}`,
        spot: /** @type {{ x: number, y: number } | null} */ (action.spot ?? null),
      });
      return;
    // Slice 2.8: custom views (io/views.js).
    case "setLens":
      setLens(String(action.lens));
      return;
    case "editView":
      openViewEditor({ viewId: typeof action.viewId === "string" ? action.viewId : null, nameRuleFor: typeof action.nameRuleFor === "string" ? action.nameRuleFor : null });
      return;
    case "filterView":
      startFilterView();
      openRowMenu({ menuKey: "filter:pick", spot: /** @type {{ x: number, y: number } | null} */ (action.spot ?? null) });
      return;
    case "sectionRulePick":
      openRowMenu({ menuKey: `secrule:${String(action.viewId)}/${String(action.sectionId)}`, spot: /** @type {{ x: number, y: number } | null} */ (action.spot ?? null) });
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
    case "fileInto":
      await fileIntoWithUndo({ id: String(action.id), viewId: String(action.viewId), sectionId: String(action.sectionId) });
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

/** @param {string[]} ids */
const closeAgents = (ids) => {
  const world = readWorld();
  const { gone, tops } = getCloseSet({ members: world.members, ids });
  if (gone.length === 0) return;
  const first = getMember({ world, id: gone[0] });
  const text = ROW_TOASTS.closed({ name: first?.name ?? gone[0], count: gone.length });
  if (isDemo()) {
    const before = readStore("menuDemo");
    let m = readMenuDemo(before);
    const now = Date.now();
    for (const top of tops) {
      const member = getMember({ world, id: top });
      const ids = getCloseSet({ members: world.members, ids: [top] }).gone;
      m = addDemoClose({ menu: m, close: { id: top, name: member?.name ?? top, space: member?.space ?? null, at: now, ids } });
    }
    writeStore({ name: "menuDemo", value: m });
    showToast({ text, undo: { kind: "rowAct", action: { kind: "reopen", ids: tops } } });
    return;
  }
  // Children first, so no lead ends with agents still under it.
  for (const id of getCloseOrder({ members: world.members, gone })) {
    const pane = getMember({ world, id })?.pane ?? null;
    if (pane) run("pane.close", { pane });
    else run("terminal.kill", { terminal: id });
  }
  showToast({ text, undo: { kind: "rowAct", action: { kind: "reopen", ids: tops } } });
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
        const outcome = await reopenClosed({ model, address: id });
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
