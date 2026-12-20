// Clean per pane, in place (model/cleanPane.js decides; this runs it). Clean: gh44-omnia's
// `omnia-pane clean <member>` writes the member's slot in its terminal's place, one document write;
// Terminal: `omnia-pane term <member>` writes the terminal's block back. Once Herdr lists the pane
// that shows the member now, it takes the keyboard, and full screen if the pane before had it.
import { run, panes, focused } from "herdr";
import { getPaneModeStep, getSwitchedPane } from "../model/cleanPane.js";
import { getSlotMember } from "../model/paneHead.js";
import { MODE } from "../model/clean.js";
import { runOmnia } from "./omnia.js";
import { writeStore } from "./shared.js";

/** @typedef {import("../model/cleanPane.js").CleanPanePane} CleanPanePane */
/** @typedef {import("./omnia.js").OmniaOutcome} OmniaOutcome */

// omnia-pane changes one block of the document in a few hc calls.
const PANE_MODE_TIMEOUT_MS = 15_000;
// How often and how long to look for the switched pane (over9k's claim: every frame, 90 tries).
const SWITCH_STEP_MS = 16;
const SWITCH_TRIES = 90;

const readPanes = () => /** @type {CleanPanePane[]} */ (panes() ?? []);

// Clean's input takes the keyboard (parts/clean.js), and Start mode "Last used" follows.
/** @param {{ member: string, kind: "clean" | "term" }} params */
const rememberMode = ({ member, kind }) => {
  writeStore({ name: "lastMode", value: kind === "clean" ? MODE.clean : MODE.term });
  if (kind === "clean") writeStore({ name: "focusInput", value: { id: member, at: Date.now() } });
};

/** @param {{ cx: any, kind: "clean" | "term", member: string, isZoomed: boolean }} params */
const followSwitch = ({ cx, kind, member, isZoomed }) => {
  let tries = 0;
  const look = () => {
    const pane = getSwitchedPane({ panes: readPanes(), kind, member });
    if (!pane) {
      if (++tries < SWITCH_TRIES) cx.timer.after(SWITCH_STEP_MS, look);
      return;
    }
    if (isZoomed && pane.zoomed !== true) run("pane.zoom", { pane: pane.pane });
    run("pane.focus", { pane: pane.pane });
  };
  look();
};

/**
 * Switch a member's pane to Clean or back to Terminal. cx: the caller's AsyncContext (the write
 * runs off the UI thread, then the pane is looked for every frame).
 * @param {{ kind: "clean" | "term", member: string, isZoomed: boolean, cx: any }} params
 * @returns {Promise<OmniaOutcome>}
 */
export const switchPaneMode = async ({ kind, member, isZoomed, cx }) => {
  rememberMode({ member, kind });
  const outcome = await runOmnia({ tool: "omnia-pane", args: [kind, member], timeoutMs: PANE_MODE_TIMEOUT_MS });
  if (outcome.status === "done") followSwitch({ cx, kind, member, isZoomed });
  return outcome;
};

// ⌘\ on the focused pane: a slot goes to Terminal, a member's terminal pane to Clean. Null when the
// focused pane is neither (the caller falls back to the stage member).
/** @param {{ memberOfTerminal: (terminal: string) => string | null, cx: any }} params @returns {Promise<OmniaOutcome> | null} */
export const togglePaneMode = ({ memberOfTerminal, cx }) => {
  const id = focused()?.pane ?? null;
  const step = getPaneModeStep({ pane: readPanes().find((p) => p.pane === id) ?? null, memberOfTerminal });
  return step ? switchPaneMode({ ...step, cx }) : null;
};

// Open in terminal from a slot's ask block: the member's slot goes back to its terminal. Null when
// the member has no slot (the stage's clean view: the caller switches its mode instead).
/** @param {{ member: string, cx: any }} params @returns {Promise<OmniaOutcome> | null} */
export const leaveMemberSlot = ({ member, cx }) => {
  const slot = readPanes().find((p) => getSlotMember(p) === member);
  return slot ? switchPaneMode({ kind: "term", member, isZoomed: slot.zoomed === true, cx }) : null;
};
