// Peek on hover (slice 2.11; desk.js showPeek, hidePeek): a sidebar agent shows its last lines in a
// panel beside the sidebar, opened by parts/sidebarPeek.js after 1.5s on its row and drawn by
// parts/peek.js. The panel is a `window` overlay (frame none): unlike a popup
// it takes no keyboard and lets clicks and hover reach the sidebar under the pointer, as the comp's
// fixed popover does. omnia.desk.peek holds the open one: its overlay, whether the pointer is on
// it (isHot) and the agent row the pointer is on (rowId), so either side can tell whether a leave
// closes it. Live lines come from one `hc read`; demo lines from the comp's session. Thin.
import { openOverlay, closeOverlay, checking } from "herdr";
import { canPeek, getPeekFit, getPeekHeight, getPeekSpot, isPeekKept, PEEK_LINES, PEEK_READ_LINES, PEEK_BOX } from "../model/peek.js";
import { getTailLines, getSessionLines } from "../model/tiles.js";
import { getStageMember } from "../model/tabs.js";
import { getMember } from "../model/world.js";
import { readStore, writeStore } from "./shared.js";
import { readWorld, isDemo } from "./live.js";
import { readDrag } from "./drop.js";
import { readDemoSession } from "./ask.js";
import { readMany } from "./hc.js";
import { isPeekOn } from "./settings.js";

/** @typedef {{ id: string, overlay: string | null, isHot: boolean, rowId: string | null, at: number }} PeekState */

/** @returns {PeekState | null} */
export const readPeek = () => {
  const peek = /** @type {any} */ (readStore("peek"));
  return peek && typeof peek === "object" && typeof peek.id === "string" ? peek : null;
};

/** @param {Partial<PeekState>} change */
const changePeek = (change) => {
  const peek = readPeek();
  if (!peek) return;
  writeStore({ name: "peek", value: { ...peek, ...change } });
};

// Close the open peek. Returns whether one was open (esc closes it first, desk.js).
export const closePeek = () => {
  const peek = readPeek();
  if (!peek) return false;
  writeStore({ name: "peek", value: null });
  if (peek.overlay && !checking()) closeOverlay(peek.overlay);
  return true;
};

// The overlay went on its own (a layout switch): forget it if it is still the open one.
/** @param {string | null} overlay */
export const forgetPeek = (overlay) => {
  if (overlay && readPeek()?.overlay === overlay) writeStore({ name: "peek", value: null });
};

// The agent row under the pointer, kept only while a peek is open (every write re-renders every part).
/** @param {string | null} rowId */
export const setPeekRow = (rowId) => {
  if (readPeek()?.rowId === rowId) return;
  changePeek({ rowId });
};

// The pointer is on the peek itself (desk.js #peek mouseenter, mouseleave).
/** @param {boolean} isHot */
export const setPeekHot = (isHot) => {
  if (Boolean(readPeek()?.isHot) === isHot) return;
  changePeek({ isHot });
};

// After a leave: close unless the pointer is back on the peek or on an agent row.
/** @param {string} id */
export const hidePeekUnlessKept = (id) => {
  const peek = readPeek();
  if (!peek || peek.id !== id || isPeekKept({ peek })) return;
  closePeek();
};

// Whether this agent may peek now (model/peek.js canPeek over the live store).
/** @param {string} id */
export const canPeekNow = (id) => {
  if (!getMember({ world: readWorld(), id })) return false;
  return canPeek({
    isPeekOn: isPeekOn(),
    isOnStage: getStageMember({ tabs: /** @type {any[]} */ (readStore("tabs")), active: /** @type {any} */ (readStore("active")) }) === id,
    isDragging: readDrag() !== null,
    isNaming: readStore("namingView") !== null,
    isRenaming: readStore("renaming") !== null,
    hasMenu: readStore("menuOverlay") !== null,
    isCollapsed: readStore("collapsed") === true,
  });
};

// A live member's screen (its last 32 lines); "" when the read fails. Never in demo mode.
/** @param {string} id @returns {Promise<string>} */
export const readPeekText = async (id) => {
  if (checking() || isDemo()) return "";
  try {
    return (await readMany({ terminals: [id], lines: PEEK_READ_LINES }))[id] ?? "";
  } catch (error) {
    console.log(`gh44-desk: peek lines of ${id} not read: ${error}`);
    return "";
  }
};

// The peek's last lines: the comp's session in demo mode (with a demo answer played out), else the screen.
/** @param {{ id: string, text: string, isWorking: boolean }} params */
export const readPeekLines = ({ id, text, isWorking }) => (isDemo()
  ? getSessionLines({ entries: readDemoSession(id), n: PEEK_LINES })
  : getTailLines({ text, n: PEEK_LINES, isWorking }));

/**
 * Open the peek of an agent beside its row (the sidebar's 1.5s timer). A live peek has its screen
 * read first (reading: started when the pointer came onto the row, so the timer hides the read), so
 * the panel opens sized to its lines, as big as the window lets it, and shows them at once; isWanted
 * says whether the pointer is still on that row after the read.
 * @param {{ id: string, rowTop: number, sideRight: number, viewportW: number, viewportH: number, zoom: number, reading: Promise<string>, isWanted: () => boolean }} params
 */
export const showPeek = async ({ id, rowTop, sideRight, viewportW, viewportH, zoom, reading, isWanted }) => {
  if (checking() || !canPeekNow(id)) return;
  const text = await reading;
  if (!isWanted() || !canPeekNow(id) || readPeek()?.id === id) return;
  const member = getMember({ world: readWorld(), id });
  if (!member) return;
  const fit = getPeekFit({ sideRight, viewportW, viewportH, zoom });
  const lineCount = Math.min(fit.maxLines, readPeekLines({ id, text, isWorking: member.state === "working" }).length);
  const height = getPeekHeight({ lineCount });
  const spot = getPeekSpot({ rowTop, sideRight, viewportH, height, zoom });
  openPeekAt({ id, spot, width: fit.width, height, text });
};

/**
 * Open the peek window for an agent at a window point (replacing an open one). Scenes call it
 * directly with a spot read off a shot.
 * @param {{ id: string, spot: { x: number, y: number }, width?: number, height?: number, text?: string }} params
 */
export const openPeekAt = ({ id, spot, width = PEEK_BOX.width, height, text = "" }) => {
  if (checking()) return;
  const open = readPeek();
  if (open?.overlay) closeOverlay(open.overlay);
  const member = getMember({ world: readWorld(), id });
  const h = height ?? getPeekHeight({ lineCount: readPeekLines({ id, text, isWorking: member?.state === "working" }).length });
  const overlay = openOverlay({
    mod: "gh44-desk", kind: "window", frame: "none", width, height: h, at: spot,
    props: { part: "peek", id, text },
  });
  writeStore({ name: "peek", value: { id, overlay, isHot: false, rowId: id, at: Date.now() } });
};
