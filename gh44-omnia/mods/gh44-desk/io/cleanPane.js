// Clean per pane, in place (model/cleanPane.js decides; this runs it). Clean writes the member's
// slot in its terminal's place, Terminal the terminal's block back: one hc connect reads the
// document, a second sends the core calls and the doc.set (round 8: ~110 ms in Herdr, where
// omnia-pane's twenty hc and jq processes took ~175 ms). Herdr shows an outside write to its
// document only on its next read of it, every ~520 ms, so a switch lands 0-520 ms after the
// write. A Herdr command that writes the document (pane.rename) makes it read at once (~40 ms),
// but Herdr then shows its "Layout changed elsewhere" toast every time, so Desk does not nudge;
// re-selecting the tab, space or pane does not make it read. Once Herdr lists the pane that shows the member now, it takes the keyboard, and full
// screen if the pane before had it.
import { run, panes, focused } from "herdr";
import { getPaneModeStep, getSwitchedPane, getPaneModeWrite } from "../model/cleanPane.js";
import { getSlotMember } from "../model/paneHead.js";
import { MODE } from "../model/clean.js";
import { rpcBatch } from "./hc.js";
import { writeStore } from "./shared.js";
import { timeAsync } from "./perf.js";

/** @typedef {import("../model/cleanPane.js").CleanPanePane} CleanPanePane */
/** @typedef {{ status: "done" } | { status: "failed", reason: string }} PaneModeOutcome */
/** @typedef {import("../model/cleanPane.js").CoreCall} CoreCall */

// Herdr's layout document in hc core, and how often a write that lost a race to another writer
// (compare-and-set on its version) reads and tries again.
const LAYOUT_DOC = "herdr-app";
const WRITE_TRIES = 25;
const CONFLICT = /conflict|is at version/i;
// How often and how long to look for the switched pane (over9k's claim: every frame, 90 tries).
const SWITCH_STEP_MS = 16;
const SWITCH_TRIES = 90;

const readPanes = () => /** @type {CleanPanePane[]} */ (panes() ?? []);

// Clean's input takes the keyboard (parts/clean.js), and Default view "Last used" follows.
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

/** @param {unknown} error */
const getReason = (error) => (error instanceof Error ? error.message : String(error));

// The write itself: read the document, then send the calls before it and the doc.set. Returns
// the calls to send after it.
/** @param {{ kind: "clean" | "term", member: string }} params @returns {Promise<PaneModeOutcome & { after?: CoreCall[] }>} */
const writePaneMode = async ({ kind, member }) => {
  for (let i = 0; i < WRITE_TRIES; i += 1) {
    const [doc] = await rpcBatch([{ method: "doc.get", params: { name: LAYOUT_DOC } }]);
    const write = getPaneModeWrite({ value: doc?.value ?? null, kind, member });
    switch (write.status) {
      case "same":
        return { status: "done", after: [] };
      case "missing":
        return { status: "failed", reason: write.reason };
      case "write":
        break;
      default:
        throw new Error(`unknown pane mode write: ${/** @type {any} */ (write).status}`);
    }
    try {
      await rpcBatch([...write.before, { method: "doc.set", params: { name: LAYOUT_DOC, version: Number(doc?.version ?? 0), value: write.value } }]);
    } catch (error) {
      if (CONFLICT.test(getReason(error))) continue;
      return { status: "failed", reason: getReason(error) };
    }
    return { status: "done", after: write.after };
  }
  return { status: "failed", reason: "the layout kept changing" };
};

/**
 * Switch a member's pane to Clean or back to Terminal. cx: the caller's AsyncContext (the write
 * runs off the UI thread, then the pane is looked for every frame). shouldFocus false (Settings ›
 * Default view on a pane that just opened): the switched pane does not take the keyboard, and the
 * last mode picked stays.
 * @param {{ kind: "clean" | "term", member: string, isZoomed: boolean, cx: any, shouldFocus?: boolean }} params
 * @returns {Promise<PaneModeOutcome>}
 */
export const switchPaneMode = async ({ kind, member, isZoomed, cx, shouldFocus = true }) => {
  if (shouldFocus) rememberMode({ member, kind });
  try {
    const written = await timeAsync(`pane.${kind}`, () => writePaneMode({ kind, member }));
    if (written.status === "failed") return written;
    // Herdr shows the write on its next read of the document: look for the pane meanwhile.
    if (shouldFocus) followSwitch({ cx, kind, member, isZoomed });
    if (written.after && written.after.length > 0) await rpcBatch(written.after);
    return { status: "done" };
  } catch (error) {
    return { status: "failed", reason: getReason(error) };
  }
};

// ⌘\ on the focused pane: a slot goes to Terminal, a member's terminal pane to Clean. Null when the
// focused pane is neither (the caller falls back to the stage member).
/** @param {{ memberOfTerminal: (terminal: string) => string | null, cx: any }} params @returns {Promise<PaneModeOutcome> | null} */
export const togglePaneMode = ({ memberOfTerminal, cx }) => {
  const id = focused()?.pane ?? null;
  const step = getPaneModeStep({ pane: readPanes().find((p) => p.pane === id) ?? null, memberOfTerminal });
  return step ? switchPaneMode({ ...step, cx }) : null;
};

// Open in terminal from a slot's ask block: the member's slot goes back to its terminal. Null when
// the member has no slot (the stage's clean view: the caller switches its mode instead).
/** @param {{ member: string, cx: any }} params @returns {Promise<PaneModeOutcome> | null} */
export const leaveMemberSlot = ({ member, cx }) => {
  const slot = readPanes().find((p) => getSlotMember(p) === member);
  return slot ? switchPaneMode({ kind: "term", member, isZoomed: slot.zoomed === true, cx }) : null;
};
