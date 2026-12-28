// What a PR type runs, picked from New work's select menu with its search (parts/newWorkSelect.js):
// the picked one first, then Open on GitHub and the installed skills, by their full names. The PR details dialog and Settings › GitHub share
// it. A pick saves for every PR of that type. A chosen skill that is gone stays, marked "not installed".
// Under the rows: that the skills still load, or that they failed, with Try again.
// The dialog makes one state (createSkillPicker) for all its pickers: one menu is open at a time.
import { div } from "gpui-kit";
import { InputState, Popup, ScrollHandle } from "gpui-base";
import { SKILL_PICKER_COPY, getFullChoiceLabel, getPickerGroups, getSkillsNote, isChoiceMissing } from "../model/githubPicker.js";
import { readGithubSkillsStatus, retryGithubSkills, setGithubChoice } from "../io/github.js";
import { field } from "../ui/kit.js";
import { icon } from "../ui/icons.js";
import { MENU_KEYS, getMenuChild, getMenuItems, selectMenu } from "./newWorkSelect.js";

/** @typedef {import("../model/githubTypes.js").GithubTypeId} GithubTypeId */
/** @typedef {{ open: GithubTypeId | null, index: number, isOnRetry: boolean, search: any, scroll: any, focus: any, closed: GithubTypeId | null, closedAt: number }} SkillPickerState */

// Fits "gh44-resolve-conflicts" with "not installed" after it.
const FIELD_W = 264;
const MENU_W = 304;
// A press outside an open menu closes it; its click on the same field must not reopen it.
const REOPEN_GUARD_MS = 400;

/** @param {{ cx: any }} params @returns {SkillPickerState} */
export const createSkillPicker = ({ cx }) => {
  /** @type {SkillPickerState} */
  const picker = { open: null, index: 0, isOnRetry: false, search: InputState.new({ value: "" }), scroll: ScrollHandle.new(), focus: cx.focus_handle(), closed: null, closedAt: 0 };
  cx.bind_keys(MENU_KEYS);
  picker.search.on("change", (/** @type {any} */ _e, /** @type {any} */ cx) => {
    picker.index = 0;
    picker.isOnRetry = false;
    cx.notify();
  });
  return picker;
};

/**
 * One type's picker. handle: its focus handle; the keyboard returns to it when the menu closes.
 * @param {{ id: string, ui: import("../ui/kit.js").Ui, picker: SkillPickerState | null, handle: any, typeId: GithubTypeId, choice: string,
 *   options: import("../model/githubPicker.js").ChoiceOption[] }} params
 */
export const skillPicker = ({ id, ui, picker, handle, typeId, choice, options }) => {
  const { tokens, c } = ui;
  const isOpen = picker?.open === typeId;
  const isMissing = isChoiceMissing({ options, choice });
  /** @param {any} cx */
  const open = (cx) => {
    if (!picker) return;
    const groups = getPickerGroups({ options, choice, query: "" });
    picker.open = typeId;
    picker.isOnRetry = false;
    picker.search.set_value("");
    picker.index = Math.max(0, getMenuItems(groups).options.findIndex((o) => o.value === choice));
    picker.scroll.scroll_to_item(Math.max(0, getMenuChild({ groups, n: picker.index })));
    picker.search.focus();
    cx.notify();
  };
  /** @param {any} cx */
  const close = (cx) => {
    if (picker) picker.open = null;
    handle?.focus();
    cx.notify();
  };
  const label = getFullChoiceLabel(choice);
  let trigger = field({
    id, ui, width: FIELD_W, isInvalid: isMissing, isFocused: isOpen || Boolean(handle?.is_focused()),
    onClick: (cx) => {
      if (picker?.closed === typeId && Date.now() - picker.closedAt < REOPEN_GUARD_MS) return;
      if (isOpen) close(cx);
      else open(cx);
    },
    children: [
      div().flex_1().min_w(0).truncate().child(label),
      ...(isMissing ? [div().flex_none().text_size(tokens.type.xs).text_color(c.blockedText).child(SKILL_PICKER_COPY.missing)] : []),
      icon({ name: "down", size: tokens.size.iconSm, color: c.textMuted }),
    ],
  }).tooltip(isMissing ? `${label}, ${SKILL_PICKER_COPY.missing}` : label);
  if (handle) {
    trigger = trigger.track_focus(handle).on_key_down((/** @type {any} */ e, /** @type {any} */ cx) => {
      if (!["enter", "space", "down"].includes(e.key)) return;
      cx.stop_propagation();
      open(cx);
    });
  }
  const popup = Popup.new(`${id}-popup`, trigger).anchor("top_right");
  if (!picker || !isOpen) return popup;
  const groups = getPickerGroups({ options, choice, query: picker.search.value() });
  const count = getMenuItems(groups).options.length;
  const note = getSkillsNote(readGithubSkillsStatus());
  const isOnRetry = picker.isOnRetry && note?.isError === true;
  return popup.content(selectMenu({
    id: `${id}-menu`, ui, groups, value: choice, index: picker.index, search: picker.search, searchPlaceholder: SKILL_PICKER_COPY.search,
    emptyText: SKILL_PICKER_COPY.noMatch, focus: picker.focus, scroll: picker.scroll, width: MENU_W,
    strip: note && {
      count: null, note, foot: isOnRetry ? "retry" : null,
      onFoot: (_foot, cx) => {
        picker.isOnRetry = false;
        retryGithubSkills();
        cx.notify();
      },
    },
    // Tab: onto Try again and back; with nothing under the rows it picks the lit one, as in every select menu.
    onTab: note && ((_value, cx) => {
      picker.isOnRetry = note.isError && !isOnRetry;
      cx.notify();
    }),
    onMove: (step, cx) => {
      picker.isOnRetry = false;
      cx.notify();
      // ↑ from Try again: the row it came from.
      if (count === 0 || isOnRetry) return;
      picker.index = (Math.min(picker.index, count - 1) + step + count) % count;
      picker.scroll.scroll_to_item(Math.max(0, getMenuChild({ groups, n: picker.index })));
      cx.notify();
    },
    onPick: (value, cx) => {
      setGithubChoice({ typeId, choice: value });
      close(cx);
    },
    onClose: close,
    onMouseDownOut: (cx) => {
      picker.open = null;
      picker.closed = typeId;
      picker.closedAt = Date.now();
      // The keyboard would go with the menu; what the press lands on may still take it.
      handle?.focus();
      cx.notify();
    },
  }));
};
