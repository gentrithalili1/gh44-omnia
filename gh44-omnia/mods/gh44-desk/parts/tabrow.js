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
import { RIGHT_KINDS } from "../model/right.js";
import { getMember } from "../model/world.js";
import { DEMO_SHARED } from "../model/demo.js";
import { readStore, writeStore } from "../io/shared.js";
import { readWorld, isDemo } from "../io/live.js";
import { putOnStage } from "../io/stage.js";
import { startQuietTracker } from "../io/quiet.js";
import { readTabs, showTab, showTabAt, closeTabWithUndo, setActiveLayout, toggleRight, syncRight } from "../io/tabs.js";
import { syncCanvas } from "../io/canvas.js";
import { SCENES } from "./scenes.js";

/** @typedef {import("../ui/kit.js").Ui} Ui */
/** @typedef {import("../model/tabs.js").DeskTab} DeskTab */

const LAYOUT_NAMES = { stage: "Stage", grid: "Grid", focus: "Focus" };
// ⌘1 … ⌘9 reach the first nine tabs.
const NUMBERED_TABS = 9;

// The shown team's task and change groups for the badges. Their docs arrive in slices 5.1 and 5.3;
// until then only the demo world has them (the comp's D.tasks and D.changes by omnia.task).
/** @param {{ world: import("../model/world.js").DeskWorld, root: string | null }} params */
const readBadgeInput = ({ world, root }) => {
  if (!isDemo() || !root) return { task: null, groups: null };
  const taskId = getMember({ world, id: root })?.labels?.["omnia.task"] ?? null;
  const tasks = /** @type {Record<string, any>} */ (DEMO_SHARED.tasks ?? {});
  const changes = /** @type {Record<string, any[]>} */ (DEMO_SHARED.changes ?? {});
  return { task: taskId ? tasks[taskId] ?? null : null, groups: taskId ? changes[taskId] ?? null : null };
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
/** @param {{ ui: Ui, tab: DeskTab, index: number, isActive: boolean, world: import("../model/world.js").DeskWorld }} params */
const tabButton = ({ ui, tab, index, isActive, world }) => {
  const { tokens, c } = ui;
  const id = `tab-${tab.id}`;
  const info = getTabInfo({ tab, members: world.members });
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

// + New work: the dialog lands in slice 6.1 (command `new`).
const openNewWork = () => {};

/** @param {{ view: any, ui: Ui }} params */
export const render = ({ view, ui }) => {
  const { tokens, c } = ui;
  const world = readWorld();
  const { tabs, active } = readTabs({ world });
  syncWithStore({ view, cx: view.asyncCx, hasTab: active !== null });
  const right = readStore("right");
  const shown = tabs.find((t) => t.id === active) ?? null;
  const layout = shown?.kind === "team" ? shown.layout : null;
  const { overview, changes } = getRightBadges(readBadgeInput({ world, root: shown?.kind === "team" ? shown.root ?? null : null }));
  return h_flex().id("tabrow").size_full().min_w(0).items_center().gap(tokens.space.s2).pl(tokens.size.gap).pr(tokens.space.s4).bg(c.chrome)
    .child(h_flex().id("tabs").flex_shrink(1).min_w(0).overflow_hidden().items_center().gap(tokens.space.s2)
      .children(tabs.map((tab, index) => tabButton({ ui, tab, index, isActive: tab.id === active, world }))))
    .child(iconButton({ id: "tab-new", ui, iconName: "plus", tooltip: "New work  ⌘⇧N", onClick: openNewWork }))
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
      .child(iconButton({ id: "settings", ui, iconName: "sliders", tooltip: "Settings  ⌘," })));
};

// The canvas shows the empty desk exactly when no tab is open. The paths that change tabs sync it
// at once (io/stage.js, io/tabs.js, scenes); this catches any other writer: the tab row sees every
// change and follows the store one timer tick after the render that noticed it (layout commands
// are not for render time). syncCanvas sends nothing when the layout already matches.
/** @param {{ view: any, cx: any, hasTab: boolean }} params */
const syncWithStore = ({ view, cx, hasTab }) => {
  if (checking() || !cx || view.hasTab === hasTab) return;
  view.hasTab = hasTab;
  cx.timer.after(0, () => syncCanvas({ hasTab }));
};

// The tab row is always shown: it runs the one quiet tracker (Q26) and puts the right island in
// the state the store remembers.
/** @param {{ view: any, cx: any }} params */
export const init = ({ cx }) => {
  startQuietTracker({ cx });
  if (!checking()) syncRight({ right: readStore("right") });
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
  syncCanvas({ hasTab: readTabs().active !== null });
};

// ⌘⇧L: the next layout of the shown team tab (desk.js: Stage, Grid, Focus, round).
const cycleLayout = () => {
  const { tabs, active } = readTabs();
  const tab = tabs.find((t) => t.id === active);
  if (!tab || tab.kind !== "team") return;
  setActiveLayout({ layout: TAB_LAYOUTS[(TAB_LAYOUTS.indexOf(tab.layout) + 1) % TAB_LAYOUTS.length] });
};

// Commands this part owns (commands.js). Unbuilt ones are dropped until their slice lands.
/** @param {{ view: any, name: string, value: string | null, cx: any }} params */
export const handleCommand = ({ name, value }) => {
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
    case "tab":
      showTabAt({ n: Number(value) });
      return;
    case "overview":
    case "changes":
      if (RIGHT_KINDS.includes(name)) toggleRight({ pick: name });
      return;
    case "cycleLayout":
      cycleLayout();
      return;
    case "new":
      openNewWork();
      return;
    default:
      return;
  }
};
