// The view editor: gh44-agents' Edit view sheet (viewSheet.js), its sizes, hover fills, tooltips and
// focus rings, in Desk's colors. A 420px dialog: the header (pen, "Edit view", ×), the view name, the
// sections nested three deep (grip, color, name, Add a rule, add subsection, delete) each with its
// rule chips, Add section, Teams in no section (Desk's own), and the footer (Delete view, the keys,
// Done). Every edit is saved at once (io/views.js putViewLive), so the sidebar follows as you type;
// Done, ↵, esc or × close. New view… made the view before it opened; closed still empty, it goes
// again. Sections move with ⌥↑ ⌥↓, nest with ⌘] ⌘[, or by dragging the grip (sideways nests).
// Deleting a section with subsections, and Delete view, ask first in the footer. Tab and ⇧Tab walk
// the fields and buttons. Opened by io/views.js openViewEditor as a dialog overlay of gh44-desk
// ({ part: "viewEditor", viewId, nameRuleFor, isNew, focusSectionId, deleteSectionId, prevLens }). The rule picker
// and the select are popups inside the dialog. The panel pops in (A5).
import { div, svg } from "gpui-kit";
import { v_flex, h_flex, Input, InputState, Popup } from "gpui-base";
import { props, closeOverlay, checking, settings } from "herdr";
import {
  getEditorDraft, setDraftName, setDraftRest, setSectionName, setSectionColor, getSectionColorStep, addSection, deleteSection, indentSection, moveSection,
  nestSection, canAddSubsection, getSubtreeIds, getSectionTreeDrop, addDraftRule, addNameRule, removeDraftRule, flipDraftRule, setRuleText, toSavedView,
  getDeleteViewPrompt, getDeleteSectionPrompt, SECTION_COLORS, VIEW_COPY,
} from "../model/views.js";
import { getSectionOrder, getRuleFieldItems, getRuleValueItems, ruleText, valueLabel, FIELD } from "../model/rules.js";
import { DRAG_THRESHOLD } from "../model/drop.js";
import { getSpaceColors } from "../model/tokens.js";
import { hoverLayer, kbd, trackHover, isHovered, dot, radioMark } from "../ui/kit.js";
import { icon, iconPath, hueColor } from "../ui/icons.js";
import { glyph } from "../ui/glyphs.js";
import { pop, enter, isEntered } from "../ui/motion.js";
import { readWorld } from "../io/live.js";
import { showToast } from "../io/toasts.js";
import {
  readView, readViewList, newId, putViewLive, deleteView, dropEmptyNewView, clearSectionTeams, readFiledRoots, forgetViewEditor, closeViewEditor, VIEW_EDITOR_BOX,
} from "../io/views.js";

/** @typedef {import("../ui/kit.js").Ui} Ui */
/** @typedef {import("../model/views.js").ViewDraft} ViewDraft */
/** @typedef {import("../model/rules.js").Rule} Rule */
/** @typedef {import("../model/rules.js").ViewSection} ViewSection */
/** @typedef {any} FocusHandle */
/** @typedef {{ color: FocusHandle, rule: FocusHandle, addChild: FocusHandle, remove: FocusHandle }} SectionStops */
/**
 * The dialog's own state on the view. inputs: the name ("name"), each section's name ("sec:<id>")
 * and each "name contains" rule's text ("rule:<id>:<index>"); focusKey: the field with the keyboard.
 * picker: the open rule picker (its section, the field once picked); restOpen: the select's menu.
 * colorOpen: the section whose swatches show. confirm: the footer's question. drag: a grip's press,
 * a drag once past DRAG_THRESHOLD (px at zoom 1). heights: each section block's height, for where
 * a drag lands. stops and sectionStops: the buttons in the Tab order (null under check).
 * @typedef {{ overlay: string | null, isNew: boolean, prevLens: string | null, draft: ViewDraft, inputs: Record<string, any>, focusKey: string | null,
 *   stages: Record<string, "from" | "to">, picker: { sectionId: string, field: string | null, index: number } | null, restOpen: boolean, restIndex: number,
 *   colorOpen: string | null, confirm: { kind: "view" } | { kind: "section", id: string } | null,
 *   drag: { id: string, startX: number, startY: number, dx: number, dy: number, isMoving: boolean } | null, heights: Record<string, number>,
 *   stops: Record<"add" | "rest" | "done" | "deleteView" | "cancel" | "confirm", FocusHandle> | null, sectionStops: Record<string, SectionStops> }} VeState
 */

const STAGE_KEY = "panel";
// gh44-agents' Edit view sheet (viewSheet.js, newAgentBox.js boxHeader and field, menuBoxes.js
// VIEW_SHEET_BOX), px: 420 wide, 16 padding, 12 between parts; 12.5 text, a 13.5 title, 10.5
// labels and hints; 26px text boxes (8 sides, radius 6); 28px section rows with 6 gaps, nested 18
// a level, 4 between rows; 22px buttons (radius 5) with 13px icons; an 18px color button with a
// 10px dot; a 12px grip; 24px footer buttons (9 sides, 12 text) 2px below the rest.
const SHEET = {
  width: 420, pad: 16, gap: 12, text: 12.5, title: 13.5, label: 10.5, mark: 14, headGap: 8,
  inputH: 26, inputPad: 8, inputRadius: 6, rowH: 28, rowGap: 6, indent: 18, listGap: 4,
  button: 22, buttonRadius: 5, icon: 13, color: 18, colorDot: 10, grip: 12, footH: 24, footPad: 9, footText: 12, footTop: 2,
};
// A dragged section and what moves with it.
const DRAGGED_OPACITY = 0.4;
// Hovered solid buttons fade a little; Delete view's red text a little more.
const SOLID_HOVER = 0.88;
const DANGER_HOVER = 0.8;
// Desk's own: a 14ch name-rule field, rule chips, Teams in no section's select.
const RULE_FIELD_W = 98;
const RULE_H = 18;
const RULE_X_W = 22;
const RULE_X_ICON = 10;
const GRIP = "⠿";
const DROP_LINE_H = 2;
const REST_W = 150;
// desk.css .menu .lbl, as parts/menu.js HEAD_PAD: s3 above, s2 below.
const MENU_HEAD_PAD = { top: 6, bottom: 4 };
// The rule picker and the select's menu (desk.css .menu): 228 wide at least.
const MENU_W = 228;
const REST_MENU_W = 160;
// The sections list scrolls past this height, so the dialog fits the overlay.
const SECTIONS_MAX_H = 380;

const DIALOG_CONTEXT = "DeskVe";
const MENU_CONTEXT = "DeskVeMenu";
// Bound in the inputs too, so they win over the input's own.
const KEYS = [
  { keystroke: "escape", action: "ve-escape" },
  { keystroke: "tab", action: "ve-next" },
  { keystroke: "shift-tab", action: "ve-prev" },
  { keystroke: "alt-up", action: "ve-up" },
  { keystroke: "alt-down", action: "ve-down" },
  { keystroke: "cmd-]", action: "ve-indent" },
  { keystroke: "cmd-[", action: "ve-outdent" },
].flatMap((k) => [{ ...k, context: DIALOG_CONTEXT }, { ...k, context: `${DIALOG_CONTEXT} > Input` }]).concat([
  { keystroke: "up", action: "ve-menu-up", context: MENU_CONTEXT },
  { keystroke: "down", action: "ve-menu-down", context: MENU_CONTEXT },
  { keystroke: "enter", action: "ve-menu-pick", context: MENU_CONTEXT },
]);

const zoomOf = () => Number(settings()?.zoom ?? 1) || 1;

/** @param {any} view @returns {VeState | null} */
const stateOf = (view) => view.veUi ?? null;

// Under `herdr-app check` there is no overlay: two sections stand in (one nested, a rule of each
// kind), with the picker, the select and the swatches open, so every builder runs inside check's time budget.
/** @returns {VeState} */
const checkState = () => {
  const view = readViewList()[0] ?? null;
  const ruled = view?.sections.find((s) => (s.rules?.length ?? 0) > 0) ?? null;
  const top = { id: "check-a", name: view?.name ?? "", color: "seafoam", parentId: null, rules: [...(ruled?.rules ?? []), { field: "name", op: "is", value: "" }] };
  /** @type {ViewDraft} */
  const draft = { id: "check", name: view?.name ?? "", rest: "show", sections: [top, { id: "check-b", name: "", color: "sky", parentId: "check-a" }] };
  return {
    overlay: null, isNew: false, prevLens: null, draft, inputs: {}, focusKey: null, stages: {}, picker: { sectionId: "check-a", field: null, index: 0 },
    restOpen: true, restIndex: 0, colorOpen: "check-a", confirm: null, drag: null, heights: {}, stops: null, sectionStops: {},
  };
};

// ── Saving: every edit at once ──

/** @param {VeState} ve */
const persist = (ve) => putViewLive(toSavedView({ draft: ve.draft }));

/** @param {{ view: any, change: (draft: ViewDraft) => ViewDraft, cx: any }} params */
const edit = ({ view, change, cx }) => {
  const ve = stateOf(view);
  if (!ve) return;
  ve.draft = change(ve.draft);
  persist(ve);
  cx.notify();
};

// ── Fields ──

/** @param {{ view: any, key: string, value: string, placeholder?: string, onChange: (value: string) => void }} params */
const makeInput = ({ view, key, value, placeholder = "", onChange }) => {
  const ve = /** @type {VeState} */ (stateOf(view));
  const input = InputState.new({ value, placeholder });
  input.on("change", () => {
    onChange(String(input.value()));
    persist(ve);
  });
  // ↵ is Done: everything is saved already.
  input.on("submit", () => closeDialog(ve));
  input.on("focus", (/** @type {any} */ _e, /** @type {any} */ cx) => {
    ve.focusKey = key;
    cx.notify();
  });
  input.on("blur", (/** @type {any} */ _e, /** @type {any} */ cx) => {
    if (ve.focusKey === key) ve.focusKey = null;
    cx.notify();
  });
  ve.inputs[key] = input;
  return input;
};

// Each "name contains" rule of a section gets its field again (after a rule came or went, indexes move).
/** @param {{ view: any, sectionId: string }} params */
const remakeRuleInputs = ({ view, sectionId }) => {
  const ve = /** @type {VeState} */ (stateOf(view));
  for (const key of Object.keys(ve.inputs)) if (key.startsWith(`rule:${sectionId}:`)) delete ve.inputs[key];
  const section = ve.draft.sections.find((s) => s.id === sectionId);
  (section?.rules ?? []).forEach((r, index) => {
    if (r.field !== "name") return;
    makeInput({
      view, key: `rule:${sectionId}:${index}`, value: r.value, placeholder: VIEW_COPY.textPlaceholder,
      onChange: (value) => {
        ve.draft = setRuleText({ draft: ve.draft, id: sectionId, index, value });
      },
    });
  });
};

/** @param {{ view: any, id: string, cx: any }} params */
const makeSection = ({ view, id, cx }) => {
  const ve = /** @type {VeState} */ (stateOf(view));
  const section = ve.draft.sections.find((s) => s.id === id);
  makeInput({
    view, key: `sec:${id}`, value: section?.name ?? "", placeholder: VIEW_COPY.sectionPlaceholder,
    onChange: (name) => {
      ve.draft = setSectionName({ draft: ve.draft, id, name });
    },
  });
  ve.sectionStops[id] = { color: cx.focus_handle(), rule: cx.focus_handle(), addChild: cx.focus_handle(), remove: cx.focus_handle() };
  remakeRuleInputs({ view, sectionId: id });
};

/** @param {{ view: any, cx: any }} params */
export const init = ({ view, cx }) => {
  if (checking() || view.part !== "viewEditor") return;
  const p = props() ?? {};
  const saved = readView(typeof p.viewId === "string" ? p.viewId : null);
  const overlay = typeof p.overlay === "string" ? p.overlay : null;
  if (!saved) {
    // The view went before the editor opened: nothing to edit.
    if (overlay) closeOverlay(overlay);
    return;
  }
  const nameRuleFor = typeof p.nameRuleFor === "string" ? p.nameRuleFor : null;
  const draft = getEditorDraft({ view: saved, nameRuleFor });
  /** @type {VeState} */
  const ve = {
    overlay, isNew: p.isNew === true, prevLens: typeof p.prevLens === "string" ? p.prevLens : null, draft, inputs: {}, focusKey: null, stages: {},
    picker: null, restOpen: false, restIndex: 0, colorOpen: null, confirm: null, drag: null, heights: {},
    stops: { add: cx.focus_handle(), rest: cx.focus_handle(), done: cx.focus_handle(), deleteView: cx.focus_handle(), cancel: cx.focus_handle(), confirm: cx.focus_handle() },
    sectionStops: {},
  };
  view.veUi = ve;
  cx.bind_keys(KEYS);
  makeInput({ view, key: "name", value: draft.name, placeholder: VIEW_COPY.namePlaceholder, onChange: (name) => {
    ve.draft = setDraftName({ draft: ve.draft, name });
  } });
  for (const s of draft.sections) makeSection({ view, id: s.id, cx });
  // New view… lands on its section; the group menu's Name contains… on its new field; else the name.
  const focusSectionId = typeof p.focusSectionId === "string" ? p.focusSectionId : null;
  const ruled = nameRuleFor ? draft.sections.find((s) => s.id === nameRuleFor) : null;
  const first = ruled ? ve.inputs[`rule:${ruled.id}:${(ruled.rules?.length ?? 1) - 1}`] : focusSectionId ? ve.inputs[`sec:${focusSectionId}`] : ve.inputs.name;
  (first ?? ve.inputs.name)?.focus();
  // A section menu's Delete section…: the footer asks about it at once, Cancel focused.
  const deleteSectionId = typeof p.deleteSectionId === "string" ? p.deleteSectionId : null;
  if (deleteSectionId && draft.sections.some((s) => s.id === deleteSectionId)) {
    ve.confirm = { kind: "section", id: deleteSectionId };
    ve.stops?.cancel.focus();
  }
  enter({ stages: ve.stages, key: STAGE_KEY, cx, motion: view.motion });
};

// The dialog went (×, esc, Done, ↵): forget its overlay id; a new view still empty goes again.
/** @param {{ view: any }} params */
export const close = ({ view }) => {
  const ve = stateOf(view);
  forgetViewEditor(ve?.overlay ?? null);
  if (ve?.isNew) dropEmptyNewView({ id: ve.draft.id, prevLens: ve.prevLens });
};

// Its own overlay id when props carry it, else the one io/views.js kept when it opened.
/** @param {VeState | null} ve */
const closeDialog = (ve) => {
  if (!ve?.overlay) {
    closeViewEditor();
    return;
  }
  forgetViewEditor(ve.overlay);
  closeOverlay(ve.overlay);
};

// ── Sections ──

/** @param {{ view: any, cx: any, parentId?: string | null }} params */
const handleAddSection = ({ view, cx, parentId = null }) => {
  const ve = stateOf(view);
  if (!ve) return;
  const id = newId("s");
  edit({ view, change: (draft) => addSection({ draft, id, parentId }), cx });
  if (!ve.draft.sections.some((s) => s.id === id)) return;
  makeSection({ view, id, cx });
  ve.inputs[`sec:${id}`]?.focus();
};

// The section with the keyboard: its name, a rule's field, or one of its buttons.
/** @param {VeState} ve @returns {string | null} */
const focusedSectionId = (ve) => {
  const key = ve.focusKey ?? "";
  if (key.startsWith("sec:")) return key.slice("sec:".length);
  if (key.startsWith("rule:")) return key.split(":")[1] ?? null;
  return Object.entries(ve.sectionStops).find(([, h]) => Object.values(h).some((x) => x.is_focused()))?.[0] ?? null;
};

// A section without subsections goes at once; one with them asks first (the footer's question).
/** @param {{ view: any, id: string, cx: any }} params */
const handleDeleteSection = ({ view, id, cx }) => {
  const ve = stateOf(view);
  if (!ve) return;
  if (getSubtreeIds({ sections: ve.draft.sections, id }).length === 1) {
    deleteSectionNow({ view, id, cx });
    return;
  }
  ve.confirm = { kind: "section", id };
  ve.stops?.cancel.focus();
  cx.notify();
};

// The section and its subsections go; their teams go to Unsorted (their labels come off).
/** @param {{ view: any, id: string, cx: any }} params */
const deleteSectionNow = ({ view, id, cx }) => {
  const ve = stateOf(view);
  if (!ve) return;
  const sectionIds = getSubtreeIds({ sections: ve.draft.sections, id });
  const wasFocused = Boolean(ve.sectionStops[id]?.remove.is_focused()) || ve.confirm !== null;
  edit({ view, change: (draft) => deleteSection({ draft, id }), cx });
  clearSectionTeams({ viewId: ve.draft.id, sectionIds });
  for (const sid of sectionIds) {
    for (const key of Object.keys(ve.inputs)) if (key === `sec:${sid}` || key.startsWith(`rule:${sid}:`)) delete ve.inputs[key];
    delete ve.sectionStops[sid];
  }
  ve.confirm = null;
  if (wasFocused) ve.stops?.add.focus();
};

// ⌥↑ / ⌥↓: the focused section one place up or down among its siblings.
/** @param {{ view: any, step: -1 | 1, cx: any }} params */
const handleMove = ({ view, step, cx }) => {
  const ve = stateOf(view);
  const id = ve ? focusedSectionId(ve) : null;
  if (!id) return;
  edit({ view, change: (draft) => moveSection({ draft, id, step }), cx });
};

// ⌘] / ⌘[: the focused section into the sibling above it, or out a level.
/** @param {{ view: any, dir: 1 | -1, cx: any }} params */
const handleIndent = ({ view, dir, cx }) => {
  const ve = stateOf(view);
  const id = ve ? focusedSectionId(ve) : null;
  if (!ve || !id) return;
  const outcome = indentSection({ draft: ve.draft, id, dir });
  switch (outcome.status) {
    case "moved":
      edit({ view, change: () => outcome.draft, cx });
      break;
    case "tooDeep":
      showToast({ text: outcome.toast });
      break;
    case "unchanged":
      break;
    default:
      throw new Error(`unknown indent outcome ${JSON.stringify(outcome)}`);
  }
  // At the deepest level its add subsection button goes: the keyboard moves to its delete.
  const stops = ve.sectionStops[id];
  if (stops?.addChild.is_focused() && !canAddSubsection({ sections: ve.draft.sections, id })) stops.remove.focus();
  cx.notify();
};

// ── Asking first ──

/** @param {{ view: any, cx: any }} params */
const handleDeleteView = ({ view, cx }) => {
  const ve = stateOf(view);
  if (!ve) return;
  ve.confirm = { kind: "view" };
  ve.stops?.cancel.focus();
  cx.notify();
};

/** @param {{ view: any, cx: any }} params */
const handleCancelConfirm = ({ view, cx }) => {
  const ve = stateOf(view);
  if (!ve) return;
  const asked = ve.confirm;
  ve.confirm = null;
  const back = asked?.kind === "section" ? ve.sectionStops[asked.id]?.remove : ve.stops?.deleteView;
  back?.focus();
  cx.notify();
};

/** @param {{ view: any, cx: any }} params */
const handleConfirm = ({ view, cx }) => {
  const ve = stateOf(view);
  const asked = ve?.confirm ?? null;
  if (!ve || !asked) return;
  if (asked.kind === "section") {
    deleteSectionNow({ view, id: asked.id, cx });
    return;
  }
  ve.isNew = false;
  deleteView(ve.draft.id);
  closeDialog(ve);
};

// ── Escape and Tab ──

/** @param {{ view: any, cx: any }} params */
const handleEscape = ({ view, cx }) => {
  const ve = stateOf(view);
  if (!ve) return;
  if (ve.drag) {
    // A drag drops back where it started.
    ve.drag = null;
    cx.notify();
    return;
  }
  if (ve.picker || ve.restOpen || ve.colorOpen) {
    ve.picker = null;
    ve.restOpen = false;
    ve.colorOpen = null;
    cx.notify();
    return;
  }
  if (ve.confirm) {
    handleCancelConfirm({ view, cx });
    return;
  }
  closeDialog(ve);
};

/** @param {{ index: number, isBack: boolean, count: number }} params */
const getTabStep = ({ index, isBack, count }) => {
  if (index < 0) return isBack ? count - 1 : 0;
  return (index + (isBack ? -1 : 1) + count) % count;
};

// The Tab order: the name, each section's color, name, its name rules, Add a rule, add subsection
// and delete (as the outline shows them), Add section, Teams in no section, Done, Delete view (last,
// so ↵ right after Add section never lands on it). While the footer asks: Cancel and Delete.
/** @param {{ view: any, isBack: boolean, cx: any }} params */
const handleTab = ({ view, isBack, cx }) => {
  const ve = stateOf(view);
  if (!ve?.stops) return;
  /** @param {FocusHandle} h */
  const of = (h) => ({ focus: () => h.focus(), isFocused: () => h.is_focused() });
  /** @param {string} key */
  const ofInput = (key) => ({ focus: () => ve.inputs[key]?.focus(), isFocused: () => ve.focusKey === key });
  const stops = ve.stops;
  const list = ve.confirm ? [of(stops.cancel), of(stops.confirm)] : [
    ofInput("name"),
    ...getSectionOrder(ve.draft).flatMap(({ section: s }) => {
      const h = ve.sectionStops[s.id];
      if (!h) return [];
      const ruleKeys = (s.rules ?? []).map((r, i) => (r.field === "name" ? `rule:${s.id}:${i}` : null)).filter((k) => k !== null && ve.inputs[k]);
      const canAdd = canAddSubsection({ sections: ve.draft.sections, id: s.id });
      return [of(h.color), ofInput(`sec:${s.id}`), ...ruleKeys.map((k) => ofInput(/** @type {string} */ (k))), of(h.rule), ...(canAdd ? [of(h.addChild)] : []), of(h.remove)];
    }),
    of(stops.add), of(stops.rest), of(stops.done), of(stops.deleteView),
  ];
  list[getTabStep({ index: list.findIndex((x) => x.isFocused()), isBack, count: list.length })]?.focus();
  cx.notify();
};

// An element in the Tab order: ↵ or Space presses it. No handle (under check): as it is.
// Focused, a 1px ring in the focus color (gh44-agents' sheetStop).
/**
 * @template T
 * @param {T} el @param {{ ui: Ui, handle: FocusHandle | null | undefined, onPress: (cx: any) => void }} params
 * @returns {T}
 */
const tabStop = (el, { ui, handle, onPress }) => {
  if (!handle) return /** @type {any} */ (el).border(1).border_color(ui.c.ringOff);
  return /** @type {any} */ (el).track_focus(handle).border(1).border_color(handle.is_focused() ? ui.c.focus : ui.c.ringOff).on_key_down((/** @type {any} */ e, /** @type {any} */ cx) => {
    if (e.key !== "enter" && e.key !== "space") return;
    cx.stop_propagation();
    onPress(cx);
    cx.notify();
  });
};

// ── Dragging a grip ──

/** @param {{ ve: VeState, outline: { section: ViewSection, depth: number }[] }} params */
const getDrop = ({ ve, outline }) => {
  const drag = ve.drag;
  const from = drag ? outline.findIndex((l) => l.section.id === drag.id) : -1;
  if (!drag?.isMoving || from < 0) return null;
  const heights = outline.map((l) => ve.heights[l.section.id] ?? 0);
  return getSectionTreeDrop({ outline, heights, gap: SHEET.listGap, from, dy: drag.dy, dx: drag.dx, indent: SHEET.indent });
};

/** @param {{ view: any, e: any, cx: any }} params */
const handleDragMove = ({ view, e, cx }) => {
  const drag = stateOf(view)?.drag;
  if (!drag) return;
  const ve = /** @type {VeState} */ (stateOf(view));
  if (e.pressed_button !== "left") {
    ve.drag = null;
    cx.notify();
    return;
  }
  const z = zoomOf();
  drag.dx = (e.position.x - drag.startX) / z;
  drag.dy = (e.position.y - drag.startY) / z;
  if (!drag.isMoving && Math.abs(drag.dx) < DRAG_THRESHOLD && Math.abs(drag.dy) < DRAG_THRESHOLD) return;
  drag.isMoving = true;
  cx.notify();
};

// The grip let go: the section (with its subsections) moves where its drop line showed.
/** @param {{ view: any, cx: any }} params */
const handleDragEnd = ({ view, cx }) => {
  const ve = stateOf(view);
  if (!ve?.drag) return;
  const drop = getDrop({ ve, outline: getSectionOrder(ve.draft) });
  const id = ve.drag.id;
  ve.drag = null;
  if (drop?.isMoved) edit({ view, change: (draft) => nestSection({ draft, id, parentId: drop.parentId, to: drop.to }), cx });
  cx.notify();
};

// ── The rule picker (desk.js rulePicker with onName, in the dialog) ──

/** @param {VeState} ve */
const getPickerItems = (ve) => {
  const picker = ve.picker;
  if (!picker) return [];
  const section = ve.draft.sections.find((s) => s.id === picker.sectionId);
  if (!picker.field) {
    return [
      ...getRuleFieldItems({ head: VIEW_COPY.fillHead(section?.name ?? "") }),
      { kind: "item", key: "name", label: VIEW_COPY.nameContainsItem, icon: "search", kbd: null, pre: null, action: { kind: "nameRule" } },
    ];
  }
  return getRuleValueItems({ field: picker.field, world: /** @type {any} */ (readWorld()) });
};

/** @param {VeState} ve */
const getPickable = (ve) => getPickerItems(ve).map((e, i) => ({ e, i })).filter((x) => x.e.kind === "item").map((x) => x.i);

/** @param {{ view: any, sectionId: string, cx: any }} params */
const openPicker = ({ view, sectionId, cx }) => {
  const ve = stateOf(view);
  if (!ve) return;
  ve.restOpen = false;
  ve.picker = ve.picker?.sectionId === sectionId ? null : { sectionId, field: null, index: 0 };
  if (ve.picker) ve.picker.index = getPickable(ve)[0] ?? 0;
  cx.notify();
};

/** @param {{ view: any, sectionId: string, index: number, cx: any }} params */
const handleRemoveRule = ({ view, sectionId, index, cx }) => {
  edit({ view, change: (draft) => removeDraftRule({ draft, id: sectionId, index }), cx });
  remakeRuleInputs({ view, sectionId });
};

/** @param {{ view: any, entry: any, cx: any }} params */
const pickRule = ({ view, entry, cx }) => {
  const ve = stateOf(view);
  if (!ve?.picker || entry?.kind !== "item") return;
  const sectionId = ve.picker.sectionId;
  const action = entry.action;
  switch (action.kind) {
    case "ruleField":
      ve.picker = { sectionId, field: String(action.field), index: 0 };
      ve.picker.index = getPickable(ve)[0] ?? 0;
      cx.notify();
      return;
    case "addFilter":
      ve.picker = null;
      edit({ view, change: (draft) => addDraftRule({ draft, id: sectionId, rule: /** @type {Rule} */ (action.rule) }), cx });
      return;
    case "nameRule": {
      ve.picker = null;
      edit({ view, change: (draft) => addNameRule({ draft, id: sectionId }), cx });
      remakeRuleInputs({ view, sectionId });
      const n = ve.draft.sections.find((s) => s.id === sectionId)?.rules?.length ?? 1;
      ve.inputs[`rule:${sectionId}:${n - 1}`]?.focus();
      return;
    }
    default:
      throw new Error(`unknown rule picker action ${JSON.stringify(action)}`);
  }
};

/** @param {{ view: any, step: number, cx: any }} params */
const stepPicker = ({ view, step, cx }) => {
  const ve = stateOf(view);
  if (!ve?.picker) return;
  const pickable = getPickable(ve);
  const at = pickable.indexOf(ve.picker.index);
  ve.picker.index = pickable[(Math.max(0, at) + step + pickable.length) % pickable.length] ?? 0;
  cx.notify();
};

// A menu panel (desk.css .menu) with heads and items: a radio where one of them is picked, else icon or pre; label, kbd.
/** @param {{ view: any, ui: Ui, id: string, width: number, entries: any[], lit: number, onPick: (entry: any, cx: any) => void }} params */
const menuPanel = ({ view, ui, id, width, entries, lit, onPick }) => {
  const { tokens, c } = ui;
  return v_flex().id(id).mt(tokens.space.s2).w(width).p(tokens.space.s2).bg(c.surface).border(1).border_color(c.border).rounded(tokens.radius.lg).shadow_lg()
    .on_mouse_down_out((/** @type {any} */ _e, /** @type {any} */ cx) => {
      const ve = stateOf(view);
      if (!ve) return;
      ve.picker = null;
      ve.restOpen = false;
      cx.notify();
    })
    .children(entries.map((e, i) => {
      if (e.kind === "head") return div().id(`${id}-h${i}`).px(tokens.space.s4).pt(MENU_HEAD_PAD.top).pb(MENU_HEAD_PAD.bottom).text_size(tokens.type.xs).text_color(c.textMuted).child(e.label);
      const itemId = `${id}-${e.key}`;
      const isLit = i === lit || isHovered({ ui, id: itemId });
      const pre = e.pre ?? null;
      const isPick = typeof e.isChecked === "boolean";
      /** @returns {any} */
      const lead = () => {
        if (isPick) return radioMark({ ui, isOn: e.isChecked });
        if (!pre) return icon({ name: e.icon ?? "right", size: tokens.size.icon, color: c.textMuted });
        switch (pre.kind) {
          case "glyph":
            return glyph({ id: `${itemId}-glyph`, state: pre.state, tokens, motion: ui.motion, role: pre.role ?? "agent" });
          case "space":
            return icon({ name: "space", size: tokens.size.icon, color: hueColor({ ui, hue: pre.hue, fallback: c.textMuted }) });
          default:
            throw new Error(`unknown menu pre ${JSON.stringify(pre)}`);
        }
      };
      return trackHover(div().id(itemId).relative().flex_none().h(tokens.size.rowH).w_full().rounded(tokens.radius.sm).cursor_pointer()
        .when(isPick, (/** @type {any} */ b) => b.role("menu_item_radio").accessibility_label(e.label).aria_selected(e.isChecked))
        .child(hoverLayer({ id: `${itemId}-hover`, ui, isOn: isLit, color: c.hover, radius: tokens.radius.sm }))
        .child(h_flex().relative().size_full().items_center().gap(tokens.space.s4).px(tokens.space.s4)
          .child(div().flex_none().size(tokens.size.icon).flex().items_center().justify_center().child(lead()))
          .child(div().flex_1().min_w(0).truncate().text_size(tokens.type.sm).text_color(c.text).when(e.isChecked === true, (/** @type {any} */ b) => b.font_weight(600)).child(e.label))
          .when(Boolean(e.kbd), (/** @type {any} */ b) => b.child(div().flex_none().pl(tokens.space.s5).child(kbd({ ui, text: e.kbd, color: c.textMuted })))))
        .on_click((/** @type {any} */ _e, /** @type {any} */ cx) => onPick(e, cx)), { ui, id: itemId });
    }));
};

// ── Pieces (gh44-agents' sheet: newAgentBox.js boxHeader, field; viewSheet.js sectionRow, footer) ──

// An icon that takes its box's text color, so a hover style on the box turns it too.
/** @param {{ name: string, size?: number }} params */
const glyphIcon = ({ name, size = SHEET.icon }) => svg(iconPath(name)).size(size).flex_none();

// A square button in a row or the header: muted until hovered, then the hover fill and fg.
/** @param {{ ui: Ui, id: string, iconName: string, tooltip: string, onClick: (cx: any) => void, isPressed?: boolean, size?: number, iconSize?: number }} params */
const squareButton = ({ ui, id, iconName, tooltip, onClick, isPressed = false, size = SHEET.button, iconSize = SHEET.icon }) => {
  const { c } = ui;
  return div().id(id).role("button").accessibility_label(tooltip).tooltip(tooltip).size(size).flex_none().flex().items_center().justify_center()
    .rounded(SHEET.buttonRadius).text_color(isPressed ? c.text : c.textMuted).when(isPressed, (/** @type {any} */ el) => el.bg(c.hover)).cursor_pointer()
    .hover((/** @type {any} */ s) => s.bg(c.hover).text_color(c.text))
    .on_mouse_down("left", (/** @type {any} */ _e, /** @type {any} */ cx) => cx.stop_propagation())
    .on_click((/** @type {any} */ _e, /** @type {any} */ cx) => onClick(cx))
    .child(glyphIcon({ name: iconName, size: iconSize }));
};

// A footer or Add section button (24px, 9px sides, 12px text); style it after.
/** @param {{ id: string, onClick: (cx: any) => void }} params */
const textButton = ({ id, onClick }) => div().id(id).h(SHEET.footH).px(SHEET.footPad).flex().items_center().gap(SHEET.rowGap).rounded(SHEET.inputRadius)
  .text_size(SHEET.footText).cursor_pointer().on_click((/** @type {any} */ _e, /** @type {any} */ cx) => onClick(cx));

// A field's label row: the label left, a hint right.
/** @param {{ ui: Ui, text: string, hint?: string }} params */
const labelRow = ({ ui, text, hint = "" }) => h_flex().w_full().justify_between().text_size(SHEET.label).text_color(ui.c.textMuted).child(text).child(hint);

// A text box (26px, 8px sides, radius 6): the focus color on its border while it has the keyboard.
/** @param {{ view: any, ui: Ui, key: string, id: string, fallback?: string }} params */
const textBox = ({ view, ui, key, id, fallback = "" }) => {
  const { c } = ui;
  const ve = stateOf(view);
  const input = ve?.inputs[key] ?? null;
  const value = input ? String(input.value()) : fallback;
  return h_flex().id(id).flex_1().min_w(0).h(SHEET.inputH).px(SHEET.inputPad).items_center().rounded(SHEET.inputRadius).border(1)
    .border_color(ve?.focusKey === key ? c.fieldFocus : c.border).bg(c.island)
    .on_mouse_down("left", (/** @type {any} */ _e, /** @type {any} */ cx) => cx.stop_propagation())
    .child(input
      ? Input.new(input).flex_1().min_w(0).text_size(SHEET.text).text_color(value ? c.text : c.textMuted)
      : div().flex_1().min_w(0).truncate().text_size(SHEET.text).text_color(value ? c.text : c.textMuted).child(value));
};

// A rule chip (Desk's own; desk.css .rule): "status is" flips to "is not", the value in 600, ×; a name rule has a field.
/** @param {{ view: any, ui: Ui, sectionId: string, rule: Rule, index: number }} params */
const ruleChip = ({ view, ui, sectionId, rule, index }) => {
  const { tokens, c } = ui;
  const world = /** @type {any} */ (readWorld());
  const id = `ve-rule-${sectionId}-${index}`;
  const radius = tokens.radius.sm;
  const remove = VIEW_COPY.removeRule(ruleText({ rule, world }));
  const close = div().id(`${id}-x`).flex_none().w(RULE_X_W).h_full().flex().items_center().justify_center().rounded_r(radius).cursor_pointer()
    .text_color(c.textMuted).hover((/** @type {any} */ s) => s.bg(c.actionTint).text_color(c.text))
    .role("button").accessibility_label(remove).tooltip(remove)
    .on_click((/** @type {any} */ _e, /** @type {any} */ cx) => handleRemoveRule({ view, sectionId, index, cx }))
    .child(glyphIcon({ name: "x", size: RULE_X_ICON }));
  const chip = h_flex().id(id).flex_none().h(tokens.size.ctlHSm).pl(tokens.space.s2).gap(tokens.space.s1).items_center().rounded(radius)
    .bg(c.actionSubtle).text_size(tokens.type.xs).text_color(c.text);
  if (rule.field === "name") {
    const key = `rule:${sectionId}:${index}`;
    const input = stateOf(view)?.inputs[key] ?? null;
    const value = input ? String(input.value()) : rule.value;
    return chip
      .child(div().flex_none().px(tokens.space.s2).text_color(c.textMuted).whitespace_nowrap().child(VIEW_COPY.nameContains))
      .child(div().id(`${id}-in`).flex_none().w(RULE_FIELD_W).h(RULE_H).px(tokens.space.s2).flex().items_center().rounded(radius).bg(c.island).border(1)
        .border_color(stateOf(view)?.focusKey === key ? c.fieldFocus : c.hairline).accessibility_label(VIEW_COPY.nameContainsLabel)
        .child(input ? Input.new(input).flex_1().min_w(0).text_size(tokens.type.xs).text_color(value ? c.text : c.textMuted) : div().child(value)))
      .child(close);
  }
  return chip
    .child(div().id(`${id}-op`).flex_none().h(RULE_H).px(tokens.space.s2).flex().items_center().rounded(radius).cursor_pointer()
      .text_color(c.textMuted).hover((/** @type {any} */ s) => s.bg(c.actionTint).text_color(c.text)).whitespace_nowrap()
      .tooltip(VIEW_COPY.opTip)
      .on_click((/** @type {any} */ _e, /** @type {any} */ cx) => edit({ view, change: (draft) => flipDraftRule({ draft, id: sectionId, index }), cx }))
      .child(`${FIELD[rule.field]}${rule.op === "not" ? " is not" : " is"}`))
    .child(div().flex_none().font_weight(600).whitespace_nowrap().child(valueLabel({ rule, world })))
    .child(close);
};

// A section's colors (its color button pressed): 18px each, the focus color around its own.
/** @param {{ view: any, ui: Ui, section: ViewSection, depth: number }} params */
const swatches = ({ view, ui, section, depth }) => {
  const { tokens, c } = ui;
  return h_flex().id(`ve-swatches-${section.id}`).w_full().gap(SHEET.rowGap).items_center().pl(SHEET.grip + SHEET.rowGap + depth * SHEET.indent)
    .role("radio_group")
    .children(SECTION_COLORS.map((color) => div().id(`ve-swatch-${section.id}-${color}`).size(SHEET.color).flex_none().flex().items_center().justify_center()
      .rounded(SHEET.buttonRadius).border(1).border_color(color === section.color ? c.focus : c.ringOff).cursor_pointer().hover((/** @type {any} */ s) => s.bg(c.hover))
      .role("radio_button").aria_selected(color === section.color).accessibility_label(VIEW_COPY.colorLabel(color))
      .on_click((/** @type {any} */ _e, /** @type {any} */ cx) => {
        const ve = stateOf(view);
        if (ve) ve.colorOpen = null;
        edit({ view, change: (draft) => setSectionColor({ draft, id: section.id, color }), cx });
      })
      .child(dot({ color: getSpaceColors({ hue: color, appearance: tokens.appearance }).color, size: SHEET.colorDot }))));
};

/**
 * One section (gh44-agents' sectionRow), indented by its depth: grip (drag to move it with its
 * subsections, sideways to nest), color (a click or ↵ shows the colors, ← → step), name, Add a
 * rule (Desk's own), add subsection (while there is room), delete; its rule chips and colors under
 * it. drop: where a drag lands, for the line above or below it at the landing depth.
 * @param {{ view: any, ui: Ui, section: ViewSection, depth: number, index: number, count: number,
 *   drop: { slot: number, depth: number, isMoved: boolean } | null, dragged: Set<string> }} params
 */
const sectionBlock = ({ view, ui, section, depth, index, count, drop, dragged }) => {
  const { tokens, c } = ui;
  const ve = stateOf(view);
  const id = section.id;
  const stops = ve?.sectionStops[id] ?? null;
  const isPicker = ve?.picker?.sectionId === id;
  const canAdd = canAddSubsection({ sections: ve?.draft.sections ?? [], id });
  const isGrabbed = Boolean(ve?.drag?.isMoving && ve.drag.id === id);
  /** @param {any} cx */
  const toggleColors = (cx) => {
    if (!ve) return;
    ve.colorOpen = ve.colorOpen === id ? null : id;
    cx.notify();
  };
  const grip = div().id(`ve-grip-${id}`).w(SHEET.grip).h_full().flex_none().flex().items_center().justify_center()
    .text_size(SHEET.footText).text_color(isGrabbed ? c.focus : c.textSubtle).cursor_grab().tooltip(VIEW_COPY.gripTip)
    .on_mouse_down("left", (/** @type {any} */ e, /** @type {any} */ cx) => {
      if (!ve) return;
      ve.drag = { id, startX: e.position.x, startY: e.position.y, dx: 0, dy: 0, isMoving: false };
      cx.stop_propagation();
    })
    .child(GRIP);
  const color = tabStop(div().id(`ve-color-${id}`).size(SHEET.color).flex_none().flex().items_center().justify_center().rounded(SHEET.buttonRadius)
    .cursor_pointer().hover((/** @type {any} */ s) => s.bg(c.hover)).tooltip(VIEW_COPY.colorTip).accessibility_label(VIEW_COPY.colorLabel(section.color))
    .on_click((/** @type {any} */ _e, /** @type {any} */ cx) => toggleColors(cx))
    .child(dot({ color: getSpaceColors({ hue: section.color, appearance: tokens.appearance }).color, size: SHEET.colorDot })), { ui, handle: stops?.color, onPress: toggleColors })
    .on_key_down((/** @type {any} */ e, /** @type {any} */ cx) => {
      if (e.key !== "left" && e.key !== "right") return;
      cx.stop_propagation();
      edit({ view, change: (draft) => setSectionColor({ draft, id, color: getSectionColorStep({ color: section.color, step: e.key === "left" ? -1 : 1 }) }), cx });
    });
  /** @param {any} cx */
  const handlePicker = (cx) => openPicker({ view, sectionId: id, cx });
  const funnel = tabStop(squareButton({ ui, id: `ve-rule-add-${id}`, iconName: "filter", tooltip: VIEW_COPY.ruleAddTip, isPressed: isPicker, onClick: handlePicker }),
    { ui, handle: stops?.rule, onPress: handlePicker });
  const picker = Popup.new(`ve-picker-${id}`, funnel).anchor("top_right")
    .when(isPicker && Boolean(ve), (/** @type {any} */ el) => el.content(pop(menuPanel({
      view, ui, id: `ve-picker-menu-${id}`, width: MENU_W, entries: getPickerItems(/** @type {VeState} */ (ve)), lit: ve?.picker?.index ?? -1,
      onPick: (entry, cx) => pickRule({ view, entry, cx }),
    }).key_context(MENU_CONTEXT), { isIn: true, motion: ui.motion })));
  /** @param {any} cx */
  const handleAddChild = (cx) => handleAddSection({ view, cx, parentId: id });
  const addChild = canAdd
    ? tabStop(squareButton({ ui, id: `ve-add-child-${id}`, iconName: "plus", tooltip: VIEW_COPY.addSubsection, onClick: handleAddChild }),
      { ui, handle: stops?.addChild, onPress: handleAddChild })
    // Room for the missing button, so the deletes line up.
    : div().size(SHEET.button).flex_none();
  /** @param {any} cx */
  const handleRemove = (cx) => handleDeleteSection({ view, id, cx });
  const remove = tabStop(squareButton({ ui, id: `ve-del-${id}`, iconName: "x", tooltip: VIEW_COPY.deleteSection, onClick: handleRemove }),
    { ui, handle: stops?.remove, onPress: handleRemove });
  const row = h_flex().id(`ve-sec-${id}`).h(SHEET.rowH).gap(SHEET.rowGap).items_center().pl(depth * SHEET.indent)
    .child(grip).child(color)
    .child(textBox({ view, ui, key: `sec:${id}`, id: `ve-name-${id}`, fallback: section.name }))
    .child(picker).child(addChild).child(remove);
  const rules = section.rules ?? [];
  const isMoved = Boolean(drop?.isMoved);
  // The drop line starts at the depth the section would land at (the block is not indented, its row is).
  const dropLine = (/** @type {"top" | "bottom"} */ edge) => div().absolute().left((drop?.depth ?? depth) * SHEET.indent).right(0).h(DROP_LINE_H).rounded(1).bg(c.focus)
    .when(edge === "top", (/** @type {any} */ el) => el.top(-SHEET.listGap / 2 - 1))
    .when(edge === "bottom", (/** @type {any} */ el) => el.bottom(-SHEET.listGap / 2 - 1));
  return v_flex().id(`ve-block-${id}`).relative().gap(SHEET.listGap)
    .on_size_change((/** @type {any} */ size) => {
      if (ve) ve.heights[id] = size.height / zoomOf();
    })
    .when(dragged.has(id), (/** @type {any} */ el) => el.opacity(DRAGGED_OPACITY))
    .child(row)
    .when(rules.length > 0, (/** @type {any} */ el) => el.child(h_flex().id(`ve-rules-${id}`).w_full().flex_wrap().gap(tokens.space.s2)
      .pl(depth * SHEET.indent + SHEET.grip + SHEET.rowGap + SHEET.color + SHEET.rowGap)
      .children(rules.map((rule, i) => ruleChip({ view, ui, sectionId: id, rule, index: i })))))
    .when(ve?.colorOpen === id, (/** @type {any} */ el) => el.child(swatches({ view, ui, section, depth })))
    .when(isMoved && drop?.slot === index, (/** @type {any} */ el) => el.child(dropLine("top")))
    .when(isMoved && drop?.slot === count && index === count - 1, (/** @type {any} */ el) => el.child(dropLine("bottom")));
};

// Teams in no section (Desk's own): its label, and a select of Show in Unsorted and Hide in a text box's look.
/** @param {{ view: any, ui: Ui }} params */
const restRow = ({ view, ui }) => {
  const { tokens, c } = ui;
  const ve = stateOf(view);
  const options = [{ value: /** @type {const} */ ("show"), label: VIEW_COPY.restShow }, { value: /** @type {const} */ ("hide"), label: VIEW_COPY.restHide }];
  const value = ve?.draft.rest ?? "show";
  /** @param {any} cx */
  const toggle = (cx) => {
    if (!ve) return;
    ve.picker = null;
    ve.restOpen = !ve.restOpen;
    ve.restIndex = Math.max(0, options.findIndex((o) => o.value === value));
    cx.notify();
  };
  const isOpen = Boolean(ve?.restOpen);
  const trigger = tabStop(h_flex().id("ve-rest").w(REST_W).h(SHEET.inputH).px(SHEET.inputPad).gap(SHEET.rowGap).items_center().rounded(SHEET.inputRadius)
    .border(1).border_color(isOpen ? c.fieldFocus : c.border).bg(c.island).cursor_pointer().text_size(SHEET.text).text_color(c.text)
    .on_click((/** @type {any} */ _e, /** @type {any} */ cx) => toggle(cx))
    .child(div().flex_1().min_w(0).truncate().child(options.find((o) => o.value === value)?.label ?? ""))
    .child(icon({ name: "down", size: tokens.size.iconSm, color: c.textMuted })), { ui, handle: ve?.stops?.rest, onPress: toggle });
  const entries = options.map((o) => ({ kind: "item", key: o.value, label: o.label, isChecked: o.value === value, action: { kind: "rest", rest: o.value } }));
  const select = Popup.new("ve-rest-popup", trigger).anchor("top_right")
    .when(isOpen, (/** @type {any} */ el) => el.content(pop(menuPanel({
      view, ui, id: "ve-rest-menu", width: REST_MENU_W, entries, lit: ve?.restIndex ?? 0,
      onPick: (entry, cx) => {
        if (!ve) return;
        ve.restOpen = false;
        edit({ view, change: (draft) => setDraftRest({ draft, rest: entry.action.rest }), cx });
      },
    }), { isIn: true, motion: ui.motion })));
  return h_flex().id("ve-rest-row").w_full().items_center().justify_between().gap(SHEET.rowGap)
    .child(div().text_size(SHEET.text).text_color(c.textMuted).child(VIEW_COPY.rest))
    .child(select);
};

// The footer while Delete view or a section with subsections asks: the question, Cancel, Delete.
/** @param {{ view: any, ui: Ui, ve: VeState }} params */
const question = ({ view, ui, ve }) => {
  const { c } = ui;
  const asked = ve.confirm;
  const viewId = ve.draft.id;
  let text = "";
  if (asked?.kind === "section") {
    const sectionIds = getSubtreeIds({ sections: ve.draft.sections, id: asked.id });
    text = getDeleteSectionPrompt({ subsectionCount: sectionIds.length - 1, teamCount: readFiledRoots({ viewId, sectionIds }).length });
  } else {
    text = getDeleteViewPrompt({ teamCount: readFiledRoots({ viewId, sectionIds: null }).length });
  }
  /** @param {any} cx */
  const handleCancel = (cx) => handleCancelConfirm({ view, cx });
  /** @param {any} cx */
  const handleDelete = (cx) => handleConfirm({ view, cx });
  return [
    div().flex_1().min_w(0).truncate().text_size(SHEET.footText).text_color(c.text).child(text),
    tabStop(textButton({ id: "ve-cancel", onClick: handleCancel }).text_color(c.textMuted).hover((/** @type {any} */ s) => s.text_color(c.text)).child(VIEW_COPY.cancel),
      { ui, handle: ve.stops?.cancel, onPress: handleCancel }),
    tabStop(textButton({ id: "ve-confirm", onClick: handleDelete }).font_weight(500).bg(c.blocked).text_color(c.onSolid).hover((/** @type {any} */ s) => s.opacity(SOLID_HOVER))
      .child(VIEW_COPY.confirmDelete), { ui, handle: ve.stops?.confirm, onPress: handleDelete }),
  ];
};

/** @param {{ view: any, ui: Ui, ve: VeState }} params */
const panel = ({ view, ui, ve }) => {
  const { tokens, c } = ui;
  const draft = ve.draft;
  const outline = getSectionOrder(draft);
  const drop = getDrop({ ve, outline });
  const dragged = new Set(ve.drag?.isMoving ? getSubtreeIds({ sections: draft.sections, id: ve.drag.id }) : []);
  // Its sections went another way meanwhile: no more to ask.
  if (ve.confirm?.kind === "section" && !draft.sections.some((s) => s.id === /** @type {any} */ (ve.confirm).id)) ve.confirm = null;
  const head = h_flex().id("ve-head").flex_none().gap(SHEET.headGap).items_center()
    .child(div().flex_none().text_color(c.textMuted).child(glyphIcon({ name: "pencil", size: SHEET.mark })))
    .child(div().flex_1().min_w(0).truncate().text_size(SHEET.title).font_weight(600).text_color(c.text).child(VIEW_COPY.editTitle))
    .child(squareButton({ ui, id: "ve-close", iconName: "x", tooltip: VIEW_COPY.close, iconSize: SHEET.mark, onClick: () => closeDialog(ve) }));
  /** @param {any} cx */
  const handleAdd = (cx) => handleAddSection({ view, cx });
  /** @param {any} cx */
  const handleDelete = (cx) => handleDeleteView({ view, cx });
  const sections = v_flex().w_full().gap(SHEET.listGap)
    .child(labelRow({ ui, text: VIEW_COPY.sections, hint: VIEW_COPY.sectionsHint }))
    .child(v_flex().id("ve-secs").w_full().max_h(SECTIONS_MAX_H).overflow_y_scroll().gap(SHEET.listGap)
      .children(outline.map(({ section, depth }, index) => sectionBlock({ view, ui, section, depth, index, count: outline.length, drop, dragged }))))
    .child(tabStop(textButton({ id: "ve-add", onClick: handleAdd }).self_start().text_color(c.textMuted).hover((/** @type {any} */ s) => s.text_color(c.text))
      .child(glyphIcon({ name: "plus" })).child(VIEW_COPY.addSection), { ui, handle: ve.stops?.add, onPress: handleAdd }));
  const foot = h_flex().id("ve-foot").mt(SHEET.footTop).gap(SHEET.rowGap).items_center()
    .children(ve.confirm ? question({ view, ui, ve }) : [
      tabStop(textButton({ id: "ve-delete", onClick: handleDelete }).text_color(c.blocked).hover((/** @type {any} */ s) => s.opacity(DANGER_HOVER)).child(VIEW_COPY.deleteView),
        { ui, handle: ve.stops?.deleteView, onPress: handleDelete }),
      div().flex_1().min_w(0).truncate().text_size(SHEET.label).text_color(c.textMuted).child(VIEW_COPY.footHint),
      tabStop(textButton({ id: "ve-done", onClick: () => closeDialog(ve) }).font_weight(500).bg(c.actionSolid).text_color(c.onSolid).hover((/** @type {any} */ s) => s.opacity(SOLID_HOVER))
        .child(VIEW_COPY.done), { ui, handle: ve.stops?.done, onPress: () => closeDialog(ve) }),
    ]);
  return v_flex().id("ve-panel").relative().w(SHEET.width).max_h(VIEW_EDITOR_BOX.height).p(SHEET.pad).gap(SHEET.gap).bg(c.surface).border(1).border_color(c.border)
    .rounded(tokens.radius.lg).shadow_2xl().text_size(SHEET.text).text_color(c.text)
    .child(head)
    .child(v_flex().w_full().gap(SHEET.listGap).child(labelRow({ ui, text: VIEW_COPY.name })).child(h_flex().w_full().child(textBox({ view, ui, key: "name", id: "ve-name", fallback: draft.name }))))
    .child(sections)
    .child(restRow({ view, ui }))
    .child(foot);
};

/** @param {{ view: any, ui: Ui }} params */
export const render = ({ view, ui }) => {
  if (!checking() && !stateOf(view)) return div();
  const ve = stateOf(view) ?? checkState();
  const isIn = stateOf(view) ? isEntered({ stages: ve.stages, key: STAGE_KEY }) : true;
  return div().id("ve-root").size_full().flex().items_center().justify_center()
    .key_context(DIALOG_CONTEXT)
    .on_window_mouse_move((/** @type {any} */ e, /** @type {any} */ cx) => handleDragMove({ view, e, cx }))
    .on_window_mouse_up("left", (/** @type {any} */ _e, /** @type {any} */ cx) => handleDragEnd({ view, cx }))
    .when(Boolean(ve.drag?.isMoving), (/** @type {any} */ el) => el.cursor_grabbing())
    .on_action("ve-escape", (/** @type {any} */ _e, /** @type {any} */ cx) => handleEscape({ view, cx }))
    .on_action("ve-next", (/** @type {any} */ _e, /** @type {any} */ cx) => handleTab({ view, isBack: false, cx }))
    .on_action("ve-prev", (/** @type {any} */ _e, /** @type {any} */ cx) => handleTab({ view, isBack: true, cx }))
    .on_action("ve-up", (/** @type {any} */ _e, /** @type {any} */ cx) => handleMove({ view, step: -1, cx }))
    .on_action("ve-down", (/** @type {any} */ _e, /** @type {any} */ cx) => handleMove({ view, step: 1, cx }))
    .on_action("ve-indent", (/** @type {any} */ _e, /** @type {any} */ cx) => handleIndent({ view, dir: 1, cx }))
    .on_action("ve-outdent", (/** @type {any} */ _e, /** @type {any} */ cx) => handleIndent({ view, dir: -1, cx }))
    .on_action("ve-menu-up", (/** @type {any} */ _e, /** @type {any} */ cx) => stepPicker({ view, step: -1, cx }))
    .on_action("ve-menu-down", (/** @type {any} */ _e, /** @type {any} */ cx) => stepPicker({ view, step: 1, cx }))
    .on_action("ve-menu-pick", (/** @type {any} */ _e, /** @type {any} */ cx) => {
      const current = stateOf(view);
      if (current?.picker) pickRule({ view, entry: getPickerItems(current)[current.picker.index], cx });
    })
    .child(pop(div().id("ve-pop").relative().child(panel({ view, ui, ve })), { isIn, motion: ui.motion }));
};
