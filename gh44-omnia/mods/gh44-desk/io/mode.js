// Terminal or Clean per member (slice 4.1, desk.js setMode): the stage head's switch, a grid head's
// switch and ⌘\ all go through setMemberMode. The mode lives in omnia.desk.modes, the last one
// picked in omnia.desk.lastMode (Settings › Start mode "Last used"), and the conductor shows it
// with a layout.select of the stage body or the member's grid stack: the terminal keeps running
// behind the clean view, nothing restarts. Switching to Clean asks the clean input for the
// keyboard (omnia.desk.focusInput, slice 4.2); back to Terminal, the conductor gives the stage its
// agent again (io/canvas.js).
import { getModeToggle, MODE } from "../model/clean.js";
import { getActiveTab } from "../model/tabs.js";
import { readStore, writeStore } from "./shared.js";
import { readTabs } from "./tabs.js";
import { syncCanvas } from "./canvas.js";

/** @param {{ id: string, mode: "term" | "clean" | string }} params */
export const setMemberMode = ({ id, mode }) => {
  const next = mode === MODE.clean ? MODE.clean : MODE.term;
  writeStore({ name: "modes", value: { ...readStore("modes"), [id]: next } });
  writeStore({ name: "lastMode", value: next });
  if (next === MODE.clean) writeStore({ name: "focusInput", value: { id, at: Date.now() } });
  syncCanvas();
};

// ⌘\: the shown tab's stage member flips (no-op on a shell tab or with a diff on the stage).
export const toggleStageMode = () => {
  const step = getModeToggle({ tab: getActiveTab(readTabs()), modes: readStore("modes") });
  if (step) setMemberMode(step);
};
