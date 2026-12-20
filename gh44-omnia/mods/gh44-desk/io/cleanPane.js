// Clean per pane, as herdr-over9k (model/cleanPane.js decides; this runs the pane commands). Clean:
// split a gh44-desk clean pane beside the member's pane, claim it, zoom and focus it, in the same
// tick when Herdr already lists it (as over9k), else on the next frames. Terminal: close the clean
// pane (its zoom ends with it), focus the member's pane, put back a zoom the person had. Whoever sees the new
// pane first claims it: the head that asked or the clean copy itself (parts/clean.js). No layout
// write, no omnia-pane: Pane gaps never enters, and the terminal never leaves its pane.
import { run, panes, focused } from "herdr";
import { getEnterStep, getClaimedPane, getCleanEntry, getCleanPaneOf, getCleanPaneProps, getLeaveFollowUp, withCleanPane, CLEAN_PANE_MOD } from "../model/cleanPane.js";
import { MODE } from "../model/clean.js";
import { readStore, writeStore } from "./shared.js";
import { isDeskZoomTab } from "./zoom.js";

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

// The split's pane, once it is there: recorded, zoomed and focused. Returns the pane, or null.
/** @param {{ member: string, pane: string }} params @returns {string | null} */
export const claimCleanPane = ({ member, pane }) => {
  const all = readPanes();
  const cleanPanes = readStore("cleanPanes");
  const pending = readStore("cleanPending");
  const made = getClaimedPane({ cleanPanes, pending, panes: all, member, pane, now: Date.now() });
  if (!made) return null;
  const wasZoomed = pending?.member === member ? pending.wasZoomed : false;
  writeStore({ name: "cleanPanes", value: withCleanPane({ cleanPanes, panes: all, pane: made, entry: { member, pane, wasZoomed } }) });
  if (pending?.member === member) writeStore({ name: "cleanPending", value: null });
  zoomInTab(made);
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
      writeStore({ name: "cleanPending", value: { member, pane, before: all.map((p) => p.pane), wasZoomed: step.wasZoomed, at: Date.now() } });
      run("pane.split", { direction: "right", pane, mod: CLEAN_PANE_MOD, props: getCleanPaneProps({ member, pane }) });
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
  run("pane.close", { pane: cleanPane });
  const rest = all.filter((p) => p.pane !== cleanPane);
  writeStore({ name: "cleanPanes", value: withCleanPane({ cleanPanes, panes: rest }) });
  if (!entry) return;
  const tab = rest.find((p) => p.pane === entry.pane)?.tab ?? null;
  const next = getLeaveFollowUp({ entry, panes: rest, isDeskZoom: tab !== null && isDeskZoomTab(tab) });
  if (!next) return;
  if (next.rezoom) run("pane.zoom", { pane: next.rezoom });
  run("pane.focus", { pane: next.focus });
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
// member has none (the stage or Grid's clean view: the caller switches its mode instead).
/** @param {{ member: string }} params @returns {boolean} */
export const leaveMemberCleanPane = ({ member }) => {
  const cleanPane = getCleanPaneOf({ cleanPanes: readStore("cleanPanes"), panes: readPanes(), member });
  if (!cleanPane) return false;
  leaveCleanPane({ cleanPane });
  return true;
};
