// Desk follows Herdr's focus (round 4, model/follow.js): run by the conductor on each tab row
// render (focus changes re-render it). The first render only notes the focused terminal, so opening
// the layout never moves Desk's tabs. Changes go through the store a timer tick later (no store
// writes at render time); the conductor then syncs the canvas. Nothing is sent to Herdr: the window
// already shows that terminal. Live only.
import { checking, focused, panes } from "herdr";
import { getFollowStep } from "../model/follow.js";
import { openTeam, openShell } from "../model/tabs.js";
import { readStore, writeStore } from "./shared.js";
import { isDemo, readWorld } from "./live.js";
import { readTabs } from "./tabs.js";
import { markSeenNow } from "./seen.js";

/** @param {{ view: any }} params */
export const followFocus = ({ view }) => {
  if (checking() || isDemo() || !view.asyncCx) return;
  const terminal = focused()?.terminal ?? null;
  if (!("followed" in view)) {
    view.followed = terminal;
    return;
  }
  const last = view.followed;
  if (terminal === last) return;
  view.followed = terminal;
  view.asyncCx.timer.after(0, () => applyFollow({ terminal, last }));
};

/** @param {{ terminal: string | null, last: string | null }} params */
const applyFollow = ({ terminal, last }) => {
  const world = readWorld();
  const state = readTabs({ world });
  const step = getFollowStep({ terminal, last, members: world.members, tabs: state.tabs, active: state.active, panes: /** @type {any[]} */ (panes() ?? []) });
  switch (step.kind) {
    case "none":
      return;
    case "team": {
      const layout = /** @type {{ layout?: string }} */ (readStore("settings"))?.layout;
      writeTabs(openTeam({ tabs: state.tabs, active: state.active, root: step.root, focus: step.focus, layout }));
      markSeenNow({ ids: [step.focus] });
      return;
    }
    case "shell":
      writeTabs(openShell({ tabs: state.tabs, active: state.active, term: step.term }));
      return;
    default:
      throw new Error(`unknown follow step: ${/** @type {any} */ (step).kind}`);
  }
};

/** @param {import("../model/tabs.js").TabState} state */
const writeTabs = ({ tabs, active }) => {
  writeStore({ name: "tabs", value: tabs });
  writeStore({ name: "active", value: active });
};
