// A PR's details dialog, opened with io/githubDetailsDialog.js
// openGithubDetails ({ part: "githubDetails", pr }): its number, repo, title and type, the agent on it,
// every status row, the skill its type runs, and the footer's Open on GitHub and main action. It draws
// live data (io/github.js readGithubDetails) and until then what its row knew; a PR that left the list
// keeps its last rows. With neither: a skeleton, the error with Try again, or that it is gone. The rows
// scroll when the window is small. esc and × close it, tab walks its controls.
import { div } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { props, closeOverlay, checking } from "herdr";
import { getMainButton } from "../model/githubPicker.js";
import { ensureGithubWatch, openGithubUrl, readGithubDetails, readGithubDetailsStatus, refreshGithub, requestGithubSkills, runGithubAction } from "../io/github.js";
import { forgetGithubDetails, askGithubListFocus } from "../io/githubDetailsDialog.js";
import { button, iconButton } from "../ui/kit.js";
import { icon } from "../ui/icons.js";
import { pop, enter, isEntered } from "../ui/motion.js";
import { getEscapeKeys } from "./dialogKeys.js";
import { createSkillPicker, skillPicker } from "./githubSkillPicker.js";

/** @typedef {import("../ui/kit.js").Ui} Ui */
/** @typedef {import("../io/githubDetailsDialog.js").PrRef} PrRef */
/** @typedef {NonNullable<ReturnType<typeof readGithubDetails>>} GithubDetails */
/** @typedef {import("../model/githubDetails.js").GithubDetail} GithubDetail */
/** @typedef {"github" | "main" | "skill" | "close" | "retry"} DetailsStop */
/** @typedef {{ overlay: string | null, pr: PrRef, last: GithubDetails | null, root: any, handles: Record<DetailsStop, any>,
 *   picker: import("./githubSkillPicker.js").SkillPickerState, stages: Record<string, "from" | "to">,
 *   at: DetailsStop | null, isWaiting: boolean }} DetailsState */

const COPY = {
  agent: "Agent", status: "Status", action: "Action for this type", actionNote: "Used for every PR of this type",
  gone: "Not in the list any more. These are its last details.", goneBlank: "Not in the list any more. Its page on GitHub has the rest.",
  failed: "Couldn't load it", retry: "Try again", loading: "Loading the details", open: "Open on GitHub", close: "Close",
};
const DIALOG_CONTEXT = "DeskGhDetails";
const KEYS = [
  { keystroke: "tab", action: "ghd-next", context: DIALOG_CONTEXT },
  { keystroke: "shift-tab", action: "ghd-prev", context: DIALOG_CONTEXT },
  ...getEscapeKeys({ context: DIALOG_CONTEXT, action: "ghd-close" }),
];
const STAGE_KEY = "panel";
// The panel is as tall as its rows up to the box less this room for its shadow; then the rows scroll.
const PANEL_W = 560;
const SHADOW_PAD = 40;
const LABEL_W = 96;
const BAR_H = 8;
// The skeleton's values, px wide.
const BLANK_ROWS = [120, 180, 96, 220, 140, 72];
/** @type {PrRef} */
const NO_PR = { id: "", number: 0, title: "", url: "" };

/** @param {any} view @returns {DetailsState | null} */
const stateOf = (view) => view.githubDetailsUi ?? null;

/** @param {{ view: any, cx: any }} params */
export const init = ({ view, cx }) => {
  if (checking() || view.part !== "githubDetails") return;
  const p = props() ?? {};
  /** @type {DetailsState} */
  const dlg = {
    overlay: typeof p.overlay === "string" ? p.overlay : null, pr: { ...NO_PR, ...p.pr }, last: p.details ?? null, root: cx.focus_handle(),
    handles: { github: cx.focus_handle(), main: cx.focus_handle(), skill: cx.focus_handle(), close: cx.focus_handle(), retry: cx.focus_handle() },
    picker: createSkillPicker({ cx }), stages: {}, at: null, isWaiting: false,
  };
  view.githubDetailsUi = dlg;
  cx.bind_keys(KEYS);
  ensureGithubWatch({ cx });
  requestGithubSkills();
  dlg.handles.main.focus();
  enter({ stages: dlg.stages, key: STAGE_KEY, cx, motion: view.motion });
};

/** @param {{ view: any }} params */
export const close = ({ view }) => forgetGithubDetails(stateOf(view)?.overlay ?? null);

// The list gets the keyboard back, unless the dialog goes to an agent.
/** @param {DetailsState | null} dlg @param {{ isToAgent?: boolean }} [how] */
const closeDialog = (dlg, { isToAgent = false } = {}) => {
  if (!dlg?.overlay) return;
  forgetGithubDetails(dlg.overlay);
  closeOverlay(dlg.overlay);
  if (!isToAgent) askGithubListFocus(dlg.pr.id);
};

// ── Handlers ──

// Closed first, so an agent it goes to keeps the keyboard.
/** @param {{ dlg: DetailsState | null, cx: any }} params */
const handleRun = ({ dlg, cx }) => {
  if (!dlg) return;
  closeDialog(dlg, { isToAgent: dlg.last?.row.action.kind === "agent" });
  runGithubAction({ id: dlg.pr.id, cx });
};

/** @param {{ dlg: DetailsState | null, stops: DetailsStop[], step: number, cx: any }} params */
const handleStep = ({ dlg, stops, step, cx }) => {
  if (!dlg) return;
  const at = stops.findIndex((s) => dlg.handles[s].is_focused());
  dlg.picker.open = null;
  // On none of them, the dialog itself has the keyboard: the first one, or the last.
  const next = at === -1 ? Math.min(step, 0) : at + step;
  dlg.handles[stops[(next + stops.length) % stops.length]].focus();
  cx.notify();
};

// A stop that goes takes the keyboard with it, and tab and esc would do nothing: Try again goes as it
// starts a load. The dialog holds the keyboard while that runs, then the main button, or Try again once
// it failed again. Called in a draw; what gets the keyboard, null when it is fine where it is.
/** @param {{ dlg: DetailsState, stops: DetailsStop[], isLoading: boolean }} params @returns {DetailsStop | "root" | null} */
export const getFocusToKeep = ({ dlg, stops, isLoading }) => {
  const focused = dlg.picker.open ? null : stops.find((s) => dlg.handles[s].is_focused()) ?? null;
  const isLost = !dlg.picker.open && focused === null && dlg.at !== null && !stops.includes(dlg.at);
  if (focused !== null || dlg.picker.open) {
    dlg.at = focused;
    dlg.isWaiting = false;
    return null;
  }
  if (!isLost && !dlg.isWaiting) return null;
  const wasWaiting = dlg.isWaiting;
  dlg.at = null;
  dlg.isWaiting = isLoading;
  if (isLoading) return wasWaiting ? null : "root";
  return stops.includes("retry") ? "retry" : "main";
};

// esc: the open skill menu first, then the dialog.
/** @param {{ dlg: DetailsState | null, cx: any }} params */
const handleEscape = ({ dlg, cx }) => {
  if (!dlg?.picker.open) {
    closeDialog(dlg);
    return;
  }
  dlg.picker.open = null;
  dlg.handles.skill.focus();
  cx.notify();
};

// ── Pieces ──

// ↵ or space on a focused button does what its click does.
/** @param {any} el @param {{ handle: any, onPress: (cx: any) => void }} params */
const withKeys = (el, { handle, onPress }) => (handle
  ? el.track_focus(handle).on_key_down((/** @type {any} */ e, /** @type {any} */ cx) => {
    if (e.key !== "enter" && e.key !== "space") return;
    cx.stop_propagation();
    onPress(cx);
  })
  : el);

/** @param {{ ui: Ui, dlg: DetailsState | null, details: GithubDetails | null, pr: PrRef }} params */
const head = ({ ui, dlg, details, pr }) => {
  const { tokens, c } = ui;
  const small = () => div().text_size(tokens.type.xs).text_color(c.textMuted);
  const x = iconButton({
    id: "ghd-close", ui, iconName: "x", size: "sm", idleColor: c.textMuted, tooltip: `${COPY.close}  esc`, ariaLabel: COPY.close,
    isFocused: Boolean(dlg?.handles.close.is_focused()), onClick: () => closeDialog(dlg),
  });
  return h_flex().flex_none().w_full().items_start().gap(tokens.space.s5).pl(tokens.space.s6).pr(tokens.space.s5).py(tokens.space.s5).border_b(1).border_color(c.hairline)
    .child(div().flex_none().h(tokens.size.ctlHSm).flex().items_center()
      .child(icon({ name: details?.row.icon ?? "pr", size: tokens.size.iconLg, color: /** @type {Record<string, any>} */ (c)[details?.row.tone ?? ""] ?? c.textSubtle })))
    .child(v_flex().flex_1().min_w(0).gap(tokens.space.s1)
      .child(small().font_family(ui.mono).child(details ? `#${pr.number} · ${details.repo}` : `#${pr.number}`))
      .child(div().w_full().text_size(tokens.type.md).font_weight(600).text_color(c.text).child(pr.title))
      .child(small().child(details?.typeLabel ?? "")))
    .child(withKeys(x, { handle: dlg?.handles.close, onPress: () => closeDialog(dlg) }));
};

// A label and its value; a long value wraps.
/** @param {{ ui: Ui, detail: GithubDetail }} params */
const detailRow = ({ ui, detail }) => {
  const { tokens, c } = ui;
  const color = (/** @type {string | null} */ tone) => /** @type {Record<string, any>} */ (c)[tone ?? ""] ?? c.text;
  const value = detail.parts.length === 1
    ? div().flex_1().min_w(0).text_color(color(detail.parts[0].tone)).child(detail.parts[0].text)
    : h_flex().flex_1().min_w(0).flex_wrap().gap(tokens.space.s3).children(detail.parts.map((p) => div().text_color(color(p.tone)).child(p.text)));
  return h_flex().flex_none().w_full().items_start().py(tokens.space.s2).text_size(tokens.type.sm)
    .child(div().flex_none().w(LABEL_W).text_color(c.textMuted).child(detail.label))
    .child(value.when(detail.isMono, (/** @type {any} */ b) => b.font_family(ui.mono)));
};

/** @param {{ ui: Ui, title: string, details: GithubDetail[] }} params */
const section = ({ ui, title, details }) => v_flex().flex_none().w_full()
  .child(div().pb(ui.tokens.space.s1).text_size(ui.tokens.type.sm).font_weight(600).text_color(ui.c.text).child(title))
  .children(details.map((detail) => detailRow({ ui, detail })));

/** @param {{ ui: Ui, details: GithubDetails, isGone: boolean, failure: any }} params */
const body = ({ ui, details, isGone, failure }) => {
  const { tokens, c } = ui;
  const hasAgent = details.row.agent !== null;
  return v_flex().id("ghd-body").w_full().flex_shrink(1).min_h(0).overflow_y_scroll().gap(tokens.space.s5).px(tokens.space.s6).py(tokens.space.s5)
    .when(isGone, (/** @type {any} */ el) => el.child(div().flex_none().text_size(tokens.type.sm).text_color(c.needsText).child(COPY.gone)))
    .when(failure !== null, (/** @type {any} */ el) => el.child(failure))
    .when(hasAgent, (/** @type {any} */ el) => el.child(section({ ui, title: COPY.agent, details: details.agent })))
    // The PR's worktree is there without an agent too.
    .child(section({ ui, title: COPY.status, details: hasAgent ? details.status : [...details.status, ...details.agent] }));
};

// What went wrong, in gh's words, and Try again.
/** @param {{ ui: Ui, dlg: DetailsState | null, message: string }} params */
const failureLine = ({ ui, dlg, message }) => {
  const { tokens, c } = ui;
  return h_flex().flex_none().w_full().items_center().gap(tokens.space.s4).text_size(tokens.type.sm).text_color(c.blockedText)
    .child(div().flex_1().min_w(0).child(message ? `${COPY.failed}: ${message}` : COPY.failed))
    .child(withKeys(button({ id: "ghd-retry", ui, label: COPY.retry, variant: "ghost", isFocused: Boolean(dlg?.handles.retry.is_focused()), onClick: refreshGithub }), { handle: dlg?.handles.retry, onPress: refreshGithub }));
};

// Nothing known of the PR but its title: the shape of the rows to come, or why there are none.
/** @param {{ ui: Ui, status: string, failure: any }} params */
const blankBody = ({ ui, status, failure }) => {
  const { tokens, c } = ui;
  const bar = (/** @type {number} */ width) => div().flex_none().w(width).h(BAR_H).rounded(BAR_H / 2).bg(c.selected);
  const el = v_flex().id("ghd-blank").flex_none().w_full().px(tokens.space.s6).py(tokens.space.s5);
  if (failure) return el.child(failure);
  if (status === "gone") return el.child(div().text_size(tokens.type.sm).text_color(c.textMuted).child(COPY.goneBlank));
  return el.accessibility_label(COPY.loading).children(BLANK_ROWS.map((width) => h_flex().w_full().h(tokens.size.rowH).items_center().child(div().flex_none().w(LABEL_W).child(bar(LABEL_W / 2))).child(bar(width))));
};

/** @param {{ ui: Ui, dlg: DetailsState | null, details: GithubDetails }} params */
const typeAction = ({ ui, dlg, details }) => {
  const { tokens, c } = ui;
  return h_flex().flex_none().w_full().items_center().gap(tokens.space.s5).px(tokens.space.s6).py(tokens.space.s5).border_t(1).border_color(c.hairline)
    .child(v_flex().flex_1().min_w(0)
      .child(div().text_size(tokens.type.sm).text_color(c.text).child(COPY.action))
      .child(div().text_size(tokens.type.xs).text_color(c.textMuted).child(COPY.actionNote)))
    .child(skillPicker({ id: "ghd-skill", ui, picker: dlg?.picker ?? null, handle: dlg?.handles.skill, typeId: details.row.typeId, choice: details.choice, options: details.options }));
};

// The list may come from an older build whose PRs lack a field: then the row's own data stays.
/** @param {string} id */
const readLive = (id) => {
  try {
    return readGithubDetails(id);
  } catch (error) {
    console.log(`gh44-desk: details of ${id} not read: ${error}`);
    return null;
  }
};

/** @param {{ view: any, ui: Ui }} params */
export const render = ({ view, ui }) => {
  const { tokens, c } = ui;
  const dlg = stateOf(view);
  const live = dlg ? readLive(dlg.pr.id) : null;
  const { status, message } = dlg && !live ? readGithubDetailsStatus(dlg.pr.id) : { status: live ? "ready" : "loading", message: "" };
  const failure = status === "error" ? failureLine({ ui, dlg, message }) : null;
  if (dlg && live) dlg.last = live;
  const details = live ?? dlg?.last ?? null;
  const pr = details?.row ?? dlg?.pr ?? NO_PR;
  // Not in reach right now: the button waits, it does not go.
  const action = details && status !== "gone" ? getMainButton(details.row.action) : null;
  const main = action && { ...action, isDisabled: action.isDisabled || !live };
  const openPage = (/** @type {any} */ cx) => openGithubUrl({ url: pr.url, cx });
  // Alone in the footer, Open on GitHub is the main button.
  const githubStop = main ? "github" : "main";
  /** @type {DetailsStop[]} */
  const stops = ["main", "close", ...(failure ? /** @type {const} */ (["retry"]) : []), ...(details ? /** @type {const} */ (["skill"]) : []), ...(main ? /** @type {const} */ (["github"]) : [])];
  const kept = dlg ? getFocusToKeep({ dlg, stops, isLoading: status === "loading" }) : null;
  // After this draw, once the stop is there.
  if (kept) {
    view.asyncCx.timer.after(0, (/** @type {any} */ cx) => {
      (kept === "root" ? dlg?.root : dlg?.handles[kept])?.focus();
      cx.notify();
    });
  }
  const isFocused = (/** @type {DetailsStop} */ stop) => Boolean(dlg?.handles[stop].is_focused());
  const run = (/** @type {any} */ cx) => {
    if (!main?.isDisabled) handleRun({ dlg, cx });
  };
  // Its label lines up with the rows above: the ghost look has no edge of its own.
  const footer = h_flex().flex_none().w_full().items_center().justify_between().px(tokens.space.s6).py(tokens.space.s5).border_t(1).border_color(c.hairline)
    .child(withKeys(button({ id: "ghd-github", ui, label: COPY.open, iconName: "external", variant: "ghost", isFocused: isFocused(githubStop), onClick: openPage }).ml(-tokens.space.s5), {
      handle: dlg?.handles[githubStop], onPress: openPage,
    }))
    .when(main !== null, (/** @type {any} */ el) => el.child(withKeys(button({
      id: "ghd-main", ui, label: main?.label ?? "", iconName: main?.iconName ?? null, variant: "primary", isDisabled: main?.isDisabled, isFocused: isFocused("main"),
      tooltip: details?.row.action.tip ?? null, onClick: run,
    }), { handle: dlg?.handles.main, onPress: run })));
  const panel = v_flex().id("ghd-panel").relative().w_full().max_h_full().bg(c.surface).border(1).border_color(c.border).rounded(tokens.radius.lg).shadow_2xl().overflow_hidden()
    .role("dialog").accessibility_label(pr.title)
    .child(head({ ui, dlg, details, pr }))
    .when(details !== null, (/** @type {any} */ el) => {
      const shown = /** @type {GithubDetails} */ (details);
      return el.child(body({ ui, details: shown, isGone: status === "gone", failure })).child(typeAction({ ui, dlg, details: shown }));
    })
    .when(details === null, (/** @type {any} */ el) => el.child(blankBody({ ui, status, failure })))
    .child(footer);
  const isIn = dlg ? isEntered({ stages: dlg.stages, key: STAGE_KEY }) : true;
  return div().id("ghd-root").size_full().py(SHADOW_PAD).flex().items_center().justify_center().key_context(DIALOG_CONTEXT)
    .when(dlg !== null, (/** @type {any} */ el) => el.track_focus(dlg?.root))
    .on_action("ghd-next", (/** @type {any} */ _e, /** @type {any} */ cx) => handleStep({ dlg, stops, step: 1, cx }))
    .on_action("ghd-prev", (/** @type {any} */ _e, /** @type {any} */ cx) => handleStep({ dlg, stops, step: -1, cx }))
    .on_action("ghd-close", (/** @type {any} */ _e, /** @type {any} */ cx) => handleEscape({ dlg, cx }))
    .child(pop(v_flex().id("ghd-pop").relative().w(PANEL_W).max_h_full().child(panel), { isIn, motion: ui.motion }));
};
