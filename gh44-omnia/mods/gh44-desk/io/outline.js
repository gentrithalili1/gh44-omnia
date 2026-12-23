// The ochre outline around a pane that waits on you (round 6, item 4; model/outline.js): a pane
// frame's look is one for all the tab block's panes, but a block of hc core's layout document can
// carry its own border, so gh44-omnia's `omnia-pane outline` gives those panes (or their slots) a
// 1px border in the needs ochre and takes it off the others. Run by the conductor on each tab row
// render, when the set of waiting agents, the panes or the appearance changed. One run at a time; a change
// during a run asks again after it. Live only: demo agents are the comp's. Thin.
import { checking, settings, panes } from "herdr";
import { getOutlineAsk } from "../model/outline.js";
import { getAppearance } from "../model/tokens.js";
import { readWorld, isDemo } from "./live.js";
import { runOmnia } from "./omnia.js";

const OUTLINE_TIMEOUT_MS = 10_000;

/** @type {string | null} */
let lastKey = null;
let isRunning = false;

/** @param {{ view: any }} params */
export const followOutline = ({ view }) => {
  if (checking() || isDemo() || !view.asyncCx || isRunning) return;
  const ask = getOutlineAsk({ members: readWorld().members, appearance: getAppearance(settings()), panes: panes() ?? [] });
  if (ask.key === lastKey) return;
  lastKey = ask.key;
  isRunning = true;
  view.asyncCx.spawn(async () => {
    try {
      const outcome = await runOmnia({ tool: "omnia-pane", args: ask.args, timeoutMs: OUTLINE_TIMEOUT_MS });
      if (outcome.status === "failed") {
        console.log(`gh44-desk: the needs outline failed: ${outcome.reason}`);
        lastKey = null;
      }
    } catch (error) {
      console.log(`gh44-desk: the needs outline did not run: ${error}`);
      lastKey = null;
    } finally {
      isRunning = false;
    }
  });
};
