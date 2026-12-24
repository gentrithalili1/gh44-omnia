// The ochre outline around a pane that waits on you (round 6, item 4; model/outline.js): a pane
// frame's look is one for all the tab block's panes, but a block of hc core's layout document can
// carry its own border, so gh44-omnia's `omnia-pane outline` gives those panes a 1px border in the
// needs ochre and the others their resting one. Run by the conductor on each tab row render, when an
// agent starts or stops waiting, a pane is new or the appearance changed, once the panes settled
// (io/settle.js); never for a pane that closed. One run at a time. Live only: demo agents are the comp's. Thin.
import { checking, settings, panes } from "herdr";
import { getOutlineAsk, needsOutlineWrite } from "../model/outline.js";
import { getAppearance } from "../model/tokens.js";
import { readWorld, isDemo } from "./live.js";
import { runOmnia } from "./omnia.js";
import { runWhenSettled } from "./settle.js";

const OUTLINE_TIMEOUT_MS = 10_000;

/** @type {import("../model/outline.js").OutlineAsk | null} */
let last = null;
let isRunning = false;

const readAsk = () => getOutlineAsk({ members: readWorld().members, appearance: getAppearance(settings()), panes: /** @type {any[]} */ (panes() ?? []) });

/** @param {{ view: any }} params */
export const followOutline = ({ view }) => {
  if (checking() || isDemo() || !view.asyncCx || isRunning) return;
  if (readAsk().key === last?.key) return;
  runWhenSettled({ view, name: "outline", fn: () => runOutline({ view }) });
};

/** @param {{ view: any }} params */
const runOutline = ({ view }) => {
  if (isRunning || isDemo()) return;
  const ask = readAsk();
  const isNeeded = needsOutlineWrite({ last, ask });
  last = ask;
  if (!isNeeded) return;
  isRunning = true;
  view.asyncCx.spawn(async () => {
    try {
      const outcome = await runOmnia({ tool: "omnia-pane", args: ask.args, timeoutMs: OUTLINE_TIMEOUT_MS });
      if (outcome.status === "failed") {
        console.log(`gh44-desk: the needs outline failed: ${outcome.reason}`);
        last = null;
      }
    } catch (error) {
      console.log(`gh44-desk: the needs outline did not run: ${error}`);
      last = null;
    } finally {
      isRunning = false;
    }
  });
};
