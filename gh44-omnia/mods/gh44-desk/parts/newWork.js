// The New work dialog (slice 6.1, desk.js renderNewWork, 03 §4.8): a head, one field, the sentence
// "Start in [space] on [checkout] as [type] on [machine]", then Recent, Cancel esc and Start ↵.
// Opened with io/newWork.js openNewWork as a dialog overlay of gh44-desk ({ part: "newWork" }); the
// panel pops in (A5). ↵ starts, ⇧↵ adds a line, ⌘↵ starts too; / picks a skill and @ a file, #
// stays text. Tab walks field, pickers and buttons. esc (Herdr's) or Cancel closes and keeps the
// draft (omnia.desk.nwDraft); the picks live in omnia.desk.nw.
import { div } from "gpui-kit";
import { v_flex, h_flex, TextareaState, Textarea, Popup } from "gpui-base";
import { props, closeOverlay, exec, spaces, checking } from "herdr";
import {
  NEW_WORK_COPY, getSpaceOptions, getCheckoutOptions, getTypeOptions, getMachineOptions, getOptionLabel, fitChoice, pickSpace,
  getShownRecent, getRecentText, getPickerQuery, insertPick,
} from "../model/newWork.js";
import { getMember } from "../model/world.js";
import { getTriggerMatches, readRepoPathSteps, getPathMatches } from "../lib/agents/triggers.js";
import { LIST_SKILLS, readSkills } from "../lib/agents/skills.js";
import { button, iconButton, hoverLayer, field, trackHover, isHovered } from "../ui/kit.js";
import { icon } from "../ui/icons.js";
import { pop, enter, isEntered } from "../ui/motion.js";
import { readStore, writeStore } from "../io/shared.js";
import { readWorld, isDemo } from "../io/live.js";
import { requestStart, forgetNewWork } from "../io/newWork.js";
import { showToast } from "../io/toasts.js";

/** @typedef {import("../ui/kit.js").Ui} Ui */
/** @typedef {import("../model/newWork.js").NwChoice} NwChoice */
/** @typedef {import("../model/newWork.js").NwOption} NwOption */
/** @typedef {"space" | "checkout" | "type" | "machine"} PickerKey */

// desk.css #nwDlg: 760 wide, the field at least 112 tall, 15px text.
const PANEL_W = 760;
const TEXT_H = 112;
// The / @ list: rows shown, and where it sits (over the sentence, under the field's text).
const PICK_ROWS = 6;
const PICK_OVERLAP = 8;
// A select's menu: at least this wide; its rows are 28 (--row-h).
const MENU_MIN_W = 180;
// A press outside an open menu closes it; its click on the same picker must not reopen it.
const REOPEN_GUARD_MS = 400;
// The draft is saved once typing pauses this long (every save re-renders every Desk part).
const DRAFT_PAUSE_MS = 400;
const PATHS_MS = 15_000;
const SKILLS_MS = 10_000;
const STAGE_KEY = "panel";
const PICKERS = /** @type {PickerKey[]} */ (["space", "checkout", "type", "machine"]);
// Tab order: the field, the four pickers, Cancel, Start.
const STOPS = ["text", ...PICKERS, "cancel", "start"];

const TASK_CONTEXT = "DeskNwTask";
const PICK_CONTEXT = "DeskNwPick";
const MENU_CONTEXT = "DeskNwMenu";
const DIALOG_CONTEXT = "DeskNw";
const KEYS = [
  ...[
    { keystroke: "enter", action: "nw-start" },
    { keystroke: "shift-enter", action: "nw-newline" },
    { keystroke: "tab", action: "nw-next" },
    { keystroke: "shift-tab", action: "nw-prev" },
  ].map((k) => ({ ...k, context: `${TASK_CONTEXT} > Input` })),
  ...[
    { keystroke: "up", action: "nw-pick-prev" },
    { keystroke: "down", action: "nw-pick-next" },
    { keystroke: "enter", action: "nw-pick" },
    { keystroke: "tab", action: "nw-pick" },
    { keystroke: "escape", action: "nw-pick-dismiss" },
  ].map((k) => ({ ...k, context: `${PICK_CONTEXT} > Input` })),
  ...[
    { keystroke: "up", action: "nw-menu-prev" },
    { keystroke: "down", action: "nw-menu-next" },
    { keystroke: "enter", action: "nw-menu-pick" },
    { keystroke: "space", action: "nw-menu-pick" },
    { keystroke: "tab", action: "nw-menu-pick" },
    { keystroke: "escape", action: "nw-menu-close" },
  ].map((k) => ({ ...k, context: MENU_CONTEXT })),
  { keystroke: "tab", action: "nw-next", context: DIALOG_CONTEXT },
  { keystroke: "shift-tab", action: "nw-prev", context: DIALOG_CONTEXT },
];

/**
 * The dialog's own state, on the view (one dialog per overlay copy).
 * @typedef {{ input: any, overlay: string | null, handles: Record<string, any>, stages: Record<string, "from" | "to">,
 *   menu: PickerKey | null, menuIndex: number, pickIndex: number, dismissed: string | null, lastQuery: string | null,
 *   skills: { name: string, description: string }[] | null, paths: Record<string, any>, draftAt: number, isStarted: boolean,
 *   closedMenu: PickerKey | null, closedAt: number }} NwState
 */

/** @param {any} view @returns {NwState | null} */
const stateOf = (view) => view.newWork ?? null;

/** @param {{ view: any, cx: any }} params */
export const init = ({ view, cx }) => {
  if (checking() || view.part !== "newWork") return;
  // No placeholder of its own: Textarea draws it in the text color; body() draws it in fg-subtle.
  const input = TextareaState.new({ value: String(readStore("nwDraft") ?? "") });
  input.set_soft_wrap(true);
  /** @type {NwState} */
  const nw = {
    input, overlay: props()?.overlay ?? null,
    handles: Object.fromEntries([...STOPS.filter((s) => s !== "text"), "menu"].map((s) => [s, cx.focus_handle()])),
    stages: {}, menu: null, menuIndex: 0, pickIndex: 0, dismissed: null, lastQuery: null, skills: null, paths: {}, draftAt: 0, isStarted: false, closedMenu: null, closedAt: 0,
  };
  view.newWork = nw;
  cx.bind_keys(KEYS);
  input.on("change", (_e, cx) => handleChange({ view, cx }));
  input.on("submit", (e, cx) => {
    if (e.secondary) handleStart({ view, cx });
  });
  input.focus();
  const len = input.value().length;
  input.set_selected_range({ start: len, end: len });
  enter({ stages: nw.stages, key: STAGE_KEY, cx, motion: view.motion });
};

// The dialog went (Cancel, esc, a click away, Start): keep what was typed, unless it started or
// another dialog replaced it (that one already read the draft, and a lead's menu may have set it).
/** @param {{ view: any }} params */
export const close = ({ view }) => {
  const nw = stateOf(view);
  if (!nw) return;
  const current = readStore("nwOverlay");
  if (!nw.isStarted && (current === null || current === nw.overlay)) writeStore({ name: "nwDraft", value: nw.input.value() });
  forgetNewWork(nw.overlay);
};

// ── Handlers ──

/** @param {{ view: any, cx: any }} params */
const handleChange = ({ view, cx }) => {
  const nw = stateOf(view);
  if (!nw) return;
  const query = readQuery(nw);
  const key = query ? `${query.trigger}${query.start}` : null;
  if (key !== nw.lastQuery) {
    nw.lastQuery = key;
    nw.pickIndex = 0;
  }
  if (query) loadPickerSource({ view, trigger: query.trigger, cx });
  nw.draftAt = Date.now();
  cx.timer.after(DRAFT_PAUSE_MS, () => {
    if (Date.now() - nw.draftAt < DRAFT_PAUSE_MS || nw.isStarted) return;
    writeStore({ name: "nwDraft", value: nw.input.value() });
  });
  cx.notify();
};

/** @param {NwState} nw */
const readQuery = (nw) => getPickerQuery({ text: nw.input.value(), cursor: nw.input.selected_range().end });

// Start ↵ (desk.js startNew): an empty field only says so; else the start is queued for the tab
// row and the dialog closes.
/** @param {{ view: any, cx: any }} params */
const handleStart = ({ view, cx }) => {
  const nw = stateOf(view);
  if (!nw) return;
  const text = nw.input.value().trim();
  if (!text) {
    showToast({ text: NEW_WORK_COPY.empty });
    nw.input.focus();
    cx.notify();
    return;
  }
  const lead = /** @type {string | null} */ (readStore("nwLead"));
  nw.isStarted = true;
  requestStart({ text, choice: fitChoice({ choice: readChoice(), lead }), lead });
  closeDialog(nw);
};

/** @param {{ view: any }} params */
const handleCancel = ({ view }) => {
  const nw = stateOf(view);
  if (!nw) return;
  writeStore({ name: "nwDraft", value: nw.input.value() });
  closeDialog(nw);
};

/** @param {NwState} nw */
const closeDialog = (nw) => {
  forgetNewWork(nw.overlay);
  if (nw.overlay) closeOverlay(nw.overlay);
};

// A Recent chip: its text in the field, ready to add to.
/** @param {{ view: any, recent: string, cx: any }} params */
const handleRecent = ({ view, recent, cx }) => {
  const nw = stateOf(view);
  if (!nw) return;
  const text = getRecentText(recent);
  nw.input.set_value(text);
  nw.input.set_selected_range({ start: text.length, end: text.length });
  nw.input.focus();
  writeStore({ name: "nwDraft", value: text });
  cx.notify();
};

/** @param {{ view: any, step: number, cx: any }} params */
const handleTab = ({ view, step, cx }) => {
  const nw = stateOf(view);
  if (!nw) return;
  const at = STOPS.findIndex((s) => (s === "text" ? false : nw.handles[s]?.is_focused()));
  const next = STOPS[((at < 0 ? 0 : at) + step + STOPS.length) % STOPS.length];
  nw.menu = null;
  if (next === "text") nw.input.focus();
  else nw.handles[next].focus();
  cx.notify();
};

// ── The / and @ picker ──

/** @param {{ view: any, trigger: "/" | "@", cx: any }} params */
const loadPickerSource = ({ view, trigger, cx }) => {
  const nw = stateOf(view);
  const folder = readFolder();
  if (!nw || !folder) return;
  if (trigger === "/" && nw.skills === null) {
    nw.skills = [];
    cx.spawn(async (/** @type {any} */ cx) => {
      const r = await exec("sh", ["-c", LIST_SKILLS, folder], { timeout: SKILLS_MS }).catch(() => null);
      nw.skills = r?.code === 0 ? readSkills(String(r.stdout ?? "")) : [];
      cx.notify();
    });
  }
  if (trigger === "@" && !nw.paths[folder]) {
    nw.paths[folder] = { status: "loading" };
    cx.spawn(async (/** @type {any} */ cx) => {
      const r = await exec("git", ["ls-files"], { cwd: folder, timeout: PATHS_MS }).catch(() => null);
      if (r?.code !== 0) {
        nw.paths[folder] = { status: "error" };
        cx.notify();
        return;
      }
      const steps = readRepoPathSteps(String(r.stdout ?? ""));
      for (;;) {
        const step = steps.next();
        if (step.done) {
          nw.paths[folder] = { status: "success", index: step.value };
          break;
        }
        await cx.sleep(0);
      }
      cx.notify();
    });
  }
};

// Where / and @ look: the lead's folder for a child, else the picked space's folder.
const readFolder = () => {
  const choice = readChoice();
  const herdrSpaces = /** @type {any[]} */ (spaces() ?? []);
  if (choice.type === "child") {
    const lead = getMember({ world: readWorld(), id: /** @type {string | null} */ (readStore("nwLead")) });
    const space = herdrSpaces.find((s) => s.id === lead?.space);
    if (space?.folder) return String(space.folder);
  }
  const folder = herdrSpaces.find((s) => s.id === choice.space)?.folder;
  return typeof folder === "string" && folder ? folder : null;
};

/** @param {NwState} nw @returns {{ query: { trigger: "/" | "@", start: number, typed: string }, items: { value: string, title: string }[] } | null} */
const readPicker = (nw) => {
  const query = readQuery(nw);
  if (!query || nw.dismissed === `${query.trigger}${query.start}`) return null;
  if (query.trigger === "/") {
    const skills = (nw.skills ?? []).map((s) => ({ kind: /** @type {const} */ ("skill"), value: s.name, title: s.description }));
    const items = getTriggerMatches({ items: skills, typed: query.typed, limit: PICK_ROWS });
    return items.length ? { query, items: items.map((i) => ({ value: i.value, title: i.title })) } : null;
  }
  const folder = readFolder();
  const list = folder ? nw.paths[folder] : null;
  if (list?.status !== "success") return null;
  const items = getPathMatches({ index: list.index, typed: query.typed, limit: PICK_ROWS });
  return items.length ? { query, items: items.map((i) => ({ value: i.value, title: "" })) } : null;
};

/** @param {{ view: any, value: string, cx: any }} params */
const handlePick = ({ view, value, cx }) => {
  const nw = stateOf(view);
  const query = nw ? readQuery(nw) : null;
  if (!nw || !query) return;
  const next = insertPick({ text: nw.input.value(), cursor: nw.input.selected_range().end, query, value });
  nw.input.set_value(next.text);
  nw.input.set_selected_range({ start: next.cursor, end: next.cursor });
  nw.input.focus();
  cx.notify();
};

// ── Choices ──

/** @returns {NwChoice} */
const readChoice = () => /** @type {NwChoice} */ ({ ...readStore("nw") });

/** @param {{ key: PickerKey, value: string }} params */
const writeChoice = ({ key, value }) => {
  const choice = readChoice();
  const next = key === "space" ? pickSpace({ world: readWorld(), choice, space: value }) : { ...choice, [key]: value };
  writeStore({ name: "nw", value: next });
};

/** @param {{ view: any, key: PickerKey, options: NwOption[], cx: any }} params */
const openMenu = ({ view, key, options, cx }) => {
  const nw = stateOf(view);
  if (!nw) return;
  nw.menu = key;
  nw.menuIndex = Math.max(0, options.findIndex((o) => o.value === readChoice()[key]));
  nw.handles.menu.focus();
  cx.notify();
};

/** @param {{ view: any, key: PickerKey, value: string | null, cx: any }} params */
const closeMenu = ({ view, key, value, cx }) => {
  const nw = stateOf(view);
  if (!nw) return;
  if (value !== null) writeChoice({ key, value });
  nw.menu = null;
  nw.handles[key]?.focus();
  cx.notify();
};

// ── Pieces ──

// A select in the sentence: the field look sized to its value, a 12px chevron; its menu pops
// under it (Popup) with a check on the chosen row.
/** @param {{ view: any, ui: Ui, key: PickerKey, options: NwOption[], value: string | null }} params */
const picker = ({ view, ui, key, options, value }) => {
  const { tokens, c } = ui;
  const nw = stateOf(view);
  const isOpen = nw?.menu === key;
  const handle = nw?.handles[key];
  const isFocused = Boolean(handle?.is_focused()) && !isOpen;
  const id = `nw-${key}`;
  let trigger = field({
    id, ui, isFocused,
    onClick: (cx) => {
      // The press that closed this menu from outside (on_mouse_down_out) does not open it again.
      if (nw?.closedMenu === key && Date.now() - nw.closedAt < REOPEN_GUARD_MS) return;
      if (isOpen) closeMenu({ view, key, value: null, cx });
      else openMenu({ view, key, options, cx });
    },
    children: [
      div().whitespace_nowrap().child(getOptionLabel({ options, value })),
      icon({ name: "down", size: tokens.size.iconSm, color: c.textMuted }),
    ],
  });
  if (handle) {
    trigger = trigger.track_focus(handle).on_key_down((/** @type {any} */ e, /** @type {any} */ cx) => {
      if (!["enter", "space", "down"].includes(e.key)) return;
      cx.stop_propagation();
      openMenu({ view, key, options, cx });
    });
  }
  return Popup.new(`${id}-popup`, trigger).anchor("top_left")
    .when(isOpen, (/** @type {any} */ el) => el.content(menu({ view, ui, key, options, value })));
};

/** @param {{ view: any, ui: Ui, key: PickerKey, options: NwOption[], value: string | null }} params */
const menu = ({ view, ui, key, options, value }) => {
  const { tokens, c } = ui;
  const nw = /** @type {NwState} */ (stateOf(view));
  /** @param {number} step @param {any} cx */
  const move = (step, cx) => {
    nw.menuIndex = (nw.menuIndex + step + options.length) % options.length;
    cx.notify();
  };
  return v_flex().id(`nw-menu-${key}`).mt(tokens.space.s2).min_w(MENU_MIN_W).max_w(tokens.size.menuMaxW).p(tokens.space.s2)
    .bg(c.surface).border(1).border_color(c.border).rounded(tokens.radius.lg).shadow_lg()
    .key_context(MENU_CONTEXT).track_focus(nw.handles.menu)
    .on_action("nw-menu-prev", (/** @type {any} */ _e, /** @type {any} */ cx) => move(-1, cx))
    .on_action("nw-menu-next", (/** @type {any} */ _e, /** @type {any} */ cx) => move(1, cx))
    .on_action("nw-menu-pick", (/** @type {any} */ _e, /** @type {any} */ cx) => closeMenu({ view, key, value: options[nw.menuIndex]?.value ?? null, cx }))
    .on_action("nw-menu-close", (/** @type {any} */ _e, /** @type {any} */ cx) => closeMenu({ view, key, value: null, cx }))
    .on_mouse_down_out((/** @type {any} */ _e, /** @type {any} */ cx) => {
      nw.menu = null;
      nw.closedMenu = key;
      nw.closedAt = Date.now();
      cx.notify();
    })
    .children(options.map((option, index) => {
      const id = `nw-menu-${key}-${index}`;
      const isChosen = option.value === value;
      const isLit = index === nw.menuIndex || isHovered({ ui, id });
      return trackHover(div().id(id).relative().h(tokens.size.rowH).w_full().rounded(tokens.radius.sm).cursor_pointer()
        .child(hoverLayer({ id: `${id}-hover`, ui, isOn: isLit, color: c.hover, radius: tokens.radius.sm }))
        .child(h_flex().relative().size_full().items_center().gap(tokens.space.s4).px(tokens.space.s4)
          .text_size(tokens.type.sm).text_color(c.text).when(isChosen, (/** @type {any} */ b) => b.font_weight(600))
          .child(div().size(tokens.size.icon).flex_none()
            .when(isChosen, (/** @type {any} */ b) => b.child(icon({ name: "check", size: tokens.size.icon, color: c.action }))))
          .child(div().whitespace_nowrap().child(option.label)))
        .on_click((/** @type {any} */ _e, /** @type {any} */ cx) => closeMenu({ view, key, value: option.value, cx })), { ui, id });
    }));
};

// The / @ list under the field's text: mono values, a skill's description after it.
/** @param {{ view: any, ui: Ui, list: NonNullable<ReturnType<typeof readPicker>> }} params */
const pickList = ({ view, ui, list }) => {
  const { tokens, c } = ui;
  const nw = /** @type {NwState} */ (stateOf(view));
  const picked = Math.min(nw.pickIndex, list.items.length - 1);
  return v_flex().id("nw-pick").absolute().top(tokens.size.headH + 1 + TEXT_H - PICK_OVERLAP).left(tokens.space.s6).right(tokens.space.s6)
    .p(tokens.space.s2).bg(c.surface).border(1).border_color(c.border).rounded(tokens.radius.lg).shadow_lg()
    .children(list.items.map((item, index) => {
      const id = `nw-pick-${index}`;
      return trackHover(div().id(id).relative().h(tokens.size.rowH).w_full().rounded(tokens.radius.sm).cursor_pointer()
        .child(hoverLayer({ id: `${id}-hover`, ui, isOn: index === picked || isHovered({ ui, id }), color: c.hover, radius: tokens.radius.sm }))
        .child(h_flex().relative().size_full().min_w(0).items_center().gap(tokens.space.s4).px(tokens.space.s4).text_size(tokens.type.sm)
          .child(div().flex_none().font_family(ui.mono).text_color(c.text).child(`${list.query.trigger}${item.value}`))
          .when(Boolean(item.title), (/** @type {any} */ b) => b.child(div().flex_1().min_w(0).truncate().text_color(c.textMuted).child(item.title))))
        .on_mouse_down("left", (/** @type {any} */ _e, /** @type {any} */ cx) => cx.stop_propagation())
        .on_click((/** @type {any} */ _e, /** @type {any} */ cx) => handlePick({ view, value: item.value, cx })), { ui, id });
    }));
};

// The field: the textarea, its keys bound to ↵ Start and ⇧↵ newline, or to the picker while it shows.
/** @param {{ view: any, ui: Ui, list: ReturnType<typeof readPicker> }} params */
const body = ({ view, ui, list }) => {
  const { tokens, c } = ui;
  const nw = stateOf(view);
  const box = div().id("nw-body").relative().h(TEXT_H).w_full().px(tokens.space.s6).py(tokens.space.s5);
  if (!nw) {
    return box.child(div().text_size(tokens.type.md).text_color(c.textMuted).child(NEW_WORK_COPY.placeholder));
  }
  /** @param {number} step @param {any} cx */
  const move = (step, cx) => {
    if (!list) return;
    nw.pickIndex = (Math.min(nw.pickIndex, list.items.length - 1) + step + list.items.length) % list.items.length;
    cx.notify();
  };
  const textarea = Textarea.new(nw.input).size_full().text_size(tokens.type.md).text_color(c.text);
  const placeholder = div().absolute().top(tokens.space.s5).left(tokens.space.s6).text_size(tokens.type.md).text_color(c.textMuted)
    .child(NEW_WORK_COPY.placeholder);
  if (nw.input.value() === "") box.child(placeholder);
  if (list) {
    return box.key_context(PICK_CONTEXT)
      .on_action("nw-pick-prev", (/** @type {any} */ _e, /** @type {any} */ cx) => move(-1, cx))
      .on_action("nw-pick-next", (/** @type {any} */ _e, /** @type {any} */ cx) => move(1, cx))
      .on_action("nw-pick", (/** @type {any} */ _e, /** @type {any} */ cx) => {
        const item = list.items[Math.min(nw.pickIndex, list.items.length - 1)];
        if (item) handlePick({ view, value: item.value, cx });
      })
      .on_action("nw-pick-dismiss", (/** @type {any} */ _e, /** @type {any} */ cx) => {
        nw.dismissed = `${list.query.trigger}${list.query.start}`;
        cx.notify();
      })
      .child(textarea);
  }
  return box.key_context(TASK_CONTEXT)
    .on_action("nw-start", (/** @type {any} */ _e, /** @type {any} */ cx) => handleStart({ view, cx }))
    .on_action("nw-newline", (/** @type {any} */ _e, /** @type {any} */ cx) => {
      nw.input.replace("\n");
      cx.notify();
    })
    .child(textarea);
};

// "Start in [space] on [checkout] as [type] on [machine]" (desk.css .nw-sentence).
/** @param {{ view: any, ui: Ui }} params */
const sentence = ({ view, ui }) => {
  const { tokens, c } = ui;
  const world = readWorld();
  const choice = readChoice();
  const leadId = /** @type {string | null} */ (readStore("nwLead"));
  const lead = getMember({ world, id: leadId });
  const space = world.spaces.find((s) => s.id === choice.space) ?? null;
  const shown = fitChoice({ choice, lead: lead ? lead.id : null });
  const word = (/** @type {string} */ text) => div().whitespace_nowrap().child(text);
  return h_flex().id("nw-sentence").w_full().flex_wrap().items_center().gap(tokens.space.s3).px(tokens.space.s6).py(tokens.space.s5)
    .border_t(1).border_color(c.hairline).text_size(tokens.type.sm).text_color(c.textMuted)
    .child(word(NEW_WORK_COPY.start))
    .child(picker({ view, ui, key: "space", options: getSpaceOptions({ spaces: world.spaces }), value: shown.space }))
    .child(word(NEW_WORK_COPY.on))
    .child(picker({ view, ui, key: "checkout", options: getCheckoutOptions({ space }), value: shown.checkout }))
    .child(word(NEW_WORK_COPY.as))
    .child(picker({ view, ui, key: "type", options: getTypeOptions({ leadName: lead?.name ?? null }), value: shown.type }))
    .child(word(NEW_WORK_COPY.on))
    .child(picker({ view, ui, key: "machine", options: getMachineOptions({ spaces: world.spaces }), value: shown.machine }));
};

// A Recent chip (desk.css .dlg-f .recent button): mono, fg-muted, surface-hover and fg on hover.
/** @param {{ view: any, ui: Ui, recent: string, index: number }} params */
const recentChip = ({ view, ui, recent, index }) => {
  const { tokens, c } = ui;
  const id = `nw-recent-${index}`;
  const isHover = isHovered({ ui, id });
  return trackHover(div().id(id).relative().flex_none().rounded(tokens.radius.sm).cursor_pointer()
    .child(hoverLayer({ id: `${id}-hover`, ui, isOn: isHover, color: c.hover, radius: tokens.radius.sm }))
    .child(div().relative().px(tokens.space.s2).font_family(ui.mono).whitespace_nowrap().text_color(isHover ? c.text : c.textMuted).child(recent))
    .on_click((/** @type {any} */ _e, /** @type {any} */ cx) => handleRecent({ view, recent, cx })), { ui, id });
};

// A footer button that takes the keyboard on Tab and presses on ↵ or space.
/** @param {{ view: any, el: any, stop: string, onPress: (cx: any) => void }} params */
const focusable = ({ view, el, stop, onPress }) => {
  const handle = stateOf(view)?.handles[stop];
  if (!handle) return el;
  return el.track_focus(handle).on_key_down((/** @type {any} */ e, /** @type {any} */ cx) => {
    if (e.key !== "enter" && e.key !== "space") return;
    cx.stop_propagation();
    onPress(cx);
  });
};

/** @param {{ view: any, ui: Ui }} params */
const footer = ({ view, ui }) => {
  const { tokens, c } = ui;
  const nw = stateOf(view);
  const recent = getShownRecent({ recent: readStore("nwRecent"), isDemo: isDemo() });
  const isFocused = (/** @type {string} */ stop) => Boolean(nw?.handles[stop]?.is_focused());
  return h_flex().id("nw-foot").w_full().items_center().gap(tokens.space.s3).pl(tokens.space.s6).pr(tokens.space.s5).py(tokens.space.s4)
    .border_t(1).border_color(c.hairline)
    .child(h_flex().flex_shrink(1).min_w(0).overflow_hidden().items_center().gap(tokens.space.s4).text_size(tokens.type.xs).text_color(c.textMuted)
      .when(recent.length > 0, (/** @type {any} */ el) => el.child(div().flex_none().child(NEW_WORK_COPY.recent))
        .children(recent.map((r, index) => recentChip({ view, ui, recent: r, index })))))
    .child(div().flex_1())
    .child(focusable({
      view, stop: "cancel", onPress: () => handleCancel({ view }),
      el: button({ id: "nw-cancel", ui, label: NEW_WORK_COPY.cancel, variant: "ghost", kbdText: "esc", isFocused: isFocused("cancel"), onClick: () => handleCancel({ view }) }),
    }))
    .child(focusable({
      view, stop: "start", onPress: (cx) => handleStart({ view, cx }),
      el: button({ id: "nw-start", ui, label: NEW_WORK_COPY.startButton, variant: "primary", kbdText: "↵", isFocused: isFocused("start"), onClick: (cx) => handleStart({ view, cx }) }),
    }));
};

/** @param {{ view: any, ui: Ui }} params */
export const render = ({ view, ui }) => {
  const { tokens, c } = ui;
  const nw = stateOf(view);
  const list = nw && !nw.menu ? readPicker(nw) : null;
  const isIn = nw ? isEntered({ stages: nw.stages, key: STAGE_KEY }) : true;
  const panel = v_flex().id("nw-panel").relative().w(PANEL_W).bg(c.surface).border(1).border_color(c.border).rounded(tokens.radius.lg).shadow_2xl()
    .child(h_flex().id("nw-head").h(tokens.size.headH).w_full().items_center().gap(tokens.space.s4).pl(tokens.space.s6).pr(tokens.space.s5)
      .border_b(1).border_color(c.hairline)
      .child(div().text_size(tokens.type.base).font_weight(600).text_color(c.text).whitespace_nowrap().child(NEW_WORK_COPY.title))
      .child(div().flex_1())
      .child(iconButton({ id: "nw-close", ui, iconName: "x", size: "sm", idleColor: c.textMuted, tooltip: "Close  esc", onClick: () => handleCancel({ view }) })))
    .child(body({ view, ui, list }))
    .child(sentence({ view, ui }))
    .child(footer({ view, ui }))
    .when(list !== null, (/** @type {any} */ el) => el.child(pickList({ view, ui, list: /** @type {any} */ (list) })));
  return div().id("nw-root").size_full().key_context(DIALOG_CONTEXT)
    .on_action("nw-next", (/** @type {any} */ _e, /** @type {any} */ cx) => handleTab({ view, step: 1, cx }))
    .on_action("nw-prev", (/** @type {any} */ _e, /** @type {any} */ cx) => handleTab({ view, step: -1, cx }))
    .child(pop(div().id("nw-pop").relative().w(PANEL_W).child(panel), { isIn, motion: ui.motion }));
};
