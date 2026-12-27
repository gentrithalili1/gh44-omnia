// Writes to hc core's layout document wait for Herdr's own (io/outline.js, io/arrange.js). Herdr
// changes its panes first and writes the document after; a helper that writes in between makes
// Herdr's write lose, with a "Layout changed elsewhere" toast each time. So a helper runs once the
// panes stayed the same for SETTLE_MS, and a burst of closes ends in one run. Thin.
import { panes } from "herdr";

const SETTLE_MS = 700;

let panesKey = "";
let changedAt = 0;

const isSettled = () => {
  const key = /** @type {any[]} */ (panes() ?? []).map((p) => `${p.tab}/${p.pane}`).join(",");
  if (key !== panesKey) {
    panesKey = key;
    changedAt = Date.now();
  }
  return Date.now() - changedAt >= SETTLE_MS;
};

// Run `fn` once the panes settled; one wait at a time per name. fn reads the lists afresh. The waits
// are the view's own: a view that closes cancels its task without running its finally, and a shared
// set would then block that name for every later view.
/** @param {{ view: any, name: string, fn: () => void }} params */
export const runWhenSettled = ({ view, name, fn }) => {
  /** @type {Set<string>} */
  const waiting = (view.settling ??= new Set());
  if (waiting.has(name)) return;
  waiting.add(name);
  view.asyncCx.spawn(async (/** @type {any} */ cx) => {
    try {
      isSettled();
      do await cx.sleep(SETTLE_MS / 2);
      while (!isSettled());
    } finally {
      waiting.delete(name);
    }
    fn();
  });
};
