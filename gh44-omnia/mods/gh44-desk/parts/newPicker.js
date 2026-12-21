// The New picker (model/newPicker.js), a popup overlay ({ part: "newPicker", query }) opened by
// io/newPicker.js: the select menu New work's pickers use, with its search focused. ↑↓ move, ↵ or a
// click picks, tab (or the lit row's Write a task) opens New work there, esc closes. A folder's title
// folds it and a pin pins its repo, both shared with New work's [where] (hub/new-agent.json).
import { div } from "gpui-kit";
import { InputState, ScrollHandle } from "gpui-base";
import { props, closeOverlay, checking, spaces } from "herdr";
import { NEW_WORK_COPY } from "../model/newWork.js";
import { NEW_PICKER_COPY, getNewPickerGroups, getPickHint, isPlace } from "../model/newPicker.js";
import { readWorld, isDemo } from "../io/live.js";
import { forgetRowMenu } from "../io/rowActions.js";
import { loadNwSources, readNwSourcesSeen, togglePin, toggleFolder } from "../io/newWork.js";
import { runPick, writeTaskThere } from "../io/newPicker.js";
import { pop, enter, isEntered } from "../ui/motion.js";
import { MENU_KEYS, selectMenu, getMenuItems, getMenuChild } from "./newWorkSelect.js";

/** @typedef {import("../model/newWork.js").NwGroup} NwGroup */
/** @typedef {{ search: any, focus: any, scroll: any, index: number, overlay: string | null, sources: import("../io/newWork.js").NwSources | null,
 *   stages: Record<string, "from" | "to"> }} PickerState */

const STAGE_KEY = "newPicker";
const PANEL_W = 376;
const LIST_ROWS = 14;

/** @param {any} view @returns {PickerState | null} */
const stateOf = (view) => view.newPicker ?? null;

/** @param {{ view: any, cx: any }} params */
export const init = ({ view, cx }) => {
  if (checking() || view.part !== "newPicker") return;
  const p = props() ?? {};
  /** @type {PickerState} */
  const picker = {
    search: InputState.new({ value: typeof p.query === "string" ? p.query : "" }), focus: cx.focus_handle(), scroll: ScrollHandle.new(), index: 0,
    overlay: typeof p.overlay === "string" ? p.overlay : null, sources: readNwSourcesSeen(), stages: {},
  };
  view.newPicker = picker;
  cx.bind_keys(MENU_KEYS);
  picker.search.on("change", (/** @type {any} */ _e, /** @type {any} */ cx) => {
    picker.index = 0;
    cx.notify();
  });
  picker.search.focus();
  enter({ stages: picker.stages, key: STAGE_KEY, cx, motion: view.motion });
  cx.spawn(async (/** @type {any} */ cx) => {
    picker.sources = await loadNwSources();
    const [first] = getMenuItems(readGroups(picker)).options;
    if (p.press === "tab" && first) {
      handleTask({ picker, value: first.value });
      return;
    }
    cx.notify();
  });
};

// The overlay went (esc, a click beside it, a pick): forget it.
/** @param {{ view: any }} params */
export const close = ({ view }) => forgetRowMenu(stateOf(view)?.overlay ?? null);

/** @param {PickerState} picker */
const closePicker = (picker) => {
  forgetRowMenu(picker.overlay);
  if (picker.overlay) closeOverlay(picker.overlay);
};

/** @param {PickerState} picker @returns {NwGroup[]} */
const readGroups = ({ sources, search }) => getNewPickerGroups({
  spaces: isDemo() ? readWorld().spaces : spaces(), spaceRepos: sources?.spaceRepos ?? [], listed: sources?.listed ?? [], pinned: sources?.pinned ?? [],
  // Not read yet: say nothing about the folder.
  collapsed: sources?.collapsed ?? [], hasReposFolder: sources === null || Boolean(sources.reposFolder), query: search.value(),
});

// ── Handlers ──

/** @param {{ picker: PickerState, value: string }} params */
const handlePick = ({ picker, value }) => {
  const query = picker.search.value();
  closePicker(picker);
  runPick({ value, query });
};

/** @param {{ picker: PickerState, value: string }} params */
const handleTask = ({ picker, value }) => {
  if (!isPlace(value)) {
    handlePick({ picker, value });
    return;
  }
  closePicker(picker);
  writeTaskThere({ value });
};

/** @param {{ picker: PickerState, groups: NwGroup[], step: number, cx: any }} params */
const handleMove = ({ picker, groups, step, cx }) => {
  const count = getMenuItems(groups).options.length;
  if (count === 0) return;
  picker.index = (Math.min(picker.index, count - 1) + step + count) % count;
  picker.scroll.scroll_to_item(Math.max(0, getMenuChild({ groups, n: picker.index })));
  cx.notify();
};

// A folder folded or a repo pinned: the picker stays open with the keyboard in its search.
/** @param {{ picker: PickerState, change: () => ReturnType<typeof togglePin>, cx: any }} params */
const handleChange = ({ picker, change, cx }) => {
  cx.spawn(async (/** @type {any} */ cx) => {
    picker.sources = await change() ?? picker.sources;
    picker.search.focus();
    cx.notify();
  });
};

/** @param {{ view: any, ui: import("../ui/kit.js").Ui }} params */
export const render = ({ view, ui }) => {
  const picker = stateOf(view);
  if (!picker) return div();
  const groups = readGroups(picker);
  const { options } = getMenuItems(groups);
  const lit = options[Math.min(picker.index, options.length - 1)] ?? null;
  const panel = selectMenu({
    id: "new-picker", ui, groups, value: null, index: picker.index, search: picker.search, searchPlaceholder: NEW_PICKER_COPY.search,
    emptyText: NEW_WORK_COPY.noMatch, focus: picker.focus, scroll: picker.scroll, width: PANEL_W, maxRows: LIST_ROWS, footer: getPickHint(lit?.value ?? null),
    onMove: (step, cx) => handleMove({ picker, groups, step, cx }),
    onPick: (value) => handlePick({ picker, value }),
    onTab: (value) => handleTask({ picker, value }),
    tabAction: { label: NEW_PICKER_COPY.writeTask, isShown: isPlace },
    onClose: () => closePicker(picker),
    onMouseDownOut: () => closePicker(picker),
    onPin: (repo, cx) => handleChange({ picker, change: () => togglePin({ repo }), cx }),
    pinCopy: { pin: NEW_WORK_COPY.pin, unpin: NEW_WORK_COPY.unpin },
    onFold: (folder, cx) => handleChange({ picker, change: () => toggleFolder({ folder }), cx }),
  });
  return pop(panel, { isIn: isEntered({ stages: picker.stages, key: STAGE_KEY }), motion: ui.motion });
};
