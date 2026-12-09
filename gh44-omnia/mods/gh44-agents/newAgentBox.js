// The New agent box (props().newAgent) and its repo and agent type menus: the task with its / @ #
// picker and tokens, the + menu, the destination line and Recent. Mixed into the Agents view (main.js).

import { div, svg } from "gpui-kit";
import { v_flex, h_flex, InputState, Input, TextareaState, Textarea, ScrollHandle, Scrollbar, Popup } from "gpui-base";
import {
  agents, panes, focused, spaces, run, hc, notify, theme, shared, setShared, openOverlay, closeOverlay, props, exec, appHome, home, readTextFile, writeTextFile,
  pickFiles, pickFolder,
} from "herdr";
import { getLeadPrompt, LEAD_BRIEF_FILE } from "./leads.js";
import {
  getStartPlan, getQuickName, readSpaceRepo, getDefaultRepo, getWorkLinkReason, getSuggestedBranch, getCheckoutOptions, getDefaultCheckout, keepCheckout, getChildArgs,
  getLeadMenu, readWorktreeList, readWorktreeValue, LEAD_CHECKOUT, MAIN_CHECKOUT, NEW_WORKTREE, NEW_AGENT_BEAT_MS, getOpensLabel, getRepoMenu, getRepoFolder, getSeedRecent,
  getRecentStartKey, shortenHome, readNewAgentSettings, AUTO_REPO, DEFAULT_NAME, AGENT_TYPE, getPrRepo, getPrRepoSwitch, getPopupAt, getMenuStep, getTabStep, getMenuHeight,
  isWebUrl,
} from "./newAgent.js";
import { LIST_SKILLS, readSkills, getCaretLine } from "./skills.js";
import { getImageHandover } from "./handover.js";
import {
  getTriggerQuery, getTriggerMatches, readRepoPathSteps, getPathMatches, readLinkList, readLinkView, toToken, getTokenKind, findPastedGithubLink, getNextImageNumber,
  getShownText, shouldLoadList,
} from "./triggers.js";
import { SHARED_KEYS } from "./stores.js";
import {
  MONO_FONT, LEAD_CROWN, OPEN_WORK, NO_RING, icon, chromeIcon, stop, toPartBox, zoom, crownColor, isLocal, machineName, request, readModel,
} from "./common.js";
import { NEW_AGENT_BOX } from "./menuBoxes.js";
import { NEW_AGENT_SETTINGS_STORE, getNewAgentFile, changeNewAgentFile } from "./newAgentFile.js";
import { IMAGE_FOLDER_PREFIX, removeImageFolder } from "./imageFolder.js";
import { repoNameOf } from "./rowNames.js";

/** @typedef {import("./common.js").NewAgentPlace} NewAgentPlace */
/** @typedef {import("./imageFolder.js").ImageDelivery} ImageDelivery */

// The New agent box's agent icons.
const SUB_AGENT_ICON = 16;
// How often an open New agent box checks whether another opener asked it to take the keyboard, or a
// picker closed from the keyboard (ms).
const FOCUS_POLL_MS = 150;
// The repo menu (a search, then a list that scrolls): its width and its most height; below that it fits its rows.
const REPO_MENU_BOX = { width: 280, height: 380 };
// Recent repos the box shows (newAgent.js keeps RECENT_MAX).
const RECENT_SHOWN = 4;
// The task's height in px: dragged by its bottom edge, between min and max.
const TASK_HEIGHT = { initial: 190, min: 56, max: 300 };
const TASK_GRIP_PX = 8;
// The New agent box's menus hand their pick back in shared(store) = { value, box }: the repo and the
// agent type from this mod's own menus, the checkout from the Omnia panel's select menu (gh44-omnia's
// props().menu popup). box is the box's id: a box takes only its own menus' picks.
const REPO_PICK_STORE = "omnia.agents.new.repo";
// The agent type: on its own, as a lead, or a lead's address (the new agent starts as its child).
const LEAD_PICK_STORE = "omnia.agents.new.lead";
const CHECKOUT_PICK_STORE = "omnia.agents.new.checkout";
// The machine it starts on (MACHINE_HERE: this computer) and, on another machine, its open space
// the agent opens a tab in (MACHINE_NEW_SPACE: a new space there).
const MACHINE_PICK_STORE = "omnia.agents.new.machine";
const MACHINE_SPACE_PICK_STORE = "omnia.agents.new.machineSpace";
const MACHINE_HERE = "machine:here";
const MACHINE_NEW_SPACE = "space:new";
// An Omnia row's box opens with where "worktree" when its ticket gets a new worktree.
const WORKTREE_WHERE = "worktree";
// The Omnia menu's sizes (gh44-omnia/menu-view.js): its width, a row, its padding and search box, its cap.
// A titled group adds its title's row; an untitled one, in a menu of several, a line.
const PICK_MENU = { width: 240, row: 30, padding: 12, search: 38, max: 420, gap: 5, title: 24, line: 7 };
// The agent type menu, a small agents list: its width, a row, the "Under a lead" header, the line
// under the types, the search box and padding, its cap.
// A crowned row (Lead, a lead) is taller, its icon lower, so the crown clears the row above.
// Heights as drawn (getMenuHeight adds the frame, padding and search): a row, a crowned row, the
// picked lead's preview, the line, the header with its top margin, the no-lead note, the list's gap.
const TYPE_MENU = { width: 300, row: 30, crownRow: 34, crownPad: 6, preview: 26, header: 28, line: 9, note: 24, rowGap: 1, max: 440 };
// The repo menu: its rows and folder headers (with their top margin), as drawn.
const REPO_MENU = { row: 28, header: 28 };
// The agent icon in the type part of the destination line.
const TYPE_CHIP_ICON = 13;
// The widest a lead's name gets in the type chip, so the destination stays on one line; its tip has it whole.
const LEAD_NAME_MAX = 170;
// How long omnia-work --list-repos gets (ms).
const LIST_REPOS_MS = 10_000;
// The / @ # picker: matches listed at most (the list scrolls), and the rows it shows at once.
const TRIGGER_SUGGESTIONS = 100;
const TRIGGER_ROWS = 6;
// The widest a skill's /name gets before its description.
const SKILL_NAME_MAX = 200;
const TRIGGER_ROW_PX = 24;
// The task's text metrics, to put the picker under the cursor's line: its line height and an
// average character width (px), and its padding. Herdr doesn't report where the cursor is.
const TASK_LINE_PX = 18;
const TASK_CHAR_PX = 6.9;
const TASK_PAD = { x: 8, y: 5 };
// The bar under the task's text: + (Add context), / (Skills) and the start hint.
const TASK_BAR_PX = 26;
// A token in the task: its pill's height, icon and state dot (px).
const TOKEN_PX = 18;
const TOKEN_ICON = 11;
const TOKEN_DOT = 5;
/** @type {Record<import("./triggers.js").TokenKind, string>} */
const TOKEN_ICONS = { skill: "skill", file: "file", folder: "folder", pr: "pr", issue: "issue", number: "hash", docs: "book", note: "note", image: "image" };
// Kinds whose label is a path or a #number: drawn in the mono font.
const MONO_TOKENS = ["file", "folder", "pr", "issue", "number"];
// The @ list (git ls-files) and the # list (gh, at most LINK_LIMIT of each), read once per repo per
// box; a PR's or issue's state for its token's dot (ms).
const PATHS_MS = 10_000;
// The most the @ index takes to build after git answers, in slices (ms): a stuck load reloads after it.
const PATHS_PARSE_MS = 10_000;
const LINKS_MS = 15_000;
const LINK_LIMIT = "30";
const LINK_FIELDS = "number,title,state,url";
// A pasted image (paste_other): the clipboard written as a PNG to a temporary file, printed as
// base64 and the file deleted at once; nothing and a failure when the clipboard holds no image.
// Exit IMAGE_TOO_LARGE, printing nothing, when the PNG is over $1 bytes.
const READ_CLIPBOARD_IMAGE = 'f=$(mktemp -t omnia-image) || exit 1; '
  + "osascript -e 'on run argv' -e 'set f to open for access POSIX file (item 1 of argv) with write permission' "
  + "-e 'write (the clipboard as «class PNGf») to f' -e 'close access f' -e 'end run' \"$f\" >/dev/null 2>&1 "
  + '&& [ -s "$f" ] && { if [ "$(stat -f %z "$f")" -gt "$1" ]; then rm -f "$f"; exit 3; fi; base64 -i "$f"; }; code=$?; rm -f "$f"; exit $code';
const IMAGE_TOO_LARGE = 3;
// Its exit when the clipboard holds no image (osascript can't write it as a PNG).
const NO_CLIPBOARD_IMAGE = 1;
// The largest PNG a paste takes: its base64 (4 bytes per 3) has to fit exec's 8 MiB of output.
const IMAGE_MAX_BYTES = Math.floor(((8 * 1024 * 1024) / 4) * 3) - 1024;
const READ_IMAGE_MS = 10_000;
// Decodes a pasted image: $1 the base64 file, deleted, $2 the PNG (see IMAGE_FOLDER_PREFIX).
const DECODE_IMAGE = 'base64 -D -i "$1" -o "$2" && chmod 600 "$2"; code=$?; rm -f "$1"; exit $code';
// Which dropped paths are folders: one line each, d or f, in order.
const CLASSIFY_PATHS = 'for p in "$@"; do if [ -d "$p" ]; then echo d; else echo f; fi; done';
// While the picker shows, these keys work the list instead of the first task: bound to a context
// inside the textarea's own, so they win over its arrows, Enter, Tab and Escape.
const TRIGGER_PICK_CONTEXT = "TriggerPick";
const TRIGGER_KEYS = [
  { keystroke: "up", action: "trigger-prev" },
  { keystroke: "down", action: "trigger-next" },
  { keystroke: "enter", action: "trigger-pick" },
  { keystroke: "tab", action: "trigger-pick" },
  { keystroke: "escape", action: "trigger-dismiss" },
].map((k) => ({ ...k, context: `${TRIGGER_PICK_CONTEXT} > Input` }));
// The + menu's search and docs link field: ↑↓ move, ↵ picks (or adds the link), Esc goes back to
// the task. Its Instructions field: ↵ adds the note, ⇧↵ a new line, Esc back to the task.
const PLUS_CONTEXT = "PlusMenu";
const PLUS_KEYS = [
  { keystroke: "up", action: "plus-prev" },
  { keystroke: "down", action: "plus-next" },
  { keystroke: "enter", action: "plus-enter" },
  { keystroke: "escape", action: "plus-close" },
].map((k) => ({ ...k, context: `${PLUS_CONTEXT} > Input` }));
const PLUS_NOTE_CONTEXT = "PlusNote";
const PLUS_NOTE_KEYS = [
  { keystroke: "enter", action: "plus-enter" },
  { keystroke: "shift-enter", action: "plus-newline" },
  { keystroke: "escape", action: "plus-close" },
].map((k) => ({ ...k, context: `${PLUS_NOTE_CONTEXT} > Input` }));
const PLUS_MENU = { width: 280, row: 28, noteHeight: 64 };
// In the task, without suggestions: Enter starts, ⇧↵ adds a line (⌘↵ still starts, via submit).
const TASK_CONTEXT = "NewAgentTask";
const TASK_KEYS = [
  { keystroke: "enter", action: "task-start" },
  { keystroke: "shift-enter", action: "task-newline" },
].map((k) => ({ ...k, context: `${TASK_CONTEXT} > Input` }));
// The box's Tab order (boxStops): Tab and ⇧Tab walk it, in the task too (where Tab would insert a
// tab), except while the / @ # picker shows: there Tab picks.
const BOX_CONTEXT = "NewAgentBox";
const BOX_KEYS = [
  { keystroke: "tab", action: "box-next", context: BOX_CONTEXT },
  { keystroke: "shift-tab", action: "box-prev", context: BOX_CONTEXT },
  { keystroke: "tab", action: "box-next", context: `${TASK_CONTEXT} > Input` },
  { keystroke: "shift-tab", action: "box-prev", context: `${TASK_CONTEXT} > Input` },
];
// The box's attach keys: ⌘K the + menu, ⌘O files, ⇧⌘O a folder, ⌘I an issue or PR. Bound to the
// box and its task only (none of them is taken in Herdr's keymap).
const ATTACH_KEYS = [
  { keystroke: "cmd-k", action: "attach-menu" },
  { keystroke: "cmd-o", action: "attach-files" },
  { keystroke: "cmd-shift-o", action: "attach-folder" },
  { keystroke: "cmd-i", action: "attach-link" },
].flatMap((k) => [BOX_CONTEXT, `${TASK_CONTEXT} > Input`, `${TRIGGER_PICK_CONTEXT} > Input`].map((context) => ({ ...k, context })));
// A picker's search field: ↑↓ move the highlight, ↵ picks, Esc closes; typing still searches.
const PICK_KEYS = [
  { keystroke: "up", action: "pick-prev" },
  { keystroke: "down", action: "pick-next" },
  { keystroke: "enter", action: "pick-enter" },
  { keystroke: "escape", action: "pick-close" },
].map((k) => ({ ...k, context: `${SHARED_KEYS.pickContext} > Input` }));
// Keys on a focused chip that open its picker.
const CHIP_OPEN_KEYS = ["enter", "space", "down"];
// A checkout's icon, the same on the destination line and in its picker: a branch for the lead's
// and the main checkout, a fork for a worktree, with a plus for a new one.
/** @param {string} value */
const checkoutIcon = (value) => {
  if (value === NEW_WORKTREE) return icon("worktree-new");
  return value === LEAD_CHECKOUT || value === MAIN_CHECKOUT ? chromeIcon("git-branch") : icon("worktree");
};

// A space's folder: a pane's cwd in it, else the folder it was opened on; "" when it has neither.
/** @param {string | null} space @returns {string} */
function spaceFolder(space) {
  const s = space ? spaces().find((x) => x.id === space) : null;
  const tabs = new Set((s?.tabs ?? []).map((c) => c.id));
  return (s && (panes().find((p) => tabs.has(p.tab) && p.cwd)?.cwd || s.folder)) || "";
}

// This computer's spaces' repos (the omnia spaces list's store); a worktree space has a parent.
/** @returns {import("./newAgent.js").SpaceRepo[]} */
function readSpaceRepos() {
  const repos = /** @type {Record<string, unknown>} */ (shared(SHARED_KEYS.spaceRepos) ?? {});
  const parents = /** @type {Record<string, string>} */ (shared(SHARED_KEYS.spaceParents) ?? {});
  return spaces().filter((s) => !s.machine).flatMap((s) => {
    const known = readSpaceRepo(repos[s.id]);
    return known ? [{ space: s.id, ...known, isWorktree: s.id in parents }] : [];
  });
}

// The repos in the repos folder, as paths relative to it (omnia-work --list-repos, in a login shell
// for its PATH); [] when it can't list them.
/** @returns {Promise<string[]>} */
async function loadRepos() {
  try {
    const r = await exec("zsh", ["-lc", `${OPEN_WORK} --list-repos`], { timeout: LIST_REPOS_MS });
    return r.code === 0 ? r.stdout.split("\n").map((line) => line.trim()).filter(Boolean) : [];
  } catch {
    return [];
  }
}

// The skills a new agent can run: ~/.claude's and its space's repo's, on its machine; [] when they can't be listed.
/** @param {{ space: string | null, machine: string | null | undefined }} params @returns {Promise<import("./skills.js").Skill[]>} */
async function loadSkills({ space, machine }) {
  const s = space ? spaces().find((x) => x.id === space) : null;
  const folder = spaceFolder(space);
  const on = machine ?? s?.machine ?? null;
  try {
    const r = await exec("sh", ["-c", LIST_SKILLS, folder], on ? { on } : undefined);
    return r.code === 0 ? readSkills(r.stdout) : [];
  } catch {
    return [];
  }
}

/** @typedef {{ status: "loading", since: number } | { status: "error" } | { status: "success", items: import("./triggers.js").TriggerItem[] }} TriggerList */
/** @typedef {{ status: "loading", since: number } | { status: "error" } | { status: "success", index: import("./triggers.js").PathIndex }} PathList */

// The @ picker's index: a repo's files (git ls-files) and their folders, read a chunk per slice
// (readRepoPathSteps): Herdr stops a slice that runs long, and a big repo has tens of thousands.
/** @param {{ root: string, cx: import("gpui-kit").AsyncContext }} params @returns {Promise<PathList>} */
async function loadRepoPaths({ root, cx }) {
  const r = await exec("git", ["ls-files"], { cwd: root, timeout: PATHS_MS }).catch(() => null);
  if (r?.code !== 0) return { status: "error" };
  const steps = readRepoPathSteps(r.stdout);
  for (;;) {
    const step = steps.next();
    if (step.done) return { status: "success", index: step.value };
    await cx.sleep(0);
  }
}

// The # picker's rows: a repo's open PRs and issues (gh); an error only when gh lists neither.
/** @param {string} root @returns {Promise<TriggerList>} */
async function loadRepoLinks(root) {
  /** @param {"pr" | "issue"} kind */
  const list = (kind) => exec("gh", [kind, "list", "--limit", LINK_LIMIT, "--json", LINK_FIELDS], { cwd: root, timeout: LINKS_MS }).catch(() => null);
  const [prs, issues] = await Promise.all([list("pr"), list("issue")]);
  if (prs?.code !== 0 && issues?.code !== 0) return { status: "error" };
  return { status: "success", items: readLinkList({ prs: prs?.code === 0 ? prs.stdout : "", issues: issues?.code === 0 ? issues.stdout : "" }) };
}

// The New agent settings as last read or written; empty until the file is read.
/** @returns {import("./newAgent.js").NewAgentSettings} */
const getNewAgentSettings = () => /** @type {any} */ (shared(NEW_AGENT_SETTINGS_STORE)) ?? readNewAgentSettings(null);

// Reads hub/new-agent.json; with no recent list yet, seeds one from the open spaces' repos.
/** @returns {Promise<import("./newAgent.js").NewAgentSettings>} */
async function loadNewAgentSettings() {
  const settings = readNewAgentSettings(await readTextFile(getNewAgentFile()).catch(() => null));
  setShared(NEW_AGENT_SETTINGS_STORE, settings);
  if (settings.hasRecent) return settings;
  const repos = getSeedRecent({ spaceRepos: readSpaceRepos(), agents: agents() });
  if (repos.length === 0) return settings;
  await changeNewAgentFile({ kind: "seedRecent", repos });
  return getNewAgentSettings();
}

export class NewAgentBoxMethods {
  // A box's header: an optional mark, its title and a close button (Esc closes it too).
  /** @param {any} t @param {{ title: string, mark?: any }} params */
  boxHeader(t, { title, mark = null }) {
    return h_flex().flex_none().gap(8).items_center()
      .when(Boolean(mark), (el) => el.child(mark))
      .child(div().flex_1().min_w(0).truncate().text_size(13.5).font_semibold().text_color(t.foreground).child(title))
      .child(div().id("box-close").role("button").accessibility_label("Close").tooltip("Close").size(24).flex_none().flex()
        .items_center().justify_center().rounded(6).text_color(t.dim).cursor_pointer()
        .hover((s) => s.bg(t.hover).text_color(t.foreground))
        .on_mouse_down("left", stop)
        .on_click(() => closeOverlay(props().overlay))
        .child(svg(icon("x")).size(14)));
  }

  // A small box's footer: a hint, Cancel and the main button (off until it can run).
  // stops: Cancel's and the main button's focus handles, for a box with a Tab order (↵ or Space press them).
  /** @param {any} t @param {{ hint: string, label: string, isReady?: boolean, onSave: () => void, stops?: { cancel: import("gpui-kit").FocusHandle, start: import("gpui-kit").FocusHandle } | null }} params */
  boxFooter(t, { hint, label, isReady = true, onSave, stops = null }) {
    const handleCancel = () => closeOverlay(props().overlay);
    /** @param {any} el @param {import("gpui-kit").FocusHandle | undefined} handle @param {() => void} onPress */
    const stopOf = (el, handle, onPress) => (handle
      ? el.track_focus(handle).border(1).border_color(handle.is_focused() ? t.accent : NO_RING)
        .on_key_down((e, cx) => { if (e.key === "enter" || e.key === "space") { cx.stop_propagation(); onPress(); } })
      : el);
    return h_flex().mt(2).gap(6).items_center()
      .child(div().flex_1().min_w(0).truncate().text_size(10.5).text_color(t.dim).child(hint))
      .child(stopOf(div().id("box-cancel").h(24).px(9).flex().items_center().rounded(6).text_size(12).text_color(t.dim)
        .cursor_pointer().hover((s) => s.text_color(t.foreground)).on_click(handleCancel).child("Cancel"), stops?.cancel, handleCancel))
      .child(stopOf(div().id("box-save").h(24).px(10).flex().items_center().rounded(6).text_size(12).font_medium()
        .bg(t.solid).text_color(t.solid_foreground).opacity(isReady ? 1 : 0.5)
        .when(isReady, (el) => el.cursor_pointer().hover((s) => s.opacity(0.88)).on_click(() => onSave()))
        .child(label), stops?.start, () => { if (isReady) onSave(); }));
  }

  field(t, { label, hint, input, isFocused = true }) {
    return v_flex().gap(4)
      .child(h_flex().justify_between().text_size(10.5).text_color(t.dim).child(label).child(hint))
      .child(h_flex().h(26).px(8).items_center().rounded(6).border(1).border_color(isFocused ? t.accent : t.border).bg(t.background).on_mouse_down("left", stop)
        .child(Input.new(input).flex_1().text_size(12.5).text_color(t.foreground)));
  }

  // The first task: a textarea whose attachments are inline tokens (tokenPill). A typed / @ or #
  // opens its picker in a list that floats under the cursor's line, over the box, so nothing below
  // moves. ↑↓ or the pointer move the one highlight, ↵ or Tab picks, Esc hides it; a click picks too.
  // Under the text, the bar: + (Add context), / (Skills) and the start hint. Files dropped on it
  // become tokens.
  /** @param {Record<string, `#${string}`>} t The theme colors. */
  taskField(t) {
    const { query, matches, footer } = this.triggerSuggestions();
    const isFocused = Boolean(this.isTaskFocused);
    const isOpen = query !== null && (matches.length > 0 || query.trigger !== "/");
    const picked = Math.min(this.triggerIndex, matches.length - 1);
    /** @param {number} step @param {import("gpui-kit").Context} cx */
    const move = (step, cx) => {
      if (matches.length === 0) return;
      this.triggerIndex = (picked + step + matches.length) % matches.length;
      this.triggerScroll.scroll_to_item(this.triggerIndex);
      cx.notify();
    };
    return v_flex().gap(4).min_h(0).flex_shrink(1)
      .child(div().text_size(10.5).text_color(t.dim).child("Task"))
      .child(this.rememberPart(v_flex().id("task-box"), "task-box").relative().h(this.taskHeight).min_h(TASK_HEIGHT.min).flex_shrink(1).px(TASK_PAD.x).pt(TASK_PAD.y).rounded(6).border(1)
        .border_color(isFocused ? t.accent : t.border).bg(t.background).on_mouse_down("left", stop)
        .on_size_change((size) => { this.taskWidth = size.width / zoom() - TASK_PAD.x * 2; })
        .on_drop((/** @type {{ paths: string[] }} */ { paths }, cx) => this.handleTaskDrop({ paths, cx }))
        .when(!isOpen, (el) => el.key_context(TASK_CONTEXT)
          .on_action("task-start", () => this.handleNewAgent())
          .on_action("task-newline", (_e, cx) => { this.taskInput.replace("\n"); cx.notify(); }))
        .when(isOpen, (el) => el.key_context(TRIGGER_PICK_CONTEXT)
          .on_action("trigger-prev", (_e, cx) => move(-1, cx))
          .on_action("trigger-next", (_e, cx) => move(1, cx))
          .on_action("trigger-pick", (_e, cx) => { if (matches[picked]) this.handlePickTrigger(matches[picked]); cx.notify(); })
          .on_action("trigger-dismiss", (_e, cx) => { this.dismissedQuery = this.queryKey(); cx.notify(); }))
        .child(Textarea.new(this.taskInput).w_full().flex_1().min_h(0).text_size(12.5).text_color(t.foreground)
          .token((ctx) => this.tokenPill(t, ctx))
          .on_token_hover((e, cx) => { this.hoveredToken = e.hovered ? { span: { range: e.range, token: e.token }, bounds: e.bounds } : null; cx.notify(); })
          .on_token_click((e, cx) => this.handleTokenClick({ token: e.token, cx })))
        .child(this.taskBar(t))
        .child(this.taskGrip(t))
        .when(isOpen, (el) => el.child(this.triggerPopup(t, { trigger: query?.trigger ?? "/", matches, picked, footer })))
        .when(Boolean(this.hoveredToken), (el) => el.child(this.tokenTip(t))));
  }

  // A token in the task: a pill with its kind's icon and its label; a PR or issue adds its state's
  // dot once it loads (open, merged, closed: the Omnia rows' colors). Selected: an accent ring.
  /** @param {Record<string, `#${string}`>} t @param {import("gpui-base").InlineTokenContext} ctx */
  tokenPill(t, { token, selected, line_height }) {
    const kind = getTokenKind(token);
    const state = kind === "pr" || kind === "issue" ? this.linkViews.get(token.text)?.state ?? null : null;
    const dot = state === "open" ? t.done : state === "merged" ? t.ansi5 : state === "closed" ? t.dim : null;
    return h_flex().h(Math.min(TOKEN_PX, line_height)).px(5).gap(4).items_center().rounded(4).bg(t.raised)
      .border(1).border_color(selected ? t.accent : NO_RING)
      .when(Boolean(kind), (el) => el.child(svg(icon(TOKEN_ICONS[kind ?? "file"])).size(TOKEN_ICON).flex_none().text_color(t.dim)))
      .child(div().text_size(11.5).when(MONO_TOKENS.includes(kind ?? ""), (el) => el.font_family(MONO_FONT)).text_color(t.foreground).child(token.label ?? token.text))
      .when(Boolean(dot), (el) => el.child(div().size(TOKEN_DOT).flex_none().rounded(3).bg(dot ?? t.dim)));
  }

  // What a hovered token's tooltip says: a file's full path, a PR's or issue's title, state and CI,
  // a link's URL, a note's words, a skill's description.
  /** @param {import("gpui-base").InlineToken} token */
  tokenTipText(token) {
    const kind = getTokenKind(token);
    switch (kind) {
      case "file":
      case "folder": return this.tokenPath(token);
      case "image": return "Pasted image";
      case "pr":
      case "issue": {
        const view = this.linkViews.get(token.text);
        if (!view) return token.text;
        return [view.title, view.state, view.checks ? `CI ${view.checks}` : null].filter(Boolean).join(" · ");
      }
      case "skill": return this.skills.find((x) => `/${x.name}` === token.text)?.description || token.text;
      case "note": return token.text.trim();
      case "number":
      case "docs":
      case null: return token.text;
      default: {
        /** @type {never} */
        const unknownKind = kind;
        return unknownKind;
      }
    }
  }

  // The hovered token's tooltip, under it (its bounds are window px, as the task box's).
  /** @param {Record<string, `#${string}`>} t */
  tokenTip(t) {
    const hovered = this.hoveredToken;
    const box = this.partBoxes["task-box"];
    if (!hovered || !box) return div();
    const left = Math.max(0, (hovered.bounds.x - box.left) / zoom());
    const top = (hovered.bounds.y + hovered.bounds.height - box.top) / zoom() + 4;
    const tip = div().max_w(this.taskWidth).px(7).py(4).rounded(5).border(1).border_color(t.border).bg(t.popover).shadow_lg()
      .text_size(11).text_color(t.foreground).child(this.tokenTipText(hovered.span.token));
    return Popup.new("token-tip", div().w(0).h(0)).absolute().top(top).left(left).anchor("top_left").content(tip);
  }

  // The picker: a Popup pinned under the cursor's line, painted above the box. Fixed rows
  // (TRIGGER_ROWS at most, then it scrolls), each drawn for its kind; the footer counts them, or says
  // why there are none yet (loading, gh failed, no PRs).
  /** @param {Record<string, `#${string}`>} t @param {{ trigger: import("./triggers.js").Trigger, matches: import("./triggers.js").TriggerItem[], picked: number, footer: string }} params */
  triggerPopup(t, { trigger, matches, picked, footer }) {
    const shown = getShownText({ text: this.taskInput.value(), spans: this.taskInput.tokens(), cursor: this.taskInput.selected_range().end });
    const line = getCaretLine({ text: shown.text, cursor: shown.cursor, charsPerLine: this.taskWidth / TASK_CHAR_PX });
    // Under the cursor's line, and inside the field even when the task scrolls past its height.
    const top = Math.min(TASK_PAD.y + (line + 1) * TASK_LINE_PX, this.taskHeight - TASK_PAD.y - TASK_BAR_PX);
    const list = v_flex().w(this.taskWidth).p(3).rounded(7).border(1).border_color(t.border).bg(t.popover).shadow_lg()
      .on_mouse_down("left", stop)
      // A fixed height and a plain scroll area: overflow_y_scrollbar's wrapper drops max_h and never scrolls.
      .when(matches.length > 0, (el) => el.child(v_flex().relative().h(Math.min(matches.length, TRIGGER_ROWS) * TRIGGER_ROW_PX)
        .child(v_flex().id("trigger-list").size_full().overflow_y_scroll().track_scroll(this.triggerScroll)
          .children(matches.map((item, i) => this.triggerRow(t, { item, i, isPicked: i === picked }))))
        .when(matches.length > TRIGGER_ROWS, (box) => box.child(Scrollbar.vertical("trigger-list").absolute().inset_0()))))
      .child(div().px(6).pt(4).pb(1).text_size(10).text_color(t.dim).child(footer));
    return Popup.new(`trigger-popup-${trigger}`, div().w(this.taskWidth).h(0)).absolute().top(top).left(TASK_PAD.x).anchor("top_left").content(list);
  }

  // A picker row: a skill's /name and description; a file's or folder's name and where it is; a
  // PR's or issue's #number (its icon in its state's color) and title; a bare #number.
  /** @param {Record<string, `#${string}`>} t @param {{ item: import("./triggers.js").TriggerItem, i: number, isPicked: boolean }} params */
  triggerRow(t, { item, i, isPicked }) {
    const mono = (/** @type {string} */ text) => div().flex_none().max_w(SKILL_NAME_MAX).truncate().font_family(MONO_FONT).text_size(11.5).text_color(t.foreground).child(text);
    const dim = (/** @type {string} */ text) => div().flex_1().min_w(0).truncate().text_size(11.5).text_color(isPicked ? t.muted : t.dim).child(text);
    const kindIcon = (/** @type {{ name: string, color: `#${string}` }} */ { name, color }) => svg(icon(name)).size(12).flex_none().text_color(color);
    const row = h_flex().id(`trigger-${i}`).h(TRIGGER_ROW_PX).flex_none().px(6).gap(8).items_center().rounded(4).cursor_pointer()
      // One highlight: the pointer moves it, as ↑↓ do.
      .when(isPicked, (el) => el.bg(t.hover))
      .on_mouse_move((_e, cx) => { if (this.triggerIndex !== i) { this.triggerIndex = i; cx.notify(); } })
      .on_click((_e, cx) => { this.handlePickTrigger(item); cx.notify(); });
    switch (item.kind) {
      case "skill": return row.gap(10).child(mono(`/${item.value}`)).child(dim(item.title));
      case "file":
      case "folder": {
        const path = item.value.replace(/\/$/, "");
        const name = path.split("/").pop() ?? path;
        const where = path.slice(0, Math.max(0, path.length - name.length - 1));
        return row.child(kindIcon({ name: TOKEN_ICONS[item.kind], color: t.dim })).child(mono(item.kind === "folder" ? `${name}/` : name)).child(dim(where));
      }
      case "pr":
      case "issue": {
        const color = item.state === "open" ? t.done : item.state === "merged" ? t.ansi5 : t.dim;
        return row.child(kindIcon({ name: TOKEN_ICONS[item.kind], color })).child(mono(`#${item.number ?? ""}`)).child(dim(item.title));
      }
      case "number": return row.child(kindIcon({ name: TOKEN_ICONS.number, color: t.dim })).child(mono(`#${item.value}`)).child(dim("attach as typed"));
      default: {
        /** @type {never} */
        const unknownKind = item.kind;
        return unknownKind;
      }
    }
  }

  // The bar under the task's text: + (the Add context menu) and / (Skills), and at the right the start hint.
  /** @param {Record<string, `#${string}`>} t */
  taskBar(t) {
    return h_flex().flex_none().h(TASK_BAR_PX).pb(TASK_GRIP_PX - 4).gap(6).items_center().text_size(10.5).text_color(t.dim)
      .child(this.plusMenu(t))
      .child(this.barButton(t, { id: "slash", label: "Skills", text: "/", onPress: (cx) => this.insertTrigger({ trigger: "/", cx }) }))
      .child(div().flex_1())
      .child(div().flex_none().child("↵ start · ⇧↵ new line"));
  }

  // A bar button: 24×22, bordered like the box's chips; in the Tab order (↵ or Space press it).
  /** @param {Record<string, `#${string}`>} t @param {{ id: "plus" | "slash", label: string, text?: string, iconName?: string, isOpen?: boolean, onPress: (cx: import("gpui-kit").Context) => void }} params */
  barButton(t, { id, label, text = "", iconName = "", isOpen = false, onPress }) {
    const handle = this.stops[id];
    return div().id(`bar-${id}`).track_focus(handle).role("button").accessibility_label(label).tooltip(label)
      .w(24).h(22).flex_none().flex().items_center().justify_center().rounded(5).border(1)
      .border_color(handle.is_focused() ? t.accent : isOpen ? t.input : t.border).text_color(isOpen ? t.foreground : t.dim).cursor_pointer()
      .hover((s) => s.bg(t.hover).text_color(t.foreground))
      .on_mouse_down("left", stop)
      .on_click((_e, cx) => { cx.stop_propagation(); onPress(cx); cx.notify(); })
      .on_key_down((e, cx) => { if (e.key === "enter" || e.key === "space") { cx.stop_propagation(); onPress(cx); cx.notify(); } })
      .child(iconName ? svg(icon(iconName)).size(12) : div().font_family(MONO_FONT).text_size(12).child(text));
  }

  // The + menu's rows, filtered by its search: Files…, Folder…, Issue or PR… (this computer's only),
  // Docs link…, Instructions…, then the repo's recent tokens.
  /** @returns {{ id: string, label: string, iconName: string, trail?: string, isRecent?: boolean, onPick: (cx: import("gpui-kit").Context) => void }[]} */
  plusRows() {
    const machine = this.machine;
    const q = this.plusSearch.value().trim().toLowerCase();
    const recent = getNewAgentSettings().recentTokens?.[this.newAgentRepo()] ?? [];
    const rows = [
      ...(machine ? [] : [
        { id: "files", label: "Files…", iconName: "file", trail: "⌘O", onPick: (/** @type {import("gpui-kit").Context} */ cx) => this.attachFiles(cx) },
        { id: "folder", label: "Folder…", iconName: "folder", trail: "⇧⌘O", onPick: (/** @type {import("gpui-kit").Context} */ cx) => this.attachFolder(cx) },
        { id: "link", label: "Issue or PR…", iconName: "pr", trail: "⌘I", onPick: (/** @type {import("gpui-kit").Context} */ cx) => this.insertTrigger({ trigger: "#", cx }) },
      ]),
      { id: "docs", label: "Docs link…", iconName: "book", onPick: () => this.openPlusField("docs") },
      { id: "note", label: "Instructions…", iconName: "note", onPick: () => this.openPlusField("note") },
      ...recent.map((token, i) => ({
        id: `recent-${i}`, label: token.label ?? token.text, iconName: TOKEN_ICONS[getTokenKind(token) ?? "file"], isRecent: true,
        onPick: () => this.insertToken({ token }),
      })),
    ];
    return q ? rows.filter((r) => r.label.toLowerCase().includes(q)) : rows;
  }

  // ⌘K or +: the + menu, its search focused.
  openPlusMenu() {
    this.plus = { mode: /** @type {const} */ ("list") };
    this.plusIndex = 0;
    this.plusSearch.set_value("");
    this.plusSearch.focus();
  }

  // Back to the task, at its cursor.
  closePlusMenu() {
    this.plus = null;
    this.taskInput.focus();
  }

  // Docs link… and Instructions…: the menu becomes that field.
  /** @param {"docs" | "note"} mode */
  openPlusField(mode) {
    this.plus = { mode };
    const field = mode === "docs" ? this.docsInput : this.noteInput;
    field.set_value("");
    field.focus();
  }

  // A row picked: the menu closes first (a field row keeps it open as that field).
  /** @param {{ row: { id: string, onPick: (cx: import("gpui-kit").Context) => void }, cx: import("gpui-kit").Context }} params */
  handlePlusPick({ row, cx }) {
    if (row.id !== "docs" && row.id !== "note") this.closePlusMenu();
    row.onPick(cx);
  }

  // ↵ in the + menu: the highlighted row, or the field's link or note as a token.
  /** @param {import("gpui-kit").Context} cx */
  handlePlusEnter(cx) {
    const mode = this.plus?.mode ?? "list";
    switch (mode) {
      case "list": {
        const row = this.plusRows()[this.plusIndex];
        if (row) this.handlePlusPick({ row, cx });
        return;
      }
      case "docs": {
        const url = this.docsInput.value().trim();
        if (!/^https?:\/\/\S+$/.test(url)) return;
        this.closePlusMenu();
        this.insertToken({ token: toToken({ kind: "docs", value: url }) });
        return;
      }
      case "note": {
        const words = this.noteInput.value().trim();
        if (!words) return;
        this.closePlusMenu();
        this.insertToken({ token: toToken({ kind: "note", value: words }) });
        return;
      }
      default: {
        /** @type {never} */
        const unknownMode = mode;
        return unknownMode;
      }
    }
  }

  // The + button and its menu: a Popup under it, built like the box's other menus. Typing filters
  // its rows, ↑↓ move, ↵ picks, Esc goes back to the task.
  /** @param {Record<string, `#${string}`>} t */
  plusMenu(t) {
    const isOpen = this.plus !== null;
    const button = this.barButton(t, { id: "plus", label: "Add context (⌘K)", iconName: "plus", isOpen, onPress: () => (isOpen ? this.closePlusMenu() : this.openPlusMenu()) });
    const popup = Popup.new("plus-menu", button).anchor("top_left");
    if (!this.plus) return popup;
    const mode = this.plus.mode;
    /** @param {number} step @param {import("gpui-kit").Context} cx */
    const move = (step, cx) => { this.plusIndex = getMenuStep({ index: this.plusIndex, step, count: this.plusRows().length }); cx.notify(); };
    const field = (/** @type {any} */ el) => h_flex().h(26).px(8).items_center().rounded(6).border(1).border_color(t.accent).bg(t.background).child(el);
    const panel = v_flex().w(PLUS_MENU.width).mt(4).p(4).gap(2).rounded(7).border(1).border_color(t.border).bg(t.popover).shadow_lg().text_size(12.5)
      .on_mouse_down("left", stop)
      .on_action("plus-prev", (_e, cx) => move(-1, cx))
      .on_action("plus-next", (_e, cx) => move(1, cx))
      .on_action("plus-enter", (_e, cx) => { this.handlePlusEnter(cx); cx.notify(); })
      .on_action("plus-newline", (_e, cx) => { this.noteInput.replace("\n"); cx.notify(); })
      .on_action("plus-close", (_e, cx) => { this.closePlusMenu(); cx.notify(); });
    if (mode === "docs" || mode === "note") {
      const title = mode === "docs" ? "Docs link" : "Instructions";
      const input = mode === "docs"
        ? field(div().flex_1().key_context(PLUS_CONTEXT).child(Input.new(this.docsInput).w_full().text_size(12).text_color(t.foreground)))
        : v_flex().h(PLUS_MENU.noteHeight).px(8).py(4).rounded(6).border(1).border_color(t.accent).bg(t.background)
          .child(div().size_full().key_context(PLUS_NOTE_CONTEXT).child(Textarea.new(this.noteInput).size_full().text_size(12).text_color(t.foreground)));
      return popup.content(panel
        .child(div().px(4).pt(2).pb(2).text_size(10.5).text_color(t.dim).child(title))
        .child(input)
        .child(div().px(4).pt(3).text_size(10).text_color(t.dim).child(mode === "docs" ? "↵ add · esc back" : "↵ add · ⇧↵ new line · esc back")));
    }
    const rows = this.plusRows();
    const picked = Math.min(this.plusIndex, rows.length - 1);
    const firstRecent = rows.findIndex((r) => r.isRecent);
    return popup.content(panel
      .child(field(div().flex_1().key_context(PLUS_CONTEXT).child(Input.new(this.plusSearch).w_full().text_size(12).text_color(t.foreground))))
      .children(rows.map((row, i) => v_flex()
        .when(i === firstRecent, (el) => el.child(div().px(8).pt(6).pb(2).text_size(10.5).text_color(t.dim).child("Recent")))
        .child(h_flex().id(`plus-${row.id}`).h(PLUS_MENU.row).px(8).gap(8).rounded(5).items_center()
          .text_color(t.foreground).cursor_pointer().when(i === picked, (el) => el.bg(t.hover)).hover((st) => st.bg(t.hover))
          .on_mouse_move((_e, cx) => { if (this.plusIndex !== i) { this.plusIndex = i; cx.notify(); } })
          .on_click((_e, cx) => { this.handlePlusPick({ row, cx }); cx.notify(); })
          .child(h_flex().w(14).flex_none().justify_center().child(svg(icon(row.iconName)).size(13).text_color(t.dim)))
          .child(div().flex_1().min_w(0).truncate().child(row.label))
          .when(Boolean(row.trail), (el) => el.child(div().flex_none().font_family(MONO_FONT).text_size(11).text_color(t.unknown).child(row.trail ?? ""))))))
      .when(rows.length === 0, (el) => el.child(div().px(8).py(6).text_size(11.5).text_color(t.dim).child("No match"))));
  }

  // ⌘O, + › Files…: the system's file picker; each file a token.
  /** @param {import("gpui-kit").Context} cx */
  attachFiles(cx) {
    cx.spawn(async (/** @type {import("gpui-kit").AsyncContext} */ cx) => {
      const paths = await pickFiles({ multiple: true }).catch(() => null);
      const root = this.triggerRoot();
      for (const path of paths ?? []) this.insertToken({ token: toToken({ kind: "file", value: path, root }) });
      cx.notify();
    });
  }

  // ⇧⌘O, + › Folder…: the system's folder picker; the folder a token.
  /** @param {import("gpui-kit").Context} cx */
  attachFolder(cx) {
    cx.spawn(async (/** @type {import("gpui-kit").AsyncContext} */ cx) => {
      const path = await pickFolder().catch(() => null);
      if (path) this.insertToken({ token: toToken({ kind: "folder", value: path, root: this.triggerRoot() }) });
      cx.notify();
    });
  }

  // Files and folders dropped on the task: each a token (a folder's from a look at the disk).
  /** @param {{ paths: string[], cx: import("gpui-kit").Context }} params */
  handleTaskDrop({ paths, cx }) {
    if (paths.length === 0) return;
    cx.spawn(async (/** @type {import("gpui-kit").AsyncContext} */ cx) => {
      const r = await exec("sh", ["-c", CLASSIFY_PATHS, "sh", ...paths]).catch(() => null);
      const kinds = r?.code === 0 ? r.stdout.split("\n") : [];
      const root = this.triggerRoot();
      paths.forEach((path, i) => this.insertToken({ token: toToken({ kind: kinds[i] === "d" ? "folder" : "file", value: path, root }) }));
      cx.notify();
    });
  }

  // A paste with no text: when the clipboard holds an image, it is kept in the box (base64) and an
  // [Image #n] token goes in at the cursor. No image (exit 1) pastes nothing, quietly; a script that
  // could not run, timed out or failed another way says so.
  /** @param {import("gpui-kit").Context} cx */
  handlePasteImage(cx) {
    cx.spawn(async (/** @type {import("gpui-kit").AsyncContext} */ cx) => {
      const r = await exec("sh", ["-c", READ_CLIPBOARD_IMAGE, "sh", String(IMAGE_MAX_BYTES)], { timeout: READ_IMAGE_MS }).catch(() => null);
      if (r?.code === IMAGE_TOO_LARGE) {
        notify({ title: "That image is too large to paste", body: `Images up to ${Math.floor(IMAGE_MAX_BYTES / 1024 / 1024)} MB go into the task.`, level: "warning" });
        return;
      }
      if (!r || (r.code !== 0 && r.code !== NO_CLIPBOARD_IMAGE)) {
        notify({ title: "Could not read the pasted image", body: r.stderr.trim() || "Reading the clipboard failed or timed out.", level: "warning" });
        return;
      }
      const png = r?.code === 0 ? r.stdout.replace(/\s+/g, "") : "";
      if (!png) return;
      const number = getNextImageNumber(this.taskInput.tokens());
      this.images.set(number, png);
      this.insertToken({ token: toToken({ kind: "image", value: "", number }) });
      cx.notify();
    });
  }

  // The task's bottom edge: drag it to make the task taller or shorter. The box follows the pointer
  // anywhere in the window until the button goes up.
  /** @param {Record<string, `#${string}`>} t The theme colors. */
  taskGrip(t) {
    return h_flex().id("task-grip").absolute().left(0).right(0).bottom(0).h(TASK_GRIP_PX).justify_center().items_end().pb(2)
      .cursor_ns_resize().tooltip("Drag to resize")
      .on_mouse_down("left", (e, cx) => {
        this.taskDrag = { startY: e.position.y, startHeight: this.taskHeight };
        cx.stop_propagation();
      })
      .child(div().w(28).h(3).rounded(2).bg(this.taskDrag ? t.accent : t.border));
  }

  /** @param {{ y: number }} params */
  handleTaskDrag({ y }) {
    if (!this.taskDrag) return;
    const { startY, startHeight } = this.taskDrag;
    this.taskHeight = Math.min(TASK_HEIGHT.max, Math.max(TASK_HEIGHT.min, startHeight + y - startY));
  }

  // The new agent box: its task (several lines, / suggests skills), then where it starts as one line,
  // repo / checkout → where it opens, each a pick, with the folder under it, then the recent repos.
  // Prefilled from where it was opened (newAgent.js has the rules); a hint says where each came from.
  // Opened from an Omnia row: its task (/skill ref), branch and repo come filled in; the repo stays pickable.
  // The repo (where it works) and the lead (who it reports to) are independent picks.
  /** @param {{ space: string | null, machine?: string | null, where?: string, lead?: string | null, task?: string, branch?: string | null, repo?: string | null, row?: Record<string, any> | null }} params @param {import("gpui-kit").Context} cx */
  initNewAgent({ space, machine, where = "space", lead = null, task = "", branch = null, repo = null, row = null, trigger = "focused", place = null }, cx) {
    // The custom view's section the new agent lands in, when a view's or section's menu opened the box.
    /** @type {NewAgentPlace | null} */
    this.place = place;
    this.taskInput = TextareaState.new({ placeholder: "What should it do? Paste a ticket or PR link. / skills · @ files · # PRs" });
    this.taskHeight = TASK_HEIGHT.initial;
    // A drag of the task's bottom edge: where the pointer and the height were at its press.
    /** @type {{ startY: number, startHeight: number } | null} */
    this.taskDrag = null;
    // An Omnia row: its start, handed back to the panel when no lead takes it (gh44-omnia openRowBox).
    this.rowStart = row;
    // The lead brief, read fresh each time the box opens, for a lead's first message.
    /** @type {string | null} */
    this.leadBrief = null;
    void readTextFile(`${appHome()}/${LEAD_BRIEF_FILE}`).then((text) => { this.leadBrief = text; })
      // Unreadable: getLeadPrompt falls back to its short brief.
      .catch(() => { this.leadBrief = null; });
    /** @type {string[]} */
    this.listedRepos = [];
    this.rowBranch = branch;
    // The row's repo: its main checkout's folder, and the name the repo pick shows.
    this.rowRepo = repo;
    this.rowRepoName = repo ? repoNameOf(repo) : null;
    // A row whose case runs in a new worktree: the checkout defaults to one.
    this.rowWorktree = Boolean(row) && where === WORKTREE_WHERE && Boolean(row?.canWorktree);
    // The box's picks live here, fresh on each open. The pick menus hand theirs back through shared
    // stores, tagged with this box's id, so an older box's menu never changes this one (syncPicks).
    this.boxId = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    // The one open box: its beat keeps other openers from opening a second; their bump focuses it.
    const beat = () => setShared(SHARED_KEYS.newAgentOpen, { overlay: props().overlay ?? null, alive: Date.now() });
    beat();
    cx.timer.every(NEW_AGENT_BEAT_MS, () => beat());
    this.focusAsked = shared(SHARED_KEYS.newAgentFocus) ?? null;
    cx.timer.every(FOCUS_POLL_MS, (cx) => {
      const asked = shared(SHARED_KEYS.newAgentFocus) ?? null;
      if (asked === this.focusAsked) return;
      this.focusAsked = asked;
      this.taskInput.focus();
      cx.notify();
    });
    /** @type {Record<"repo" | "lead" | "checkout" | "machine" | "machineSpace", string | null>} */
    this.taken = { repo: null, lead: null, checkout: null, machine: null, machineSpace: null };
    // The machine it starts on (null: this computer): the one it was opened for, else its space's.
    const ownMachine = space ? spaces().find((x) => x.id === space)?.machine ?? null : null;
    /** @type {string | null} */
    this.machine = machine || ownMachine || null;
    // On another machine: its open space for a new tab (null: a new space there). Its own space first.
    /** @type {string | null} */
    this.machineSpace = this.machine && ownMachine === this.machine ? space : null;
    // The connected machines, for the machine pick (hc machine ls).
    /** @type {string[]} */
    this.connected = [];
    // The machine and its space the / skills were read for: a new pick of either reloads them.
    /** @type {string | null} */
    this.skillsOn = this.skillsKey();
    const spaceRepos = readSpaceRepos();
    // The repo and the lead are separate picks: a lead never sets the repo, nor its hint.
    const prefill = row && this.rowRepoName
      ? { repo: this.rowRepoName, why: `${row.target?.label ?? "the row"}'s repo` }
      : getDefaultRepo({ space, spaceRepos, recent: getNewAgentSettings().recent, trigger: lead ? "lead" : trigger });
    this.repo = prefill.repo;
    /** @type {string | null} */
    this.repoWhy = prefill.why;
    this.isRepoPicked = Boolean(row);
    // A PR link's repo switch ({ from, fromWhy, to }), the PR repo whose switch was undone (or that a
    // pick overrode), and the ticket or PR link whose worktree was turned off.
    /** @type {{ from: string, fromWhy: string | null, to: string } | null} */
    this.prSwitch = null;
    /** @type {string | null} */
    this.prUndone = null;
    /** @type {string | null} */
    this.worktreeOffFor = null;
    // Where it opens: on its own (a new tab or space), as a lead, or a lead's address.
    this.leadValue = lead ?? AGENT_TYPE.agent;
    // The checkout picked; null follows getDefaultCheckout.
    /** @type {string | null} */
    this.checkoutPick = null;
    // Each repo's worktrees (by its main checkout), read when the checkout picker opens.
    /** @type {Map<string, import("./newAgent.js").RepoWorktree[]>} */
    this.worktreeCache = new Map();
    // A new worktree's branch: the suggested one (a row's, a ticket's) until you type your own.
    this.branchInput = InputState.new({ placeholder: "branch (auto)" });
    this.branchSuggested = "";
    this.isBranchEdited = false;
    this.branchInput.on("change", (_e, cx) => { this.isBranchEdited = this.branchInput.value() !== this.branchSuggested; cx.notify(); });
    if (task) {
      this.taskInput.set_value(task);
      this.taskInput.set_selected_range({ start: task.length, end: task.length });
    }
    this.isTaskFocused = true;
    /** @type {import("./skills.js").Skill[]} */
    this.skills = [];
    // The task's inner width (px), for where its lines wrap and how wide the skills list is.
    this.taskWidth = NEW_AGENT_BOX.width - 46;
    /** @type {string | null} */
    this.lastQuery = null;
    /** @type {number} */
    this.triggerIndex = 0;
    this.triggerScroll = ScrollHandle.new();
    /** @type {string | null} */
    this.dismissedQuery = null;
    // The task's value at the last change, to tell a paste from typing (attachPastedLink).
    this.lastValue = this.taskInput.value();
    // The @ and # lists by root folder, read once per box; each PR's or issue's state, title and CI
    // (by URL) for its token, and the links already asked about.
    /** @type {Map<string, PathList>} */
    this.pathLists = new Map();
    // The last picker matches and what they were for (triggerSuggestions).
    /** @type {{ source: unknown, trigger: string, typed: string, found: import("./triggers.js").TriggerItem[] } | null} */
    this.matchMemo = null;
    /** @type {Map<string, TriggerList>} */
    this.linkLists = new Map();
    /** @type {Map<string, { state: import("./triggers.js").LinkState | null, title: string, checks: import("./triggers.js").LinkChecks | null }>} */
    this.linkViews = new Map();
    /** @type {Set<string>} */
    this.linkViewsAsked = new Set();
    // The token under the pointer and its box (window px), for its tooltip.
    /** @type {{ span: import("gpui-base").InlineTokenSpan, bounds: { x: number, y: number, width: number, height: number } } | null} */
    this.hoveredToken = null;
    // Pasted images, by their token's number: the PNG as base64, kept in the box only.
    /** @type {Map<number, string>} */
    this.images = new Map();
    // The + menu: closed (null), its list, or its Docs link or Instructions field; the highlighted row.
    /** @type {{ mode: "list" | "docs" | "note" } | null} */
    this.plus = null;
    /** @type {number} */
    this.plusIndex = 0;
    this.plusSearch = InputState.new({ placeholder: "Add context" });
    this.plusSearch.on("change", (_e, cx) => { this.plusIndex = 0; cx.notify(); });
    this.docsInput = InputState.new({ placeholder: "https://… then ↵" });
    this.noteInput = TextareaState.new({ placeholder: "Instructions for the agent. ↵ adds, ⇧↵ new line" });
    cx.bind_keys([...TRIGGER_KEYS, ...TASK_KEYS, ...BOX_KEYS, ...ATTACH_KEYS, ...PLUS_KEYS, ...PLUS_NOTE_KEYS]);
    // The box's chips and buttons, for Tab (boxStops) and the focus ring.
    /** @type {Record<"plus" | "slash" | "machine" | "machineSpace" | "repo" | "branch" | "checkout" | "type" | "cancel" | "start", import("gpui-kit").FocusHandle>} */
    this.stops = {
      plus: cx.focus_handle(), slash: cx.focus_handle(), machine: cx.focus_handle(), machineSpace: cx.focus_handle(), repo: cx.focus_handle(), branch: cx.focus_handle(), checkout: cx.focus_handle(), type: cx.focus_handle(),
      cancel: cx.focus_handle(), start: cx.focus_handle(),
    };
    this.recentStops = Array.from({ length: RECENT_SHOWN }, () => cx.focus_handle());
    this.isBranchFocused = false;
    this.branchInput.on("focus", (_e, cx) => { this.isBranchFocused = true; cx.notify(); });
    this.branchInput.on("blur", (_e, cx) => { this.isBranchFocused = false; cx.notify(); });
    // Each part's box (window pixels), kept from the pointer: its picker opens under it.
    /** @type {Record<string, import("./newAgent.js").PartBox>} */
    this.partBoxes = {};
    // The chip a picker opened from by keyboard, and its store: the keyboard goes back to it on close.
    /** @type {{ stop: "machine" | "machineSpace" | "repo" | "checkout" | "type", store: string } | null} */
    this.openedFrom = null;
    this.closedAt = /** @type {{ at?: unknown } | undefined} */ (shared(SHARED_KEYS.pickClosed))?.at ?? null;
    cx.timer.every(FOCUS_POLL_MS, (cx) => {
      // Another machine or space picked: its skills for /.
      const key = this.skillsKey();
      if (this.skillsOn !== key) {
        /** @type {string | null} */
        const on = this.machine;
        this.skillsOn = key;
        cx.spawn(async (/** @type {import("gpui-kit").AsyncContext} */ cx) => {
          const skills = await loadSkills({ space: on ? this.machineSpace : space, machine: on });
          if (this.skillsOn === key) { this.skills = skills; cx.notify(); }
        });
      }
      const closed = /** @type {{ store?: unknown, at?: unknown } | undefined} */ (shared(SHARED_KEYS.pickClosed));
      if (!closed || closed.at === this.closedAt) return;
      this.closedAt = closed.at;
      if (!this.openedFrom || closed.store !== this.openedFrom.store) return;
      this.stops[this.openedFrom.stop].focus();
      this.openedFrom = null;
      cx.notify();
    });
    this.taskInput.on("change", (_e, cx) => this.handleTaskChange(cx));
    // A paste with no text: an image becomes an [Image #n] token (this computer's clipboard only).
    this.taskInput.on("paste_other", (_e, cx) => { if (!this.machine) this.handlePasteImage(cx); });
    // ⌘↵ starts too.
    this.taskInput.on("submit", (e) => { if (e.secondary) this.handleNewAgent(); });
    // Back in the task (a click, a pick): the + menu closes.
    this.taskInput.on("focus", (_e, cx) => { this.isTaskFocused = true; this.plus = null; cx.notify(); });
    this.taskInput.on("blur", (_e, cx) => { this.isTaskFocused = false; cx.notify(); });
    this.taskInput.focus();
    // The first load; a machine or space picked meanwhile wins (the timer above loads its own).
    const firstSkillsOn = this.skillsOn;
    cx.spawn(async (/** @type {import("gpui-kit").AsyncContext} */ cx) => {
      const skills = await loadSkills({ space, machine: this.machine });
      if (this.skillsOn === firstSkillsOn) { this.skills = skills; cx.notify(); }
    });
    cx.spawn(async (/** @type {import("gpui-kit").AsyncContext} */ cx) => {
      try {
        const r = await hc(["machine", "ls", "--json"]);
        const listed = r.code === 0 ? JSON.parse(r.stdout).machines ?? [] : [];
        this.connected = listed.filter((/** @type {any} */ m) => m.state === "connected" && !m.temporary).map((/** @type {any} */ m) => String(m.name)).sort();
      } catch {
        this.connected = [];
      }
      cx.notify();
    });
    cx.spawn(async (/** @type {import("gpui-kit").AsyncContext} */ cx) => {
      const settings = await loadNewAgentSettings();
      // Nothing to go on but the last used repo, read only now: it fills in, unless you picked one.
      if (!this.isRepoPicked && this.repo === AUTO_REPO && settings.recent[0]) this.setRepo({ repo: settings.recent[0], why: "last used" });
      cx.notify();
    });
    cx.spawn(async (/** @type {import("gpui-kit").AsyncContext} */ cx) => {
      this.listedRepos = await loadRepos();
      cx.notify();
    });
  }

  // The / @ or # word at the cursor of the first task, as a key: its trigger, where it starts and what is typed; null for none.
  queryKey() {
    const query = getTriggerQuery({ text: this.taskInput.value(), cursor: this.taskInput.selected_range().end });
    return query ? `${query.trigger}${query.start}:${query.typed}` : null;
  }

  // The trigger word at the cursor while the task has the keyboard; null once Esc hid it, until it changes.
  triggerQuery() {
    if (!this.isTaskFocused) return null;
    const query = getTriggerQuery({ text: this.taskInput.value(), cursor: this.taskInput.selected_range().end });
    return query && this.dismissedQuery !== `${query.trigger}${query.start}:${query.typed}` ? query : null;
  }

  // The folder @ lists files of and # asks gh in: the picked repo's, on Auto the focused space's;
  // null on a machine or when unknown.
  triggerRoot() {
    if (this.machine) return null;
    const repo = this.newAgentRepo();
    if (repo !== AUTO_REPO) return this.repoFolder(repo);
    const focusedSpace = focused()?.space ?? null;
    return spaces().find((x) => x.id === focusedSpace)?.folder ?? null;
  }

  // A trigger's rows, or why there are none yet (note): / the skills; @ the root's path index; # its
  // PRs and issues. source: what the matches are cached against (the list itself).
  /** @param {import("./triggers.js").Trigger} trigger @returns {{ items: import("./triggers.js").TriggerItem[], index: import("./triggers.js").PathIndex | null, note: string | null, source: unknown }} */
  triggerSource(trigger) {
    if (trigger === "/") return { items: this.skills.map((x) => ({ kind: /** @type {const} */ ("skill"), value: x.name, title: x.description })), index: null, note: null, source: this.skills };
    const root = this.triggerRoot();
    const none = (/** @type {string} */ note) => ({ items: [], index: null, note, source: null });
    if (this.machine) return none(trigger === "@" ? "@ files are on this computer only" : "# lists are on this computer only");
    if (!root) return none(trigger === "@" ? "pick a repo for @ files" : "pick a repo for # PRs and issues");
    const list = trigger === "@" ? this.pathLists.get(root) : this.linkLists.get(root);
    if (!list || list.status === "loading") return none("loading…");
    if (list.status === "error") return none(trigger === "@" ? "git ls-files failed: + › Folder… adds one" : "gh failed: type #number");
    if ("index" in list) return { items: [], index: list.index, note: null, source: list };
    if (list.items.length === 0) return { ...none(`no open PRs or issues in ${repoNameOf(root)}`), source: list };
    return { items: list.items, index: null, note: null, source: list };
  }

  // The rows matching the trigger word at the cursor (with a bare #number row when the # list has
  // no such number), the word, and the footer: the count and keys, or the source's note.
  triggerSuggestions() {
    const query = this.triggerQuery();
    if (!query) return { query: null, matches: [], footer: "" };
    const { items, index, note, source } = this.triggerSource(query.trigger);
    // Render runs this more than once per keystroke: the matches are kept per source and word.
    const memo = this.matchMemo;
    const found = memo && memo.source === source && memo.trigger === query.trigger && memo.typed === query.typed
      ? memo.found
      : index ? getPathMatches({ index, typed: query.typed, limit: TRIGGER_SUGGESTIONS }) : getTriggerMatches({ items, typed: query.typed, limit: TRIGGER_SUGGESTIONS });
    this.matchMemo = { source, trigger: query.trigger, typed: query.typed, found };
    const hasNumberRow = query.trigger === "#" && /^\d+$/.test(query.typed) && !found.some((i) => String(i.number) === query.typed);
    /** @type {import("./triggers.js").TriggerItem[]} */
    const matches = hasNumberRow ? [...found, { kind: "number", value: query.typed, title: "" }] : found;
    const nouns = { "/": ["skill", "skills"], "@": ["file", "files"], "#": ["PR or issue", "PRs and issues"] }[query.trigger];
    const footer = note ?? `${matches.length} ${matches.length === 1 ? nouns[0] : nouns[1]} · ↑↓ move · ↵ or tab pick · esc hide`;
    return { query, matches, footer };
  }

  // Reads a trigger's list for the current root once per box: @ git ls-files, # gh's open PRs and issues.
  /** @param {{ trigger: import("./triggers.js").Trigger, cx: import("gpui-kit").Context }} params */
  ensureTriggerSource({ trigger, cx }) {
    const root = this.triggerRoot();
    if (trigger === "/" || !root) return;
    const now = Date.now();
    if (trigger === "@") {
      if (!shouldLoadList({ list: this.pathLists.get(root), now, timeoutMs: PATHS_MS + PATHS_PARSE_MS })) return;
      this.pathLists.set(root, { status: "loading", since: now });
      cx.spawn(async (/** @type {import("gpui-kit").AsyncContext} */ cx) => {
        this.pathLists.set(root, await loadRepoPaths({ root, cx }));
        cx.notify();
      });
      return;
    }
    const lists = this.linkLists;
    if (!shouldLoadList({ list: lists.get(root), now, timeoutMs: LINKS_MS })) return;
    lists.set(root, { status: "loading", since: now });
    cx.spawn(async (/** @type {import("gpui-kit").AsyncContext} */ cx) => {
      lists.set(root, await loadRepoLinks(root));
      const list = lists.get(root);
      // The # list knows its links' state and title: their tokens' dots and tips need no gh view.
      if (list?.status === "success") {
        for (const item of list.items) if (!this.linkViews.has(item.value)) this.linkViews.set(item.value, { state: item.state ?? null, title: item.title, checks: null });
      }
      cx.notify();
    });
  }

  // Puts a token in the task: over range (a trigger word, a pasted link), else at the cursor; with a
  // space around it where text touches it. The task gets the keyboard back.
  /** @param {{ token: import("gpui-base").InlineToken, range?: import("gpui-base").InputRange | null }} params */
  insertToken({ token, range = null }) {
    const input = this.taskInput;
    if (range) input.replace_range_with_token(range, token);
    else {
      const before = input.value().slice(0, input.selected_range().start);
      if (before && !/\s$/.test(before)) input.replace(" ");
      input.replace_with_token(token);
    }
    if (!/^\s/.test(input.value().slice(input.selected_range().end))) input.replace(" ");
    this.lastValue = input.value();
    input.focus();
  }

  // Types a trigger at the cursor (after a space when text touches it), so its picker opens.
  /** @param {{ trigger: string, cx: import("gpui-kit").Context }} params */
  insertTrigger({ trigger, cx }) {
    const input = this.taskInput;
    const before = input.value().slice(0, input.selected_range().start);
    input.replace(before && !/\s$/.test(before) ? ` ${trigger}` : trigger);
    this.dismissedQuery = null;
    input.focus();
    if (trigger === "@" || trigger === "#") this.ensureTriggerSource({ trigger, cx });
  }

  // A picked row becomes a token over the trigger word (and the rest of the word after the cursor).
  /** @param {import("./triggers.js").TriggerItem} item */
  handlePickTrigger(item) {
    const query = this.triggerQuery();
    if (!query) return;
    const end = this.taskInput.selected_range().end;
    const rest = /^\S*/.exec(this.taskInput.value().slice(end))?.[0].length ?? 0;
    this.insertToken({ token: toToken({ kind: item.kind, value: item.value, repo: this.newAgentRepo() }), range: { start: query.start, end: end + rest } });
  }

  // A file or folder token's path on this computer: a repo path under the trigger root.
  /** @param {import("gpui-base").InlineToken} token */
  tokenPath(token) {
    const path = token.text.replace(/^@/, "");
    if (path.startsWith("/")) return path;
    const root = this.triggerRoot();
    return root ? `${root.replace(/\/+$/, "")}/${path}` : path;
  }

  // A click on a token opens it: a PR, issue or docs link in the browser, a file or folder shown in Finder.
  // Links go through cx.open_url, http(s) only: a Recent token comes from a file anyone could edit.
  /** @param {{ token: import("gpui-base").InlineToken, cx: import("gpui-kit").Context }} params */
  handleTokenClick({ token, cx }) {
    const kind = getTokenKind(token);
    switch (kind) {
      case "pr":
      case "issue":
      case "docs": if (isWebUrl(token.text)) cx.open_url(token.text); return;
      case "file":
      case "folder": void exec("open", ["-R", this.tokenPath(token)]).catch(() => null); return;
      case "image":
      case "skill":
      case "number":
      case "note":
      case null: return;
      default: {
        /** @type {never} */
        const unknownKind = kind;
        return unknownKind;
      }
    }
  }

  // On each change: a GitHub PR or issue link just pasted becomes a token; a new trigger word starts
  // its list at the top and reads its source.
  /** @param {import("gpui-kit").Context} cx */
  handleTaskChange(cx) {
    const before = this.lastValue;
    const after = this.taskInput.value();
    this.lastValue = after;
    this.attachPastedLink({ before, after, cx });
    const key = this.queryKey();
    if (key !== this.lastQuery) { this.lastQuery = key; this.triggerIndex = 0; this.triggerScroll.scroll_to_item(0); }
    const query = this.triggerQuery();
    if (query) this.ensureTriggerSource({ trigger: query.trigger, cx });
    cx.notify();
  }

  // A pasted PR or issue link: the box moves to its repo first (syncPrRepo), so its label reads #51
  // there; then its state loads for the dot.
  /** @param {{ before: string, after: string, cx: import("gpui-kit").Context }} params */
  attachPastedLink({ before, after, cx }) {
    const link = findPastedGithubLink({ before, after, cursor: this.taskInput.selected_range().end, taken: this.taskInput.tokens().map((x) => x.range) });
    if (!link) return;
    this.syncPrRepo();
    this.insertToken({ token: toToken({ kind: link.kind, value: link.url, repo: this.newAgentRepo() }), range: link.range });
    this.loadLinkView({ url: link.url, kind: link.kind, cx });
  }

  // A PR's or issue's state, title and CI, from gh, once per link; no dot when gh can't tell.
  /** @param {{ url: string, kind: "pr" | "issue", cx: import("gpui-kit").Context }} params */
  loadLinkView({ url, kind, cx }) {
    if (this.linkViews.has(url) || this.linkViewsAsked.has(url)) return;
    this.linkViewsAsked.add(url);
    const fields = kind === "pr" ? "state,title,statusCheckRollup" : "state,title";
    cx.spawn(async (/** @type {import("gpui-kit").AsyncContext} */ cx) => {
      const r = await exec("gh", [kind, "view", url, "--json", fields], { timeout: LINKS_MS }).catch(() => null);
      const view = r?.code === 0 ? readLinkView(r.stdout) : null;
      if (view) this.linkViews.set(url, view);
      cx.notify();
    });
  }

  /** @param {{ repo: string, why: string | null }} params */
  // A repo you picked (the menu, Recent): it wins over a PR link's repo, which doesn't switch it back.
  /** @param {string} repo */
  pickRepo(repo) {
    this.setRepo({ repo, why: null });
    this.isRepoPicked = true;
    this.prSwitch = null;
    this.prUndone = getPrRepo(this.taskInput.value());
  }

  // A PR link from another repo moves the box to the PR's repo (getPrRepoSwitch); its hint undoes
  // that, and offers it again. Taking the link out goes back to the repo it moved from.
  syncPrRepo() {
    const prRepo = getPrRepo(this.taskInput.value());
    if (this.prSwitch && prRepo !== this.prSwitch.to) {
      if (this.repo === this.prSwitch.to) this.setRepo({ repo: this.prSwitch.from, why: this.prSwitch.fromWhy });
      this.prSwitch = null;
    }
    const to = getPrRepoSwitch({ task: this.taskInput.value(), repo: this.newAgentRepo(), dismissed: this.prUndone });
    if (!to) return;
    this.prSwitch = { from: this.newAgentRepo(), fromWhy: this.repoWhy, to };
    this.setRepo({ repo: to, why: null });
  }

  handleUndoPrRepo() {
    if (!this.prSwitch) return;
    this.prUndone = this.prSwitch.to;
    this.setRepo({ repo: this.prSwitch.from, why: this.prSwitch.fromWhy });
    this.prSwitch = null;
  }

  // The worktree a ticket turned on: × goes to the main checkout; the hint then turns it back on.
  handleWorktreeOff() {
    this.checkoutPick = MAIN_CHECKOUT;
    this.worktreeOffFor = this.worktreeReason();
  }

  handleWorktreeOn() {
    this.checkoutPick = null;
    this.worktreeOffFor = null;
  }

  // A hint on the path line, with a button when it can be undone or turned back on.
  /** @param {any} t @param {{ id: string, text: string, action?: { label: string | null, tip: string, onClick: () => void } | null }} params */
  hintChip(t, { id, text, action = null }) {
    return h_flex().flex_none().gap(3).items_center()
      .child(`· ${text}`)
      .when(Boolean(action), (el) => el.child(div().id(id).role("button").accessibility_label(action?.tip ?? "").tooltip(action?.tip ?? "")
        .h(16).px(action?.label ? 5 : 3).flex().items_center().rounded(4).cursor_pointer()
        .text_color(action?.label ? t.accent : t.dim).hover((s) => s.bg(t.selected).text_color(t.foreground))
        .on_mouse_down("left", stop)
        .on_click((_e, cx) => { cx.stop_propagation(); action?.onClick(); cx.notify(); })
        .child(action?.label ? div().child(action.label) : svg(icon("x")).size(8))));
  }

  // The path line's hints: why this repo (or the PR link's switch, with its undo) and why a new
  // worktree (with its undo, then a way back on).
  /** @param {any} t @param {{ repo: string, checkout: { value: string } }} params */
  destHints(t, { repo, checkout }) {
    const prRepo = getPrRepo(this.taskInput.value());
    const reason = this.worktreeReason();
    const repoHint = (() => {
      if (this.prSwitch && repo === this.prSwitch.to) {
        const from = this.prSwitch.from === AUTO_REPO ? "Auto" : this.prSwitch.from;
        return this.hintChip(t, { id: "hint-pr-undo", text: "repo: the PR's", action: { label: null, tip: `Back to ${from}`, onClick: () => this.handleUndoPrRepo() } });
      }
      if (prRepo && this.prUndone === prRepo && repo !== prRepo && repo !== AUTO_REPO) {
        return this.hintChip(t, { id: "hint-pr-use", text: `the PR is in ${prRepo}`, action: { label: "use it", tip: `Switch to ${prRepo}`, onClick: () => { this.prUndone = null; } } });
      }
      return this.repoWhy ? this.hintChip(t, { id: "hint-repo", text: `repo: ${this.repoWhy}` }) : null;
    })();
    const worktreeHint = (() => {
      if (checkout.value === NEW_WORKTREE && this.checkoutPick === null && reason) {
        return this.hintChip(t, { id: "hint-worktree-off", text: `worktree: ${reason}`, action: { label: null, tip: "Main checkout instead", onClick: () => this.handleWorktreeOff() } });
      }
      if (reason && this.worktreeOffFor === reason && checkout.value === MAIN_CHECKOUT) {
        return this.hintChip(t, { id: "hint-worktree-on", text: "main checkout", action: { label: "new worktree", tip: `A new worktree for ${reason}`, onClick: () => this.handleWorktreeOn() } });
      }
      return null;
    })();
    return [repoHint, worktreeHint].filter(Boolean);
  }

  setRepo({ repo, why }) {
    this.repo = repo;
    this.repoWhy = why;
  }

  // A lead's repo: its space's, else Auto.
  /** @param {{ space: string }} lead */
  leadRepo(lead) {
    return getDefaultRepo({ space: lead.space, spaceRepos: readSpaceRepos() }).repo;
  }

  // Picks this box's menus made since the last render. Each only sets its own part: a repo never
  // drops the lead, a lead never changes the repo.
  syncPicks() {
    /** @param {{ store: string, key: "repo" | "lead" | "checkout" | "machine" | "machineSpace" }} params */
    const take = ({ store, key }) => {
      const pick = /** @type {{ value?: unknown, box?: unknown } | undefined} */ (shared(store));
      if (pick?.box !== this.boxId || typeof pick.value !== "string" || pick.value === this.taken[key]) return null;
      this.taken[key] = pick.value;
      return pick.value;
    };
    const repo = take({ store: REPO_PICK_STORE, key: "repo" });
    if (repo) this.pickRepo(repo);
    const lead = take({ store: LEAD_PICK_STORE, key: "lead" });
    if (lead) this.leadValue = lead;
    const checkout = take({ store: CHECKOUT_PICK_STORE, key: "checkout" });
    if (checkout) this.checkoutPick = checkout;
    const machine = take({ store: MACHINE_PICK_STORE, key: "machine" });
    if (machine) this.pickMachine(machine === MACHINE_HERE ? null : machine);
    const machineSpace = take({ store: MACHINE_SPACE_PICK_STORE, key: "machineSpace" });
    if (machineSpace) this.machineSpace = machineSpace === MACHINE_NEW_SPACE ? null : machineSpace;
  }

  // Which skills / shows: the machine and, on another machine, its picked space.
  skillsKey() {
    return this.machine ? `${this.machine}|${this.machineSpace ?? ""}` : "";
  }

  // Another machine (null: this computer): a new space there until one of its spaces is picked.
  /** @param {string | null} machine */
  pickMachine(machine) {
    if (machine === this.machine) return;
    this.machine = machine;
    this.machineSpace = null;
  }

  // The machines the pick offers: this computer, the connected ones, and the box's own.
  machineOptions() {
    const names = [...new Set([...this.connected, ...(this.machine ? [this.machine] : [])])].sort();
    return [
      { value: MACHINE_HERE, label: machineName(null), icon: icon("laptop") },
      ...names.map((m) => ({ value: m, label: machineName(m), icon: icon("server") })),
    ];
  }

  /** @param {any} anchor */
  openMachinePick(anchor) {
    this.openPick({ store: MACHINE_PICK_STORE, key: "machine", title: "Machine", value: this.machine ?? MACHINE_HERE, options: this.machineOptions(), anchor });
  }

  // On another machine: a new space, or a tab in one of its open spaces.
  /** @param {any} anchor */
  openMachineSpacePick(anchor) {
    const open = spaces().filter((x) => x.machine === this.machine).map((x) => ({ value: x.id, label: x.name, icon: icon("repo") }));
    this.openPick({
      store: MACHINE_SPACE_PICK_STORE, key: "machineSpace", title: "Space", value: this.machineSpace ?? MACHINE_NEW_SPACE, anchor,
      options: [{ value: MACHINE_NEW_SPACE, label: "New space", icon: icon("plus") }, ...open],
    });
  }

  // The picked space on another machine, while it is still open.
  liveMachineSpace() {
    const s = this.machineSpace ? spaces().find((x) => x.id === this.machineSpace && x.machine === this.machine) : null;
    return s ?? null;
  }

  // Where it opens: on its own, as a lead, or beside a lead on this computer (a pane in its tab).
  newAgentLead() {
    // Leads and their children run on this computer.
    if (this.machine) return { asLead: false, lead: null };
    const under = this.model?.leads ?? readModel({ isCollapsed: false }).leads;
    const lead = under.find((l) => l.address === this.leadValue && isLocal(l.address)) ?? null;
    return { asLead: this.leadValue === AGENT_TYPE.lead, lead };
  }

  get isLead() {
    return this.newAgentLead().asLead;
  }

  // The repo: a repo name or Auto.
  newAgentRepo() {
    return this.repo || AUTO_REPO;
  }

  // Why a new worktree is the default: the row's case, or a ticket in the task.
  worktreeReason() {
    if (this.rowStart) return this.rowWorktree ? `${this.rowStart.target?.label ?? "the row"}` : null;
    return getWorkLinkReason(this.taskInput.value());
  }

  // The checkout: the picked one while it still applies, else the default; its options, the lead's
  // repo (null when not beside a lead) and the repo's main checkout.
  checkoutState() {
    const repo = this.newAgentRepo();
    const { lead } = this.newAgentLead();
    const leadRepo = lead ? this.leadRepo(lead) : null;
    const mainFolder = repo === AUTO_REPO ? null : this.repoFolder(repo);
    const worktrees = mainFolder ? this.worktreeCache.get(mainFolder) ?? [] : [];
    const openFolders = spaces().map((s) => s.folder);
    const all = getCheckoutOptions({ repo, leadRepo, worktrees, openFolders });
    // A row without a branch to work on can't get a new worktree.
    const options = this.rowStart && !this.rowStart.canWorktree ? all.filter((o) => o.value !== NEW_WORKTREE) : all;
    const fallback = getDefaultCheckout({ repo, leadRepo, hasWorkLink: this.worktreeReason() !== null });
    const value = keepCheckout({ value: this.checkoutPick, options, fallback: options.some((o) => o.value === fallback) ? fallback : MAIN_CHECKOUT });
    const worktree = worktrees.find((w) => w.folder === readWorktreeValue(value)) ?? null;
    return { value, options, leadRepo, mainFolder, worktree };
  }

  // The branch a new worktree would get by default: the row's, the ticket's; "" for none.
  suggestedBranch() {
    const rowBranch = this.rowStart ? this.rowStart.worktreeName ?? this.rowBranch : null;
    return getSuggestedBranch({ task: this.taskInput.value(), rowBranch, isUnderLead: Boolean(this.newAgentLead().lead) }) ?? "";
  }

  // The branch field follows the suggestion until you type in it.
  syncBranch() {
    const suggested = this.suggestedBranch();
    if (this.isBranchEdited || suggested === this.branchSuggested) return;
    this.branchSuggested = suggested;
    this.branchInput.set_value(suggested);
  }

  newAgentBranch() {
    return this.branchInput.value().trim() || null;
  }

  // The row's start goes to another repo than its own: picked in the box.
  isRowRepoChanged() {
    return Boolean(this.rowStart) && this.newAgentRepo() !== this.rowRepoName;
  }

  /** @param {string} folder */
  folderSpace(folder) {
    return spaces().find((s) => s.folder === folder)?.id ?? null;
  }

  // The checkout as getStartPlan takes it (not beside a lead).
  /** @param {ReturnType<typeof this.checkoutState>} checkout @returns {import("./newAgent.js").StartCheckout} */
  startCheckout(checkout) {
    if (checkout.worktree) return { kind: "existing", branch: checkout.worktree.branch, space: this.folderSpace(checkout.worktree.folder) };
    if (checkout.value === NEW_WORKTREE) return { kind: "new", branch: this.newAgentBranch() };
    return { kind: "main" };
  }

  // What Start does now, or null while it can't (newAgentBlock says why). A new space starts without
  // a task (omnia-work names a worktree's branch work-<id>; Auto with no task asks you for the repo).
  newAgentPlan() {
    if (this.newAgentBlock()) return null;
    const { space } = props().newAgent;
    const machine = this.machine;
    if (machine) return getStartPlan({ task: this.taskInput.value().trim(), machine, machineSpace: this.liveMachineSpace()?.id ?? null });
    const { asLead, lead } = this.newAgentLead();
    if (lead) return { kind: /** @type {const} */ ("child") };
    // An Omnia row not under a lead: the panel starts it (as a lead too), in its checkout.
    if (this.rowStart) return { kind: /** @type {const} */ ("row") };
    return getStartPlan({
      task: this.taskInput.value().trim(), repo: this.newAgentRepo(), checkout: this.startCheckout(this.checkoutState()), isLead: asLead,
      spaceRepos: readSpaceRepos(), ownSpace: space ?? null,
    });
  }

  // Why Start can't go yet: a lead needs a task; a lead's child or a row needs its new worktree's
  // branch; a machine's agent can't get pasted images.
  newAgentBlock() {
    const { asLead, lead } = this.newAgentLead();
    if (asLead && !this.taskInput.value().trim()) return "A lead needs a task";
    if (this.machine) return this.taskInput.tokens().some((x) => getTokenKind(x.token) === "image") ? "Pasted images can't go to another machine: remove them" : null;
    const needsBranch = Boolean(lead || this.rowStart) && this.checkoutState().value === NEW_WORKTREE && !this.newAgentBranch();
    return needsBranch ? "Name the new worktree's branch" : null;
  }

  // The repo's main checkout folder: the row's own, an open space's, or in the repos folder.
  /** @param {string} repo */
  repoFolder(repo) {
    if (this.rowStart && repo === this.rowRepoName && this.rowRepo) return this.rowRepo;
    return getRepoFolder({ repo, spaceRepos: readSpaceRepos(), listed: this.listedRepos, reposFolder: getNewAgentSettings().reposFolder, userHome: home() });
  }

  // The open space of the repo's main checkout.
  /** @param {string} repo */
  repoSpace(repo) {
    return readSpaceRepos().find((s) => s.repo === repo && !s.isWorktree)?.space ?? null;
  }

  // The repo's worktrees, read fresh (git worktree list); [] when git can't list them.
  /** @param {string} mainFolder */
  async loadWorktrees(mainFolder) {
    const r = await exec("git", ["worktree", "list", "--porcelain"], { cwd: mainFolder }).catch(() => null);
    this.worktreeCache.set(mainFolder, r?.code === 0 ? readWorktreeList(r.stdout) : []);
  }

  // Start. With pasted images, they are written to temporary files first (the box closes on
  // Start and the list copy pastes them into the new agent: deliverImages); without, it starts now.
  // The plan, the task, its tokens and the picks are taken before the wait, so the start matches
  // what was there at Start.
  handleNewAgent() {
    const plan = this.newAgentPlan();
    if (!plan || this.isStarting) return;
    const task = this.taskInput.value().trim();
    const tokens = this.taskInput.tokens().map((x) => x.token);
    const picks = this.startPicks();
    // The token ranges are offsets in the untrimmed value.
    const handover = getImageHandover({ task: this.taskInput.value(), spans: this.taskInput.tokens() });
    if (handover.images.length === 0) {
      this.startFromBox({ plan, task, tokens, picks, images: null });
      return;
    }
    this.isStarting = true;
    void this.writeImageFiles({ images: handover.images, text: handover.text.trim() }).then(async (images) => {
      // Closed while the files were written: nothing starts, and the files go.
      if (this.isClosed) {
        if (images) await removeImageFolder(images.dir);
        return;
      }
      this.startFromBox({ plan, task, tokens, picks, images });
    }).catch((error) => {
      // The folder may be the list's by now (deliverImages): it stays for the hourly sweep.
      this.abortStart(null);
      notify({ title: "Could not start the agent", body: error instanceof Error ? error.message : String(error), level: "error" });
    });
  }

  // What Start reads from the box's picks, taken when it is pressed (handleNewAgent).
  startPicks() {
    const machine = this.machine;
    const branch = this.newAgentBranch();
    return {
      space: props().newAgent.space, machine, machineSpace: machine ? this.liveMachineSpace() : null, ...this.newAgentLead(),
      repo: this.newAgentRepo(), checkout: this.checkoutState(), branch, isSuggestedBranch: branch === this.branchSuggested,
      isRowRepoChanged: this.isRowRepoChanged(), place: this.place,
    };
  }

  // A start that can't go ahead after all: Start works again, and its image files go.
  /** @param {ImageDelivery | null} images */
  abortStart(images) {
    this.isStarting = false;
    if (images) void removeImageFolder(images.dir);
  }

  // The task's images as PNG files in a new temporary folder (only its owner can read it), named
  // by Claude's number; null (and a warning) when they could not be written: the task starts as is.
  /** @param {{ images: import("./handover.js").HandoverImage[], text: string }} handover @returns {Promise<ImageDelivery | null>} */
  async writeImageFiles({ images, text }) {
    let dir = "";
    try {
      const made = await exec("mktemp", ["-d", "-t", IMAGE_FOLDER_PREFIX]);
      dir = made.code === 0 ? made.stdout.trim() : "";
      if (!dir) throw new Error(made.stderr.trim() || "mktemp failed");
      const files = [];
      for (const image of images) {
        const png = this.images.get(image.number);
        if (!png) throw new Error(`[Image #${image.number}] is no longer in the box`);
        const path = `${dir}/image-${image.as}.png`;
        await writeTextFile(`${path}.b64`, png, null);
        const r = await exec("sh", ["-c", DECODE_IMAGE, "sh", `${path}.b64`, path]);
        if (r.code !== 0) throw new Error(r.stderr.trim() || "base64 failed");
        files.push(path);
      }
      return { dir, files, images, text };
    } catch (error) {
      if (dir) await removeImageFolder(dir);
      notify({ title: "Pasted images did not reach Claude", body: `Starting with the task only. ${error instanceof Error ? error.message : String(error)}`, level: "warning" });
      return null;
    }
  }

  // Starts what the box shows. images: the task's pasted images, written out: the agent then starts
  // with no first message and the list copy hands it the images, then the task (deliverImages).
  /** @param {{ plan: NonNullable<ReturnType<Agents["newAgentPlan"]>>, task: string, tokens: import("gpui-base").InlineToken[], picks: ReturnType<Agents["startPicks"]>, images: ImageDelivery | null }} params */
  startFromBox({ plan, task, tokens, picks, images }) {
    const { space, machine, machineSpace, asLead, lead, repo, checkout, branch, isSuggestedBranch, isRowRepoChanged, place } = picks;
    const name = task ? getQuickName(task) : DEFAULT_NAME;
    // Recent records where it started (and the task's tokens, the + menu's Recent) only once a start
    // goes ahead. The list writes it: this box closes before a write of its own would finish.
    const rememberRepo = () => {
      /** @type {import("./newAgent.js").RecentStart} */
      const start = {
        machine, repo: machine ? "" : repo, space: machineSpace?.id ?? null, label: machineSpace?.name ?? null,
        checkout: !machine && checkout.value === NEW_WORKTREE ? "worktree" : "main", type: asLead ? "lead" : "agent",
      };
      request({ kind: "useStart", start, tokens });
    };
    if (lead) {
      // On Auto the child works in its lead's repo: omnia-child can't pick one.
      const leadCwd = panes().find((p) => p.terminal === lead.address)?.cwd ?? null;
      const childArgs = getChildArgs({ checkout: checkout.value, repo: repo === AUTO_REPO ? leadCwd ?? "" : repo, mainFolder: checkout.mainFolder, branch });
      if (!childArgs) {
        notify({ title: `Could not find ${repo}`, body: "It is in no open space and not in your repos folder.", level: "warning" });
        this.abortStart(images);
        return;
      }
      rememberRepo();
      request({ kind: "newAgent", lead: lead.address, childArgs, name, isNamed: !task, task, images, place });
      closeOverlay(props().overlay);
      return;
    }
    if (plan.kind === "row" && this.rowStart) {
      const { skill, role, isBackground, store, target: base } = this.rowStart;
      const isRowRepo = !isRowRepoChanged;
      const main = isRowRepo ? this.rowRepo ?? base.main ?? checkout.mainFolder : checkout.mainFolder;
      if (!main) {
        notify({ title: `Could not find ${repo}`, body: "It is in no open space and not in your repos folder.", level: "warning" });
        this.abortStart(images);
        return;
      }
      const isWorktree = checkout.value !== MAIN_CHECKOUT;
      const target = (() => {
        if (checkout.worktree) return { ...base, main, worktree: checkout.worktree.folder, space: this.folderSpace(checkout.worktree.folder) ?? undefined };
        if (isWorktree) return { ...base, main, branch, worktree: undefined, space: undefined, folderName: isRowRepo && isSuggestedBranch ? base.folderName : undefined };
        return isRowRepo ? base : { ...base, main, folder: main, worktree: undefined, space: undefined, folderName: undefined };
      })();
      const pickedSpace = isWorktree ? null : isRowRepo ? space : this.repoSpace(repo);
      rememberRepo();
      const known = agents().map((a) => a.address);
      /** @param {string} words */
      const promptOf = (words) => (asLead ? getLeadPrompt({ task: words, brief: this.leadBrief }) : words);
      // With images, Claude starts with no prompt (isPromptLater) and gets it after them. With images
      // or as a lead, gh44-omnia reports the folder it started in under rowId (SHARED_KEYS.rowStarted),
      // which finds the agent.
      const rowId = images || asLead ? this.boxId : null;
      if (asLead) request({ kind: "watchLead", known, rowId });
      if (images) request({ kind: "deliverImages", known, rowId, images: { ...images, text: promptOf(images.text) } });
      setShared(store, { skill, target, role, isBackground, isWorktree, prompt: images ? "" : promptOf(task), isPromptLater: Boolean(images), rowId, space: pickedSpace });
      run("gh44-omnia.start-row");
      closeOverlay(props().overlay);
      return;
    }
    rememberRepo();
    request({ kind: "newAgent", asLead, plan, name, isNamed: !task, task, images, place });
    closeOverlay(props().overlay);
  }

  // Opens the Omnia panel's select menu under the pressed part (its box from the mouse down). Its
  // pick comes back in store, tagged with this box (syncPicks).
  /** @param {{ store: string, key: "repo" | "lead" | "checkout" | "machine" | "machineSpace", title: string, value: string, options?: { value: string, label: string }[], groups?: { title: string, options: { value: string, label: string }[] }[], anchor: any }} params */
  openPick({ store, key, title, value, options = [], groups = [{ title, options }], anchor }) {
    setShared(store, { value, box: this.boxId });
    this.taken[key] = value;
    const extra = groups.length > 1 ? groups.reduce((sum, g) => sum + (g.title ? PICK_MENU.title : PICK_MENU.line), 0) : 0;
    const rows = groups.reduce((sum, g) => sum + g.options.length, 0);
    const height = Math.min(PICK_MENU.max, rows * PICK_MENU.row + extra + PICK_MENU.padding + PICK_MENU.search);
    const at = this.popupAt({ anchor, width: PICK_MENU.width, height });
    openOverlay({
      mod: "gh44-omnia", kind: "popup", width: PICK_MENU.width, height, at,
      props: { menu: { store, groups: groups.map((g) => ({ ...g, field: "value", isMulti: false })), anchor, align: "left", height } },
    });
  }

  // The repo menu: this mod's own popup (pins and folders that fold), under the pressed part.
  /** @param {any} anchor */
  openRepoMenu(anchor) {
    const value = this.newAgentRepo();
    setShared(REPO_PICK_STORE, { value, box: this.boxId });
    this.taken.repo = value;
    // Auto, then each group's header and (unless folded) its repos, as renderRepoMenu draws them.
    const { pinned, collapsed } = getNewAgentSettings();
    const groups = getRepoMenu({ listed: this.listedRepos, spaceRepos: readSpaceRepos(), pinned, collapsed });
    const children = [REPO_MENU.row, ...groups.flatMap((g) => [REPO_MENU.header, ...(g.isCollapsed ? [] : g.repos.map(() => REPO_MENU.row))])];
    const height = getMenuHeight({ children, max: REPO_MENU_BOX.height });
    const at = this.popupAt({ anchor, width: REPO_MENU_BOX.width, height });
    openOverlay({ mod: "gh44-agents", kind: "popup", width: REPO_MENU_BOX.width, height, at, props: { repoMenu: { value, listed: this.listedRepos, box: this.boxId } } });
  }

  // Where a picker opens: under its part (flipped above when only that fits), inside the window.
  /** @param {{ anchor: import("./newAgent.js").PartBox | null, width: number, height: number }} params */
  popupAt({ anchor, width, height }) {
    return getPopupAt({ anchor, width, height, viewport: this.viewport ?? null });
  }

  // Keeps a part's box from the pointer (a press on it or anywhere else, a move over it), on the
  // view, not in a render's closure: the box redraws as agents change, between a press and its click.
  /** @param {any} el @param {string} id */
  rememberPart(el, id) {
    /** @param {import("gpui-kit").MouseButtonEvent | import("gpui-kit").MouseMoveEvent} e */
    const keep = (e) => {
      const box = toPartBox(e);
      if (box) this.partBoxes[id] = box;
    };
    return el.on_mouse_move(keep).on_mouse_down_out(keep);
  }

  // A chip in the Tab order: its focus ring, and ↵, Space or ↓ open its picker.
  /** @param {any} el @param {any} t @param {{ stop: "machine" | "machineSpace" | "repo" | "checkout" | "type", store: string, onOpen: (anchor: any, cx: import("gpui-kit").Context) => void, partId: string }} params */
  focusChip(el, t, { stop, store, onOpen, partId }) {
    const handle = this.stops[stop];
    return el.track_focus(handle).border(1).border_color(handle.is_focused() ? t.accent : NO_RING)
      .on_key_down((e, cx) => {
        if (!CHIP_OPEN_KEYS.includes(e.key)) return;
        cx.stop_propagation();
        this.openedFrom = { stop, store };
        onOpen(this.partBoxes[partId] ?? null, cx);
      });
  }

  // A part of the destination line: an icon, its text and, when it is a pick, a chevron. The repo's
  // is boxed. onOpen gets the part's box from its mouse down.
  // mark: an element in place of the icon (the agent's own program icon). trail: an element after the text.
  // focus: the chip's place in the Tab order (focusChip).
  /** @param {any} t @param {{ id: string, iconPath: string, mark?: any, text: string, trail?: any, color?: string | null, iconColor?: string | null, isBoxed?: boolean, isShrinking?: boolean, isMono?: boolean, onOpen?: ((anchor: any, cx: import("gpui-kit").Context) => void) | null, tip?: string | null, focus?: { stop: "machine" | "machineSpace" | "repo" | "checkout" | "type", store: string } | null }} params */
  destPart(t, { id, iconPath, mark = null, text, trail = null, color = null, iconColor = null, isBoxed = false, isShrinking = false, isMono = false, onOpen = null, tip = null, focus = null }) {
    const partId = `dest-${id}`;
    const isFocused = Boolean(focus) && this.stops[focus?.stop ?? "repo"].is_focused();
    return h_flex().id(partId).h(26).px(8).gap(6).items_center().rounded(6)
      .when(isShrinking, (el) => el.flex_shrink(1).min_w(0))
      .when(!isShrinking, (el) => el.flex_none())
      .when(Boolean(focus && onOpen), (el) => this.focusChip(el, t, { stop: focus?.stop ?? "repo", store: focus?.store ?? "", onOpen: onOpen ?? (() => {}), partId }))
      .when(isBoxed, (el) => el.border(1).border_color(isFocused ? t.accent : t.input).bg(t.background).font_medium())
      .when(Boolean(onOpen), (el) => this.rememberPart(el, partId).cursor_pointer().hover((s) => (isBoxed ? s.border_color(t.muted) : s.bg(t.selected)))
        .on_mouse_down("left", (e, cx) => {
          const box = toPartBox(e);
          if (box) this.partBoxes[partId] = box;
          cx.stop_propagation();
        })
        .on_click((_e, cx) => { cx.stop_propagation(); this.openedFrom = null; onOpen?.(this.partBoxes[partId] ?? null, cx); }))
      .when(Boolean(tip), (el) => el.tooltip(tip ?? ""))
      .child(mark ?? svg(iconPath).size(13).flex_none().text_color(iconColor ?? color ?? t.dim))
      .child((trail ? div().flex_none() : div().min_w(0).truncate()).text_size(isMono ? 11.5 : 12.5).when(isMono, (el) => el.font_family(MONO_FONT)).text_color(color ?? t.foreground).child(text))
      .when(Boolean(trail), (el) => el.child(trail))
      .when(Boolean(onOpen), (el) => el.child(svg(icon("chevron")).size(10).flex_none().text_color(t.unknown)));
  }

  /** @param {any} t */
  destSep(t, text) {
    return div().flex_none().px(1).text_size(12).text_color(t.unknown).child(text);
  }

  // The checkout picker, with the repo's worktrees read fresh first.
  /** @param {{ anchor: any, cx: import("gpui-kit").Context }} params */
  openCheckoutPick({ anchor, cx }) {
    const { mainFolder } = this.checkoutState();
    cx.spawn(async (/** @type {import("gpui-kit").AsyncContext} */ cx) => {
      if (mainFolder) await this.loadWorktrees(mainFolder);
      const { value, options } = this.checkoutState();
      const t = theme();
      const withIcons = options.map((o) => ({ ...o, icon: checkoutIcon(o.value), iconColor: o.value === LEAD_CHECKOUT ? t.ansi3 : null }));
      this.openPick({ store: CHECKOUT_PICK_STORE, key: "checkout", title: "Checkout", value, options: withIcons, anchor });
      cx.notify();
    });
  }

  // The checkout part: the lead's, the main checkout or an existing worktree as a pick; a new
  // worktree as its branch, typed in place, with the pick beside it.
  /** @param {any} t @param {{ value: string, worktree: import("./newAgent.js").RepoWorktree | null }} checkout */
  checkoutPart(t, { value, worktree }) {
    /** @param {any} anchor @param {import("gpui-kit").Context} cx */
    const onOpen = (anchor, cx) => this.openCheckoutPick({ anchor, cx });
    const focus = { stop: /** @type {const} */ ("checkout"), store: CHECKOUT_PICK_STORE };
    if (value === NEW_WORKTREE) {
      const partId = "dest-worktree";
      const pick = div().id("worktree-pick").role("button").accessibility_label("Checkout").tooltip("Checkout")
        .size(20).flex_none().flex().items_center().justify_center().rounded(4).text_color(t.dim).cursor_pointer()
        .hover((s) => s.bg(t.selected).text_color(t.foreground))
        .on_mouse_down("left", (e, cx) => {
          const box = toPartBox(e);
          if (box) this.partBoxes[partId] = box;
          cx.stop_propagation();
        })
        .on_click((_e, cx) => { cx.stop_propagation(); onOpen(this.partBoxes[partId] ?? null, cx); })
        .child(svg(icon("chevron")).size(10));
      return h_flex().id("dest-worktree").h(26).pl(8).pr(3).gap(6).flex_shrink(1).min_w(0).items_center().rounded(6).bg(`${t.accent}1F`)
        .child(svg(icon("worktree-new")).size(13).flex_none().text_color(t.accent))
        .child(div().id("worktree-branch").w(150).flex_shrink(1).min_w(60).tooltip("Branch name; empty: named for you").on_mouse_down("left", stop)
          .child(Input.new(this.branchInput).w_full().font_family(MONO_FONT).text_size(11.5).text_color(t.foreground)))
        .child(this.rememberPart(this.focusChip(pick, t, { ...focus, onOpen, partId }), partId));
    }
    if (worktree) return this.destPart(t, { id: "checkout", iconPath: checkoutIcon(value), text: worktree.branch, isMono: true, isShrinking: true, onOpen, focus });
    return this.destPart(t, {
      id: "checkout", iconPath: checkoutIcon(value), iconColor: value === LEAD_CHECKOUT ? t.ansi3 : null,
      text: value === LEAD_CHECKOUT ? "lead's checkout" : "main checkout", onOpen, focus,
    });
  }

  // Where it starts: repo / checkout → the agent type, then the folder, where it opens and why each part is what it is.
  /** @param {any} t */
  destination(t) {
    const { space } = props().newAgent;
    const machine = this.machine;
    const plan = this.newAgentPlan();
    const repo = this.newAgentRepo();
    const isAuto = repo === AUTO_REPO;
    const { asLead, lead } = this.newAgentLead();
    const checkout = this.checkoutState();
    const isWorktree = checkout.value !== MAIN_CHECKOUT && checkout.value !== LEAD_CHECKOUT;
    const spaceName = (/** @type {string | null} */ id) => spaces().find((x) => x.id === id)?.name ?? null;
    const opensKind = plan?.kind ?? (lead ? "child" : this.rowStart ? "row" : "work");
    const rowSpace = this.rowStart ? (this.isRowRepoChanged() ? this.repoSpace(repo) : space) : null;
    const opens = getOpensLabel({
      kind: opensKind, leadName: lead?.name ?? null, machineName: machine ? machineName(machine) : null, isWorktree,
      spaceName: opensKind === "tab" && plan?.kind === "tab" ? spaceName(plan.space) : opensKind === "row" ? spaceName(rowSpace) ?? spaceName(focused()?.space ?? null) : null,
    });
    const claude = this.claudeProgram();
    // Machine first: this computer or a connected one.
    const machinePart = this.destPart(t, {
      id: "machine", iconPath: icon(machine ? "server" : "laptop"), text: machineName(machine), isBoxed: true,
      onOpen: (anchor) => this.openMachinePick(anchor), focus: { stop: "machine", store: MACHINE_PICK_STORE },
    });
    if (machine) {
      // Another machine: one of its open spaces (a new tab there) or a new space; an agent, no lead.
      const machineSpace = this.liveMachineSpace();
      const spacePart = this.destPart(t, {
        id: "machine-space", iconPath: icon(machineSpace ? "repo" : "plus"), text: machineSpace?.name ?? "New space", isBoxed: true, isShrinking: true,
        onOpen: (anchor) => this.openMachineSpacePick(anchor), focus: { stop: "machineSpace", store: MACHINE_SPACE_PICK_STORE },
      });
      const where = machineSpace ? `new tab in ${machineSpace.name}` : opens;
      return v_flex().flex_none().px(12).py(10).gap(6).rounded(8).border(1).border_color(t.border).bg(t.hover)
        .child(h_flex().gap(4).items_center().min_w(0)
          .child(machinePart)
          .child(this.destSep(t, "/"))
          .child(spacePart)
          .child(this.destSep(t, "→"))
          .child(this.destPart(t, { id: "opens", iconPath: icon("agent"), mark: this.agentIcon(t, { program: claude, size: TYPE_CHIP_ICON, tier: "inline" }), text: "Agent" })))
        .child(h_flex().gap(10).pl(2).items_center().min_w(0)
          .child(div().flex_1().min_w(0).truncate().font_family(MONO_FONT).text_size(11).text_color(t.dim)
            .child(machineSpace?.folder || "its home folder"))
          .child(h_flex().flex_none().gap(4).text_size(10.5).text_color(t.unknown)
            .child("opens as").child(div().text_color(t.dim).child(where))));
    }
    const typePart = this.typePart(t, {
      program: claude, asLead, lead,
      onOpen: (anchor) => this.openTypeMenu({ anchor, value: asLead ? AGENT_TYPE.lead : lead?.address ?? AGENT_TYPE.agent, repo }),
    });
    const leadCwd = lead ? panes().find((p) => p.terminal === lead.address)?.cwd ?? null : null;
    const folder = checkout.value === LEAD_CHECKOUT ? leadCwd : checkout.worktree?.folder ?? (isAuto ? leadCwd : checkout.mainFolder);
    const path = isAuto && !lead ? "Claude picks the repo from the task" : folder ? shortenHome({ path: folder, userHome: home() }) : "";
    const hints = this.destHints(t, { repo, checkout });
    // A raised surface, lighter than the box, so the destination reads as one thing.
    return v_flex().flex_none().px(12).py(10).gap(6).rounded(8).border(1).border_color(t.border).bg(t.hover)
      .child(h_flex().gap(4).items_center().min_w(0)
        .child(machinePart)
        .child(this.destSep(t, "/"))
        .child(this.destPart(t, {
          id: "repo", iconPath: isAuto ? chromeIcon("search") : icon("repo"), text: isAuto ? "Auto" : repo, isBoxed: true,
          onOpen: (anchor) => this.openRepoMenu(anchor), tip: isAuto ? "Claude picks the repo from the task" : null,
          focus: { stop: "repo", store: REPO_PICK_STORE },
        }))
        .child(this.destSep(t, "/"))
        .child(this.checkoutPart(t, checkout))
        .child(this.destSep(t, "→"))
        .child(typePart))
      .child(h_flex().gap(10).pl(2).items_center().min_w(0)
        .child(div().flex_1().min_w(0).truncate().font_family(MONO_FONT).text_size(11).text_color(t.dim)
          .child(checkout.value === NEW_WORKTREE && folder ? `new worktree of ${path}` : path))
        .child(h_flex().flex_none().gap(4).text_size(10.5).text_color(t.unknown)
          .child("opens as").child(div().text_color(t.dim).child(opens))
          .children(hints)));
  }

  // Claude's program, for its icon: the agents list's rows show it.
  claudeProgram() {
    return agents().find((a) => a.program?.key === "claude")?.program ?? null;
  }

  // The agent type part, as the agents list shows that agent: "Agent", a crowned "Lead" (set lower,
  // so its crown stays in the chip), or a sub-agent's smaller icon with "Under 👑 <lead>": only the
  // lead's name gets cut, and the chip's tip says it whole.
  /** @param {any} t @param {{ program: any, asLead: boolean, lead: { name: string } | null, onOpen: (anchor: any) => void }} params */
  typePart(t, { program, asLead, lead, onOpen }) {
    const focus = { stop: /** @type {const} */ ("type"), store: LEAD_PICK_STORE };
    if (!lead) {
      const mark = div().flex_none().pt(asLead ? 4 : 0).child(this.agentIcon(t, { program, isLead: asLead, size: TYPE_CHIP_ICON, tier: "inline" }));
      return this.destPart(t, { id: "opens", iconPath: icon("agent"), mark, text: asLead ? "Lead" : "Agent", onOpen, focus });
    }
    const trail = h_flex().flex_shrink(1).min_w(0).gap(4).items_center()
      .child(svg(icon("crown")).size(LEAD_CROWN).flex_none().text_color(crownColor(t)))
      .child(div().min_w(0).max_w(LEAD_NAME_MAX).truncate().text_size(12.5).text_color(t.foreground).child(lead.name));
    return this.destPart(t, {
      id: "opens", iconPath: icon("agent"), mark: this.agentIcon(t, { program, size: SUB_AGENT_ICON - 1, tier: "inline" }), text: "Under",
      color: t.muted, trail, isShrinking: true, onOpen, focus, tip: `Under ${lead.name}`,
    });
  }

  // A repo's mark: its first letters on a tint of a theme color picked by its name.
  /** @param {any} t @param {string} repo */
  repoMonogram(t, repo) {
    const hues = [t.ansi4, t.ansi2, t.ansi3, t.ansi5, t.ansi6, t.ansi1];
    const color = hues[[...repo].reduce((n, c) => n + c.charCodeAt(0), 0) % hues.length];
    const parts = repo.split(/[-_.]/).filter(Boolean);
    const letters = (parts.length > 1 ? `${parts[0][0]}${parts[1][0]}` : repo.slice(0, 2)).toUpperCase();
    return div().size(16).flex_none().flex().items_center().justify_center().rounded(4).bg(`${color}2E`)
      .font_family(MONO_FONT).text_size(8.5).font_semibold().text_color(color).child(letters);
  }

  // The last starts, a section of its own: a click fills in where it ran (machine, repo or space,
  // checkout, Agent or Lead), never the task; × forgets one, Clear forgets them all.
  /** @param {any} t */
  recentStarts(t) {
    const starts = getNewAgentSettings().recentStarts.slice(0, RECENT_SHOWN);
    if (starts.length === 0) return null;
    const open = new Set(readSpaceRepos().map((s) => s.repo));
    return v_flex().flex_none().gap(6)
      .child(h_flex().items_center().text_size(10.5)
        .child(div().flex_1().text_color(t.dim).child("Recent"))
        .child(div().id("recent-clear").px(4).rounded(4).text_color(t.dim).cursor_pointer().hover((s) => s.text_color(t.foreground))
          .on_mouse_down("left", stop)
          .on_click((_e, cx) => { void changeNewAgentFile({ kind: "clearRecent" }).then(() => cx.notify()); })
          .child("Clear")))
      .child(h_flex().gap(6).items_center().min_w(0)
        .children(starts.map((start, i) => {
          const key = getRecentStartKey(start);
          const live = start.machine && start.space ? spaces().find((x) => x.id === start.space) ?? null : null;
          const place = start.machine ? live?.name ?? start.label ?? "new space" : start.repo;
          const text = start.machine ? `${machineName(start.machine)} · ${place}` : place;
          const isOpen = start.machine ? Boolean(live) || !start.space : open.has(start.repo);
          const isOn = this.isRecentStartShown(start);
          const handle = this.recentStops[i];
          /** @param {import("gpui-kit").Context} cx */
          const handlePick = (cx) => { this.pickRecentStart(start); cx.notify(); };
          return h_flex().id(`recent-${key}`).track_focus(handle).tooltip(this.recentStartTip(start, text))
            .on_key_down((e, cx) => { if (e.key === "enter" || e.key === "space") { cx.stop_propagation(); handlePick(cx); } }).h(26).pl(5).pr(2).gap(6).flex_shrink(1).min_w(0).items_center().rounded(6).border(1)
            .border_color(handle.is_focused() ? t.accent : isOn ? t.input : t.border).bg(isOn ? t.selected : t.popover).cursor_pointer()
            .hover((s) => s.bg(t.hover))
            .on_mouse_down("left", stop)
            .on_click((_e, cx) => handlePick(cx))
            .child(start.machine ? svg(icon("server")).size(12).flex_none().text_color(t.dim) : this.repoMonogram(t, start.repo))
            .child(div().min_w(0).max_w(150).truncate().text_size(12).text_color(isOn ? t.foreground : t.muted).child(text))
            .when(start.type === "lead", (el) => el.child(svg(icon("crown")).size(10).flex_none().text_color(crownColor(t))))
            .when(start.checkout === "worktree", (el) => el.child(svg(icon("worktree-new")).size(10).flex_none().text_color(t.accent)))
            .when(isOpen, (el) => el.child(div().size(5).flex_none().rounded(3).bg(t.done)))
            .child(div().id(`recent-x-${key}`).role("button").accessibility_label(`Forget ${text}`).tooltip("Forget")
              .size(18).flex_none().flex().items_center().justify_center().rounded(4).text_color(t.unknown)
              .hover((s) => s.bg(t.raised).text_color(t.foreground))
              .on_mouse_down("left", stop)
              .on_click((_e, cx) => { cx.stop_propagation(); void changeNewAgentFile({ kind: "removeStart", key }).then(() => cx.notify()); })
              .child(svg(icon("x")).size(9)));
        })));
  }

  /** @param {import("./newAgent.js").RecentStart} start @param {string} text */
  recentStartTip(start, text) {
    const how = [start.type === "lead" ? "Lead" : "Agent", ...(start.machine ? [] : [start.checkout === "worktree" ? "new worktree" : "main checkout"])];
    return `${text} · ${how.join(", ")}`;
  }

  // The box shows what this start would fill in.
  /** @param {import("./newAgent.js").RecentStart} start */
  isRecentStartShown(start) {
    if ((start.machine ?? null) !== this.machine) return false;
    if (start.machine) return (this.liveMachineSpace()?.id ?? null) === (start.space && spaces().some((x) => x.id === start.space) ? start.space : null);
    const isWorktree = this.checkoutState().value === NEW_WORKTREE;
    return this.newAgentRepo() === start.repo && isWorktree === (start.checkout === "worktree") && this.isLead === (start.type === "lead");
  }

  // Fills in where a recent start ran: its machine, then its space there or its repo and checkout,
  // and Agent or Lead. A space since closed: a new space on that machine.
  /** @param {import("./newAgent.js").RecentStart} start */
  pickRecentStart(start) {
    this.pickMachine(start.machine);
    if (start.machine) {
      this.machineSpace = start.space && spaces().some((x) => x.id === start.space) ? start.space : null;
      return;
    }
    this.pickRepo(start.repo);
    this.checkoutPick = start.checkout === "worktree" ? NEW_WORKTREE : MAIN_CHECKOUT;
    this.leadValue = start.type === "lead" ? AGENT_TYPE.lead : AGENT_TYPE.agent;
  }

  // The box's Tab order: task, + and / (the task's bar), repo, checkout (a new worktree's branch,
  // then its pick), agent type, the Recent starts, Cancel, Start. On another machine: task, + and /,
  // machine, space, Recent, Cancel, Start.
  boxStops() {
    const machine = this.machine;
    /** @param {import("gpui-kit").FocusHandle} h */
    const of = (h) => ({ focus: () => h.focus(), isFocused: () => h.is_focused() });
    const task = { focus: () => this.taskInput.focus(), isFocused: () => Boolean(this.isTaskFocused) };
    const footer = [of(this.stops.cancel), of(this.stops.start)];
    const bar = [of(this.stops.plus), of(this.stops.slash)];
    const recentCount = Math.min(RECENT_SHOWN, getNewAgentSettings().recentStarts.length);
    const recent = this.recentStops.slice(0, recentCount).map(of);
    if (machine) return [task, ...bar, of(this.stops.machine), of(this.stops.machineSpace), ...recent, ...footer];
    const isNewWorktree = this.checkoutState().value === NEW_WORKTREE;
    const branch = { focus: () => this.branchInput.focus(), isFocused: () => Boolean(this.isBranchFocused) };
    return [
      task, ...bar, of(this.stops.machine), of(this.stops.repo), ...(isNewWorktree ? [branch] : []), of(this.stops.checkout), of(this.stops.type),
      ...recent, ...footer,
    ];
  }

  /** @param {boolean} isBack */
  moveBoxFocus(isBack) {
    const stops = this.boxStops();
    const next = getTabStep({ index: stops.findIndex((s) => s.isFocused()), isBack, count: stops.length });
    stops[next]?.focus();
  }

  renderNewAgent(t) {
    const isMachine = Boolean(this.machine);
    const model = readModel({ isCollapsed: false });
    this.model = model;
    this.syncPicks();
    if (!isMachine) this.syncPrRepo();
    this.syncBranch();
    const block = this.newAgentBlock();
    const recent = this.recentStarts(t);
    // The window's size, for where pickers fit (getPopupAt).
    // GPUI's window global (viewport_size), not herdr's imported window() (platform, titlebar, focus).
    const gpuiWindow = /** @type {any} */ (globalThis).window;
    this.viewport = typeof gpuiWindow?.viewport_size === "function" ? gpuiWindow.viewport_size() : null;
    /** @param {boolean} isBack @param {import("gpui-kit").Context} cx */
    const handleTab = (isBack, cx) => { this.moveBoxFocus(isBack); cx.notify(); };
    return v_flex().id("new-agent").w_full().p(16).gap(12).bg(t.popover).text_size(12.5)
      .key_context(BOX_CONTEXT)
      .on_action("box-next", (_e, cx) => handleTab(false, cx))
      .on_action("box-prev", (_e, cx) => handleTab(true, cx))
      .on_action("attach-menu", (_e, cx) => { if (this.plus) this.closePlusMenu(); else this.openPlusMenu(); cx.notify(); })
      .when(!isMachine, (el) => el
        .on_action("attach-files", (_e, cx) => this.attachFiles(cx))
        .on_action("attach-folder", (_e, cx) => this.attachFolder(cx))
        .on_action("attach-link", (_e, cx) => { this.closePlusMenu(); this.insertTrigger({ trigger: "#", cx }); cx.notify(); }))
      .on_window_mouse_move((e, cx) => {
        if (!this.taskDrag) return;
        if (e.pressed_button !== "left") { this.taskDrag = null; cx.notify(); return; }
        this.handleTaskDrag({ y: e.position.y });
        cx.notify();
      })
      .on_window_mouse_up("left", (_e, cx) => { if (this.taskDrag) { this.taskDrag = null; cx.notify(); } })
      .child(this.boxHeader(t, {
        title: this.isLead ? "New lead" : "New agent",
        // Claude's own icon, as a running Claude agent's row shows it.
        mark: this.agentIcon(t, { program: agents().find((a) => a.program?.key === "claude")?.program ?? null, isLead: this.isLead }),
      }))
      .child(this.taskField(t))
      .child(this.destination(t))
      .when(Boolean(recent), (el) => el.child(recent?.mt(4)))
      .child(this.boxFooter(t, { hint: block ?? "", label: "Start ↵", isReady: !block, onSave: () => this.handleNewAgent(), stops: this.stops }));
  }

  // The repo menu (props().repoMenu): Auto first, the pinned repos, then each folder's, which folds.
  // A search shows every match, folded or not; ↵ picks the first. The pin on a row pins it.
  /** @param {import("gpui-kit").Context} cx */
  initRepoMenu(cx) {
    this.repoSearch = InputState.new({ placeholder: "Search repos" });
    // The highlighted row: the pick at first, the top match after a search.
    this.repoIndex = -1;
    this.repoSearch.on("change", (_e, cx) => { this.repoIndex = 0; cx.notify(); });
    cx.bind_keys(PICK_KEYS);
    this.repoSearch.focus();
    this.repoMenuScroll = ScrollHandle.new();
    cx.spawn(async (/** @type {import("gpui-kit").AsyncContext} */ cx) => {
      await loadNewAgentSettings();
      cx.notify();
    });
  }

  // The repos a search shows, in menu order.
  repoMenuRepos() {
    const query = this.repoSearch.value().trim().toLowerCase();
    const { listed } = props().repoMenu;
    const { pinned } = getNewAgentSettings();
    const groups = getRepoMenu({ listed, spaceRepos: readSpaceRepos(), pinned, collapsed: [] });
    const all = [AUTO_REPO, ...groups.flatMap((g) => g.repos)];
    return query ? all.filter((r) => (r === AUTO_REPO ? "auto" : r).toLowerCase().includes(query)) : all;
  }

  /** @param {string} repo */
  handlePickRepo(repo) {
    setShared(REPO_PICK_STORE, { value: repo, box: props().repoMenu.box });
    this.closePicker(REPO_PICK_STORE);
  }

  // Closes this picker and tells the box, which puts the keyboard back on the chip it opened from.
  /** @param {string} store */
  closePicker(store) {
    setShared(SHARED_KEYS.pickClosed, { store, at: Date.now() });
    closeOverlay(props().overlay);
  }

  /** @param {any} t @param {{ repo: string, isPinned: boolean, isOpen: boolean, isActive?: boolean }} params */
  repoMenuRow(t, { repo, isPinned, isOpen, isActive = false }) {
    const isAuto = repo === AUTO_REPO;
    const isOn = repo === props().repoMenu.value;
    return h_flex().id(`repo-${repo}`).h(28).flex_none().pl(9).pr(4).gap(8).items_center().rounded(6).cursor_pointer()
      .bg(isOn ? t.selected : isActive ? t.hover : t.popover).hover((s) => s.bg(t.selected))
      .on_click(() => this.handlePickRepo(repo))
      .child(svg(isAuto ? chromeIcon("search") : icon("repo")).size(12).flex_none().text_color(t.dim))
      .child(div().flex_1().min_w(0).truncate().text_color(t.foreground).child(isAuto ? "Auto" : repo))
      .when(isAuto, (el) => el.child(div().flex_none().pr(5).text_size(10.5).text_color(t.dim).child("Claude picks")))
      .when(isOpen, (el) => el.child(div().size(5).flex_none().rounded(3).bg(t.done).mr(2)))
      .when(!isAuto, (el) => el.child(div().id(`pin-${repo}`).role("button").accessibility_label(isPinned ? `Unpin ${repo}` : `Pin ${repo}`)
        .tooltip(isPinned ? "Unpin" : "Pin").size(22).flex_none().flex().items_center().justify_center().rounded(5)
        .text_color(isPinned ? t.accent : t.unknown).hover((s) => s.bg(t.hover).text_color(isPinned ? t.accent : t.foreground))
        .on_click((_e, cx) => { cx.stop_propagation(); void changeNewAgentFile({ kind: "togglePin", repo }).then(() => cx.notify()); })
        .child(svg(icon("pin")).size(12))));
  }

  /** @param {any} t */
  renderRepoMenu(t) {
    const query = this.repoSearch.value().trim();
    const { listed } = props().repoMenu;
    const { pinned, collapsed } = getNewAgentSettings();
    const spaceRepos = readSpaceRepos();
    const open = new Set(spaceRepos.map((s) => s.repo));
    const matches = new Set(this.repoMenuRepos());
    const groups = getRepoMenu({ listed, spaceRepos, pinned, collapsed });
    // The rows ↑↓ reach, in order, each with its place among the list's children (for scrolling).
    /** @type {{ repo: string, child: number }[]} */
    const pickable = [];
    /** @type {({ kind: "repo", repo: string, isPinned: boolean, isOpen: boolean } | { kind: "header", el: any })[]} */
    const rows = [];
    /** @param {{ repo: string, isPinned: boolean, isOpen: boolean }} row */
    const addRow = (row) => {
      pickable.push({ repo: row.repo, child: rows.length });
      rows.push({ kind: "repo", ...row });
    };
    if (matches.has(AUTO_REPO)) addRow({ repo: AUTO_REPO, isPinned: false, isOpen: false });
    for (const g of groups) {
      const shown = g.repos.filter((r) => matches.has(r));
      if (shown.length === 0) continue;
      const isFolded = g.isCollapsed && !query;
      const header = h_flex().id(`group-${g.title}`).h(24).flex_none().mt(4).px(9).gap(5).items_center().rounded(5).text_size(10.5).text_color(t.dim)
        .when(g.isFolder, (el) => el.cursor_pointer().hover((s) => s.text_color(t.foreground))
          .on_click((_e, cx) => { void changeNewAgentFile({ kind: "toggleFolder", folder: g.title }).then(() => cx.notify()); }))
        .when(g.isFolder, (el) => el.child(svg(icon(isFolded ? "chevron-right" : "chevron")).size(10).flex_none()))
        .when(!g.isFolder, (el) => el.child(svg(icon("pin")).size(10).flex_none()))
        .child(div().flex_1().min_w(0).truncate().child(g.title))
        .when(isFolded, (el) => el.child(div().flex_none().font_family(MONO_FONT).text_color(t.unknown).child(String(shown.length))));
      rows.push({ kind: "header", el: header });
      if (!isFolded) for (const repo of shown) addRow({ repo, isPinned: pinned.includes(repo), isOpen: open.has(repo) });
    }
    if (this.repoIndex < 0) this.repoIndex = Math.max(0, pickable.findIndex((r) => r.repo === props().repoMenu.value));
    this.repoIndex = Math.min(this.repoIndex, Math.max(0, pickable.length - 1));
    const active = pickable[this.repoIndex]?.repo ?? null;
    const els = rows.map((r) => (r.kind === "repo" ? this.repoMenuRow(t, { ...r, isActive: r.repo === active }) : r.el));
    /** @param {number} step @param {import("gpui-kit").Context} cx */
    const move = (step, cx) => {
      this.repoIndex = getMenuStep({ index: this.repoIndex, step, count: pickable.length });
      const row = pickable[this.repoIndex];
      if (row) this.repoMenuScroll.scroll_to_item(row.child);
      cx.notify();
    };
    return v_flex().id("repo-menu").size_full().p(6).gap(6).bg(t.popover).text_size(12.5)
      .key_context(SHARED_KEYS.pickContext)
      .on_action("pick-prev", (_e, cx) => move(-1, cx))
      .on_action("pick-next", (_e, cx) => move(1, cx))
      .on_action("pick-enter", () => { if (active) this.handlePickRepo(active); })
      .on_action("pick-close", () => this.closePicker(REPO_PICK_STORE))
      .child(h_flex().h(30).flex_none().px(8).gap(6).items_center().rounded(6).border(1).border_color(t.input).bg(t.background)
        .child(svg(chromeIcon("search")).size(13).text_color(t.dim))
        .child(Input.new(this.repoSearch).flex_1().text_size(12).text_color(t.foreground)))
      .child(v_flex().id("repo-list").flex_1().min_h(0).overflow_y_scroll().track_scroll(this.repoMenuScroll)
        .children(els.length ? els : [div().px(9).py(6).text_color(t.dim).child("No repo matches")]));
  }

  // The agent type menu (props().typeMenu): a small agents list. Agent and Lead with the icons the
  // list shows, then "Under a lead" with this computer's leads on the list's tree lines, each with its
  // status, how many agents it has and, from another repo, its repo. The picked lead shows the new
  // agent under it. A search filters; ↑↓ move, ↵ picks, Esc closes.
  /** @param {{ anchor: any, value: string, repo: string }} params */
  openTypeMenu({ anchor, value, repo }) {
    setShared(LEAD_PICK_STORE, { value, box: this.boxId });
    this.taken.lead = value;
    const { items, leadCount } = getLeadMenu({ repo, leads: this.typeMenuLeads(repo).map((l) => l.lead) });
    // The list's children as renderTypeMenu draws them: Agent, Lead, the line, the header, then each
    // lead (crowned; the picked one with its preview under it) or the no-lead note.
    const leads = items.filter((i) => i.kind === "under").map((i) => TYPE_MENU.crownRow + (i.value === value ? TYPE_MENU.preview : 0));
    const children = [TYPE_MENU.row, TYPE_MENU.crownRow, TYPE_MENU.line, TYPE_MENU.header, ...(leadCount ? leads : [TYPE_MENU.note])];
    const height = getMenuHeight({ children, rowGap: TYPE_MENU.rowGap, max: TYPE_MENU.max });
    const at = this.popupAt({ anchor, width: TYPE_MENU.width, height });
    openOverlay({ mod: "gh44-agents", kind: "popup", width: TYPE_MENU.width, height, at, props: { typeMenu: { value, repo, box: this.boxId } } });
  }

  // This computer's leads for the type menu: each with its repo, its row in the list and its space.
  /** @param {string} repo */
  typeMenuLeads(repo) {
    const model = this.model ?? readModel({ isCollapsed: false });
    return model.leads.filter((l) => isLocal(l.address)).map((l) => ({
      lead: { address: l.address, name: l.name, repo: this.leadRepo(l) },
      agent: model.list.find((a) => a.address === l.address) ?? null,
      space: l.space, count: l.followers.length,
    }));
  }

  /** @param {import("gpui-kit").Context} cx */
  initTypeMenu(cx) {
    this.typeSearch = InputState.new({ placeholder: "Search" });
    this.typeSearch.on("change", (_e, cx) => { this.typeIndex = 0; cx.notify(); });
    this.typeHandle = cx.focus_handle();
    cx.bind_keys(PICK_KEYS);
    this.typeSearch.focus();
    this.typeScroll = ScrollHandle.new();
    // The keyboard starts on the picked row.
    const { value, repo } = props().typeMenu;
    this.model = readModel({ isCollapsed: false });
    this.typeIndex = Math.max(0, getLeadMenu({ repo, leads: this.typeMenuLeads(repo).map((l) => l.lead) }).items.findIndex((i) => i.value === value));
  }

  /** @param {string} value */
  handlePickType(value) {
    setShared(LEAD_PICK_STORE, { value, box: props().typeMenu.box });
    this.closePicker(LEAD_PICK_STORE);
  }

  // ↑↓ (wrapping), ↵ and Esc, from the search (PICK_KEYS) or the menu itself. children: each item's
  // place among the list's children, to scroll it into view.
  /** @param {{ key: "up" | "down" | "enter" | "escape", items: import("./newAgent.js").LeadMenuItem[], children: number[], cx: import("gpui-kit").Context }} params */
  handleTypeMenuKey({ key, items, children, cx }) {
    if (key === "escape") { this.closePicker(LEAD_PICK_STORE); return; }
    if (key === "enter") {
      if (items[this.typeIndex]) this.handlePickType(items[this.typeIndex].value);
      return;
    }
    this.typeIndex = getMenuStep({ index: this.typeIndex, step: key === "down" ? 1 : -1, count: items.length });
    if (children[this.typeIndex] !== undefined) this.typeScroll.scroll_to_item(children[this.typeIndex]);
    cx.notify();
  }

  // A type menu row: tinted with a tick when it is the pick, a hover tint where the keyboard is.
  // isCrowned: a taller row with its icon set lower, so the crown clears the row above.
  /** @param {any} t @param {{ id: string, isPicked: boolean, isActive: boolean, value: string, isCrowned?: boolean }} params */
  typeMenuRow(t, { id, isPicked, isActive, value, isCrowned = false }) {
    return h_flex().id(id).h(isCrowned ? TYPE_MENU.crownRow : TYPE_MENU.row).pt(isCrowned ? TYPE_MENU.crownPad : 0).flex_none().pl(9).pr(8).gap(8).items_center().rounded(6).cursor_pointer()
      .bg(isPicked ? t.selected : isActive ? t.hover : t.popover).hover((s) => s.bg(isPicked ? t.selected : t.hover))
      .on_click(() => this.handlePickType(value));
  }

  /** @param {any} t */
  typeTick(t) {
    return svg(icon("tick")).size(13).flex_none().text_color(t.accent);
  }

  /** @param {any} t */
  renderTypeMenu(t) {
    const { value, repo } = props().typeMenu;
    this.model = readModel({ isCollapsed: false });
    const program = this.claudeProgram();
    const byAddress = new Map(this.typeMenuLeads(repo).map((l) => [l.lead.address, l]));
    const { items, leadCount } = getLeadMenu({ repo, leads: [...byAddress.values()].map((l) => l.lead), query: this.typeSearch.value() });
    this.typeIndex = Math.min(this.typeIndex, Math.max(0, items.length - 1));
    const isActive = (/** @type {number} */ i) => i === this.typeIndex;
    const types = items.flatMap((item, i) => {
      if (item.kind === "under") return [];
      const isLead = item.kind === "lead";
      const isPicked = item.value === value;
      return [this.typeMenuRow(t, { id: `type-${item.kind}`, isPicked, isActive: isActive(i), value: item.value, isCrowned: isLead })
        .child(this.agentIcon(t, { program, isLead }))
        .child(div().flex_none().text_color(t.foreground).child(isLead ? "Lead" : "Agent"))
        .child(div().flex_1().min_w(0).truncate().text_size(11).text_color(t.unknown).child(isLead ? "plans and runs agents" : "works on its own"))
        .when(isPicked, (el) => el.child(this.typeTick(t)))];
    });
    const leadNodes = items.flatMap((item, i) => {
      if (item.kind !== "under") return [];
      const row = byAddress.get(item.value);
      const isPicked = item.value === value;
      const el = this.typeMenuRow(t, { id: `type-lead-${item.value}`, isPicked, isActive: isActive(i), value: item.value, isCrowned: true }).ml(12).pl(4)
        .child(this.agentBadge(t, row?.agent ?? null, { isLead: true }))
        .child(h_flex().flex_1().min_w(0).items_center()
          .child(div().flex_initial().min_w(0).truncate().text_color(isPicked ? t.foreground : t.muted).child(item.lead.name))
          .child(div().flex_none().ml(6).font_family(MONO_FONT).text_size(10.5).text_color(t.unknown).child(String(row?.count ?? 0))))
        .when(item.hasRepoTag, (el) => el.child(this.spaceTag(t, row?.space ?? "", item.lead.repo, !isPicked)))
        .when(isPicked, (el) => el.child(this.typeTick(t)));
      // The new agent, where it will land: a sub-agent under the picked lead.
      const preview = h_flex().h(26).ml(12).pl(8).pr(8).gap(8).flex_none().items_center().rounded(6).border(1)
        .border_color(`${t.accent}66`).bg(`${t.accent}12`).text_size(12)
        .child(this.agentIcon(t, { program, isChild: true, size: SUB_AGENT_ICON }))
        .child(div().flex_none().text_color(t.foreground).child("New agent"))
        .child(div().min_w(0).truncate().text_size(11).text_color(t.dim).child("· this one"));
      return [this.node([el, ...(isPicked ? [this.kids([this.node([preview], 13)], { color: t.accent, indent: 14 })] : [])], (TYPE_MENU.crownRow + TYPE_MENU.crownPad) / 2)];
    });
    const hasLeads = leadNodes.length > 0;
    const isEmpty = leadCount === 0 && !this.typeSearch.value().trim();
    const header = h_flex().h(24).mt(4).flex_none().px(9).gap(7).items_center().text_size(11.5).text_color(t.dim)
      .child(svg(icon("crown")).size(12).flex_none().text_color(crownColor(t)))
      .child(div().flex_none().child("Under a lead"))
      .when(leadCount > 0, (el) => el.child(div().flex_none().font_family(MONO_FONT).text_size(10.5).text_color(t.unknown).child(String(leadCount)))
        .child(div().flex_1())
        .child(div().flex_none().text_size(11).text_color(t.unknown).child("reports to it, opens beside it")));
    // Each lead is a child of the list on its own (the tree line runs on through the next), so ↑↓
    // can scroll it into view.
    const leadRows = leadNodes.map((n, i) => this.kids([n], { color: t.dim, indent: 14, isContinued: i < leadNodes.length - 1 }));
    const before = [
      ...types,
      ...(types.length && (hasLeads || isEmpty) ? [div().h(1).flex_none().my(4).mx(2).bg(t.border)] : []),
      ...(hasLeads || isEmpty ? [header] : []),
    ];
    // Where each item sits among the list's children: the types first, the leads after the header.
    const children = items.map((item, i) => (item.kind === "under" ? before.length + (i - types.length) : i));
    const rows = [
      ...before,
      ...leadRows,
      ...(isEmpty ? [div().flex_none().pl(28).pr(9).pt(2).pb(6).text_size(11).text_color(t.unknown).child("No lead running. Pick Lead above to start one.")] : []),
      ...(items.length === 0 ? [div().px(9).py(6).text_color(t.dim).child("No match")] : []),
    ];
    /** @param {"up" | "down" | "enter" | "escape"} key @param {import("gpui-kit").Context} cx */
    const handleKey = (key, cx) => this.handleTypeMenuKey({ key, items, children, cx });
    return v_flex().id("type-menu").track_focus(this.typeHandle).size_full().p(6).gap(6).bg(t.popover).text_size(12.5)
      .key_context(SHARED_KEYS.pickContext)
      .on_action("pick-prev", (_e, cx) => handleKey("up", cx))
      .on_action("pick-next", (_e, cx) => handleKey("down", cx))
      .on_action("pick-enter", (_e, cx) => handleKey("enter", cx))
      .on_action("pick-close", (_e, cx) => handleKey("escape", cx))
      .on_key_down((e, cx) => {
        if (e.key !== "up" && e.key !== "down" && e.key !== "enter" && e.key !== "escape") return;
        cx.stop_propagation();
        handleKey(e.key, cx);
      })
      .child(h_flex().h(30).flex_none().px(8).gap(6).items_center().rounded(6).border(1).border_color(t.input).bg(t.background)
        .child(svg(chromeIcon("search")).size(13).text_color(t.dim))
        .child(Input.new(this.typeSearch).flex_1().text_size(12).text_color(t.foreground)))
      .child(v_flex().id("type-list").flex_1().min_h(0).gap(1).overflow_y_scroll().track_scroll(this.typeScroll).children(rows));
  }
}
