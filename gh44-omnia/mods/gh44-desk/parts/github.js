// The GitHub tab of the right panel: the pull requests of the
// active agent's repo, by who has to act. This file holds the head, the state and the keys; the
// search bar is githubBar.js, the menus githubMenus.js, the list githubRows.js, the data io/github.js.
// The keys work only while the panel has the keyboard (a click in it, or Herdr's pane.go).
import { readStore } from "../io/shared.js";
import { div } from "gpui-kit";
import { v_flex, InputState, ScrollHandle } from "gpui-base";
import { checking, settings } from "herdr";
import { hasQueryValue } from "../model/githubQueryText.js";
import { SEARCH_STOP, getChipField, getFocusOrder, getStopAt, getStopName, stepFocus } from "../model/githubFocus.js";
import { getShownChips } from "../model/githubMenus.js";
import { getSectionStep } from "../model/githubSectionDrag.js";
import { followPlace, getGithubStops, getPlace, stepGithubStop } from "../model/githubPanel.js";
import { moveGithubSection, openGithubUrl, readGithub, refreshGithub, runGithubAction, setGithubText, toggleGithubGroup } from "../io/github.js";
import { openGithubDetails } from "../io/githubDetailsDialog.js";
import { hoverLayer, iconButton, isHovered, islandHead, ringLayer, trackHover } from "../ui/kit.js";
import { icon } from "../ui/icons.js";
import { stepRow } from "../io/nav.js";
import { closePanel } from "../io/panel.js";
import { panelClose } from "./panelClose.js";
import { MENU_KEYS } from "./newWorkSelect.js";
import { SEARCH_KEYS, githubBar } from "./githubBar.js";
import { makeSearchBox } from "./githubSearchText.js";
import { asStop, focusStop, getFocusedStop, hasRing, makeFocusHandles } from "./githubFocus.js";
import { askPictures, focusMenuList, keepMenuFocus, closeGithubMenu, handleMenuSearch, isGithubMenuOpen, makeGithubMenu, stepMenuFoot, toggleGithubMenu, withGithubMenu } from "./githubMenus.js";
import { countGithubNotes, githubList } from "./githubRows.js";
import { cancelSectionDrag, emptySectionDrag } from "./githubSectionDrag.js";
import { pulseSkeleton } from "./githubSkeleton.js";
import { readGithubScene } from "./githubScenes.js";

/** @typedef {import("../ui/kit.js").Ui} Ui */
/** @typedef {import("../io/github.js").GithubView} GithubView */
/** @typedef {import("../model/githubPanel.js").GithubStop} GithubStop */
// handle: the panel's keyboard after a click in it; handles: its Tab stops' (model/githubFocus.js), order: those
// on screen, tabAt: the place in it that has the keyboard; at: the stop it is on (model/githubPanel.js); isKeyboard: a key moved
// it last, so its ring shows. place: where the PR of at stood (followPlace). openedId: the PR whose details this panel opened. chipsDrawn: the chips as last drawn. usedSet: the saved set the list came
// from, still known once a filter changed. isPulsing: the skeleton's next beat is on its way. hoverRow, hoverAct: the row and the button under the pointer, by row id.
/**
 * @typedef {{ usedSet: { repo: string, id: string } | null, focusAskAt: number, handle: any, handles: Record<string, any>, order: string[], tabAt: number, menuHandle: any, search: any, menuSearch: any, name: any, scroll: any, menuScroll: any, chipScroll: any, chipsDrawn: string, searchBox: import("./githubSearchText.js").SearchBox, isSearchFocused: boolean,
 *   isKeyboard: boolean, at: string | null, place: import("../model/githubPanel.js").GithubPlace | null, openedId: string | null, hasAskedPictures: boolean, hoverRow: string | null, hoverAct: string | null, width: number, menu: import("./githubMenus.js").GithubMenu | null,
 *   closedMenu: string | null, closedAt: number, isSyncing: boolean, syncedText: string, isFollowing: boolean, scene: number,
 *   sectionDrag: import("./githubSectionDrag.js").SectionDrag, isSkeletonDim: boolean, isPulsing: boolean }} GithubState
 */

const CONTEXT = "DeskGithub";
const OPEN_LABEL = "Pull requests on GitHub";
const FOLLOW_MS = 50;
// A PR details dialog that closed longer ago than this no longer moves the keyboard.
const FOCUS_ASK_MS = 1000;
const KEYS = [{ keystroke: "escape", action: "gh-escape", context: CONTEXT }, { keystroke: "tab", action: "gh-next", context: CONTEXT }, { keystroke: "shift-tab", action: "gh-prev", context: CONTEXT },
  { keystroke: "alt-up", action: "gh-move-up", context: CONTEXT }, { keystroke: "alt-down", action: "gh-move-down", context: CONTEXT }, ...SEARCH_KEYS, ...MENU_KEYS];

/** @type {GithubView | null} */
let checkView = null;
// The panel's state, for a command that comes in at the tab row.
/** @type {GithubState | null} */
let shown = null;

/** @param {any} view @returns {GithubState | null} */
const stateOf = (view) => view.github ?? null;

/** @param {{ view: any, cx: any }} params */
export const init = ({ view, cx }) => {
  if (checking()) {
    // Data only, made here: `herdr-app check` stops a draw at about 50 ms, and its store never changes.
    checkView = readGithub();
    return;
  }
  /** @type {GithubState} */
  const gh = {
    handle: cx.focus_handle(), handles: makeFocusHandles(cx), order: [], tabAt: 0, menuHandle: cx.focus_handle(), search: InputState.new({ value: readGithub().text }), menuSearch: InputState.new({ value: "" }), name: InputState.new({ value: "" }),
    scroll: ScrollHandle.new(), menuScroll: ScrollHandle.new(), chipScroll: ScrollHandle.new(), chipsDrawn: "", searchBox: makeSearchBox(), isSearchFocused: false, isKeyboard: false, at: null, place: null, openedId: null, hasAskedPictures: false, hoverRow: null, hoverAct: null, width: 0,
    usedSet: null, focusAskAt: 0, menu: null, closedMenu: null, closedAt: 0, isSyncing: false, syncedText: readGithub().text, isFollowing: false, scene: 0, sectionDrag: emptySectionDrag(), isSkeletonDim: false, isPulsing: false,
  };
  view.github = gh;
  shown = gh;
  cx.bind_keys(KEYS);
  gh.search.on("change", (/** @type {any} */ _e, /** @type {any} */ cx) => {
    gh.syncedText = gh.search.value();
    if (gh.syncedText !== readGithub().text) setGithubText(gh.syncedText);
    cx.notify();
  });
  for (const event of /** @type {const} */ (["focus", "blur"])) {
    gh.search.on(event, (/** @type {any} */ _e, /** @type {any} */ cx) => {
      gh.isSearchFocused = event === "focus";
      cx.notify();
    });
  }
  gh.menuSearch.on("change", (/** @type {any} */ _e, /** @type {any} */ cx) => handleMenuSearch({ gh, cx }));
  gh.name.on("change", (/** @type {any} */ _e, /** @type {any} */ cx) => {
    if (gh.menu?.renaming) gh.menu.renaming.error = null;
    cx.notify();
  });
};

// pane.go onto the panel, or a popup over it closed. Herdr sends it too as a row's menu takes the
// keyboard: an open menu keeps it, or its keys would go to the terminal.
/** @param {{ view: any, cx: any }} params */
export const handleFocus = ({ view, cx }) => {
  const gh = stateOf(view);
  if (!gh?.menu) gh?.handle.focus();
  else if (gh.menu.isNaming || gh.menu.renaming) gh.name.focus();
  else focusMenuList({ gh, menu: gh.menu });
  cx.notify();
};

// The view as shown: in a render-check scene, the demo's with the scene's change.
const readView = () => {
  const view = checkView ?? readGithub();
  return readGithubScene()?.change?.(view) ?? view;
};

// The text went from outside the field (another repo, Clear filters): the field follows it, a tick
// later, as a render may not write to it. syncedText: the text both had last. While a letter is being
// composed (´ and then e) the field alone differs, and a write would drop it.
/** @param {{ view: any, gh: GithubState, text: string }} params */
const syncText = ({ view, gh, text }) => {
  if (gh.isSyncing || gh.syncedText === text) return;
  gh.isSyncing = true;
  view.asyncCx.timer.after(0, (/** @type {any} */ cx) => {
    gh.isSyncing = false;
    const now = readGithub().text;
    gh.syncedText = now;
    if (gh.search.value() !== now) gh.search.set_value(now);
    cx.notify();
  });
};

// A held arrow, a dragged selection and a letter being composed send no event, so while the field has
// the keyboard and draws its text itself (parts/githubSearchText.js), it is looked at for changes.
/** @param {{ view: any, gh: GithubState }} params */
const followSearch = ({ view, gh }) => {
  if (gh.isFollowing || !gh.isSearchFocused || !hasQueryValue(gh.search.value())) return;
  const read = () => {
    const { start, end } = gh.search.selected_range();
    return `${start} ${end} ${gh.search.value()}`;
  };
  const before = read();
  gh.isFollowing = true;
  view.asyncCx.timer.after(FOLLOW_MS, (/** @type {any} */ cx) => {
    gh.isFollowing = false;
    if (read() !== before) cx.notify();
    followSearch({ view, gh });
  });
};

// What had the keyboard went (a cleared chip, a group's last PR): the stop now in its place takes it.
/** @param {{ view: any, gh: GithubState }} params */
const keepFocus = ({ view, gh }) => {
  const name = getFocusedStop(gh);
  if (name === null) return;
  const place = gh.order.indexOf(name);
  if (place >= 0) gh.tabAt = place;
  else {
    view.asyncCx.timer.after(0, (/** @type {any} */ cx) => {
      // Its element gone, the handle may no longer say it is focused; another stop that is wins.
      if (gh.order.includes(name) || ![null, name].includes(getFocusedStop(gh))) return;
      focusStop({ gh, name: gh.order[Math.min(gh.tabAt, gh.order.length - 1)] });
      cx.notify();
    });
  }
};

// ── Keys ──

/** @param {{ gh: GithubState, stop: GithubStop | null }} params */
const goTo = ({ gh, stop }) => {
  if (!stop) return;
  const view = readView();
  gh.at = stop.key;
  gh.isKeyboard = true;
  focusStop({ gh, name: getStopName(stop) });
  gh.scroll.scroll_to_item(countGithubNotes(view) + getGithubStops(view.groups).findIndex((s) => s.key === stop.key));
};

// The PR details dialog closed (io/githubDetailsDialog.js): the keyboard is back on its row, or on the
// next one when the PR changed group as its news was seen.
/** @param {{ view: any, gh: GithubState }} params */
const takeFocusBack = ({ view, gh }) => {
  const ask = /** @type {{ at: number, id: string } | null} */ (readStore("githubFocusAsk"));
  if (!ask || ask.at === gh.focusAskAt) return;
  gh.focusAskAt = ask.at;
  // Another window's panel opened it.
  if (gh.openedId !== ask.id || Date.now() - ask.at >= FOCUS_ASK_MS) return;
  view.asyncCx.timer.after(0, (/** @type {any} */ cx) => {
    const isKeyboard = gh.isKeyboard;
    const stop = getGithubStops(readView().groups).find((s) => s.key === gh.at) ?? null;
    if (stop) goTo({ gh, stop });
    else gh.handle.focus();
    // After a click there is no ring.
    gh.isKeyboard = isKeyboard;
    cx.notify();
  });
};

// ↓ or ↵ in the search: the list takes the keyboard, on its first PR or where it was.
/** @param {{ gh: GithubState | null, cx: any }} params */
const handleToList = ({ gh, cx }) => {
  if (!gh) return;
  const stops = getGithubStops(readView().groups);
  goTo({ gh, stop: stops.find((s) => s.key === gh.at) ?? stepGithubStop({ stops, at: null, step: 1 }) });
  // No PR to go to.
  if (stops.length === 0) gh.handle.focus();
  cx.notify();
};

// Tab and ⇧Tab. Past either end the sidebar takes the keyboard.
/** @param {{ gh: GithubState | null, step: 1 | -1, isSearch?: boolean, cx: any }} params */
const handleStep = ({ gh, step, isSearch = false, cx }) => {
  if (!gh) return;
  // ⇧Tab from a button under a menu's list.
  if (stepMenuFoot({ gh, step, cx })) return;
  if (gh.menu) closeGithubMenu({ gh, cx });
  const stops = getGithubStops(readView().groups);
  const lit = stops.find((s) => s.key === gh.at);
  // After a click in the list, from the row it was on.
  const from = isSearch ? SEARCH_STOP : getFocusedStop(gh) ?? (lit ? getStopName(lit) : null);
  const name = stepFocus({ order: gh.order, from, step });
  gh.isKeyboard = true;
  if (name === null) {
    // The window's own next stop after the panel is nothing on screen: its order goes round to the sidebar.
    focusStop({ gh, name: gh.order[0] });
    window.focus_prev();
  } else {
    const stop = getStopAt({ stops, name, at: gh.at });
    if (stop) goTo({ gh, stop });
    else focusStop({ gh, name });
    const field = getChipField(name);
    if (field) gh.chipScroll.scroll_to_item(readView().chips.findIndex((c) => c.field === field));
  }
  cx.notify();
};

/** @param {GithubState} gh */
const clearSearch = (gh) => {
  gh.search.set_value("");
  setGithubText("");
};

// esc clears the search; with none, it leaves the field for the list.
/** @param {{ gh: GithubState | null, cx: any }} params */
const handleEscape = ({ gh, cx }) => {
  if (!gh) return;
  if (cancelSectionDrag(gh)) {
    cx.notify();
    return;
  }
  if (gh.search.value() !== "") clearSearch(gh);
  else gh.handle.focus();
  cx.notify();
};

// The field's ×: the keyboard stays in the field.
/** @param {{ gh: GithubState | null, cx: any }} params */
const handleClearSearch = ({ gh, cx }) => {
  if (!gh) return;
  clearSearch(gh);
  gh.search.focus();
  cx.notify();
};

/** @param {{ gh: GithubState, stop: GithubStop, isDetails: boolean, cx: any }} params */
const handleStop = ({ gh, stop, isDetails, cx }) => {
  if (stop.kind === "group") toggleGithubGroup(stop.group.id);
  else if (isDetails) {
    gh.at = stop.key;
    gh.openedId = stop.row.id;
    openGithubDetails({ pr: stop.row.pr });
  }
  else runGithubAction({ id: stop.row.id, cx });
};

// The head or row the keyboard is on; name null: on the panel itself, after a click.
/** @param {{ gh: GithubState, stops: GithubStop[], name: string | null }} params */
const getLitStop = ({ gh, stops, name }) => (name === null ? stops.find((s) => s.key === gh.at) ?? null : getStopAt({ stops, name, at: gh.at }));

// ⌥↑ ⌥↓ are Desk's agent row steps in keys.json. With the keyboard on a section's head they move that
// section instead, and it keeps the keyboard. The panel binds them in its own, deeper key context; if
// keys.json still wins, the tab row asks here first. False: no head has the keyboard.
/** @param {1 | -1} step */
export const moveFocusedSection = (step) => {
  const gh = shown;
  if (!gh || gh.menu) return false;
  const name = getFocusedStop(gh);
  if (name === null && !gh.handle.is_focused()) return false;
  const stops = getGithubStops(readView().groups);
  const stop = getLitStop({ gh, stops, name });
  if (stop?.kind !== "group") return false;
  const move = getSectionStep({ stops, id: stop.group.id, step });
  if (move) {
    moveGithubSection({ id: stop.group.id, ...move });
    goTo({ gh, stop: getGithubStops(readView().groups).find((s) => s.key === stop.key) ?? stop });
  }
  return true;
};

/** @param {{ step: 1 | -1, cx: any }} params */
const handleMoveKey = ({ step, cx }) => {
  if (!moveFocusedSection(step)) stepRow({ dir: step });
  cx.notify();
};

// The old Omnia's list keys. True: the key was the panel's.
/** @param {{ gh: GithubState, e: any, cx: any }} params */
const handleKey = ({ gh, e, cx }) => {
  // Only with the keyboard on the panel or a stop of it: a text field or a menu in it has its own keys, and
  // isSearchFocused comes from events a window in the background never gets. A chord is the window's.
  if ((!gh.handle.is_focused() && getFocusedStop(gh) === null) || gh.menu || e.modifiers?.control || e.modifiers?.platform || e.modifiers?.alt) return false;
  // On some keyboards / is on another key.
  if (e.key === "/" || e.key_char === "/") {
    gh.search.focus();
    return true;
  }
  const stops = getGithubStops(readView().groups);
  const name = getFocusedStop(gh);
  const stop = getLitStop({ gh, stops, name });
  switch (e.key) {
    case "j":
    case "down":
      goTo({ gh, stop: stepGithubStop({ stops, at: stop?.key ?? gh.at, step: 1 }) });
      return true;
    case "k":
    case "up":
      goTo({ gh, stop: stepGithubStop({ stops, at: stop?.key ?? gh.at, step: -1 }) });
      return true;
    case "space":
    case "enter":
      if (stop) handleStop({ gh, stop, isDetails: e.key === "space", cx });
      return true;
    case "m":
      if (stop?.kind === "pr") {
        gh.at = stop.key;
        toggleGithubMenu({ gh, kind: "row", row: stop.row, cx });
      }
      return true;
    case "o":
      if (stop?.kind === "pr") openGithubUrl({ url: stop.row.url, cx });
      return true;
    default:
      return false;
  }
};

// ── Drawing ──

/** @param {{ gh: GithubState | null, ui: Ui, view: GithubView, name: string }} params */
const repoPicker = ({ gh, ui, view, name }) => {
  const { tokens, c } = ui;
  const text = div().min_w(0).truncate().text_size(tokens.type.base).font_weight(600).text_color(c.text).child(view.repo?.name ?? (view.repos.length > 0 ? "Pick a repo" : name));
  if (view.repos.length === 0) return text;
  const id = "gh-repo";
  const isOn = isHovered({ ui, id }) || isGithubMenuOpen({ gh, kind: "repo" });
  const onPress = (/** @type {any} */ cx) => toggleGithubMenu({ gh, kind: "repo", cx });
  const trigger = asStop(trackHover(repoButton({ id, ui, isOn }).child(icon({ name: "repo", size: tokens.size.icon, color: c.textMuted })).child(text).child(icon({ name: "down", size: tokens.size.iconSm, color: c.textSubtle }))
    .role("button").accessibility_label(`Repo: ${view.repo?.name ?? "none"}. Switch repo`).tooltip("Switch repo")
    .child(ringLayer({ id: `${id}-ring`, ui, isOn: hasRing({ gh, name: "repo" }), radius: tokens.radius.sm }))
    .on_click((/** @type {any} */ _e, /** @type {any} */ cx) => onPress(cx)), { ui, id }), { gh, name: "repo", onPress });
  return withGithubMenu({ gh, ui, view, kind: "repo", trigger });
};

/** @param {{ id: string, ui: Ui, isOn: boolean }} params */
const repoButton = ({ id, ui, isOn }) => {
  const { tokens, c } = ui;
  return div().id(id).relative().flex().flex_row().items_center().min_w(0).max_w_full().h(tokens.size.ctlH).px(tokens.space.s4).gap(tokens.space.s3).rounded(tokens.radius.sm).cursor_pointer()
    .when(isOn, (/** @type {any} */ b) => b.bg(c.hover));
};

// Refresh, an icon button whose icon turns while gh answers a refresh the user asked for.
/** @param {{ gh: GithubState | null, ui: Ui, isBusy: boolean }} params */
const refreshButton = ({ gh, ui, isBusy }) => {
  const { tokens, c, motion } = ui;
  const id = "gh-refresh";
  const isHover = isHovered({ ui, id });
  const arrow = icon({ id: `${id}-icon`, name: "sync", size: tokens.size.icon, color: isHover ? c.text : c.textSubtle });
  const onPress = (/** @type {any} */ cx) => {
    refreshGithub();
    cx.notify();
  };
  return asStop(trackHover(div().id(id).relative().flex_none().size(tokens.size.ctlHSm).flex().items_center().justify_center().rounded(tokens.radius.sm).cursor_pointer()
    .role("button").accessibility_label(isBusy ? "Refreshing" : "Refresh").tooltip(isBusy ? "Refreshing" : "Refresh")
    .child(hoverLayer({ id: `${id}-hover`, ui, isOn: isHover, color: c.hover, radius: tokens.radius.sm }))
    .child(isBusy && motion.spinMs > 0 ? arrow.spin(motion.spinMs) : arrow)
    .child(ringLayer({ id: `${id}-ring`, ui, isOn: hasRing({ gh, name: "refresh" }), radius: tokens.radius.sm }))
    .on_click((/** @type {any} */ _e, /** @type {any} */ cx) => onPress(cx)), { ui, id }), { gh, name: "refresh", onPress });
};

/** @param {{ gh: GithubState | null, ui: Ui, view: GithubView, name: string }} params */
const head = ({ gh, ui, view, name }) => {
  const { repo } = view;
  return islandHead({ id: "github-head", ui, children: [
    // The picker's icon starts on the head's own padding.
    div().flex_1().min_w(0).flex().when(view.repos.length > 0, (/** @type {any} */ el) => el.ml(-ui.tokens.space.s4)).child(repoPicker({ gh, ui, view, name })),
    div().flex_none().flex().flex_row().items_center().gap(ui.tokens.space.s1).children([
      ...(repo ? [
        refreshButton({ gh, ui, isBusy: view.isUserRefresh }),
        asStop(iconButton({
          id: "gh-open", ui, iconName: "external", size: "sm", tooltip: OPEN_LABEL, ariaLabel: OPEN_LABEL, isFocused: hasRing({ gh, name: "open" }), onClick: (cx) => openGithubUrl({ url: repo.pullsUrl, cx }),
        }), { gh, name: "open", onPress: (cx) => openGithubUrl({ url: repo.pullsUrl, cx }) }),
      ] : []),
      asStop(panelClose({ ui, name, isFocused: hasRing({ gh, name: "close" }) }), { gh, name: "close", onPress: () => closePanel() }),
    ]),
  ] });
};

/** @param {{ view: any, ui: Ui, tab: import("../model/panelTabs.js").PanelTab }} params */
export const render = ({ view: copy, ui, tab }) => {
  const gh = stateOf(copy);
  const read = readView();
  const stops = getGithubStops(read.groups);
  const scene = readGithubScene();
  const view = { ...read, chips: getShownChips({ chips: read.chips, defs: read.filterDefs, open: gh?.menu?.kind === "chip" ? gh.menu.field : null }) };
  if (gh) {
    if (scene && scene.at !== gh.scene) {
      gh.scene = scene.at;
      gh.at = scene.stop?.(stops) ?? null;
      const atStop = stops.find((x) => x.key === gh.at);
      gh.menu = scene.menu ? makeGithubMenu({ gh, kind: scene.menu, field: scene.field ?? null, row: atStop?.kind === "pr" ? atStop.row : null }) : null;
      if (gh.menu) {
        // As a click leaves it: the keyboard in the menu, or in the set's name.
        gh.menu.isNaming = scene.isNaming === true;
        const holder = gh.menu.isNaming ? gh.name : gh.menuHandle;
        gh.name.set_value("");
        copy.asyncCx.timer.after(0, () => holder.focus());
      }
      gh.hoverRow = scene.hovered === undefined ? null : view.groups.flatMap((g) => g.rows)[scene.hovered]?.id ?? null;
      gh.sectionDrag = { ...emptySectionDrag(), ...scene.dragged, isScene: scene.dragged !== undefined };
      gh.isKeyboard = gh.at !== null;
      if (!gh.menu && (gh.isKeyboard || scene.hasKeyboard)) copy.asyncCx.timer.after(0, () => gh.handle.focus());
    }
    if (view.activeSet && view.repo) gh.usedSet = { repo: view.repo.repo, id: view.activeSet.id };
    syncText({ view: copy, gh, text: view.text });
    followSearch({ view: copy, gh });
    takeFocusBack({ view: copy, gh });
    pulseSkeleton({ view: copy, gh, ui, isLoading: view.status === "loading" });
    // The line's edges fade by its layout, known only once these chips are drawn.
    const chipsDrawn = view.chips.map((c) => `${c.title}${c.text}`).join("|");
    if (chipsDrawn !== gh.chipsDrawn) {
      gh.chipsDrawn = chipsDrawn;
      copy.asyncCx.timer.after(0, (/** @type {any} */ cx) => cx.notify());
    }
  }
  const hasBar = view.status !== "idle" && view.status !== "notConnected" && view.status !== "error";
  if (gh) {
    const list = JSON.stringify([view.repo?.repo, view.scope, view.filters, view.text]);
    // An open menu keeps its own row, wherever that went.
    if (!gh.menu) gh.at = followPlace({ stops, at: gh.at, list, place: gh.place });
    gh.place = getPlace({ stops, at: gh.at, list }) ?? gh.place;
  }
  let at = gh?.at ?? null;
  if (gh) {
    gh.order = getFocusOrder({ view, stops, hasBar });
    keepFocus({ view: copy, gh });
    keepMenuFocus({ view: copy, gh });
    askPictures({ gh, view });
    // The lit row: with the keyboard on the list, or on the panel after a click.
    const name = getFocusedStop(gh);
    if (name !== null) at = getStopAt({ stops, name, at })?.key ?? null;
    else if (!gh.handle.is_focused()) at = null;
  }
  let root = v_flex().id("github").size_full().min_w(0)
    .child(head({ gh, ui, view, name: tab.name }))
    .when(hasBar, (/** @type {any} */ el) => el.child(githubBar({ gh, ui, view, onList: (cx) => handleToList({ gh, cx }), onEscape: (cx) => handleEscape({ gh, cx }), onClear: (cx) => handleClearSearch({ gh, cx }), onStep: (step, cx) => handleStep({ gh, step, isSearch: true, cx }) })))
    .child(githubList({ gh, ui, view, stops, at }));
  if (!gh) return root;
  root = root.key_context(CONTEXT).track_focus(gh.handle)
    .on_size_change((/** @type {{ width: number }} */ { width }, /** @type {any} */ cx) => {
      // Window points, in layout units.
      const next = width / (Number(settings()?.zoom ?? 1) || 1);
      if (next === gh.width) return;
      gh.width = next;
      cx.notify();
    })
    .on_mouse_down("left", () => {
      gh.isKeyboard = false;
    })
    .on_action("gh-next", (/** @type {any} */ _e, /** @type {any} */ cx) => handleStep({ gh, step: 1, cx }))
    .on_action("gh-prev", (/** @type {any} */ _e, /** @type {any} */ cx) => handleStep({ gh, step: -1, cx }))
    .on_action("gh-move-up", (/** @type {any} */ _e, /** @type {any} */ cx) => handleMoveKey({ step: -1, cx }))
    .on_action("gh-move-down", (/** @type {any} */ _e, /** @type {any} */ cx) => handleMoveKey({ step: 1, cx }))
    .on_action("gh-escape", (/** @type {any} */ _e, /** @type {any} */ cx) => handleEscape({ gh, cx }))
    // Tab came in from outside: nothing else tells the panel it has the keyboard now.
    .on_key_up((/** @type {any} */ e, /** @type {any} */ cx) => {
      if (e.key !== "tab" || getFocusedStop(gh) === null) return;
      gh.isKeyboard = true;
      cx.notify();
    })
    .on_key_down((/** @type {any} */ e, /** @type {any} */ cx) => {
      if (!handleKey({ gh, e, cx })) return;
      cx.stop_propagation();
      cx.notify();
    });
  return root;
};
