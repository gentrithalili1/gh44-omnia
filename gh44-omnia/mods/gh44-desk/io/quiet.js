// The quiet tracker (Q26, spike 0.2 change 6): every 30s one batched read of the last 3 lines of
// each working agent; an agent whose lines and report.msg stay the same for 10 minutes is quiet.
// The result goes to omnia.desk.quiet, which every part reads through io/live.js. Run by one
// always-shown part (the tab row); never under `herdr-app check`, never in demo mode.
import { terminals, checking } from "herdr";
import { getQuietTrack, getQuietAddresses, QUIET_READ_MS, QUIET_READ_LINES } from "../model/states.js";
import { isAgentTerminal } from "../model/world.js";
import { readMany } from "./hc.js";
import { readStore, writeStore } from "./shared.js";
import { isDemo } from "./live.js";

/** @param {{ cx: any }} params */
export const startQuietTracker = ({ cx }) => {
  if (checking()) return;
  /** @type {import("../model/states.js").QuietTrack} */
  let track = {};
  cx.spawn(async (cx) => {
    for (;;) {
      await cx.sleep(QUIET_READ_MS);
      if (isDemo()) continue;
      try {
        const working = /** @type {any[]} */ (terminals() ?? []).filter((t) => t.state === "live" && t.status === "working" && isAgentTerminal(t));
        const texts = await readMany({ terminals: working.map((t) => t.address), lines: QUIET_READ_LINES });
        const now = Date.now();
        track = getQuietTrack({ track, reads: working.map((t) => ({ address: t.address, text: texts[t.address] ?? "", msg: t.report?.msg ?? null })), now });
        const quiet = getQuietAddresses({ track, now });
        if (JSON.stringify(quiet) !== JSON.stringify(readStore("quiet"))) writeStore({ name: "quiet", value: quiet });
      } catch (error) {
        console.log(`gh44-desk: quiet check skipped this round: ${error}`);
      }
    }
  });
};
