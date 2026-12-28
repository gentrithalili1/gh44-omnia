// The GitHub tab of the right panel (docs/redesign/comps/github-tab.html): the pull requests of the
// active space's repo, by who has to act. This file holds the head, the state and the keys; the
// search bar is githubBar.js, the menus githubMenus.js, the list githubRows.js, the data io/github.js.
// The keys work only while the panel has the keyboard (a click in it, or Herdr's pane.go).
import { div } from "gpui-kit";
import { v_flex, InputState, ScrollHandle } from "gpui-base";
import { checking, settings } from "herdr";
import { getGithubStops, stepGithubStop } from "../model/githubPanel.js";
import { openGithubUrl, readGithub, refreshGithub, runGithubAction, setGithubText, toggleGithubGroup } from "../io/github.js";
import { openGithubDetails } from "../io/githubDetailsDialog.js";
import { hoverLayer, iconButton, isHovered, islandHead, trackHover } from "../ui/kit.js";
import { icon } from "../ui/icons.js";
import { panelClose } from "./panelClose.js";
import { MENU_KEYS } from "./newWorkSelect.js";
import { SEARCH_KEYS, githubBar } from "./githubBar.js";
import { handleMenuSearch, isGithubMenuOpen, makeGithubMenu, toggleGithubMenu, withGithubMenu } from "./githubMenus.js";
import { countGithubNotes, githubList } from "./githubRows.js";
import { readGithubScene } from "./githubScenes.js";

/** @typedef {import("../ui/kit.js").Ui} Ui */
/** @typedef {import("../io/github.js").GithubView} GithubView */
/** @typedef {import("../model/githubPanel.js").GithubStop} GithubStop */
// handle: the panel's keyboard; at: the stop it is on (model/githubPanel.js); isKeyboard: a key moved
// it last, so its ring shows. hoverRow, hoverAct: the row and the button under the pointer, by row id.
/**
 * @typedef {{ handle: any, menuHandle: any, search: any, menuSearch: any, name: any, scroll: any, menuScroll: any, isSearchFocused: boolean,
 *   isKeyboard: boolean, at: string | null, hoverRow: string | null, hoverAct: string | null, width: number, menu: import("./githubMenus.js").GithubMenu | null,
 *   closedMenu: string | null, closedAt: number, isSyncing: boolean, scene: number }} GithubState
 */

const CONTEXT = "DeskGithub";
const KEYS = [{ keystroke: "escape", action: "gh-escape", context: CONTEXT }, ...SEARCH_KEYS, ...MENU_KEYS];

/** @param {any} view @returns {GithubState | null} */
const stateOf = (view) => view.github ?? null;

/** @param {{ view: any, cx: any }} params */
export const init = ({ view, cx }) => {
  if (checking()) return;
  /** @type {GithubState} */
  const gh = {
    handle: cx.focus_handle(), menuHandle: cx.focus_handle(), search: InputState.new({ value: readGithub().text }), menuSearch: InputState.new({ value: "" }), name: InputState.new({ value: "" }),
    scroll: ScrollHandle.new(), menuScroll: ScrollHandle.new(), isSearchFocused: false, isKeyboard: false, at: null, hoverRow: null, hoverAct: null, width: 0,
    menu: null, closedMenu: null, closedAt: 0, isSyncing: false, scene: 0,
  };
  view.github = gh;
  cx.bind_keys(KEYS);
  gh.search.on("change", (/** @type {any} */ _e, /** @type {any} */ cx) => {
    if (gh.search.value() !== readGithub().text) setGithubText(gh.search.value());
    cx.notify();
  });
  for (const event of /** @type {const} */ (["focus", "blur"])) {
    gh.search.on(event, (/** @type {any} */ _e, /** @type {any} */ cx) => {
      gh.isSearchFocused = event === "focus";
      cx.notify();
    });
  }
  gh.menuSearch.on("change", (/** @type {any} */ _e, /** @type {any} */ cx) => handleMenuSearch({ gh, cx }));
  gh.name.on("change", (/** @type {any} */ _e, /** @type {any} */ cx) => cx.notify());
};

// pane.go onto the panel, or a popup over it closed.
/** @param {{ view: any, cx: any }} params */
export const handleFocus = ({ view, cx }) => {
  stateOf(view)?.handle.focus();
  cx.notify();
};

// The view as shown: in a render-check scene, the demo's with the scene's change.
const readView = () => {
  const view = readGithub();
  return readGithubScene()?.change?.(view) ?? view;
};

// The text went from outside the field (another repo, Clear filters): the field follows it, a tick
// later, as a render may not write to it.
/** @param {{ view: any, gh: GithubState, text: string }} params */
const syncText = ({ view, gh, text }) => {
  if (gh.isSyncing || gh.search.value() === text) return;
  gh.isSyncing = true;
  view.asyncCx.timer.after(0, (/** @type {any} */ cx) => {
    gh.isSyncing = false;
    const now = readGithub().text;
    if (gh.search.value() !== now) gh.search.set_value(now);
    cx.notify();
  });
};

// ── Keys ──

/** @param {{ gh: GithubState, stop: GithubStop | null }} params */
const goTo = ({ gh, stop }) => {
  if (!stop) return;
  const view = readView();
  gh.at = stop.key;
  gh.isKeyboard = true;
  gh.scroll.scroll_to_item(countGithubNotes(view) + getGithubStops(view.groups).findIndex((s) => s.key === stop.key));
};

// ↓ or ↵ in the search: the list takes the keyboard, on its first PR or where it was.
/** @param {{ gh: GithubState | null, cx: any }} params */
const handleToList = ({ gh, cx }) => {
  if (!gh) return;
  const stops = getGithubStops(readView().groups);
  goTo({ gh, stop: stops.find((s) => s.key === gh.at) ?? stepGithubStop({ stops, at: null, step: 1 }) });
  gh.handle.focus();
  cx.notify();
};

// esc clears the search; with none, it leaves the field for the list.
/** @param {{ gh: GithubState | null, cx: any }} params */
const handleEscape = ({ gh, cx }) => {
  if (!gh) return;
  if (gh.search.value() !== "") {
    gh.search.set_value("");
    setGithubText("");
  } else gh.handle.focus();
  cx.notify();
};

/** @param {{ stop: GithubStop, isDetails: boolean, cx: any }} params */
const handleStop = ({ stop, isDetails, cx }) => {
  if (stop.kind === "group") toggleGithubGroup(stop.group.id);
  else if (isDetails) openGithubDetails({ pr: stop.row.pr });
  else runGithubAction({ id: stop.row.id, cx });
};

// The old Omnia's list keys. True: the key was the panel's.
/** @param {{ gh: GithubState, e: any, cx: any }} params */
const handleKey = ({ gh, e, cx }) => {
  // Only with the keyboard on the panel itself: a text field or a menu in it has its own keys, and
  // isSearchFocused comes from events a window in the background never gets. A chord is the window's.
  if (!gh.handle.is_focused() || gh.menu || e.modifiers?.control || e.modifiers?.platform || e.modifiers?.alt) return false;
  // On some keyboards / is on another key.
  if (e.key === "/" || e.key_char === "/") {
    gh.search.focus();
    return true;
  }
  const stops = getGithubStops(readView().groups);
  const stop = stops.find((s) => s.key === gh.at) ?? null;
  switch (e.key) {
    case "j":
    case "down":
      goTo({ gh, stop: stepGithubStop({ stops, at: gh.at, step: 1 }) });
      return true;
    case "k":
    case "up":
      goTo({ gh, stop: stepGithubStop({ stops, at: gh.at, step: -1 }) });
      return true;
    case "space":
    case "enter":
      if (stop) handleStop({ stop, isDetails: e.key === "space", cx });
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
  const trigger = trackHover(repoButton({ id, ui, isOn }).child(text).child(icon({ name: "down", size: tokens.size.iconSm, color: c.textSubtle }))
    .role("button").accessibility_label(`Repo: ${view.repo?.name ?? "none"}. Switch repo`).tooltip("Switch repo")
    .on_click((/** @type {any} */ _e, /** @type {any} */ cx) => toggleGithubMenu({ gh, kind: "repo", cx })), { ui, id });
  return withGithubMenu({ gh, ui, view, kind: "repo", trigger });
};

/** @param {{ id: string, ui: Ui, isOn: boolean }} params */
const repoButton = ({ id, ui, isOn }) => {
  const { tokens, c } = ui;
  return div().id(id).flex().flex_row().items_center().min_w(0).max_w_full().h(tokens.size.ctlH).px(tokens.space.s4).gap(tokens.space.s3).rounded(tokens.radius.sm).cursor_pointer()
    .when(isOn, (/** @type {any} */ b) => b.bg(c.hover));
};

// Refresh, an icon button whose icon turns while gh answers.
/** @param {{ ui: Ui, isBusy: boolean }} params */
const refreshButton = ({ ui, isBusy }) => {
  const { tokens, c, motion } = ui;
  const id = "gh-refresh";
  const isHover = isHovered({ ui, id });
  const arrow = icon({ id: `${id}-icon`, name: "sync", size: tokens.size.icon, color: isHover ? c.text : c.textSubtle });
  return trackHover(div().id(id).relative().flex_none().size(tokens.size.ctlHSm).flex().items_center().justify_center().rounded(tokens.radius.sm).cursor_pointer()
    .role("button").accessibility_label(isBusy ? "Refreshing" : "Refresh").tooltip(isBusy ? "Refreshing" : "Refresh")
    .child(hoverLayer({ id: `${id}-hover`, ui, isOn: isHover, color: c.hover, radius: tokens.radius.sm }))
    .child(isBusy && motion.spinMs > 0 ? arrow.spin(motion.spinMs) : arrow)
    .on_click((/** @type {any} */ _e, /** @type {any} */ cx) => {
      refreshGithub();
      cx.notify();
    }), { ui, id });
};

/** @param {{ gh: GithubState | null, ui: Ui, view: GithubView, name: string }} params */
const head = ({ gh, ui, view, name }) => {
  const { repo } = view;
  return islandHead({ id: "github-head", ui, children: [
    // The picker's text starts on the head's own padding.
    div().flex_1().min_w(0).flex().when(view.repos.length > 0, (/** @type {any} */ el) => el.ml(-ui.tokens.space.s4)).child(repoPicker({ gh, ui, view, name })),
    div().flex_none().flex().flex_row().items_center().gap(ui.tokens.space.s1).children([
      ...(repo ? [
        refreshButton({ ui, isBusy: view.status === "loading" || view.isRefreshing }),
        iconButton({ id: "gh-open", ui, iconName: "external", size: "sm", tooltip: "Pull requests on GitHub", ariaLabel: "Pull requests on GitHub", onClick: (cx) => openGithubUrl({ url: repo.pullsUrl, cx }) }),
      ] : []),
      panelClose({ ui, name }),
    ]),
  ] });
};

/** @param {{ view: any, ui: Ui, tab: import("../model/panelTabs.js").PanelTab }} params */
export const render = ({ view: copy, ui, tab }) => {
  const gh = stateOf(copy);
  const view = readView();
  const stops = getGithubStops(view.groups);
  const scene = readGithubScene();
  if (gh) {
    if (scene && scene.at !== gh.scene) {
      gh.scene = scene.at;
      gh.menu = scene.menu ? makeGithubMenu({ gh, kind: scene.menu, field: scene.field ?? null }) : null;
      if (gh.menu) {
        // As a click leaves it: the keyboard in the menu, or in the set's name.
        gh.menu.isNaming = scene.isNaming === true;
        const holder = gh.menu.isNaming ? gh.name : gh.menuHandle;
        gh.name.set_value("");
        copy.asyncCx.timer.after(0, () => holder.focus());
      }
      gh.at = scene.stop?.(stops) ?? null;
      gh.isKeyboard = gh.at !== null;
      if (gh.isKeyboard) copy.asyncCx.timer.after(0, () => gh.handle.focus());
    }
    syncText({ view: copy, gh, text: view.text });
  }
  const hasKeyboard = Boolean(gh?.handle.is_focused()) || Boolean(scene?.stop);
  const hasBar = view.status !== "idle" && view.status !== "notConnected" && view.status !== "error";
  let root = v_flex().id("github").size_full().min_w(0)
    .child(head({ gh, ui, view, name: tab.name }))
    .when(hasBar, (/** @type {any} */ el) => el.child(githubBar({ gh, ui, view, onList: (cx) => handleToList({ gh, cx }), onEscape: (cx) => handleEscape({ gh, cx }) })))
    .child(githubList({ gh, ui, view, stops, at: hasKeyboard ? gh?.at ?? null : null }));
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
    .on_action("gh-escape", (/** @type {any} */ _e, /** @type {any} */ cx) => handleEscape({ gh, cx }))
    .on_key_down((/** @type {any} */ e, /** @type {any} */ cx) => {
      if (!handleKey({ gh, e, cx })) return;
      cx.stop_propagation();
      cx.notify();
    });
  return root;
};
