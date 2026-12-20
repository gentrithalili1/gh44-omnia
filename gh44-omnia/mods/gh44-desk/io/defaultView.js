// Settings › Terminal and clean › Default view (round 8; model/defaultView.js): an agent pane that
// opens while Desk runs starts in Clean when the setting says Clean, or Last used and the last
// switch went to Clean. Run by the conductor on each
// tab row render; it switches through io/cleanPane.js switchPaneMode without taking the focus (a
// sub agent opening must not pull the keyboard from where you type). One run at a time: a pass
// during a run is skipped, and the next pass sees the panes still new. Live only. Thin.
import { checking, panes } from "herdr";
import { getNewAgentPanes } from "../model/defaultView.js";
import { getDefaultView } from "../model/settings.js";
import { readWorld, isDemo } from "./live.js";
import { readStore } from "./shared.js";
import { switchPaneMode } from "./cleanPane.js";

/** @type {Set<string> | null} */
let seen = null;
let isRunning = false;

/** @param {{ view: any }} params */
export const followDefaultView = ({ view }) => {
  if (checking() || isDemo() || !view.asyncCx || isRunning) return;
  const next = getNewAgentPanes({ panes: /** @type {any[]} */ (panes() ?? []), members: readWorld().members, seen });
  seen = next.seen;
  if (next.fresh.length === 0 || getDefaultView({ settings: readStore("settings"), lastMode: readStore("lastMode") }) !== "clean") return;
  isRunning = true;
  view.asyncCx.spawn(async (/** @type {any} */ cx) => {
    try {
      for (const member of next.fresh) {
        const outcome = await switchPaneMode({ kind: "clean", member, isZoomed: false, shouldFocus: false, cx });
        if (outcome.status === "failed") console.log(`gh44-desk: ${member} did not open in Clean: ${outcome.reason}`);
      }
    } catch (error) {
      console.log(`gh44-desk: the default view did not run: ${error}`);
    } finally {
      isRunning = false;
    }
  });
};
