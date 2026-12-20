// Team navigation at work (slice 3.3, model/nav.js): ⌥← ⌥→ step along the shown team, ⌥↑ ⌥↓ along
// the sidebar's visible agents, ⌘⇧A through what waits on the person. The keys live in the
// `mod:gh44-desk` keys section, so a focused terminal keeps them (Q19); the tab row runs them.
// Thin: the steps come from model/nav.js, the stage from io/stage.js and io/tabs.js.
import { run, checking } from "herdr";
import { getStepId, getRowAgentIds, getNextWaitId, getFocusStep, moveTabFocus, NAV_COPY } from "../model/nav.js";
import { getActiveTab, getTeamTabId } from "../model/tabs.js";
import { getTeam } from "../model/team.js";
import { getAttention } from "../model/attention.js";
import { getSidebarTree } from "../model/sidebar.js";
import { readViewList } from "./views.js";
import { readSearch } from "../model/search.js";
import { getMember } from "../model/world.js";
import { readStore, writeStore } from "./shared.js";
import { readWorld, isDemo } from "./live.js";
import { putOnStage } from "./stage.js";
import { readTabs, focusGridMember } from "./tabs.js";
import { readUnseen } from "./seen.js";
import { showToast } from "./toasts.js";
import { revealRow } from "./tree.js";
import { readMemberPane } from "./paneMember.js";

/** @typedef {import("../model/tabs.js").DeskTab} DeskTab */
/** @typedef {import("../model/world.js").DeskMember} DeskMember */

const GRID = "grid";
const CLEAN = "clean";

/** @param {DeskTab | null} tab */
const stageIdOf = (tab) => (tab?.kind === "team" ? tab.focus ?? tab.root ?? null : null);

// An agent onto the stage from outside the shown team (desk.js openAgent): its team's tab shows
// with it in front, and a diff that tab showed gives way to it.
/** @param {{ id: string }} params */
export const openAgent = ({ id }) => {
  const member = getMember({ world: readWorld(), id });
  if (!member) return;
  const tabs = /** @type {DeskTab[]} */ (readStore("tabs"));
  const tabId = getTeamTabId(member.root);
  if (tabs.some((t) => t.id === tabId)) writeStore({ name: "tabs", value: moveTabFocus({ tabs, id: tabId, focus: id }) });
  putOnStage({ id });
};

// The stage member again: the keyboard goes to its clean input (parts/clean.js follows
// omnia.desk.focusInput), else to its terminal: the stage's agent block (plus its pane), or in Grid
// its own terminal block. Demo mode sends nothing to Herdr (demo ids can match real terminals).
/** @param {{ tab: DeskTab, member: DeskMember }} params */
const refocusMember = ({ tab, member }) => {
  const modes = /** @type {Record<string, string>} */ (readStore("modes"));
  if (modes[member.id] === CLEAN) {
    writeStore({ name: "focusInput", value: { id: member.id, at: Date.now() } });
    return;
  }
  if (isDemo() || checking()) return;
  if (tab.layout === GRID) {
    run("pane.focus", { terminal: member.id });
    return;
  }
  run("agent.focus", { terminal: member.id });
  const pane = readMemberPane({ member });
  if (pane) run("pane.focus", { pane });
};

// A team member onto the stage (desk.js focusMember: a tile, an owner, ⌥← ⌥→).
/** @param {{ id: string }} params */
export const focusMember = ({ id }) => {
  const world = readWorld();
  const state = readTabs({ world });
  const tab = getActiveTab(state);
  const teamIds = tab?.kind === "team" ? getTeam({ members: world.members, root: tab.root ?? "" }).map((m) => m.id) : [];
  const step = getFocusStep({ tab, teamIds, id });
  switch (step.kind) {
    case "open":
      openAgent({ id });
      return;
    case "refocus": {
      const member = getMember({ world, id });
      if (tab && member) refocusMember({ tab, member });
      return;
    }
    case "move":
      if (!tab) return;
      writeStore({ name: "tabs", value: moveTabFocus({ tabs: state.tabs, id: tab.id, focus: id }) });
      // Grid moves the focus line and hands the member's own terminal block the keyboard.
      if (tab.layout === GRID) focusGridMember({ id });
      else putOnStage({ id });
      return;
    default:
      throw new Error(`unknown focus step: ${JSON.stringify(step)}`);
  }
};

// ⌥← ⌥→ (desk.js stepMember): the team member before or after the stage member, in tree order.
/** @param {{ dir: number }} params */
export const stepMember = ({ dir }) => {
  const world = readWorld();
  const tab = getActiveTab(readTabs({ world }));
  if (!tab || tab.kind !== "team") return;
  const ids = getTeam({ members: world.members, root: tab.root ?? "" }).map((m) => m.id);
  const next = getStepId({ ids, current: stageIdOf(tab), dir });
  if (next) focusMember({ id: next });
};

// ⌥↑ ⌥↓ (desk.js stepRow): the agent row above or below the stage member in the sidebar as it is
// drawn now (layout, lens, folds and search; ports, git and closed rows hold no agents).
/** @param {{ dir: number }} params */
export const stepRow = ({ dir }) => {
  const world = readWorld();
  const tab = getActiveTab({ tabs: readStore("tabs"), active: readStore("active") });
  const rows = getSidebarTree({
    side: String(readStore("side")), world, fold: /** @type {Record<string, boolean>} */ (readStore("fold")), tab,
    unseen: readUnseen(), lens: String(readStore("lens")),
    // Slice 2.7: a search shows its results in place of the tree; ⌥↑ ⌥↓ step through those.
    search: readSearch(readStore("search")),
    // Slice 2.8: a custom view narrows and orders the rows too.
    views: readViewList(),
  });
  const next = getStepId({ ids: getRowAgentIds({ rows }), current: stageIdOf(tab), dir });
  if (!next) return;
  openAgent({ id: next });
  // Slice 2.6: the sidebar scrolls the reached row into view (desk.js stepRow).
  revealRow(next);
};

// ⌘⇧A (desk.js jumpAttention): the oldest wait, then the next on each press.
export const jumpAttention = () => {
  const world = readWorld();
  const waitIds = getAttention({ members: world.members }).map((m) => m.id);
  if (waitIds.length === 0) {
    showToast({ text: NAV_COPY.nothingWaits });
    return;
  }
  const tab = getActiveTab(readTabs({ world }));
  const next = getNextWaitId({ waitIds, current: stageIdOf(tab) });
  if (next) openAgent({ id: next });
};
