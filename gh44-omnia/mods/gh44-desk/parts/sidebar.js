// The sidebar (272px, chrome): search with New beside it, then the Sections tree of round 3
// (r3-sectioned-view.png; desk.js treeSections): Spaces, Agents · By space or By status (⌥1, ⌥2;
// slice 2.2), Terminals · By space; or, with the head's switch on Merged (slice 2.3, desk.js
// treeMerged), one tree of spaces, each with its teams then its terminals.
// model/sidebar.js builds the rows; this part draws them at desk.css sizes and handles clicks.
// Ports, worktrees, ↓behind and Recently closed come from io/ports.js, io/git.js and io/closed.js,
// polled from init; demo mode takes them from the comp's world. New opens the New picker.
// Slice 2.5: a right-click opens the row, terminal, space and group menus (io/rowActions.js), and
// Rename turns the agent's row into a field: ↵ keeps, esc cancels, leaving it keeps. Round 6 item 6:
// no ⋯ on any row, as in gh44-omnia; ⇧F10 or the menu key opens the keyboard's row's menu.
// Slice 2.6: the tree is one Tab stop with the keyboard on a row (04 ★4, desk.js treeKey; rules in
// model/treeNav.js), and ⌘-click, ⇧-click and Space select agents for the bar under it (★5).
// Slice 2.7: the search field finds agents and terminals in place of the tree, and turns finished
// `is: space: lead: on:` tokens into chips (F38, F39; desk.js treeSearch, takeTokens, renderSearchBox).
// Slice 2.8: the view menu on the Agents header (By space, By status, custom views), a custom
// view's nested sections with their rules, Unsorted or "n other teams · Show" (desk.js treeView).
// Slice 2.9: drag an agent row onto a lead, a space, a section or the tab row (parts/sidebarDrag.js).
// Slice 2.10 (04 V2 V3 V4): Save as view on a filtered search, the quick view's Keep / Discard bar,
// the "+ New view" drop on the Agents header while a row is dragged, and naming a new view there.
import { div, View } from "gpui-kit";
import { v_flex, h_flex, Input, InputState, ScrollHandle } from "gpui-base";
import { shared, checking, settings } from "herdr";
import { icon, hueColor } from "../ui/icons.js";
import { glyph } from "../ui/glyphs.js";
import { crewMark, spaceMark, familyMark } from "../ui/crew.js";
import { PRIMARY_HOVER_OPACITY } from "../ui/kit.js";
import { kbd, row, button, iconButton, hoverLayer, litLayers, trackHover, isHovered, chevron, badge, tag, dot, getFieldLine } from "../ui/kit.js";
import { isAstronautsOn, isLogosOn } from "../io/agentIcons.js";
import { CLOSED_LOGO, LOGO_SIZE } from "../model/logos.js";
import { logoMark, stateMark, withStateMark } from "../ui/logos.js";
import { getSidebarTree, getDeskTerminals, getShownCount, getTreeBoxKey, getTreePanes, getPaneSpot, getPaneBoxes, getPaneAt, getPaneHeights, PANE_KEYS } from "../model/sidebar.js";
import { timeRender } from "../io/perf.js";
import { TREE_GRID } from "../model/treeGuides.js";
import { splitGrip, readSplitHeights, handleSplitMove, handleSplitUp } from "./sidebarSplit.js";
import { getHeadPad, getLabelGap, getEndPad, SIDE_COLUMNS } from "../model/sideGrid.js";
import { getActiveTab } from "../model/tabs.js";
import { getDemoSidebar } from "../model/demo.js";
import { readWorld, readInput, isDemo } from "../io/live.js";
import { readStore, writeStore } from "../io/shared.js";
import { putOnStage } from "../io/stage.js";
import { openShellTab } from "../io/tabs.js";
import { startInSpace } from "../io/spaces.js";
import { openNewWork } from "../io/newWork.js";
import { openNewPicker } from "../io/newPicker.js";
import { NEW_PICKER_COPY } from "../model/newPicker.js";
import { showToast } from "../io/toasts.js";
import { readPorts, PORTS_EVERY_MS } from "../io/ports.js";
import { readSpacesGit, GIT_EVERY_MS } from "../io/git.js";
import { readClosed, reopenClosed, CLOSED_EVERY_MS } from "../io/closed.js";
import { syncSeen } from "../io/seen.js";
import { sideSlide } from "./sideSlide.js";
import { readOrder } from "../io/drop.js";
import { openRowMenu, queueRowAction, reopenDemoClose, startRename } from "../io/rowActions.js";
import { getMenuSpot, isFilterMenu, isViewMenu, getRenameOutcome, withDemoClosed, withoutHidden, parseMenuKey, getSpaceFacts } from "../model/menus.js";
import {
  getTreeStop, stepTree, getRightMove, getLeftMove, getTypeAheadKey, isTypeAheadKey, getRowBox, toggleSelected, selectRange, getSelBar, getSelectableRows, getSelectionMenuKey,
  TYPE_AHEAD_MS, TREE_COPY,
} from "../model/treeNav.js";
import { readSelection, writeSelection, clearSelection, clearSelectionOnPress, countSelectedTerminals, writeTreeFocus, moveTeamSection, runSelAction } from "../io/tree.js";
import { readSearchState, writeSearchState, clearSearch } from "../io/search.js";
import { isSearching, getTextWords, SEARCH_COPY } from "../model/search.js";
import { takeTokens, flipToken, tokenText, ruleText } from "../model/rules.js";
import { readViewList, setRest, saveSearchAsView, keepQuickView, discardQuickView, finishViewName } from "../io/views.js";
import { QUICK_COPY, getQuickView } from "../model/views.js";
import {
  emptyDrag, pressRow, isDragClick, handleListMove, handleListUp, handleListAway, getHeld, withDropTarget, dropLayers, isDropLit, isDragged,
  settleLayer, dragHint, DRAG_DIM,
} from "./sidebarDrag.js";

/** @typedef {import("../ui/kit.js").Ui} Ui */
/** @typedef {import("../model/sidebar.js").SidebarRow} SidebarRow */
/** @typedef {{ ports: Record<string, number[]>, git: Record<string, import("../model/sidebar.js").SpaceGit>, gitRead: string[], closed: import("../model/sidebar.js").ClosedRow[],
 *   closedModel: any, roots: Map<string, number>, records: Map<string, any>, rename: RenameState, tree: TreeState, search: SearchUi,
 *   newBox: { left: number, top: number, width: number, height: number } | null, viewBox: { left: number, top: number, width: number, height: number } | null, moveBox: { left: number, top: number, width: number, height: number } | null,
 *   drag: import("./sidebarDrag.js").DragData, viewName: ViewNameState, checkRows: SidebarRow[] | null }} SideData */
/** @typedef {{ input: any, isFocused: boolean, ask: number, filterBox: { left: number, top: number, width: number, height: number } | null }} SearchUi */
/** @typedef {{ input: any, id: string | null, at: number }} RenameState */
/** @typedef {{ input: any, id: string | null, at: number }} ViewNameState */
/**
 * The keyboard tree (slice 2.6). stop: the keyboard row's key (one Tab stop, kept across renders);
 * isKeyboard: the ring shows only after a key, as :focus-visible; heights: each cell's height in
 * window px (on_size_change), origin: the tree's window point once the pointer crossed it, for the
 * box of a menu ⇧F10 opens; ask and reveal: the last store requests handled. Round 6 item 5:
 * scrolls, one ScrollHandle per pane (null under check), paneH each pane's height and height the
 * tree's, in window px. split: a drag of the line between two sections (parts/sidebarSplit.js).
 * @typedef {{ handle: any, scrolls: Record<string, any> | null, paneH: Record<string, number>, height: number, stop: string | null, isKeyboard: boolean,
 *   buffer: string, bufferGen: number, heights: Record<string, number>, origin: { x: number, y: number } | null, topH: number, width: number,
 *   ask: number, reveal: number, pointerMenuAt: number, keepPress: { x: number, y: number } | null, rows: SidebarRow[], split: import("../model/sectionSplit.js").SectionSplit | null }} TreeState
 */
/** @typedef {{ ui: Ui, view: any, data: SideData, fold: Record<string, boolean>, ports: Record<string, number[]>,
 *   git: Record<string, import("../model/sidebar.js").SpaceGit>, closed: import("../model/sidebar.js").ClosedRow[], keyRow: string | null, sel: Set<string>, rows: SidebarRow[],
 *   held: import("./sidebarDrag.js").HeldDrag | null }} Ctx */

// Round 5 item 5: where a row starts and its tree lines
// come from model/treeGuides.js (row.guide). The twisty sits on the grid's chevron slot; its click
// area pads it to 16px. On hover only its color steps up, as every other chevron (no fill).
const ROW_PAD = { y: 4, lead: TREE_GRID.slotIcon };
// The ring icons' art is centred on 9 of 16 units (room for the crown): a row lifts them to its
// middle. A whole pixel, or the working arc shimmers as it turns (ui/crew.js).
const RING_LIFT = 1;
// GPUI floors a text's baseline to a whole pixel: on a 1x screen a group header's name rose almost 1px
// over its chevron and mark. This much lower, it rounds as they do.
const HEAD_NAME_DROP = 0.6;
// A logo is wider than its 14px cell: a nested lead's chevron steps back from it. A top one keeps
// the chevrons' column (model/sideGrid.js).
const LOGO_TWISTY_SHIFT = -2;
// A tree line's elbow: its rounded corner, and the line's width (gh44-omnia's).
const ELBOW_RADIUS = 7;
const LINE_W = 1.5;
const TWISTY_HIT = 16;
const TWISTY = {
  x: TREE_GRID.mark - (TWISTY_HIT - TREE_GRID.chevronSlot) / 2, y: TREE_GRID.midY - TWISTY_HIT / 2, size: TWISTY_HIT,
};
const PORT_CHIP = { px: 5, py: 1 };
// An agent row's space name on the right: at most this wide, so a long one never takes the title's room.
const CHIP_MAX_W = 72;
// The view control: its longest name, and the room the Agents title keeps beside it.
const VIEW_PICK_W = 160;
const TITLE_MIN_W = 88;
// desk.css .nv-drop .ico: 12px.
const NV_ICON = 12;
// The Agents section's head row (model/sidebar.js getSectionsTree).
const AGENTS_KEY = "sec-agents";
const MACHINE_KEY = "omnia.machine.names";
const COPY = {
  viewTip: "View  ⌥1 – ⌥9",
  /** @param {string} lens */
  viewLabel: (lens) => `Agents view: ${lens}`,
  /** @param {number} n */
  behindTip: (n) => `${n} commits behind its base`,
  /** @param {string} name */
  foldTeam: (name) => `Fold ${name}'s team`,
  /** @param {string} name */
  foldWorktrees: (name) => `Fold the worktrees of ${name}`,
  /** @param {string} name */
  reopening: (name) => `Reopening ${name} with claude --resume in its space.`,
  /** @param {string} name @param {string} reason */
  reopenFailed: (name, reason) => `Could not reopen ${name}: ${reason}`,
  /** @param {string} name */
  restore: (name) => `Restore ${name}`,
  /** @param {number} n */
  restoreTeam: (n) => `Restore the lead and its ${n - 1} sub agent${n === 2 ? "" : "s"}`,
  restoreOne: "Restore with claude --resume",
};

/** @returns {SideData} */
const emptyData = () => ({ ports: {}, git: {}, gitRead: [], closed: [], closedModel: null, roots: new Map(), records: new Map(),
  rename: { input: null, id: null, at: 0 },
  tree: { handle: null, scrolls: null, paneH: {}, height: 0, stop: null, isKeyboard: false, buffer: "", bufferGen: 0, heights: {}, origin: null, topH: 0, width: 0,
    ask: 0, reveal: 0, pointerMenuAt: 0, rows: [], split: null, keepPress: null },
  search: { input: null, isFocused: false, ask: 0, filterBox: null }, viewBox: null, newBox: null, moveBox: null, drag: emptyDrag(),
  viewName: { input: null, id: null, at: 0 }, checkRows: null });

/** @param {any} view @returns {SideData} */
const dataOf = (view) => {
  view.side ??= emptyData();
  return view.side;
};

// How often a loop with isDue asks it whether to read before its time is up.
const DUE_CHECK_MS = 1_000;

// One loop per source: read, keep, redraw on a change, sleep. Demo mode reads nothing (its data is
// the comp's), and check runs no loop. isDue: read again before every is up, once it says so.
/** @param {{ view: any, cx: any, every: number, read: (data: SideData) => Promise<Partial<SideData>>, isDue?: ((data: SideData) => boolean) | null }} params */
const poll = ({ view, cx, every, read, isDue = null }) => {
  cx.spawn(async (cx) => {
    for (;;) {
      if (!isDemo()) {
        try {
          const data = dataOf(view);
          const next = await read(data);
          const isSame = Object.entries(next).every(([k, v]) => JSON.stringify(data[/** @type {keyof SideData} */ (k)]) === JSON.stringify(v));
          if (!isSame) {
            Object.assign(data, next);
            cx.notify();
          }
        } catch (error) {
          // hc busy, lsof or git missing, a terminal gone: show what we had, look again next round.
          console.log(`gh44-desk: sidebar poll: ${error}`);
        }
      }
      if (!isDue) await cx.sleep(every);
      else for (let waited = 0; waited < every && !(!isDemo() && isDue(dataOf(view))); waited += DUE_CHECK_MS) await cx.sleep(DUE_CHECK_MS);
    }
  });
};

/** @param {{ view: any, cx: any }} params */
export const init = ({ view, cx }) => {
  const data = dataOf(view);
  if (checking()) {
    data.checkRows = readCheckRows(data);
    return;
  }
  cx.bind_keys([...RENAME_KEYS, ...TREE_KEYS, ...SEARCH_KEYS, ...VIEW_NAME_KEYS]);
  data.tree.handle = cx.focus_handle();
  data.tree.scrolls = Object.fromEntries(PANE_KEYS.map((key) => [key, ScrollHandle.new()]));
  // Round 5: the tree in a retained view of its own (TreeBox), made here: cx.new is refused in render.
  const holder = { draw: /** @type {(() => any) | null} */ (null) };
  data.treeBox = { holder, entity: cx.new(TreeBox, { holder }), key: "" };
  initSearch({ data });
  poll({ view, cx, every: PORTS_EVERY_MS, read: async (d) => ({ ports: await readPorts({ terminals: getDeskTerminals(readInput()), roots: d.roots }) }) });
  // Round 8 item 5: a space new to the window has its git read within a second, so a worktree's
  // space nests under its repo's at once (gh44-spaces shows a space once its git is known); one
  // whose read fails keeps what git last said (gh44-spaces markGone keeps it too).
  poll({ view, cx, every: GIT_EVERY_MS, read: async (d) => {
    const input = readInput();
    const git = await readSpacesGit({ spaces: input.spaces, panes: input.panes ?? [], last: d.git });
    return { git, gitRead: input.spaces.map((/** @type {{ id: string }} */ s) => s.id) };
  }, isDue: (d) => readInput().spaces.some((/** @type {{ id: string }} */ s) => !d.gitRead.includes(s.id)) });
  poll({ view, cx, every: CLOSED_EVERY_MS, read: async (d) => {
    const { model, rows } = await readClosed({ records: d.records });
    return { closedModel: model, closed: rows };
  } });
};

/** @param {{ fold: Record<string, boolean>, key: string }} params */
const toggleFold = ({ fold, key }) => writeStore({ name: "fold", value: { ...fold, [key]: !fold[key] } });

// The twisty that folds a lead's team or a space's worktrees, over the row's left edge (desk.css .disc).
/** @param {{ ctx: Ctx, id: string, foldKey: string, isOpen: boolean, tooltip: string, shift?: number }} params */
const twisty = ({ ctx, id, foldKey, isOpen, tooltip, shift = 0 }) => {
  const { ui, fold } = ctx;
  const isHover = isHovered({ ui, id });
  return trackHover(div().id(id).absolute().left(TWISTY.x + shift).top(TWISTY.y).size(TWISTY.size).cursor_pointer()
    .child(div().absolute().top(0).left(0).size_full().flex().items_center().justify_center()
      .child(chevron({ id: `${id}-chev`, ui, isOpen, color: isHover ? ui.c.text : ui.c.textSubtle })))
    .tooltip(tooltip)
    .on_click((_e, cx) => {
      cx.stop_propagation();
      toggleFold({ fold, key: foldKey });
    }), { ui, id });
};

// What a menu needs from the sidebar's polls: a terminal's port chips (its Open localhost:<port>
// items), a space's repo and worktree (its worktree items; round 6 item 6), a Recently closed row
// (its session and team size).
/** @param {{ ctx: Ctx, menuKey: string }} params */
const menuArgsOf = ({ ctx, menuKey }) => {
  const { kind, value } = parseMenuKey(menuKey);
  return {
    ports: kind === "term" ? ctx.ports[value] ?? [] : [],
    facts: kind === "space" || kind === "wtrow" ? getSpaceFacts(ctx.git[value]) : null,
    closed: kind === "closed" ? ctx.closed.find((c) => c.id === value) ?? null : null,
  };
};

// The window box of the element a mouse event hit, for a menu that opens under it.
/** @param {any} e */
const boxOf = (e) => (e?.local_position && e?.bounds
  ? { left: e.position.x - e.local_position.x, top: e.position.y - e.local_position.y, width: e.bounds.width, height: e.bounds.height }
  : null);

// A left press on a selectable row or the selection bar keeps the selection (their click decides);
// the sidebar's own handler, which gets the same press after them, clears it on any other.
/** @param {{ data: SideData, e: any }} params */
const keepSelection = ({ data, e }) => {
  data.tree.keepPress = { x: e.position.x, y: e.position.y };
};

/** @param {{ data: SideData, e: any }} params */
const handleSidePress = ({ data, e }) => {
  const kept = data.tree.keepPress;
  data.tree.keepPress = null;
  if (kept && kept.x === e.position.x && kept.y === e.position.y) return;
  clearSelectionOnPress();
};

// A right-click opens the item's menu where the pointer is (desk.js contextmenu): on one of several
// selected rows the selection's; on anything else its own, and the selection goes.
/** @template T @param {T} el @param {{ ctx: Ctx, menuKey: string | null }} params @returns {T} */
const withContextMenu = (el, { ctx, menuKey }) => (menuKey
  ? /** @type {any} */ (el).on_mouse_down("right", (/** @type {any} */ e, /** @type {any} */ cx) => {
    cx.stop_propagation();
    ctx.data.tree.pointerMenuAt = Date.now();
    const { ids } = readSelection();
    const shownKey = getSelectionMenuKey({ menuKey, ids });
    if (shownKey === menuKey && ids.length > 0) clearSelection();
    openRowMenu({ menuKey: shownKey, spot: getMenuSpot({ box: null, pointer: e.position }), ...menuArgsOf({ ctx, menuKey: shownKey }) });
  })
  : el);

// A row's tree lines (round 5 item 5, model/treeGuides.js), over the row so no fill covers them:
// ancestor lines running past it, its elbow off its parent's line (the line runs on below unless
// it is the last child), and its own line from under its icon to its bottom. padTop: the cell's
// padding above the row.
/** @param {{ ui: Ui, guide: import("../model/treeGuides.js").TreeGuide | undefined, padTop: number }} params */
const treeLines = ({ ui, guide, padTop }) => {
  if (!guide) return [];
  const color = ui.c.treeLine;
  const half = LINE_W / 2;
  /** @param {number} x */
  const through = (x) => div().absolute().left(x - half).top(0).bottom(0).w(LINE_W).bg(color);
  const { elbow, stub } = guide;
  return [
    ...guide.rails.map(through),
    ...(elbow && !elbow.isLast ? [through(elbow.x)] : []),
    ...(elbow ? [div().absolute().left(elbow.x - half).top(0).w(elbow.toX - elbow.x + half).h(padTop + TREE_GRID.midY + half)
      .border_l(LINE_W).border_b(LINE_W).border_color(color).rounded_bl(ELBOW_RADIUS)] : []),
    ...(stub ? [div().absolute().left(stub.x - half).top(padTop + stub.fromY).bottom(0).w(LINE_W).bg(color)] : []),
  ];
};

// Where a row's content ends, from the sidebar's right edge.
/** @param {Ui} ui */
const rowEndOf = (ui) => ui.tokens.space.s4 + ui.tokens.space.s3;

// Where a row's box starts: its tree guide's inset, else one indent a level.
/** @param {{ ui: Ui, guide: import("../model/treeGuides.js").TreeGuide | undefined, depth: number }} params */
const insetOf = ({ ui, guide, depth }) => guide?.inset ?? depth * ui.tokens.size.indent;

// A ring on its row's middle; a Pilot's art fills its box already, and a logo and its mark sit centred.
/** @param {any} mark */
const lifted = (mark) => (isAstronautsOn() || isLogosOn() ? mark : mark.top(-RING_LIFT));

// An agent's icon; a lead's wears gh44-omnia's crown (ring-crown, or the Pilot's). Folded, it shows
// its team's most urgent state (round 8, r.mark).
/** @param {{ ui: Ui, r: import("../model/sidebar.js").AgentRow }} params */
const agentGlyph = ({ ui, r }) => lifted(glyph({ id: `${r.key}-glyph`, state: r.mark, logo: r.logo, tokens: ui.tokens, motion: ui.motion, role: r.isLead ? "lead" : "agent", isBare: r.isBare }));

// The row box every item shares (desk.css .row): one light tint at rest, state layers under a 14px lead cell, the name and
// a right tail; an optional second line; the twisty and tree lines over it. A right-click opens
// its menu (menuKey).
/**
 * @param {{ ctx: Ctx, id: string, guide: import("../model/treeGuides.js").TreeGuide | undefined, depth: number, lead: any, name: any, tail?: any[], sub?: any,
 *   isCurrent?: boolean, isSel?: boolean, twistyEl?: any, menuKey?: string | null, tooltip?: string | null,
 *   onClick?: ((cx: any, e: any) => void) | null, dragId?: string | null, isSelectable?: boolean }} params
 */
const itemRow = ({ ctx, id, guide, depth, lead, name, tail = [], sub = null, isCurrent = false, isSel = false, twistyEl = null, menuKey = null, tooltip = null, onClick = null, dragId = null, isSelectable = false }) => {
  const { ui, data } = ctx;
  const { tokens, c } = ui;
  const radius = tokens.radius.sm;
  const isHot = isHovered({ ui, id });
  // desk.css: a selected row (.row.sel) keeps its lavender fill under the pointer; the keyboard's
  // row gets the 2px ring inside it (§4.17, so the scroll area never clips it).
  // Slice 2.9: an agent row's press may become a drag; while one is on, a row a drop moves into
  // gets the ring, the dragged one dims, and a moved one carries the settle mark.
  const drag = data.drag;
  const box = div().id(id).relative().w_full().min_h(tokens.size.rowH).flex_none().rounded(radius)
    .when(onClick !== null, (el) => el.cursor_pointer().on_click((e, cx) => onClick?.(cx, e)))
    .when(dragId !== null || isSelectable, (el) => el.on_mouse_down("left", (/** @type {any} */ e) => {
      if (isSelectable) keepSelection({ data, e });
      if (dragId !== null) pressRow({ drag, id: dragId, e });
    }))
    .when(dragId !== null, (el) => el.opacity(isDragged({ held: ctx.held, id: String(dragId) }) ? DRAG_DIM : 1))
    .children(litLayers({ ui, radius, layers: [
      { id: `${id}-rest`, isOn: !isHot && !isCurrent && !isSel, color: c.rowRest },
      { id: `${id}-cur`, isOn: isCurrent, color: c.rowCurrent },
      { id: `${id}-multi`, isOn: isSel, color: c.multiSelected },
      { id: `${id}-hover`, isOn: isHot && !isCurrent && !isSel, color: c.hover },
      { id: `${id}-ring`, isOn: ctx.keyRow === id, isRing: true },
    ] }))
    .when(ctx.held !== null, (el) => el.children(dropLayers({ ui, id, isLit: isDropLit({ held: ctx.held, key: id }), radius })))
    .when(dragId !== null && drag.settle?.id === dragId, (el) => el.child(settleLayer({ ui, id, settle: drag.settle, radius })))
    .role("tree_item").aria_selected(isSel)
    .when(ctx.keyRow === id, (el) => el.aria_active_descendant())
    .child(v_flex().relative().w_full().min_h(tokens.size.rowH).justify_center().py(ROW_PAD.y).pl(guide?.iconPad ?? ROW_PAD.lead).pr(tokens.space.s3)
      .child(h_flex().w_full().min_w(0).items_center().gap(tokens.space.s3)
        .child(div().flex_none().min_w(tokens.size.glyph).h(tokens.size.glyph).flex().items_center().justify_center().child(lead))
        .child(h_flex().flex_1().min_w(0).items_center().child(name))
        .when(tail.length > 0, (el) => el.child(h_flex().flex_none().items_center().gap(tokens.space.s3).children(tail))))
      .when(sub !== null, (el) => el.child(sub)));
  const tracked = withContextMenu(trackHover(tooltip ? box.tooltip(tooltip) : box, { ui, id }), { ctx, menuKey });
  // Round 4 item 6: the depth is padding on the outer box, so a row never grows past the tree's
  // width (a margin plus w_full did, by one indent a level, and the tree scrolled sideways). The
  // twisty sits on the inner box; tree lines on the cell.
  return div().id(`${id}-rw`).w_full().flex_none().pl(insetOf({ ui, guide, depth }))
    .child(div().id(`${id}-in`).relative().w_full()
      .child(tracked)
      .when(twistyEl !== null, (el) => el.child(twistyEl)));
};

// Secondary text steps up on raised rows (desk.css:33-34, light contrast): fg-subtle reads as
// fg-muted on a hovered row and as on-active on the current or selected row.
/** @param {{ ui: Ui, id: string, isActive?: boolean }} params */
const subtleOn = ({ ui, id, isActive = false }) => (isActive ? ui.c.onActive : isHovered({ ui, id }) ? ui.c.textMuted : ui.c.rowSubtle);

// A group header (desk.css .grp-h): chevron, a lead (tile, icon), the name, extras, the count, a tail
// on the right. A right-click opens its menu (menuKey).
/**
 * @param {{ ctx: Ctx, id: string, foldKey: string, isOpen: boolean, lead?: any, name: string, after?: any, count?: number | null, tail?: any,
 *   tone?: "text" | "muted" | "needs" | "blocked", menuKey?: string | null, tooltip?: string | null }} params
 */
const groupHead = ({ ctx, id, foldKey, isOpen, lead = null, name, after = null, count = null, tail = null, tone = "text", menuKey = null, tooltip = null }) => {
  const { ui, fold } = ctx;
  const { tokens, c } = ui;
  const isHot = isHovered({ ui, id });
  const color = { text: c.text, muted: c.textMuted, needs: c.needsText, blocked: c.blockedText }[tone];
  const shown = getShownCount({ count, isOpen });
  const head = row({
    id, ui, indent: tokens.space.s2, gap: tokens.space.s3, tooltip, isFocused: ctx.keyRow === id,
    onClick: () => {
      // Round 8 item 8: a space group's head drags its space; that drag's release is no click.
      if (isDragClick(ctx.data.drag)) return;
      holdTree({ ctx, key: id });
      toggleFold({ fold, key: foldKey });
    },
    children: [
      // A mark sits right after the chevron's 12px slot (TREE_GRID.headMark), as gh44-omnia's header.
      chevron({ id: `${id}-chev`, ui, isOpen }).when(lead !== null, (el) => el.mr(-tokens.space.s3)),
      ...(lead ? [lead] : []),
      div().relative().top(HEAD_NAME_DROP).min_w(0).truncate().text_size(tokens.type.base).text_color(color).child(name),
      ...(after ? [after] : []),
      ...(shown !== null ? [badge({ ui, n: shown, color: isHot ? c.textMuted : c.textSubtle })] : []),
      div().flex_1(),
      h_flex().flex_none().items_center().gap(tokens.space.s3).children(tail ? [tail] : []),
    ],
  });
  return div().id(`${id}-gh`).relative().w_full().flex_none()
    .child(withContextMenu(head, { ctx, menuKey }))
    // Slice 2.9: a space group or section a drop moves into gets the ring over its head.
    .when(ctx.held !== null, (el) => el.children(dropLayers({ ui, id: `${id}-gh`, isLit: isDropLit({ held: ctx.held, key: id }), radius: tokens.radius.sm })));
};

/** @param {{ ui: Ui, state: string | null, id: string }} params */
const urgentGlyph = ({ ui, state, id }) => (state ? lifted(glyph({ id, state, tokens: ui.tokens, motion: ui.motion, isLabelled: true })) : null);

// A space's folder in its color; the other-agents group a server.
/** @param {{ ui: Ui, hue: string | null }} params */
const spaceLead = ({ ui, hue }) => icon({ name: hue ? "space" : "server", size: ui.tokens.size.icon, color: hueColor({ ui, hue, fallback: ui.c.textSubtle }) });

// A view section's square in its color with the white mark of the most urgent state under it.
/** @param {{ ui: Ui, id: string, hue: string, state: string | null, isBare?: boolean }} params */
const tileOf = ({ ui, id, hue, state, isBare = false }) => {
  const color = hueColor({ ui, hue, fallback: ui.c.textSubtle });
  return spaceMark({ id: `${id}-tile`, color, state, size: ui.tokens.size.spaceTile, motion: ui.motion, isBare: isBare || isLogosOn() });
};

// On Logos, a head's icon with its state after it; the icon as is in the other styles.
/** @param {{ ui: Ui, id: string, lead: any, state: string | null }} params */
const markedLead = ({ ui, id, lead, state }) => (isLogosOn() ? withStateMark({ id, lead, state, tokens: ui.tokens, motion: ui.motion }) : lead);

/** @param {{ ui: Ui, text: string, color: string }} params */
const mono = ({ ui, text, color }) => div().flex_none().font_family(ui.mono).text_size(ui.tokens.type.xs).text_color(color).whitespace_nowrap().child(text);

// A closed row's restore (its icon, or enter on it): the toast at once; live, the restore runs and
// its row leaves when the session is live again. A lead brings its whole team back.
/** @param {{ ctx: Ctx, id: string, name: string, cx: any }} params */
const reopen = ({ ctx, id, name, cx }) => {
  showToast({ text: COPY.reopening(name) });
  // Demo: an agent the row menu closed comes back (slice 2.5); the comp's own rows only toast.
  if (isDemo()) {
    reopenDemoClose(id);
    return;
  }
  if (!ctx.data.closedModel) return;
  const model = ctx.data.closedModel;
  cx.spawn(async (cx) => {
    const outcome = await reopenClosed({ model, address: id, cx });
    switch (outcome.status) {
      case "done":
      case "gone":
      case "busy":
        break;
      case "failed":
        showToast({ text: COPY.reopenFailed(outcome.name, outcome.reason) });
        break;
      default:
        throw new Error(`unknown reopen outcome ${JSON.stringify(outcome)}`);
    }
    cx.notify();
  });
};

// ── Rename in place (desk.js startRename, finishRename) ──

const RENAME_CONTEXT = "DeskRename";
const RENAME_KEYS = [{ keystroke: "escape", action: "desk-rename-cancel", context: RENAME_CONTEXT }];
// desk.css .row .rename: 24px tall, 1px focus line, the base text size, s3 inside.
const RENAME_PAD_X = 6;

// The rename ends: ↵ or leaving the field keeps a new name, esc keeps the old one. The rename runs
// from the tab row (io/rowActions.js renameAgent), with its toast and Undo.
/** @param {{ data: SideData, isKeep: boolean, cx: any }} params */
const finishRename = ({ data, isKeep, cx }) => {
  const { id, input } = data.rename;
  if (!id || !input) return;
  data.rename = { input: null, id: null, at: data.rename.at };
  const prev = readWorld().members.find((m) => m.id === id)?.name ?? "";
  const outcome = getRenameOutcome({ prev, text: input.value(), isKeep });
  writeStore({ name: "renaming", value: null });
  switch (outcome.status) {
    case "renamed":
      queueRowAction({ kind: "renameTo", id, name: outcome.name });
      break;
    case "unchanged":
      break;
    default:
      throw new Error(`unknown rename outcome ${JSON.stringify(outcome)}`);
  }
  cx.notify();
};

// A rename asked for (omnia.desk.renaming) gets its field: made, filled and focused on a timer,
// since a field's state is made outside render (06 change 39: the view's AsyncContext).
/** @param {{ view: any, data: SideData }} params */
const syncRename = ({ view, data }) => {
  const want = /** @type {{ id: string, at: number } | null} */ (readStore("renaming"));
  // Cleared elsewhere (a scene, another copy): the field goes without renaming.
  if (!want && data.rename.id) data.rename = { input: null, id: null, at: data.rename.at };
  if (!want || checking() || !view.asyncCx) return;
  if (data.rename.id === want.id && data.rename.at === want.at) return;
  if (view.isRenamePending) return;
  view.isRenamePending = true;
  view.asyncCx.timer.after(0, (/** @type {any} */ cx) => {
    view.isRenamePending = false;
    const member = readWorld().members.find((m) => m.id === want.id);
    if (!member) {
      writeStore({ name: "renaming", value: null });
      return;
    }
    const input = InputState.new({ value: member.name });
    data.rename = { input, id: want.id, at: want.at };
    input.on("submit", (/** @type {any} */ _e, /** @type {any} */ cx) => finishRename({ data, isKeep: true, cx }));
    input.on("blur", (/** @type {any} */ _e, /** @type {any} */ cx) => finishRename({ data, isKeep: true, cx }));
    input.focus();
    input.set_selected_range({ start: 0, end: member.name.length });
    cx.notify();
  });
};

/** @param {{ ctx: Ctx, id: string, label: string }} params */
const renameField = ({ ctx, id, label }) => {
  const { ui, data } = ctx;
  const { tokens, c } = ui;
  return div().id(`rename-${id}`).flex_1().min_w(0).h(tokens.size.ctlHSm).flex().items_center().px(RENAME_PAD_X)
    .rounded(tokens.radius.sm).border(1).border_color(c.fieldFocus).bg(c.island)
    .key_context(RENAME_CONTEXT)
    .on_action("desk-rename-cancel", (/** @type {any} */ _e, /** @type {any} */ cx) => finishRename({ data, isKeep: false, cx }))
    .on_click((/** @type {any} */ _e, /** @type {any} */ cx) => cx.stop_propagation())
    .tooltip(`Rename ${label}`)
    .child(Input.new(data.rename.input).flex_1().min_w(0).text_size(tokens.type.base).text_color(c.text));
};

// ── Naming a new view in the Agents header (slice 2.10, desk.js secHead naming, finishViewName) ──

const VIEW_NAME_CONTEXT = "DeskViewName";
const VIEW_NAME_KEYS = [{ keystroke: "escape", action: "desk-view-name-cancel", context: VIEW_NAME_CONTEXT }];

// The naming ends: ↵ or leaving keeps a new name, esc the old one; the Agents header keeps the keyboard.
/** @param {{ data: SideData, isKeep: boolean, cx: any }} params */
const endViewName = ({ data, isKeep, cx }) => {
  const { id, input } = data.viewName;
  if (!id || !input) return;
  data.viewName = { input: null, id: null, at: data.viewName.at };
  finishViewName({ id, name: String(input.value()), isKeep });
  data.tree.stop = AGENTS_KEY;
  if (data.tree.handle && !data.tree.handle.is_focused()) data.tree.handle.focus();
  cx.notify();
};

// A view to name (omnia.desk.namingView) gets its field on a timer, filled and selected (as a rename).
/** @param {{ view: any, data: SideData }} params */
const syncViewName = ({ view, data }) => {
  const want = /** @type {{ id: string, at: number, isScene?: boolean } | null} */ (readStore("namingView"));
  if (!want && data.viewName.id) data.viewName = { input: null, id: null, at: data.viewName.at };
  if (!want || checking() || !view.asyncCx) return;
  if (data.viewName.id === want.id && data.viewName.at === want.at) return;
  if (view.isViewNamePending) return;
  view.isViewNamePending = true;
  view.asyncCx.timer.after(0, (/** @type {any} */ cx) => {
    view.isViewNamePending = false;
    const named = readViewList().find((v) => v.id === want.id);
    if (!named) {
      writeStore({ name: "namingView", value: null });
      return;
    }
    const input = InputState.new({ value: named.name });
    data.viewName = { input, id: want.id, at: want.at };
    input.on("submit", (/** @type {any} */ _e, /** @type {any} */ cx) => endViewName({ data, isKeep: true, cx }));
    input.on("blur", (/** @type {any} */ _e, /** @type {any} */ cx) => endViewName({ data, isKeep: true, cx }));
    // A scene's field (isScene) stays unfocused: on a locked screen the window is not key, and a
    // focused field would blur, and end, at once.
    cx.notify();
    if (want.isScene) return;
    input.focus();
    input.set_selected_range({ start: 0, end: named.name.length });
  });
};

// desk.css .sec-h .view-name: 24px, the focus line, bg, the base text size.
/** @param {{ ctx: Ctx }} params */
const viewNameField = ({ ctx }) => {
  const { ui, data } = ctx;
  const { tokens, c } = ui;
  return div().id("view-name").flex_1().min_w(0).h(tokens.size.ctlHSm).flex().items_center().px(tokens.space.s3)
    .rounded(tokens.radius.sm).border(1).border_color(c.fieldFocus).bg(c.island)
    .key_context(VIEW_NAME_CONTEXT)
    .on_action("desk-view-name-cancel", (/** @type {any} */ _e, /** @type {any} */ cx) => endViewName({ data, isKeep: false, cx }))
    .on_click((/** @type {any} */ _e, /** @type {any} */ cx) => cx.stop_propagation())
    .accessibility_label(QUICK_COPY.nameLabel)
    .child(Input.new(data.viewName.input).flex_1().min_w(0).text_size(tokens.type.base).text_color(c.text));
};

// V4 (desk.css .nv-drop): while an agent is dragged, a dashed "+ New view" on the Agents header;
// solid on the bg once the drag is over it.
/** @param {{ ui: Ui, isLit: boolean }} params */
const newViewPill = ({ ui, isLit }) => {
  const { tokens, c } = ui;
  return h_flex().id("nv-drop").flex_none().h(tokens.size.ctlHSm).px(tokens.space.s3).gap(tokens.space.s2).items_center()
    .rounded(tokens.radius.sm).border(1).border_color(c.focusLine).when(!isLit, (el) => el.border_dashed()).when(isLit, (el) => el.bg(c.island))
    .text_size(tokens.type.xs).font_weight(500).text_color(c.action).whitespace_nowrap()
    .child(icon({ name: "plus", size: NV_ICON, color: c.action }))
    .child(QUICK_COPY.newView);
};

// V3 (desk.css .qv-bar): "Quick view, not saved", Discard and Keep, in a dashed box.
/** @param {{ ui: Ui, r: import("../model/sidebar.js").QuickBarRow }} params */
const quickBar = ({ ui, r }) => {
  const { tokens, c } = ui;
  return h_flex().id(r.key).w_full().mt(tokens.space.s1).mb(tokens.space.s2).py(tokens.space.s1).pl(tokens.space.s4).pr(tokens.space.s1)
    .gap(tokens.space.s2).items_center().rounded(tokens.radius.md).border(1).border_dashed().border_color(c.border)
    .role("group").accessibility_label(QUICK_COPY.barLabel)
    .child(div().flex_1().min_w(0).truncate().text_size(tokens.type.xs).text_color(c.textMuted).child(r.text))
    .child(button({ id: "qv-discard", ui, label: QUICK_COPY.discard, variant: "ghost", size: "sm", onClick: (cx) => {
      cx.stop_propagation();
      discardQuickView();
    } }))
    .child(button({ id: "qv-keep", ui, label: QUICK_COPY.keep, size: "sm", onClick: (cx) => {
      cx.stop_propagation();
      keepQuickView();
    } }));
};

// ── Search (slice 2.7, F38 F39; desk.js treeSearch, takeTokens, renderSearchBox) ──

const SEARCH_CONTEXT = "DeskSearch";
// While the field is empty and chips show, ⌫ removes the last chip (desk.js): the field's key
// context switches then, so only then does a binding take ⌫ from the input.
const SEARCH_BACK_CONTEXT = "DeskSearchBack";
const SEARCH_KEYS = [
  { keystroke: "escape", action: "desk-search-escape", context: `${SEARCH_CONTEXT} > Input` },
  { keystroke: "escape", action: "desk-search-escape", context: `${SEARCH_BACK_CONTEXT} > Input` },
  { keystroke: "backspace", action: "desk-search-pop", context: `${SEARCH_BACK_CONTEXT} > Input` },
];
// desk.css .side-search: 20px chips and field line, 3px above and below them while chips show, an
// 18px × on a chip with a 10px icon, a field of 64px at least.
// desk.css .tree-empty: line-height 1.5.
const HINT_LINE = 1.5;
const SEARCH_BOX = { border: 1, line: 20, padY: 3, closeW: 18, closeIcon: 10, inputMinW: 64 };
const FILTER_MENU = "filter:pick";
const LENS_MENU = "lens:";

/** @param {{ data: SideData }} params */
const initSearch = ({ data }) => {
  const input = InputState.new({ placeholder: SEARCH_COPY.placeholder, value: readSearchState().query });
  data.search.input = input;
  input.on("change", (/** @type {any} */ _e, /** @type {any} */ cx) => handleSearchChange({ data, cx }));
  input.on("submit", (/** @type {any} */ _e, /** @type {any} */ cx) => handleSearchEnter({ data, cx }));
  input.on("focus", (/** @type {any} */ _e, /** @type {any} */ cx) => {
    data.search.isFocused = true;
    // The keyboard left the tree: ⌥↑ ⌥↓ step rows again (06 change 134).
    if (readStore("treeFocus") !== null) writeTreeFocus(null);
    cx.notify();
  });
  input.on("blur", (/** @type {any} */ _e, /** @type {any} */ cx) => {
    data.search.isFocused = false;
    cx.notify();
  });
};

// Typing (desk.js input on #search): a token followed by a space becomes a chip; the rest is the query.
/** @param {{ data: SideData, cx: any }} params */
const handleSearchChange = ({ data, cx }) => {
  const input = data.search.input;
  if (!input) return;
  const state = readSearchState();
  const taken = takeTokens({ text: input.value(), tokens: state.tokens, isAll: false, world: readWorld() });
  if (taken.isChanged) input.set_value(taken.text);
  writeSearchState({ query: taken.text.trim(), tokens: taken.tokens });
  cx.notify();
};

// The search is over: the field empties, the tree comes back.
/** @param {{ data: SideData }} params */
const endSearch = ({ data }) => {
  data.search.input?.set_value("");
  clearSearch();
};

// ↵ (desk.js): first a typed token becomes a chip; else the first result opens (an agent onto the
// stage, a terminal as its shell tab); with none, plain text starts New work with it.
/** @param {{ data: SideData, cx: any }} params */
const handleSearchEnter = ({ data, cx }) => {
  const input = data.search.input;
  if (!input) return;
  const state = readSearchState();
  const taken = takeTokens({ text: input.value(), tokens: state.tokens, isAll: true, world: readWorld() });
  if (taken.isChanged) {
    input.set_value(taken.text);
    writeSearchState({ query: taken.text.trim(), tokens: taken.tokens });
    cx.notify();
    return;
  }
  const first = data.tree.rows.find((r) => r.kind === "agent" || r.kind === "terminal");
  if (first?.kind === "agent" || first?.kind === "terminal") {
    endSearch({ data });
    input.blur();
    if (first.kind === "agent") putOnStage({ id: first.id });
    else openShellTab({ term: first.id });
  } else if (state.query && state.tokens.length === 0) {
    endSearch({ data });
    openNewWork({ text: state.query });
  }
  cx.notify();
};

// esc (desk.js): a search clears and the field keeps the
// keyboard; an empty field lets it go.
/** @param {{ data: SideData, cx: any }} params */
const handleSearchEscape = ({ data, cx }) => {
  const input = data.search.input;
  if (!input) return;
  if (isSearching(readSearchState()) || input.value()) endSearch({ data });
  else input.blur();
  cx.notify();
};

// ⌫ in an empty field removes the last chip (desk.js). Text typed meanwhile: the input deletes.
/** @param {{ data: SideData, cx: any }} params */
const handleSearchPop = ({ data, cx }) => {
  const state = readSearchState();
  if (data.search.input?.value() || state.tokens.length === 0) {
    cx.propagate();
    return;
  }
  writeSearchState({ query: state.query, tokens: state.tokens.slice(0, -1) });
  cx.notify();
};

// A chip clicked flips is and is not; its × removes it. The field keeps the keyboard (desk.js).
/** @param {{ data: SideData, index: number, isRemove: boolean, cx: any }} params */
const handleChip = ({ data, index, isRemove, cx }) => {
  cx.stop_propagation();
  const state = readSearchState();
  const tokens = isRemove ? state.tokens.filter((_t, i) => i !== index) : flipToken({ tokens: state.tokens, index });
  writeSearchState({ query: state.query, tokens });
  data.search.input?.focus();
  cx.notify();
};

// Which menu is open (its menu key), or null: its button in the head stays lit.
const readOpenMenu = () => (readStore("menuOverlay") ? /** @type {string | null} */ (readStore("menuKey")) : null);

// The funnel (desk.js openFilter, rulePicker): the field, then its value, in a menu under it.
/** @param {{ ctx: Ctx, cx: any }} params */
const openFilterPicker = ({ ctx, cx }) => {
  cx.stop_propagation();
  ctx.data.tree.pointerMenuAt = Date.now();
  openRowMenu({ menuKey: FILTER_MENU, spot: getMenuSpot({ box: ctx.data.search.filterBox, pointer: null, isEnd: true }) });
};

// ⌘K, the rail's search and a picked filter ask for the field (omnia.desk.searchAsk); the field
// takes the keyboard on a timer, never from render (06 change 39). A search set elsewhere (a scene)
// shows in an idle field.
/** @param {{ view: any, data: SideData, search: import("../model/search.js").SearchState }} params */
const syncSearch = ({ view, data, search }) => {
  const input = data.search.input;
  if (!input || checking() || !view.asyncCx) return;
  if (!data.search.isFocused && input.value().trim() !== search.query && !view.isSearchSyncPending) {
    view.isSearchSyncPending = true;
    view.asyncCx.timer.after(0, (/** @type {any} */ cx) => {
      view.isSearchSyncPending = false;
      const query = readSearchState().query;
      if (!data.search.isFocused && input.value().trim() !== query) input.set_value(query);
      cx.notify();
    });
  }
  const ask = /** @type {{ at?: number, isSelect?: boolean } | null} */ (readStore("searchAsk"));
  const at = Number(ask?.at ?? 0);
  if (at <= data.search.ask) return;
  data.search.ask = at;
  if (Date.now() - at >= ASK_FRESH_MS) return;
  view.asyncCx.timer.after(0, (/** @type {any} */ cx) => {
    input.focus();
    if (ask?.isSelect) input.set_selected_range({ start: 0, end: input.value().length });
    cx.notify();
  });
};

// One filter chip (desk.css .tok): the token, flipped by a click, and its ×.
/** @param {{ ctx: Ctx, rule: import("../model/rules.js").Rule, index: number, world: any }} params */
const chip = ({ ctx, rule, index, world }) => {
  const { ui, data } = ctx;
  const { tokens, c } = ui;
  const radius = tokens.radius.sm;
  const isNot = rule.op === "not";
  const text = tokenText({ rule, world });
  const id = `tok-${index}`;
  const isTextHot = isHovered({ ui, id: `${id}-t` });
  const isXHot = isHovered({ ui, id: `${id}-x` });
  const label = trackHover(div().id(`${id}-t`).relative().h_full().min_w(0).flex().items_center().pl(tokens.space.s3).pr(tokens.space.s1).rounded_l(radius).cursor_pointer()
    .child(hoverLayer({ id: `${id}-t-hover`, ui, isOn: isTextHot, color: c.actionTint, radius }))
    .child(div().relative().min_w(0).truncate().text_color(isTextHot ? c.text : isNot ? c.textMuted : c.text).child(text))
    .tooltip(SEARCH_COPY.chipTip({ text: ruleText({ rule, world }), isNot }))
    .on_click((/** @type {any} */ _e, /** @type {any} */ cx) => handleChip({ data, index, isRemove: false, cx })), { ui, id: `${id}-t` });
  const close = trackHover(div().id(`${id}-x`).relative().flex_none().w(SEARCH_BOX.closeW).h_full().flex().items_center().justify_center().rounded_r(radius).cursor_pointer()
    .child(hoverLayer({ id: `${id}-x-hover`, ui, isOn: isXHot, color: c.actionTint, radius }))
    .child(icon({ name: "x", size: SEARCH_BOX.closeIcon, color: isXHot ? c.text : c.textSubtle }))
    .accessibility_label(SEARCH_COPY.removeChip(text))
    .tooltip(SEARCH_COPY.removeChip(text))
    .on_click((/** @type {any} */ _e, /** @type {any} */ cx) => handleChip({ data, index, isRemove: true, cx })), { ui, id: `${id}-x` });
  return h_flex().id(id).flex_none().h(SEARCH_BOX.line).max_w_full().rounded(radius).bg(isNot ? c.selected : c.actionSubtle)
    .font_family(ui.mono).text_size(tokens.type.xs)
    .child(label)
    .child(close);
};

// The search field (desk.css .side-search): icon, chips, the field, ⌘K while idle, the funnel. It
// grows a line when chips wrap, and the funnel stays at the end of the first; its border lights on hover and takes the focus line (A16, 120ms).
// Filled to its edge like a button, so it reads as tall as the + beside it.
/** @param {{ ctx: Ctx, search: import("../model/search.js").SearchState, world: any }} params */
const searchBox = ({ ctx, search, world }) => {
  const { ui, data } = ctx;
  const { tokens, c } = ui;
  const id = "side-search";
  const radius = tokens.radius.md;
  const input = data.search.input;
  const value = input ? String(input.value()) : search.query;
  const hasTok = search.tokens.length > 0;
  const isFocused = data.search.isFocused;
  const isHover = isHovered({ ui, id });
  const isBack = hasTok && value === "";
  // The placeholder paints in the text color (06 change 57): an empty field draws in fg-muted.
  const field = input
    ? div().id("side-search-field").flex_1().min_w(SEARCH_BOX.inputMinW).h(SEARCH_BOX.line).flex().items_center()
      .accessibility_label(SEARCH_COPY.fieldLabel)
      .key_context(isBack ? SEARCH_BACK_CONTEXT : SEARCH_CONTEXT)
      .on_action("desk-search-escape", (/** @type {any} */ _e, /** @type {any} */ cx) => handleSearchEscape({ data, cx }))
      .on_action("desk-search-pop", (/** @type {any} */ _e, /** @type {any} */ cx) => handleSearchPop({ data, cx }))
      .child(Input.new(input).flex_1().min_w(0).text_size(tokens.type.sm).text_color(value ? c.text : c.textMuted))
    : div().flex_1().min_w(SEARCH_BOX.inputMinW).truncate().text_size(tokens.type.sm).text_color(value ? c.text : c.textMuted).child(value || SEARCH_COPY.placeholder);
  const isKbd = !isFocused && !hasTok && !value;
  // The funnel lights up while its menu is open or a filter is on.
  const isLit = hasTok || isFilterMenu(readOpenMenu());
  const line = tokens.size.ctlH - 2 * SEARCH_BOX.border;
  const from = tokens.size.gutter + SEARCH_BOX.border;
  const inLine = () => h_flex().flex_none().h(line).items_center();
  const filter = div().id("side-filter-box").flex_none().rounded(tokens.radius.sm).when(isLit, (el) => el.bg(c.actionSubtle))
    .on_mouse_down("left", (/** @type {any} */ e) => {
      data.search.filterBox = boxOf(e);
    })
    .child(iconButton({ id: "side-filter", ui, iconName: "filter", size: "sm", idleColor: isLit ? c.action : null, tooltip: SEARCH_COPY.filterTip, onClick: (cx) => openFilterPicker({ ctx, cx }) })
      .accessibility_label(SEARCH_COPY.filterLabel));
  const box = div().id(id).relative().flex_none().w_full().min_h(tokens.size.ctlH).rounded(radius).bg(c.hover).border(1).border_color(isHover || isFocused ? getFieldLine({ ui, isHover, isFocused }) : c.hover).cursor_text()
    .child(h_flex().relative().w_full().items_start()
      .pl(getHeadPad({ size: tokens.size.icon, from })).pr(getEndPad({ size: tokens.size.ctlHSm, from }))
      .child(inLine().mr(getLabelGap({ size: tokens.size.icon })).child(icon({ name: "search", size: tokens.size.icon, color: c.textMuted })))
      .child(h_flex().flex_1().min_w(0).min_h(line).flex_wrap().items_center().gap_x(tokens.space.s2).gap_y(tokens.space.s1).when(hasTok, (el) => el.py(SEARCH_BOX.padY))
        .children(search.tokens.map((rule, index) => chip({ ctx, rule, index, world })))
        .child(field))
      .when(isKbd, (el) => el.child(inLine().mr(tokens.space.s2).child(kbd({ ui, text: "⌘K", color: c.textMuted }))))
      .child(inLine().child(filter)))
    .on_click(() => input?.focus());
  return trackHover(box, { ui, id });
};

// A hint's runs as words in a wrapping row (desk.css .tree-empty: <b> in fg 500, <code> mono xs).
/** @param {{ ui: Ui, runs: import("../model/search.js").TextRun[], key: string }} params */
const hintWords = ({ ui, runs, key }) => {
  const { tokens, c } = ui;
  const words = getTextWords(runs);
  // A bare line height is a multiple of the text size (06 change 53): the comp's 1.5.
  return h_flex().w_full().flex_wrap().items_baseline().line_height(HINT_LINE).children(words.map((w, i) => {
    const el = div().id(`${key}-w${i}`).flex_none().whitespace_nowrap().child(`${w.text}${w.isSpaced ? "\u00a0" : ""}`);
    switch (w.kind) {
      case "strong":
        return el.text_color(c.text).font_weight(500);
      case "code":
        return el.font_family(ui.mono).text_size(tokens.type.xs).text_color(c.textCode);
      case "plain":
        return el;
      default:
        throw new Error(`unknown text run: ${/** @type {any} */ (w).kind}`);
    }
  }));
};

// ── The keyboard tree and multi-select (slice 2.6, desk.js treeKey, selectRow) ──

const TREE_CONTEXT = "DeskTree";
// ⌥↑ ⌥↓ are Desk's row steps in keys.json (mod:gh44-desk); while the tree has the keyboard they move
// the row's team a section instead (desk.js skips stepRow in the tree), so the tree binds them in
// its own, deeper key context. If keys.json still wins, the tab row asks io/tree.js first (treeFocus).
const TREE_KEYS = [
  { keystroke: "alt-up", action: "desk-tree-move-up", context: TREE_CONTEXT },
  { keystroke: "alt-down", action: "desk-tree-move-down", context: TREE_CONTEXT },
];
// The sidebar head above the list (layout #sidehead, 40px): the tree's window origin until the
// pointer has crossed it once.
const SIDEHEAD_PX = 40;
// After a menu the pointer opened, Herdr's "focus" for this copy is not a reason to take the keyboard.
const POINTER_MENU_MS = 60_000;
// A store request (treeAsk, treeReveal) older than this is history, not a request.
const ASK_FRESH_MS = 3000;
// A treeAsk with isMenu opens the row's menu this long after the focus, once heights are measured.
const MENU_ASK_MS = 300;

/** @param {SidebarRow | null | undefined} r */
const agentIdOf = (r) => (r?.kind === "agent" ? r.id : null);

const zoomOf = () => Number(settings()?.zoom ?? 1) || 1;

// The tree took the keyboard (a click on a head, ⌘-click, a key): remember the row, tell the tab row.
/** @param {{ ctx: Ctx, key: string, isKeyboard?: boolean }} params */
const holdTree = ({ ctx, key, isKeyboard = false }) => {
  const tree = ctx.data.tree;
  tree.stop = key;
  tree.isKeyboard = isKeyboard;
  if (tree.handle && !tree.handle.is_focused()) tree.handle.focus();
  writeTreeFocus({ id: agentIdOf(ctx.rows.find((r) => r.key === key)) });
};

// The keyboard left for the stage (an agent, a space, a shell opened): the tree no longer holds it.
/** @param {{ ctx: Ctx }} params */
const leaveTree = ({ ctx }) => {
  ctx.data.tree.isKeyboard = false;
  writeTreeFocus(null);
};

// What a click or ↵ does to a row (desk.js click handlers). A head folds and keeps the keyboard; an
// agent opens and a terminal its shell tab (a plain click drops the selection first), a space or
// worktree New work in it, a closed row reopens: those give the keyboard to the stage.
/** @param {{ ctx: Ctx, r: SidebarRow, cx: any }} params */
const activateRow = ({ ctx, r, cx }) => {
  ctx.data.tree.stop = r.key;
  switch (r.kind) {
    case "section":
    case "machine":
    case "group":
    case "stateGroup":
    case "viewSection":
      toggleFold({ fold: ctx.fold, key: r.foldKey });
      return;
    // Slice 2.8: "n other teams · Show" shows Unsorted in this view (desk.js data-rest-show).
    case "rest":
      setRest({ viewId: r.viewId, rest: "show" });
      return;
    case "space":
      leaveTree({ ctx });
      startInSpace({ space: r.space });
      return;
    case "worktree":
      leaveTree({ ctx });
      startInSpace({ space: r.space, folder: r.folder, isCheckoutRow: true });
      return;
    case "agent":
      leaveTree({ ctx });
      if (ctx.sel.size > 0) clearSelection();
      putOnStage({ id: r.id });
      return;
    case "terminal":
      leaveTree({ ctx });
      if (ctx.sel.size > 0) clearSelection();
      openShellTab({ term: r.id });
      return;
    case "closed":
      leaveTree({ ctx });
      reopen({ ctx, id: r.id, name: r.name, cx });
      return;
    // Search: "Start '…' as new work" (desk.js data-start-text).
    case "start":
      leaveTree({ ctx });
      endSearch({ data: ctx.data });
      openNewWork({ text: r.query });
      return;
    case "empty":
    case "resultHead":
    case "resultGroup":
    case "quickBar":
      return;
    default:
      throw new Error(`unknown sidebar row ${JSON.stringify(r)}`);
  }
};

// ⌘-click, ctrl-click or Space toggle an agent or terminal; ⇧-click selects the visible ones from
// the anchor, or from the open row when nothing is selected yet.
/** @param {{ ctx: Ctx, id: string, key: string, isRange: boolean }} params */
const selectRow = ({ ctx, id, key, isRange }) => {
  const sel = readSelection();
  if (!isRange) {
    writeSelection(toggleSelected({ sel, id }));
    return;
  }
  const open = ctx.rows.find((r) => (r.kind === "agent" || r.kind === "terminal") && r.isCurrent);
  const current = open?.kind === "agent" || open?.kind === "terminal" ? open.id : null;
  const shown = getSelectableRows({ rows: ctx.rows });
  writeSelection(selectRange({ sel, visibleIds: shown.map((x) => x.id), id, current, at: shown.findIndex((x) => x.key === key) }));
};

/** @param {{ ctx: Ctx, r: import("../model/sidebar.js").AgentRow | import("../model/sidebar.js").TerminalRow, cx: any, e: any }} params */
const handleSelectableClick = ({ ctx, r, cx, e }) => {
  // The release of a drag is no click (slice 2.9).
  if (isDragClick(ctx.data.drag)) return;
  const mods = e?.modifiers ?? {};
  if (mods.platform || mods.control || mods.shift) {
    selectRow({ ctx, id: r.id, key: r.key, isRange: Boolean(mods.shift) });
    holdTree({ ctx, key: r.key });
    cx.notify();
    return;
  }
  activateRow({ ctx, r, cx });
};

// The menu of the keyboard's row (⇧F10, the menu key), under the row, left edges lined up (06 change 123).
/** @param {{ ctx: Ctx, r: SidebarRow }} params */
const openKeyMenu = ({ ctx, r }) => {
  const ownKey = "menuKey" in r && typeof r.menuKey === "string" ? r.menuKey : null;
  if (!ownKey) return;
  const menuKey = getSelectionMenuKey({ menuKey: ownKey, ids: readSelection().ids });
  ctx.data.tree.pointerMenuAt = 0;
  openRowMenu({ menuKey, spot: getMenuSpot({ box: rowBoxOf({ ctx, key: r.key }), pointer: null }), ...menuArgsOf({ ctx, menuKey }) });
};

// A pane's scroll handle (round 6 item 5), made in init (model/sidebar.js PANE_KEYS); null under check.
/** @param {{ tree: TreeState, key: string }} params */
const scrollOf = ({ tree, key }) => tree.scrolls?.[key] ?? null;

// Each pane's box down the tree, in window px (model/sidebar.js getPaneBoxes).
/** @param {{ ctx: Ctx, panes: import("../model/sidebar.js").TreePane[] }} params */
const paneBoxesOf = ({ ctx, panes }) => getPaneBoxes({
  panes, paneH: ctx.data.tree.paneH, heights: ctx.data.tree.heights, padTop: treePadTop({ ctx }) * zoomOf(),
});

// A row's box in window points, from the cells' measured heights (06 change 136): its pane's place
// down the tree, then the rows above it in the pane, less the pane's scroll (round 6 item 5).
/** @param {{ ctx: Ctx, key: string }} params */
const rowBoxOf = ({ ctx, key }) => {
  const tree = ctx.data.tree;
  const zoom = zoomOf();
  const { tokens } = ctx.ui;
  const origin = tree.origin ?? { x: 0, y: SIDEHEAD_PX * zoom + tree.topH };
  const panes = getTreePanes(tree.rows);
  const spot = getPaneSpot({ panes, key });
  if (!spot) return null;
  const box = paneBoxesOf({ ctx, panes }).find((b) => b.key === spot.pane.key);
  const isHead = spot.at < 0;
  return getRowBox({
    rows: isHead ? [/** @type {SidebarRow} */ (spot.pane.head)] : spot.pane.rows, key, heights: tree.heights, origin,
    padTop: isHead ? 0 : bodyPadTop({ pane: spot.pane, ui: ctx.ui }), padX: isHead ? tokens.space.s4 : bodyPadLeft({ pane: spot.pane, ui: ctx.ui }), indent: tokens.size.indent, width: tree.width,
    scrollY: isHead ? 0 : scrollOf({ tree, key: spot.pane.key })?.offset().y ?? 0, zoom, before: isHead ? box?.top ?? 0 : box?.bodyTop ?? 0,
  });
};

// The tree's top padding, above its panes: the sections' (desk.css .tree s2). Round 6 item 5:
// Merged's 12px (desk.css .side:not(.sections) .tree) sits inside its pane, so it scrolls with it.
/** @param {{ ctx: Ctx }} params */
const treePadTop = ({ ctx }) => (ctx.rows[0]?.kind === "section" ? ctx.ui.tokens.space.s2 : 0);

// A pane's scroll area's top padding: Merged's and a search's 12px; none under a section head.
/** @param {{ pane: import("../model/sidebar.js").TreePane, ui: Ui }} params */
const bodyPadTop = ({ pane, ui }) => (pane.head ? 0 : ui.tokens.space.s5);

// A pane's scroll area's left padding: a section's groups start their chevron on the fold column, a
// step in from the section's head, and a search's rows line up with them. Merged has no section
// heads, so its groups' chevrons take the heads' column.
/** @param {{ pane: import("../model/sidebar.js").TreePane, ui: Ui }} params */
const bodyPadLeft = ({ pane, ui }) => {
  const isMergedTree = !pane.head && pane.rows[0]?.kind !== "resultHead";
  return (isMergedTree ? SIDE_COLUMNS.head : SIDE_COLUMNS.fold) - TREE_GRID.mark - ui.tokens.size.iconSm / 2;
};

// Show a row: scroll its pane to it (desk.js scrollIntoView nearest). A pane's scroll area's
// children are its rows, one each, so the row's index there is the child's. A head does not scroll.
/** @param {{ ctx: Ctx, key: string }} params */
const revealRow = ({ ctx, key }) => {
  const spot = getPaneSpot({ panes: getTreePanes(ctx.rows), key });
  if (spot && spot.at >= 0) scrollOf({ tree: ctx.data.tree, key: spot.pane.key })?.scroll_to_item(spot.at);
};

// Move the keyboard to a row and scroll it into view.
/** @param {{ ctx: Ctx, key: string | null }} params */
const goTo = ({ ctx, key }) => {
  if (!key) return;
  ctx.data.tree.stop = key;
  revealRow({ ctx, key });
};

// One key on the tree (desk.js treeKey). Returns whether the tree used it.
/** @param {{ ctx: Ctx, keystroke: string, keyChar?: string | null, modifiers?: any, cx: any }} params */
const handleTreeKey = ({ ctx, keystroke, keyChar = null, modifiers = {}, cx }) => {
  const { data, rows } = ctx;
  const tree = data.tree;
  // The rename field inside the tree has its own keys.
  if (data.rename.id) return false;
  const key = getTreeStop({ rows, stop: tree.stop });
  const r = rows.find((x) => x.key === key) ?? null;
  /** @param {import("../model/treeNav.js").TreeMove} move */
  const apply = (move) => {
    switch (move.kind) {
      case "fold":
      case "unfold":
        toggleFold({ fold: ctx.fold, key: move.foldKey });
        return;
      case "go":
        goTo({ ctx, key: move.key });
        return;
      case "none":
        return;
      default:
        throw new Error(`unknown tree move ${JSON.stringify(move)}`);
    }
  };
  switch (keystroke) {
    case "down":
      goTo({ ctx, key: stepTree({ rows, key, step: "next" }) });
      break;
    case "up":
      goTo({ ctx, key: stepTree({ rows, key, step: "prev" }) });
      break;
    case "home":
      goTo({ ctx, key: stepTree({ rows, key, step: "home" }) });
      break;
    case "end":
      goTo({ ctx, key: stepTree({ rows, key, step: "end" }) });
      break;
    case "right":
      apply(getRightMove({ rows, key }));
      break;
    case "left":
      apply(getLeftMove({ rows, key }));
      break;
    case "enter":
      if (!r) return false;
      activateRow({ ctx, r, cx });
      cx.notify();
      return true;
    case "space":
      if (!r) return false;
      if (r.kind !== "agent" && r.kind !== "terminal") {
        activateRow({ ctx, r, cx });
        cx.notify();
        return true;
      }
      selectRow({ ctx, id: r.id, key: r.key, isRange: false });
      break;
    case "f2":
      if (r?.kind !== "agent") return false;
      startRename(r.id);
      break;
    case "shift-f10":
    case "menu":
      if (!r) return false;
      openKeyMenu({ ctx, r });
      break;
    case "alt-up":
    case "alt-down":
      if (r?.kind !== "agent") return false;
      moveTeamSection({ id: r.id, dir: keystroke === "alt-up" ? -1 : 1 });
      break;
    case "escape":
      // esc clears the selection; with none, it goes on to the tab row's esc (one layer each,
      // desk.js order).
      if (!clearSelection()) return false;
      break;
    case "tab":
    case "shift-tab":
      leaveTree({ ctx });
      cx.notify();
      return false;
    default: {
      if (!isTypeAheadKey({ keyChar, modifiers })) return false;
      tree.buffer += String(keyChar).toLowerCase();
      tree.bufferGen += 1;
      const gen = tree.bufferGen;
      cx.timer.after(TYPE_AHEAD_MS, () => {
        if (tree.bufferGen === gen) tree.buffer = "";
      });
      goTo({ ctx, key: getTypeAheadKey({ rows, key, buffer: tree.buffer }) });
    }
  }
  tree.isKeyboard = true;
  writeTreeFocus({ id: agentIdOf(rows.find((x) => x.key === tree.stop)) });
  cx.notify();
  return true;
};

// Herdr's "focus" for this copy (pane.go onto it, or a popup over it closed): the tree takes the
// keyboard where it was, unless the pointer opened that popup (it acted on a row with the mouse).
/** @param {{ view: any, cx: any }} params */
export const handleFocus = ({ view, cx }) => {
  const data = dataOf(view);
  const tree = data.tree;
  if (!tree.handle) return;
  // The search field has the keyboard, or a picked filter just asked for it (slice 2.7).
  const searchAt = Number(/** @type {{ at?: number } | null} */ (readStore("searchAsk"))?.at ?? 0);
  if (data.search.isFocused || Date.now() - searchAt < ASK_FRESH_MS) return;
  if (Date.now() - tree.pointerMenuAt < POINTER_MENU_MS) {
    tree.pointerMenuAt = 0;
    return;
  }
  tree.handle.focus();
  tree.isKeyboard = true;
  writeTreeFocus({ id: agentIdOf(tree.rows.find((r) => r.key === getTreeStop({ rows: tree.rows, stop: tree.stop }))) });
  cx.notify();
};

// Requests other parts left in the store: take the keyboard (treeAsk), show a row (treeReveal,
// ⌥↑ ⌥↓ from outside the tree). Focus moves on a timer, never from render (06 change 39).
/** @param {{ view: any, ctx: Ctx }} params */
const syncTreeAsks = ({ view, ctx }) => {
  const tree = ctx.data.tree;
  const now = Date.now();
  const reveal = /** @type {{ id?: string, at?: number } | null} */ (readStore("treeReveal"));
  const revealAt = Number(reveal?.at ?? 0);
  if (revealAt > tree.reveal) {
    tree.reveal = revealAt;
    const at = ctx.rows.findIndex((r) => r.kind === "agent" && r.id === reveal?.id);
    if (now - revealAt < ASK_FRESH_MS && at >= 0) {
      tree.stop = ctx.rows[at].key;
      revealRow({ ctx, key: tree.stop });
    }
  }
  const ask = /** @type {{ key?: string | null, at?: number, isMenu?: boolean } | null} */ (readStore("treeAsk"));
  const askAt = Number(ask?.at ?? 0);
  if (askAt <= tree.ask || checking() || !view.asyncCx || !tree.handle) return;
  tree.ask = askAt;
  if (now - askAt >= ASK_FRESH_MS) return;
  view.asyncCx.timer.after(0, (/** @type {any} */ cx) => {
    if (ask?.key) goTo({ ctx, key: ask.key });
    tree.handle.focus();
    tree.isKeyboard = true;
    const r = ctx.rows.find((x) => x.key === getTreeStop({ rows: ctx.rows, stop: tree.stop }));
    writeTreeFocus({ id: agentIdOf(r) });
    // A scene's ⇧F10: the row's menu as the keyboard opens it, once the cells have their heights.
    if (ask?.isMenu && r) cx.timer.after(MENU_ASK_MS, () => openKeyMenu({ ctx, r }));
    cx.notify();
  });
};

// The bar under the tree at two or more selected rows (desk.js renderSelBar, desk.css .selbar).
/** @param {{ ui: Ui, ids: string[], side: string, data: SideData }} params */
const selBar = ({ ui, ids, side, data }) => {
  const { tokens, c } = ui;
  const bar = getSelBar({ count: ids.length, side, terminalCount: countSelectedTerminals(ids) });
  if (!bar.isShown) return null;
  /** @param {"move" | "pin" | "close"} act @param {string} label */
  const act = (act, label) => {
    const el = button({ id: `sel-${act}`, ui, label, variant: "ghost", size: "sm", onClick: () => runSelAction(act, { spot: getMenuSpot({ box: data.moveBox, pointer: null }) }) });
    // Move's menu opens under it (slice 2.8, desk.js selAction move).
    return act === "move" ? div().id("sel-move-box").flex_none().on_mouse_down("left", (/** @type {any} */ e) => {
      data.moveBox = boxOf(e);
    }).child(el) : el;
  };
  return h_flex().id("selbar").flex_none().w_full().items_center().gap(tokens.space.s1).py(tokens.space.s3).px(tokens.space.s4)
    .border_t(1).border_color(c.hairline).bg(c.chrome)
    .on_mouse_down("left", (/** @type {any} */ e) => keepSelection({ data, e }))
    .child(div().flex_none().pl(tokens.space.s2).pr(tokens.space.s3).whitespace_nowrap().text_size(tokens.type.xs).font_weight(600).text_color(c.text).child(bar.text))
    .when(bar.hasMove, (el) => el.child(act("move", TREE_COPY.move)))
    .when(bar.hasPin, (el) => el.child(act("pin", TREE_COPY.pin)))
    .child(act("close", TREE_COPY.close))
    .child(div().flex_1())
    .child(iconButton({ id: "sel-clear", ui, iconName: "x", size: "sm", tooltip: TREE_COPY.clearTip, onClick: () => runSelAction("clear") })
      .accessibility_label(TREE_COPY.clear));
};

/** @param {{ ctx: Ctx, r: SidebarRow }} params */
const drawRow = ({ ctx, r }) => {
  const { ui } = ctx;
  const { tokens, c } = ui;
  switch (r.kind) {
    case "section":
      return null; // sections are drawn as wrappers (drawTree)
    case "machine":
      return groupHead({
        ctx, id: r.key, foldKey: r.foldKey, isOpen: r.isOpen, name: r.name, menuKey: r.menuKey,
        lead: icon({ name: r.icon, size: tokens.size.icon, color: c.textSubtle }),
        after: r.sub ? mono({ ui, text: r.sub, color: c.textSubtle }) : null,
        tail: r.isOnline ? dot({ color: c.done, size: tokens.size.dotBadge }).id(`${r.key}-online`).mr(getEndPad({ size: tokens.size.dotBadge, from: rowEndOf(ui) })).tooltip("Connected") : null,
      });
    case "space":
      return itemRow({
        ctx, id: r.key, guide: r.guide, depth: r.depth, isCurrent: r.isCurrent, tooltip: r.tooltip, menuKey: r.menuKey,
        lead: spaceLead({ ui, hue: r.hue }),
        name: h_flex().min_w(0).items_center().gap(tokens.space.s3)
          .child(div().min_w(0).truncate().text_size(tokens.type.base).text_color(c.text).child(r.name))
          .when(r.count > 0, (el) => el.child(badge({ ui, n: r.count, color: subtleOn({ ui, id: r.key, isActive: r.isCurrent }) }))),
        tail: [
          ...(r.behind > 0 ? [mono({ ui, text: `↓${r.behind}`, color: subtleOn({ ui, id: r.key, isActive: r.isCurrent }) }).id(`${r.key}-behind`).tooltip(COPY.behindTip(r.behind))] : []),
        ],
        twistyEl: r.hasTwisty && r.foldKey ? twisty({ ctx, id: `${r.key}-disc`, foldKey: r.foldKey, isOpen: r.isOpen, tooltip: COPY.foldWorktrees(r.name) }) : null,
        // Round 8 item 8: the release of a drag of its space is no click.
        onClick: (cx) => { if (!isDragClick(ctx.data.drag)) activateRow({ ctx, r, cx }); },
      });
    case "worktree":
      return itemRow({
        ctx, id: r.key, guide: r.guide, depth: r.depth, tooltip: r.tooltip, menuKey: r.menuKey,
        lead: icon({ name: r.isMain ? "checkout" : "worktree", size: tokens.size.icon, color: c.textSubtle }),
        name: div().min_w(0).truncate().font_family(ui.mono).text_size(tokens.type.sm).text_color(r.isCurrent ? c.text : c.textMuted).child(r.branch),
        onClick: (cx) => activateRow({ ctx, r, cx }),
      });
    // Round 5: a worktree's space nests under its checkout's, a worktree for its mark, in the same
    // quiet colors as its row in Spaces. A space's state stands beside its folder in every icon style
    // (a folder has no room for it); on Logos an open one leaves it to its rows.
    case "group":
      return div().id(`${r.key}-at`).w_full().flex_none().pl(insetOf({ ui, guide: r.guide, depth: r.depth }))
        .child(groupHead({
          ctx, id: r.key, foldKey: r.foldKey, isOpen: r.isOpen, name: r.name, count: r.count, tooltip: r.tooltip, menuKey: r.menuKey,
          tone: r.isWorktree ? "muted" : "text",
          lead: r.isWorktree
            ? markedLead({ ui, id: r.key, lead: icon({ name: "worktree", size: tokens.size.icon, color: c.textSubtle }), state: r.urgent })
            : withStateMark({ id: r.key, lead: spaceLead({ ui, hue: r.hue }), state: r.isOpen && isLogosOn() ? null : r.mark, tokens, motion: ui.motion }),
          tail: isLogosOn() ? null : urgentGlyph({ ui, state: r.urgent, id: `${r.key}-urgent` }),
        }));
    case "stateGroup":
      // Needs you and Blocked in their state's text color. By status and Unsorted wear a neutral
      // square with their state's mark (gh44-agents statusMark, sectionMark), Pinned a pin; their
      // rows hang off its middle (model/treeGuides.js).
      return groupHead({
        ctx, id: r.key, foldKey: r.foldKey, isOpen: r.isOpen, name: r.name, count: r.count, tone: r.tone ?? "text", menuKey: r.menuKey,
        lead: r.icon ? icon({ name: r.icon, size: tokens.size.icon, color: c.textSubtle })
          : r.family ? familyMark({ id: `${r.key}-tile`, kind: r.family, size: tokens.size.spaceTile, motion: ui.motion })
          : r.hasTile && r.mark && isLogosOn() ? stateMark({ id: `${r.key}-tile`, state: r.mark, tokens, motion: ui.motion })
          : r.hasTile ? spaceMark({ id: `${r.key}-tile`, color: c.textSubtle, state: r.mark, size: tokens.size.spaceTile, motion: ui.motion }) : null,
      });
    // Slice 2.8: a custom view's section (desk.js treeView sectionHTML): a square in its color, as a
    // space group's. What fills it is in its tooltip; a right-click opens its menu (rules, Edit view…).
    case "viewSection":
      return div().id(`${r.key}-at`).w_full().flex_none().pl(insetOf({ ui, guide: r.guide, depth: r.depth }))
        .child(groupHead({
          ctx, id: r.key, foldKey: r.foldKey, isOpen: r.isOpen, name: r.name, count: r.count, tooltip: r.tooltip, menuKey: r.menuKey,
          lead: markedLead({ ui, id: r.key, lead: tileOf({ ui, id: r.key, hue: r.hue, state: r.mark, isBare: r.isBare }), state: r.isOpen ? null : r.mark }),
        }));
    // desk.css .rest-row: "n other teams" subtle, "Show" in the action color on the right.
    case "rest":
      return row({
        id: r.key, ui, indent: ROW_PAD.lead, gap: tokens.space.s4, isFocused: ctx.keyRow === r.key,
        onClick: (cx) => activateRow({ ctx, r, cx }),
        children: [
          div().flex_1().min_w(0).truncate().text_size(tokens.type.sm).text_color(isHovered({ ui, id: r.key }) ? c.text : c.textSubtle).child(r.text),
          div().flex_none().text_size(tokens.type.xs).text_color(c.action).child(r.action),
        ],
      });
    case "agent": {
      // By leader: a folded lead's head counts the agents under it, as every folded group does.
      const count = getShownCount({ count: r.count ?? null, isOpen: r.isOpen });
      const isSel = ctx.sel.has(r.id);
      const isBright = r.isCurrent || r.isOnDesk || isSel;
      const name = h_flex().min_w(0).items_center()
        .child(div().min_w(0).truncate().text_size(tokens.type.base).font_weight(r.isLead ? 600 : 400)
          .text_color(isBright || isHovered({ ui, id: r.key }) ? c.text : c.textMuted).child(r.label))
        .when(count !== null, (el) => el.child(div().flex_none().ml(tokens.space.s3)
          .child(badge({ ui, n: count ?? 0, color: subtleOn({ ui, id: r.key, isActive: isBright }) }))));
      const sub = r.sub
        ? h_flex().w_full().min_w(0).mt(tokens.space.s1).pl(tokens.size.glyph + tokens.space.s3 + (isLogosOn() ? tokens.space.s2 + LOGO_SIZE.mark : 0)).items_center().gap(tokens.space.s3)
          .when(Boolean(r.sub.reason), (el) => el.child(tag({ ui, label: r.sub?.reason ?? "", tone: "needs" })))
          .child(div().flex_1().min_w(0).truncate().text_size(tokens.type.xs).text_color(subtleOn({ ui, id: r.key, isActive: r.isCurrent || isSel })).child(r.sub.msg))
        : null;
      const isRenaming = ctx.data.rename.id === r.id && ctx.data.rename.input !== null;
      return itemRow({
        ctx, id: r.key, guide: r.guide, depth: r.depth, isCurrent: r.isCurrent, isSel, tooltip: isRenaming ? null : r.tooltip,
        menuKey: isRenaming ? null : r.menuKey,
        lead: agentGlyph({ ui, r }),
        name: isRenaming ? renameField({ ctx, id: r.id, label: r.label }) : name, sub: isRenaming ? null : sub,
        tail: isRenaming ? [] : [
          // Distill (round 4): the space name as quiet text, no pill, capped so the title keeps the room.
          ...(r.chip ? [div().flex_none().max_w(CHIP_MAX_W).truncate().text_size(tokens.type.xs).text_color(subtleOn({ ui, id: r.key, isActive: r.isCurrent || isSel })).child(r.chip)] : []),
          // The time in its state, last on every row: in the state's color while it waits, quiet otherwise.
          ...(r.since ? [mono({ ui, text: r.since, color: r.sinceTone === null ? subtleOn({ ui, id: r.key, isActive: r.isCurrent || isSel }) : r.sinceTone === "blocked" ? c.blockedText : c.needsText })] : []),
        ],
        twistyEl: r.hasTwisty && r.foldKey ? twisty({ ctx, id: `${r.key}-disc`, foldKey: r.foldKey, isOpen: r.isOpen, tooltip: COPY.foldTeam(r.label), shift: isLogosOn() && (r.guide?.inset ?? 0) > 0 ? LOGO_TWISTY_SHIFT : 0 }) : null,
        onClick: isRenaming ? null : (cx, e) => handleSelectableClick({ ctx, r, cx, e }),
        dragId: isRenaming ? null : r.id, isSelectable: !isRenaming,
      });
    }
    case "terminal": {
      const isSel = ctx.sel.has(r.id);
      return itemRow({
        ctx, id: r.key, guide: r.guide, depth: r.depth, isCurrent: r.isCurrent, isSel, isSelectable: true, tooltip: r.cmd || null, menuKey: r.menuKey,
        lead: icon({ name: "terminal", size: tokens.size.icon, color: c.textSubtle }),
        name: div().min_w(0).truncate().font_family(ui.mono).text_size(tokens.type.sm).text_color(r.isCurrent || isSel || isHovered({ ui, id: r.key }) ? c.text : c.textMuted).child(r.name),
        // The chip steps off the row's fill: surface is too close to a tinted row's.
        tail: r.ports.map((port) => div().flex_none().px(PORT_CHIP.px).py(PORT_CHIP.py).rounded(tokens.radius.sm).bg(r.isCurrent ? c.surface : c.selected)
          .font_family(ui.mono).text_size(tokens.type.xs).text_color(r.isCurrent ? c.onActive : c.textMuted).child(`:${port}`)),
        // A plain terminal opens as a shell tab (slice 3.6, desk.js openShell); not on a drag's release.
        onClick: (cx, e) => handleSelectableClick({ ctx, r, cx, e }),
      });
    }
    // Round 9: a closed lead with its closed team under it on tree lines, as the live tree. The
    // restore icon restores (a lead: its whole team); a click on the name restores nothing.
    case "closed": {
      const isHot = isHovered({ ui, id: r.key });
      const color = isHot ? c.text : c.rowSubtle;
      const restoreId = `${r.key}-restore`;
      return itemRow({
        ctx, id: r.key, guide: r.guide, depth: r.depth, menuKey: r.menuKey,
        lead: isLogosOn() ? logoMark({ id: `${r.key}-icon`, logo: CLOSED_LOGO, tokens, isLead: r.isLead, isClosed: true })
          : lifted(crewMark({ id: `${r.key}-icon`, state: "closed", size: tokens.size.glyph, motion: ui.motion })),
        name: div().min_w(0).truncate().text_size(tokens.type.sm).font_weight(r.isLead ? 600 : 400).text_color(color).child(r.name),
        tail: [
          mono({ ui, text: r.ago, color }),
          // A glyph-tall box, so the 24px button keeps the row at its 28px.
          div().flex_none().h(tokens.size.glyph).flex().items_center().mr(getEndPad({ size: tokens.size.ctlHSm, from: rowEndOf(ui) })).child(iconButton({
            id: restoreId, ui, iconName: "restore", size: "sm", ariaLabel: COPY.restore(r.name),
            tooltip: r.count > 1 ? COPY.restoreTeam(r.count) : COPY.restoreOne,
            onClick: (cx) => reopen({ ctx, id: r.id, name: r.name, cx }),
          })),
        ],
      });
    }
    // Round 4 item 7: a tree hint is one quiet line at row height, its text where a row's glyph
    // starts, the rest in its tooltip (an empty section's "Drag agents here" is a drop target too).
    // Search's hints keep their wrapped words. A bare line_height is a multiple of the text size
    // (06 change 53): the 18 this row had drew a 216px block.
    case "empty": {
      const box = div().id(`${r.key}-in`).relative().w_full().min_w(0).pl(r.guide?.iconPad ?? ROW_PAD.lead).pr(tokens.space.s3).text_size(tokens.type.sm).text_color(c.textSubtle)
        .when(ctx.held !== null, (el) => el.children(dropLayers({ ui, id: r.key, isLit: isDropLit({ held: ctx.held, key: r.key }), radius: tokens.radius.sm })))
        .when(Boolean(r.runs), (el) => el.py(tokens.space.s4).child(hintWords({ ui, runs: r.runs ?? [], key: r.key })))
        .when(!r.runs, (el) => el.h(tokens.size.rowH).flex().items_center().child(div().relative().min_w(0).truncate().child(r.text)))
        .when(Boolean(r.tooltip), (el) => el.tooltip(r.tooltip ?? ""));
      return div().id(`${r.key}-at`).w_full().flex_none().pl(insetOf({ ui, guide: r.guide, depth: r.depth })).child(box);
    }
    // Search (desk.css .res-h): "n agents match", and Save as view on the right in Sections (slice 2.10).
    case "resultHead":
      return h_flex().w_full().min_h(tokens.size.rowH).mb(tokens.space.s2).pl(ROW_PAD.lead).items_center().gap(tokens.space.s3)
        .text_size(tokens.type.sm).text_color(c.textMuted).child(div().flex_1().min_w(0).truncate().child(r.text))
        .when(r.hasSave, (el) => el.child(button({
          id: "save-filter", ui, label: SEARCH_COPY.saveAsView, iconName: "views", size: "sm", tooltip: SEARCH_COPY.saveTip,
          onClick: (cx) => {
            cx.stop_propagation();
            leaveTree({ ctx });
            ctx.data.search.input?.set_value("");
            saveSearchAsView();
          },
        })));
    case "quickBar":
      return quickBar({ ui, r });
    // Search's Agents and Terminals heads (desk.js treeSearch: a .grp-h.state-h that is no button).
    case "resultGroup":
      return h_flex().w_full().h(tokens.size.rowH).pl(ROW_PAD.lead).pr(tokens.space.s3).items_center().gap(tokens.space.s3)
        .child(div().min_w(0).truncate().text_size(tokens.type.base).text_color(c.textMuted).child(r.name))
        .child(div().flex_1())
        .when(r.count !== null, (el) => el.child(mono({ ui, text: String(r.count), color: c.textSubtle })));
    case "start":
      return row({
        id: r.key, ui, indent: ROW_PAD.lead, isFocused: ctx.keyRow === r.key,
        onClick: (cx) => activateRow({ ctx, r, cx }),
        children: [
          icon({ name: "plus", size: tokens.size.icon, color: c.action }),
          div().flex_1().min_w(0).truncate().text_size(tokens.type.sm).text_color(c.text).child(r.text),
        ],
      });
    default:
      throw new Error(`unknown sidebar row ${JSON.stringify(r)}`);
  }
};

// The Agents head's one view control: the view's name and a chevron, its menu under it (slice 2.8,
// desk.js openMenu). It stays lit while that menu is open.
/** @param {{ ctx: Ctx, name: string }} params */
const viewPicker = ({ ctx, name }) => {
  const { ui, data } = ctx;
  const { tokens, c } = ui;
  const id = "view-menu";
  const radius = tokens.radius.sm;
  const isOpen = isViewMenu(readOpenMenu());
  const isHover = isHovered({ ui, id });
  const color = isOpen || isHover ? c.text : c.textMuted;
  return trackHover(div().id(id).relative().flex_initial().min_w(0).max_w(VIEW_PICK_W).h(tokens.size.ctlHSm).rounded(radius).cursor_pointer()
    .role("button").accessibility_label(COPY.viewLabel(name)).tooltip(COPY.viewTip)
    .child(hoverLayer({ id: `${id}-on`, ui, isOn: isOpen, color: c.selected, radius }))
    .child(hoverLayer({ id: `${id}-hover`, ui, isOn: isHover && !isOpen, color: c.hover, radius }))
    .child(h_flex().relative().h_full().min_w(0).items_center().gap(tokens.space.s2).pl(tokens.space.s4)
      .pr(getEndPad({ size: tokens.size.iconSm, from: tokens.size.gutter }))
      .child(div().min_w(0).truncate().text_size(tokens.type.sm).text_color(color).child(name))
      .child(icon({ name: "down", size: tokens.size.iconSm, color })))
    .on_mouse_down("left", (/** @type {any} */ e) => {
      data.viewBox = boxOf(e);
    })
    .on_click((/** @type {any} */ _e, /** @type {any} */ cx) => {
      cx.stop_propagation();
      data.tree.pointerMenuAt = Date.now();
      openRowMenu({ menuKey: LENS_MENU, spot: getMenuSpot({ box: data.viewBox, pointer: null, isEnd: true }) });
    }), { ui, id });
};

// A section head (desk.css .sec-h): chevron, the title, and on Agents the view control. While a new
// view is named, or an agent is dragged, the name field or the New view pill takes the control's place.
/** @param {{ ctx: Ctx, r: import("../model/sidebar.js").SectionRow }} params */
const sectionHead = ({ ctx, r }) => {
  const { ui, fold } = ctx;
  const { tokens, c } = ui;
  // Slice 2.10: the Agents header names a new view in place, and takes a dragged agent as a new view.
  const isNaming = r.hasViewMenu && ctx.data.viewName.input !== null && readStore("namingView") !== null;
  const isNewViewDrop = r.hasViewMenu && ctx.held !== null;
  const isLit = isNewViewDrop && isDropLit({ held: ctx.held, key: r.key });
  return h_flex().w_full().relative().items_center().gap(tokens.space.s2)
    .when(isNewViewDrop, (el) => el.children(dropLayers({ ui, id: r.key, isLit, radius: tokens.radius.sm })))
    .child(div().when(!isNaming, (el) => el.flex_1()).when(isNaming, (el) => el.flex_none()).min_w(r.hasViewMenu ? TITLE_MIN_W : 0).child(row({
      id: r.key, ui, indent: getHeadPad({ size: tokens.size.iconSm, from: tokens.size.gutter }), gap: getLabelGap({ size: tokens.size.iconSm }), isFocused: ctx.keyRow === r.key,
      onClick: () => {
        holdTree({ ctx, key: r.key });
        toggleFold({ fold, key: r.foldKey });
      },
      children: [
        chevron({ id: `${r.key}-chev`, ui, isOpen: r.isOpen }),
        div().text_size(tokens.type.base).font_weight(600).text_color(c.text).child(r.title),
      ],
    })))
    .when(isNaming, (el) => el.child(viewNameField({ ctx })))
    .when(isNewViewDrop, (el) => el.child(newViewPill({ ui, isLit })))
    .when(r.hasViewMenu && !isNaming && !isNewViewDrop, (el) => el.child(viewPicker({ ctx, name: r.sub ?? "" })));
};

// A cell's measured height: kept, and a change of a pixel or more draws the tree again, so the
// sections' split (drawPanes) uses it (round 6 item 5).
/** @param {{ heights: Record<string, number>, key: string, height: number, cx: any }} params */
const cellHeightOn = ({ heights, key, height, cx }) => {
  const was = heights[key];
  heights[key] = height;
  if (was === undefined || Math.abs(was - height) >= 1) cx?.notify();
};

// Rows into cells, one per row, so the keyboard's row is its pane's scroll area's child of the same
// index there (ScrollHandle.scroll_to_item; drawPanes). A section head's cell carries its section's top padding and the
// hairline above it, the section's last cell its bottom padding (desk.css .sec: s3 each way, the
// body s1 under the head); rows stand 2px apart, so two lit ones never touch,
// and a group starts 4px below the one before it. Merged has no section rows: its groups stand in the tree as they are. Each cell
// reports its height, for the box of a menu ⇧F10 opens.
/** @param {{ ctx: Ctx, rows: SidebarRow[] }} params */
const drawTree = ({ ctx, rows }) => {
  const { tokens, c } = ctx.ui;
  const heights = ctx.data.tree.heights;
  const isSections = rows[0]?.kind === "section";
  return rows.map((r, i) => {
    const next = rows[i + 1];
    const isSectionEnd = isSections && (!next || next.kind === "section");
    const prev = rows[i - 1];
    const isGroupStart = (r.kind === "group" || r.kind === "stateGroup" || r.kind === "machine" || r.kind === "viewSection");
    // The first row under a section's head has the head's own padding.
    const isSpaced = r.kind !== "section" && Boolean(prev) && prev.kind !== "section";
    const drawn = r.kind === "section" ? sectionHead({ ctx, r }) : drawRow({ ctx, r });
    const padTop = !isSpaced ? 0 : isGroupStart ? tokens.space.s2 : tokens.space.s1;
    const cell = div().id(`cell-${r.key}`).relative().w_full().flex_none()
      .when(r.kind === "section", (el) => el.pt(tokens.space.s3).when(!r.isFirst, (x) => x.border_t(1).border_color(c.hairline))
        .when(!isSectionEnd, (x) => x.pb(tokens.space.s1)))
      .when(padTop > 0, (el) => el.pt(padTop))
      .when(isSectionEnd, (el) => el.pb(tokens.space.s3))
      .on_size_change((/** @type {{ height: number }} */ size, /** @type {any} */ cx) => cellHeightOn({ heights, key: r.key, height: size.height, cx }))
      .child(drawn)
      .children(treeLines({ ui: ctx.ui, guide: r.guide, padTop }));
    return withDropTarget(cell, { drag: ctx.data.drag, held: ctx.held, row: r, ui: ctx.ui });
  });
};

// Round 6 item 5 (r6-sections-dock.png, as gh44-omnia's sidebar lists): the cells in panes
// (model/sidebar.js getTreePanes). A section's head stays put and an open section's rows scroll
// inside it. The last open section takes the free height, so the folded sections after it dock at
// the bottom, right above the footer; an open section before it gets its fair part of the room
// from its rows' measured heights (model/sidebar.js getPaneHeights): all of its rows when they fit,
// else an even share, and it scrolls past that. Until the tree is measured (the first draw) it
// takes its rows' height up to a half (two open) or a third (three). A folded section is its head.
// Merged and a search are one pane that fills the tree. A cell or the tree changing height draws
// the tree again (cellHeightOn), so the split follows rows that come, go or wrap. A section resized
// by hand keeps that height (parts/sidebarSplit.js); its grip is on the next section's top edge.
/** @param {{ ctx: Ctx, rows: SidebarRow[] }} params */
const drawPanes = ({ ctx, rows }) => {
  const { tokens } = ctx.ui;
  const tree = ctx.data.tree;
  const cells = drawTree({ ctx, rows });
  const cellOf = new Map(rows.map((r, i) => [r.key, cells[i]]));
  const panes = getTreePanes(rows);
  const openCount = panes.filter((p) => p.isOpen).length;
  const zoom = zoomOf();
  const padOf = (/** @type {import("../model/sidebar.js").TreePane} */ p, /** @type {number} */ i) => bodyPadTop({ pane: p, ui: ctx.ui }) + (i === panes.length - 1 ? tokens.space.s6 : 0);
  const sized = getPaneHeights({
    panes, heights: tree.heights, pads: Object.fromEntries(panes.map((p, i) => [p.key, padOf(p, i) * zoom])),
    avail: tree.height > 0 ? tree.height - treePadTop({ ctx }) * zoom : 0, rowH: tokens.size.rowH * zoom, fixed: readSplitHeights({ tree, zoom }),
  });
  return panes.map((pane, i) => {
    const fixed = sized[pane.key];
    const scroll = scrollOf({ tree, key: pane.key });
    let body = v_flex().id(`body-${pane.key}`).w_full().min_h(0).overflow_y_scrollbar().overflow_x_hidden().pl(bodyPadLeft({ pane, ui: ctx.ui })).pr(tokens.space.s4)
      .pt(bodyPadTop({ pane, ui: ctx.ui }))
      .when(!pane.head, (el) => el.flex_1())
      .when(Boolean(pane.head), (el) => el.flex_auto())
      .when(i === panes.length - 1, (el) => el.pb(tokens.space.s6))
      .children(pane.rows.map((r) => cellOf.get(r.key)));
    if (scroll) body = body.track_scroll(scroll);
    const head = pane.head ? div().id(`head-${pane.key}`).w_full().flex_none().px(tokens.space.s4).child(cellOf.get(pane.head.key)) : null;
    const grip = splitGrip({ ui: ctx.ui, tree, panes, index: i });
    return v_flex().id(`pane-${pane.key}`).relative().w_full()
      .on_size_change((/** @type {{ height: number }} */ size) => {
        tree.paneH[pane.key] = size.height;
      })
      .when(!pane.head, (el) => el.flex_1().min_h(0))
      .when(Boolean(pane.head) && pane.isLastOpen, (el) => el.flex_1().min_h(0))
      .when(Boolean(pane.head) && pane.isOpen && !pane.isLastOpen && fixed !== undefined, (el) => el.h(fixed / zoom).flex_none())
      .when(Boolean(pane.head) && pane.isOpen && !pane.isLastOpen && fixed === undefined, (el) => (openCount > 2 ? el.max_h_1_3() : el.max_h_1_2()).flex_none())
      .when(!pane.isOpen, (el) => el.flex_none())
      .when(head !== null, (el) => el.child(head))
      .when(pane.isOpen, (el) => el.child(body))
      .when(grip !== null, (el) => el.child(grip));
  });
};

// Under check, a drag held over a lead (slice 2.9): the dragged row, the ring and the hint get built.
const CHECK_HELD = { isScene: true, id: "t46", over: "ag-t41", x: 60, y: 80 };

// Under check, the Recently closed filter, so check builds the closed rows (they show only in search).
/** @type {import("../model/rules.js").Rule} */
const CHECK_CLOSED = { field: "status", op: "is", value: "closed" };

// Under check, a search with a chip and text, so check builds the field's chips and the results too.
/** @type {import("../model/search.js").SearchState} */
const CHECK_SEARCH = { query: "clean", tokens: [{ field: "status", op: "not", value: "done" }] };

// The sidebar's extras: polled ones live, the comp's in demo mode.
/** @param {SideData} data */
const readExtras = (data) => {
  // Round 6: rows a row menu's Remove from list hid go at once (the next poll leaves them out too).
  const hidden = readStore("closedHidden");
  if (!isDemo()) return { ports: data.ports, git: data.git, closed: withoutHidden({ rows: data.closed, hidden }) };
  // Demo closes from the row menu head Recently closed (slice 2.5).
  const demo = getDemoSidebar({ started: readStore("nwDemo") });
  return { ...demo, closed: withoutHidden({ rows: withDemoClosed({ menu: readStore("menuDemo"), rows: demo.closed }), hidden }) };
};

// The rows of one tree: the sidebar's own view and saved views, unless given.
/** @param {{ extras: ReturnType<typeof readExtras>, search: import("../model/search.js").SearchState | null, views: import("../model/views.js").DeskView[], lens?: string }} params */
const readRows = ({ extras, search, views, lens = String(readStore("lens")) }) => getSidebarTree({
  side: String(readStore("side")), world: readWorld(), terminals: getDeskTerminals(readInput()), ports: extras.ports, closed: extras.closed, git: extras.git,
  fold: /** @type {Record<string, boolean>} */ (readStore("fold")), tab: getActiveTab({ tabs: readStore("tabs"), active: readStore("active") }),
  machineNames: isDemo() ? null : shared(MACHINE_KEY), lens, search, views, order: readOrder(),
});

// What check draws: the tree and the search rows under it (their keys differ), so it builds both; no
// result, the closed rows, the comp's custom view (slice 2.8), whose section rows have their own keys, and
// a quick view of the first team for its Keep / Discard bar (slice 2.10). Six trees, made in init: check
// stops a render after 50 ms.
/** @param {SideData} data @returns {SidebarRow[]} */
const readCheckRows = (data) => {
  const world = readWorld();
  const base = { extras: readExtras(data), search: null, views: readViewList() };
  const quick = getQuickView({ scope: "team", id: world.members[0]?.root ?? "", world, viewId: "check-quick", sectionId: "check-qs" });
  return [
    ...readRows(base),
    ...readRows({ ...base, search: CHECK_SEARCH }),
    ...readRows({ ...base, search: { query: "zz is:nope", tokens: [] } }),
    ...readRows({ ...base, search: { query: "", tokens: [CHECK_CLOSED] } }).filter((r) => r.kind === "closed" || r.key === "res-closed"),
    ...readRows({ ...base, lens: base.views[0]?.id ?? "" }).filter((r) => r.key.startsWith("sc-")),
    ...(quick ? readRows({ ...base, lens: quick.id, views: [quick] }).filter((r) => r.kind === "quickBar") : []),
  ];
};

// The values the tree's own handlers change (the keyboard's row, a drag in progress), read again
// at each draw: the tree redraws itself on those without its parent (TreeBox).
// isKeyOn, held: the parent's reads of this render, reused there; read here when left out.
/** @param {{ base: Omit<Ctx, "keyRow" | "held">, isKeyOn?: boolean, held?: any }} params @returns {Ctx} */
const withTreeLocal = ({ base, isKeyOn, held }) => {
  const tree = base.data.tree;
  // The ring shows while the tree has the keyboard and a key moved it (desk.css :focus-visible).
  const isKey = isKeyOn ?? (checking() || (Boolean(tree.handle?.is_focused()) && tree.isKeyboard));
  const heldNow = held !== undefined ? held : getHeld({ drag: base.data.drag, scene: checking() ? { ...CHECK_HELD, at: Date.now() } : readStore("drag") });
  return { ...base, keyRow: isKey ? getTreeStop({ rows: base.rows, stop: tree.stop }) : null, held: heldNow };
};

// The tree box: the list and, while a drag is held, its hint near the pointer (slice 2.9).
/** @param {{ ctx: Ctx }} params */
const treeBox = ({ ctx }) => {
  const { ui, data, rows, held } = ctx;
  const tree = data.tree;
  const drag = data.drag;
  /** @param {string} keystroke @param {any} cx */
  const onAction = (keystroke, cx) => {
    if (handleTreeKey({ ctx, keystroke, cx })) cx.stop_propagation();
  };
  // role tree, one Tab stop (desk.js renderTree): the keyboard's row is kept in tree.stop.
  // Round 4 item 7: vertical scroll only, with the stock scrollbar; round 6 item 5: one scroll
  // area per open section (drawPanes), none around them.
  let list = v_flex().id("tree").flex_1().min_h(0).overflow_hidden().pt(treePadTop({ ctx }))
    .role("tree").accessibility_label(TREE_COPY.treeLabel)
    .on_size_change((/** @type {{ width: number, height: number }} */ size, /** @type {any} */ cx) => {
      tree.width = size.width;
      if (Math.abs(size.height - tree.height) < 1) return;
      tree.height = size.height;
      cx?.notify();
    })
    .on_mouse_move((/** @type {any} */ e, /** @type {any} */ cx) => {
      if (e?.local_position) tree.origin = { x: e.position.x - e.local_position.x, y: e.position.y - e.local_position.y };
      // A drag over no target: nothing lit (target rows stop this move).
      handleListAway({ drag, cx });
    })
    .on_window_mouse_move((/** @type {any} */ e, /** @type {any} */ cx) => {
      handleSplitMove({ tree, rowH: ui.tokens.size.rowH * zoomOf(), zoom: zoomOf(), e, cx });
      handleListMove({ drag, e, cx });
    })
    .on_window_mouse_up("left", (/** @type {any} */ _e, /** @type {any} */ cx) => {
      handleSplitUp({ tree, zoom: zoomOf(), cx });
      handleListUp({ drag, cx });
    })
    // A press elsewhere takes the keyboard away: the ring goes and the tab row's ⌥↑ ⌥↓ step rows again.
    .on_mouse_down_out((/** @type {any} */ _e, /** @type {any} */ cx) => {
      if (!tree.isKeyboard && readStore("treeFocus") === null) return;
      leaveTree({ ctx });
      cx.notify();
    })
    .children(drawPanes({ ctx, rows }));
  if (tree.handle) {
    list = list.key_context(TREE_CONTEXT).track_focus(tree.handle).tab_index(0)
      .on_key_down((/** @type {any} */ e, /** @type {any} */ cx) => {
        if (handleTreeKey({ ctx, keystroke: e.keystroke, keyChar: e.key_char, modifiers: e.modifiers ?? {}, cx })) cx.stop_propagation();
      })
      .on_action("desk-tree-move-up", (/** @type {any} */ _e, /** @type {any} */ cx) => onAction("alt-up", cx))
      .on_action("desk-tree-move-down", (/** @type {any} */ _e, /** @type {any} */ cx) => onAction("alt-down", cx));
  }
  // The list in a box of its own, so the drag hint draws over it near the pointer (slice 2.9).
  return v_flex().id("tree-box").relative().flex_1().min_h(0)
    .child(list)
    .when(held !== null, (el) => el.child(dragHint({ ui, held: /** @type {any} */ (held) })));
};

// Round 5 (item 4): the tree as a retained view. Herdr re-renders every copy on each hc event and
// store write, but a view made with cx.new renders only when notified: the sidebar's render keeps
// the model and the key (model/sidebar.js getTreeBoxKey) and notifies this view a tick later when
// the key changed (a notify or set_props during render throws). Its handlers notify it directly.
// holder.draw is the parent's last draw.
class TreeBox extends View {
  /** @param {any} props */
  constructor(props) {
    super(props);
    this.holder = props?.holder ?? null;
  }

  /** @param {any} props */
  init(props) {
    this.holder = props?.holder ?? this.holder;
  }

  /** @param {any} props */
  update(props) {
    this.holder = props?.holder ?? this.holder;
  }

  render() {
    const draw = this.holder?.draw;
    return draw ? timeRender("sidebar.tree", draw) : div().id("tree-box").flex_1().min_h(0);
  }
}

// New, the sidebar's primary action: a solid + at the end of the search field's line, in the theme's
// primary button colors. It opens the New picker under it (a space, or work); ⌘⇧N opens New work itself.
/** @param {{ ui: Ui, data: SideData }} params */
const newButton = ({ ui, data }) => {
  const { tokens, c } = ui;
  const id = "side-new";
  const radius = tokens.radius.md;
  const isHover = isHovered({ ui, id });
  return trackHover(div().id(id).relative().flex_none().size(tokens.size.ctlH).flex().items_center().justify_center().rounded(radius).bg(c.actionSolid).cursor_pointer()
    .role("button").accessibility_label(NEW_PICKER_COPY.button).tooltip(NEW_PICKER_COPY.button)
    .child(hoverLayer({ id: `${id}-hover`, ui, isOn: isHover, color: c.onSolid, radius }).opacity(isHover ? PRIMARY_HOVER_OPACITY : 0))
    .child(icon({ name: "plus", size: tokens.size.iconLg, color: c.onSolid }))
    .on_mouse_down("left", (/** @type {any} */ e) => {
      data.newBox = boxOf(e);
    })
    .on_click(() => {
      data.tree.pointerMenuAt = Date.now();
      openNewPicker({ spot: getMenuSpot({ box: data.newBox, pointer: null }) });
    }), { ui, id });
};

/** @param {{ view: any, ui: Ui }} params */
export const render = ({ view, ui }) => {
  const { tokens, c } = ui;
  const gutter = tokens.size.gutter;
  const data = dataOf(view);
  const input = readInput();
  const world = readWorld();
  const fold = /** @type {Record<string, boolean>} */ (readStore("fold"));
  const extras = readExtras(data);
  syncSeen({ view });
  syncRename({ view, data });
  syncViewName({ view, data });
  const side = String(readStore("side"));
  const search = checking() ? CHECK_SEARCH : readSearchState();
  syncSearch({ view, data, search });
  const views = readViewList();
  const rows = data.checkRows ?? readRows({ extras, search, views });
  const tree = data.tree;
  tree.rows = rows;
  // A scene's pointer (round 4, demo only): the row it names draws as hovered.
  const hoverDemo = isDemo() ? readStore("hoverDemo") : null;
  if (typeof hoverDemo === "string") ui.pointer.hovered = hoverDemo;
  // Under check, two selected rows and the ring on the first, so check builds the bar and ring too.
  const checkIds = checking() ? [...new Set(getSelectableRows({ rows }).map((r) => r.id))].slice(0, 2) : [];
  const sel = checking() ? { ids: checkIds, anchor: null } : readSelection();
  // The ring shows while the tree has the keyboard and a key moved it (desk.css :focus-visible).
  const isKeyOn = checking() || (Boolean(tree.handle?.is_focused()) && tree.isKeyboard);
  // Slice 2.9: what a drag's rules read at its next event, and the drag to draw (a scene's held one
  // too; under check one held over Omnia redesign, so check builds the ring, the dim and the hint).
  const drag = data.drag;
  drag.env = { rows, lens: String(readStore("lens")), world, views, tabs: /** @type {any[]} */ (readStore("tabs")), heights: tree.heights, side, git: extras.git ?? {},
    paneAt: (/** @type {number} */ y) => {
      const panes = getTreePanes(tree.rows);
      const box = getPaneAt({ boxes: paneBoxesOf({ ctx, panes }), y });
      const pane = panes.find((p) => p.key === box?.key);
      return box && pane?.isOpen ? { scroll: scrollOf({ tree, key: pane.key }), rows: pane.rows, bodyTop: box.bodyTop, bottom: box.bottom } : null;
    } };
  const held = getHeld({ drag, scene: checking() ? { ...CHECK_HELD, at: Date.now() } : readStore("drag") });
  // Round 5: the tree redraws only when what it draws changed (TreeBox; model/sidebar.js getTreeBoxKey).
  const base = { ui, view, data, fold, ports: extras.ports, git: extras.git ?? {}, closed: extras.closed, sel: new Set(sel.ids), rows };
  /** @type {Ctx} */
  const ctx = withTreeLocal({ base, isKeyOn, held });
  syncTreeAsks({ view, ctx });
  const box = data.treeBox;
  /** @type {any} */
  let treeEl;
  if (box) {
    box.holder.draw = () => treeBox({ ctx: withTreeLocal({ base }) });
    const key = getTreeBoxKey({
      rows, fold, selIds: sel.ids, keyRow: ctx.keyRow, isKeyOn, hovered: ui.pointer.hovered ?? null, held, settle: drag.settle, ports: extras.ports,
      icons: /** @type {any} */ (readStore("settings"))?.icons ?? null, namingView: readStore("namingView"), viewNameId: data.viewName.id,
      renameId: data.rename.id, hoverDemo, isViewMenuOpen: isViewMenu(readOpenMenu()), look: `${c.chrome}|${c.text}|${ui.motion.isReduced}`, sectionH: tree.split?.sizes ?? readStore("sectionH"),
    });
    if (key !== box.key) {
      box.key = key;
      view.asyncCx?.timer.after(0, (/** @type {any} */ cx) => cx.notify(box.entity));
    }
    treeEl = box.entity;
  } else {
    treeEl = treeBox({ ctx });
  }
  // After an expand the sidebar's content fades in (slice 2.4, A8 fallback).
  return sideSlide(v_flex().id("sidebar").size_full().bg(c.chrome).overflow_hidden()
    // A press anywhere but on the selected rows and their bar deselects, in the sidebar or outside it.
    .on_mouse_down("left", (/** @type {any} */ e) => handleSidePress({ data, e }))
    .on_mouse_down_out(() => clearSelectionOnPress())
    .child(v_flex().id("side-top").flex_none().px(gutter).pt(tokens.space.s2).gap(tokens.space.s3)
      .on_size_change((/** @type {{ height: number }} */ size) => {
        tree.topH = size.height;
      })
      .child(h_flex().w_full().items_start().gap(tokens.space.s3)
        .child(div().flex_1().min_w(0).child(searchBox({ ctx, search, world })))
        .child(newButton({ ui, data }))))
    .child(treeEl)
    .when(sel.ids.length > 0, (el) => {
      const bar = selBar({ ui, ids: sel.ids, side, data });
      return bar ? el.child(bar) : el;
    }), { id: "sidebar", isRail: false });
};
