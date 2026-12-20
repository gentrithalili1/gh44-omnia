// The conductor's writes (slice 3.1, 05 §3.2): it builds the canvas subtree for the shown tab with
// model/deskLayout.js and writes it with layout.set only when its shape key changes (spike 0.1
// change 12, about 30 ms, terminals and mod copies kept). Anything else is a command: the stage
// member is agent.focus (io/stage.js), the stage body (terminal, clean, diff) layout.select.
// Thin. Facts that shape it (06 changes 36, 37):
// - While the stage island is hidden, agent.focus does not stick and the window falls back to
//   another agent; when it shows again its agent block may show that fallback. So callers sync the
//   canvas before any agent.focus (io/stage.js), and in demo mode, where Desk sends no agent.focus,
//   the agent the stage showed before it hid is put back (a real address the window showed).
// - The no-tab shape keeps the stage island in the tree, hidden, with the empty desk shown.
// - The tree is the live layout() with only #canvas replaced and the right island set from the
//   store, so the sidebar, its size and other clicks stay as they are.
import { run, checking, layout, focused, settings, terminals, panes, shared, appHome, readTextFile, writeTextFile } from "herdr";
import {
  getCanvasTree, getShapeKey, getStageBodyChild, getStackSelections, replaceCanvas, findNode, isRightShown, getNestingDepth,
  isAgentDrawn, getStageTerminal, getStageFocus, HOST_ARG_MAX_DEPTH, NODE,
} from "../model/deskLayout.js";
import { getLiveTabs, getActiveTab } from "../model/tabs.js";
import { isRightOpen } from "../model/right.js";
import { getAppearance } from "../model/tokens.js";
import { withSideWish } from "../model/sidebar.js";
import { readStore, writeStore } from "./shared.js";
import { readWorld, isDemo } from "./live.js";
import { timeAsync, countCall } from "./perf.js";
import { readMemberPane } from "./paneMember.js";

// layout() may still show the old tree for a moment after layout.set: the same write within this
// time is not sent again.
const PENDING_WRITE_MS = 1000;
/** @type {{ key: string, at: number } | null} */
let lastWrite = null;
// The stage body's last select, so a layout() that still shows the terminal right after it is
// not taken for the agent block still drawn (it would save the fallback agent, slice 4.1).
/** @type {{ child: string, at: number } | null} */
let lastBodySelect = null;

/**
 * @typedef {{ tab: import("../model/tabs.js").DeskTab | null, team: import("../model/world.js").DeskMember[], isRightOpen: boolean,
 *   appearance: string, stageBody: string, modes: Record<string, string>, isDemo: boolean, hl: string | null, isStageInTab: boolean }} CanvasWish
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
  const modes = /** @type {Record<string, string>} */ (readStore("modes"));
  return {
    tab,
    team,
    isRightOpen: isRightOpen(readStore("right")),
    appearance: getAppearance(settings()),
    stageBody: getStageBodyChild({ tab, modes }),
    modes,
    isDemo: isDemo(),
    // A hovered owner in the right island lights its island's line (slice 3.4, desk.js .isl.hl).
    hl: typeof readStore("hl") === "string" ? /** @type {string} */ (readStore("hl")) : null,
    isStageInTab: readStageInTab({ tab, team }),
  };
};

// Can the stage show Herdr's tab block (round 4)? Yes when the stage member, or a shell tab's
// terminal, owns a pane or a slot (its pane in Clean, round 6); a paneless one keeps its own block.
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
  return `${getShapeKey({ canvas, isRightOpen: wish.isRightOpen })}|${JSON.stringify(getStackSelections({ canvas, stageBody: wish.stageBody, modes: wish.modes }))}`;
};

// The stage shows its agent again (Grid, the empty desk, a shell tab, the clean view or a diff →
// its terminal): put the tab's stage member back on it. Live it is an agent.focus (a paned agent also takes the keyboard through its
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

// Write the layout: layout.set (about 30 ms) when the tree fits a host argument, else the shown
// layout's file (Grid is 2 levels too deep for `run`; a file write applies in about 107 ms and keeps
// terminals and mod copies too, spike C9). onDone runs once the write was sent or landed.
/** @param {{ next: any, onDone: () => void }} params */
const writeLayout = ({ next, onDone }) => {
  writeSeq += 1;
  if (getNestingDepth({ layout: next }) <= HOST_ARG_MAX_DEPTH) {
    countCall("layout.set");
    run("layout.set", { layout: next });
    onDone();
    return;
  }
  void writeLayoutFile({ next, onDone, seq: writeSeq });
};

// Each write's number: a file write (about 107 ms, off the UI thread) that a later write overtook
// is dropped, else it would land after it and put the older canvas back (round 6 item 5: Grid's
// file write landing after a Stage layout.set left Grid's islands on screen, and nothing wrote again).
let writeSeq = 0;

// What Desk last wrote to a layout file, so the next write can name it as the expected snapshot
// without reading the file first (round 5). A click, a layout.set or another writer changes the
// file: the write is refused as stale, and the file is read and written once more.
/** @type {{ path: string, text: string } | null} */
let lastFileText = null;

/** @param {{ path: string, text: string }} params */
const writeOverFile = async ({ path, text }) => {
  if (lastFileText?.path === path) {
    try {
      await writeTextFile(path, text, lastFileText.text);
      return;
    } catch {
      // Stale: someone changed the file since; read what is there below.
    }
  }
  await writeTextFile(path, text, await readTextFile(path));
};

/** @param {{ next: any, onDone: () => void, seq: number }} params */
const writeLayoutFile = async ({ next, onDone, seq }) => {
  const name = shared("layout");
  if (typeof name !== "string" || !name) return;
  if (seq !== writeSeq) return;
  const path = `${appHome()}/layouts/${name}.json`;
  const text = `${JSON.stringify(next, null, 2)}\n`;
  try {
    await timeAsync("layout.file", () => writeOverFile({ path, text }));
    lastFileText = { path, text };
    onDone();
  } catch (error) {
    // A stale snapshot (someone wrote the file meanwhile): the next sync tries again.
    lastWrite = null;
    lastFileText = null;
    console.log(`gh44-desk: could not write the ${name} layout: ${error}`);
  }
};

// Bring the canvas in line with the store. Callers that change tabs, the right island or the
// stage body call it at once; the tab row follows the store as a fallback. Sends nothing when the
// layout already matches. Its old argument ({ hasTab }) is ignored: the store says it all.
export const syncCanvas = () => {
  if (checking()) return;
  const current = layout();
  const canvasNow = findNode(current, NODE.canvas);
  // Not the Desk layout.
  if (!canvasNow) return;
  const wish = readCanvasWish();
  const canvas = getCanvasTree(wish);
  const key = getShapeKey({ canvas, isRightOpen: wish.isRightOpen });
  if (key !== getShapeKey({ canvas: canvasNow, isRightOpen: isRightShown(current) })) {
    const now = Date.now();
    if (lastWrite?.key === key && now - lastWrite.at < PENDING_WRITE_MS) return;
    // The stage's agent block goes (hidden island, a shell tab's terminal in its place, slice 3.6, or
    // the body on the clean view or a diff, 4.1). Saved only while it is drawn: with a diff or the
    // clean view showing, the window already reports a fallback (06 change 103).
    const isAgentShownNow = isAgentDrawn(canvasNow);
    const isAgentShown = isAgentDrawn(canvas);
    if (isAgentShownNow && !isAgentShown) saveStageAgent({ now });
    // A shell tab's terminal that just came onto the stage takes the keyboard (live only; pane.focus
    // by terminal reaches a visible layout terminal block, 06 change 75).
    const shellTerm = getStageTerminal(canvas);
    const isNewShell = shellTerm !== null && shellTerm !== getStageTerminal(canvasNow);
    const replaced = replaceCanvas({ layout: current, canvas, isRightOpen: wish.isRightOpen });
    if (!replaced) return;
    // The side stack as omnia.desk.collapsed wishes it (slice 2.4): layout() may lag a ⌘B just sent.
    const next = withSideWish({ layout: replaced, isCollapsed: readStore("collapsed") === true, sidebarPx: Number(readStore("sidePx")) });
    lastWrite = { key, at: now };
    writeLayout({ next, onDone: () => {
      if (!isAgentShownNow && isAgentShown) refocusStage({ wish });
      if (isNewShell && !isDemo()) run("pane.focus", { terminal: shellTerm });
    } });
    return;
  }
  // Same shape: only the stacks move (the stage body, Grid's terminal or clean per member). The
  // stage body leaving the terminal hides the agent block, coming back draws it (slice 4.1).
  const now = Date.now();
  const isAgentShownNow = isAgentDrawn(canvasNow);
  const isAgentShown = isAgentDrawn(canvas);
  if (isAgentShownNow && !isAgentShown) saveStageAgent({ now });
  for (const { stack, child } of getStackSelections({ canvas, stageBody: wish.stageBody, modes: wish.modes })) {
    const node = findNode(current, stack);
    // A stack read back without `active` shows its first child.
    const activeNow = node?.active ?? node?.children?.[0]?.id ?? null;
    if (activeNow === child) continue;
    countCall("layout.select");
    run("layout.select", { stack, child });
    if (stack === NODE.stageBody) lastBodySelect = { child, at: now };
  }
  if (!isAgentShownNow && isAgentShown) refocusStage({ wish });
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
  if (getShapeKey({ canvas, isRightOpen: wish.isRightOpen }) !== getShapeKey({ canvas: canvasNow, isRightOpen: isRightShown(current) })) return true;
  return getStackSelections({ canvas, stageBody: wish.stageBody, modes: wish.modes }).some(({ stack, child }) => {
    const node = findNode(current, stack);
    return (node?.active ?? node?.children?.[0]?.id ?? null) !== child;
  });
};

// How long the conductor trusts a sync before it checks the layout caught up (isCanvasBehind).
export const CANVAS_SETTLE_MS = PENDING_WRITE_MS;

// Keep the agent the stage's block shows before it goes, for demo mode's way back (06 change 37).
// Not right after a stage body select: layout() may still show the terminal there.
/** @param {{ now: number }} params */
const saveStageAgent = ({ now }) => {
  if (lastBodySelect && lastBodySelect.child !== NODE.term && lastBodySelect.child !== NODE.solo && now - lastBodySelect.at < PENDING_WRITE_MS) return;
  writeStore({ name: "stageAgent", value: focused()?.agent ?? null });
};
