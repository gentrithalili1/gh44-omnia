// Terminal or Clean per member (slice 4.1, desk.js setMode): the stage head's switch and ⌘\ go
// through setMemberMode. The mode lives in omnia.desk.modes, the last one
// picked in omnia.desk.lastMode (Settings › Default view "Last used"), and the conductor shows it
// with a layout.select of the stage body: the terminal keeps running
// behind the clean view, nothing restarts. Switching to Clean asks the clean input for the
// keyboard (omnia.desk.focusInput, slice 4.2); back to Terminal, the conductor gives the stage its
// agent again (io/canvas.js).
import { getModeToggle, MODE } from "../model/clean.js";
import { getActiveTab } from "../model/tabs.js";
import { readStore, writeStore } from "./shared.js";
import { readTabs } from "./tabs.js";
import { syncCanvas } from "./canvas.js";
import { togglePaneMode } from "./cleanPane.js";
import { showToast } from "./toasts.js";
import { readWorld, isDemo } from "./live.js";
import { getMember, isProbeTerminal } from "../model/world.js";
import { terminals, checking } from "herdr";

/** @param {{ id: string, mode: "term" | "clean" | string }} params */
export const setMemberMode = ({ id, mode }) => {
  const next = mode === MODE.clean ? MODE.clean : MODE.term;
  writeStore({ name: "modes", value: { ...readStore("modes"), [id]: next } });
  writeStore({ name: "lastMode", value: next });
  if (next === MODE.clean) writeStore({ name: "focusInput", value: { id, at: Date.now() } });
  syncCanvas();
};

// ⌘\: the focused pane flips, as its head's switch does (io/cleanPane.js: a member's terminal pane
// to Clean, its slot back); else the shown tab's stage member (no-op on a shell tab or with a diff
// on the stage). In demo mode only the render checks' probe agents switch per pane
// (tools/desk-shot.sh --toggle-kid), by their own address: the demo world's members have no terminal.
/** @param {{ cx: any }} params */
export const toggleStageMode = ({ cx }) => {
  /** @param {string} terminal */
  const memberOfTerminal = (terminal) => (isDemo()
    ? ((terminals() ?? []).some((t) => t.address === terminal && isProbeTerminal(t)) ? terminal : null)
    : getMember({ world: readWorld(), id: terminal })?.id ?? null);
  const switching = checking() ? null : togglePaneMode({ memberOfTerminal, cx });
  if (switching) {
    cx.spawn(async () => {
      const outcome = await switching;
      if (outcome.status === "failed") showToast({ text: `Could not switch the pane: ${outcome.reason}` });
    });
    return;
  }
  const step = getModeToggle({ tab: getActiveTab(readTabs()), modes: readStore("modes") });
  if (step) setMemberMode(step);
};
