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
import { run, checking, layout, focused, settings, terminals } from "herdr";
import { getCanvasTree, getShapeKey, getStageBodyChild, replaceCanvas, findNode, isRightShown, NODE } from "../model/deskLayout.js";
import { getLiveTabs, getActiveTab } from "../model/tabs.js";
import { isRightOpen } from "../model/right.js";
import { getAppearance } from "../model/tokens.js";
import { readStore, writeStore } from "./shared.js";
import { readWorld, isDemo } from "./live.js";

// layout() may still show the old tree for a moment after layout.set: the same write within this
// time is not sent again.
const PENDING_WRITE_MS = 1000;
/** @type {{ key: string, at: number } | null} */
let lastWrite = null;

/** @typedef {{ tab: import("../model/tabs.js").DeskTab | null, team: import("../model/world.js").DeskMember[], isRightOpen: boolean, appearance: string, stageBody: string }} CanvasWish */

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
    isRightOpen: isRightOpen(readStore("right")),
    appearance: getAppearance(settings()),
    stageBody: getStageBodyChild({ tab, modes: /** @type {Record<string, string>} */ (readStore("modes")) }),
  };
};

// The wish as one string: the tab row re-syncs when it changes (parts/conductor.js).
/** @param {CanvasWish} wish */
export const getWishKey = (wish) => `${getShapeKey({ canvas: getCanvasTree(wish), isRightOpen: wish.isRightOpen })}|${wish.stageBody}`;

// Bring the canvas in line with the store. Callers that change tabs, the right island or the
// stage body call it at once; the tab row follows the store as a fallback. Sends nothing when the
// layout already matches. Its old argument ({ hasTab }) is ignored: the store says it all.
/** @param {Record<string, unknown>} [_params] */
export const syncCanvas = (_params = {}) => {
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
    const isStageShownNow = findNode(current, NODE.stageIsland)?.hidden !== true;
    const isStageShown = findNode(canvas, NODE.stageIsland)?.hidden !== true;
    if (isStageShownNow && !isStageShown) writeStore({ name: "stageAgent", value: focused()?.agent ?? null });
    const next = replaceCanvas({ layout: current, canvas, isRightOpen: wish.isRightOpen });
    if (!next) return;
    lastWrite = { key, at: now };
    run("layout.set", { layout: next });
    const before = readStore("stageAgent");
    if (!isStageShownNow && isStageShown && isDemo() && typeof before === "string" && before) run("agent.focus", { terminal: before });
    return;
  }
  const stageBodyNow = findNode(current, NODE.stageBody)?.active ?? NODE.term;
  if (stageBodyNow !== wish.stageBody) run("layout.select", { stack: NODE.stageBody, child: wish.stageBody });
};
