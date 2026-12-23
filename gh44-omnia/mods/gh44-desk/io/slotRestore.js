// Clean is gone (model/slotRestore.js): a pane left showing a clean view shows its terminal again.
// Run by the conductor on each tab row render while Herdr lists a gh44-desk pane with a slot's id;
// one run at a time, off the UI thread, one slot per write (the next render takes the next). Live
// only. Returns whether a slot is left, so the team's layout waits for it (omnia-row would drop
// the slot, and its terminal with no pane would go missing).
import { checking, panes, terminals } from "herdr";
import { getSlotRestoreWrite, getSlotTerminal } from "../model/slotRestore.js";
import { rpcBatch } from "./hc.js";
import { isDemo } from "./live.js";

const LAYOUT_DOC = "herdr-app";
// A write that lost a race to another writer (compare-and-set on the version) reads and tries again.
const WRITE_TRIES = 5;
const CONFLICT = /conflict|is at version/i;

// Runs that restored nothing (the write failed, or the document held no slot Herdr listed): after
// this many Desk stops trying, so a slot it cannot fix never holds the team's layout back.
const MAX_MISSES = 3;
// Herdr shows a document write on its next read of it (every ~520 ms): until then it still lists
// the slot, so the next run waits this long after the last.
const SETTLE_MS = 1_000;
let misses = 0;
let isRunning = false;
let doneAt = 0;

/** @param {unknown} error */
const getReason = (error) => (error instanceof Error ? error.message : String(error));

// Herdr lists a slot as a pane with no terminal, the gh44-desk mod and the slot's block id.
const hasSlotPane = () => /** @type {any[]} */ (panes() ?? []).some((p) => getSlotTerminal({ id: p.pane, type: "block", content: { mod: p.mod ?? null, terminal: p.terminal ?? null } }) !== null);

/** @returns {Promise<boolean>} whether a slot was restored */
const restoreSlot = async () => {
  const live = new Set(/** @type {any[]} */ (terminals() ?? []).filter((t) => (t.state ?? "live") === "live").map((t) => String(t.address)));
  for (let i = 0; i < WRITE_TRIES; i += 1) {
    const [doc] = await rpcBatch([{ method: "doc.get", params: { name: LAYOUT_DOC } }]);
    const write = getSlotRestoreWrite({ value: doc?.value ?? null, live });
    if (!write) return false;
    try {
      await rpcBatch([{ method: "doc.set", params: { name: LAYOUT_DOC, version: Number(doc?.version ?? 0), value: write.value } }]);
    } catch (error) {
      if (CONFLICT.test(getReason(error))) continue;
      throw error;
    }
    if (write.after.length > 0) await rpcBatch(write.after);
    return true;
  }
  return false;
};

/** @param {{ view: any }} params @returns {boolean} */
export const followSlotRestore = ({ view }) => {
  if (checking() || isDemo() || !view.asyncCx || misses >= MAX_MISSES || !hasSlotPane()) return false;
  if (isRunning || Date.now() - doneAt < SETTLE_MS) return true;
  isRunning = true;
  view.asyncCx.spawn(async () => {
    try {
      if (!(await restoreSlot())) misses += 1;
    } catch (error) {
      misses += 1;
      console.log(`gh44-desk: a clean pane could not show its terminal again: ${getReason(error)}`);
    } finally {
      isRunning = false;
      doneAt = Date.now();
    }
  });
  return true;
};
