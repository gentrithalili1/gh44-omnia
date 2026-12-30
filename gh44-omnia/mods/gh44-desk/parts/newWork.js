// The New work dialog (slice 6.1, desk.js renderNewWork, 03 §4.8): a head, one field, the line
// "[machine] / [where] / [checkout] → [type]" (the New agent box's order, round 7), then Cancel esc
// and Start ↵.
// Opened with io/newWork.js openNewWork as a dialog overlay of gh44-desk ({ part: "newWork" }); the
// panel pops in (A5). ↵ starts, ⇧↵ adds a line, ⌘↵ starts too; / picks a skill, @ a file and # a
// PR or issue of the repo (a token: #171 shown, its link sent). Tab walks field, pickers and buttons.
// Full screen (⇧⌘F) swaps the keys: ↵ adds a line, ⌘↵ starts. ⌘S saves a draft.
// esc closes the innermost open thing: an open select's menu or the / @ # list, else the dialog
// (from any field in it). It always opens blank; a draft loads only from the drafts rail, and the
// picks live in omnia.desk.nw.
// Round 6 brings back the New agent box's picks: [where] searches repos and spaces (Recent first),
// [checkout] lists the repo's main checkout and worktrees, and a new worktree's branch is typed in
// place (required for a new worktree, never filled from the task). [type] offers "Under a
// lead" for the leads on this computer in the picked repo. The main checkout adds a [branch] beside
// it (the one it is on, until you pick another or name a new one,
// typed in place as a new worktree's; Start switches to it): a worktree is its branch. The menus are parts/newWorkSelect.js.
// The bar's model button (⌘J) picks Claude's model and effort for this start only: each open is Default.
// Round 9 brings back the rest of the box: the bar under the text (+ Add context ⌘K, / Skills), the
// + menu (Files… ⌘O, Folder… ⇧⌘O, Issue or PR… ⌘I, Docs link…, Instructions…, the repo's recent
// tokens), files and folders dropped on the field, a pasted image as an [Image #n] token (its PNG in
// a folder of its own), a pasted PR or issue link as a token, each token with its kind's icon (a
// PR's or issue's state dot); a click opens a link or shows a file in Finder. [where] pins repos.
import { div } from "gpui-kit";
import { v_flex, h_flex, TextareaState, Textarea, InputState, Input, ScrollHandle, Popup } from "gpui-base";
import { props, closeOverlay, exec, spaces, checking, home, pickFolder } from "herdr";
import {
  NEW_WORK_COPY, getWhereValue, getWhereLabel, getCodeNote, getWhereGroups, pickWhere, pickMachine, filterGroups, getChoiceRepo, getRepoMain,
  getCheckoutOptions, fitCheckout, getTypeGroups, getTypeLabel, getLeadChoices, getTypeValue, readTypeValue, getMachineOptions, getOptionLabel, fitChoice, pickSpace,
  getStartProblem, getProblemText, isPromptFixed, getSuggestedWorktree, getPickerQuery, getLinkMatches,
  getPlusGroups, getStartTexts, hasPastedImage, getPickPlace, PLUS_RECENT,
  getDraftId, getDraftRows, isPromptChanged, getDialogWidth, getDraggedWidth, NW_WIDTH, getPicksKey, getDraftPrompt, isOnlyGiven,
  getHandoff, getOpeningPrompt, isMainPick, getBranchGroups, getNamedBranch, getSwitchBranch, readMainBranch, NEW_BRANCH,
  getModelOptions, getModelLabel,
} from "../model/newWork.js";
import { getWaitText } from "../model/states.js";
import { getMember, LOCAL_MACHINE } from "../model/world.js";
import { AUTO_REPO, NEW_WORKTREE } from "../lib/agents/newAgent.js";
import { getTriggerMatches, readRepoPathSteps, getPathMatches, toToken, getTokenKind } from "../lib/agents/triggers.js";
import { LIST_SKILLS, readSkills } from "../lib/agents/skills.js";
import { button, iconButton, hoverLayer, field, trackHover, isHovered } from "../ui/kit.js";
import { icon } from "../ui/icons.js";
import { pop, enter, isEntered } from "../ui/motion.js";
import { readStore, writeStore } from "../io/shared.js";
import { readWorld, isDemo } from "../io/live.js";
import {
  requestStart, prepareStart, needsPrepare, forgetNewWork, loadNwSources, readNwSourcesSeen, loadWorktrees, loadBranches, loadLinks, togglePin, toggleFolder,
  removeImageFolder, sweepImageFolders, isDraftImageFolder, DIALOG_BOX,
  readNwDrafts, writeNwDraft, deleteNwDraft, restoreNwDraft, openNewWork,
} from "../io/newWork.js";
import { askGithubListFocus } from "../io/githubDetailsDialog.js";
import { draftRail, RAIL_W, RAIL_NEW, RAIL_FIRST_ROW } from "./newWorkDrafts.js";
import {
  tokenChip, readLinkState, readTokenRanges, insertToken, insertPickedToken, insertPickedText, attachPastedImage, attachPaths, attachPickedFiles,
  attachPastedLink, openToken,
} from "./promptField.js";
import { showToast } from "../io/toasts.js";
import { MENU_KEYS, columnsMenu, selectMenu, getMenuItems, getMenuChild } from "./newWorkSelect.js";

/** @typedef {import("../ui/kit.js").Ui} Ui */
/** @typedef {import("../model/newWork.js").NwChoice} NwChoice */
/** @typedef {import("../model/newWork.js").NwOption} NwOption */
/** @typedef {import("../model/newWork.js").NwGroup} NwGroup */
/** @typedef {import("../model/newWork.js").NwWorktree} NwWorktree */
/** @typedef {import("../model/newWork.js").SpaceRepo} SpaceRepo */
/** @typedef {import("../lib/agents/triggers.js").TriggerItem} TriggerItem */
/** @typedef {import("../model/newWork.js").NwBranches} NwBranches */
/** @typedef {"where" | "checkout" | "mainBranch" | "type" | "machine"} PickerKey */
/** @typedef {"list" | "docs" | "note"} PlusMode */

// The dialog: 956 wide (NW_WIDTH, dragged wider from its sides), the field 262 tall, 15px text; the bar under it (+ and /). The Name row,
// the field and its bar sit in an inset well (bg-subtle, a hairline, lavender while typing); the
// bar's buttons keep the same gap to the well's left and bottom edges. The Name row is one line with
// a hairline under it.
const TEXT_H = 262;
const NAME_ROW_H = 36;
// Full screen: the dialog's inset from the window's edges, and about how much of its height is not
// the field (head, Name row, bar, the line of picks, footer), for where the / @ # list goes.
const FULL_INSET = 24;
const FULL_CHROME_H = 320;
// The side grips that widen the dialog: their width, how far they hang past the edge, the line shown
// on hover or while dragging, and the gap they keep from the top and bottom corners.
const GRIP = { w: 8, out: 4, line: 2, lineH: 36, inset: 12 };
// The + menu: its width, the Instructions field's height.
const PLUS_W = 280;
const NOTE_H = 64;
// The / @ # list: rows shown (its most height), its gap to the caret's line. The field's text has a
// set line height, and an average character width for 15px text (the box's TASK_CHAR_PX for its
// 12.5px), so the list can sit under the caret's line.
const PICK_ROWS = 6;
const PICK_GAP = 4;
const TEXT_LINE_H = 22;
const TEXT_CHAR_W = 8.3;
// A select's menu: the [where] and [branch] menus are wider, for repo paths, long branches and hints.
const MENU_W = { where: 300, other: 240 };
const MODEL_MENU_W = 360;
// The type menu searches once it lists this many (a child of each lead).
const TYPE_SEARCH_MIN = 7;
// Every pick in the line has this width whatever it shows (a long value ends in …, whole in its
// tooltip), so another value never resizes the line. They pack from the left; five fit NW_WIDTH.base.
const PICK_W = 170;
// A press outside an open menu closes it; its click on the same picker must not reopen it.
const REOPEN_GUARD_MS = 400;
// The draft is saved once typing pauses this long (every save re-renders every Desk part).
const DRAFT_PAUSE_MS = 400;
const PATHS_MS = 15_000;
const SKILLS_MS = 10_000;
const STAGE_KEY = "panel";
// What a blank prompt opens with.
const EMPTY_PROMPT = Object.freeze({ name: "", text: "", branch: "", picks: "" });
// A draft saved less than this long ago says "saved just now".
const JUST_NOW_MS = 60_000;
// Tab order: the Name row, the field, + (Add context), the model button, the pickers (a new worktree's field stands for the
// checkout, a new branch's for the main checkout's branch, which follows it), Cancel, Start.
const STOPS = ["rail", "name", "text", "plus", "model", "machine", "where", "checkout", "mainBranch", "type", "save", "cancel", "start"];

const TASK_CONTEXT = "DeskNwTask";
// The field in full screen: ↵ writes a line, ⌘↵ starts.
const TASK_FULL_CONTEXT = "DeskNwTaskFull";
const NAME_CONTEXT = "DeskNwName";
const PICK_CONTEXT = "DeskNwPick";
const BRANCH_CONTEXT = "DeskNwBranch";
const DIALOG_CONTEXT = "DeskNw";
const CONFIRM_CONTEXT = "DeskNwConfirm";
// The drafts rail with the keyboard in it (Tab): ↑ ↓ walk, ↵ opens, ⌫ deletes, ⌘Z brings it back.
const RAIL_CONTEXT = "DeskNwRail";
const PLUS_FIELD_CONTEXT = "DeskNwPlusField";
const PLUS_NOTE_CONTEXT = "DeskNwPlusNote";
// ⌘K the + menu, ⌘O files, ⇧⌘O a folder, ⌘I an issue or PR (the box's keys): in the dialog and its
// field, over Desk's own ⌘K search while the dialog has the keyboard.
// ⌘S saves the prompt as a draft, from the dialog and each of its fields.
// ⇧⌘F full screen or back, from the same places.
const FIELD_CONTEXTS = [TASK_CONTEXT, TASK_FULL_CONTEXT, PICK_CONTEXT, NAME_CONTEXT, BRANCH_CONTEXT].map((context) => `${context} > Input`);
const SAVE_KEYS = [DIALOG_CONTEXT, ...FIELD_CONTEXTS].flatMap((context) => [
  { keystroke: "cmd-s", action: "nw-save-draft", context },
  { keystroke: "cmd-shift-f", action: "nw-full", context },
  { keystroke: "cmd-j", action: "nw-model", context },
]);
const ATTACH_KEYS = [
  { keystroke: "cmd-k", action: "nw-attach-menu" },
  { keystroke: "cmd-o", action: "nw-attach-files" },
  { keystroke: "cmd-shift-o", action: "nw-attach-folder" },
  { keystroke: "cmd-i", action: "nw-attach-link" },
].flatMap((k) => [DIALOG_CONTEXT, `${TASK_CONTEXT} > Input`, `${TASK_FULL_CONTEXT} > Input`, `${PICK_CONTEXT} > Input`].map((context) => ({ ...k, context })));
// esc closes the dialog from its fields (an Input would keep it from Herdr's own esc). The / @ #
// list and a select's menu bind their own esc, deeper, so it closes only them.
const ESCAPE_KEYS = [DIALOG_CONTEXT, TASK_CONTEXT, TASK_FULL_CONTEXT, BRANCH_CONTEXT, NAME_CONTEXT]
  .flatMap((context) => [context, `${context} > Input`])
  .map((context) => ({ keystroke: "escape", action: "nw-close", context }));
const KEYS = [
  ...[
    { keystroke: "enter", action: "nw-start" },
    { keystroke: "shift-enter", action: "nw-newline" },
    { keystroke: "tab", action: "nw-next" },
    { keystroke: "shift-tab", action: "nw-prev" },
  ].map((k) => ({ ...k, context: `${TASK_CONTEXT} > Input` })),
  ...[
    { keystroke: "enter", action: "nw-newline" },
    { keystroke: "shift-enter", action: "nw-newline" },
    { keystroke: "cmd-enter", action: "nw-start" },
    { keystroke: "tab", action: "nw-next" },
    { keystroke: "shift-tab", action: "nw-prev" },
  ].map((k) => ({ ...k, context: `${TASK_FULL_CONTEXT} > Input` })),
  ...[
    { keystroke: "up", action: "nw-pick-prev" },
    { keystroke: "down", action: "nw-pick-next" },
    { keystroke: "enter", action: "nw-pick" },
    { keystroke: "tab", action: "nw-pick" },
    { keystroke: "escape", action: "nw-pick-dismiss" },
  ].map((k) => ({ ...k, context: `${PICK_CONTEXT} > Input` })),
  ...[
    { keystroke: "enter", action: "nw-name-done" },
    { keystroke: "tab", action: "nw-next" },
    { keystroke: "shift-tab", action: "nw-prev" },
  ].map((k) => ({ ...k, context: `${NAME_CONTEXT} > Input` })),
  ...[
    { keystroke: "enter", action: "nw-start" },
    { keystroke: "down", action: "nw-branch-menu" },
    { keystroke: "tab", action: "nw-next" },
    { keystroke: "shift-tab", action: "nw-prev" },
  ].map((k) => ({ ...k, context: `${BRANCH_CONTEXT} > Input` })),
  ...[
    { keystroke: "enter", action: "nw-plus-add" },
    { keystroke: "escape", action: "nw-plus-back" },
  ].map((k) => ({ ...k, context: `${PLUS_FIELD_CONTEXT} > Input` })),
  ...[
    { keystroke: "enter", action: "nw-plus-add" },
    { keystroke: "shift-enter", action: "nw-plus-newline" },
    { keystroke: "escape", action: "nw-plus-back" },
  ].map((k) => ({ ...k, context: `${PLUS_NOTE_CONTEXT} > Input` })),
  ...MENU_KEYS,
  ...ESCAPE_KEYS,
  ...ATTACH_KEYS,
  ...SAVE_KEYS,
  // The close bar: ↵ saves the draft, esc keeps writing (nw-close), ⌘⌫ discards.
  { keystroke: "enter", action: "nw-confirm-save", context: CONFIRM_CONTEXT },
  { keystroke: "escape", action: "nw-close", context: CONFIRM_CONTEXT },
  { keystroke: "cmd-backspace", action: "nw-confirm-discard", context: CONFIRM_CONTEXT },
  { keystroke: "tab", action: "nw-next", context: DIALOG_CONTEXT },
  { keystroke: "shift-tab", action: "nw-prev", context: DIALOG_CONTEXT },
  ...[
    { keystroke: "up", action: "nw-rail-prev" },
    { keystroke: "down", action: "nw-rail-next" },
    { keystroke: "enter", action: "nw-rail-open" },
    { keystroke: "space", action: "nw-rail-open" },
    { keystroke: "backspace", action: "nw-rail-delete" },
    { keystroke: "delete", action: "nw-rail-delete" },
    { keystroke: "cmd-z", action: "nw-rail-undo" },
  ].map((k) => ({ ...k, context: RAIL_CONTEXT })),
];

/**
 * A list read for the dialog: loading, failed, or its value.
 * @template T @typedef {{ status: "loading" } | { status: "error" } | { status: "success", value: T }} Loaded
 */

/**
 * The dialog's own state, on the view (one dialog per overlay copy).
 * @typedef {{ input: any, overlay: string | null, handles: Record<string, any>, stages: Record<string, "from" | "to">,
 *   menu: PickerKey | "plus" | "model" | null, menuIndex: number, menuColumn: number, search: any, scroll: any, branch: any, branchSuggested: string, isBranchEdited: boolean,
 *   problem: import("../model/newWork.js").NwProblem | null, refusal: string, starting: object | null,
 *   isBranchFocused: boolean, pickIndex: number, dismissed: string | null, lastQuery: string | null,
 *   skills: { name: string, description: string }[] | null, paths: Record<string, any>, links: Record<string, Loaded<TriggerItem[]>>,
 *   worktrees: Record<string, Loaded<NwWorktree[]>>, branches: Record<string, Loaded<NwBranches>>, sources: import("../io/newWork.js").NwSources | null,
 *   draftAt: number, settled: "started" | "saved" | "discarded" | "full" | null, isConfirm: boolean, isFull: boolean,
 *   widthDrag: { startW: number, startX: number, side: -1 | 1 } | null, dragW: number | null,
 *   railOrder: string[], railIndex: number, deleted: import("../model/newWork.js").NwDraft | null, closedMenu: PickerKey | "plus" | "model" | null, closedAt: number,
 *   plusMode: PlusMode, docs: any, note: any, lastValue: string, imageDir: Promise<string | null> | null, lastImageNumber: number,
 *   name: any, isNameFocused: boolean, draftId: string | null, opened: import("../model/newWork.js").NwPrompt,
 *   given: import("../model/newWork.js").NwPrompt | null, fromPr: string | null, picks: { choice: NwChoice, lead: string | null } | null }} NwState
 */

/** @param {any} view @returns {NwState | null} */
const stateOf = (view) => view.newWork ?? null;

/** @param {{ view: any, cx: any }} params */
export const init = ({ view, cx }) => {
  if (checking() || view.part !== "newWork") return;
  // No placeholder of its own: Textarea draws it in the text color; body() draws it in fg-subtle.
  const input = TextareaState.new({ value: "" });
  // Blank, unless it was handed words (a search) or the prompt from full screen; read once.
  const opening = getOpeningPrompt({ handoff: readStore("nwOpen"), drafts: readNwDrafts() });
  writeStore({ name: "nwOpen", value: null });
  const { content, draft: openDraft } = opening;
  input.set_value(content && typeof content === "object" ? /** @type {any} */ (content) : String(content ?? ""));
  input.set_soft_wrap(true);
  // The Name row: empty unless typed (never filled from the prompt).
  const name = InputState.new({ value: opening.name });
  const search = InputState.new({ value: "" });
  const branch = InputState.new({ value: opening.branch });
  const docs = InputState.new({ value: "" });
  const note = TextareaState.new({ value: "" });
  note.set_soft_wrap(true);
  /** @type {NwState} */
  const nw = {
    input, overlay: props()?.overlay ?? null,
    handles: Object.fromEntries([...STOPS.filter((s) => s !== "text" && s !== "name"), "menu", "confirm"].map((s) => [s, cx.focus_handle()])),
    stages: {}, menu: null, menuIndex: 0, menuColumn: 0, search, scroll: ScrollHandle.new(), branch, branchSuggested: "", isBranchEdited: false, problem: null, refusal: "", starting: null, isBranchFocused: false,
    pickIndex: 0, dismissed: null, lastQuery: null, skills: null, paths: {}, links: {}, worktrees: {}, branches: {}, sources: readNwSourcesSeen(),
    draftAt: 0, settled: null, isConfirm: false, isFull: props()?.full === true,
    widthDrag: null, dragW: null, closedMenu: null, closedAt: 0,
    // The rail keeps the order it opened with while the dialog is open (a save does not reorder it).
    railOrder: getDraftRows({ drafts: readNwDrafts(), spaces: [], now: Date.now() }).map((r) => r.id), railIndex: RAIL_FIRST_ROW, deleted: null,
    plusMode: "list", docs, note, lastValue: input.value(), imageDir: null, lastImageNumber: 0,
    name, isNameFocused: false,
    // The open draft, and what the prompt was opened with (a draft's words, or nothing).
    draftId: openDraft?.id ?? null, opened: openDraft ? getDraftPrompt(openDraft) : opening.given ?? EMPTY_PROMPT, given: opening.given, picks: null, fromPr: opening.fromPr,
  };
  view.newWork = nw;
  cx.bind_keys(KEYS);
  sweepImageFolders();
  input.on("change", (_e, cx) => handleChange({ view, cx }));
  // A paste with no text: the clipboard's image, on this computer.
  input.on("paste_other", (_e, cx) => {
    if (readWhere(nw).isLocal) attachPastedImage({ field: nw, cx });
  });
  input.on("submit", (e, cx) => {
    if (e.secondary) handleStart({ view, cx });
  });
  search.on("change", (_e, cx) => {
    nw.menuIndex = 0;
    cx.notify();
  });
  branch.on("change", (_e, cx) => {
    const value = branch.value();
    // Typing your own stops the field following the prompt's ticket; clearing it follows again.
    nw.isBranchEdited = value !== "" && value !== nw.branchSuggested;
    // A typed branch clears "Name the new worktree's branch".
    if (nw.problem === "branch" && value.trim()) nw.problem = null;
    nw.draftAt = Date.now();
    cx.timer.after(DRAFT_PAUSE_MS, () => {
      if (Date.now() - nw.draftAt < DRAFT_PAUSE_MS || nw.settled !== null) return;
      keepOpenDraft(nw);
    });
    cx.notify();
  });
  name.on("change", (_e, cx) => {
    nw.draftAt = Date.now();
    cx.timer.after(DRAFT_PAUSE_MS, () => {
      if (Date.now() - nw.draftAt < DRAFT_PAUSE_MS || nw.settled !== null) return;
      keepOpenDraft(nw);
    });
    cx.notify();
  });
  name.on("focus", (_e, cx) => {
    nw.isNameFocused = true;
    cx.notify();
  });
  name.on("blur", (_e, cx) => {
    nw.isNameFocused = false;
    cx.notify();
  });
  branch.on("focus", (_e, cx) => {
    nw.isBranchFocused = true;
    cx.notify();
  });
  branch.on("blur", (_e, cx) => {
    nw.isBranchFocused = false;
    cx.notify();
  });
  if (opening.token) insertToken({ field: nw, token: opening.token });
  followTicket(nw);
  // Closing asks nothing while only the chip is there.
  if (opening.token) {
    nw.given = { name: name.value(), text: input.value(), branch: branch.value(), picks: getPicksKey(readPicks(nw)) };
    nw.opened = nw.given;
  }
  input.focus();
  const len = input.value().length;
  input.set_selected_range({ start: len, end: len });
  enter({ stages: nw.stages, key: STAGE_KEY, cx, motion: view.motion });
  // A render-check scene opens a menu at once (io/newWork.js openNewWork menu).
  const sceneMenu = props()?.menu;
  if (sceneMenu === "plus" || sceneMenu === "where" || sceneMenu === "mainBranch") {
    nw.menu = sceneMenu;
    nw.search.focus();
  }
  if (sceneMenu === "model") {
    nw.menu = sceneMenu;
    nw.menuIndex = getModelIndex(nw, 0);
    nw.handles.menu.focus();
  }
  if (props()?.press === "start") handleStart({ view, cx });
  if (props()?.press === "close") handleCancel({ view, cx });
  // A scene: the keyboard in the rail on its second row, the first one just deleted.
  if (props()?.press === "railDelete") {
    nw.handles.rail.focus();
    nw.railIndex = RAIL_FIRST_ROW;
    handleRailDelete({ view, cx });
  }
  cx.spawn(async (/** @type {any} */ cx) => {
    nw.sources = await loadNwSources();
    // A draft that ends in a / @ or # word opens its list, read once the repo is known.
    const query = readQuery(nw);
    if (query) loadPickerSource({ view, trigger: query.trigger, cx });
    cx.notify();
  });
};

// The dialog went (Cancel, esc, Start, the close bar, full screen): nothing is kept for the next
// open, which starts blank. Its image folder goes unless a start, full screen's carried prompt or a
// saved draft still points at it.
/** @param {{ view: any }} params */
export const close = ({ view }) => {
  const nw = stateOf(view);
  if (!nw) return;
  nw.starting = null;
  // Another New work took its place: its words go to the rail.
  if (nw.settled === null && isReplaced(nw)) keepBeforeLeaving(nw);
  const isKept = nw.settled === "started" || (nw.settled === "full" && hasPastedImage(nw.input.value()));
  if (!isKept && nw.imageDir) {
    void nw.imageDir.then((dir) => (dir && !isDraftImageFolder(dir) ? removeImageFolder(dir) : null));
  }
  forgetNewWork(nw.overlay);
};

// The dialog is done with its prompt: the autosave stops, and close() knows why.
/** @param {{ nw: NwState, reason: NonNullable<NwState["settled"]> }} params */
const settle = ({ nw, reason }) => {
  nw.settled = reason;
};

// The draft: the text, or with its # tokens a snapshot that restores them.
/** @param {NwState} nw */
const readDraft = (nw) => (nw.input.tokens().length ? nw.input.content() : nw.input.value());

// The open prompt as full screen hands it over: its words (with tokens), name, branch and open draft.
/** @param {NwState} nw @returns {import("../model/newWork.js").NwHandoff} */
const readHandoff = (nw) => ({ content: readDraft(nw), name: nw.name.value(), branch: nw.branch.value(), draftId: nw.draftId, given: nw.given, fromPr: nw.fromPr });

// ── What the dialog reads ──

/** @returns {NwChoice} */
const readChoice = () => /** @type {NwChoice} */ ({ ...readStore("nw") });

const readLeadId = () => /** @type {string | null} */ (readStore("nwLead"));

/** @param {NwState | null} nw @returns {SpaceRepo[]} */
const readSpaceRepos = (nw) => nw?.sources?.spaceRepos ?? [];

/** @param {NwState} nw */
const isReplaced = (nw) => {
  const shown = readStore("nwOverlay");
  return Boolean(shown) && shown !== nw.overlay;
};

// The picks of this dialog: the store's, or once another dialog wrote its own there, those last drawn.
/** @param {NwState} nw */
const readPicks = (nw) => (nw.picks && isReplaced(nw) ? nw.picks : { choice: readChoice(), lead: readLeadId() });

// Where the choice works now: its repo, the repo's main checkout, the leads a sub agent can join
// there, whether it is a sub agent (its lead no longer in the repo: an agent).
/** @param {NwState | null} nw */
const readWhere = (nw) => {
  const spaceRepos = readSpaceRepos(nw);
  const repo = getChoiceRepo({ choice: readChoice(), spaceRepos });
  const leadId = readLeadId();
  const leads = getLeadChoices({ world: readWorld(), offered: leadId, repo, spaceRepos });
  const choice = fitChoice({ choice: readChoice(), lead: leads.some((l) => l.id === leadId) ? leadId : null });
  const main = getRepoMain({ repo, spaceRepos, listed: nw?.sources?.listed ?? [], reposFolder: nw?.sources?.reposFolder ?? null, userHome: checking() ? "" : home() });
  const isChild = choice.type === "child";
  const isLocal = choice.machine === LOCAL_MACHINE;
  return { choice, spaceRepos, repo, main, leads, isChild, isLocal };
};

// A read the dialog starts: from a handler's cx, or from render through init's (a timer or task
// started from render's own cx never fires, main.js asyncCx).
/** @param {{ view: any, cx: any | null, read: (cx: any) => Promise<void> }} params */
const startRead = ({ view, cx, read }) => {
  if (cx) cx.spawn(read);
  else {
    view.asyncCx?.timer.after(0, (/** @type {any} */ cx) => {
      void read(cx);
    });
  }
};

// The repo's worktrees, read once per dialog (opening the checkout menu reads them again).
/** @param {{ view: any, repo: string, main: string | null, cx?: any, isFresh?: boolean }} params @returns {NwWorktree[]} */
const readWorktrees = ({ view, repo, main, cx = null, isFresh = false }) => {
  const nw = stateOf(view);
  if (!nw || repo === AUTO_REPO || checking()) return [];
  const list = nw.worktrees[repo];
  if (list?.status === "success" && !isFresh) return list.value;
  if (list?.status !== "loading" && (isDemo() || main)) {
    const before = list?.status === "success" ? list.value : [];
    nw.worktrees[repo] = { status: "loading" };
    startRead({
      view, cx,
      read: async (cx) => {
        try {
          nw.worktrees[repo] = { status: "success", value: await loadWorktrees({ repo, main, spaceRepos: readSpaceRepos(nw) }) };
        } catch (error) {
          console.log(`gh44-desk: worktrees of ${repo}: ${error}`);
          nw.worktrees[repo] = { status: "success", value: before };
        }
        cx.notify();
      },
    });
    return before;
  }
  return [];
};

// The worktrees already read for the repo (no read): what Start passes on.
/** @param {{ nw: NwState, repo: string }} params @returns {NwWorktree[]} */
const readWorktreesSeen = ({ nw, repo }) => {
  const list = nw.worktrees[repo];
  return list?.status === "success" ? list.value : [];
};

// The repo's branches, read once per dialog (opening the branch menu reads them again); null until
// they are read, or when git cannot list them.
/** @param {{ view: any, repo: string, main: string | null, cx?: any, isFresh?: boolean }} params @returns {NwBranches | null} */
const readBranches = ({ view, repo, main, cx = null, isFresh = false }) => {
  const nw = stateOf(view);
  if (!nw || repo === AUTO_REPO || checking() || !(isDemo() || main)) return null;
  const list = nw.branches[repo];
  const seen = list?.status === "success" ? list.value : null;
  if (list && !(isFresh && list.status !== "loading")) return seen;
  // A fresh read keeps the list shown until the new one is in.
  if (!seen) nw.branches[repo] = { status: "loading" };
  startRead({
    view, cx,
    read: async (cx) => {
      try {
        nw.branches[repo] = { status: "success", value: await loadBranches({ main }) };
      } catch (error) {
        console.log(`gh44-desk: branches of ${repo}: ${error}`);
        nw.branches[repo] = { status: "error" };
      }
      cx.notify();
    },
  });
  return seen;
};

// The branches already read for the repo (no read).
/** @param {{ nw: NwState, repo: string }} params @returns {NwBranches | null} */
const readBranchesSeen = ({ nw, repo }) => {
  const list = nw.branches[repo];
  return list?.status === "success" ? list.value : null;
};

// ── Drafts ──

// The open prompt as a draft: its id (new unless it is the open draft), words, name, picks, branch.
/** @param {{ nw: NwState, id: string }} params @returns {import("../model/newWork.js").NwDraft} */
const readPromptDraft = ({ nw, id }) => ({
  id, name: nw.name.value(), text: nw.input.value(), content: readDraft(nw), ...readPicks(nw), branch: nw.branch.value(), at: Date.now(),
});

/** @param {NwState} nw */
const isOpenPromptChanged = (nw) => isPromptChanged({
  name: nw.name.value(), text: nw.input.value(), branch: nw.branch.value(), picks: getPicksKey(readPicks(nw)), opened: nw.opened,
});

// Saves the open prompt as a draft (over the open draft, else a new one) and makes it the open one.
/** @param {NwState} nw */
const saveOpenPrompt = (nw) => {
  const draft = readPromptDraft({ nw, id: nw.draftId ?? getDraftId({ now: Date.now(), salt: Math.random() * 1e6 }) });
  writeNwDraft(draft);
  nw.draftId = draft.id;
  nw.opened = getDraftPrompt(draft);
};

// Typing into an open draft saves into it, once it differs from what was saved.
/** @param {NwState} nw */
const keepOpenDraft = (nw) => {
  if (nw.draftId && isOpenPromptChanged(nw)) saveOpenPrompt(nw);
};

// Save draft ⌘S: the prompt goes to the rail and stays open.
/** @param {{ view: any, cx: any }} params */
const handleSaveDraft = ({ view, cx }) => {
  const nw = stateOf(view);
  if (!nw) return;
  if (!nw.input.value().trim()) {
    nw.problem = "empty";
    nw.input.focus();
    cx.notify();
    return;
  }
  saveOpenPrompt(nw);
  showToast({ text: NEW_WORK_COPY.draftSaved });
  cx.notify();
};

// Puts a prompt in the dialog: its words, name, branch and picks; it becomes the open one.
/** @param {{ nw: NwState, draft: import("../model/newWork.js").NwDraft | null }} params */
const loadPrompt = ({ nw, draft }) => {
  nw.input.set_value(/** @type {any} */ (draft ? draft.content ?? draft.text : ""));
  nw.name.set_value(draft?.name ?? "");
  nw.branch.set_value(draft?.branch ?? "");
  if (draft) {
    writeStore({ name: "nw", value: draft.choice });
    writeStore({ name: "nwLead", value: draft.lead });
  }
  followTicket(nw);
  nw.draftId = draft?.id ?? null;
  nw.opened = draft ? getDraftPrompt(draft) : EMPTY_PROMPT;
  nw.given = null;
  nw.problem = null;
  nw.starting = null;
  nw.lastValue = nw.input.value();
  nw.input.focus();
  const end = nw.input.value().length;
  nw.input.set_selected_range({ start: end, end });
};

// Leaving the open prompt for another one: changed words are kept in the rail first.
/** @param {NwState} nw */
const keepBeforeLeaving = (nw) => {
  if (!isOpenPromptChanged(nw)) return;
  saveOpenPrompt(nw);
  showToast({ text: NEW_WORK_COPY.draftKept });
};

/** @param {{ view: any, id: string, cx: any }} params */
const handleOpenDraft = ({ view, id, cx }) => {
  const nw = stateOf(view);
  const draft = readNwDrafts().find((d) => d.id === id);
  if (!nw || !draft || id === nw.draftId) return;
  keepBeforeLeaving(nw);
  loadPrompt({ nw, draft });
  cx.notify();
};

// New in the rail: a blank prompt, the open one kept first.
/** @param {{ view: any, cx: any }} params */
const handleNewPrompt = ({ view, cx }) => {
  const nw = stateOf(view);
  if (!nw) return;
  keepBeforeLeaving(nw);
  // What counts for one start only does not carry over to the next prompt.
  writeStore({ name: "nw", value: { ...readChoice(), mainBranch: null, model: null, effort: null } });
  loadPrompt({ nw, draft: null });
  cx.notify();
};

// A row's trash: the draft goes (Undo brings it back); the open one's words stay in the field.
/** @param {{ view: any, id: string, cx: any }} params */
const handleDeleteDraft = ({ view, id, cx }) => {
  const nw = stateOf(view);
  if (!nw) return;
  nw.deleted = deleteNwDraft(id);
  if (nw.draftId === id) {
    nw.draftId = null;
    nw.opened = EMPTY_PROMPT;
  }
  nw.railIndex = Math.min(nw.railIndex, RAIL_FIRST_ROW + readRailRows(nw).length - 1);
  cx.notify();
};

// Undo in the rail (or ⌘Z there): the last deleted draft is back in its place.
/** @param {{ view: any, cx: any }} params */
const handleUndoDelete = ({ view, cx }) => {
  const nw = stateOf(view);
  if (!nw?.deleted) return;
  restoreNwDraft(nw.deleted);
  nw.deleted = null;
  cx.notify();
};

// The rail's rows as drawn: in the order the dialog opened with.
/** @param {NwState} nw */
const readRailRows = (nw) => getDraftRows({ drafts: readNwDrafts(), spaces: readWorld().spaces, spaceRepos: readSpaceRepos(nw), now: Date.now(), order: nw.railOrder });

// The rail shows while there is a draft (or one just deleted) and its head toggle leaves it open.
const isRailOpen = () => readStore("nwRail") !== false;

/** @param {NwState} nw */
const hasDrafts = (nw) => readNwDrafts().length > 0 || nw.deleted !== null;

/** @param {NwState} nw */
const hasRailShown = (nw) => hasDrafts(nw) && isRailOpen();

// The head's drafts toggle: hides or shows the rail, and keeps the choice for the next open.
/** @param {{ view: any, cx: any }} params */
const handleRailToggle = ({ view, cx }) => {
  const nw = stateOf(view);
  const isOpen = isRailOpen();
  writeStore({ name: "nwRail", value: !isOpen });
  // A hidden rail cannot keep the keyboard.
  if (isOpen && nw?.handles.rail?.is_focused()) nw.input.focus();
  cx.notify();
};

// ↑ ↓ in the rail: New, then the rows.
/** @param {{ view: any, step: number, cx: any }} params */
const handleRailStep = ({ view, step, cx }) => {
  const nw = stateOf(view);
  if (!nw) return;
  const last = RAIL_FIRST_ROW + readRailRows(nw).length - 1;
  nw.railIndex = Math.max(RAIL_NEW, Math.min(last, nw.railIndex + step));
  cx.notify();
};

// ↵ or space in the rail: New starts a blank prompt, a row opens its draft.
/** @param {{ view: any, cx: any }} params */
const handleRailOpen = ({ view, cx }) => {
  const nw = stateOf(view);
  if (!nw) return;
  const row = readRailRows(nw)[nw.railIndex - RAIL_FIRST_ROW];
  if (nw.railIndex === RAIL_NEW) handleNewPrompt({ view, cx });
  else if (row) handleOpenDraft({ view, id: row.id, cx });
};

// ⌫ in the rail: the keyboard's row goes, Undo shows in the rail.
/** @param {{ view: any, cx: any }} params */
const handleRailDelete = ({ view, cx }) => {
  const nw = stateOf(view);
  const row = nw ? readRailRows(nw)[nw.railIndex - RAIL_FIRST_ROW] : null;
  if (row) handleDeleteDraft({ view, id: row.id, cx });
};

// ── Handlers ──

/** @param {{ view: any, cx: any }} params */
const handleChange = ({ view, cx }) => {
  const nw = stateOf(view);
  if (!nw) return;
  attachPastedLink({ field: nw, repo: readWhere(nw).repo });
  const query = readQuery(nw);
  const key = query ? `${query.trigger}${query.start}` : null;
  if (key !== nw.lastQuery) {
    nw.lastQuery = key;
    nw.pickIndex = 0;
  }
  if (query) loadPickerSource({ view, trigger: query.trigger, cx });
  syncBranch(nw);
  // Words typed, or the images taken out, clear the prompt's red border.
  if (isPromptFixed({ problem: nw.problem, value: nw.input.value() })) nw.problem = null;
  nw.draftAt = Date.now();
  cx.timer.after(DRAFT_PAUSE_MS, () => {
    if (Date.now() - nw.draftAt < DRAFT_PAUSE_MS || nw.settled !== null) return;
    keepOpenDraft(nw);
  });
  cx.notify();
};

// The branch field follows the prompt's ticket until you type in it (the New agent box's syncBranch).
/** @param {NwState} nw */
const syncBranch = (nw) => {
  const suggested = getSuggestedWorktree({ text: nw.input.value(), isChild: readWhere(nw).isChild });
  if (nw.isBranchEdited || suggested === nw.branchSuggested) return;
  nw.branchSuggested = suggested;
  nw.branch.set_value(suggested);
};

// A prompt put in the field (opened, a draft): its branch counts as typed unless it is its ticket's.
/** @param {NwState} nw */
const followTicket = (nw) => {
  const value = nw.branch.value();
  nw.branchSuggested = getSuggestedWorktree({ text: nw.input.value(), isChild: readWhere(nw).isChild });
  nw.isBranchEdited = value !== "" && value !== nw.branchSuggested;
  syncBranch(nw);
};

/** @param {NwState} nw */
const readQuery = (nw) => getPickerQuery({ text: nw.input.value(), cursor: nw.input.selected_range().end, taken: readTokenRanges(nw.input) });

// Start ↵ (desk.js startNew): an empty field only says so, a new worktree with no branch marks its
// field and takes the keyboard there; what git or the CLI refuses is said in the form too, the dialog still
// open; else the start is queued for the tab row and the dialog closes.
/** @param {{ view: any, cx: any }} params */
const handleStart = ({ view, cx }) => {
  const nw = stateOf(view);
  if (!nw || nw.starting) return;
  const value = nw.input.value();
  const { text, prompt } = getStartTexts(value);
  const lead = readLeadId();
  const { choice, spaceRepos, repo, main, isChild, isLocal } = readWhere(nw);
  const worktrees = readWorktreesSeen({ nw, repo });
  const checkoutOptions = readCheckoutOptions({ nw, choice, repo, isChild, worktrees });
  const checkout = fitCheckout({ checkout: choice.checkout, options: checkoutOptions });
  const mainBranch = readSwitchBranch(nw);
  const problem = getStartProblem({ text: isOnlyGiven({ text, given: nw.given }) ? "" : text, checkout, branch: nw.branch.value(), isLocal, isNewBranch: getFieldKey(nw) === "mainBranch", hasImage: hasPastedImage(value) });
  if (problem) {
    nw.problem = problem;
    (problem === "branch" ? nw.branch : nw.input).focus();
    cx.notify();
    return;
  }
  const tokens = /** @type {import("gpui-base").InlineTokenSpan[]} */ (nw.input.tokens()).map((x) => x.token).filter((t) => getTokenKind(t) !== "image")
    .map((t) => ({ id: t.id, text: t.text, ...(t.label ? { label: t.label } : {}) }));
  const start = {
    text, prompt: isLocal ? prompt : text, choice: { ...choice, checkout, mainBranch }, lead, spaceRepos, worktrees, repo: isLocal ? repo : AUTO_REPO, tokens,
    branch: checkout === NEW_WORKTREE ? nw.branch.value().trim() || null : null, name: nw.name.value().trim() || null,
    draftId: nw.draftId, mainFolder: main,
  };
  const finish = () => {
    settle({ nw, reason: "started" });
    requestStart({ ...start, draftId: nw.draftId });
    closeDialog(nw);
  };
  nw.problem = null;
  if (!needsPrepare(start.choice)) {
    finish();
    return;
  }
  const starting = {};
  nw.starting = starting;
  cx.notify();
  cx.spawn(async (/** @type {any} */ cx) => {
    const refusal = await prepareStart({ ...start, head: readBranchesSeen({ nw, repo })?.head ?? null })
      .catch((error) => ({ problem: /** @type {const} */ ("switch"), text: `Could not start: ${error instanceof Error ? error.message : error}` }));
    // Cancelled, closed or another prompt opened while git worked: nothing starts.
    if (nw.starting !== starting || nw.settled !== null) return;
    nw.starting = null;
    if (!refusal) {
      finish();
      return;
    }
    nw.problem = refusal.problem;
    nw.refusal = refusal.text;
    nw.handles[refusal.problem === "switch" ? "mainBranch" : "model"]?.focus();
    cx.notify();
  });
};

// esc, × or Cancel: closes (the next open starts blank); with unsaved words the footer asks first
// (the close bar: Save draft, Discard, Keep writing). esc again keeps writing.
/** @param {{ view: any, cx?: any }} params */
const handleCancel = ({ view, cx = null }) => {
  const nw = stateOf(view);
  if (!nw) return;
  nw.starting = null;
  if (nw.isConfirm) {
    handleKeepWriting({ view, cx });
    return;
  }
  if (isOpenPromptChanged(nw)) {
    nw.isConfirm = true;
    nw.menu = null;
    nw.handles.confirm?.focus();
    cx?.notify();
    return;
  }
  closeDialog(nw);
};

// esc: closes an open menu, keeps writing from the close bar, leaves full screen, else closes as Cancel does.
/** @param {{ view: any, cx: any }} params */
const handleEscape = ({ view, cx }) => {
  const nw = stateOf(view);
  if (!nw) return;
  // An open menu first, wherever the keyboard is.
  if (nw.menu === "plus") closePlus({ view, cx });
  else if (nw.menu === "model") closeModel({ view, cx });
  else if (nw.menu !== null) closeMenu({ view, key: /** @type {PickerKey} */ (nw.menu), value: null, cx });
  else if (!nw.isConfirm && nw.isFull) handleFull({ view });
  else handleCancel({ view, cx });
};

// Full screen ⇧⌘F, or back: the dialog opens again at the other size with the same prompt (its
// words, name, branch and open draft handed over; the picks stay in the store).
/** @param {{ view: any }} params */
const handleFull = ({ view }) => {
  const nw = stateOf(view);
  if (!nw) return;
  settle({ nw, reason: "full" });
  openNewWork({ isFull: !nw.isFull, prompt: getHandoff({ reason: "full", prompt: readHandoff(nw) }) });
};

/** @param {{ view: any, cx: any }} params */
const handleKeepWriting = ({ view, cx }) => {
  const nw = stateOf(view);
  if (!nw) return;
  nw.isConfirm = false;
  nw.input.focus();
  cx?.notify();
};

// Save draft in the close bar: the prompt goes to the rail and the next open starts blank.
/** @param {{ view: any }} params */
const handleSaveAndClose = ({ view }) => {
  const nw = stateOf(view);
  if (!nw) return;
  saveOpenPrompt(nw);
  showToast({ text: NEW_WORK_COPY.draftSaved });
  settle({ nw, reason: "saved" });
  closeDialog(nw);
};

// Discard in the close bar: the prompt's changes go (an open draft keeps what it last saved).
/** @param {{ view: any }} params */
const handleDiscard = ({ view }) => {
  const nw = stateOf(view);
  if (!nw) return;
  settle({ nw, reason: "discarded" });
  closeDialog(nw);
};

/** @param {NwState} nw */
const closeDialog = (nw) => {
  forgetNewWork(nw.overlay);
  if (nw.overlay) closeOverlay(nw.overlay);
  // Back to the PR's row it was opened from; a start leaves the keyboard with its agent.
  if (nw.fromPr && nw.settled !== "started") askGithubListFocus(nw.fromPr);
};

/** @param {{ view: any, step: number, cx: any }} params */
const handleTab = ({ view, step, cx }) => {
  const nw = stateOf(view);
  if (!nw) return;
  const { isLocal } = readWhere(nw);
  const fieldKey = getFieldKey(nw);
  const hasMainBranch = readIsMainPick(nw);
  // A remote start has no checkout to tab to, and only the main checkout has a branch to pick.
  // The rail is a stop while it shows.
  const stops = STOPS.filter((s) => (s !== "checkout" || isLocal) && (s !== "mainBranch" || hasMainBranch) && (s !== "rail" || hasRailShown(nw)));
  const found = stops.findIndex((s) => nw.handles[s]?.is_focused());
  const at = nw.isNameFocused ? stops.indexOf("name") : nw.isBranchFocused && fieldKey ? stops.indexOf(fieldKey) : found >= 0 ? found : stops.indexOf("text");
  const next = stops[(at + step + stops.length) % stops.length];
  nw.menu = null;
  nw.plusMode = "list";
  if (next === "rail") {
    // Onto the open draft's row, else the first one.
    const openAt = readRailRows(nw).findIndex((r) => r.id === nw.draftId);
    nw.railIndex = RAIL_FIRST_ROW + Math.max(0, openAt);
  }
  if (next === "name") nw.name.focus();
  else if (next === "text") nw.input.focus();
  else if (next === fieldKey) nw.branch.focus();
  else nw.handles[next].focus();
  cx.notify();
};

// ── The / @ # picker ──

/** @param {{ view: any, trigger: "/" | "@" | "#", cx: any }} params */
const loadPickerSource = ({ view, trigger, cx }) => {
  const nw = stateOf(view);
  const folder = readFolder(nw);
  if (!nw) return;
  if (trigger === "#") {
    const { repo } = readWhere(nw);
    if (!folder && !isDemo()) return;
    const key = folder ?? repo;
    if (nw.links[key]) return;
    nw.links[key] = { status: "loading" };
    cx.spawn(async (/** @type {any} */ cx) => {
      const r = await loadLinks({ repo, folder: folder ?? "" });
      nw.links[key] = r.status === "success" ? { status: "success", value: r.items } : { status: "error" };
      cx.notify();
    });
    return;
  }
  if (!folder) return;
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

// Where / @ and # look: the lead's folder for a child, else the picked space's folder, else the
// picked repo's main checkout.
/** @param {NwState | null} nw */
const readFolder = (nw) => {
  const { choice, main, isChild } = readWhere(nw);
  const herdrSpaces = /** @type {any[]} */ (spaces() ?? []);
  if (isChild) {
    const lead = getMember({ world: readWorld(), id: readLeadId() });
    const space = herdrSpaces.find((s) => s.id === lead?.space);
    if (space?.folder) return String(space.folder);
  }
  const folder = herdrSpaces.find((s) => s.id === choice.space)?.folder;
  if (typeof folder === "string" && folder) return folder;
  return main;
};

/**
 * The list under the field for the word at the cursor: its rows, or a note while # has none to show.
 * @param {NwState} nw
 * @returns {{ query: { trigger: "/" | "@" | "#", start: number, typed: string }, items: { kind: string, value: string, label: string, title: string }[], note: string | null } | null}
 */
const readPicker = (nw) => {
  const query = readQuery(nw);
  if (!query || nw.dismissed === `${query.trigger}${query.start}`) return null;
  if (query.trigger === "/") {
    const skills = (nw.skills ?? []).map((s) => ({ kind: /** @type {const} */ ("skill"), value: s.name, title: s.description }));
    const items = getTriggerMatches({ items: skills, typed: query.typed, limit: PICK_ROWS });
    return items.length ? { query, items: items.map((i) => ({ kind: i.kind, value: i.value, label: `/${i.value}`, title: i.title })), note: null } : null;
  }
  const folder = readFolder(nw);
  if (query.trigger === "#") {
    const key = folder ?? (isDemo() ? readWhere(nw).repo : null);
    const list = key ? nw.links[key] : null;
    const items = getLinkMatches({ items: list?.status === "success" ? list.value : [], typed: query.typed, limit: PICK_ROWS })
      .map((i) => ({ kind: i.kind, value: i.value, label: `#${i.number ?? i.value}`, title: i.title }));
    if (items.length) return { query, items, note: null };
    const note = !key ? NEW_WORK_COPY.linksNoRepo
      : list?.status === "error" ? NEW_WORK_COPY.linksFailed
        : list?.status === "success" ? (query.typed ? null : NEW_WORK_COPY.linksNone) : NEW_WORK_COPY.linksLoading;
    return note ? { query, items: [], note } : null;
  }
  const list = folder ? nw.paths[folder] : null;
  if (list?.status !== "success") return null;
  const items = getPathMatches({ index: list.index, typed: query.typed, limit: PICK_ROWS });
  return items.length ? { query, items: items.map((i) => ({ kind: i.kind, value: i.value, label: `@${i.value}`, title: "" })), note: null } : null;
};

// A pick: a path or a bare #12 as text; a skill, PR or issue as a chip over the trigger word
// (/gh44-learn, or #171 shown and its link sent, as the New agent box did), with a space after it.
// Chips already in the field stay chips (parts/promptField.js).
/** @param {{ view: any, item: { kind: string, value: string }, cx: any }} params */
const handlePick = ({ view, item, cx }) => {
  const nw = stateOf(view);
  const query = nw ? readQuery(nw) : null;
  if (!nw || !query) return;
  if (item.kind === "skill" || item.kind === "pr" || item.kind === "issue") {
    insertPickedToken({ field: nw, start: query.start, token: toToken({ kind: item.kind, value: item.value, repo: readWhere(nw).repo }) });
  } else {
    insertPickedText({ field: nw, start: query.start, text: `${query.trigger}${item.value}` });
  }
  cx.notify();
};

// ── Attachments (the New agent box's + menu, paste and drop) ──

// Types a trigger at the cursor (after a space where text touches it), so its list opens.
/** @param {{ view: any, trigger: "/" | "#", cx: any }} params */
const insertTrigger = ({ view, trigger, cx }) => {
  const nw = stateOf(view);
  if (!nw) return;
  const input = nw.input;
  const before = input.value().slice(0, input.selected_range().start);
  input.replace(before && !/\s$/.test(before) ? ` ${trigger}` : trigger);
  nw.dismissed = null;
  input.focus();
  loadPickerSource({ view, trigger, cx });
  cx.notify();
};

// A file or folder token's root: where / @ and # look, so a repo file reads as its repo path.
/** @param {NwState} nw */
const readTokenRoot = (nw) => readFolder(nw);

// ⌘O, + › Files…: the system's file picker; each file a token.
/** @param {{ view: any, cx: any }} params */
const attachFiles = ({ view, cx }) => {
  const nw = stateOf(view);
  if (!nw || !readWhere(nw).isLocal) return;
  attachPickedFiles({ field: nw, root: readTokenRoot(nw), cx });
};

// ⇧⌘O, + › Folder…: the system's folder picker; the folder a token.
/** @param {{ view: any, cx: any }} params */
const attachFolder = ({ view, cx }) => {
  const nw = stateOf(view);
  if (!nw || !readWhere(nw).isLocal) return;
  cx.spawn(async (/** @type {any} */ cx) => {
    const path = await pickFolder().catch(() => null);
    if (path) insertToken({ field: nw, token: toToken({ kind: "folder", value: path, root: readTokenRoot(nw) }) });
    cx.notify();
  });
};

// Files and folders dropped on the field: each a token (a folder's from a look at the disk).
/** @param {{ view: any, paths: string[], cx: any }} params */
const handleDrop = ({ view, paths, cx }) => {
  const nw = stateOf(view);
  if (!nw) return;
  attachPaths({ field: nw, paths, root: readTokenRoot(nw), cx });
};

// A click on a token: a PR, issue or docs link opens in the browser; a file, folder or pasted image
// shows in Finder (parts/promptField.js).
/** @param {{ view: any, token: import("gpui-base").InlineToken, cx: any }} params */
const handleTokenClick = ({ view, token, cx }) => {
  const nw = stateOf(view);
  if (!nw) return;
  openToken({ token, root: readTokenRoot(nw), cx });
};

// ⌘K or +: the + menu, its search focused.
/** @param {{ view: any, cx: any }} params */
const openPlus = ({ view, cx }) => {
  const nw = stateOf(view);
  if (!nw) return;
  nw.menu = "plus";
  nw.plusMode = "list";
  nw.menuIndex = 0;
  nw.search.set_value("");
  nw.scroll.scroll_to_item(0);
  nw.search.focus();
  cx.notify();
};

// Back to the field, at its cursor.
/** @param {{ view: any, cx: any }} params */
const closePlus = ({ view, cx }) => {
  const nw = stateOf(view);
  if (!nw) return;
  nw.menu = null;
  nw.plusMode = "list";
  nw.input.focus();
  cx.notify();
};

// Claude's defaults on this computer; another machine has its own, unknown here.
/** @param {NwState | null} nw */
const readClaude = (nw) => (readWhere(nw).isLocal ? nw?.sources?.claude ?? null : null);

// The model menu's lists, each with what is picked.
/** @param {NwState | null} nw */
const readModelColumns = (nw) => {
  const { model, effort } = readChoice();
  const { models, efforts } = getModelOptions({ claude: readClaude(nw), model });
  return [
    { key: "model", title: NEW_WORK_COPY.model, options: models, value: model ?? "" },
    { key: "effort", title: NEW_WORK_COPY.effort, options: efforts, value: effort ?? "" },
  ];
};

// The picked row of one of its lists.
/** @param {NwState | null} nw @param {number} column */
const getModelIndex = (nw, column) => {
  const { options, value } = readModelColumns(nw)[column];
  return Math.max(0, options.findIndex((o) => o.value === value));
};

// ⌘J or the model button: its menu on the picked model; again, back to the field.
/** @param {{ view: any, cx: any }} params */
const toggleModel = ({ view, cx }) => {
  const nw = stateOf(view);
  if (!nw) return;
  if (nw.menu === "model") {
    closeModel({ view, cx });
    return;
  }
  nw.menu = "model";
  nw.menuColumn = 0;
  nw.menuIndex = getModelIndex(nw, 0);
  nw.handles.menu.focus();
  cx.notify();
};

/** @param {{ view: any, cx: any }} params */
const closeModel = ({ view, cx }) => {
  const nw = stateOf(view);
  if (!nw) return;
  nw.menu = null;
  nw.input.focus();
  cx.notify();
};

// A row of the model menu: picked, and the menu stays for the other list.
/** @param {{ view: any, key: string, value: string, cx: any }} params */
const handleModelPick = ({ view, key, value, cx }) => {
  const nw = stateOf(view);
  if (!nw) return;
  writeStore({ name: "nw", value: { ...readChoice(), [key]: value || null } });
  if (nw.problem === "model") nw.problem = null;
  nw.menuColumn = readModelColumns(nw).findIndex((col) => col.key === key);
  nw.menuIndex = getModelIndex(nw, nw.menuColumn);
  keepOpenDraft(nw);
  cx.notify();
};

// The repo's recent tokens (hub/new-agent.json), the + menu's Recent.
/** @param {NwState} nw */
const readRecentTokens = (nw) => {
  const { repo, isLocal } = readWhere(nw);
  return isLocal && repo !== AUTO_REPO ? nw.sources?.recentTokens?.[repo] ?? [] : [];
};

// A + menu row picked: a picker, a trigger, a field (the menu becomes it), or a recent token.
/** @param {{ view: any, value: string, cx: any }} params */
const handlePlusPick = ({ view, value, cx }) => {
  const nw = stateOf(view);
  if (!nw) return;
  if (value.startsWith(PLUS_RECENT)) {
    const token = readRecentTokens(nw)[Number(value.slice(PLUS_RECENT.length))];
    closePlus({ view, cx });
    if (token) insertToken({ field: nw, token });
    cx.notify();
    return;
  }
  /** @type {import("../model/newWork.js").PlusAction} */
  const action = /** @type {any} */ (value);
  switch (action) {
    case "docs":
    case "note":
      nw.plusMode = action;
      if (action === "docs") {
        nw.docs.set_value("");
        nw.docs.focus();
      } else {
        nw.note.set_value("");
        nw.note.focus();
      }
      cx.notify();
      return;
    case "files":
      closePlus({ view, cx });
      attachFiles({ view, cx });
      return;
    case "folder":
      closePlus({ view, cx });
      attachFolder({ view, cx });
      return;
    case "link":
      closePlus({ view, cx });
      insertTrigger({ view, trigger: "#", cx });
      return;
    default: {
      /** @type {never} */
      const unknownAction = action;
      throw new Error(`unknown + menu row: ${unknownAction}`);
    }
  }
};

// ↵ in the Docs link or Instructions field: its link or note as a token (a link must be http(s)).
/** @param {{ view: any, cx: any }} params */
const handlePlusAdd = ({ view, cx }) => {
  const nw = stateOf(view);
  if (!nw) return;
  if (nw.plusMode === "docs") {
    const url = nw.docs.value().trim();
    if (!/^https?:\/\/\S+$/.test(url)) return;
    closePlus({ view, cx });
    insertToken({ field: nw, token: toToken({ kind: "docs", value: url }) });
  } else if (nw.plusMode === "note") {
    const words = nw.note.value().trim();
    if (!words) return;
    closePlus({ view, cx });
    insertToken({ field: nw, token: toToken({ kind: "note", value: words }) });
  }
  cx.notify();
};

// ── Choices ──

/** @param {{ key: PickerKey, value: string, nw: NwState }} params */
const writeChoice = ({ key, value, nw }) => {
  const world = readWorld();
  // The picked branch is this checkout's: another pick of where it works drops it.
  const choice = key === "mainBranch" || key === "type" ? readChoice() : { ...readChoice(), mainBranch: null };
  // A new pick may need no branch (another checkout or machine): Start says again if one is missing.
  nw.problem = null;
  switch (key) {
    case "where":
      writeStore({ name: "nw", value: { ...pickWhere({ world, choice, value, spaceRepos: readSpaceRepos(nw) }), keptPlace: undefined } });
      return;
    case "machine":
      writeStore({ name: "nw", value: { ...pickMachine({ world, choice, machine: value }), keptPlace: undefined } });
      return;
    case "type": {
      const { type, lead } = readTypeValue(value);
      // A lead's child starts in its lead's space, as "New child" from its menu does.
      const leadSpace = lead ? getMember({ world, id: lead })?.space ?? null : null;
      if (lead) writeStore({ name: "nwLead", value: lead });
      writeStore({ name: "nw", value: leadSpace ? { ...pickSpace({ world, choice, space: leadSpace }), type, mainBranch: null } : { ...choice, type } });
      // Under a lead the ticket's branch is lowercase (omnia-child's name for it).
      syncBranch(nw);
      return;
    }
    case "checkout":
      writeStore({ name: "nw", value: { ...choice, checkout: value, keptCheckout: undefined } });
      return;
    case "mainBranch":
      writeStore({ name: "nw", value: { ...choice, mainBranch: value } });
      return;
    default: {
      /** @type {never} */
      const unknownKey = key;
      throw new Error(`unknown picker: ${unknownKey}`);
    }
  }
};

/** @param {{ nw: NwState, choice: NwChoice, repo: string, isChild: boolean, worktrees: NwWorktree[] }} params @returns {NwOption[]} */
const readCheckoutOptions = ({ nw, choice, repo, isChild, worktrees }) => {
  const space = readWorld().spaces.find((s) => s.id === choice.space) ?? null;
  return getCheckoutOptions({ choice, space, repo, spaceRepos: readSpaceRepos(nw), worktrees, isChild });
};

// Does the choice work in the repo's main checkout on this computer (the branch pick shows)?
/** @param {NwState} nw */
const readIsMainPick = (nw) => {
  const { choice, repo, isChild, isLocal } = readWhere(nw);
  if (!isLocal || repo === AUTO_REPO) return false;
  const options = readCheckoutOptions({ nw, choice, repo, isChild, worktrees: readWorktreesSeen({ nw, repo }) });
  return isMainPick({ checkout: fitCheckout({ checkout: choice.checkout, options }), options });
};

// The pick whose place the name field takes: a new worktree's checkout, a new branch's branch.
/** @param {NwState} nw @returns {"checkout" | "mainBranch" | null} */
const getFieldKey = (nw) => {
  const { choice, repo, isChild, isLocal } = readWhere(nw);
  if (!isLocal) return null;
  const options = readCheckoutOptions({ nw, choice, repo, isChild, worktrees: readWorktreesSeen({ nw, repo }) });
  if (fitCheckout({ checkout: choice.checkout, options }) === NEW_WORKTREE) return "checkout";
  return choice.mainBranch === NEW_BRANCH && readIsMainPick(nw) ? "mainBranch" : null;
};

// The branch Start would switch the main checkout to now, a new one by its typed name.
/** @param {NwState} nw */
const readSwitchBranch = (nw) => {
  const { choice, repo } = readWhere(nw);
  const list = readBranchesSeen({ nw, repo });
  const mainBranch = getNamedBranch({ picked: choice.mainBranch ?? null, typed: nw.branch.value(), list });
  return getSwitchBranch({ choice: { ...choice, mainBranch }, isMain: readIsMainPick(nw), head: list?.head ?? null });
};

/** @param {{ view: any, key: PickerKey, groups: NwGroup[], value: string | null, isSearchable: boolean, cx: any }} params */
const openMenu = ({ view, key, groups, value, isSearchable, cx }) => {
  const nw = stateOf(view);
  if (!nw) return;
  nw.menu = key;
  nw.search.set_value("");
  const options = getMenuItems(groups).options;
  nw.menuIndex = Math.max(0, options.findIndex((o) => o.value === value));
  nw.scroll.scroll_to_item(Math.max(0, getMenuChild({ groups, n: nw.menuIndex })));
  if (isSearchable) nw.search.focus();
  else nw.handles.menu.focus();
  if (key === "checkout") {
    const { repo, main } = readWhere(nw);
    readWorktrees({ view, repo, main, cx, isFresh: true });
  }
  if (key === "mainBranch") {
    const { repo, main } = readWhere(nw);
    readBranches({ view, repo, main, cx, isFresh: true });
  }
  cx.notify();
};

/** @param {{ view: any, key: PickerKey, value: string | null, cx: any }} params */
const closeMenu = ({ view, key, value, cx }) => {
  const nw = stateOf(view);
  if (!nw) return;
  if (value !== null) {
    writeChoice({ key, value, nw });
    keepOpenDraft(nw);
  }
  nw.menu = null;
  if ((key === "checkout" && value === NEW_WORKTREE) || (key === "mainBranch" && value === NEW_BRANCH)) nw.branch.focus();
  // A picked branch is the last thing to say: ↵ in the field starts.
  else if (key === "mainBranch" && value !== null) nw.input.focus();
  else nw.handles[key]?.focus();
  cx.notify();
};

// ── Pieces ──

/**
 * A select in the sentence: the field look at its set width (PICK_W), a 12px chevron; its menu pops under
 * it (Popup, parts/newWorkSelect.js). children: what the field shows in place of the value's label.
 * @param {{ view: any, ui: Ui, key: PickerKey, groups: NwGroup[], value: string | null, isSearchable?: boolean, searchPlaceholder?: string,
 *   children?: any[] | null, iconName?: string | null, label?: string | null, isInvalid?: boolean }} params
 */
const picker = ({ view, ui, key, groups, value, isSearchable = false, searchPlaceholder = "", children = null, iconName = null, label = null, isInvalid = false }) => {
  const { tokens, c } = ui;
  const nw = stateOf(view);
  const isOpen = nw?.menu === key;
  const handle = nw?.handles[key];
  const isFocused = Boolean(handle?.is_focused()) && !isOpen;
  const id = `nw-${key}`;
  // Every option, a folded group's too: the value's label.
  const options = groups.flatMap((g) => g.options);
  /** @param {any} cx */
  const toggle = (cx) => {
    // The press that closed this menu from outside (on_mouse_down_out) does not open it again.
    if (nw?.closedMenu === key && Date.now() - nw.closedAt < REOPEN_GUARD_MS) return;
    if (isOpen) closeMenu({ view, key, value: null, cx });
    else openMenu({ view, key, groups, value, isSearchable, cx });
  };
  const shown = label ?? getOptionLabel({ options, value });
  let trigger = field({
    id, ui, isFocused, isInvalid, width: PICK_W,
    onClick: children ? null : toggle,
    children: children ?? [
      ...(iconName ? [icon({ name: iconName, size: tokens.size.iconSm, color: iconName === "crown" ? c.crown : c.textMuted })] : []),
      div().flex_1().min_w(0).truncate().child(shown),
      icon({ name: "down", size: tokens.size.iconSm, color: c.textMuted }),
    ],
  });
  if (!children) trigger = trigger.tooltip(shown);
  if (handle && !children) {
    trigger = trigger.track_focus(handle).on_key_down((/** @type {any} */ e, /** @type {any} */ cx) => {
      if (!["enter", "space", "down"].includes(e.key)) return;
      cx.stop_propagation();
      openMenu({ view, key, groups, value, isSearchable, cx });
    });
  }
  return Popup.new(`${id}-popup`, trigger).anchor("top_left")
    .when(isOpen && Boolean(nw), (/** @type {any} */ el) => el.content(menu({ view, ui, key, groups, value, isSearchable, searchPlaceholder })));
};

/** @param {{ view: any, ui: Ui, key: PickerKey, groups: NwGroup[], value: string | null, isSearchable: boolean, searchPlaceholder: string }} params */
const menu = ({ view, ui, key, groups, value, isSearchable, searchPlaceholder }) => {
  const nw = /** @type {NwState} */ (stateOf(view));
  const shown = isSearchable ? filterGroups({ groups, query: nw.search.value() }) : groups;
  const count = getMenuItems(shown).options.length;
  return selectMenu({
    id: `nw-menu-${key}`, ui, groups: shown, value, index: nw.menuIndex, search: isSearchable ? nw.search : null, searchPlaceholder,
    emptyText: NEW_WORK_COPY.noMatch, focus: nw.handles.menu, scroll: nw.scroll, width: key === "where" || key === "mainBranch" ? MENU_W.where : MENU_W.other,
    onMove: (step, cx) => {
      if (count === 0) return;
      nw.menuIndex = (Math.min(nw.menuIndex, count - 1) + step + count) % count;
      nw.scroll.scroll_to_item(Math.max(0, getMenuChild({ groups: shown, n: nw.menuIndex })));
      cx.notify();
    },
    onPick: (picked, cx) => closeMenu({ view, key, value: picked, cx }),
    onClose: (cx) => closeMenu({ view, key, value: null, cx }),
    onPin: key === "where" ? (repo, cx) => handlePin({ view, repo, cx }) : null,
    onFold: key === "where" ? (folder, cx) => handleFold({ view, folder, cx }) : null,
    pinCopy: { pin: NEW_WORK_COPY.pin, unpin: NEW_WORK_COPY.unpin },
    onMouseDownOut: (cx) => {
      nw.menu = null;
      nw.closedMenu = key;
      nw.closedAt = Date.now();
      // The keyboard would go with the menu; what the press lands on may still take it.
      nw.handles[key]?.focus();
      cx.notify();
    },
  });
};

// A pin on a [where] row: the repo pinned or unpinned in hub/new-agent.json; the menu stays open.
/** @param {{ view: any, repo: string, cx: any }} params */
const handlePin = ({ view, repo, cx }) => {
  const nw = stateOf(view);
  if (!nw) return;
  cx.spawn(async (/** @type {any} */ cx) => {
    const sources = await togglePin({ repo });
    if (sources) nw.sources = sources;
    nw.search.focus();
    cx.notify();
  });
};

// A click on a repos folder's title in [where]: it folds or opens (hub/new-agent.json); the menu
// stays open.
/** @param {{ view: any, folder: string, cx: any }} params */
const handleFold = ({ view, folder, cx }) => {
  const nw = stateOf(view);
  if (!nw) return;
  cx.spawn(async (/** @type {any} */ cx) => {
    const sources = await toggleFolder({ folder });
    if (sources) nw.sources = sources;
    nw.search.focus();
    cx.notify();
  });
};

// The + button and its menu (the New agent box's Add context): the select menu with a search, or the
// Docs link or Instructions field it turns into.
/** @param {{ view: any, ui: Ui }} params */
const plusMenu = ({ view, ui }) => {
  const { tokens, c } = ui;
  const nw = stateOf(view);
  const isOpen = nw?.menu === "plus";
  const id = "nw-plus";
  const handle = nw?.handles.plus;
  const isHover = isHovered({ ui, id });
  /** @param {any} cx */
  const toggle = (cx) => {
    if (nw?.closedMenu === "plus" && Date.now() - nw.closedAt < REOPEN_GUARD_MS) return;
    if (isOpen) closePlus({ view, cx });
    else openPlus({ view, cx });
  };
  let button = trackHover(div().id(id).relative().flex_none().size(tokens.size.ctlHSm).flex().items_center().justify_center()
    .rounded(tokens.radius.sm).border(1).border_color(handle?.is_focused() ? c.focus : isOpen ? c.focusLine : c.border).cursor_pointer()
    .tooltip(NEW_WORK_COPY.addContext)
    .child(hoverLayer({ id: `${id}-hover`, ui, isOn: isHover || isOpen, color: c.hover, radius: tokens.radius.sm }))
    .child(icon({ name: "plus", size: tokens.size.iconSm, color: isHover || isOpen ? c.text : c.textMuted }))
    .on_mouse_down("left", (/** @type {any} */ _e, /** @type {any} */ cx) => cx.stop_propagation())
    .on_click((/** @type {any} */ _e, /** @type {any} */ cx) => toggle(cx)), { ui, id });
  if (handle) {
    button = button.track_focus(handle).on_key_down((/** @type {any} */ e, /** @type {any} */ cx) => {
      if (!["enter", "space", "down"].includes(e.key)) return;
      cx.stop_propagation();
      openPlus({ view, cx });
    });
  }
  const popup = Popup.new("nw-plus-popup", button).anchor("top_left");
  if (!isOpen || !nw) return popup;
  if (nw.plusMode === "list") {
    const groups = filterGroups({ groups: getPlusGroups({ isLocal: readWhere(nw).isLocal, recent: readRecentTokens(nw) }), query: nw.search.value() });
    const count = getMenuItems(groups).options.length;
    return popup.content(selectMenu({
      id: "nw-menu-plus", ui, groups, value: null, index: nw.menuIndex, search: nw.search, searchPlaceholder: NEW_WORK_COPY.searchContext,
      emptyText: NEW_WORK_COPY.noMatch, focus: nw.handles.menu, scroll: nw.scroll, width: PLUS_W,
      onMove: (step, cx) => {
        if (count === 0) return;
        nw.menuIndex = (Math.min(nw.menuIndex, count - 1) + step + count) % count;
        nw.scroll.scroll_to_item(Math.max(0, getMenuChild({ groups, n: nw.menuIndex })));
        cx.notify();
      },
      onPick: (value, cx) => handlePlusPick({ view, value, cx }),
      onClose: (cx) => closePlus({ view, cx }),
      onMouseDownOut: (cx) => {
        nw.menu = null;
        nw.closedMenu = "plus";
        nw.closedAt = Date.now();
        nw.input.focus();
        cx.notify();
      },
    }));
  }
  const isDocs = nw.plusMode === "docs";
  const input = isDocs
    ? h_flex().h(tokens.size.ctlH).px(tokens.space.s4).items_center().rounded(tokens.radius.md).bg(c.island).border(1).border_color(c.fieldFocus)
      .child(div().flex_1().min_w(0).key_context(PLUS_FIELD_CONTEXT).child(Input.new(nw.docs).w_full().text_size(tokens.type.sm).text_color(c.text)))
    : div().h(NOTE_H).px(tokens.space.s4).py(tokens.space.s2).rounded(tokens.radius.md).bg(c.island).border(1).border_color(c.fieldFocus)
      .child(div().size_full().key_context(PLUS_NOTE_CONTEXT).child(Textarea.new(nw.note).size_full().text_size(tokens.type.sm).text_color(c.text)));
  return popup.content(v_flex().id("nw-plus-field").mt(tokens.space.s2).w(PLUS_W).p(tokens.space.s2).gap(tokens.space.s2)
    .bg(c.surface).border(1).border_color(c.border).rounded(tokens.radius.lg).shadow_lg()
    .on_action("nw-plus-add", (/** @type {any} */ _e, /** @type {any} */ cx) => handlePlusAdd({ view, cx }))
    .on_action("nw-plus-newline", (/** @type {any} */ _e, /** @type {any} */ cx) => {
      nw.note.replace("\n");
      cx.notify();
    })
    .on_action("nw-plus-back", (/** @type {any} */ _e, /** @type {any} */ cx) => closePlus({ view, cx }))
    .on_mouse_down_out((/** @type {any} */ _e, /** @type {any} */ cx) => {
      nw.menu = null;
      nw.plusMode = "list";
      nw.closedMenu = "plus";
      nw.closedAt = Date.now();
      nw.input.focus();
      cx.notify();
    })
    .child(div().px(tokens.space.s2).text_size(tokens.type.xs).text_color(c.textSubtle).child(isDocs ? NEW_WORK_COPY.docsTitle : NEW_WORK_COPY.instructionsTitle))
    .child(input)
    .child(div().px(tokens.space.s2).text_size(tokens.type.xs).text_color(c.textSubtle).child(isDocs ? NEW_WORK_COPY.docsHint : NEW_WORK_COPY.instructionsHint)));
};

// The model button and its menu: Claude's model and effort for this start, two lists side by side.
/** @param {{ view: any, ui: Ui }} params */
const modelMenu = ({ view, ui }) => {
  const { tokens, c } = ui;
  const nw = stateOf(view);
  const isOpen = nw?.menu === "model";
  const id = "nw-model";
  const handle = nw?.handles.model;
  const isHover = isHovered({ ui, id });
  let button = trackHover(h_flex().id(id).relative().flex_none().h(tokens.size.ctlHSm).px(tokens.space.s4).items_center().gap(tokens.space.s3)
    .rounded(tokens.radius.sm).border(1).border_color(handle?.is_focused() ? c.focus : isOpen ? c.focusLine : c.border).cursor_pointer()
    .tooltip(NEW_WORK_COPY.modelTip)
    .child(hoverLayer({ id: `${id}-hover`, ui, isOn: isHover || isOpen, color: c.hover, radius: tokens.radius.sm }))
    .child(div().relative().text_size(tokens.type.sm).text_color(isHover || isOpen ? c.text : c.textMuted).whitespace_nowrap().child(getModelLabel({ ...readChoice(), claude: readClaude(nw) })))
    .child(icon({ name: "down", size: tokens.size.iconSm, color: c.textMuted }))
    .on_mouse_down("left", (/** @type {any} */ _e, /** @type {any} */ cx) => cx.stop_propagation())
    .on_click((/** @type {any} */ _e, /** @type {any} */ cx) => {
      if (nw?.closedMenu === "model" && Date.now() - nw.closedAt < REOPEN_GUARD_MS) return;
      toggleModel({ view, cx });
    }), { ui, id });
  if (handle) {
    button = button.track_focus(handle).on_key_down((/** @type {any} */ e, /** @type {any} */ cx) => {
      if (!["enter", "space", "down"].includes(e.key)) return;
      cx.stop_propagation();
      toggleModel({ view, cx });
    });
  }
  const popup = Popup.new("nw-model-popup", button).anchor("top_left");
  if (!isOpen || !nw) return popup;
  const columns = readModelColumns(nw);
  return popup.content(columnsMenu({
    id: "nw-menu-model", ui, columns, column: nw.menuColumn, index: nw.menuIndex, focus: nw.handles.menu, width: MODEL_MENU_W, footer: NEW_WORK_COPY.defaultHint,
    onMove: (step, cx) => {
      const count = columns[nw.menuColumn].options.length;
      nw.menuIndex = (nw.menuIndex + step + count) % count;
      cx.notify();
    },
    // The other list, on its picked row.
    onSide: (step, cx) => {
      nw.menuColumn = Math.max(0, Math.min(columns.length - 1, nw.menuColumn + step));
      nw.menuIndex = getModelIndex(nw, nw.menuColumn);
      cx.notify();
    },
    onPick: (key, value, cx) => handleModelPick({ view, key, value, cx }),
    onClose: (cx) => closeModel({ view, cx }),
    onMouseDownOut: (cx) => {
      nw.menu = null;
      nw.closedMenu = "model";
      nw.closedAt = Date.now();
      nw.input.focus();
      cx.notify();
    },
  }));
};

// The bar under the text: + (Add context), / (Skills) and the model, and at the right the keys.
/** @param {{ view: any, ui: Ui }} params */
const bar = ({ view, ui }) => {
  const { tokens, c } = ui;
  const slashId = "nw-slash";
  const isSlashHover = isHovered({ ui, id: slashId });
  const isFull = Boolean(stateOf(view)?.isFull);
  return h_flex().id("nw-bar").flex_none().w_full().items_center().gap(tokens.space.s3).px(tokens.space.s4).pb(tokens.space.s4)
    .child(plusMenu({ view, ui }))
    .child(trackHover(div().id(slashId).relative().flex_none().size(tokens.size.ctlHSm).flex().items_center().justify_center()
      .rounded(tokens.radius.sm).border(1).border_color(c.border).cursor_pointer().tooltip(NEW_WORK_COPY.skills)
      .child(hoverLayer({ id: `${slashId}-hover`, ui, isOn: isSlashHover, color: c.hover, radius: tokens.radius.sm }))
      .child(div().relative().font_family(ui.mono).text_size(tokens.type.sm).text_color(isSlashHover ? c.text : c.textMuted).child("/"))
      .on_mouse_down("left", (/** @type {any} */ _e, /** @type {any} */ cx) => cx.stop_propagation())
      .on_click((/** @type {any} */ _e, /** @type {any} */ cx) => insertTrigger({ view, trigger: "/", cx })), { ui, id: slashId }))
    .child(modelMenu({ view, ui }))
    .child(div().flex_1())
    .child(div().flex_none().text_size(tokens.type.xs).text_color(c.textSubtle).child(isFull ? NEW_WORK_COPY.barHintFull : NEW_WORK_COPY.barHint))
    .child(iconButton({
      id: "nw-full", ui, iconName: isFull ? "collapse" : "expand", size: "sm", idleColor: c.textMuted,
      tooltip: isFull ? NEW_WORK_COPY.exitFullScreen : NEW_WORK_COPY.fullScreen, onClick: () => handleFull({ view }),
    }));
};

// A new worktree's or a new branch's name typed in place (the New agent box's checkout part), filled
// from a ticket in the prompt, else required, and the chevron that opens that pick's menu.
/** @param {{ view: any, ui: Ui, key: "checkout" | "mainBranch", groups: NwGroup[] }} params */
const branchChildren = ({ view, ui, key, groups }) => {
  const { tokens, c } = ui;
  const nw = /** @type {NwState} */ (stateOf(view));
  const chevronId = `nw-${key}-open`;
  const isWorktree = key === "checkout";
  const menuOf = { view, key, groups, value: isWorktree ? NEW_WORKTREE : NEW_BRANCH, isSearchable: !isWorktree };
  const isChevronHover = isHovered({ ui, id: chevronId });
  return [
    icon({ name: isWorktree ? "worktree" : "branch", size: tokens.size.iconSm, color: c.textMuted }),
    div().id("nw-branch").relative().flex_1().min_w(0).key_context(BRANCH_CONTEXT)
      .on_action("nw-start", (/** @type {any} */ _e, /** @type {any} */ cx) => handleStart({ view, cx }))
      .on_action("nw-branch-menu", (/** @type {any} */ _e, /** @type {any} */ cx) => openMenu({ ...menuOf, cx }))
      .when(nw.branch.value() === "", (/** @type {any} */ b) => b.child(div().absolute().top(0).left(0).w_full().truncate().text_size(tokens.type.sm)
        .text_color(nw.problem === "branch" ? c.blockedText : c.textSubtle).child(isWorktree ? NEW_WORK_COPY.worktreePlaceholder : NEW_WORK_COPY.branchPlaceholder)))
      .child(Input.new(nw.branch).w_full().text_size(tokens.type.sm).text_color(c.text))
      .tooltip(isWorktree ? NEW_WORK_COPY.branchTip : NEW_WORK_COPY.newBranchTip),
    trackHover(div().id(chevronId).relative().flex_none().size(tokens.size.ctlHSm - 4).flex().items_center().justify_center().rounded(tokens.radius.sm).cursor_pointer()
      .child(hoverLayer({ id: `${chevronId}-hover`, ui, isOn: isChevronHover, color: c.hover, radius: tokens.radius.sm }))
      .child(icon({ name: "down", size: tokens.size.iconSm, color: isChevronHover ? c.text : c.textMuted }))
      .on_mouse_down("left", (/** @type {any} */ _e, /** @type {any} */ cx) => cx.stop_propagation())
      .on_click((/** @type {any} */ _e, /** @type {any} */ cx) => {
        if (nw.closedMenu === key && Date.now() - nw.closedAt < REOPEN_GUARD_MS) return;
        if (nw.menu === key) closeMenu({ view, key, value: null, cx });
        else openMenu({ ...menuOf, cx });
      }), { ui, id: chevronId }),
  ];
};

// The / @ # list under the field's text: mono values, a skill's description or a link's title after it.
/** @param {{ view: any, ui: Ui, list: NonNullable<ReturnType<typeof readPicker>>, area: { width: number, height: number } }} params */
const pickList = ({ view, ui, list, area }) => {
  const { tokens, c } = ui;
  const nw = /** @type {NwState} */ (stateOf(view));
  const picked = Math.min(nw.pickIndex, list.items.length - 1);
  // Under the caret's line (above it when the dialog's box has no room below), as wide as the text.
  const listH = Math.max(1, list.items.length) * tokens.size.rowH + 2 * tokens.space.s2 + 2;
  // The text's box: under the head, the well's padding and border, and the body's own padding.
  const { top } = getPickPlace({
    text: nw.input.value(), spans: nw.input.tokens(), cursor: nw.input.selected_range().end,
    textTop: tokens.size.headH + 1 + tokens.space.s5 + 1 + NAME_ROW_H + 1 + tokens.space.s4, textW: area.width - 4 * tokens.space.s5 - 2,
    textH: (nw.isFull ? area.height - FULL_CHROME_H : TEXT_H) - tokens.space.s4,
    lineH: TEXT_LINE_H, charW: TEXT_CHAR_W, listH, roomH: area.height, gap: PICK_GAP,
  });
  const box = v_flex().id("nw-pick").absolute().top(top).left(tokens.space.s5).right(tokens.space.s5)
    .p(tokens.space.s2).bg(c.surface).border(1).border_color(c.border).rounded(tokens.radius.lg).shadow_lg();
  if (list.items.length === 0) {
    return box.child(div().h(tokens.size.rowH).px(tokens.space.s4).flex().items_center().text_size(tokens.type.sm).text_color(c.textMuted).child(list.note ?? ""));
  }
  return box.children(list.items.map((item, index) => {
    const id = `nw-pick-${index}`;
    return trackHover(div().id(id).relative().h(tokens.size.rowH).w_full().rounded(tokens.radius.sm).cursor_pointer()
      .child(hoverLayer({ id: `${id}-hover`, ui, isOn: index === picked || isHovered({ ui, id }), color: c.hover, radius: tokens.radius.sm }))
      .child(h_flex().relative().size_full().min_w(0).items_center().gap(tokens.space.s4).px(tokens.space.s4).text_size(tokens.type.sm)
        .child(div().flex_none().font_family(ui.mono).text_color(c.text).child(item.label))
        .when(Boolean(item.title), (/** @type {any} */ b) => b.child(div().flex_1().min_w(0).truncate().text_color(c.textMuted).child(item.title))))
      .on_mouse_down("left", (/** @type {any} */ _e, /** @type {any} */ cx) => cx.stop_propagation())
      .on_click((/** @type {any} */ _e, /** @type {any} */ cx) => handlePick({ view, item, cx })), { ui, id });
  }));
};

// A chip's PR or issue state, from the # lists read for the repo.
/** @param {{ nw: NwState | null, ctx: import("gpui-base").InlineTokenContext }} params */
const readChipState = ({ nw, ctx }) => {
  const kind = getTokenKind(ctx.token);
  return kind === "pr" || kind === "issue" ? readLinkState({ lists: Object.values(nw?.links ?? {}), url: ctx.token.text }) : null;
};

// The field: the textarea, its keys bound to ↵ Start and ⇧↵ newline, or to the picker while it shows.
/** @param {{ view: any, ui: Ui, list: ReturnType<typeof readPicker> }} params */
const body = ({ view, ui, list }) => {
  const { tokens, c } = ui;
  const nw = stateOf(view);
  const isFull = Boolean(nw?.isFull);
  const box = div().id("nw-body").relative().w_full().px(tokens.space.s5).pt(tokens.space.s4)
    .when(isFull, (/** @type {any} */ el) => el.flex_1().min_h(0))
    .when(!isFull, (/** @type {any} */ el) => el.h(TEXT_H));
  if (!nw) {
    return box.child(div().text_size(tokens.type.md).text_color(c.textSubtle).child(NEW_WORK_COPY.placeholder));
  }
  box.on_drop((/** @type {{ paths: string[] }} */ { paths }, /** @type {any} */ cx) => handleDrop({ view, paths, cx }));
  /** @param {number} step @param {any} cx */
  const move = (step, cx) => {
    if (!list || list.items.length === 0) return;
    nw.pickIndex = (Math.min(nw.pickIndex, list.items.length - 1) + step + list.items.length) % list.items.length;
    cx.notify();
  };
  const textarea = Textarea.new(nw.input).size_full().text_size(tokens.type.md).line_height(`${TEXT_LINE_H}px`).text_color(c.text)
    .token((/** @type {any} */ ctx) => tokenChip({ ui, ctx, state: readChipState({ nw, ctx }) }))
    .on_token_click((/** @type {any} */ e, /** @type {any} */ cx) => handleTokenClick({ view, token: e.token, cx }));
  const placeholder = div().absolute().top(tokens.space.s4).left(tokens.space.s5).text_size(tokens.type.md).line_height(`${TEXT_LINE_H}px`).text_color(c.textSubtle)
    .child(NEW_WORK_COPY.placeholder);
  if (nw.input.value() === "") box.child(placeholder);
  if (list) {
    return box.key_context(PICK_CONTEXT)
      .on_action("nw-pick-prev", (/** @type {any} */ _e, /** @type {any} */ cx) => move(-1, cx))
      .on_action("nw-pick-next", (/** @type {any} */ _e, /** @type {any} */ cx) => move(1, cx))
      .on_action("nw-pick", (/** @type {any} */ _e, /** @type {any} */ cx) => {
        const item = list.items[Math.min(nw.pickIndex, list.items.length - 1)];
        if (item) handlePick({ view, item, cx });
        else {
          nw.dismissed = `${list.query.trigger}${list.query.start}`;
          cx.notify();
        }
      })
      .on_action("nw-pick-dismiss", (/** @type {any} */ _e, /** @type {any} */ cx) => {
        nw.dismissed = `${list.query.trigger}${list.query.start}`;
        cx.notify();
      })
      .child(textarea);
  }
  return box.key_context(nw.isFull ? TASK_FULL_CONTEXT : TASK_CONTEXT)
    .on_action("nw-start", (/** @type {any} */ _e, /** @type {any} */ cx) => handleStart({ view, cx }))
    .on_action("nw-newline", (/** @type {any} */ _e, /** @type {any} */ cx) => {
      nw.input.replace("\n");
      cx.notify();
    })
    .child(textarea);
};

// The Name row at the top of the well: the field with "Name" as its placeholder (the body's look),
// "optional" until it has the keyboard. ↵ moves to the prompt; the name becomes the agent's (empty:
// named from the prompt).
/** @param {{ view: any, ui: Ui }} params */
const nameRow = ({ view, ui }) => {
  const { tokens, c } = ui;
  const nw = stateOf(view);
  const placeholder = div().absolute().top(0).left(0).h_full().flex().items_center().text_size(tokens.type.md).line_height(`${TEXT_LINE_H}px`)
    .text_color(c.textSubtle).whitespace_nowrap().child(NEW_WORK_COPY.name);
  const row = h_flex().id("nw-name").flex_none().w_full().h(NAME_ROW_H).items_center().gap(tokens.space.s4).px(tokens.space.s5)
    .border_b(1).border_color(c.hairline);
  if (!nw) return row.child(div().relative().flex_1().h_full().child(placeholder));
  return row.key_context(NAME_CONTEXT)
    .on_action("nw-name-done", (/** @type {any} */ _e, /** @type {any} */ cx) => {
      nw.input.focus();
      cx.notify();
    })
    .child(div().relative().flex_1().min_w(0).h_full().flex().items_center().accessibility_label(NEW_WORK_COPY.name)
      .when(nw.name.value() === "", (/** @type {any} */ el) => el.child(placeholder))
      .child(Input.new(nw.name).w_full().text_size(tokens.type.md).font_weight(500).text_color(c.text)))
    .when(!nw.isNameFocused && nw.name.value() === "", (/** @type {any} */ el) => el.child(div().flex_none().text_size(tokens.type.xs).text_color(c.textSubtle)
      .child(NEW_WORK_COPY.nameOptional)));
};

// "[machine] / [where] / [checkout] → [type]", the New agent box's order; the main checkout adds its
// "/ [branch]". Each pick has a small label over it. Another machine drops the checkout: its space decides.
/** @param {{ view: any, ui: Ui }} params */
const sentence = ({ view, ui }) => {
  const { tokens, c } = ui;
  const nw = stateOf(view);
  const world = readWorld();
  const { choice, repo, main, leads, isChild, isLocal } = readWhere(nw);
  const worktrees = isLocal ? readWorktrees({ view, repo, main }) : [];
  const checkoutOptions = nw ? readCheckoutOptions({ nw, choice, repo, isChild, worktrees }) : [];
  const checkout = fitCheckout({ checkout: choice.checkout, options: checkoutOptions });
  const typeGroups = getTypeGroups({ leads });
  const typeValue = getTypeValue({ choice, lead: readLeadId() });
  const whereGroups = getWhereGroups({ spaces: world.spaces, spaceRepos: readSpaceRepos(nw), listed: nw?.sources?.listed ?? [], pinned: nw?.sources?.pinned ?? [],
    collapsed: nw?.sources?.collapsed ?? [],
  });
  const whereValue = getWhereValue({ choice, spaces: world.spaces, spaceRepos: readSpaceRepos(nw) });
  const where = whereGroups.flatMap((g) => g.options).find((o) => o.value === whereValue) ?? null;
  const sep = (/** @type {string} */ text) => h_flex().flex_none().h(tokens.size.ctlH).items_center().text_color(c.textSubtle).child(text);
  const labels = NEW_WORK_COPY.pickLabels;
  const labeled = (/** @type {string} */ text, /** @type {any} */ pick) => v_flex().flex_none().gap(tokens.space.s2)
    .child(div().px(tokens.space.s1).text_size(tokens.type.xs).text_color(c.textSubtle).child(text))
    .child(pick);
  /** @type {NwGroup[]} */
  const checkoutGroups = [{ title: null, options: checkoutOptions }];
  const isMain = Boolean(nw) && isLocal && repo !== AUTO_REPO && isMainPick({ checkout, options: checkoutOptions });
  const branches = isMain ? readBranches({ view, repo, main }) : null;
  const mainBranch = choice.mainBranch ?? branches?.head ?? null;
  const branchGroups = branches ? getBranchGroups(branches) : [];
  const isNewBranch = mainBranch === NEW_BRANCH;
  return h_flex().id("nw-sentence").w_full().flex_wrap().items_end().gap(tokens.space.s3).px(tokens.space.s5).pb(tokens.space.s5)
    .text_size(tokens.type.sm).text_color(c.textMuted)
    .child(labeled(labels.machine, picker({
      view, ui, key: "machine", groups: [{ title: null, options: getMachineOptions({ spaces: world.spaces }) }], value: choice.machine,
      iconName: isLocal ? "laptop" : "server",
    })))
    .child(sep("/"))
    .child(labeled(isLocal ? labels.repo : labels.space, picker({
      view, ui, key: "where", groups: whereGroups, value: whereValue, isSearchable: true, searchPlaceholder: NEW_WORK_COPY.searchWhere, iconName: where?.icon ?? "space",
      // Not in the list, or the list still loads: its name, never the value.
      label: where ? null : getWhereLabel({ choice, spaces: world.spaces, spaceRepos: readSpaceRepos(nw) }),
    })))
    .when(isLocal, (/** @type {any} */ el) => el.child(sep("/"))
      .child(labeled(labels.checkout, picker({
        view, ui, key: "checkout", groups: checkoutGroups, value: checkout,
        iconName: checkoutOptions.find((o) => o.value === checkout)?.icon ?? null,
        children: checkout === NEW_WORKTREE && nw ? branchChildren({ view, ui, key: "checkout", groups: checkoutGroups }) : null,
        isInvalid: checkout === NEW_WORKTREE && nw?.problem === "branch",
      }))))
    // Shown once git listed the branches: a repo it cannot read has none to pick.
    .when(branches !== null, (/** @type {any} */ el) => el.child(sep("/"))
      .child(labeled(labels.branch, picker({
        view, ui, key: "mainBranch", groups: branchGroups, value: mainBranch, isSearchable: true,
        children: isNewBranch ? branchChildren({ view, ui, key: "mainBranch", groups: branchGroups }) : null,
        isInvalid: nw?.problem === "switch" || (isNewBranch && nw?.problem === "branch"),
        searchPlaceholder: NEW_WORK_COPY.searchBranch, iconName: "branch", label: mainBranch ?? NEW_WORK_COPY.noBranch,
      }))))
    .child(sep("→"))
    .child(labeled(labels.type, picker({
      view, ui, key: "type", groups: typeGroups, value: typeValue, label: getTypeLabel({ groups: typeGroups, value: typeValue }),
      iconName: choice.type === "agent" ? null : "crown",
      isSearchable: getMenuItems(typeGroups).options.length >= TYPE_SEARCH_MIN, searchPlaceholder: NEW_WORK_COPY.searchType,
    })));
};

// Under the line while Start would switch the main checkout: to which branch, and how many agents
// already work there (their files change too).
/** @param {{ view: any, ui: Ui }} params */
const switchNote = ({ view, ui }) => {
  const nw = stateOf(view);
  if (!nw) return null;
  const { repo, spaceRepos } = readWhere(nw);
  const picked = readSwitchBranch(nw);
  // Nothing to say until a new branch has its name.
  if (!picked || picked === NEW_BRANCH || nw.problem === "switch") return null;
  const inMain = spaceRepos.filter((s) => s.repo === repo && !s.isWorktree).map((s) => s.space);
  const agents = readWorld().members.filter((m) => m.space !== null && inMain.includes(m.space)).length;
  return noteLine({ ui, id: "nw-switch-note", text: NEW_WORK_COPY.switchNote({ ...readMainBranch(picked), agents }) });
};

// Under the line: the code a new worktree starts from, for a fork's PR or a PR's branch you changed.
/** @param {{ view: any, ui: Ui }} params */
const codeNote = ({ view, ui }) => {
  const nw = stateOf(view);
  if (!nw) return null;
  const { isChild, isLocal } = readWhere(nw);
  const text = getCodeNote({
    text: nw.input.value(), branch: nw.branch.value(), opened: nw.given?.branch || null, checkout: getFieldKey(nw) === "checkout" ? NEW_WORKTREE : "", isChild, isLocal,
  });
  return text ? noteLine({ ui, id: "nw-code-note", text }) : null;
};

/** @param {{ ui: Ui, id: string, text: string }} params */
const noteLine = ({ ui, id, text }) => {
  const { tokens, c } = ui;
  return div().id(id).w_full().px(tokens.space.s5).pb(tokens.space.s5).mt(-tokens.space.s3).text_size(tokens.type.sm).text_color(c.textMuted).child(text);
};

// The rail takes the keyboard on Tab: its keys walk, open, delete and undo.
/** @param {{ view: any, el: any }} params */
const railFocus = ({ view, el }) => {
  const handle = stateOf(view)?.handles.rail;
  if (!handle) return el;
  return el.key_context(RAIL_CONTEXT).track_focus(handle)
    .on_action("nw-rail-prev", (/** @type {any} */ _e, /** @type {any} */ cx) => handleRailStep({ view, step: -1, cx }))
    .on_action("nw-rail-next", (/** @type {any} */ _e, /** @type {any} */ cx) => handleRailStep({ view, step: 1, cx }))
    .on_action("nw-rail-open", (/** @type {any} */ _e, /** @type {any} */ cx) => handleRailOpen({ view, cx }))
    .on_action("nw-rail-delete", (/** @type {any} */ _e, /** @type {any} */ cx) => handleRailDelete({ view, cx }))
    .on_action("nw-rail-undo", (/** @type {any} */ _e, /** @type {any} */ cx) => handleUndoDelete({ view, cx }));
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

// The width drag ends: its width is kept for the next open (956 is no width of its own).
/** @param {NwState} nw */
const endWidthDrag = (nw) => {
  nw.widthDrag = null;
  writeStore({ name: "nwWidth", value: nw.dragW === NW_WIDTH.base ? null : nw.dragW });
};

// A side grip: drag it to widen or narrow the dialog from the center; a line shows on hover and
// while dragging.
/** @param {{ view: any, ui: Ui, side: -1 | 1, width: number }} params */
const widthGrip = ({ view, ui, side, width }) => {
  const { c } = ui;
  const nw = /** @type {NwState} */ (stateOf(view));
  const id = side < 0 ? "nw-grip-left" : "nw-grip-right";
  const isOn = isHovered({ ui, id }) || nw.widthDrag?.side === side;
  const el = div().id(id).absolute().top(GRIP.inset).bottom(GRIP.inset).w(GRIP.w).cursor_ew_resize().flex().items_center().justify_center()
    .child(div().w(GRIP.line).h(GRIP.lineH).rounded(GRIP.line).bg(c.focusLine).opacity(isOn ? 1 : 0))
    .on_mouse_down("left", (/** @type {any} */ e, /** @type {any} */ cx) => {
      cx.stop_propagation();
      nw.widthDrag = { startW: width, startX: e.position.x, side };
      nw.dragW = width;
      cx.notify();
    });
  return trackHover(side < 0 ? el.left(-GRIP.out) : el.right(-GRIP.out), { ui, id });
};

// The close bar in place of the footer: the question, Discard, Keep writing esc and Save draft ↵.
/** @param {{ view: any, ui: Ui, hasRail: boolean }} params */
const closeBar = ({ view, ui, hasRail }) => {
  const { tokens, c } = ui;
  const nw = /** @type {NwState} */ (stateOf(view));
  return h_flex().id("nw-confirm").w_full().items_center().gap(tokens.space.s3).pl(tokens.space.s6).pr(tokens.space.s5).py(tokens.space.s4)
    .border_t(1).border_color(c.needsLine).bg(c.needsSubtle).rounded_br(tokens.radius.lg).when(!hasRail, (/** @type {any} */ el) => el.rounded_bl(tokens.radius.lg))
    .key_context(CONFIRM_CONTEXT).track_focus(nw.handles.confirm)
    .on_action("nw-confirm-save", () => handleSaveAndClose({ view }))
    .on_action("nw-confirm-discard", () => handleDiscard({ view }))
    .child(div().flex_1().min_w(0).truncate().text_size(tokens.type.sm).text_color(c.text).child(NEW_WORK_COPY.closeConfirm))
    .child(button({ id: "nw-discard", ui, label: NEW_WORK_COPY.discard, variant: "ghost", kbdText: "⌘⌫", onClick: () => handleDiscard({ view }) }))
    .child(button({ id: "nw-keep", ui, label: NEW_WORK_COPY.keepWriting, variant: "ghost", kbdText: "esc", onClick: (cx) => handleKeepWriting({ view, cx }) }))
    .child(button({ id: "nw-save-close", ui, label: NEW_WORK_COPY.saveDraft, variant: "primary", kbdText: "↵", onClick: () => handleSaveAndClose({ view }) }));
};

/** @param {{ view: any, ui: Ui }} params */
const footer = ({ view, ui }) => {
  const { tokens, c } = ui;
  const nw = stateOf(view);
  const isFocused = (/** @type {string} */ stop) => Boolean(nw?.handles[stop]?.is_focused());
  return h_flex().id("nw-foot").w_full().items_center().gap(tokens.space.s3).pl(tokens.space.s4).pr(tokens.space.s5).py(tokens.space.s4)
    .border_t(1).border_color(c.hairline)
    .child(focusable({
      view, stop: "save", onPress: (cx) => handleSaveDraft({ view, cx }),
      el: button({
        id: "nw-save", ui, label: NEW_WORK_COPY.saveDraft, iconName: "file", variant: "ghost", kbdText: "⌘S", isFocused: isFocused("save"),
        onClick: (cx) => handleSaveDraft({ view, cx }),
      }),
    }))
    .child(div().flex_1())
    .child(focusable({
      view, stop: "cancel", onPress: (cx) => handleCancel({ view, cx }),
      el: button({ id: "nw-cancel", ui, label: NEW_WORK_COPY.cancel, variant: "ghost", kbdText: "esc", isFocused: isFocused("cancel"), onClick: (cx) => handleCancel({ view, cx }) }),
    }))
    .child(focusable({
      view, stop: "start", onPress: (cx) => handleStart({ view, cx }),
      el: button({ id: "nw-start", ui, label: nw?.starting ? NEW_WORK_COPY.starting : NEW_WORK_COPY.startButton, variant: "primary", kbdText: nw?.isFull ? "⌘↵" : "↵", isFocused: isFocused("start"), onClick: (cx) => handleStart({ view, cx }) }),
    }));
};

/** @param {{ view: any, ui: Ui }} params */
export const render = ({ view, ui }) => {
  const { tokens, c } = ui;
  const nw = stateOf(view);
  if (nw) nw.picks = readPicks(nw);
  const list = nw && !nw.menu ? readPicker(nw) : null;
  const isIn = nw ? isEntered({ stages: nw.stages, key: STAGE_KEY }) : true;
  const now = Date.now();
  const drafts = readNwDrafts();
  const rows = getDraftRows({ drafts, spaces: readWorld().spaces, spaceRepos: readSpaceRepos(nw), now, order: nw?.railOrder ?? null });
  const openDraft = nw?.draftId ? drafts.find((d) => d.id === nw.draftId) ?? null : null;
  const hasDraftRows = rows.length > 0 || Boolean(nw?.deleted);
  const isRailOn = isRailOpen();
  const hasRail = hasDraftRows && isRailOn;
  const isRailFocused = Boolean(nw?.handles.rail?.is_focused());
  const isFull = Boolean(nw?.isFull);
  const railW = hasRail ? RAIL_W : 0;
  // The prompt column: its kept or dragged width held to the window, or in full screen what the
  // window leaves (measurements are legal in render).
  const size = !checking() && typeof window !== "undefined" ? window.viewport_size() : null;
  const mainW = getDialogWidth({ width: nw?.dragW ?? /** @type {number | null} */ (readStore("nwWidth")), viewport: size?.width ?? null, railW });
  const area = isFull && size
    ? { width: size.width - 2 * FULL_INSET - railW, height: size.height - 2 * FULL_INSET }
    : { width: mainW, height: DIALOG_BOX.height };
  const note = switchNote({ view, ui }) ?? codeNote({ view, ui });
  const problem = nw?.problem ?? null;
  const isPromptInvalid = problem === "empty" || problem === "images";
  const main = v_flex().id("nw-main").relative()
    .when(isFull, (/** @type {any} */ el) => el.flex_1().min_w(0).h_full())
    .when(!isFull, (/** @type {any} */ el) => el.flex_none().w(mainW))
    .child(h_flex().id("nw-head").h(tokens.size.headH).w_full().items_center().gap(tokens.space.s4).pl(tokens.space.s6).pr(tokens.space.s5)
      .border_b(1).border_color(c.hairline)
      .child(div().text_size(tokens.type.base).font_weight(600).text_color(c.text).whitespace_nowrap().child(NEW_WORK_COPY.title))
      .when(openDraft !== null, (/** @type {any} */ el) => el.child(h_flex().items_center().gap(tokens.space.s2).text_size(tokens.type.xs).text_color(c.textSubtle)
        .child(icon({ name: "check", size: tokens.size.iconSm, color: c.done }))
        .child(now - (openDraft?.at ?? now) < JUST_NOW_MS ? NEW_WORK_COPY.draftSavedNow : NEW_WORK_COPY.draftStatus(getWaitText({ since: openDraft?.at ?? now, now })))))
      .child(div().flex_1())
      .when(hasDraftRows, (/** @type {any} */ el) => el.child(iconButton({
        id: "nw-rail-toggle", ui, iconName: "sidebar", size: "sm", isPressed: isRailOn, idleColor: c.textMuted,
        tooltip: isRailOn ? NEW_WORK_COPY.hideDrafts : NEW_WORK_COPY.showDrafts, ariaLabel: isRailOn ? NEW_WORK_COPY.hideDrafts : NEW_WORK_COPY.showDrafts,
        onClick: (cx) => handleRailToggle({ view, cx }),
      })))
      .child(iconButton({ id: "nw-close", ui, iconName: "x", size: "sm", idleColor: c.textMuted, tooltip: "Close  esc", onClick: (cx) => handleCancel({ view, cx }) })))
    .child(v_flex().id("nw-well-pad").w_full().px(tokens.space.s5).pt(tokens.space.s5).pb(tokens.space.s4)
      .when(isFull, (/** @type {any} */ el) => el.flex_1().min_h(0))
      .child(v_flex().id("nw-well").w_full().when(isFull, (/** @type {any} */ el) => el.flex_1().min_h(0)).rounded(tokens.radius.md).bg(c.chrome).border(1).border_color(isPromptInvalid ? c.blockedLine : c.hairline)
        .child(nameRow({ view, ui }))
        .child(body({ view, ui, list }))
        .child(bar({ view, ui }))))
    .child(sentence({ view, ui }))
    .when(problem !== null, (/** @type {any} */ el) => el.child(div().id("nw-problem").w_full().px(tokens.space.s5).pb(tokens.space.s5).mt(-tokens.space.s3)
      .text_size(tokens.type.sm).text_color(c.blockedText).child(nw && problem ? getProblemText({ problem, isNewBranch: getFieldKey(nw) === "mainBranch", refusal: nw.refusal }) : null)))
    .when(note !== null, (/** @type {any} */ el) => el.child(note))
    .child(nw?.isConfirm ? closeBar({ view, ui, hasRail }) : footer({ view, ui }))
    .when(list !== null, (/** @type {any} */ el) => el.child(pickList({ view, ui, list: /** @type {any} */ (list), area })));
  // The rail of drafts on the left while there is one; the dialog grows by its width.
  const panelW = mainW + railW;
  const panel = h_flex().id("nw-panel").relative().items_start().bg(c.surface)
    .when(isFull, (/** @type {any} */ el) => el.size_full())
    .when(!isFull, (/** @type {any} */ el) => el.w(panelW)).border(1).border_color(c.border).rounded(tokens.radius.lg).shadow_2xl()
    .when(hasRail, (/** @type {any} */ el) => el.child(railFocus({
      view,
      el: draftRail({
        ui, rows, openId: nw?.draftId ?? null, focusIndex: isRailFocused ? nw?.railIndex ?? null : null, hasDeleted: Boolean(nw?.deleted),
        onOpen: (id, cx) => handleOpenDraft({ view, id, cx }),
        onDelete: (id, cx) => handleDeleteDraft({ view, id, cx }),
        onNew: (cx) => handleNewPrompt({ view, cx }),
        onUndo: (cx) => handleUndoDelete({ view, cx }),
      }),
    })))
    .child(main);
  return h_flex().id("nw-root").size_full().items_start().justify_center().key_context(DIALOG_CONTEXT)
    .when(isFull, (/** @type {any} */ el) => el.p(FULL_INSET))
    .on_window_mouse_move((/** @type {any} */ e, /** @type {any} */ cx) => {
      if (!nw?.widthDrag) return;
      // Released outside the window: the drag ends where it is.
      if (e.pressed_button !== "left") {
        endWidthDrag(nw);
        cx.notify();
        return;
      }
      nw.dragW = getDialogWidth({ width: getDraggedWidth({ ...nw.widthDrag, x: e.position.x }), viewport: size?.width ?? null, railW });
      cx.notify();
    })
    .on_window_mouse_up("left", (/** @type {any} */ _e, /** @type {any} */ cx) => {
      if (!nw?.widthDrag) return;
      endWidthDrag(nw);
      cx.notify();
    })
    .on_action("nw-save-draft", (/** @type {any} */ _e, /** @type {any} */ cx) => handleSaveDraft({ view, cx }))
    .on_action("nw-next", (/** @type {any} */ _e, /** @type {any} */ cx) => handleTab({ view, step: 1, cx }))
    .on_action("nw-prev", (/** @type {any} */ _e, /** @type {any} */ cx) => handleTab({ view, step: -1, cx }))
    .on_action("nw-close", (/** @type {any} */ _e, /** @type {any} */ cx) => handleEscape({ view, cx }))
    .on_action("nw-model", (/** @type {any} */ _e, /** @type {any} */ cx) => toggleModel({ view, cx }))
    .on_action("nw-full", () => handleFull({ view }))
    .on_action("nw-attach-menu", (/** @type {any} */ _e, /** @type {any} */ cx) => (nw?.menu === "plus" ? closePlus({ view, cx }) : openPlus({ view, cx })))
    .on_action("nw-attach-files", (/** @type {any} */ _e, /** @type {any} */ cx) => attachFiles({ view, cx }))
    .on_action("nw-attach-folder", (/** @type {any} */ _e, /** @type {any} */ cx) => attachFolder({ view, cx }))
    .on_action("nw-attach-link", (/** @type {any} */ _e, /** @type {any} */ cx) => {
      if (!nw || !readWhere(nw).isLocal) return;
      nw.menu = null;
      insertTrigger({ view, trigger: "#", cx });
    })
    .child(pop(div().id("nw-pop").relative().when(isFull, (/** @type {any} */ el) => el.size_full()).when(!isFull, (/** @type {any} */ el) => el.w(panelW))
      .child(panel)
      .when(!isFull && nw !== null, (/** @type {any} */ el) => el.child(widthGrip({ view, ui, side: -1, width: mainW })).child(widthGrip({ view, ui, side: 1, width: mainW }))),
    { isIn, motion: ui.motion }));
};
