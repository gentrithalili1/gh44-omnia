// The tab row (40px, chrome, window_drag; desk.js renderTabs): one tab per team (worst glyph, lead
// name, member count, × with Undo), then + New work; on the right the layout buttons, Overview and
// Changes with their badges, Settings. The tab row is always shown, so it owns most commands
// (commands.js), keeps the canvas and right island in step with the store, and, from slice 3.1,
// runs the conductor.
import { div } from "gpui-kit";
import { h_flex } from "gpui-base";
import { run, checking } from "herdr";
import { iconButton, separator, hoverLayer, trackHover, isHovered } from "../ui/kit.js";
import { icon } from "../ui/icons.js";
import { glyph } from "../ui/glyphs.js";
import { fadeIn } from "../ui/motion.js";
import { getTabInfo, TAB_LAYOUTS } from "../model/tabs.js";
import { getRightBadges } from "../model/badges.js";
import { parseNewWorkValue } from "../commands.js";
import { openNewWork, runQueuedStarts } from "../io/newWork.js";
import { runQueuedRowActions } from "../io/rowActions.js";
import { RIGHT_KINDS } from "../model/right.js";
import { getMember } from "../model/world.js";
import { readStore, writeStore } from "../io/shared.js";
import { readWorld, readInput } from "../io/live.js";
import { putOnStage } from "../io/stage.js";
import { setLensAt } from "../io/lens.js";
import { startQuietTracker } from "../io/quiet.js";
import { startTaskWatch, readTask } from "../io/task.js";
import { startChangesWatch, readChangeGroups } from "../io/changes.js";
import { readTabs, showTab, showTabAt, closeTabWithUndo, setActiveLayout, cycleActiveLayout, toggleRight, syncRight, openShellTab } from "../io/tabs.js";
import { getDeskTerminals } from "../model/sidebar.js";
import { syncCanvas } from "../io/canvas.js";
import { toggleSidebar, syncSide } from "../io/side.js";
import { focusSearch } from "../io/search.js";
import { openSettings, runOpenAtStart } from "../io/settings.js";
import { SCENES } from "./scenes.js";
import { followStore } from "./conductor.js";
import { stepMember, stepRow, jumpAttention } from "../io/nav.js";
import { STEP } from "../model/nav.js";
import { closeShownDiff } from "../io/diff.js";
import { escapeComposer } from "../io/review.js";
import { toggleStageMode } from "../io/mode.js";
import { readTreeFocus, moveTeamSection, clearSelection } from "../io/tree.js";
import { startViewsWatch } from "../io/views.js";

/** @typedef {import("../ui/kit.js").Ui} Ui */
/** @typedef {import("../model/tabs.js").DeskTab} DeskTab */

const LAYOUT_NAMES = { stage: "Stage", grid: "Grid", focus: "Focus" };
// ⌘1 … ⌘9 reach the first nine tabs.
const NUMBERED_TABS = 9;

// The shown team's task and change groups for the badges: the watched doc (io/task.js, slice 5.2)
// and the watched changes (io/changes.js, slice 5.3); demo mode reads the comp's.
/** @param {{ world: import("../model/world.js").DeskWorld, root: string | null }} params */
const readBadgeInput = ({ world, root }) => {
  const member = getMember({ world, id: root });
  const shownTask = readTask({ root: member });
  const changes = readChangeGroups({ world, root: member });
  return {
    task: /** @type {any} */ (shownTask.status === "ready" ? shownTask.doc : null),
    groups: changes.status === "ready" ? changes.groups : null,
  };
};

// A tab's × (desk.css .tab .x): 24px, a 12px icon, shown while the tab is hovered or selected.
/** @param {{ ui: Ui, tab: DeskTab, title: string, isShown: boolean }} params */
const closeButton = ({ ui, tab, title, isShown }) => {
  const { tokens, c } = ui;
  const id = `tab-x-${tab.id}`;
  const isHover = isHovered({ ui, id });
  return trackHover(fadeIn(div().id(id).relative().flex_none().size(tokens.size.ctlHSm).rounded(tokens.radius.sm).cursor_pointer()
    .child(hoverLayer({ id: `${id}-hover`, ui, isOn: isHover, color: c.selected, radius: tokens.radius.sm }))
    .child(div().absolute().top(0).left(0).size_full().flex().items_center().justify_center()
      .child(icon({ name: "x", size: tokens.size.iconSm, color: isHover ? c.text : c.textSubtle })))
    .tooltip(`Close tab ${title}`)
    .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
    .on_click((_e, cx) => {
      cx.stop_propagation();
      closeTabWithUndo({ id: tab.id });
    }), { isIn: isShown || isHover, motion: ui.motion }), { ui, id });
};

// One tab (desk.css .tab): 28px, radius md, the selected one on the island color with a hairline.
// A shell tab is named after its terminal (slice 3.6): terminals, the plain ones by address.
/** @param {{ ui: Ui, tab: DeskTab, index: number, isActive: boolean, world: import("../model/world.js").DeskWorld, terminals: { address: string, name: string }[] }} params */
const tabButton = ({ ui, tab, index, isActive, world, terminals }) => {
  const { tokens, c } = ui;
  const id = `tab-${tab.id}`;
  const info = getTabInfo({ tab, members: world.members, terminals });
  const isHover = isHovered({ ui, id });
  const radius = tokens.radius.md;
  const textColor = isActive || isHover ? c.text : c.textMuted;
  const lead = info.kind === "shell"
    ? icon({ name: "terminal", size: tokens.size.icon, color: textColor })
    : info.state ? glyph({ id: `${id}-glyph`, state: info.state, tokens, motion: ui.motion }) : null;
  const tip = index < NUMBERED_TABS ? `${info.title}  ⌘${index + 1}` : info.title;
  return trackHover(div().id(id).relative().flex().flex_shrink(1).min_w(0).max_w(tokens.size.tabMaxW).h(tokens.size.ctlH).rounded(radius).cursor_pointer()
    .child(hoverLayer({ id: `${id}-sel`, ui, isOn: isActive, color: c.island, radius }))
    .child(fadeIn(div().id(`${id}-line`).absolute().top(0).left(0).size_full().rounded(radius).border(1).border_color(c.islandBorder), { isIn: isActive, motion: ui.motion }))
    .child(hoverLayer({ id: `${id}-hover`, ui, isOn: isHover && !isActive, color: c.hover, radius }))
    .child(h_flex().relative().h_full().min_w(0).items_center().gap(tokens.space.s3).pl(tokens.space.s4).pr(tokens.space.s2)
      .text_size(tokens.type.sm).text_color(textColor).whitespace_nowrap()
      .when(lead !== null, (el) => el.child(lead))
      .child(div().min_w(0).truncate().font_weight(500).child(info.title))
      .when(info.count !== null, (el) => el.child(div().flex_none().font_family(ui.mono).text_size(tokens.type.xs).text_color(c.textSubtle).child(String(info.count))))
      .child(closeButton({ ui, tab, title: info.title, isShown: isActive })))
    .tooltip(tip)
    .on_click((_e, cx) => {
      if (!isActive) showTab({ id: tab.id });
      cx.notify();
    }), { ui, id });
};

/** @param {{ view: any, ui: Ui }} params */
export const render = ({ view, ui }) => {
  const { tokens, c } = ui;
  const world = readWorld();
  const { tabs, active } = readTabs({ world });
  const terminals = getDeskTerminals(readInput()).map((t) => ({ address: t.id, name: t.name }));
  followStore({ view });
  const right = readStore("right");
  const shown = tabs.find((t) => t.id === active) ?? null;
  const layout = shown?.kind === "team" ? shown.layout : null;
  const { overview, changes } = getRightBadges(readBadgeInput({ world, root: shown?.kind === "team" ? shown.root ?? null : null }));
  // Beside the 56px rail, macOS's window buttons reach into the tab row: the tabs start after them (slice 2.4).
  const inset = readStore("collapsed") === true ? tokens.size.trafficW - tokens.size.railW : tokens.size.gap;
  return h_flex().id("tabrow").size_full().min_w(0).items_center().gap(tokens.space.s2).pl(inset).pr(tokens.space.s4).bg(c.chrome)
    .child(h_flex().id("tabs").flex_shrink(1).min_w(0).overflow_hidden().items_center().gap(tokens.space.s2)
      .children(tabs.map((tab, index) => tabButton({ ui, tab, index, isActive: tab.id === active, world, terminals }))))
    .child(iconButton({ id: "tab-new", ui, iconName: "plus", tooltip: "New work  ⌘⇧N", onClick: () => openNewWork() }))
    .child(div().flex_1().min_w(tokens.space.s4))
    .child(h_flex().flex_none().items_center().gap(tokens.space.s1)
      .children(TAB_LAYOUTS.map((name) => iconButton({
        id: `layout-${name}`, ui, iconName: name, isPressed: layout === name, isDisabled: layout === null,
        tooltip: `${LAYOUT_NAMES[/** @type {keyof typeof LAYOUT_NAMES} */ (name)]} layout  ⌘⇧L cycles`,
        onClick: () => setActiveLayout({ layout: name }),
      })))
      .child(separator({ ui }))
      .child(iconButton({
        id: "right-overview", ui, iconName: "overview", isPressed: right === "overview", badge: overview.badge,
        tooltip: `Overview${overview.open ? ` · ${overview.open} open` : ""}  ⌘⇧O`, onClick: () => toggleRight({ pick: "overview" }),
      }))
      .child(iconButton({
        id: "right-changes", ui, iconName: "changes", isPressed: right === "changes", badge: changes.badge,
        tooltip: "Changes  ⌘⇧D", onClick: () => toggleRight({ pick: "changes" }),
      }))
      .child(separator({ ui }))
      .child(iconButton({ id: "settings", ui, iconName: "sliders", tooltip: "Settings  ⌘,", onClick: () => openSettings() })));
};

// The tab row is always shown: it runs the one quiet tracker (Q26) and puts the right island in
// the state the store remembers.
/** @param {{ view: any, cx: any }} params */
export const init = ({ cx }) => {
  startQuietTracker({ cx });
  startTaskWatch({ cx });
  startChangesWatch({ cx });
  // Slice 2.8: the omnia.views doc, kept in omnia.desk.views.
  startViewsWatch({ cx });
  if (!checking()) syncRight({ right: readStore("right") });
  // The side stack as omnia.desk.collapsed remembers it: sidebar or rail (slice 2.4).
  syncSide();
  // Settings › Open at start (slice 6.2).
  runOpenAtStart({ cx, putOnStage });
};

// demo: "on", "off", or no value to toggle.
/** @param {string | null} value */
const handleDemo = (value) => {
  const isOn = value === "on" ? true : value === "off" ? false : !readStore("demo");
  writeStore({ name: "demo", value: isOn });
};

/** @param {string | null} value */
const handleScene = (value) => {
  const scene = SCENES[value ?? ""];
  if (!scene) {
    console.log(`gh44-desk: no scene "${value}"; known: ${Object.keys(SCENES).join(", ")}`);
    return;
  }
  scene({ run, writeStore });
  syncRight({ right: readStore("right") });
  syncCanvas();
};

// Commands this part owns (commands.js). Unbuilt ones are dropped until their slice lands.
/** @param {{ view: any, name: string, value: string | null, cx: any }} params */
export const handleCommand = ({ name, value, cx }) => {
  switch (name) {
    case "demo":
      handleDemo(value);
      return;
    case "scene":
      handleScene(value);
      return;
    case "stage":
      if (value && putOnStage({ id: value }).status === "unknown") console.log(`gh44-desk: no agent ${value} to put on the stage`);
      return;
    // Slice 3.6: a plain terminal as a shell tab (the terminal menu's Open, scripts, scenes).
    case "shell":
      if (value) openShellTab({ term: value });
      return;
    case "tab":
      showTabAt({ n: Number(value) });
      return;
    case "view":
      setLensAt({ n: Number(value) });
      return;
    case "overview":
    case "changes":
      if (RIGHT_KINDS.includes(name)) toggleRight({ pick: name });
      return;
    case "cycleLayout":
      cycleActiveLayout();
      return;
    // Slice 4.1: ⌘\ flips the stage member between Terminal and Clean (io/mode.js).
    case "toggleMode":
      toggleStageMode();
      return;
    // Slice 3.3: team navigation (io/nav.js).
    case "memberPrev":
    case "memberNext":
      stepMember({ dir: name === "memberNext" ? STEP.next : STEP.prev });
      return;
    case "rowPrev":
    case "rowNext": {
      // Slice 2.6: while the sidebar tree has the keyboard, ⌥↑ ⌥↓ move the row's team a section.
      const treeFocus = readTreeFocus();
      if (treeFocus) {
        if (treeFocus.id) moveTeamSection({ id: treeFocus.id, dir: name === "rowNext" ? STEP.next : STEP.prev });
        return;
      }
      stepRow({ dir: name === "rowNext" ? STEP.next : STEP.prev });
      return;
    }
    case "attention":
      jumpAttention();
      return;
    case "new":
      openNewWork(parseNewWorkValue(value));
      return;
    case "startWork":
      runQueuedStarts({ cx });
      return;
    // Slice 2.5: what the sidebar's menus picked (io/rowActions.js).
    case "rowAct":
      runQueuedRowActions({ cx });
      return;
    // Slice 2.4: ⌘B folds the sidebar to the rail and back.
    case "toggleSidebar":
      toggleSidebar();
      return;
    // Slice 2.7: ⌘K expands the sidebar and puts the keyboard in its search, text selected.
    case "search":
      focusSearch({ isSelect: true });
      return;
    case "settings":
      openSettings();
      return;
    // Slice 5.4: esc closes the diff on the stage (one layer; later slices add theirs before it).
    case "escape":
      // Slice 5.5: a review comment being written closes first, then the diff.
      if (escapeComposer()) return;
      // Slice 2.6: then the sidebar's selection (desk.js clearSel).
      if (clearSelection()) return;
      closeShownDiff();
      return;
    default:
      return;
  }
};
