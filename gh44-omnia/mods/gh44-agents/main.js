// Omnia agents: Herdr's agents list (copied from its `agents` mod, then changed) with leads.
// Four built-in views (By status, By space, By lead, By machine; groupAgents.js) and custom views
// (views.js: named views whose sections group agents, Unsorted last) picked from the view menu
// beside "Agents"; the header names the view, and a pen edits a custom one. The space is the container: rows sit under their group on a guide line in the
// space's color, and rows out of their space's group name it. Each row shows its program's icon (Claude); a lead's
// has a gold crown. Groups fold and stay folded. A lead is a Claude session that follows agents
// in any space or machine (leads.js): an agent with live omnia-child children. The New agent box's
// Start as lead sends the lead brief (lead-brief.md) with the task, which starts the work as its children. Any agent
// can be renamed (names.js): its pen or right-click › Rename. Drag an agent onto a lead to move it
// under that lead, or onto a group header to take it out (leads.js getLeadMove: an omnia.lead label;
// drag.js: the ghost's hint, the edge scroll), with a toast that undoes it. In a custom view the
// same drag puts an agent in a section: onto its header (last) or between its rows (views.js ranks).
// The clock shows the Claude agents closed in the last day (closed.js) with Reopen; a close gets a toast that undoes it.
// One mod, several copies: the list, the view menu (props().viewMenu), the agent menu
// (props().agentMenu), a closed agent's menu (props().closedMenu), a space's, machine's, custom view's or section's menu (props().groupMenu), Close all's question (props().closeAll), the rename box (props().renameAgent), the new agent box (props().newAgent),
// the Edit view sheet (props().viewSheet) and the Move to section picker (props().sectionPicker). The popups hand their actions to the list through shared(REQUEST_STORE),
// so the work outlives them.
// The class keeps the list itself; its parts are in closedList.js, dragDrop.js, starts.js, menus.js
// and newAgentBox.js (mixed in at the end), with shared helpers in common.js and rowNames.js.

import { View, div, svg, image } from "gpui-kit";
import { v_flex, h_flex, InputState, Input, ScrollHandle } from "gpui-base";
import {
  agents, terminals, panes, focused, spaces, run, hc, notify, nextCommand, theme, shared, setShared, setAgentOrder, openOverlay, closeOverlay, props, layout, exec, checking,
} from "herdr";
import { groupAgents, getAgentsLayout, getCustomViewId, getFoldIds, getViewLabel, AGENTS_LAYOUT_STORE, UNSORTED_SECTION } from "./groupAgents.js";
import { readRequests, getNewRequests } from "./requests.js";
import {
  addView, renameView, isEmptyView, getDeleteViewPrompt, addSection, updateSection, moveSection, deleteSection, getClearSectionLabels, getSectionTreeDrop, getSectionOutline,
  getSectionSubtreeIds, indentSection, nestSection, canAddSubsection, getDeleteSectionPrompt, getGroupAgentAddresses, getNewSectionParent, getPlaceMenuItems,
  getAgentSection, getSectionLabels, getAgentDrop, getSectionMoveToast, getSectionName, getNudgeRank, withPendingRanks, getSectionColorStep, UNSORTED_TITLE,
  CUSTOM_LAYOUT_PREFIX, SECTION_COLORS,
} from "./views.js";
import { getLeadMove, getMoveNotes } from "./leads.js";
import { getMoveToast, DRAG_THRESHOLD } from "./drag.js";
import { getDisplayName, getRenameLabels } from "./names.js";
import { isNewAgentOpen, getTabStep } from "./newAgent.js";
import { getCrewState, getRawKidStatus, getSpaceStates } from "./crew.js";
import { crewIcon, familyIcon } from "./crewIcon.js";
import { SHARED_KEYS } from "./stores.js";
import {
  REQUEST_STORE, MONO_FONT, LEAD_CROWN, ROW_TEXT, ROW_LABEL_TEXT, MENU_LINE, getMenuBox, VIEW_MENU_ROW, SECTION_PICKER_BOX, VIEW_SHEET_BOX, NEW_AGENT_BOX,
  IMAGE_FOLDER_PREFIX, NO_RING, icon, chromeIcon, stop, toPartBox, zoom, DRAGGED_OPACITY, UNDO_TOAST_MS, CLOSED_VIEW_KEY, CLOSED_HIDDEN_KEY, UNDO_CLOSE_COMMAND, isCrewOn,
  crownColor, isLocal, toLabeledTerminals, machineName, agentViews, saveAgentViews, newViewPartId, currentLayout, isPinnable, request, applyLabels, readModel, groupSpaces,
  changeNewAgentFile, removeView,
} from "./common.js";
import { mixHex } from "./rowNames.js";
import { ClosedListMethods } from "./closedList.js";
import { DragDropMethods } from "./dragDrop.js";
import { StartsMethods } from "./starts.js";
import { MenusMethods } from "./menus.js";
import { NewAgentBoxMethods } from "./newAgentBox.js";
// A row's agent icon (a lead's and a sub-agent's too), as big as a Spaces row's tile. With Omnia icons
// every mark takes its tier's size instead (crew.js CREW_TIERS). A lead's crown sits on top of it.
const AGENT_ICON = 16;
// How often the list looks for an action a popup handed it.
const REQUEST_MS = 250;
// How often the list sends on what its last render drew (syncList), ms.
const LIST_SYNC_MS = 250;
// Tree lines: each child branches off its parent's line with a rounded elbow to its middle (a row's,
// or a group header's under its 6px top margin). Solid colour, so joins never show a seam.
// ROW_GAP: the space between rows, half above and half below each, so hover and selected fills never touch.
const ROW_GAP = 2;
const ROW_MID = 13 + ROW_GAP / 2;
const HEADER_MID = 18;
const ELBOW_W = 7;
const ELBOW_RADIUS = 7;
const LINE_W = 1.5;
// The line's colour: the parent's, mixed into the sidebar's (a solid colour, not opacity).
const LINE_MIX = 0.55;
// The tree grid, the same at every level: a parent's chevron (a header's) or icon (a row's) starts ROW_INSET
// into its column; its children's column starts TREE_STEP further, so a child's icon or chevron sits right
// under its header's mark, and their line runs TREE_GUIDE into that column (ELBOW_GAP right of the parent's
// start), with an elbow that ends ELBOW_GAP before the child.
const TREE_STEP = 19;
const TREE_GUIDE = 2;
// Where a row's icon starts in its tree column (rowBox's ml + pl), and the gap between a tree line's
// end and the icon (or a lead's chevron), the same on every row.
const ROW_INSET = 16;
const ELBOW_GAP = 5;
// A lead with something under it reads as a nested header: its chevron where a header's sits (ROW_INSET
// into its column; the 16px box is 2px wider each side than the 12px glyph), its icon TREE_STEP further,
// where a header's mark sits.
const FOLD_CHEVRON_LEFT = ROW_INSET - 12 - 2;
// A custom view's or section's right-click (getPlaceMenuItems): New agent… there, New section
// (newSection: where it goes, null: none), Delete section… (a section) and Close all… (agents: the
// ones it closes; none: no item). The last two sit apart, under a line.
/** @param {{ place: NewAgentPlace, agents: string[], newSection: { parentId: string | null } | null }} params */
const openPlaceMenu = ({ place, agents, newSection }) => {
  const items = getPlaceMenuItems({ sectionId: place.sectionId, agentCount: agents.length, newSection });
  const hasLine = items.includes("deleteSection") || items.includes("closeAll");
  openOverlay({
    mod: "gh44-agents", kind: "popup", ...getMenuBox({ rows: items.length, lines: hasLine ? 1 : 0 }),
    props: { groupMenu: { space: null, machine: null, place, agents, newSection } },
  });
};
// The view menu's box with the four built-in views; the Custom group adds a line, its title, a
// row per custom view and "+ New view".
const VIEW_MENU_BOX = { width: 196, height: 138 };
const VIEW_MENU_TITLE = 24;
/** @param {{ customViews: number }} params */
const getViewMenuBox = ({ customViews }) => ({ ...VIEW_MENU_BOX, height: VIEW_MENU_BOX.height + MENU_LINE + VIEW_MENU_TITLE + (customViews + 1) * VIEW_MENU_ROW });
const RENAME_BOX = { width: 360, height: 150 };
// The Edit view sheet: Tab and ⇧Tab walk its fields and buttons, ⌥↑ and ⌥↓ move the focused section
// among its siblings, ⌘] and ⌘[ nest it under the one above or take it out a level; bound in its
// inputs too, so they win over the input's own (and the list's ⌘[ ⌘]).
const VIEW_SHEET_CONTEXT = "ViewSheet";
// The gap between the sheet's section rows (px), for where a dragged section lands.
const SECTION_ROW_GAP = 4;
// A subsection's indent in the sheet (px); a grip dragged sideways this far moves it a level.
const SHEET_SECTION_INDENT = 18;
// A section row's buttons in the sheet's Tab order.
/** @typedef {{ color: import("gpui-kit").FocusHandle, addChild: import("gpui-kit").FocusHandle, remove: import("gpui-kit").FocusHandle }} SectionStops */
const VIEW_SHEET_KEYS = [
  { keystroke: "tab", action: "sheet-next" },
  { keystroke: "shift-tab", action: "sheet-prev" },
  { keystroke: "alt-up", action: "sheet-up" },
  { keystroke: "alt-down", action: "sheet-down" },
  { keystroke: "cmd-]", action: "sheet-indent" },
  { keystroke: "cmd-[", action: "sheet-outdent" },
].flatMap((k) => [{ ...k, context: VIEW_SHEET_CONTEXT }, { ...k, context: `${VIEW_SHEET_CONTEXT} > Input` }]);
// Image folders older than an hour in $TMPDIR, only mktemp's omnia-images.* ones: deleted when the list starts.
const SWEEP_IMAGE_FOLDERS = `find "\${TMPDIR:-/tmp}" -maxdepth 1 -type d -name '${IMAGE_FOLDER_PREFIX}.*' -mmin +60 -exec rm -rf {} + 2>/dev/null; exit 0`;
// How often the drag's edge scroll steps, and how long a moved row stays lit and fades (ms).
const SCROLL_STEP_MS = 220;
const SETTLE_LIT_MS = 500;
const SETTLE_FADE_MS = 700;
// How often the closed list is read while it shows (ms).
const CLOSED_POLL_MS = 5_000;
// A closed agent's Undo toast: how often the list looks for live Claude agents gone (ms), its
// Undo command ("undo-close-<id>"), how many stay undoable, and ⌘Z's command (gh44-omnia.undo hands it on when no On-call undo shows).
const CLOSE_WATCH_MS = 1_000;
const UNDO_CLOSE_KEY_COMMAND = "undo-close";
// A move toast's Undo command ("undo-move-<id>"), and how many moves stay undoable.
const UNDO_MOVE_COMMAND = "undo-move-";
const UNDO_MOVES_KEPT = 20;
const PENDING_RANK_MS = 5000;
/** @typedef {import("./common.js").DropSection} DropSection */
/** @typedef {import("./common.js").NewAgentPlace} NewAgentPlace */
// A move a toast can undo: back under a lead (or out), or back to a section and rank (or Unsorted).
/**
 * @typedef {{ kind: "lead", agent: string, from: string | null }
 *   | { kind: "section", agent: string, viewId: string, sectionId: string | null, rank: number | null }} KeptMove
 */

function find(node, id) {
  if (node?.id === id) return node;
  for (const child of node?.children ?? []) {
    const found = find(child, id);
    if (found) return found;
  }
  return null;
}

// The sidebar's rail goes by its width, not a flag: dragging its edge narrows it too.
const narrow = () => (find(layout(), "sidebar")?.size?.px ?? Infinity) < 160;

// The header's chevron folds the list down to its header: the block's own size in the layout
// (block id "agents"), its weight kept to give back. The spaces and running lists do the same.
const BLOCK_ID = "agents";
const WEIGHT_STORE = "omnia.section.weights";
// The header's height plus the top border.
const HEADER_PX = 34;
// A rail cell's width, the same in every sidebar list.
const RAIL_CELL = 32;
// On the rail a list takes its cells' height, so the rail's lists stack from the top;
// the list's own size comes back when the sidebar widens.
const RAIL_SIZES = "omnia.rail.sizes";
// A rail cell and the gap below it.
const RAIL_STEP = 32;
/** @param {string} id @param {{ px: number } | { weight: number }} size its size on the rail */
function fitRail(id, size) {
  const node = find(layout(), id);
  if (!node) return;
  const sizes = shared(RAIL_SIZES) ?? {};
  if (narrow()) {
    if (!(id in sizes)) setShared(RAIL_SIZES, { ...sizes, [id]: node.size ?? { weight: 1 } });
    if (node.size?.px !== size.px || node.size?.weight !== size.weight) run("layout.resize", { id, ...size });
    return;
  }
  if (!(id in sizes)) return;
  const { [id]: saved, ...rest } = sizes;
  setShared(RAIL_SIZES, rest);
  run("layout.resize", { id, ...saved });
}

const FOLDED_PX = HEADER_PX + 1;
const isSectionFolded = () => (find(layout(), BLOCK_ID)?.size?.px ?? Infinity) <= FOLDED_PX;
function toggleSectionFold() {
  const weights = shared(WEIGHT_STORE) ?? {};
  if (isSectionFolded()) {
    run("layout.resize", { id: BLOCK_ID, weight: weights[BLOCK_ID] ?? 1 });
    return;
  }
  const weight = find(layout(), BLOCK_ID)?.size?.weight;
  if (weight) setShared(WEIGHT_STORE, { ...weights, [BLOCK_ID]: weight });
  run("layout.resize", { id: BLOCK_ID, px: FOLDED_PX });
}
// A sub-agent without a pane isn't in agents(): its raw word (crew.js getRawKidStatus).
// A kept sub-agent (one with a pane) is in agents() too: it keeps its own status, done included.
const kidStatus = (k, listed) => {
  if (listed.has(k.address)) return listed.get(k.address);
  return getRawKidStatus({ status: k.status, hasErrorState: isCrewOn() });
};
// The worktree chips' colours under one lead, in order. Gold and red stay for the crown and "needs you".
const BRANCH_TONES = ["ansi4", "ansi2", "ansi5", "ansi6"];
const spaceFill = (space, t) => (shared(SHARED_KEYS.spaceFills) ?? {})[space] ?? t.dim;

export default class Agents extends View {
  // A popup going: an empty new view's sheet drops its view; the New agent box lets other openers open one again.
  async close() {
    // A new view closed before anything was filled in goes again (Done, Esc or the close button).
    const sheet = props()?.viewSheet;
    if (sheet?.isNew) {
      const view = agentViews().find((v) => v.id === sheet.viewId);
      if (view && isEmptyView(view)) removeView(sheet.viewId);
      return;
    }
    if (!props()?.newAgent) return;
    this.isClosed = true;
    const open = shared(SHARED_KEYS.newAgentOpen);
    if (!open || open.overlay === (props().overlay ?? null)) setShared(SHARED_KEYS.newAgentOpen, null);
  }

  init(_props, cx) {
    const p = props() ?? {};
    if (p.renameAgent) return this.initRename(p.renameAgent);
    if (p.newAgent) return this.initNewAgent(p.newAgent, cx);
    if (p.repoMenu) return this.initRepoMenu(cx);
    if (p.typeMenu) return this.initTypeMenu(cx);
    if (p.viewMenu) {
      this.handle = cx.focus_handle();
      this.handle.focus();
      return;
    }
    if (p.viewSheet) return this.initViewSheet(p.viewSheet, cx);
    if (p.sectionPicker) return this.initSectionPicker(cx);
    if (p.closeAll) {
      this.handle = cx.focus_handle();
      this.handle.focus();
      return;
    }
    if (p.agentMenu || p.groupMenu || p.closedMenu) return;
    try { this.folded = new Set(JSON.parse(localStorage.getItem("folded") ?? "[]")); } catch { this.folded = new Set(); }
    // Each agent's last state and when it changed (ms), kept across restarts.
    try { this.changed = JSON.parse(localStorage.getItem("changed") ?? "{}"); } catch { this.changed = {}; }
    if (!this.changed || typeof this.changed !== "object" || Array.isArray(this.changed)) this.changed = {};
    // The requests already there were for an earlier list.
    this.handled = new Set(readRequests(shared(REQUEST_STORE)).map((r) => r.id));
    cx.timer.every(REQUEST_MS, (cx) => this.handleRequests(cx));
    // Ranks the list sent but doesn't show yet (agent → rank, when), so quick ⌥↑ / ⌥↓ build on each other.
    /** @type {Map<string, { rank: number, at: number }>} */
    this.pendingRanks = new Map();
    this.isClosedView = localStorage.getItem(CLOSED_VIEW_KEY) === "1";
    try { this.closedHidden = JSON.parse(localStorage.getItem(CLOSED_HIDDEN_KEY) ?? "[]"); } catch { this.closedHidden = []; }
    if (!Array.isArray(this.closedHidden)) this.closedHidden = [];
    /** @type {Map<string, import("./closed.js").ClosedTerminal>} */
    this.closedRecords = new Map();
    // Closed rows being reopened, until when they say Resuming (ms).
    /** @type {Map<string, number>} */
    this.resuming = new Map();
    this.closedHover = null;
    // Sessions Reopen started, and when (ms): one isn't started twice (isReopenBusy).
    /** @type {Map<string, number>} */
    this.reopenedAt = new Map();
    /** @type {Promise<void> | null} */
    this.loading = null;
    // The read chained after the one in flight, for loadClosed({ isFresh: true }).
    /** @type {Promise<void> | null} */
    this.freshLoading = null;
    // The live Claude agents at the last look (null: not looked yet), and the closes still undoable.
    /** @type {import("./closed.js").SeenAgent[] | null} */
    this.seenAgents = null;
    /** @type {Map<string, { session: string, team: string[], until: number }>} */
    this.closes = new Map();
    // Agents closed a moment ago, and when (ms): their agents dying next go with their toast.
    /** @type {Map<string, number>} */
    this.closedAt = new Map();
    cx.timer.every(CLOSE_WATCH_MS, (cx) => this.watchCloses(cx));
    // Image folders a delivery left behind (Herdr quit mid-way): gone after an hour.
    if (!checking()) void exec("sh", ["-c", SWEEP_IMAGE_FOLDERS]).catch(() => null);
    cx.spawn(async (cx) => {
      for (;;) {
        if (this.isClosedView) {
          await this.loadClosed();
          cx.notify();
        }
        await cx.sleep(CLOSED_POLL_MS);
      }
    });
    // The list scrolls while a drag rests near its top or bottom edge, one group a step.
    this.listScroll = ScrollHandle.new();
    /** @type {Map<string, number>} */
    this.groupHeights = new Map();
    /** @type {string[]} */
    this.groupIds = [];
    cx.timer.every(SCROLL_STEP_MS, (cx) => this.stepDragScroll(cx));
    // The order the last render drew (syncList sends it on), and the one sent.
    /** @type {string[] | null} */
    this.order = null;
    this.syncedOrder = "";
    cx.timer.every(LIST_SYNC_MS, (cx) => this.syncList(cx));
    cx.spawn(async (cx) => {
      for (;;) {
        const command = await nextCommand();
        // ⌘⇧N (gh44-omnia/keys.json): the New agent box on the focused space's repo, else the last
        // used one; never a lead (a lead's own menu has New agent for that).
        if (command === "new") this.openNewAgent({ space: focused()?.space ?? null });
        // The palette's Move to section: the focused agent's picker.
        if (command === "moveToSection") this.openSectionPicker({ address: focused()?.agent ?? null, isCentered: true });
        // A move toast's Undo.
        if (command.startsWith(UNDO_MOVE_COMMAND)) this.undoMove({ id: command.slice(UNDO_MOVE_COMMAND.length), cx });
        // A close toast's Undo, or ⌘Z while one shows.
        if (command.startsWith(UNDO_CLOSE_COMMAND)) this.undoClose({ id: command.slice(UNDO_CLOSE_COMMAND.length), cx });
        if (command === UNDO_CLOSE_KEY_COMMAND) this.undoLastClose(cx);
        cx.notify();
      }
    });
  }

  // What render leaves out, so it writes nothing: the state stamps (track), the order the other
  // mods read, the rail's size, and the pending ranks the list shows by now. From what the last
  // render drew (this.model, this.order, this.dropSections); a new stamp draws again.
  /** @param {import("gpui-kit").Context} cx */
  syncList(cx) {
    if (!this.model || !this.order) return;
    const now = Date.now();
    const isStamped = this.track(this.model.list, now);
    const orderKey = this.order.join("\n");
    if (orderKey !== this.syncedOrder) {
      setAgentOrder(this.order);
      this.syncedOrder = orderKey;
    }
    fitRail(BLOCK_ID, { px: 17 + this.order.length * RAIL_STEP });
    // A pending rank goes once the list shows it, or after PENDING_RANK_MS (its hc label failed).
    const shownRanks = new Map([...this.dropSections.values()].flatMap((sec) => sec.rows.map((r) => [r.address, r.rank])));
    for (const [address, p] of this.pendingRanks) if (shownRanks.get(address) === p.rank || now - p.at > PENDING_RANK_MS) this.pendingRanks.delete(address);
    if (isStamped) cx.notify();
  }

  // Stamps agents whose state changed; whether any did. Done and idle count as one: looking at a
  // finished agent turns done into idle, and looking isn't the agent doing anything.
  track(list, now) {
    let dirty = false;
    for (const a of list) {
      const s = a.status === "done" ? "idle" : a.status;
      if (this.changed[a.address]?.s === s) continue;
      this.changed[a.address] = { s, at: now };
      dirty = true;
    }
    if (!dirty) return false;
    // Gone and old: the list alone is empty right after a start.
    const listed = new Set(list.map((a) => a.address));
    for (const [k, c] of Object.entries(this.changed)) if (!listed.has(k) && now - c.at > 30 * 86400000) delete this.changed[k];
    localStorage.setItem("changed", JSON.stringify(this.changed));
    return true;
  }

  since(a) {
    return this.changed[a.address]?.at ?? 0;
  }

  // Beside the view button while a custom view is on: opens its Edit view sheet.
  /** @param {any} t @param {string} viewId */
  editViewButton(t, viewId) {
    return div().id("edit-view").size(22).flex_none().flex().items_center().justify_center().rounded(5).text_color(t.dim)
      .cursor_pointer().hover((s) => s.bg(t.hover).text_color(t.foreground)).tooltip("Edit view")
      .on_click(() => this.openViewSheet({ viewId }))
      .child(svg(icon("pen")).size(13));
  }

  // Next to the view button: folds every group and lead the view shows, or opens them all when
  // all are folded already.
  /** @param {any} t @param {{ groups: any[], hasSubAgents: (address: string) => boolean }} params */
  foldAllButton(t, { groups, hasSubAgents }) {
    // The state reads only what shows (not what sits in a folded group); the click acts on everything.
    const ids = getFoldIds({ groups, hasSubAgents });
    const shownIds = getFoldIds({ groups, folded: this.folded, hasSubAgents });
    const isAllFolded = shownIds.length > 0 && shownIds.every((id) => this.folded.has(id));
    return div().id("fold-all").size(22).flex_none().flex().items_center().justify_center().rounded(5).text_color(t.dim)
      .cursor_pointer().hover((s) => s.bg(t.hover).text_color(t.foreground)).tooltip(isAllFolded ? "Expand all" : "Collapse all")
      .on_click((_e, cx) => {
        for (const id of ids) isAllFolded ? this.folded.delete(id) : this.folded.add(id);
        localStorage.setItem("folded", JSON.stringify([...this.folded]));
        cx.notify();
      })
      .child(svg(icon(isAllFolded ? "unfold-all" : "fold-all")).size(14));
  }

  toggleFold(id, cx) {
    this.folded.has(id) ? this.folded.delete(id) : this.folded.add(id);
    localStorage.setItem("folded", JSON.stringify([...this.folded]));
    cx.notify();
  }

  /** @param {any} model @param {string} address */
  nameOf(model, address) {
    const lead = model.leads.find((l) => l.address === address);
    if (lead) return lead.name;
    const a = model.list.find((x) => x.address === address);
    if (a) return model.words(a);
    const k = model.all.find((x) => x.address === address);
    return getDisplayName({ labels: k?.labels, fallback: k?.name || address });
  }

  // A moved row lights up in the accent, then fades out, wherever the move put it.
  /** @param {any} t @param {string} address */
  settleMark(t, address) {
    if (this.settle?.address !== address) return null;
    return div().id(`settle-${address}`).absolute().top(0).bottom(0).left(0).right(0).rounded(6).bg(`${t.accent}2E`)
      .opacity(this.settle.isFading ? 0 : 1)
      .transition("opacity", { duration: SETTLE_FADE_MS, easing: "ease-out" });
  }

  // Sets the agent's lead label, then tells it, its new lead and its old one, lights its row and
  // posts a toast whose Undo moves it back. Its pane stays where it is: Herdr has no command that
  // moves a pane to another tab.
  /** @param {{ agent: string, to: string | null, cx: any, isUndo?: boolean }} params */
  async moveAgent({ agent, to, cx, isUndo = false }) {
    const model = readModel({ isCollapsed: false });
    const move = getLeadMove({ terminals: model.all, agent, to });
    if (move.status !== "move") return;
    const named = (/** @type {string | null} */ address) => (address ? { address, name: this.nameOf(model, address) } : null);
    const agentName = this.nameOf(model, agent);
    const failed = await applyLabels([{ terminal: agent, labels: [move.label] }]);
    if (failed.status === "failed") {
      notify({ title: `${agentName} did not move`, body: "hc refused its label.", level: "error" });
      return;
    }
    // Each move's toast undoes that move: its id is in the command (a command carries no args to
    // nextCommand); args keep the move too, for whoever reads the toast.
    const undoId = isUndo ? null : this.keepMove({ kind: "lead", agent, from: move.from });
    notify({
      title: getMoveToast({ agentName, toName: named(to)?.name ?? null, fromName: named(move.from)?.name ?? null, isUndo }),
      level: "success",
      timeout: UNDO_TOAST_MS,
      ...(undoId ? { action: { name: `gh44-agents.${UNDO_MOVE_COMMAND}${undoId}`, args: { label: "Undo", agent, from: move.from } } } : {}),
    });
    // Lit now, while the notes go out.
    const settled = this.settleRow({ address: agent, cx });
    const notes = getMoveNotes({ agent: { address: agent, name: agentName }, to: named(to), from: named(move.from) });
    const sent = await Promise.all(notes.map(async (n) => {
      try {
        return (await hc(["send", n.terminal, n.text])).code === 0 ? null : n.terminal;
      } catch {
        return n.terminal;
      }
    }));
    const unsent = sent.filter(Boolean);
    if (unsent.length) notify({ title: `${agentName} moved`, body: `Could not tell ${unsent.join(", ")}.`, level: "warning" });
    await settled;
  }

  // Puts the agent in a section of a custom view at a rank (section and rank in one hc label
  // call), or in Unsorted (sectionId null: both labels off), lights its row and posts a toast whose
  // Undo puts back the section and rank it had. Remote agents too: the labels are only the view's.
  // isQuiet: no toast (⌥↑ / ⌥↓ in the picker, pressed again and again).
  /** @param {{ agent: string, viewId: string, sectionId: string | null, rank: number | null, cx: any, isUndo?: boolean, isQuiet?: boolean }} params */
  async moveToSection({ agent, viewId, sectionId, rank, cx, isUndo = false, isQuiet = false }) {
    const model = readModel({ isCollapsed: false });
    const before = getAgentSection({ labels: model.labelsOf.get(agent), viewId });
    const agentName = this.nameOf(model, agent);
    const section = agentViews().find((v) => v.id === viewId)?.sections.find((x) => x.id === sectionId) ?? null;
    const sectionName = section ? getSectionName(section) : UNSORTED_TITLE;
    const r = await applyLabels(getSectionLabels({ terminal: agent, viewId, sectionId: section ? sectionId : null, rank }));
    if (r.status === "failed") {
      this.pendingRanks.delete(agent);
      notify({ title: `${agentName} did not move`, body: "hc refused its label.", level: "error" });
      return;
    }
    if (isQuiet) {
      cx.notify();
      return;
    }
    const undoId = isUndo ? null : this.keepMove({ kind: "section", agent, viewId, ...before });
    notify({
      title: getSectionMoveToast({ agentName, sectionName, isUndo }),
      level: "success",
      timeout: UNDO_TOAST_MS,
      ...(undoId ? { action: { name: `gh44-agents.${UNDO_MOVE_COMMAND}${undoId}`, args: { label: "Undo", agent, ...before } } } : {}),
    });
    await this.settleRow({ address: agent, cx });
  }

  // The picker's pick: the agent goes last in that section (or to Unsorted); where it is already,
  // nothing happens.
  /** @param {{ agent: string, sectionId: string | null, cx: any }} params */
  moveToPickedSection({ agent, sectionId, cx }) {
    const section = [...(this.dropSections?.values() ?? [])].find((s) => s.sectionId === sectionId);
    if (!section) return;
    const { hint, rank } = getAgentDrop({ rows: this.sectionRows(section), agent, slot: null, sectionName: section.name, isUnsorted: section.isUnsorted });
    if (!hint.isAllowed) return;
    cx.spawn(async (/** @type {any} */ cx) => this.moveToSection({ agent, viewId: section.viewId, sectionId, rank, cx }));
  }

  // ⌥↑ / ⌥↓ in the picker: the agent one place up or down in its section.
  /** @param {{ agent: string, step: -1 | 1, cx: any }} params */
  nudgeInSection({ agent, step, cx }) {
    const section = [...(this.dropSections?.values() ?? [])].find((s) => !s.isUnsorted && s.rows.some((r) => r.address === agent));
    const rank = section ? getNudgeRank({ rows: this.sectionRows(section), agent, step }) : null;
    if (!section || rank === null) return;
    this.pendingRanks.set(agent, { rank, at: Date.now() });
    cx.spawn(async (/** @type {any} */ cx) => this.moveToSection({ agent, viewId: section.viewId, sectionId: section.sectionId, rank, cx, isQuiet: true }));
  }

  // A section's rows as the list will show them: with the ranks sent but not shown yet.
  /** @param {DropSection} section */
  sectionRows(section) {
    const pending = new Map([...this.pendingRanks].map(([address, p]) => [address, p.rank]));
    return withPendingRanks({ rows: section.rows, pending });
  }

  // A moved row lights up, then fades.
  /** @param {{ address: string, cx: any }} params */
  async settleRow({ address: agent, cx }) {
    this.settle = { address: agent, isFading: false };
    cx.notify();
    await cx.sleep(SETTLE_LIT_MS);
    if (this.settle?.address !== agent) return;
    this.settle = { address: agent, isFading: true };
    cx.notify();
    await cx.sleep(SETTLE_FADE_MS);
    if (this.settle?.address === agent && this.settle.isFading) this.settle = null;
    cx.notify();
  }

  // Keeps a move for its toast's Undo and answers its id; only the latest few are kept.
  /** @param {KeptMove} move */
  keepMove(move) {
    this.moveSeq = (this.moveSeq ?? 0) + 1;
    const id = String(this.moveSeq);
    /** @type {Map<string, KeptMove>} */
    this.moves ??= new Map();
    this.moves.set(id, move);
    if (this.moves.size > UNDO_MOVES_KEPT) this.moves.delete(this.moves.keys().next().value ?? "");
    return id;
  }

  // A move's toast Undo: that agent goes back to the lead it had (or out, if it had none), or to
  // the section and rank it had (or Unsorted).
  /** @param {{ id: string, cx: import("gpui-kit").Context }} params */
  undoMove({ id, cx }) {
    const move = /** @type {KeptMove | undefined} */ (this.moves?.get(id));
    if (!move) return;
    this.moves?.delete(id);
    switch (move.kind) {
      case "lead":
        cx.spawn(async (cx) => this.moveAgent({ agent: move.agent, to: move.from, cx, isUndo: true }));
        return;
      case "section":
        cx.spawn(async (cx) => this.moveToSection({ agent: move.agent, viewId: move.viewId, sectionId: move.sectionId, rank: move.rank, cx, isUndo: true }));
        return;
      default: {
        /** @type {never} */
        const unknownMove = move;
        return unknownMove;
      }
    }
  }

  // ── Actions the list runs (its own, and the popups' requests) ──

  // Every request not run yet, oldest first; then only the ones still queued are remembered.
  /** @param {import("gpui-kit").Context} cx */
  handleRequests(cx) {
    const saved = shared(REQUEST_STORE);
    for (const req of getNewRequests({ saved, handled: this.handled })) this.handleRequest(req, cx);
    this.handled = new Set(readRequests(saved).map((r) => r.id));
  }

  handleRequest(req, cx) {
    switch (req.kind) {
      case "newAgent": this.startNewAgent(req, cx); break;
      case "useStart": void changeNewAgentFile({ kind: "useStart", start: req.start, tokens: req.tokens ?? [] }); break;
      case "watchLead": this.labelNewLead({ known: req.known ?? [], match: null, rowId: req.rowId ?? null, cx }); break;
      case "deliverImages": this.deliverImages({ known: req.known ?? [], match: null, rowId: req.rowId ?? null, images: req.images, cx }); break;
      case "rename": cx.spawn(async (cx) => { await this.renameAgent(req); cx.notify(); }); break;
      case "editView": this.openViewSheet({ viewId: req.viewId ?? null }); break;
      case "moveToSection": this.moveToPickedSection({ agent: req.agent, sectionId: req.sectionId ?? null, cx }); break;
      case "nudgeInSection": this.nudgeInSection({ agent: req.agent, step: req.step === -1 ? -1 : 1, cx }); break;
      // Only an explicit null clears the whole view; a request without sectionIds (an older one) does nothing.
      case "clearSectionLabels": if (req.sectionIds !== undefined) void this.clearSectionLabels({ viewId: req.viewId, sectionIds: req.sectionIds }); break;
      case "reopenClosed": this.startReopen({ address: req.address, scope: req.scope, cx }); break;
      case "hideClosed": this.hideClosed({ session: req.session, cx }); break;
      default: break;
    }
  }

  // A deleted section's agents and its subsections' (or a deleted view's, sectionIds null) lose their section and rank labels.
  /** @param {{ viewId: string, sectionIds: string[] | null }} params */
  async clearSectionLabels({ viewId, sectionIds }) {
    const r = await applyLabels(getClearSectionLabels({ terminals: toLabeledTerminals(terminals()), viewId, sectionIds }));
    if (r.status === "failed") notify({ title: "Could not clear the agents' sections", body: `hc label failed for ${r.failed.join(", ")}`, level: "error" });
  }

  // The name on its terminal (empty: its own title again), and on its tab so the tab bar matches.
  async renameAgent({ address, name }) {
    const a = agents().find((x) => x.address === address);
    const r = await applyLabels(getRenameLabels({ terminal: address, name }));
    if (r.status === "failed") {
      notify({ title: "Could not rename the agent", body: `hc label failed for ${r.failed.join(", ")}`, level: "error" });
      return;
    }
    // The tab bar follows only when the tab is this agent's alone.
    if (a && panes().filter((x) => x.tab === a.tab && x.terminal).length === 1) run("tab.rename", { id: a.tab, name: name.trim() });
  }

  // ── Pieces ──

  // The status mark on an agent's icon (and a status group's header): a ring (idle), a dot (done),
  // a spinner (working), a ! (needs you). With Omnia icons, the Crew helmet in that state.
  status(t, a) {
    if (isCrewOn()) return crewIcon(t, { state: getCrewState(a.status), tier: "row" });
    const mark = (() => {
      switch (a.status) {
        case "working": return svg(chromeIcon("spinner")).size(12).text_color(t.working).spin(900);
        case "blocked": return div().size(16).rounded(5).bg(`${t.blocked}40`).text_size(12).font_bold().text_color(t.blocked).flex().items_center().justify_center().child("!");
        case "done": return div().size(9).rounded(5).bg(t.done);
        default: return div().size(9).rounded(5).border(1).border_color(t.muted);
      }
    })();
    return h_flex().w(16).flex_none().items_center().justify_center().child(mark);
  }

  // The agent's own program icon (the Claude glyph), as Herdr's program table draws it; a lead's
  // wears a gold crown on its top right. With Omnia icons, the Crew helmet in its state (idle when
  // not given), whatever its program; a lead's wears its crown, a sub-agent's is outlined.
  /** @param {any} t @param {{ program?: any, isLead?: boolean, isChild?: boolean, state?: any, color?: string | null, size?: number, tier?: import("./crew.js").CrewTier }} [params] */
  agentIcon(t, { program = null, isLead = false, isChild = false, state = "idle", color = null, size = AGENT_ICON, tier = "row" } = {}) {
    if (isCrewOn()) return crewIcon(t, { state, role: isLead ? "lead" : isChild ? "child" : "agent", tier });
    const box = h_flex().w(size).h(size).flex_none().relative().items_center().justify_center();
    const glyph = program?.icon
      ? (program.tint ? svg(program.icon).size(size).text_color(color ?? program.color ?? t.muted) : image(program.icon).w(size).h(size))
      : svg(icon("agent")).size(size).text_color(color ?? t.unknown);
    return box.child(glyph)
      // The crown sits on the icon's head: centred above it, its base just over the glyph's top.
      .when(isLead, (el) => el.child(h_flex().absolute().left(-4).right(-4).top(-LEAD_CROWN + 2).justify_center()
        .child(svg(icon("crown")).size(LEAD_CROWN).text_color(t.ansi3))));
  }

  // The agent's icon with its status as a badge on the bottom right, as the rail and the rows show it.
  agentBadge(t, a, { isLead = false, isChild = false, size = AGENT_ICON } = {}) {
    if (isCrewOn()) return this.agentIcon(t, { program: a?.program, isLead, isChild, state: getCrewState(a?.status), size });
    return h_flex().relative().flex_none()
      .child(this.agentIcon(t, { program: a?.program, isLead, size }))
      .when(Boolean(a), (el) => el.child(div().absolute().right(-9).bottom(-5).child(this.status(t, a))));
  }

  // A space's tag: its name in a faint chip of its colour, so it reads as a label, never a status dot.
  // Calm (a row that doesn't wait on me): fainter tint, its colour mixed toward the muted text.
  spaceTag(t, space, name, isCalm = false) {
    const fill = spaceFill(space, t);
    const isHex = /^#[0-9a-f]{6}$/i.test(fill);
    const tint = isHex ? `${fill}${isCalm ? "14" : "24"}` : t.hover;
    return h_flex().flex_none().max_w(120).ml(8).h(16).px(6).items_center().rounded(4).bg(tint)
      .text_size(ROW_LABEL_TEXT).text_color(isCalm ? mixHex(fill, t.muted, 0.45) : fill)
      .child(div().min_w(0).truncate().child(name));
  }

  // A worktree's tag: ⑂ and its branch in that branch's colour, on a sub-agent's row.
  /** @param {any} t @param {string} branch @param {string} tone */
  branchTag(t, branch, tone) {
    return h_flex().flex_none().max_w(130).ml(8).h(16).px(5).gap(3).items_center().rounded(4).bg(/^#[0-9a-f]{6}$/i.test(tone) ? `${tone}1F` : t.hover)
      .text_size(ROW_LABEL_TEXT).text_color(tone)
      .child(this.worktreeMark(t, { color: tone, size: 10, tier: "inline" }))
      .child(div().min_w(0).truncate().child(branch));
  }

  // One child of a tree: its elements, and where its elbow meets it. reach: where a row's icon (or
  // chevron) starts, so its elbow ends ELBOW_GAP before it; null (a group header) keeps ELBOW_W.
  node(els, mid = ROW_MID, reach = null) {
    return { els, mid, reach };
  }

  // Indented under a parent: a line in the parent's colour runs down; each child branches off it
  // with a rounded elbow, and the line ends at the last child. Rows start right of the elbow.
  // isContinued: more children follow in another call, so the line runs past the last one.
  kids(nodes, { color, indent = TREE_STEP, guide = TREE_GUIDE, isContinued = false }) {
    const line = mixHex(color, theme().chrome, LINE_MIX);
    return v_flex().ml(indent).children(nodes.map((n, i) => v_flex().relative().children(n.els)
      .when(isContinued || i < nodes.length - 1, (e) => e.child(div().absolute().left(guide).top(4).bottom(0).w(LINE_W).bg(line)))
      .child(div().absolute().left(guide).top(0).w(n.reach === null ? ELBOW_W + LINE_W : n.reach - ELBOW_GAP - guide).h(n.mid)
        .border_l(LINE_W).border_b(LINE_W).border_color(line).rounded_bl(ELBOW_RADIUS))));
  }

  // A group header: chevron, a mark (space square, status, crown, machine), name, count. Quiet:
  // agents carry the weight. A space's right-click: New tab, New agent there and Close space; a
  // machine's: New agent there.
  // In a custom view, a section's header (section) takes a dragged agent into that section, and its
  // right-click has New agent… there.
  /** @param {any} t @param {any} g @param {{ mark: any, isMachine?: boolean, menuSpace?: string | null, menuMachine?: string, section?: DropSection | null }} options */
  header(t, g, { mark, isMachine = false, menuSpace = null, menuMachine = undefined, section = null }) {
    const hasMenu = Boolean(menuSpace) || menuMachine !== undefined;
    const place = section ? { viewId: section.viewId, sectionId: section.sectionId } : null;
    const isOpen = !this.folded.has(g.id);
    return this.dropTarget(h_flex().id(`gh-${g.id}`).relative().h(24).mt(6).mx(6).px(10).gap(7).flex_none().items_center().rounded(5), t,
      { key: `gh-${g.id}`, to: null, section, foldId: section ? g.id : null })
      .text_size(ROW_TEXT).text_color(isMachine ? t.muted : t.dim).when(isMachine, (e) => e.font_semibold())
      .when(!this.drag, (e) => e.cursor_pointer().hover((s) => s.bg(t.hover)))
      .on_click((_e, cx) => this.toggleFold(g.id, cx))
      .when(hasMenu, (e) => e.on_mouse_down("right", () => openOverlay({ mod: "gh44-agents", kind: "popup", ...getMenuBox({ rows: menuSpace ? 3 : 1, lines: menuSpace ? 1 : 0 }), props: { groupMenu: { space: menuSpace, machine: menuMachine ?? null } } })))
      .when(place !== null, (e) => e.on_mouse_down("right", () => this.openSectionMenu({ g, section: /** @type {DropSection} */ (section) })))
      .child(svg(icon(isOpen ? "chevron" : "chevron-right")).size(12).flex_none().text_color(t.unknown))
      .when(Boolean(mark), (e) => e.child(mark))
      .child(div().min_w(0).truncate().child(g.title))
      .child(div().flex_none().font_family(MONO_FONT).text_size(10.5).font_normal().text_color(t.unknown).child(String(g.count)));
  }

  // A section's or Unsorted's right-click (openPlaceMenu): its agents and its subsections' for Close
  // all; New section inside it, unless it's Unsorted or at the deepest level.
  /** @param {{ g: any, section: DropSection }} params */
  openSectionMenu({ g, section }) {
    const live = new Set(readModel({ isCollapsed: false }).list.map((a) => a.address));
    const sections = agentViews().find((v) => v.id === section.viewId)?.sections ?? [];
    openPlaceMenu({
      place: { viewId: section.viewId, sectionId: section.sectionId },
      agents: getGroupAgentAddresses({ groups: [g], live }),
      newSection: getNewSectionParent({ sections, sectionId: section.sectionId, isUnsorted: section.isUnsorted }),
    });
  }

  // The view header's right-click: Close all closes every agent the view shows; New section adds one
  // at the top level.
  /** @param {{ viewId: string, groups: any[] }} params */
  openViewPlaceMenu({ viewId, groups }) {
    const live = new Set(readModel({ isCollapsed: false }).list.map((a) => a.address));
    openPlaceMenu({ place: { viewId, sectionId: null }, agents: getGroupAgentAddresses({ groups, live }), newSection: { parentId: null } });
  }

  // A custom view's section (or Unsorted): with Omnia icons, a space's square in its colour with its
  // loudest live agent's mark, as a space's header; without them, a dot in its colour.
  /** @param {any} t @param {{ g: any, model: any, color: string }} params */
  sectionMark(t, { g, model, color }) {
    if (!isCrewOn()) return div().size(8).rounded(4).flex_none().bg(color);
    /** @type {(group: any) => any[]} */
    const agentsOf = (group) => [
      ...group.rows.map((/** @type {any} */ r) => (r.kind === "lead" ? model.list.find((/** @type {any} */ x) => x.address === r.lead.address) : r.agent)).filter(Boolean),
      ...(group.groups ?? []).flatMap(agentsOf),
    ];
    const spaceState = getSpaceStates({ agents: agentsOf(g).map((a) => ({ ...a, space: g.id })) }).get(g.id) ?? "none";
    return familyIcon(t, { kind: "space", tier: "row", color, spaceState });
  }

  spaceMark(t, space) {
    // With Omnia icons, the space's square in its colour with its loudest live agent's mark (crew.js).
    if (isCrewOn()) {
      const spaceState = getSpaceStates({ agents: agents() }).get(space);
      return familyIcon(t, { kind: "space", tier: "row", color: spaceFill(space, t), spaceState });
    }
    return div().size(8).rounded(2).flex_none().bg(spaceFill(space, t));
  }

  // A worktree's mark in its branch colour: ⑂, or with Omnia icons a pod docked off the branch.
  // tier: its Omnia icon's place (a chip's inline, a header's header); size: the ⑂ without them.
  /** @param {any} t @param {{ color: string, size: number, tier: import("./crew.js").CrewTier }} params */
  worktreeMark(t, { color, size, tier }) {
    if (isCrewOn()) return familyIcon(t, { kind: "worktree", tier, color });
    return svg(chromeIcon("branch")).size(size).flex_none().text_color(color);
  }

  // An agent's right-click menu: Rename, Pin (By status only) and Close.
  /** @param {string} address */
  openAgentMenu(address) {
    // (New agent, for a lead on this computer), Rename, (Pin), Close.
    const isLead = readModel({ isCollapsed: false }).leads.some((l) => l.address === address) && isLocal(address);
    const isCustom = getCustomViewId(currentLayout()) !== null;
    const box = getMenuBox({ rows: (isLead ? 1 : 0) + (isPinnable() ? 3 : 2) + (isCustom ? 1 : 0), lines: isLead ? 2 : 1 });
    openOverlay({ mod: "gh44-agents", kind: "popup", ...box, props: { agentMenu: { address } } });
  }

  // A row's box, in its group right of the guide line, sized like a Spaces row. hasChevron: a lead with
  // something under it, its icon one TREE_STEP in, after its chevron (a nested header's layout).
  rowBox(id, hasChevron = false) {
    return h_flex().id(id).relative().h(26).my(ROW_GAP / 2).flex_none().ml(12).pl(4 + (hasChevron ? TREE_STEP : 0)).pr(10).mr(6).gap(9).items_center().rounded(6);
  }

  // The Move to section picker for an agent, in a custom view: from the palette (centered, for the
  // focused agent) or an agent's right-click (at the pointer).
  /** @param {{ address: string | null, isCentered: boolean }} params */
  openSectionPicker({ address, isCentered }) {
    const viewId = getCustomViewId(currentLayout());
    const view = agentViews().find((v) => v.id === viewId);
    if (!view) {
      notify({ title: "Pick a custom view first", body: "Move to section works in a custom view: pick one from the view menu.", level: "info" });
      return;
    }
    if (!address) {
      notify({ title: "No agent is focused", body: "Focus an agent, then Move to section.", level: "info" });
      return;
    }
    const height = SECTION_PICKER_BOX.frame + (view.sections.length + 1) * SECTION_PICKER_BOX.row;
    openOverlay({ mod: "gh44-agents", kind: isCentered ? "dialog" : "popup", width: SECTION_PICKER_BOX.width, height, props: { sectionPicker: { address, viewId: view.id } } });
  }

  openRename(address) {
    openOverlay({ mod: "gh44-agents", kind: "popup", ...RENAME_BOX, props: { renameAgent: { address } } });
  }

  // The New agent box, always centered (a dialog): from ⌘⇧N (the focused space's repo picked) or a
  // space's, machine's or lead's menu (there).
  // One is open already: it takes the keyboard instead (isNewAgentOpen).
  // trigger: what opened it, for its repo hint (a lead's menu says so itself, through lead).
  // place: a custom view's section it lands in (a view's or section's menu).
  /** @param {{ space?: string | null, machine?: string | null, where?: string, lead?: string | null, trigger?: "focused" | "spaceMenu", place?: NewAgentPlace | null }} params */
  openNewAgent({ space = null, machine = null, where = "space", lead = null, trigger = "focused", place = null }) {
    if (isNewAgentOpen({ state: shared(SHARED_KEYS.newAgentOpen), now: Date.now() })) {
      setShared(SHARED_KEYS.newAgentFocus, Date.now());
      return;
    }
    openOverlay({ mod: "gh44-agents", kind: "dialog", ...NEW_AGENT_BOX, props: { newAgent: { space, machine, where, lead, trigger, place } } });
  }

  // A row: icon with its status badge, title (and its space when out of its group). Grey = the focused
  // tab, sky + check = picked. A lead's row looks like any row but for its crown.
  row(t, r, ctx) {
    if (ctx.closed) return this.closedRow(t, r, ctx);
    const { model } = ctx;
    const isLeadRow = r.kind === "lead";
    const lead = isLeadRow ? r.lead : null;
    const a = isLeadRow ? (model.list.find((x) => x.address === lead.address) ?? null) : r.agent;
    const address = isLeadRow ? lead.address : a.address;
    const space = isLeadRow ? lead.space : a.space;
    const spaceName = spaces().find((x) => x.id === space)?.name ?? a?.space_name ?? "";
    const name = isLeadRow ? lead.name : model.words(a);
    // A lead folds what is under it: its sub-agents and the agents it follows here. Folded, it says
    // how many it hides. Status shows only on the icon, never at the row's end.
    const foldKey = `fold:${address}`;
    const subs = isLeadRow ? model.tree(address) : [];
    const isFoldable = isLeadRow && (r.children.length > 0 || subs.length > 0);
    const isFolded = isFoldable && this.folded.has(foldKey);
    const isLoud = a?.status === "blocked" || a?.status === "done";
    const hidden = isLeadRow ? r.children : [];
    const hiddenCount = hidden.length + subs.length;
    const box = this.rowBox(`row-${address}`, isFoldable)
      .when(Boolean(a?.focused), (e) => e.bg(t.selected))
      .when(!this.drag, (e) => e.cursor_pointer().hover((s) => s.bg(t.hover)))
      .when(this.drag?.address === address, (e) => e.opacity(DRAGGED_OPACITY))
      .on_mouse_down("left", this.dragSource(address));
    const el = box
      .when(Boolean(a), (e) => e
        .on_click(() => run("pane.focus", { pane: a.pane }))
        .on_mouse_down("right", () => this.openAgentMenu(address)))
      .when(isFoldable, (e) => e.child(this.foldChevron(t, { address, foldKey, isFolded })))
      .child(this.agentBadge(t, a, { isLead: isLeadRow }))
      .child(h_flex().flex_1().min_w(0).items_center()
        // Loud only when it waits on me (needs you, done): bright and bold. Working and idle stay calm.
        .child(div().id(`title-${address}`).flex_initial().min_w(0).truncate().text_size(ROW_TEXT)
          .text_color(isLoud || a?.focused ? t.foreground : t.muted).when(isLoud, (e) => e.font_semibold())
          .child(name))
        .when(isFolded, (e) => e.child(div().flex_none().ml(6).font_family(MONO_FONT).text_size(10.5).text_color(t.unknown).child(String(hiddenCount))))
        .when(!isLeadRow && Boolean(r.lead), (e) => e.child(h_flex().flex_shrink(100).min_w(10).ml(6).gap(4).items_center().text_size(ROW_LABEL_TEXT).text_color(t.unknown)
          .child(svg(icon("crown")).size(10).flex_none().text_color(crownColor(t)))
          .child(div().min_w(0).truncate().child(r.lead?.name ?? "")))))
      // Its space's chip sits at the right when the row is out of its space's group.
      .when(r.isCross, (e) => e.child(this.spaceTag(t, space, spaceName, !isLoud && !a?.focused)))
      .when(this.settle?.address === address, (e) => e.child(this.settleMark(t, address)));
    return el;
  }

  // A lead row's chevron, where a nested header's sits, left of its icon: folds what is under it.
  /** @param {any} t @param {{ address: string, foldKey: string, isFolded: boolean }} params */
  foldChevron(t, { address, foldKey, isFolded }) {
    return div().id(`fold-${address}`).absolute().left(FOLD_CHEVRON_LEFT).top(5).size(16).flex().items_center().justify_center().rounded(4)
      .text_color(t.unknown).hover((s) => s.text_color(t.foreground)).tooltip(isFolded ? "Show its agents" : "Fold its agents")
      .on_mouse_down("left", stop)
      .on_click((_e, cx) => { cx.stop_propagation(); this.toggleFold(foldKey, cx); })
      .child(svg(icon(isFolded ? "chevron-right" : "chevron")).size(12));
  }

  // A row with its sub-agents under it; under a lead (By space, By machine), its agents too. A lead's
  // row and everything under it is one drop target.
  // In a custom view, a lead takes no drops (it shows flat); a section's rows are its slots.
  rowTree(t, r, ctx) {
    const section = /** @type {DropSection | null} */ (ctx.section ?? null);
    if (section) {
      const address = r.kind === "lead" ? r.lead.address : r.agent.address;
      const index = section.rows.findIndex((x) => x.address === address);
      return [this.slotTarget(v_flex().id(`sr-${address}`).relative().flex_none().children(this.rowTreeEls(t, r, ctx)), t, { section, index, address })];
    }
    if (r.kind !== "lead" || ctx.isCustom) return this.rowTreeEls(t, r, ctx);
    const address = r.lead.address;
    return [this.dropTarget(v_flex().id(`lr-${address}`).relative().flex_none().children(this.rowTreeEls(t, r, ctx)), t,
      { key: `lr-${address}`, to: address, foldId: `fold:${address}`, inset: { top: -1, bottom: -1, x: 8 } })];
  }

  rowTreeEls(t, r, ctx) {
    const isFolded = r.kind === "lead" && this.folded.has(`fold:${r.lead.address}`);
    const color = spaceFill(r.kind === "lead" ? r.lead.space : r.agent.space, t);
    // Where the row's icon starts: a lead with a chevron has it one step in, so what is under it goes one more.
    const hasChevron = this.hasFoldChevron(r, ctx);
    const inset = ROW_INSET + (hasChevron ? TREE_STEP : 0);
    const built = [this.row(t, r, ctx), ...(isFolded ? [] : this.subRows(t, r.kind === "lead" ? r.lead.address : r.agent.address, ctx, { color, inset }))];
    if (r.kind === "lead" && r.children.length && !isFolded) {
      built.push(this.kids(r.children.map((c) => this.node(this.rowTree(t, c, ctx), ROW_MID, ROW_INSET)), { color, indent: TREE_STEP + (hasChevron ? TREE_STEP : 0) }));
    }
    return built;
  }

  // A group's rows: plain rows' icons in one column, a lead with a chevron laid out as a nested header.
  groupRows(t, rows, ctx) {
    return rows.map((r) => this.node(this.rowTree(t, r, ctx), ROW_MID, ROW_INSET));
  }

  // A lead row shows its fold chevron when something is under it (row and closedRow's isFoldable).
  /** @param {any} r @param {any} ctx */
  hasFoldChevron(r, ctx) {
    return r.kind === "lead" && (r.children.length > 0 || (!ctx.closed && ctx.model.tree(r.lead.address).length > 0));
  }

  // The sub-agents an agent or a lead started (readModel leaves them out of the list for this).
  // A sub-agent on its own branch (a worktree) shows it; one on its lead's branch shows none. The
  // other branches under one lead take colours in order, so siblings never share one.
  // color: its parent's, for the tree lines; inset: where its parent's icon (or a header's chevron) starts.
  /** @param {any} t @param {string} address @param {any} ctx @param {{ color: string, inset?: number }} lines */
  subRows(t, address, ctx, { color, inset = ROW_INSET }) {
    const branchOf = (/** @type {string} */ terminal) => panes().find((p) => p.terminal === terminal)?.branch ?? null;
    const own = branchOf(address);
    const tree = ctx.model.tree(address).map((s) => ({ s, branch: branchOf(s.t.address) }));
    const others = [...new Set(tree.map((x) => x.branch).filter((b) => b && b !== own))];
    return tree.map(({ s, branch }) => this.subRow(t, {
      s, shown: ctx.shown, model: ctx.model, isCustom: Boolean(ctx.isCustom), color, inset,
      worktree: branch && branch !== own ? { branch, tone: t[BRANCH_TONES[others.indexOf(branch) % BRANCH_TONES.length]] ?? t.dim } : null,
    }));
  }

  // By lead: the lead is the group header. A click opens its terminal; its chevron folds it.
  leadHeader(t, g, ctx) {
    if (ctx.closed) return this.closedLeadHeader(t, g, ctx);
    const lead = g.lead;
    const a = ctx.model.list.find((x) => x.address === lead.address) ?? null;
    const isOpen = !this.folded.has(g.id);
    const spaceName = spaces().find((x) => x.id === lead.space)?.name ?? "";
    return h_flex().id(`lh-${lead.address}`).relative().h(28).mt(6).mx(6).px(10).gap(7).flex_none().items_center().rounded(5)
      .on_mouse_down("left", this.dragSource(lead.address))
      .when(this.drag?.address === lead.address, (e) => e.opacity(DRAGGED_OPACITY))
      .text_size(ROW_TEXT).text_color(a?.focused ? t.foreground : t.muted).when(Boolean(a?.focused), (e) => e.bg(t.selected))
      .when(!this.drag, (e) => e.cursor_pointer().hover((s) => s.bg(t.hover)))
      .when(Boolean(a), (e) => e.on_click(() => run("pane.focus", { pane: a.pane }))
        .on_mouse_down("right", () => this.openAgentMenu(lead.address)))
      .child(div().id(`lh-fold-${lead.address}`).flex_none().rounded(4).text_color(t.unknown).hover((s) => s.text_color(t.foreground))
        .on_mouse_down("left", stop)
        .on_click((_e, cx) => { cx.stop_propagation(); this.toggleFold(g.id, cx); })
        .child(svg(icon(isOpen ? "chevron" : "chevron-right")).size(12)))
      .child(this.agentBadge(t, a, { isLead: true }))
      // With Omnia icons the name shrinks first, so the space tag stays whole in a narrow sidebar.
      .child(div().id(`lh-name-${lead.address}`).when(isCrewOn(), (e) => e.flex_initial().min_w(0)).when(!isCrewOn(), (e) => e.flex_none()).max_w(140).truncate()
        .child(lead.name))
      .child(div().flex_none().font_family(MONO_FONT).text_size(10.5).text_color(t.unknown).child(String(g.count)))
      .child(div().flex_1())
      .child(this.spaceTag(t, lead.space, spaceName))
      .when(this.settle?.address === lead.address, (e) => e.child(this.settleMark(t, lead.address)));
  }

  // A top-level group in one block, so the list can scroll to it and a lead's whole group (its
  // header and everything under it) is one drop target.
  groupBlock(t, g, ctx) {
    const el = v_flex().id(`grp-${g.id}`).relative().flex_none()
      .on_size_change((size) => { this.groupHeights.set(g.id, size.height / zoom()); })
      .children(this.groupTree(t, g, ctx));
    if (g.kind !== "lead") return el;
    return this.dropTarget(el, t, { key: `lg-${g.lead.address}`, to: g.lead.address, foldId: g.id, inset: { top: 3, bottom: -2, x: 3 } });
  }

  // A group and what is under it, as the view draws it.
  groupTree(t, g, ctx) {
    const isOpen = !this.folded.has(g.id);
    const color = g.space ? spaceFill(g.space, t) : t.unknown;
    const rows = () => this.groupRows(t, g.rows, ctx);
    switch (g.kind) {
      case "lead": {
        const head = this.leadHeader(t, g, ctx);
        if (!isOpen) return [head];
        const sub = this.subRows(t, g.lead.address, ctx, { color });
        // A lead started as one, with nobody under it yet: say so, and that a drag adds one.
        const empty = g.rows.length || sub.length || ctx.closed ? [] : [div().pl(TREE_STEP + ROW_INSET + 2).pt(2).pb(4).text_size(11).text_color(t.unknown).child("No agents yet · drag one here")];
        return [head, ...sub, ...empty,
          ...(g.rows.length ? [this.kids(rows(), { color })] : [])];
      }
      case "machine": {
        const kind = g.machine ? "remote" : "machine";
        // A remote's link light pulses while it answers: it lists agents only then.
        const mark = isCrewOn() ? familyIcon(t, { kind, tier: "row", isActive: g.groups.length > 0 }) : svg(icon(g.machine ? "server" : "laptop")).size(12).flex_none();
        return [this.header(t, g, { mark, isMachine: true, menuMachine: g.machine ?? "" }), ...(isOpen ? [this.kids(g.groups.map((/** @type {any} */ inner) => this.node(this.groupTree(t, inner, ctx), HEADER_MID, ROW_INSET)), { color: t.unknown })] : [])];
      }
      case "space": {
        // A worktree nests under its main space, on that space's guide, with a branch in its own colour.
        const mark = g.isWorktree ? this.worktreeMark(t, { color, size: 12, tier: "row" }) : this.spaceMark(t, g.space);
        const inner = () => [...rows(), ...g.groups.map((w) => this.node(this.groupTree(t, w, ctx), HEADER_MID, ROW_INSET))];
        return [this.header(t, g, { mark, menuSpace: g.space }), ...(isOpen ? [this.kids(inner(), { color })] : [])];
      }
      case "leads":
        return [this.header(t, g, { mark: isCrewOn() ? familyIcon(t, { kind: "leads", tier: "row" }) : svg(icon("crown")).size(12).flex_none().text_color(crownColor(t)) }), ...(isOpen ? [this.kids(rows(), { color })] : [])];
      case "status": {
        const mark = ctx.closed ? svg(icon("clock")).size(12).flex_none().text_color(t.unknown) : this.status(t, { status: g.status });
        return [this.header(t, g, { mark }), ...(isOpen ? [this.kids(rows(), { color })] : [])];
      }
      case "noLead":
        return [this.header(t, g, { mark: isCrewOn() ? familyIcon(t, { kind: "nolead", tier: "row" }) : svg(icon("agent")).size(12).flex_none().text_color(t.unknown)}), ...(isOpen ? [this.kids(rows(), { color })] : [])];
      case "pinned":
        return [this.header(t, g, { mark: null }), ...(isOpen ? [this.kids(rows(), { color })] : [])];
      case "section": {
        const fill = t[g.color] ?? t.unknown;
        const section = this.dropSections.get(g.id) ?? null;
        // Its own agents, then its subsections.
        const inner = () => [...this.groupRows(t, g.rows, { ...ctx, section }), ...g.groups.map((/** @type {any} */ sub) => this.node(this.groupTree(t, sub, ctx), HEADER_MID, ROW_INSET))];
        return [this.header(t, g, { mark: this.sectionMark(t, { g, model: ctx.model, color: fill }), section }), ...(isOpen ? [this.kids(inner(), { color: fill })] : [])];
      }
      case "unsorted":
        return [this.header(t, g, { mark: isCrewOn() ? this.sectionMark(t, { g, model: ctx.model, color: t.unknown }) : null, section: this.dropSections.get(g.id) ?? null }), ...(isOpen ? [this.kids(rows(), { color })] : [])];
      default: {
        /** @type {never} */
        const unknownKind = g.kind;
        return unknownKind;
      }
    }
  }

  // isCustom: in a custom view a lead takes no drops; its section slot (around it) does.
  // Its tree lines on the tree grid: one TREE_STEP per level, a rounded elbow in its parent's colour.
  /** @param {any} t @param {{ s: any, shown: string | undefined, model: any, worktree?: { branch: string, tone: string } | null, isCustom?: boolean, color: string, inset: number }} params */
  subRow(t, { s, shown, model, worktree = null, isCustom = false, color, inset }) {
    const line = mixHex(color, theme().chrome, LINE_MIX);
    const k = s.t;
    const st = kidStatus(k, model.listed);
    const on = k.address === shown;
    const isLead = model.leads.some((/** @type {any} */ l) => l.address === k.address);
    const el = h_flex()
      .id(`sub-${k.address}`)
      .ml(12)
      .pl(inset + ELBOW_GAP - 12)
      .pr(10)
      .mr(6)
      .rounded(6)
      .h(26)
      .my(ROW_GAP / 2)
      .flex_none()
      .items_center()
      .text_size(ROW_TEXT)
      .relative()
      .when(on, (el) => el.bg(t.selected))
      .when(!this.drag, (e) => e.hover((x) => x.bg(t.hover)))
      .when(this.drag?.address === k.address, (e) => e.opacity(DRAGGED_OPACITY))
      .when(this.settle?.address === k.address, (e) => e.child(this.settleMark(t, k.address)))
      .on_mouse_down("left", this.dragSource(k.address));
    return (isLead && !isCustom ? this.dropTarget(el, t, { key: `sub-${k.address}`, to: k.address, inset: { top: -1, bottom: -1, x: -2 } }) : el)
      .on_click(() => (model.listed.has(k.address) ? run("pane.focus", { terminal: k.address }) : run("terminal.peek", { terminal: k.address })))
      // A column per level: an ancestor's a full step (its line runs on, or nothing); the last one's holds
      // the elbow, then ELBOW_GAP to the icon.
      .children(s.lines.map((l, i) => div().relative().self_stretch().flex_none().w(i === s.lines.length - 1 ? TREE_STEP - ELBOW_GAP : TREE_STEP)
        .when(l === "│" || l === "├", (el) => el.child(div().absolute().left(0).top(-ROW_GAP / 2).bottom(-ROW_GAP / 2).w(LINE_W).bg(line)))
        .when(l === "└" || l === "├", (el) => el.child(div().absolute().left(0).top(-ROW_GAP / 2).w(TREE_STEP - 2 * ELBOW_GAP).h(ROW_MID - ROW_GAP / 2)
          .border_l(LINE_W).border_b(LINE_W).border_color(line).rounded_bl(ELBOW_RADIUS)))))
      .child(h_flex().mr(9).flex_none().justify_center().child(this.agentBadge(t, { program: k.program, status: st }, { isChild: true })))
      .child(div().flex_1().truncate().text_color(on ? t.foreground : t.muted).child(getDisplayName({ labels: k.labels, fallback: k.name || k.template || k.program?.name || k.address })))
      .when(Boolean(worktree), (el) => el.child(this.branchTag(t, worktree?.branch ?? "", worktree?.tone ?? t.dim)));
  }

  // ── The Edit view sheet ──
  // Every edit goes straight to shared(AGENT_VIEWS_STORE), so the list follows as you type; Done
  // or Esc closes. Label work (a deleted section's or view's agents) goes to the list via request().

  // deleteSectionId: opened from a section's Delete section…: the footer asks about it at once.
  /** @param {{ viewId: string, focusSectionId: string | null, deleteSectionId?: string | null }} params @param {import("gpui-kit").Context} cx */
  initViewSheet({ viewId, focusSectionId, deleteSectionId = null }, cx) {
    cx.bind_keys(VIEW_SHEET_KEYS);
    const view = agentViews().find((v) => v.id === viewId);
    /** The field with the keyboard: "view" (its name), a section's id, or null. @type {string | null} */
    this.sheetFocus = null;
    /** The section whose colors show. @type {string | null} */
    this.colorOpen = null;
    this.viewNameInput = this.sheetInput({ field: "view", placeholder: "View name", value: view?.name ?? "",
      onChange: (name) => saveAgentViews((views) => renameView({ views, viewId, name })) });
    /** @type {Map<string, import("gpui-base").InputState>} */
    this.sectionInputs = new Map((view?.sections ?? []).map((s) => [s.id, this.sectionInput({ sectionId: s.id, name: s.name })]));
    // Each section's color, add subsection and delete buttons, for Tab.
    /** @type {Map<string, SectionStops>} */
    this.sectionStops = new Map((view?.sections ?? []).map((s) => [s.id, this.newSectionStops(cx)]));
    this.sheetStops = { add: cx.focus_handle(), deleteView: cx.focus_handle(), done: cx.focus_handle(), cancelDelete: cx.focus_handle(), confirmDelete: cx.focus_handle() };
    // Delete view asks first: the footer turns into its question, Cancel focused.
    this.isConfirmingDelete = false;
    // So does deleting a section with subsections: the section that asks.
    /** @type {string | null} */
    this.deletingSectionId = null;
    // A grip's press, a drag once past DRAG_THRESHOLD: the section, where the pointer started (window
    // px) and how far it moved (px at zoom 1). Each row's height, for where it lands.
    /** @type {{ sectionId: string, startX: number, startY: number, dx: number, dy: number, isMoving: boolean } | null} */
    this.sectionDrag = null;
    /** @type {Map<string, number>} */
    this.sectionHeights = new Map();
    const focusInput = focusSectionId ? this.sectionInputs.get(focusSectionId) : null;
    if (focusInput) focusInput.focus();
    else this.viewNameInput.focus();
    if (deleteSectionId && view?.sections.some((s) => s.id === deleteSectionId)) {
      this.deletingSectionId = deleteSectionId;
      this.sheetStops.cancelDelete.focus();
    }
  }

  /** @param {import("gpui-kit").Context} cx @returns {SectionStops} */
  newSectionStops(cx) {
    return { color: cx.focus_handle(), addChild: cx.focus_handle(), remove: cx.focus_handle() };
  }

  /** @param {{ field: string, placeholder: string, value: string, onChange: (value: string) => void }} params */
  sheetInput({ field, placeholder, value, onChange }) {
    const input = InputState.new({ placeholder, value });
    input.on("change", (_e, cx) => { onChange(input.value()); cx.notify(); });
    input.on("focus", (_e, cx) => { this.sheetFocus = field; cx.notify(); });
    input.on("blur", (_e, cx) => { if (this.sheetFocus === field) this.sheetFocus = null; cx.notify(); });
    return input;
  }

  /** @param {{ sectionId: string, name: string }} params */
  sectionInput({ sectionId, name }) {
    const { viewId } = props().viewSheet;
    return this.sheetInput({ field: sectionId, placeholder: "Section name", value: name,
      onChange: (value) => saveAgentViews((views) => updateSection({ views, viewId, sectionId, change: { name: value } })) });
  }

  // A new section, last at the top level or (parentId) last in that section.
  /** @param {import("gpui-kit").Context} cx @param {string | null} [parentId] */
  handleAddSection(cx, parentId = null) {
    const { viewId } = props().viewSheet;
    const sectionId = newViewPartId("s");
    saveAgentViews((views) => addSection({ views, viewId, sectionId, parentId }));
    if (!this.sheetSections().some((s) => s.id === sectionId)) return;
    const input = this.sectionInput({ sectionId, name: "" });
    this.sectionInputs.set(sectionId, input);
    this.sectionStops.set(sectionId, this.newSectionStops(cx));
    input.focus();
  }

  // The sheet's view's sections, as saved now.
  sheetSections() {
    const { viewId } = props().viewSheet;
    return agentViews().find((v) => v.id === viewId)?.sections ?? [];
  }

  // A section without subsections goes at once; one with them asks first (the footer's question).
  /** @param {string} sectionId */
  handleDeleteSection(sectionId) {
    if (getSectionSubtreeIds({ sections: this.sheetSections(), sectionId }).length === 1) {
      this.deleteSectionNow(sectionId);
      return;
    }
    this.isConfirmingDelete = false;
    this.deletingSectionId = sectionId;
    this.sheetStops.cancelDelete.focus();
  }

  // The section and its subsections go; their agents go to Unsorted: the list takes their section and rank labels off.
  /** @param {string} sectionId */
  deleteSectionNow(sectionId) {
    const { viewId } = props().viewSheet;
    const sectionIds = getSectionSubtreeIds({ sections: this.sheetSections(), sectionId });
    const wasFocused = this.sectionStops.get(sectionId)?.remove.is_focused() || this.deletingSectionId === sectionId;
    saveAgentViews((views) => deleteSection({ views, viewId, sectionId }));
    request({ kind: "clearSectionLabels", viewId, sectionIds });
    for (const id of sectionIds) {
      this.sectionInputs.get(id)?.release();
      this.sectionInputs.delete(id);
      this.sectionStops.delete(id);
    }
    this.deletingSectionId = null;
    if (wasFocused) this.sheetStops.add.focus();
  }

  // The section with the keyboard: its name, its color, add subsection or delete button.
  focusedSectionId() {
    if (this.sheetFocus && this.sectionInputs.has(this.sheetFocus)) return this.sheetFocus;
    return [...this.sectionStops].find(([, h]) => h.color.is_focused() || h.addChild.is_focused() || h.remove.is_focused())?.[0] ?? null;
  }

  // Delete view's first press: ask, with Cancel focused so ↵ never deletes by accident.
  handleDeleteView() {
    this.isConfirmingDelete = true;
    this.sheetStops.cancelDelete.focus();
  }

  handleCancelDelete() {
    const sectionId = this.deletingSectionId;
    this.isConfirmingDelete = false;
    this.deletingSectionId = null;
    const stops = sectionId ? this.sectionStops.get(sectionId) : null;
    (stops ? stops.remove : this.sheetStops.deleteView).focus();
  }

  // How many subsections and live agents a section's delete takes with it, for its question.
  /** @param {string} sectionId */
  sectionDeleteCounts(sectionId) {
    const { viewId } = props().viewSheet;
    const sectionIds = getSectionSubtreeIds({ sections: this.sheetSections(), sectionId });
    const live = terminals().filter((k) => (k.state ?? "live") === "live");
    return { subsectionCount: sectionIds.length - 1, agentCount: getClearSectionLabels({ terminals: toLabeledTerminals(live), viewId, sectionIds }).length };
  }

  // The view, its agents' labels, and the list falls back to By status.
  handleConfirmDelete() {
    removeView(props().viewSheet.viewId);
    closeOverlay(props().overlay);
  }

  // How many live agents the view places, for the delete question.
  /** @param {string} viewId */
  viewAgentCount(viewId) {
    const live = terminals().filter((k) => (k.state ?? "live") === "live");
    return getClearSectionLabels({ terminals: toLabeledTerminals(live), viewId, sectionIds: null }).length;
  }

  // ⌥↑ / ⌥↓: the focused section one place up or down among its siblings.
  /** @param {number} step */
  handleMoveSection(step) {
    const { viewId } = props().viewSheet;
    const sections = this.sheetSections();
    const section = sections.find((s) => s.id === this.focusedSectionId());
    if (!section) return;
    const index = sections.filter((s) => s.parentId === section.parentId).indexOf(section);
    saveAgentViews((views) => moveSection({ views, viewId, sectionId: section.id, to: index + step }));
  }

  // ⌘] / ⌘[: the focused section into the sibling above it, or out a level.
  /** @param {-1 | 1} step */
  handleIndentSection(step) {
    const { viewId } = props().viewSheet;
    const sectionId = this.focusedSectionId();
    if (!sectionId) return;
    saveAgentViews((views) => indentSection({ views, viewId, sectionId, step }));
    // At the deepest level its add subsection button goes: the keyboard moves to its delete.
    const stops = this.sectionStops.get(sectionId);
    if (stops?.addChild.is_focused() && !canAddSubsection({ sections: this.sheetSections(), sectionId })) stops.remove.focus();
  }

  // The sheet's Tab order: the view name, each section's color, name, add subsection and delete
  // (as the outline shows them), Add section, Done, Delete view (last, so ↵ right after Add
  // section never lands on it).
  /** @param {{ sections: import("./views.js").AgentSection[], isBack: boolean }} params */
  moveSheetFocus({ sections, isBack }) {
    /** @param {import("gpui-kit").FocusHandle} h */
    const of = (h) => ({ focus: () => h.focus(), isFocused: () => h.is_focused() });
    /** @param {string} field @param {import("gpui-base").InputState} input */
    const ofInput = (field, input) => ({ focus: () => input.focus(), isFocused: () => this.sheetFocus === field });
    if (this.isConfirmingDelete || this.deletingSectionId) {
      const confirm = [of(this.sheetStops.cancelDelete), of(this.sheetStops.confirmDelete)];
      const next = getTabStep({ index: confirm.findIndex((x) => x.isFocused()), isBack, count: confirm.length });
      confirm[next]?.focus();
      return;
    }
    const stops = [
      ofInput("view", this.viewNameInput),
      ...getSectionOutline(sections).flatMap(({ section: s }) => {
        const input = this.sectionInputs.get(s.id);
        const stops = this.sectionStops.get(s.id);
        const canAdd = canAddSubsection({ sections, sectionId: s.id });
        return [...(stops ? [of(stops.color)] : []), ...(input ? [ofInput(s.id, input)] : []),
          ...(stops && canAdd ? [of(stops.addChild)] : []), ...(stops ? [of(stops.remove)] : [])];
      }),
      of(this.sheetStops.add), of(this.sheetStops.done), of(this.sheetStops.deleteView),
    ];
    const next = getTabStep({ index: stops.findIndex((x) => x.isFocused()), isBack, count: stops.length });
    stops[next]?.focus();
  }

  // A button in the sheet's Tab order: ↵ or Space presses it.
  /** @param {any} t @param {{ id: string, handle: import("gpui-kit").FocusHandle, onPress: (cx: import("gpui-kit").Context) => void }} params */
  sheetButton(t, { id, handle, onPress }) {
    return this.sheetStop(div().id(id).h(24).px(9).flex().items_center().gap(6).rounded(6).text_size(12).cursor_pointer(), t, { handle, onPress })
      .on_click((_e, cx) => { onPress(cx); cx.notify(); });
  }

  // An element in the sheet's Tab order: a ring while focused; ↵ or Space presses it.
  /**
   * @template T
   * @param {T} el @param {any} t @param {{ handle: import("gpui-kit").FocusHandle, onPress: (cx: import("gpui-kit").Context) => void }} params
   * @returns {T}
   */
  sheetStop(el, t, { handle, onPress }) {
    return /** @type {any} */ (el).track_focus(handle).border(1).border_color(handle.is_focused() ? t.accent : NO_RING)
      .on_key_down((/** @type {import("gpui-kit").KeyEvent} */ e, /** @type {import("gpui-kit").Context} */ cx) => {
        if (e.key !== "enter" && e.key !== "space") return;
        cx.stop_propagation();
        onPress(cx);
        cx.notify();
      });
  }

  // Where the dragged section would land (its outline slot, depth and new parent), or null when no
  // drag moves it or there's no room there.
  /** @param {import("./views.js").SectionLine[]} outline */
  sectionDrop(outline) {
    const drag = this.sectionDrag;
    const from = drag ? outline.findIndex((l) => l.section.id === drag.sectionId) : -1;
    if (!drag?.isMoving || from < 0) return null;
    const heights = outline.map((l) => this.sectionHeights.get(l.section.id) ?? 0);
    return getSectionTreeDrop({ outline, heights, gap: SECTION_ROW_GAP, from, dy: drag.dy, dx: drag.dx, indent: SHEET_SECTION_INDENT });
  }

  // A grip drag's pointer moves: a drag once past DRAG_THRESHOLD; the button up elsewhere ends it.
  /** @param {any} e @param {import("gpui-kit").Context} cx */
  handleSectionDragMove(e, cx) {
    const drag = this.sectionDrag;
    if (!drag) return;
    if (e.pressed_button !== "left") { this.sectionDrag = null; cx.notify(); return; }
    const z = zoom();
    drag.dx = (e.position.x - drag.startX) / z;
    drag.dy = (e.position.y - drag.startY) / z;
    if (!drag.isMoving && Math.abs(drag.dy) < DRAG_THRESHOLD && Math.abs(drag.dx) < DRAG_THRESHOLD) return;
    drag.isMoving = true;
    cx.notify();
  }

  // The grip let go: the section (with its subsections) moves where its drop line showed.
  /** @param {{ outline: import("./views.js").SectionLine[], cx: import("gpui-kit").Context }} params */
  handleSectionDrop({ outline, cx }) {
    if (!this.sectionDrag) return;
    const drop = this.sectionDrop(outline);
    const { sectionId } = this.sectionDrag;
    this.sectionDrag = null;
    const { viewId } = props().viewSheet;
    if (drop?.isMoved) saveAgentViews((views) => nestSection({ views, viewId, sectionId, parentId: drop.parentId, to: drop.to }));
    cx.notify();
  }

  // A section's row, indented by its depth: its grip (drag it to move the section with its
  // subsections; sideways to nest it), its color (a click or ↵ shows the colors to pick; ← / →
  // step through them), its name, add subsection (while there's room for one), delete. drop: the
  // drag's landing, for the drop line above or below it at its depth. dragged: the rows that move.
  /**
   * @param {any} t
   * @param {{ line: import("./views.js").SectionLine, index: number, count: number, drop: { slot: number, depth: number, isMoved: boolean } | null, dragged: Set<string>, sections: import("./views.js").AgentSection[] }} params
   */
  sectionRow(t, { line: { section, depth }, index, count, drop, dragged, sections }) {
    const input = this.sectionInputs.get(section.id);
    const isFocused = this.sheetFocus === section.id;
    const isColorOpen = this.colorOpen === section.id;
    const isGrabbed = this.sectionDrag?.isMoving && this.sectionDrag.sectionId === section.id;
    const isDragged = dragged.has(section.id);
    const isMoved = Boolean(drop?.isMoved);
    const canAdd = canAddSubsection({ sections, sectionId: section.id });
    const { viewId } = props().viewSheet;
    const stops = this.sectionStops.get(section.id);
    /** @param {string} color */
    const recolor = (color) => saveAgentViews((views) => updateSection({ views, viewId, sectionId: section.id, change: { color } }));
    const toggleColors = () => { this.colorOpen = isColorOpen ? null : section.id; };
    /** @param {any} el */
    const colorStop = (el) => (stops ? this.sheetStop(el, t, { handle: stops.color, onPress: toggleColors })
      .on_key_down((/** @type {import("gpui-kit").KeyEvent} */ e, /** @type {import("gpui-kit").Context} */ cx) => {
        if (e.key !== "left" && e.key !== "right") return;
        cx.stop_propagation();
        recolor(getSectionColorStep({ color: section.color, step: e.key === "left" ? -1 : 1 }));
        cx.notify();
      }) : el);
    /** @param {any} el */
    const removeStop = (el) => (stops ? this.sheetStop(el, t, { handle: stops.remove, onPress: () => this.handleDeleteSection(section.id) }) : el);
    /** @param {any} el */
    const addChildStop = (el) => (stops ? this.sheetStop(el, t, { handle: stops.addChild, onPress: (cx) => this.handleAddSection(cx, section.id) }) : el);
    // The drop line starts at the depth the section would land at (the row's box isn't indented, its row is).
    const lineLeft = (drop?.depth ?? depth) * SHEET_SECTION_INDENT;
    const line = (/** @type {"top" | "bottom"} */ edge) => div().absolute().left(lineLeft).right(0).h(2).rounded(1).bg(t.accent)
      .when(edge === "top", (el) => el.top(-SECTION_ROW_GAP / 2 - 1))
      .when(edge === "bottom", (el) => el.bottom(-SECTION_ROW_GAP / 2 - 1));
    const row = h_flex().id(`sheet-section-${section.id}`).h(28).gap(6).items_center()
      .child(div().id(`sheet-grip-${section.id}`).w(12).h_full().flex_none().flex().items_center().justify_center()
        .text_size(12).text_color(isGrabbed ? t.accent : t.unknown).cursor_grab().tooltip("Drag to move · sideways to nest")
        .on_mouse_down("left", (e, cx) => {
          this.sectionDrag = { sectionId: section.id, startX: e.position.x, startY: e.position.y, dx: 0, dy: 0, isMoving: false };
          cx.stop_propagation();
        })
        .child("⠿"))
      .child(colorStop(div().id(`sheet-color-${section.id}`).size(18).flex_none().flex().items_center().justify_center().rounded(5)
        .cursor_pointer().hover((st) => st.bg(t.hover)).tooltip("Color · ← → to change")
        .on_click((_e, cx) => { toggleColors(); cx.notify(); })
        .child(div().size(10).rounded(5).bg(t[section.color] ?? t.unknown))))
      .child(h_flex().flex_1().min_w(0).h(26).px(8).items_center().rounded(6).border(1).border_color(isFocused ? t.accent : t.border).bg(t.background)
        .on_mouse_down("left", stop)
        .when(Boolean(input), (el) => el.child(Input.new(input).flex_1().text_size(12.5).text_color(t.foreground))))
      .when(canAdd, (el) => el.child(addChildStop(div().id(`sheet-add-child-${section.id}`).role("button").accessibility_label("Add subsection").tooltip("Add subsection")
        .size(22).flex_none().flex().items_center().justify_center().rounded(5).text_color(t.dim).cursor_pointer()
        .hover((st) => st.bg(t.hover).text_color(t.foreground))
        .on_click((_e, cx) => { this.handleAddSection(cx, section.id); cx.notify(); })
        .child(svg(icon("plus")).size(13)))))
      // Room for the missing add subsection button, so the delete buttons line up.
      .when(!canAdd, (el) => el.child(div().size(22).flex_none()))
      .child(removeStop(div().id(`sheet-delete-${section.id}`).role("button").accessibility_label("Delete section").tooltip("Delete section")
        .size(22).flex_none().flex().items_center().justify_center().rounded(5).text_color(t.dim).cursor_pointer()
        .hover((st) => st.bg(t.hover).text_color(t.foreground))
        .on_click((_e, cx) => { this.handleDeleteSection(section.id); cx.notify(); })
        .child(svg(icon("x")).size(13))));
    const colors = () => h_flex().pl(18 + depth * SHEET_SECTION_INDENT).gap(6).items_center()
      .children(SECTION_COLORS.map((color) => div().id(`sheet-pick-${section.id}-${color}`).size(18).flex().items_center().justify_center().rounded(5)
        .border(1).border_color(color === section.color ? t.accent : NO_RING).cursor_pointer().hover((st) => st.bg(t.hover))
        .on_click((_e, cx) => {
          recolor(color);
          this.colorOpen = null;
          cx.notify();
        })
        .child(div().size(10).rounded(5).bg(t[color]))));
    return v_flex().id(`sheet-row-${section.id}`).relative().gap(4)
      .on_size_change((size) => { this.sectionHeights.set(section.id, size.height / zoom()); })
      .when(isDragged, (el) => el.opacity(DRAGGED_OPACITY))
      .child(row.pl(depth * SHEET_SECTION_INDENT))
      .when(isColorOpen, (el) => el.child(colors()))
      .when(isMoved && drop.slot === index, (el) => el.child(line("top")))
      .when(isMoved && drop.slot === count && index === count - 1, (el) => el.child(line("bottom")));
  }

  /** @param {any} t */
  renderViewSheet(t) {
    const { viewId } = props().viewSheet;
    const view = agentViews().find((v) => v.id === viewId);
    if (!view) return div();
    /** @param {boolean} isBack @param {import("gpui-kit").Context} cx */
    const handleTab = (isBack, cx) => { this.moveSheetFocus({ sections: view.sections, isBack }); cx.notify(); };
    /** @param {number} step @param {import("gpui-kit").Context} cx */
    const handleMove = (step, cx) => { this.handleMoveSection(step); cx.notify(); };
    /** @param {-1 | 1} step @param {import("gpui-kit").Context} cx */
    const handleIndent = (step, cx) => { this.handleIndentSection(step); cx.notify(); };
    const outline = getSectionOutline(view.sections);
    const drop = this.sectionDrop(outline);
    const drag = this.sectionDrag;
    const dragged = new Set(drag?.isMoving ? getSectionSubtreeIds({ sections: view.sections, sectionId: drag.sectionId }) : []);
    return v_flex().id("view-sheet").w_full().p(16).gap(12).bg(t.popover).text_size(12.5)
      .key_context(VIEW_SHEET_CONTEXT)
      .on_window_mouse_move((e, cx) => this.handleSectionDragMove(e, cx))
      .on_window_mouse_up("left", (_e, cx) => this.handleSectionDrop({ outline, cx }))
      // Esc during a drag drops it where it started, during the delete question cancels it; otherwise it closes the sheet.
      .on_key_down((e, cx) => {
        if (e.key !== "escape") return;
        if (this.sectionDrag) this.sectionDrag = null;
        else if (this.isConfirmingDelete || this.deletingSectionId) this.handleCancelDelete();
        else return;
        cx.stop_propagation();
        cx.notify();
      })
      .when(Boolean(this.sectionDrag?.isMoving), (el) => el.cursor_grabbing())
      .on_action("sheet-next", (_e, cx) => handleTab(false, cx))
      .on_action("sheet-prev", (_e, cx) => handleTab(true, cx))
      .on_action("sheet-up", (_e, cx) => handleMove(-1, cx))
      .on_action("sheet-down", (_e, cx) => handleMove(1, cx))
      .on_action("sheet-indent", (_e, cx) => handleIndent(1, cx))
      .on_action("sheet-outdent", (_e, cx) => handleIndent(-1, cx))
      .child(this.boxHeader(t, { title: "Edit view", mark: svg(icon("pen")).size(14).flex_none().text_color(t.dim) }))
      .child(this.field(t, { label: "View name", hint: "", input: this.viewNameInput, isFocused: this.sheetFocus === "view" }))
      .child(v_flex().gap(4)
        .child(h_flex().justify_between().text_size(10.5).text_color(t.dim).child("Sections").child("⌥↑↓ move · ⌘] ⌘[ nest"))
        .children(outline.map((line, index) => this.sectionRow(t, { line, index, count: outline.length, drop, dragged, sections: view.sections })))
        .child(this.sheetButton(t, { id: "sheet-add", handle: this.sheetStops.add, onPress: (cx) => this.handleAddSection(cx) })
          .self_start().text_color(t.dim).hover((st) => st.text_color(t.foreground))
          .child(svg(icon("plus")).size(13)).child("Add section")))
      .child(this.deletingSectionId ? this.deleteSectionQuestion(t, this.deletingSectionId)
        : this.isConfirmingDelete ? this.deleteViewQuestion(t, viewId) : h_flex().mt(2).gap(6).items_center()
        .child(this.sheetButton(t, { id: "sheet-delete-view", handle: this.sheetStops.deleteView, onPress: () => this.handleDeleteView() })
          .text_color(t.blocked).hover((st) => st.opacity(0.8)).child("Delete view"))
        .child(div().flex_1().min_w(0).truncate().text_size(10.5).text_color(t.dim).child("tab next field · esc close"))
        .child(this.sheetButton(t, { id: "sheet-done", handle: this.sheetStops.done, onPress: () => closeOverlay(props().overlay) })
          .font_medium().bg(t.solid).text_color(t.solid_foreground).hover((st) => st.opacity(0.88)).child("Done")));
  }

  // The sheet's footer while deleting a section with subsections asks: the question, Cancel and Delete.
  /** @param {any} t @param {string} sectionId */
  deleteSectionQuestion(t, sectionId) {
    // Its subsections went another way meanwhile: no more to ask.
    if (!this.sheetSections().some((s) => s.id === sectionId)) this.deletingSectionId = null;
    return h_flex().mt(2).gap(6).items_center()
      .child(div().flex_1().min_w(0).truncate().text_size(12).text_color(t.foreground).child(getDeleteSectionPrompt(this.sectionDeleteCounts(sectionId))))
      .child(this.sheetButton(t, { id: "sheet-cancel-delete", handle: this.sheetStops.cancelDelete, onPress: () => this.handleCancelDelete() })
        .text_color(t.dim).hover((st) => st.text_color(t.foreground)).child("Cancel"))
      .child(this.sheetButton(t, { id: "sheet-confirm-delete", handle: this.sheetStops.confirmDelete, onPress: () => this.deleteSectionNow(sectionId) })
        .font_medium().bg(t.blocked).text_color(t.solid_foreground).hover((st) => st.opacity(0.88)).child("Delete"));
  }

  // The sheet's footer while Delete view asks: the question, Cancel and Delete.
  /** @param {any} t @param {string} viewId */
  deleteViewQuestion(t, viewId) {
    return h_flex().mt(2).gap(6).items_center()
      .child(div().flex_1().min_w(0).truncate().text_size(12).text_color(t.foreground).child(getDeleteViewPrompt({ agentCount: this.viewAgentCount(viewId) })))
      .child(this.sheetButton(t, { id: "sheet-cancel-delete", handle: this.sheetStops.cancelDelete, onPress: () => this.handleCancelDelete() })
        .text_color(t.dim).hover((st) => st.text_color(t.foreground)).child("Cancel"))
      .child(this.sheetButton(t, { id: "sheet-confirm-delete", handle: this.sheetStops.confirmDelete, onPress: () => this.handleConfirmDelete() })
        .font_medium().bg(t.blocked).text_color(t.solid_foreground).hover((st) => st.opacity(0.88)).child("Delete"));
  }

  // ── The list ──

  // The view button's box, from its mouse down: the view menu opens under it.
  openViewMenu() {
    const box = this.viewAnchor;
    const at = box ? { x: Math.max(0, box.left + box.width - VIEW_MENU_BOX.width), y: box.top + box.height + 4 } : "pointer";
    openOverlay({ mod: "gh44-agents", kind: "popup", ...getViewMenuBox({ customViews: agentViews().length }), at, props: { viewMenu: true } });
  }

  // The Edit view sheet for a custom view. viewId null starts a new view with one empty section,
  // picks it and opens the sheet on that section; closed still empty, it goes again (close()).
  /** @param {{ viewId: string | null }} params */
  openViewSheet({ viewId }) {
    if (viewId !== null) {
      openOverlay({ mod: "gh44-agents", kind: "dialog", ...VIEW_SHEET_BOX, props: { viewSheet: { viewId, focusSectionId: null } } });
      return;
    }
    const id = newViewPartId("v");
    const sectionId = newViewPartId("s");
    saveAgentViews((views) => addView({ views, viewId: id, sectionId }));
    setShared(AGENTS_LAYOUT_STORE, `${CUSTOM_LAYOUT_PREFIX}${id}`);
    openOverlay({ mod: "gh44-agents", kind: "dialog", ...VIEW_SHEET_BOX, props: { viewSheet: { viewId: id, focusSectionId: sectionId, isNew: true } } });
  }

  render() {
    const t = theme();
    const p = props() ?? {};
    if (p.renameAgent) return this.renderRename(t);
    if (p.viewSheet) return this.renderViewSheet(t);
    if (p.newAgent) return this.renderNewAgent(t);
    if (p.repoMenu) return this.renderRepoMenu(t);
    if (p.typeMenu) return this.renderTypeMenu(t);
    if (p.viewMenu) return this.renderViewMenu(t);
    if (p.sectionPicker) return this.renderSectionPicker(t);
    if (p.agentMenu) return this.renderMenu(t);
    if (p.groupMenu) return this.renderGroupMenu(t);
    if (p.closeAll) return this.renderCloseAll(t);
    if (p.closedMenu) return this.renderClosedMenu(t);
    const collapsed = narrow();
    const isFolded = !collapsed && isSectionFolded();
    const views = agentViews();
    const layoutId = getAgentsLayout({ saved: shared(AGENTS_LAYOUT_STORE), views });
    const model = readModel({ isCollapsed: collapsed });
    this.model = model;
    const shown = focused()?.agent;
    const now = Date.now();
    const listed = new Set(model.list.map((a) => a.address));
    // By status walks the stock priority order: most recently changed first.
    const byRecent = layoutId === "status" ? [...model.list].sort((x, y) => this.since(y) - this.since(x) || y.seq - x.seq) : model.list;
    const machines = [null, ...new Set(spaces().map((s) => s.machine).filter(Boolean))].map((m) => ({ id: m, name: machineName(m) }));
    // A custom view places each agent by its labels.
    const grouped = getCustomViewId(layoutId) === null ? byRecent : byRecent.map((a) => ({ ...a, labels: model.labelsOf.get(a.address) }));
    const { groups, order } = groupAgents({
      agents: grouped, layout: layoutId, leads: model.leads, machines, views, spaces: groupSpaces(),
    });
    this.order = order;
    const byAddress = new Map(model.list.map((a) => [a.address, a]));
    const viewId = getCustomViewId(layoutId);
    // A custom view's sections (subsections too) and Unsorted as drop targets, by group id.
    /** @param {any[]} gs @returns {any[]} */
    const withSubsections = (gs) => gs.flatMap((g) => [g, ...withSubsections(g.groups)]);
    /** @type {Map<string, DropSection>} */
    this.dropSections = new Map(viewId === null ? [] : withSubsections(groups).map((g) => [g.id, {
      viewId, sectionId: g.sectionId === UNSORTED_SECTION ? null : g.sectionId, name: g.kind === "section" ? getSectionName({ name: g.title }) : UNSORTED_TITLE,
      isUnsorted: g.kind === "unsorted",
      rows: g.rows.map((r) => {
        const address = r.kind === "lead" ? r.lead.address : r.agent.address;
        return { address, rank: getAgentSection({ labels: model.labelsOf.get(address), viewId }).rank };
      }),
    }]));
    const closed = this.readClosed();
    // The closed list shows in the full sidebar only; the rail keeps the live agents.
    const isClosed = this.isClosedView && !collapsed;
    const closedCtx = {
      byAddress: new Map(closed.agents.map((a) => [a.address, a])),
      liveName: (/** @type {string} */ address) => this.nameOf(model, address),
      program: this.claudeProgram(),
      model: closed,
    };
    const shownGroups = isClosed ? this.closedGroups({ closed, layoutId, machines }) : groups;
    // Closed rows have no sub-agents or live tree: the views' tree reads an empty one.
    const ctx = isClosed
      ? { model: { tree: () => [], listed: new Map(), leads: closed.leads, list: [] }, closed: closedCtx, now, shown: null, isCustom: false }
      : { model, now, shown, isCustom: viewId !== null };

    const compactRow = (a) => h_flex().flex_none().justify_center().child(h_flex()
      .id(`ag-${a.address}`).relative().size(RAIL_CELL - 2).rounded(7).flex_none().items_center().justify_center()
      .when(a.focused, (el) => el.bg(t.selected))
      .hover((s) => s.bg(t.hover))
      .on_click(() => run("pane.focus", { pane: a.pane }))
      .child(this.agentBadge(t, a, { isLead: model.leads.some((l) => l.address === a.address) })));
    const rows = collapsed
      ? order.map((address) => compactRow(byAddress.get(address)))
      : shownGroups.map((g) => this.groupBlock(t, g, ctx));
    if (!collapsed) this.groupIds = shownGroups.map((g) => g.id);
    const viewLabel = getViewLabel({ layout: layoutId, views });
    const editViewId = getCustomViewId(layoutId);

    return v_flex()
      .id("agents-root")
      .size_full()
      .relative()
      .on_window_mouse_up("left", (_e, cx) => this.handleDrop(cx))
      .on_window_mouse_move((e, cx) => this.handleDragMove(e, cx))
      .on_mouse_move((_e, cx) => this.handleDragAway(cx))
      .on_hover((hovered, cx) => { if (!hovered) this.handleDragAway(cx); })
      .when(Boolean(this.drag), (e) => e.cursor_grabbing())
      .min_h(0)
      .when(!collapsed, (el) => el.border_t(1).border_color(t.border))
      .when(collapsed, (el) => el.child(h_flex().h(9).flex_none().items_end().justify_center().child(div().w(16).h(1).bg(t.border))))
      .text_size(13)
      .when(!collapsed, (el) => el.child(h_flex().h(HEADER_PX).pl(10).pr(10).flex_none().gap(8).items_center()
        .child(h_flex().id("agents-fold").flex_1().min_w(0).h_full().gap(6).items_center().cursor_pointer()
          .on_click(() => toggleSectionFold())
          .when(!isClosed && editViewId !== null, (el) => el.on_mouse_down("right", () => this.openViewPlaceMenu({ viewId: /** @type {string} */ (editViewId), groups })))
          .child(svg(icon(isFolded ? "chevron-right" : "chevron")).size(12).flex_none().text_color(t.unknown))
          .child(div().flex_none().text_size(11.5).font_medium().text_color(t.dim).child("Agents"))
          .child(div().flex_1().min_w(0).truncate().text_size(11.5).text_color(t.unknown).child(`· ${isClosed ? "Recently closed" : viewLabel}`)))
        .child(this.closedButton(t))
        .when(!isClosed && editViewId !== null, (el) => el.child(this.editViewButton(t, /** @type {string} */ (editViewId))))
        .child(this.foldAllButton(t, { groups: shownGroups, hasSubAgents: (address) => ctx.model.tree(address).length > 0 }))
        .child(div().id("view-button").size(22).flex_none().flex().items_center().justify_center().rounded(5).text_color(t.dim)
          .cursor_pointer().hover((s) => s.bg(t.hover).text_color(t.foreground)).tooltip("Group agents")
          .on_mouse_down("left", (e, cx) => {
            this.viewAnchor = toPartBox(e);
            cx.stop_propagation();
          })
          .on_click(() => this.openViewMenu())
          .child(svg(icon("view")).size(14)))))
      .when(isClosed && !isFolded, (el) => el.child(this.closedBand(t, viewLabel)))
      .when(isClosed && !isFolded && closed.agents.length === 0, (el) => el.child(this.closedEmpty(t)))
      .when(!isClosed && model.list.length === 0 && !collapsed && !isFolded, (el) =>
        el.child(div().px(16).pt(6).text_size(12).text_color(t.dim).child("No agent status yet. Agents show up here when they report their status. Older versions and agents inside tmux may not.")))
      .when(!isFolded && !collapsed, (el) => el.child(v_flex().id("ag-list").flex_1().min_h(0).pt(2).pb(10).overflow_y_scrollbar().mode("always").track_scroll(this.listScroll)
        .on_window_mouse_move((e) => this.handleListDragMove(e))
        .children(rows)))
      // The rail has no room for a scrollbar: it would push its cells off center.
      .when(collapsed, (el) => el.child(v_flex().id("ag-list").flex_1().min_h(0).pt(8).gap(2).overflow_y_scroll().children(rows)))
      // Last, so it draws over the list.
      .when(Boolean(this.drag) && !collapsed, (el) => el.child(this.dragGhost(t, { isCustom: ctx.isCustom })));
  }
}

// The list's parts live in their own files; their methods (getters too) join the Agents view.
for (const part of [ClosedListMethods, DragDropMethods, StartsMethods, MenusMethods, NewAgentBoxMethods]) {
  const methods = Object.getOwnPropertyDescriptors(part.prototype);
  delete methods.constructor;
  Object.defineProperties(Agents.prototype, methods);
}
