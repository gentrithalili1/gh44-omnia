// Not-seen tracking (slice 2.2, model/unseen.js): the seen map lives in omnia.desk.seen, the demo
// world's apart in omnia.desk.seenDemo (demo ids can match real addresses). Thin.
import { checking } from "herdr";
import { getTurns, getUnseen, getSeenUpdate, getSeenStageId, markSeen } from "../model/unseen.js";
import { getActiveTab } from "../model/tabs.js";
import { getDemoSeen } from "../model/demo.js";
import { readStore, writeStore } from "./shared.js";
import { readInput, readRawWorld, isDemo } from "./live.js";
import { keepForRun } from "./runCache.js";

const storeName = () => (isDemo() ? "seenDemo" : "seen");

/** @returns {Record<string, number>} */
const readSeen = () => {
  const value = readStore(storeName());
  if (value && typeof value === "object") return /** @type {Record<string, number>} */ (value);
  return isDemo() ? getDemoSeen() : {};
};

// Turns of the world's agents only: plain terminals never get a dot.
const readTurns = () => {
  const ids = new Set(readRawWorld().members.map((m) => m.id));
  return getTurns({ terminals: readInput().terminals.filter((t) => ids.has(t.address)) });
};

const readStageId = () => getSeenStageId({ tab: getActiveTab({ tabs: readStore("tabs"), active: readStore("active") }) });

// The addresses that carry the not-seen dot now, once per run (io/runCache.js): the sidebar, the
// rail and the views read it in every render. Read-only.
export const readUnseen = () => keepForRun("unseen", () => getUnseen({ seen: readSeen(), turns: readTurns(), stageId: readStageId() }));

// Record new agents at their turn and keep the stage member seen. A store write is not for render
// time: a render calls this through a timer on the view's AsyncContext (06 change 39), at most one
// pending at a time.
/** @param {{ view: any }} params */
export const syncSeen = ({ view }) => {
  if (checking() || !view.asyncCx || view.isSeenPending) return;
  view.isSeenPending = true;
  view.asyncCx.timer.after(0, () => {
    view.isSeenPending = false;
    const next = getSeenUpdate({ seen: readSeen(), turns: readTurns(), stageId: readStageId() });
    if (next) writeStore({ name: storeName(), value: next });
  });
};

// Opening agents, or "Mark all seen" (2.5): seen at their current turn.
/** @param {{ ids: string[] }} params */
export const markSeenNow = ({ ids }) => {
  if (checking()) return;
  writeStore({ name: storeName(), value: markSeen({ seen: readSeen(), turns: readTurns(), ids }) });
};
