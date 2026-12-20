// The sidebar's side of Peek (slice 2.11; desk.js the tree's mouseover, mouseout and scroll
// handlers): 1.5s on an agent row opens its peek beside the row (io/peek.js showPeek), at once
// while a peek is open (the pointer moves along the rows); leaving the row closes it 180ms later
// unless the pointer is on the peek or on another agent row, and a scroll of the tree closes it.
// Pointing at another row keeps the open peek until that row's opens. A click on a row closes the
// peek and drops the one waiting to open. The row's screen is read as
// the pointer comes on, so the read runs during the wait.
import { checking } from "herdr";
import { PEEK_OPEN_MS, PEEK_HIDE_MS } from "../model/peek.js";
import { readPeek, setPeekRow, showPeek, hidePeekUnlessKept, closePeek, canPeekNow, readPeekText } from "../io/peek.js";

/** @typedef {{ rowId: string | null, gen: number }} PeekHover */
/** @typedef {{ left: number, top: number, width: number, height: number }} Box */
/** @typedef {{ rowTop: number, sideRight: number, viewportW: number, viewportH: number, zoom: number }} PeekPlace */

/** @returns {PeekHover} */
export const emptyPeekHover = () => ({ rowId: null, gen: 0 });

/**
 * An agent row's hover. place() gives where the row sits when the timer fires (window points).
 * @param {{ hover: PeekHover, id: string, isOn: boolean, cx: any, place: () => PeekPlace | null }} params
 */
export const handlePeekHover = ({ hover, id, isOn, cx, place }) => {
  if (checking()) return;
  if (isOn) {
    hover.rowId = id;
    hover.gen += 1;
    setPeekRow(id);
    const open = readPeek();
    if (open?.id === id || !canPeekNow(id)) return;
    const gen = hover.gen;
    const isWanted = () => hover.gen === gen && hover.rowId === id;
    const reading = readPeekText(id);
    cx.timer.after(open ? 0 : PEEK_OPEN_MS, () => {
      if (!isWanted()) return;
      const at = place();
      if (!at) return;
      void showPeek({ id, ...at, reading, isWanted });
    });
    return;
  }
  // Another row's enter may come first: only the row the pointer was last on lets go.
  if (hover.rowId !== id) return;
  hover.rowId = null;
  hover.gen += 1;
  setPeekRow(null);
  const peek = readPeek();
  if (!peek) return;
  cx.timer.after(PEEK_HIDE_MS, () => {
    if (hover.rowId !== null) return;
    hidePeekUnlessKept(peek.id);
  });
};

// A click on an agent row: its agent goes on the stage, so no peek opens or stays.
/** @param {{ hover: PeekHover }} params */
export const handlePeekClick = ({ hover }) => {
  hover.gen += 1;
  if (readPeek()) closePeek();
};

// A scroll of the tree closes the peek (desk.js tree scroll → hidePeek).
export const handlePeekScroll = () => {
  if (readPeek()) closePeek();
};
