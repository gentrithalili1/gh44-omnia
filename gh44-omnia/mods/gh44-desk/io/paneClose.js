// Ending agents with every view of them (model/paneClose.js): a confirmed Close, Stop the team, the
// agents Close space leaves; and the sweep that takes away a slot or links band whose agent ended
// (it exited on its own, or a layout write from before a Close put its slot back). Live only. Thin.
import { run, panes, spaces, terminals, checking } from "herdr";
import { getEndCalls, getGhostCalls } from "../model/paneClose.js";
import { isDemo } from "./live.js";

/** @typedef {{ command: string, reason: string }} EndFailure */
/** @typedef {import("../model/paneClose.js").EndCall} EndCall */

// The same ghosts are swept again after this long: a stale layout write can put a closed slot back.
const GHOST_RETRY_MS = 2_000;

// Every call runs, so one that fails (a pane Herdr already closed) does not leave the rest standing.
/** @param {EndCall[]} calls @returns {EndFailure[]} */
const runCalls = (calls) => {
  /** @type {EndFailure[]} */
  const failed = [];
  for (const call of calls) {
    try {
      run(call.command, call.args);
    } catch (error) {
      failed.push({ command: call.command, reason: error instanceof Error ? error.message : String(error) });
    }
  }
  return failed;
};

/** @param {{ order: string[] }} params @returns {EndFailure[]} */
export const endAgents = ({ order }) => runCalls(getEndCalls({ order, panes: /** @type {any[]} */ (panes() ?? []), spaces: /** @type {any[]} */ (spaces() ?? []) }));

// Run by the conductor on each tab row render; the calls go a timer tick later (no commands at
// render time). A failure is logged: the next render sweeps again.
/** @param {{ view: any }} params */
export const followGhosts = ({ view }) => {
  if (checking() || isDemo() || !view.asyncCx) return;
  const calls = getGhostCalls({ panes: /** @type {any[]} */ (panes() ?? []), terminals: /** @type {any[]} */ (terminals() ?? []), spaces: /** @type {any[]} */ (spaces() ?? []) });
  if (calls.length === 0) return;
  const key = JSON.stringify(calls);
  if (view.ghostKey === key && Date.now() - (view.ghostAt ?? 0) < GHOST_RETRY_MS) return;
  view.ghostKey = key;
  view.ghostAt = Date.now();
  view.asyncCx.timer.after(0, () => {
    for (const { command, reason } of runCalls(calls)) console.log(`gh44-desk: ghost sweep ${command} failed: ${reason}`);
  });
};
