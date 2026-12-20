// Render-check scenes of Peek (slice 2.11), spread into parts/scenes.js. All on the demo world: the
// comp's three tabs with State tokens shown (so Omnia redesign's team is off the desk) and the
// Sections sidebar, then the peek of a sidebar agent as 270ms on its row opens it (round 8: 560px
// wide, up to 20 lines).
import { openTeam } from "../model/tabs.js";
import { getStoreDefault } from "../store.js";
import { closeRowMenu } from "../io/rowActions.js";
import { writeSelection } from "../io/tree.js";
import { NO_SELECTION } from "../model/treeNav.js";
import { NO_SEARCH } from "../model/search.js";
import { openPeekAt, closePeek } from "../io/peek.js";

/** @typedef {import("./scenes.js").SceneTools} SceneTools */

// Where each scene's peek opens, in window points of the scratch window (1280 × 820 at zoom
// 0.8889): 8px right of the 272px sidebar, 10px above the row's top (desk.js showPeek), the rows'
// tops read off the sidebar shot with State tokens shown.
const SPOT = {
  omniaRedesign: { x: 249, y: 182 },
  cleanView: { x: 249, y: 230 },
  fixFocus: { x: 249, y: 330 },
  herdrTheme: { x: 249, y: 430 },
};

// The comp's tabs with State tokens shown, Sections By space, no menu, no peek, no answers.
/** @param {SceneTools} tools */
const base = ({ run, writeStore }) => {
  closeRowMenu();
  closePeek();
  writeStore({ name: "collapsed", value: false });
  writeStore({ name: "right", value: "overview" });
  run("layout.select", { stack: "side", child: "sidebar" });
  run("layout.resize", { id: "side", px: 272 });
  run("layout.show", { id: "right" });
  run("layout.select", { stack: "stage-body", child: "term" });
  const state = ["t41", "t51", "t61"].reduce((s, root) => openTeam({ ...s, root }), { tabs: /** @type {any[]} */ ([]), active: null });
  writeStore({ name: "fold", value: getStoreDefault("fold") });
  writeStore({ name: "tabs", value: state.tabs });
  writeStore({ name: "active", value: "team:t51" });
  writeStore({ name: "toasts", value: [] });
  writeStore({ name: "side", value: "sections" });
  writeStore({ name: "lens", value: "spaces" });
  writeStore({ name: "seenDemo", value: null });
  writeStore({ name: "menuDemo", value: {} });
  writeStore({ name: "renaming", value: null });
  writeStore({ name: "answerDemo", value: {} });
  writeStore({ name: "quick", value: null });
  writeStore({ name: "namingView", value: null });
  writeStore({ name: "search", value: NO_SEARCH });
  writeStore({ name: "drag", value: null });
  writeSelection(NO_SELECTION);
};

// 2 · clean-view waits on a Bash permission: head, the Permission tag, its last lines, Allow once,
// Deny and Open.
/** @param {SceneTools} tools */
const peek = (tools) => {
  base(tools);
  openPeekAt({ id: "t43", spot: SPOT.cleanView });
};

// Allow once from the peek: the demo answer plays out, the agent works again, the buttons go.
/** @param {SceneTools} tools */
const peekAllowed = (tools) => {
  base(tools);
  tools.writeStore({ name: "answerDemo", value: { t43: { choice: "once", at: Date.now() } } });
  openPeekAt({ id: "t43", spot: SPOT.cleanView });
};

// fix new-agent focus, a solo agent whose turn ended: no lead in its place line, Open only.
/** @param {SceneTools} tools */
const peekIdle = (tools) => {
  base(tools);
  openPeekAt({ id: "t46", spot: SPOT.fixFocus });
};

// Round 8: Omnia redesign, a lead with 19 lines of session: the card at its full size.
/** @param {SceneTools} tools */
const peekBig = (tools) => {
  base(tools);
  openPeekAt({ id: "t41", spot: SPOT.omniaRedesign });
};

// Round 8: 2 · herdr-theme, a sub agent of State tokens, the open tab's team, peeks too.
/** @param {SceneTools} tools */
const peekSub = (tools) => {
  base(tools);
  openPeekAt({ id: "t53", spot: SPOT.herdrTheme });
};

/** @type {Record<string, (tools: SceneTools) => void>} */
export const PEEK_SCENES = {
  peek,
  "peek-light": peek,
  "peek-allowed": peekAllowed,
  "peek-idle": peekIdle,
  "peek-idle-light": peekIdle,
  "peek-big": peekBig,
  "peek-big-light": peekBig,
  "peek-sub": peekSub,
};
