// The view editor (slice 2.8, 04 V1; desk.js openViewEditor, renderViewEditor, saveView, deleteView,
// indent, the data-ve-* handlers; desk.css #viewDlg, .ve, .rule): a 520px dialog with the head
// ("New view" or "Edit view", what sections do, ×), the name, the sections nested three deep (color
// dot, name, Add a rule, nest ⌘], move out ⌘[, delete) each with its rule chips, Add section, Teams
// in no section (Show in Unsorted or Hide), the note, and the footer (Delete view, Cancel, Create
// view or Save). Opened by io/views.js openViewEditor as a dialog overlay of gh44-desk
// ({ part: "viewEditor", viewId, nameRuleFor }). The draft lives on this copy's view until Save;
// the rule picker and the select are popups inside the dialog. The panel pops in (A5).
import { div } from "gpui-kit";
import { v_flex, h_flex, Input, InputState, Popup } from "gpui-base";
import { props, closeOverlay, checking } from "herdr";
import {
  getEditorDraft, setDraftName, setDraftRest, setSectionName, addSection, deleteSection, cycleSectionColor, indentSection, addDraftRule,
  addNameRule, removeDraftRule, flipDraftRule, setRuleText, getSaveOutcome, VIEW_COPY,
} from "../model/views.js";
import { getSectionOrder, getRuleFieldItems, getRuleValueItems, ruleText, valueLabel, FIELD } from "../model/rules.js";
import { getSpaceColors } from "../model/tokens.js";
import { iconButton, button, hoverLayer, field, kbd, trackHover, isHovered, dot } from "../ui/kit.js";
import { icon } from "../ui/icons.js";
import { glyph } from "../ui/glyphs.js";
import { pop, enter, isEntered } from "../ui/motion.js";
import { readWorld } from "../io/live.js";
import { showToast } from "../io/toasts.js";
import { readView, readViewList, newId, saveView, deleteViewWithUndo, forgetViewEditor, closeViewEditor, VIEW_EDITOR_BOX } from "../io/views.js";

/** @typedef {import("../ui/kit.js").Ui} Ui */
/** @typedef {import("../model/views.js").ViewDraft} ViewDraft */
/** @typedef {import("../model/rules.js").Rule} Rule */
/**
 * The dialog's own state on the view. inputs: the name ("name"), each section's name ("sec:<id>")
 * and each "name contains" rule's text ("rule:<id>:<index>"); focusKey: the field with the keyboard.
 * picker: the open rule picker (its section, the field once picked); restOpen: the select's menu.
 * @typedef {{ overlay: string | null, draft: ViewDraft, inputs: Record<string, any>, focusKey: string | null, stages: Record<string, "from" | "to">,
 *   picker: { sectionId: string, field: string | null, index: number } | null, restOpen: boolean, restIndex: number }} VeState
 */

const STAGE_KEY = "panel";
// desk.css #viewDlg 520px; .ve-sec nests 22px a level, its rules 28px past that; a 14ch name-rule field.
const PANEL_W = 520;
const NEST_PX = 22;
const RULES_PX = 28;
const RULE_FIELD_W = 98;
const RULE_H = 18;
const RULE_X_W = 22;
// desk.css .menu .lbl, as parts/menu.js HEAD_PAD: s3 above, s2 below.
const MENU_HEAD_PAD = { top: 6, bottom: 4 };
const RULE_X_ICON = 10;
const SECTION_DOT = 8;
// The rule picker and the select's menu (desk.css .menu): 228 wide at least.
const MENU_W = 228;
const REST_MENU_W = 160;
// The sections list scrolls past this height, so the dialog fits the overlay.
const SECTIONS_MAX_H = 380;

const DIALOG_CONTEXT = "DeskVe";
const SECTION_CONTEXT = "DeskVeSec";
const MENU_CONTEXT = "DeskVeMenu";
const KEYS = [
  { keystroke: "escape", action: "ve-escape", context: DIALOG_CONTEXT },
  { keystroke: "escape", action: "ve-escape", context: `${DIALOG_CONTEXT} > Input` },
  { keystroke: "cmd-]", action: "ve-indent", context: `${SECTION_CONTEXT} > Input` },
  { keystroke: "cmd-[", action: "ve-outdent", context: `${SECTION_CONTEXT} > Input` },
  { keystroke: "up", action: "ve-menu-up", context: MENU_CONTEXT },
  { keystroke: "down", action: "ve-menu-down", context: MENU_CONTEXT },
  { keystroke: "enter", action: "ve-menu-pick", context: MENU_CONTEXT },
];

/** @param {any} view @returns {VeState | null} */
const stateOf = (view) => view.veUi ?? null;

// Under `herdr-app check` there is no overlay: two sections stand in (one nested, a rule of each
// kind), with the picker and the select open, so every builder runs inside check's time budget.
/** @returns {VeState} */
const checkState = () => {
  const view = readViewList()[0] ?? null;
  const ruled = view?.sections.find((s) => (s.rules?.length ?? 0) > 0) ?? null;
  const top = { id: "check-a", name: view?.name ?? "", color: "seafoam", parentId: null, rules: [...(ruled?.rules ?? []), { field: "name", op: "is", value: "" }] };
  const draft = { ...getEditorDraft({ view, viewId: "check", sectionId: "check-s" }), sections: [top, { id: "check-b", name: "", color: "sky", parentId: "check-a" }] };
  return { overlay: null, draft, inputs: {}, focusKey: null, stages: {}, picker: { sectionId: draft.sections[0]?.id ?? "", field: null, index: 0 }, restOpen: true, restIndex: 0 };
};

// ── Fields ──

/** @param {{ view: any, key: string, value: string, placeholder?: string, onChange: (value: string) => void }} params */
const makeInput = ({ view, key, value, placeholder = "", onChange }) => {
  const ve = /** @type {VeState} */ (stateOf(view));
  const input = InputState.new({ value, placeholder });
  input.on("change", () => onChange(String(input.value())));
  input.on("submit", (/** @type {any} */ _e, /** @type {any} */ cx) => handleSave({ view, cx }));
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

/** @param {{ view: any, id: string }} params */
const makeSectionInput = ({ view, id }) => {
  const ve = /** @type {VeState} */ (stateOf(view));
  const section = ve.draft.sections.find((s) => s.id === id);
  makeInput({
    view, key: `sec:${id}`, value: section?.name ?? "", placeholder: VIEW_COPY.sectionPlaceholder,
    onChange: (name) => {
      ve.draft = setSectionName({ draft: ve.draft, id, name });
    },
  });
};

/** @param {{ view: any, cx: any }} params */
export const init = ({ view, cx }) => {
  if (checking() || view.part !== "viewEditor") return;
  const p = props() ?? {};
  const viewId = typeof p.viewId === "string" ? p.viewId : null;
  const nameRuleFor = typeof p.nameRuleFor === "string" ? p.nameRuleFor : null;
  const draft = getEditorDraft({ view: readView(viewId), viewId: newId("v"), sectionId: newId("s"), nameRuleFor });
  /** @type {VeState} */
  const ve = { overlay: typeof p.overlay === "string" ? p.overlay : null, draft, inputs: {}, focusKey: null, stages: {}, picker: null, restOpen: false, restIndex: 0 };
  view.veUi = ve;
  cx.bind_keys(KEYS);
  makeInput({ view, key: "name", value: draft.name, placeholder: VIEW_COPY.namePlaceholder, onChange: (name) => {
    ve.draft = setDraftName({ draft: ve.draft, name });
  } });
  for (const s of draft.sections) {
    makeSectionInput({ view, id: s.id });
    remakeRuleInputs({ view, sectionId: s.id });
  }
  // The group menu's Name contains… lands on its new field; otherwise the name takes the keyboard.
  const ruled = nameRuleFor ? draft.sections.find((s) => s.id === nameRuleFor) : null;
  const first = ruled ? ve.inputs[`rule:${ruled.id}:${(ruled.rules?.length ?? 1) - 1}`] : ve.inputs.name;
  first?.focus();
  enter({ stages: ve.stages, key: STAGE_KEY, cx, motion: view.motion });
};

// The dialog went (×, esc, Cancel, Save): forget its overlay id.
/** @param {{ view: any }} params */
export const close = ({ view }) => {
  forgetViewEditor(stateOf(view)?.overlay ?? null);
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

// ── Handlers ──

/** @param {{ view: any, change: (draft: ViewDraft) => ViewDraft, cx: any }} params */
const edit = ({ view, change, cx }) => {
  const ve = stateOf(view);
  if (!ve) return;
  ve.draft = change(ve.draft);
  cx.notify();
};

/** @param {{ view: any, cx: any }} params */
const handleSave = ({ view, cx }) => {
  const ve = stateOf(view);
  if (!ve) return;
  const outcome = getSaveOutcome({ draft: ve.draft });
  switch (outcome.status) {
    case "invalid":
      showToast({ text: outcome.toast });
      ve.inputs.name?.focus();
      cx.notify();
      return;
    case "ok":
      saveView({ view: outcome.view, toast: outcome.toast });
      closeDialog(ve);
      return;
    default:
      throw new Error(`unknown save outcome ${JSON.stringify(outcome)}`);
  }
};

/** @param {{ view: any }} params */
const handleDelete = ({ view }) => {
  const ve = stateOf(view);
  if (!ve) return;
  closeDialog(ve);
  deleteViewWithUndo(ve.draft.id);
};

/** @param {{ view: any, cx: any }} params */
const handleAddSection = ({ view, cx }) => {
  const id = newId("s");
  edit({ view, change: (draft) => addSection({ draft, id }), cx });
  makeSectionInput({ view, id });
  stateOf(view)?.inputs[`sec:${id}`]?.focus();
};

/** @param {{ view: any, id: string, dir: 1 | -1, cx: any }} params */
const handleIndent = ({ view, id, dir, cx }) => {
  const ve = stateOf(view);
  if (!ve) return;
  const outcome = indentSection({ draft: ve.draft, id, dir });
  switch (outcome.status) {
    case "moved":
      ve.draft = outcome.draft;
      break;
    case "tooDeep":
      showToast({ text: outcome.toast });
      break;
    case "unchanged":
      break;
    default:
      throw new Error(`unknown indent outcome ${JSON.stringify(outcome)}`);
  }
  ve.inputs[`sec:${id}`]?.focus();
  cx.notify();
};

/** @param {{ view: any, sectionId: string, index: number, cx: any }} params */
const handleRemoveRule = ({ view, sectionId, index, cx }) => {
  edit({ view, change: (draft) => removeDraftRule({ draft, id: sectionId, index }), cx });
  remakeRuleInputs({ view, sectionId });
};

/** @param {{ view: any, cx: any }} params */
const handleEscape = ({ view, cx }) => {
  const ve = stateOf(view);
  if (!ve) return;
  if (ve.picker || ve.restOpen) {
    ve.picker = null;
    ve.restOpen = false;
    cx.notify();
    return;
  }
  closeDialog(ve);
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

// A menu panel (desk.css .menu) with heads and items: icon or pre, label, kbd.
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
      /** @returns {any} */
      const lead = () => {
        if (!pre) return icon({ name: e.icon ?? "right", size: tokens.size.icon, color: e.isChecked ? c.action : c.textMuted });
        switch (pre.kind) {
          case "glyph":
            return glyph({ id: `${itemId}-glyph`, state: pre.state, tokens, motion: ui.motion, role: pre.role ?? "agent" });
          case "spaceDot":
            return dot({ color: pre.hue ? getSpaceColors({ hue: pre.hue, appearance: tokens.appearance }).color : c.textMuted, size: SECTION_DOT });
          case "unseenDot":
            return dot({ color: c.action, size: tokens.size.dotBadge });
          default:
            throw new Error(`unknown menu pre ${JSON.stringify(pre)}`);
        }
      };
      return trackHover(div().id(itemId).relative().flex_none().h(tokens.size.rowH).w_full().rounded(tokens.radius.sm).cursor_pointer()
        .child(hoverLayer({ id: `${itemId}-hover`, ui, isOn: isLit, color: c.hover, radius: tokens.radius.sm }))
        .child(h_flex().relative().size_full().items_center().gap(tokens.space.s4).px(tokens.space.s4)
          .child(div().flex_none().size(tokens.size.icon).flex().items_center().justify_center().child(lead()))
          .child(div().flex_1().min_w(0).truncate().text_size(tokens.type.sm).text_color(c.text).when(e.isChecked === true, (/** @type {any} */ b) => b.font_weight(600)).child(e.label))
          .when(Boolean(e.kbd), (/** @type {any} */ b) => b.child(div().flex_none().pl(tokens.space.s5).child(kbd({ ui, text: e.kbd, color: c.textMuted })))))
        .on_click((/** @type {any} */ _e, /** @type {any} */ cx) => onPick(e, cx)), { ui, id: itemId });
    }));
};

// ── Pieces ──

/** @param {{ ui: Ui, text: string }} params */
const label = ({ ui, text }) => div().mb(ui.tokens.space.s2).text_size(ui.tokens.type.xs).text_color(ui.c.textMuted).child(text);

// A text field (desk.css .b-dlg input): the field look around an Input; the placeholder paints in
// the text color (06 change 57), so an empty field draws in fg-subtle.
/** @param {{ view: any, ui: Ui, key: string, id: string, width?: number | null, fallback?: string }} params */
const textField = ({ view, ui, key, id, width = null, fallback = "" }) => {
  const ve = stateOf(view);
  const input = ve?.inputs[key] ?? null;
  const value = input ? String(input.value()) : fallback;
  const child = input
    ? Input.new(input).flex_1().min_w(0).text_size(ui.tokens.type.sm).text_color(value ? ui.c.text : ui.c.textMuted)
    : div().flex_1().min_w(0).truncate().text_color(value ? ui.c.text : ui.c.textMuted).child(value);
  const el = field({ id, ui, width, isFocused: ve?.focusKey === key, onClick: () => input?.focus(), children: [child] });
  return width === null ? el.flex_1().min_w(0) : el;
};

// A rule chip (desk.css .rule): "status is" flips to "is not", the value in 600, ×; a name rule has a field.
/** @param {{ view: any, ui: Ui, sectionId: string, rule: Rule, index: number }} params */
const ruleChip = ({ view, ui, sectionId, rule, index }) => {
  const { tokens, c } = ui;
  const world = /** @type {any} */ (readWorld());
  const id = `ve-rule-${sectionId}-${index}`;
  const radius = tokens.radius.sm;
  const isXHot = isHovered({ ui, id: `${id}-x` });
  const close = trackHover(div().id(`${id}-x`).relative().flex_none().w(RULE_X_W).h_full().flex().items_center().justify_center().rounded_r(radius).cursor_pointer()
    .child(hoverLayer({ id: `${id}-x-hover`, ui, isOn: isXHot, color: c.actionTint, radius }))
    .child(icon({ name: "x", size: RULE_X_ICON, color: isXHot ? c.text : c.textMuted }))
    .accessibility_label(VIEW_COPY.removeRule(ruleText({ rule, world })))
    .tooltip(VIEW_COPY.removeRule(ruleText({ rule, world })))
    .on_click((/** @type {any} */ _e, /** @type {any} */ cx) => handleRemoveRule({ view, sectionId, index, cx })), { ui, id: `${id}-x` });
  const chip = h_flex().id(id).flex_none().h(tokens.size.ctlHSm).pl(tokens.space.s2).gap(tokens.space.s1).items_center().rounded(radius)
    .bg(c.actionSubtle).text_size(tokens.type.xs).text_color(c.text);
  if (rule.field === "name") {
    const key = `rule:${sectionId}:${index}`;
    const input = stateOf(view)?.inputs[key] ?? null;
    const value = input ? String(input.value()) : rule.value;
    return chip
      .child(div().flex_none().px(tokens.space.s2).text_color(c.textMuted).whitespace_nowrap().child(VIEW_COPY.nameContains))
      .child(div().id(`${id}-in`).flex_none().w(RULE_FIELD_W).h(RULE_H).px(tokens.space.s2).flex().items_center().rounded(radius).bg(c.island).border(1)
        .border_color(stateOf(view)?.focusKey === key ? c.focusLine : c.hairline).accessibility_label(VIEW_COPY.nameContainsLabel)
        .child(input ? Input.new(input).flex_1().min_w(0).text_size(tokens.type.xs).text_color(value ? c.text : c.textMuted) : div().child(value)))
      .child(close);
  }
  const opId = `${id}-op`;
  const isOpHot = isHovered({ ui, id: opId });
  return chip
    .child(trackHover(div().id(opId).relative().flex_none().h(RULE_H).px(tokens.space.s2).flex().items_center().rounded(radius).cursor_pointer()
      .child(hoverLayer({ id: `${opId}-hover`, ui, isOn: isOpHot, color: c.actionTint, radius }))
      .child(div().relative().whitespace_nowrap().text_color(isOpHot ? c.text : c.textMuted).child(`${FIELD[rule.field]}${rule.op === "not" ? " is not" : " is"}`))
      .tooltip(VIEW_COPY.opTip)
      .on_click((/** @type {any} */ _e, /** @type {any} */ cx) => edit({ view, change: (draft) => flipDraftRule({ draft, id: sectionId, index }), cx })), { ui, id: opId }))
    .child(div().flex_none().font_weight(600).whitespace_nowrap().child(valueLabel({ rule, world })))
    .child(close);
};

// One section line (desk.css .ve-sec) and its rules (.ve-rules).
/** @param {{ view: any, ui: Ui, section: import("../model/rules.js").ViewSection, depth: number }} params */
const sectionLine = ({ view, ui, section, depth }) => {
  const { tokens, c } = ui;
  const ve = stateOf(view);
  const id = section.id;
  const hue = getSpaceColors({ hue: section.color, appearance: tokens.appearance }).color;
  const colorId = `ve-color-${id}`;
  const isPicker = ve?.picker?.sectionId === id;
  const funnel = iconButton({ id: `ve-rule-add-${id}`, ui, iconName: "filter", size: "sm", isPressed: isPicker, tooltip: VIEW_COPY.ruleAddTip, onClick: (cx) => openPicker({ view, sectionId: id, cx }) })
    .accessibility_label(VIEW_COPY.ruleAddLabel);
  const picker = Popup.new(`ve-picker-${id}`, funnel).anchor("top_right")
    .when(isPicker && Boolean(ve), (/** @type {any} */ el) => el.content(pop(menuPanel({
      view, ui, id: `ve-picker-menu-${id}`, width: MENU_W, entries: getPickerItems(/** @type {VeState} */ (ve)), lit: ve?.picker?.index ?? -1,
      onPick: (entry, cx) => pickRule({ view, entry, cx }),
    }).key_context(MENU_CONTEXT), { isIn: true, motion: ui.motion })));
  const line = h_flex().id(`ve-sec-${id}`).w_full().items_center().gap(tokens.space.s2).pl(depth * NEST_PX)
    .key_context(SECTION_CONTEXT)
    .on_action("ve-indent", (/** @type {any} */ _e, /** @type {any} */ cx) => handleIndent({ view, id, dir: 1, cx }))
    .on_action("ve-outdent", (/** @type {any} */ _e, /** @type {any} */ cx) => handleIndent({ view, id, dir: -1, cx }))
    .child(trackHover(div().id(colorId).relative().flex_none().size(tokens.size.ctlHSm).rounded(tokens.radius.sm).cursor_pointer()
      .child(hoverLayer({ id: `${colorId}-hover`, ui, isOn: isHovered({ ui, id: colorId }), color: c.hover, radius: tokens.radius.sm }))
      .child(div().absolute().top(0).left(0).size_full().flex().items_center().justify_center().child(dot({ color: hue, size: SECTION_DOT })))
      .tooltip(VIEW_COPY.colorTip).accessibility_label(VIEW_COPY.colorLabel(section.color))
      .on_click((/** @type {any} */ _e, /** @type {any} */ cx) => edit({ view, change: (draft) => cycleSectionColor({ draft, id }), cx })), { ui, id: colorId }))
    .child(textField({ view, ui, key: `sec:${id}`, id: `ve-name-${id}`, fallback: section.name }))
    .child(picker)
    .child(iconButton({ id: `ve-indent-${id}`, ui, iconName: "indent", size: "sm", tooltip: VIEW_COPY.indentTip, onClick: (cx) => handleIndent({ view, id, dir: 1, cx }) })
      .accessibility_label(VIEW_COPY.indentLabel))
    .child(iconButton({ id: `ve-outdent-${id}`, ui, iconName: "outdent", size: "sm", tooltip: VIEW_COPY.outdentTip, onClick: (cx) => handleIndent({ view, id, dir: -1, cx }) })
      .accessibility_label(VIEW_COPY.outdentLabel))
    .child(iconButton({ id: `ve-del-${id}`, ui, iconName: "trash", size: "sm", tooltip: VIEW_COPY.deleteSection, onClick: (cx) => edit({ view, change: (draft) => deleteSection({ draft, id }), cx }) })
      .accessibility_label(VIEW_COPY.deleteSection));
  const rules = section.rules ?? [];
  if (rules.length === 0) return [line];
  return [line, h_flex().id(`ve-rules-${id}`).w_full().flex_wrap().gap(tokens.space.s2).mb(tokens.space.s2).pl(depth * NEST_PX + RULES_PX)
    .children(rules.map((rule, index) => ruleChip({ view, ui, sectionId: id, rule, index })))];
};

// Teams in no section: a select of Show in Unsorted and Hide (desk.css .ve-rest).
/** @param {{ view: any, ui: Ui }} params */
const restRow = ({ view, ui }) => {
  const { tokens, c } = ui;
  const ve = stateOf(view);
  const options = [{ value: /** @type {const} */ ("show"), label: VIEW_COPY.restShow }, { value: /** @type {const} */ ("hide"), label: VIEW_COPY.restHide }];
  const value = ve?.draft.rest ?? "show";
  const trigger = field({
    id: "ve-rest", ui, isFocused: Boolean(ve?.restOpen),
    onClick: (cx) => {
      if (!ve) return;
      ve.picker = null;
      ve.restOpen = !ve.restOpen;
      ve.restIndex = Math.max(0, options.findIndex((o) => o.value === value));
      cx.notify();
    },
    children: [div().whitespace_nowrap().child(options.find((o) => o.value === value)?.label ?? ""), icon({ name: "down", size: tokens.size.iconSm, color: c.textMuted })],
  });
  const entries = options.map((o) => ({ kind: "item", key: o.value, label: o.label, icon: o.value === value ? "check" : "", isChecked: o.value === value, action: { kind: "rest", rest: o.value } }));
  const select = Popup.new("ve-rest-popup", trigger).anchor("top_right")
    .when(Boolean(ve?.restOpen), (/** @type {any} */ el) => el.content(pop(menuPanel({
      view, ui, id: "ve-rest-menu", width: REST_MENU_W, entries, lit: ve?.restIndex ?? 0,
      onPick: (entry, cx) => {
        if (!ve) return;
        ve.restOpen = false;
        edit({ view, change: (draft) => setDraftRest({ draft, rest: entry.action.rest }), cx });
      },
    }), { isIn: true, motion: ui.motion })));
  return h_flex().id("ve-rest-row").w_full().items_center().justify_between().gap(tokens.space.s4)
    .child(div().text_size(tokens.type.sm).text_color(c.textMuted).child(VIEW_COPY.rest))
    .child(select);
};

/** @param {{ view: any, ui: Ui, ve: VeState }} params */
const panel = ({ view, ui, ve }) => {
  const { tokens, c } = ui;
  const draft = ve.draft;
  const order = getSectionOrder(draft);
  const head = h_flex().id("ve-head").flex_none().h(tokens.size.headH).w_full().items_center().gap(tokens.space.s4).pl(tokens.space.s6).pr(tokens.space.s5)
    .border_b(1).border_color(c.hairline)
    .child(div().flex_none().text_size(tokens.type.base).font_weight(600).text_color(c.text).whitespace_nowrap().child(draft.isNew ? VIEW_COPY.newTitle : VIEW_COPY.editTitle))
    .child(div().flex_1().min_w(0).truncate().text_size(tokens.type.sm).text_color(c.textMuted).child(VIEW_COPY.sub))
    .child(iconButton({ id: "ve-close", ui, iconName: "x", size: "sm", idleColor: c.textMuted, tooltip: "Close  esc", onClick: () => closeDialog(ve) }).accessibility_label("Close"));
  const body = v_flex().id("ve-body").w_full().p(tokens.space.s6).gap(tokens.space.s5)
    .child(v_flex().w_full().child(label({ ui, text: VIEW_COPY.name })).child(h_flex().w_full().child(textField({ view, ui, key: "name", id: "ve-name", fallback: draft.name }))))
    .child(v_flex().w_full().child(label({ ui, text: VIEW_COPY.sections }))
      .child(v_flex().id("ve-secs").w_full().max_h(SECTIONS_MAX_H).overflow_y_scroll().gap(tokens.space.s2)
        .children(order.flatMap(({ section, depth }) => sectionLine({ view, ui, section, depth })))))
    .child(h_flex().child(button({ id: "ve-add", ui, label: VIEW_COPY.addSection, iconName: "plus", onClick: (cx) => handleAddSection({ view, cx }) })))
    .child(restRow({ view, ui }))
    .child(div().w_full().text_size(tokens.type.xs).line_height(1.5).text_color(c.textMuted).child(VIEW_COPY.note));
  const foot = h_flex().id("ve-foot").flex_none().w_full().items_center().gap(tokens.space.s3).pl(tokens.space.s6).pr(tokens.space.s5).py(tokens.space.s4)
    .border_t(1).border_color(c.hairline)
    .when(!draft.isNew, (/** @type {any} */ el) => el.child(button({ id: "ve-delete", ui, label: VIEW_COPY.deleteView, variant: "ghost", onClick: () => handleDelete({ view }) })))
    .child(div().flex_1())
    .child(button({ id: "ve-cancel", ui, label: VIEW_COPY.cancel, variant: "ghost", onClick: () => closeDialog(ve) }))
    .child(button({ id: "ve-save", ui, label: draft.isNew ? VIEW_COPY.create : VIEW_COPY.save, variant: "primary", onClick: (cx) => handleSave({ view, cx }) }));
  return v_flex().id("ve-panel").relative().w(PANEL_W).max_h(VIEW_EDITOR_BOX.height).bg(c.surface).border(1).border_color(c.border)
    .rounded(tokens.radius.lg).shadow_2xl().text_color(c.text).child(head).child(body).child(foot);
};

/** @param {{ view: any, ui: Ui }} params */
export const render = ({ view, ui }) => {
  const ve = stateOf(view) ?? checkState();
  const isIn = stateOf(view) ? isEntered({ stages: ve.stages, key: STAGE_KEY }) : true;
  return div().id("ve-root").size_full().flex().items_center().justify_center()
    .key_context(DIALOG_CONTEXT)
    .on_action("ve-escape", (/** @type {any} */ _e, /** @type {any} */ cx) => handleEscape({ view, cx }))
    .on_action("ve-menu-up", (/** @type {any} */ _e, /** @type {any} */ cx) => stepPicker({ view, step: -1, cx }))
    .on_action("ve-menu-down", (/** @type {any} */ _e, /** @type {any} */ cx) => stepPicker({ view, step: 1, cx }))
    .on_action("ve-menu-pick", (/** @type {any} */ _e, /** @type {any} */ cx) => {
      const current = stateOf(view);
      if (current?.picker) pickRule({ view, entry: getPickerItems(current)[current.picker.index], cx });
    })
    .child(pop(div().id("ve-pop").relative().child(panel({ view, ui, ve })), { isIn, motion: ui.motion }));
};
