// The rail's groups and its peek. The peek is a `window` overlay (frame none): unlike a popup it
// takes no keyboard and lets hover and clicks reach the rail beside it. omnia.desk.railPeek holds
// the open one: its group, its overlay, whether the pointer is on it (isHot) and the cell the
// pointer is on, so either side can tell whether a leave closes it. Thin.
import { openOverlay, closeOverlay, checking } from "herdr";
import { getRailGroups } from "../model/rail.js";
import { getPeekHeight, getPeekRows, getPeekSpot, isPeekKept, PEEK_BOX, PEEK_LINES, PEEK_READ_LINES } from "../model/railPeek.js";
import { getSessionLines, getTailLines } from "../model/tailLines.js";
import { getActiveTab, getStageMember } from "../model/tabs.js";
import { getDeskTerminals } from "../model/sidebar.js";
import { readStore, writeStore } from "./shared.js";
import { readInput, readWorld, isDemo } from "./live.js";
import { readUnseen } from "./seen.js";
import { readViewList } from "./views.js";
import { readDemoSession } from "./ask.js";
import { readMany } from "./hc.js";

/** @typedef {{ key: string, overlay: string | null, isHot: boolean, cell: string | null }} RailPeek */

export const readRailGroups = () => getRailGroups({
  world: readWorld(), tab: getActiveTab({ tabs: readStore("tabs"), active: readStore("active") }), unseen: readUnseen(),
  side: String(readStore("side")), lens: String(readStore("lens")), views: readViewList(),
});

// What a group's peek lists: its rows and, for a space, its plain terminals.
/** @param {import("../model/rail.js").RailGroup} group */
export const readPeekContent = (group) => ({
  rows: getPeekRows({
    group, world: readWorld(), shownId: getStageMember({ tabs: /** @type {any} */ (readStore("tabs")), active: /** @type {any} */ (readStore("active")) }), unseen: readUnseen(),
  }),
  terminals: group.space === null ? [] : getDeskTerminals(readInput()).filter((t) => t.space === group.space),
});

/** @returns {RailPeek | null} */
export const readPeek = () => /** @type {RailPeek | null} */ (readStore("railPeek"));

// Every write re-renders every part: write only while a peek is open, and only a change.
/** @param {Partial<RailPeek>} change */
const changePeek = (change) => {
  const peek = readPeek();
  if (peek) writeStore({ name: "railPeek", value: { ...peek, ...change } });
};

/** @param {string | null} cell */
export const setPeekCell = (cell) => changePeek({ cell });

/** @param {boolean} isHot */
export const setPeekHot = (isHot) => changePeek({ isHot });

// Returns whether one was open.
export const closePeek = () => {
  const peek = readPeek();
  if (!peek) return false;
  writeStore({ name: "railPeek", value: null });
  if (peek.overlay && !checking()) closeOverlay(peek.overlay);
  return true;
};

// The overlay went on its own (a layout switch): forget it if it is still the open one.
/** @param {string | null} overlay */
export const forgetPeek = (overlay) => {
  if (overlay && readPeek()?.overlay === overlay) writeStore({ name: "railPeek", value: null });
};

// After a leave: close unless the pointer is on the peek or on a cell.
export const closePeekUnlessKept = () => {
  if (!isPeekKept({ peek: readPeek() })) closePeek();
};

// The rail shows, and no menu or drag is on.
export const canPeek = () => readStore("collapsed") === true && readStore("menuOverlay") === null && readStore("drag") === null;

/** @param {{ key: string, cellTop: number, viewportH: number, zoom: number, isHeld?: boolean }} params isHeld: a scene's, kept open with no pointer */
export const openPeek = ({ key, cellTop, viewportH, zoom, isHeld = false }) => {
  if (checking() || !canPeek()) return;
  const open = readPeek();
  if (open?.key === key) return;
  const group = readRailGroups().find((g) => g.key === key);
  if (!group) return;
  const { rows, terminals } = readPeekContent(group);
  const height = getPeekHeight({ rows, terminalCount: terminals.length, viewportH, zoom });
  const overlay = openOverlay({
    mod: "gh44-desk", kind: "window", frame: "none", width: PEEK_BOX.width, height, at: getPeekSpot({ cellTop, height, viewportH, zoom }),
    // From cell to cell the panel swaps in place; only the first one pops in.
    props: { part: "railPeek", key, isSwap: open !== null },
  });
  writeStore({ name: "railPeek", value: { key, overlay, isHot: isHeld, cell: isHeld ? null : key } });
  if (open?.overlay) closeOverlay(open.overlay);
};

// An agent's screen as text; "" when the read fails. Never in demo mode.
/** @param {string} id */
export const readPeekText = async (id) => {
  if (checking() || isDemo()) return "";
  try {
    return (await readMany({ terminals: [id], lines: PEEK_READ_LINES }))[id] ?? "";
  } catch (error) {
    console.log(`gh44-desk: peek lines of ${id} not read: ${error}`);
    return "";
  }
};

/** @param {{ id: string, text: string, isWorking: boolean }} params */
export const readPeekLines = ({ id, text, isWorking }) => (isDemo()
  ? getSessionLines({ entries: readDemoSession(id), n: PEEK_LINES })
  : getTailLines({ text, n: PEEK_LINES, isWorking }));
