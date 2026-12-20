// Clean per pane, as herdr-over9k (model/cleanPane.js decides; this runs the pane commands). Clean:
// split a gh44-desk clean pane beside the member's pane, claim it, zoom and focus it, in the same
// tick when Herdr already lists it (as over9k), else on the next frames. Terminal: close the clean
// pane (its zoom ends with it), focus the member's pane, put back a zoom the person had. Whoever sees the new
// pane first claims it: the head that asked or the clean copy itself (parts/clean.js). Round 7: a sub
// agent's pane in a team tab switches in place: the claim parks its terminal (terminal.park) instead
// of zooming, so the clean pane takes its place; Terminal gives the terminal a pane beside it again
// (terminal.keep) and the conductor swaps it into the clean pane's place and closes that (followInPlace).
// Round 8: every pane switches in place, a lead's too; full screen is the pane's zoom alone.
// No layout write, no omnia-pane: Pane gaps never enters.
import { run, panes, focused } from "herdr";
import {
  getEnterStep, getClaimedPane, getCleanEntry, getCleanPaneOf, getCleanPaneProps, getLeaveFollowUp, getInPlaceReturns, withCleanPane, withLeaving, CLEAN_PANE_MOD,
} from "../model/cleanPane.js";
import { MODE } from "../model/clean.js";
import { readStore, writeStore } from "./shared.js";

/** @typedef {import("../model/cleanPane.js").CleanPanePane} CleanPanePane */

// How often and how long the asker looks for the split's new pane (over9k: every frame, 90 tries).
const CLAIM_STEP_MS = 16;
const CLAIM_TRIES = 90;

const readPanes = () => /** @type {CleanPanePane[]} */ (panes() ?? []);

// The clean input takes the keyboard (parts/clean.js), and Start mode "Last used" follows.
/** @param {string} member */
const askInput = (member) => {
  writeStore({ name: "lastMode", value: MODE.clean });
  writeStore({ name: "focusInput", value: { id: member, at: Date.now() } });
};

/** @param {string} pane */
const zoomInTab = (pane) => {
  const all = readPanes();
  const own = all.find((p) => p.pane === pane);
  if (own && own.zoomed !== true && all.filter((p) => p.tab === own.tab).length >= 2) run("pane.zoom", { pane });
};

// The split's pane, once it is there: recorded, then zoomed (or, in place, the member's terminal
// parked so the clean pane takes its place) and focused. Returns the pane, or null.
/** @param {{ member: string, pane: string }} params @returns {string | null} */
export const claimCleanPane = ({ member, pane }) => {
  const all = readPanes();
  const cleanPanes = readStore("cleanPanes");
  const pending = readStore("cleanPending");
  const made = getClaimedPane({ cleanPanes, pending, panes: all, member, pane, now: Date.now() });
  if (!made) return null;
  const isOwn = pending?.member === member;
  const wasZoomed = isOwn ? pending.wasZoomed : false;
  const isInPlace = isOwn && pending.isInPlace === true;
  writeStore({ name: "cleanPanes", value: withCleanPane({ cleanPanes, panes: all, pane: made, entry: { member, pane, wasZoomed, ...(isInPlace ? { isInPlace } : {}) } }) });
  if (isOwn) writeStore({ name: "cleanPending", value: null });
  if (isInPlace) run("terminal.park", { terminal: member });
  // In place, the zoom the member's pane had goes to its clean pane (the split ended it).
  if (!isInPlace || wasZoomed) zoomInTab(made);
  run("pane.focus", { pane: made });
  return made;
};

// Clean on a member's pane. cx: the asker's AsyncContext, to look for the new pane every frame.
/** @param {{ member: string, pane: string, cx: any }} params */
export const enterCleanPane = ({ member, pane, cx }) => {
  const all = readPanes();
  const step = getEnterStep({ cleanPanes: readStore("cleanPanes"), panes: all, member, pane });
  if (!step) return;
  askInput(member);
  switch (step.kind) {
    case "show":
      if (step.isZoomNeeded) zoomInTab(step.pane);
      run("pane.focus", { pane: step.pane });
      return;
    case "split": {
      writeStore({ name: "cleanPending", value: { member, pane, before: all.map((p) => p.pane), wasZoomed: step.wasZoomed, isInPlace: step.isInPlace, at: Date.now() } });
      run("pane.split", { direction: "right", pane, mod: CLEAN_PANE_MOD, props: getCleanPaneProps({ member, pane, isInPlace: step.isInPlace }) });
      if (claimCleanPane({ member, pane })) return;
      let tries = 0;
      /** @param {any} cx */
      const look = (cx) => {
        if (claimCleanPane({ member, pane }) || readStore("cleanPending")?.member !== member || ++tries >= CLAIM_TRIES) return;
        cx.timer.after(CLAIM_STEP_MS, look);
      };
      cx.timer.after(0, look);
      return;
    }
    default:
      throw new Error(`unknown clean enter step: ${/** @type {any} */ (step).kind}`);
  }
};

// Terminal on a clean pane: it closes (its zoom ends with it, spiked), and the member's own pane is
// back as it was: focused, and zoomed again when it was before Clean. Herdr applies the commands in
// order, as over9k's leaveChat relies on.
/** @param {{ cleanPane: string }} params */
export const leaveCleanPane = ({ cleanPane }) => {
  const all = readPanes();
  const cleanPanes = readStore("cleanPanes");
  const entry = getCleanEntry({ cleanPanes, panes: all, pane: cleanPane });
  writeStore({ name: "lastMode", value: MODE.term });
  // In place: the parked terminal gets a pane right of the clean pane (the focused one), and
  // followInPlace closes the clean pane once it is there.
  const isZoomed = all.find((p) => p.pane === cleanPane)?.zoomed === true;
  const leaving = entry ? withLeaving({ cleanPanes, cleanPane, isZoomed }) : null;
  if (entry && leaving) {
    writeStore({ name: "cleanPanes", value: leaving });
    run("pane.focus", { pane: cleanPane });
    run("terminal.keep", { terminal: entry.member, place: "right" });
    return;
  }
  run("pane.close", { pane: cleanPane });
  const rest = all.filter((p) => p.pane !== cleanPane);
  writeStore({ name: "cleanPanes", value: withCleanPane({ cleanPanes, panes: rest }) });
  if (!entry) return;
  const next = getLeaveFollowUp({ entry, panes: rest });
  if (!next) return;
  if (next.rezoom) run("pane.zoom", { pane: next.rezoom });
  run("pane.focus", { pane: next.focus });
};

// The conductor, on each tab row render: an in-place clean pane whose terminal has its pane back
// trades places with that pane, closes, and the terminal's pane takes the keyboard. The swap matters:
// terminal.keep's pane usually lands right of the clean pane, but now and then (2 of 6 runs, spiked)
// Herdr adopts the terminal instead, at the end of the tab (pane adopt:p:<terminal>).
export const followInPlace = () => {
  const all = readPanes();
  const cleanPanes = readStore("cleanPanes");
  const returns = getInPlaceReturns({ cleanPanes, panes: all });
  if (returns.length === 0) return;
  const closed = new Set(returns.map((r) => r.cleanPane));
  writeStore({ name: "cleanPanes", value: withCleanPane({ cleanPanes, panes: all.filter((p) => !closed.has(p.pane)) }) });
  for (const { cleanPane, pane, isZoomed } of returns) {
    run("pane.swap", { pane, target: cleanPane });
    run("pane.close", { pane: cleanPane });
    run("pane.focus", { pane });
    if (isZoomed) run("pane.zoom", { pane });
  }
};

// ⌘\ on the focused pane: a clean pane goes back to Terminal, a member's terminal pane to Clean.
// Returns false when the focused pane is neither (the caller falls back to the stage member).
/** @param {{ memberOfTerminal: (terminal: string) => string | null, cx: any }} params @returns {boolean} */
export const togglePaneMode = ({ memberOfTerminal, cx }) => {
  const id = focused()?.pane ?? null;
  const own = id ? readPanes().find((p) => p.pane === id) ?? null : null;
  if (!own) return false;
  if (getCleanEntry({ cleanPanes: readStore("cleanPanes"), panes: readPanes(), pane: own.pane })) {
    leaveCleanPane({ cleanPane: own.pane });
    return true;
  }
  const member = own.terminal ? memberOfTerminal(own.terminal) : null;
  if (!member) return false;
  enterCleanPane({ member, pane: own.pane, cx });
  return true;
};

// Open in terminal from a clean pane's ask block: the member's clean pane closes. False when the
// member has none (the stage's clean view: the caller switches its mode instead).
/** @param {{ member: string }} params @returns {boolean} */
export const leaveMemberCleanPane = ({ member }) => {
  const cleanPane = getCleanPaneOf({ cleanPanes: readStore("cleanPanes"), panes: readPanes(), member });
  if (!cleanPane) return false;
  leaveCleanPane({ cleanPane });
  return true;
};
