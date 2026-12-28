// The conductor's writes (slice 3.1, 05 §3.2): it builds the canvas subtree for the shown tab with
// model/deskLayout.js and writes it with layout.set only when its shape key changes (spike 0.1
// change 12, about 30 ms, terminals and mod copies kept). Anything else is a command: the stage
// member is agent.focus (io/stage.js), the stage body (tab block or a paneless block) layout.select.
// Thin. Facts that shape it (06 changes 36, 37):
// - While the stage island is hidden, agent.focus does not stick and the window falls back to
//   another agent; when it shows again its agent block may show that fallback. So callers sync the
//   canvas before any agent.focus (io/stage.js), and in demo mode, where Desk sends no agent.focus,
//   the agent the stage showed before it hid is put back (a real address the window showed).
// - The no-tab shape keeps the stage island in the tree, hidden, with the empty desk shown.
// - The tree is the live layout() with only #canvas replaced and the right panel opened or closed as
//   the store says, so the sidebar, sizes and other clicks stay as they are.
import { run, checking, layout, focused, settings, terminals, panes, shared } from "herdr";
import {
  getCanvasTree, getShapeKey, getStackSelections, replaceCanvas, findNode,
  isAgentOnStage, getStageTerminal, getStageFocus, NODE, canDeskWriteLayout, isRightShown, withRight,
} from "../model/deskLayout.js";
import { getLiveTabs, getActiveTab } from "../model/tabs.js";
import { getOpenPanelTab } from "../model/panelTabs.js";
import { getAppearance } from "../model/tokens.js";
import { withSideWish } from "../model/sidebar.js";
import { readStore, writeStore } from "./shared.js";
import { readWorld, isDemo } from "./live.js";
import { countCall } from "./perf.js";
import { readMemberPane } from "./paneMember.js";

// layout() may still show the old tree for a moment after layout.set: the same write within this
// time is not sent again.
const PENDING_WRITE_MS = 1000;
/** @type {{ key: string, at: number } | null} */
let lastWrite = null;

/**
 * @typedef {{ tab: import("../model/tabs.js").DeskTab | null, team: import("../model/world.js").DeskMember[],
 *   appearance: string, isDemo: boolean, isStageInTab: boolean, isPanelOpen: boolean }} CanvasWish
 */

// What the canvas should show now, from the store and the world (io/tabs.js readTabs' rule: tabs
// whose team is gone drop out). Not imported from io/tabs.js, which imports this file.
/** @returns {CanvasWish} */
export const readCanvasWish = () => {
  const world = readWorld();
  const terminalIds = isDemo() ? null : /** @type {any[]} */ (terminals() ?? []).filter((t) => t.state === "live").map((t) => t.address);
  const state = getLiveTabs({ tabs: readStore("tabs"), active: readStore("active"), members: world.members, terminalIds });
  const tab = getActiveTab(state);
  const team = tab?.kind === "team" ? world.members.filter((m) => m.root === tab.root) : [];
  return {
    tab,
    team,
    appearance: getAppearance(settings()),
    isDemo: isDemo(),
    isStageInTab: readStageInTab({ tab, team }),
    isPanelOpen: getOpenPanelTab({ panel: readStore("panel"), settings: readStore("settings") }) !== null,
  };
};

// Can the stage show Herdr's tab block (round 4)? Yes when the stage member, or a shell tab's
// terminal, owns a pane (round 6); a paneless one keeps its own block.
// Demo members always use the tab block, which shows the render probe's tab (tools/desk-shot.sh).
/** @param {{ tab: import("../model/tabs.js").DeskTab | null, team: import("../model/world.js").DeskMember[] }} params */
const readStageInTab = ({ tab, team }) => {
  if (isDemo() || !tab) return true;
  if (tab.kind === "shell") return /** @type {any[]} */ (panes() ?? []).some((p) => p.terminal === tab.term);
  const id = getStageFocus({ tab, team });
  const member = team.find((m) => m.id === id);
  return Boolean(member && readMemberPane({ member }));
};

// The wish as one string: the tab row re-syncs when it changes (parts/conductor.js).
/** @param {CanvasWish} wish */
export const getWishKey = (wish) => {
  const canvas = getCanvasTree(wish);
  return `${getShapeKey(canvas)}|${JSON.stringify(getStackSelections(canvas))}|${wish.isPanelOpen}`;
};

// The stage shows its agent again (the empty desk or a shell tab → its terminal): put the tab's stage member back on it. Live it is an agent.focus (a paned agent also takes the keyboard through its
// pane, io/stage.js); in demo mode, the real agent the stage showed before it hid (06 change 37).
/** @param {{ wish: CanvasWish }} params */
const refocusStage = ({ wish }) => {
  if (isDemo()) {
    const before = readStore("stageAgent");
    if (typeof before === "string" && before) run("agent.focus", { terminal: before });
    return;
  }
  const id = wish.tab?.focus ?? wish.tab?.root ?? null;
  const member = wish.team.find((m) => m.id === id);
  if (!member) return;
  run("agent.focus", { terminal: member.id });
  const pane = readMemberPane({ member });
  if (pane) run("pane.focus", { pane });
};

// Write the layout with layout.set (about 30 ms, terminals and mod copies kept). Round 7 removed
// Grid, the one canvas too deep for a `run` argument, and with it the layout file writes. ("Layout
// changed elsewhere" is about hc core's layout document, not this file: io/settle.js.)
/** @param {{ next: any }} params */
const writeLayout = ({ next }) => {
  countCall("layout.set");
  run("layout.set", { layout: next });
};

// The right panel's block open or closed at once: a saved click, its width and the canvas untouched.
// Nothing while the layout has no such block (syncCanvas adds it).
/** @param {{ isOpen: boolean }} params */
export const syncRight = ({ isOpen }) => {
  if (checking()) return;
  const current = layout();
  if (!canDeskWriteLayout({ name: shared("layout"), layout: current }) || !findNode(current, NODE.right)) return;
  countCall(isOpen ? "layout.show" : "layout.hide");
  run(isOpen ? "layout.show" : "layout.hide", { id: NODE.right });
};

// Bring the canvas and the right panel in line with the store. Callers that change tabs or the stage body call it at
// once; the tab row follows the store as a fallback. Sends nothing when the
// layout already matches. Its old argument ({ hasTab }) is ignored: the store says it all.
export const syncCanvas = () => {
  if (checking()) return;
  const current = layout();
  if (!canDeskWriteLayout({ name: shared("layout"), layout: current })) return;
  const canvasNow = findNode(current, NODE.canvas);
  const wish = readCanvasWish();
  const canvas = getCanvasTree(wish);
  const key = getShapeKey(canvas);
  // A layout from before the right panel gets its block the first time a tab opens.
  const isBlockMissing = wish.isPanelOpen && !findNode(current, NODE.right);
  if (key !== getShapeKey(canvasNow) || isBlockMissing) {
    const now = Date.now();
    const writeKey = `${key}|${wish.isPanelOpen}`;
    if (lastWrite?.key === writeKey && now - lastWrite.at < PENDING_WRITE_MS) return;
    // The stage's agent block goes (hidden island, or a shell tab's terminal in its place, slice
    // 3.6). Saved only while it is drawn (06 change 103).
    const isAgentShownNow = isAgentOnStage(canvasNow);
    const isAgentShown = isAgentOnStage(canvas);
    if (isAgentShownNow && !isAgentShown) saveStageAgent();
    // A shell tab's terminal that just came onto the stage takes the keyboard (live only; pane.focus
    // by terminal reaches a visible layout terminal block, 06 change 75).
    const shellTerm = getStageTerminal(canvas);
    const isNewShell = shellTerm !== null && shellTerm !== getStageTerminal(canvasNow);
    const replaced = replaceCanvas({ layout: current, canvas });
    if (!replaced) return;
    // The side stack as omnia.desk.collapsed wishes it (slice 2.4): layout() may lag a ⌘B just sent.
    const next = withSideWish({ layout: withRight({ layout: replaced, isOpen: wish.isPanelOpen }), isCollapsed: readStore("collapsed") === true, sidebarPx: Number(readStore("sidePx")) });
    lastWrite = { key: writeKey, at: now };
    writeLayout({ next });
    if (!isAgentShownNow && isAgentShown) refocusStage({ wish });
    if (isNewShell && !isDemo()) run("pane.focus", { terminal: shellTerm });
    return;
  }
  if (isRightShown(current) !== wish.isPanelOpen) syncRight({ isOpen: wish.isPanelOpen });
  // Same shape: only the stage body's stack moves.
  for (const { stack, child } of getStackSelections(canvas)) {
    const node = findNode(current, stack);
    // A stack read back without `active` shows its first child.
    const activeNow = node?.active ?? node?.children?.[0]?.id ?? null;
    if (activeNow === child) continue;
    countCall("layout.select");
    run("layout.select", { stack, child });
  }
};

// Does the shown layout lag the wish (round 6 item 5, "sometimes the style doesn't change")? The
// conductor syncs only when the wish changes, so a write Herdr dropped or an older write that landed
// last left the canvas stale until the next change of tab, member or layout. The tab row checks this
// on its renders, at most once a PENDING_WRITE_MS, and syncs again when the shape or a stack's
// shown child differs from the wish.
/** @param {CanvasWish} wish */
export const isCanvasBehind = (wish) => {
  if (checking()) return false;
  const current = layout();
  const canvasNow = findNode(current, NODE.canvas);
  if (!canvasNow) return false;
  const canvas = getCanvasTree(wish);
  if (getShapeKey(canvas) !== getShapeKey(canvasNow) || isRightShown(current) !== wish.isPanelOpen) return true;
  return getStackSelections(canvas).some(({ stack, child }) => {
    const node = findNode(current, stack);
    return (node?.active ?? node?.children?.[0]?.id ?? null) !== child;
  });
};

// How long the conductor trusts a sync before it checks the layout caught up (isCanvasBehind).
export const CANVAS_SETTLE_MS = PENDING_WRITE_MS;

// Keep the agent the stage's block shows before it goes, for demo mode's way back (06 change 37).
const saveStageAgent = () => {
  writeStore({ name: "stageAgent", value: focused()?.agent ?? null });
};
