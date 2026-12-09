// Omnia agents: Herdr's agents list (copied from its `agents` mod, then changed) with leads.
// Four built-in views (By status, By space, By lead, By machine; groupAgents.js) and custom views
// (views.js: named views whose sections group agents, Unsorted last) picked from the view menu
// beside "Agents"; the header names the view, and a pen edits a custom one. The space is the container: rows sit under their group on a guide line in the
// space's color, and rows out of their space's group name it. Each row shows its program's icon (Claude); a lead's
// has a gold crown. Groups fold and stay folded. A lead is a Claude session that follows agents
// in any space or machine (leads.js): an agent with live omnia-child children. The New agent box's
// Start as lead sends the lead brief (lead-brief.md) with the task, which starts the work as its children. Any agent
// can be renamed (names.js): its pen or right-click › Rename. Drag an agent onto a lead to move it
// under that lead, or onto a group header to take it out (leads.js getLeadMove: an omnia.lead label;
// drag.js: the ghost's hint, the edge scroll), with a toast that undoes it. In a custom view the
// same drag puts an agent in a section: onto its header (last) or between its rows (views.js ranks).
// The clock shows the Claude agents closed in the last day (closed.js) with Reopen; a close gets a toast that undoes it.
// One mod, several copies: the list, the view menu (props().viewMenu), the agent menu
// (props().agentMenu), a closed agent's menu (props().closedMenu), a space's, machine's, custom view's or section's menu (props().groupMenu), Close all's question (props().closeAll), the rename box (props().renameAgent), the new agent box (props().newAgent),
// the Edit view sheet (props().viewSheet) and the Move to section picker (props().sectionPicker). The popups hand their actions to the list through shared(REQUEST_STORE),
// so the work outlives them.

import { View, div, svg, image } from "gpui-kit";
import { v_flex, h_flex, InputState, Input, TextareaState, Textarea, ScrollHandle, Scrollbar, Popup } from "gpui-base";
import {
  agents, terminals, panes, focused, spaces, run, hc, notify, nextCommand, theme, shared, setShared, setAgentOrder,
  openOverlay, closeOverlay, props, window, layout, exec, appHome, home, readTextFile, writeTextFile, settings, pickFiles, pickFolder, checking,
} from "herdr";
import { groupAgents, getAgentsLayout, getCustomViewId, getFoldIds, getViewChoices, getViewLabel, AGENTS_LAYOUT_STORE, UNSORTED_SECTION } from "./groupAgents.js";
import { readRequests, addRequest, getNewRequests } from "./requests.js";
import {
  readAgentViews, addView, renameView, deleteView, isEmptyView, getDeleteViewPrompt, addSection, updateSection, moveSection, deleteSection, getClearSectionLabels, getSectionTreeDrop,
  getSectionOutline, getSectionSubtreeIds, indentSection, nestSection, canAddSubsection, getDeleteSectionPrompt, getGroupAgentAddresses, getCloseAllPrompt, getNewSectionParent, getPlaceMenuItems,
  getAgentSection, getSectionLabels, getAgentDrop, getSectionMoveToast, getSectionName, getSectionChoices, getNudgeRank, withPendingRanks, getSectionColorStep, UNSORTED_TITLE, getNewAgentSectionLabels,
  AGENT_VIEWS_STORE, CUSTOM_LAYOUT_PREFIX, SECTION_COLORS,
} from "./views.js";
import { getLeadModel, getLeadPrompt, getParentOf, getTeamToStop, getLeadMove, getMoveNotes, LEAD_BRIEF_FILE, LEAD_ROLE_LABEL } from "./leads.js";
import { getDropHint, getEdgeDirection, getScrollStep, getMoveToast, DRAG_THRESHOLD, EXPAND_MS } from "./drag.js";
import { getDisplayName, getRenameLabels, AGENT_NAME_LABEL } from "./names.js";
import {
  getStartPlan, getQuickName, getNameArgs, readNameReply, readSpaceRepo, getDefaultRepo, getWorkLinkReason, getSuggestedBranch,
  getCheckoutOptions, getDefaultCheckout, keepCheckout, getChildArgs, getWorkPromptArgs, getLeadMenu, readWorktreeList, readWorktreeValue,
  LEAD_CHECKOUT, MAIN_CHECKOUT, NEW_WORKTREE, NEW_AGENT_BEAT_MS, isNewAgentOpen, getOpensLabel, getRepoMenu, getRepoFolder, getSeedRecent, getRecentStartKey, shortenHome, readNewAgentSettings, changeNewAgentSettings, AUTO_REPO, DEFAULT_NAME,
  AGENT_TYPE, getPrRepo, getPrRepoSwitch, getPopupAt, getMenuStep, getTabStep, getMenuHeight, isWebUrl,
} from "./newAgent.js";
import { LIST_SKILLS, readSkills, getCaretLine } from "./skills.js";
import { getImageHandover, getNewAgent, getMissedImages } from "./handover.js";
import {
  getTriggerQuery, getTriggerMatches, readRepoPathSteps, getPathMatches, readLinkList, readLinkView, toToken, getTokenKind, findPastedGithubLink, getNextImageNumber, getShownText, shouldLoadList,
} from "./triggers.js";
import { getCrewState, getRawKidStatus, getCrownGold, getSpaceStates } from "./crew.js";
import { crewIcon, familyIcon, isOmniaIconsShown } from "./crewIcon.js";
import { SHARED_KEYS } from "./stores.js";
import { getClosedModel, getClosedSpaces, formatClosedAgo, readClosedCandidates, getReopenPlan, getReopenArgs, readReopenedAddress, getJustClosed, getLiveSession, isReopenBusy, getTeamSessions, getPendingTeam } from "./closed.js";

const REQUEST_STORE = "omnia.agents.request";
const MONO_FONT = "Lilex";
// The agent icon in a row, and the crown a lead wears on it.
// A row's agent icon (a lead's and a sub-agent's too), as big as a Spaces row's tile. With Omnia icons
// every mark takes its tier's size instead (crew.js CREW_TIERS). A lead's crown sits on top of it.
const AGENT_ICON = 16;
// The New agent box's agent icons.
const SUB_AGENT_ICON = 16;
const LEAD_CROWN = 12;
// How often the list looks for an action a popup handed it.
const REQUEST_MS = 250;
// How often the list sends on what its last render drew (syncList), ms.
const LIST_SYNC_MS = 250;
// Tree lines: each child branches off its parent's line with a rounded elbow to its middle (a row's,
// or a group header's under its 6px top margin). Solid colour, so joins never show a seam.
// ROW_GAP: the space between rows, half above and half below each, so hover and selected fills never touch.
const ROW_GAP = 2;
const ROW_MID = 13 + ROW_GAP / 2;
const HEADER_MID = 18;
const ELBOW_W = 7;
const ELBOW_RADIUS = 7;
const LINE_W = 1.5;
// The line's colour: the parent's, mixed into the sidebar's (a solid colour, not opacity).
const LINE_MIX = 0.55;
// The tree grid, the same at every level: a parent's chevron (a header's) or icon (a row's) starts ROW_INSET
// into its column; its children's column starts TREE_STEP further, so a child's icon or chevron sits right
// under its header's mark, and their line runs TREE_GUIDE into that column (ELBOW_GAP right of the parent's
// start), with an elbow that ends ELBOW_GAP before the child.
const TREE_STEP = 19;
const TREE_GUIDE = 2;
// Every agent row's title (top level, grouped, lead, sub-agent), and every label on a row (space and
// branch chips, its lead's name).
const ROW_TEXT = 13;
const ROW_LABEL_TEXT = 11;
// Where a row's icon starts in its tree column (rowBox's ml + pl), and the gap between a tree line's
// end and the icon (or a lead's chevron), the same on every row.
const ROW_INSET = 16;
const ELBOW_GAP = 5;
// A lead with something under it reads as a nested header: its chevron where a header's sits (ROW_INSET
// into its column; the 16px box is 2px wider each side than the 12px glyph), its icon TREE_STEP further,
// where a header's mark sits.
const FOLD_CHEVRON_LEFT = ROW_INSET - 12 - 2;
const MENU_WIDTH = 240;
// A menu's popup fits its items: rows of 28, a line of 9 between groups, 4 of padding each side, and the border.
const MENU_ROW = 28;
const MENU_LINE = 9;
const MENU_FRAME = 10;
/** @param {{ rows: number, lines: number }} params */
const getMenuBox = ({ rows, lines }) => ({ width: MENU_WIDTH, height: rows * MENU_ROW + lines * MENU_LINE + MENU_FRAME });
// A custom view's or section's right-click (getPlaceMenuItems): New agent… there, New section
// (newSection: where it goes, null: none), Delete section… (a section) and Close all… (agents: the
// ones it closes; none: no item). The last two sit apart, under a line.
/** @param {{ place: NewAgentPlace, agents: string[], newSection: { parentId: string | null } | null }} params */
const openPlaceMenu = ({ place, agents, newSection }) => {
  const items = getPlaceMenuItems({ sectionId: place.sectionId, agentCount: agents.length, newSection });
  const hasLine = items.includes("deleteSection") || items.includes("closeAll");
  openOverlay({
    mod: "gh44-agents", kind: "popup", ...getMenuBox({ rows: items.length, lines: hasLine ? 1 : 0 }),
    props: { groupMenu: { space: null, machine: null, place, agents, newSection } },
  });
};
// Close all's question: a line and its buttons.
const CLOSE_ALL_BOX = getMenuBox({ rows: 2, lines: 0 });
// The view menu's box with the four built-in views; the Custom group adds a line, its title, a
// row per custom view and "+ New view".
const VIEW_MENU_BOX = { width: 196, height: 138 };
const VIEW_MENU_ROW = 26;
const VIEW_MENU_TITLE = 24;
/** @param {{ customViews: number }} params */
const getViewMenuBox = ({ customViews }) => ({ ...VIEW_MENU_BOX, height: VIEW_MENU_BOX.height + MENU_LINE + VIEW_MENU_TITLE + (customViews + 1) * VIEW_MENU_ROW });
const RENAME_BOX = { width: 360, height: 150 };
// The Move to section picker: a title, a row per section and Unsorted, a hint line.
const SECTION_PICKER_BOX = { width: 240, row: 26, frame: 62 };
// A subsection's indent in the picker (px).
const PICKER_SECTION_INDENT = 12;
// The Edit view sheet: a dialog as tall as its sections. Tab and ⇧Tab walk its fields and buttons,
// ⌥↑ and ⌥↓ move the focused section among its siblings, ⌘] and ⌘[ nest it under the one above or
// take it out a level; bound in its inputs too, so they win over the input's own (and the list's ⌘[ ⌘]).
const VIEW_SHEET_BOX = { width: 420 };
const VIEW_SHEET_CONTEXT = "ViewSheet";
// The gap between the sheet's section rows (px), for where a dragged section lands.
const SECTION_ROW_GAP = 4;
// A subsection's indent in the sheet (px); a grip dragged sideways this far moves it a level.
const SHEET_SECTION_INDENT = 18;
// A section row's buttons in the sheet's Tab order.
/** @typedef {{ color: import("gpui-kit").FocusHandle, addChild: import("gpui-kit").FocusHandle, remove: import("gpui-kit").FocusHandle }} SectionStops */
const VIEW_SHEET_KEYS = [
  { keystroke: "tab", action: "sheet-next" },
  { keystroke: "shift-tab", action: "sheet-prev" },
  { keystroke: "alt-up", action: "sheet-up" },
  { keystroke: "alt-down", action: "sheet-down" },
  { keystroke: "cmd-]", action: "sheet-indent" },
  { keystroke: "cmd-[", action: "sheet-outdent" },
].flatMap((k) => [{ ...k, context: VIEW_SHEET_CONTEXT }, { ...k, context: `${VIEW_SHEET_CONTEXT} > Input` }]);
// Its width only: the dialog's height follows its content (the task's dragged height, Recent or not).
const NEW_AGENT_BOX = { width: 660 };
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
// hub/new-agent.json's recent and pinned repos and folded folders, shared by the box and its menu.
const NEW_AGENT_SETTINGS_STORE = "omnia.agents.new.settings";
// An Omnia row's box opens with where "worktree" when its ticket gets a new worktree.
const WORKTREE_WHERE = "worktree";
// omnia-child (bin/) starts a child of the terminal in HC_TERMINAL_ID: a pane in that lead's tab,
// working in the lead's folder unless its options (getChildArgs) name another.
const START_CHILD = 'lead=$1 cwd=$2; shift 2; cd "$cwd" || exit 1; export HC_TERMINAL_ID=$lead; exec omnia-child --notify-lead "$@"';
const START_CHILD_MS = 120_000;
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
// omnia-work (bin/) picks the repo, makes the worktree and opens Claude there; Haiku names a new tab.
// It lists the repos folder's repos for the Repo select too.
const OPEN_WORK = "omnia-work";
const OPEN_WORK_MS = 180_000;
const LIST_REPOS_MS = 10_000;
const NAME_MS = 60_000;
// How long a lead's crown or a section's place waits for its new tab or space (ms): a tab
// opened by hand much later in that space is not it.
const NEW_AGENT_WATCH_MS = 60_000;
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
// Start with pasted images: they go to a temporary folder (mktemp -d, its owner's only), each a
// PNG decoded from the box's base64 (DECODE_IMAGE: $1 the base64 file, deleted, $2 the PNG). The
// list copy pastes them into the new agent (deliverImages) and deletes each file once pasted, and
// the folder at the end or on any failure.
const IMAGE_FOLDER_PREFIX = "omnia-images";
const DECODE_IMAGE = 'base64 -D -i "$1" -o "$2" && chmod 600 "$2"; code=$?; rm -f "$1"; exit $code';
// Image folders older than an hour in $TMPDIR, only mktemp's omnia-images.* ones: deleted when the list starts.
const SWEEP_IMAGE_FOLDERS = `find "\${TMPDIR:-/tmp}" -maxdepth 1 -type d -name '${IMAGE_FOLDER_PREFIX}.*' -mmin +60 -exec rm -rf {} + 2>/dev/null; exit 0`;
// The image on the macOS clipboard, from its file (argv 1).
const IMAGE_TO_CLIPBOARD = ["-e", "on run argv", "-e", "set the clipboard to (read (POSIX file (item 1 of argv)) as «class PNGf»)", "-e", "end run"];
// Handing images over: how long the new agent gets to show (a new worktree may install first) and
// to be idle at its prompt, how long each paste gets to show as [Image #n], how often it looks (ms),
// and how many ctrl+v presses an image gets.
const IMAGE_HANDOVER = { agentFor: 600_000, idleSeconds: "120", pasteFor: 10_000, every: 400, pasteAttempts: 2 };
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
// A see-through border, so a chip's focus ring doesn't move it.
const NO_RING = "#00000000";

const icon = (name) => `mods/gh44-agents/icons/${name}.svg`;
const chromeIcon = (name) => `mods/workspace-chrome/${name}.svg`;
// A checkout's icon, the same on the destination line and in its picker: a branch for the lead's
// and the main checkout, a fork for a worktree, with a plus for a new one.
/** @param {string} value */
const checkoutIcon = (value) => {
  if (value === NEW_WORKTREE) return icon("worktree-new");
  return value === LEAD_CHECKOUT || value === MAIN_CHECKOUT ? chromeIcon("git-branch") : icon("worktree");
};
const stop = (_e, cx) => cx.stop_propagation();
// An element's box (window px) from a pointer event on it; null before it is painted.
/** @param {{ position: { x: number, y: number }, local_position?: { x: number, y: number }, bounds?: { width: number, height: number } }} e @returns {{ left: number, top: number, width: number, height: number } | null} */
const toPartBox = (e) => (e.local_position && e.bounds
  ? { left: e.position.x - e.local_position.x, top: e.position.y - e.local_position.y, width: e.bounds.width, height: e.bounds.height }
  : null);
// Event positions are window px; layout is in script px.
const zoom = () => Number(settings().zoom) || 1;
// The drag's ghost width, how often the edge scroll steps, how long a moved row stays lit and fades,
// and how long its toast (with Undo) stays (ms).
const GHOST_WIDTH = 230;
const DRAGGED_OPACITY = 0.4;
const SCROLL_STEP_MS = 220;
const SETTLE_LIT_MS = 500;
const SETTLE_FADE_MS = 700;
const UNDO_TOAST_MS = 8000;
// Recently closed (closed.js): the clock in the header swaps the list to the Claude agents closed
// in the last day, remembered. hc ls has no labels or finish time, so each finished Claude terminal
// gets one hc get, kept: read this often while the closed list shows, not at all while it is off
// (ms). Remove from list hides a session here only.
const CLOSED_VIEW_KEY = "closedView";
const CLOSED_HIDDEN_KEY = "closedHidden";
const CLOSED_POLL_MS = 5_000;
// The clock's lit background and the band's, as hex alpha on the accent: 22% and 7%.
const CLOSED_LIT_ALPHA = "38";
const CLOSED_BAND_ALPHA = "12";
// Reopen: how long a reopened lead's pane gets to show (its tab is where its agents open), how
// often it is looked for, and how long a row says Resuming before it gives up waiting (ms).
const REOPEN_PANE_WAIT = { every: 250, for: 5_000 };
const RESUMING_MS = 30_000;
// How long Reopen remembers a session it started (ms): a slow resume isn't started twice.
const REOPEN_KEEP_MS = 600_000;
// Sessions removed from the closed list, at most this many (older ones are past the day anyway).
const CLOSED_HIDDEN_KEPT = 100;
// Copy session id shows its first characters.
const SHORT_SESSION = 8;
// A closed agent's Undo toast: how often the list looks for live Claude agents gone (ms), its
// Undo command ("undo-close-<id>"), how many stay undoable, and ⌘Z's command (gh44-omnia.undo hands it on when no On-call undo shows).
const CLOSE_WATCH_MS = 1_000;
// How long after a lead closes its agents' deaths count as its close (ms).
const LEAD_CLOSE_GRACE_MS = 5_000;
const UNDO_CLOSE_COMMAND = "undo-close-";
// Undo of a lead waits for its agents to finish (they die a moment after it), this long at most,
// looking this often (ms).
const TEAM_WAIT = { every: 500, for: 7_000 };
const UNDO_CLOSE_KEY_COMMAND = "undo-close";
const UNDO_CLOSES_KEPT = 20;
const UNDO_CLOSE_SHORTCUT = "⌘Z";
const CHILD_OF_CLOSED_TIP = "Its lead is closed too. Reopen brings it back on its own; reopen the lead to keep the tree.";
// A move toast's Undo command ("undo-move-<id>"), and how many moves stay undoable.
const UNDO_MOVE_COMMAND = "undo-move-";
const UNDO_MOVES_KEPT = 20;
const PENDING_RANK_MS = 5000;
// A section of the custom view on screen, as a drop target: its rows top to bottom with their ranks.
/** @typedef {{ viewId: string, sectionId: string | null, name: string, isUnsorted: boolean, rows: { address: string, rank: number | null }[] }} DropSection */
// Where New agent… from a custom view's menu (sectionId null) or a section's lands.
/** @typedef {{ viewId: string, sectionId: string | null }} NewAgentPlace */
// A move a toast can undo: back under a lead (or out), or back to a section and rank (or Unsorted).
/**
 * @typedef {{ kind: "lead", agent: string, from: string | null }
 *   | { kind: "section", agent: string, viewId: string, sectionId: string | null, rank: number | null }} KeptMove
 */

function find(node, id) {
  if (node?.id === id) return node;
  for (const child of node?.children ?? []) {
    const found = find(child, id);
    if (found) return found;
  }
  return null;
}

// The sidebar's rail goes by its width, not a flag: dragging its edge narrows it too.
const narrow = () => (find(layout(), "sidebar")?.size?.px ?? Infinity) < 160;

// The header's chevron folds the list down to its header: the block's own size in the layout
// (block id "agents"), its weight kept to give back. The spaces and running lists do the same.
const BLOCK_ID = "agents";
const WEIGHT_STORE = "omnia.section.weights";
// The header's height plus the top border.
const HEADER_PX = 34;
// A rail cell's width, the same in every sidebar list.
const RAIL_CELL = 32;
// On the rail a list takes its cells' height, so the rail's lists stack from the top;
// the list's own size comes back when the sidebar widens.
const RAIL_SIZES = "omnia.rail.sizes";
// A rail cell and the gap below it.
const RAIL_STEP = 32;
/** @param {string} id @param {{ px: number } | { weight: number }} size its size on the rail */
function fitRail(id, size) {
  const node = find(layout(), id);
  if (!node) return;
  const sizes = shared(RAIL_SIZES) ?? {};
  if (narrow()) {
    if (!(id in sizes)) setShared(RAIL_SIZES, { ...sizes, [id]: node.size ?? { weight: 1 } });
    if (node.size?.px !== size.px || node.size?.weight !== size.weight) run("layout.resize", { id, ...size });
    return;
  }
  if (!(id in sizes)) return;
  const { [id]: saved, ...rest } = sizes;
  setShared(RAIL_SIZES, rest);
  run("layout.resize", { id, ...saved });
}

const FOLDED_PX = HEADER_PX + 1;
const isSectionFolded = () => (find(layout(), BLOCK_ID)?.size?.px ?? Infinity) <= FOLDED_PX;
function toggleSectionFold() {
  const weights = shared(WEIGHT_STORE) ?? {};
  if (isSectionFolded()) {
    run("layout.resize", { id: BLOCK_ID, weight: weights[BLOCK_ID] ?? 1 });
    return;
  }
  const weight = find(layout(), BLOCK_ID)?.size?.weight;
  if (weight) setShared(WEIGHT_STORE, { ...weights, [BLOCK_ID]: weight });
  run("layout.resize", { id: BLOCK_ID, px: FOLDED_PX });
}

// Drops what an agent puts before its title: a status glyph or spinner and the separator
// after it ("✦  Working", "⠋ - Thinking"), and Codex's blinking "[ ! ] " / "[ . ] " mark.
// Stops at an opening bracket or quote, so a title that starts with one ("[web] login") keeps it,
// and at an emoji ("🔴 login", "❤️ deploy"), except for known status marks.
const clean = (s) => (s ?? "").replace(/^(?:\[ [!.] \] |[✋⏳]️?(?=\s)|(?!(?:\p{Emoji}️|[#*]⃣))[^\p{L}\p{N}\p{Ps}\p{Pi}\p{Emoji_Presentation}])+/u, "").trim();

function leadPanes(all) {
  const leads = new Map();
  for (const p of all) {
    if (!p.terminal) continue;
    const current = leads.get(p.tab);
    // First agent, else first focused terminal, else first terminal in the tab.
    if (!current || (!current.program?.agent && (p.program?.agent || (!current.focused && p.focused)))) leads.set(p.tab, p);
  }
  return leads;
}

function title(tab, l) {
  const prog = l?.program?.name;
  const live = clean(l?.title);
  // clean() would strip a path's leading ~ or /: test the title with only its status glyph gone.
  const path = /^[~/]|^[A-Za-z]:\\/.test((l?.title ?? "").replace(/^[^\p{L}\p{N}~/]+/u, ""));
  const telling = live && live !== (l?.terminal ?? l?.address) && live !== prog && !path && !live.includes("@") && live.toLowerCase() !== l?.program?.key;
  return (tab.name === prog || !tab.named) && telling ? live : tab.name;
}
// A sub-agent without a pane isn't in agents(): its raw word (crew.js getRawKidStatus).
// A kept sub-agent (one with a pane) is in agents() too: it keeps its own status, done included.
const kidStatus = (k, listed) => {
  if (listed.has(k.address)) return listed.get(k.address);
  return getRawKidStatus({ status: k.status, hasErrorState: isCrewOn() });
};
// Settings › General › Icons' "Use Omnia icons": every agent is an Omnia icon (crew.js).
const isCrewOn = () => isOmniaIconsShown();
// A lead's crown: the theme's amber beside program icons, the Pilot's gold with Omnia icons.
const crownColor = (t) => (isCrewOn() ? getCrownGold(t) : t.ansi3);

// a mixed into b by w (0..1), for #rrggbb colours; anything else comes back as a.
const mixHex = (a, b, w) => {
  const hex = /^#([0-9a-f]{6})/i;
  const [ma, mb] = [hex.exec(a ?? ""), hex.exec(b ?? "")];
  if (!ma || !mb) return a;
  const ch = (m, i) => parseInt(m[1].slice(i, i + 2), 16);
  return `#${[0, 2, 4].map((i) => Math.round(ch(ma, i) * w + ch(mb, i) * (1 - w)).toString(16).padStart(2, "0")).join("")}`;
};
// An agent on this computer (a remote one's address is machine/terminal): omnia-child runs here.
/** @param {string} address */
const isLocal = (address) => !address.includes("/");
// Terminals as the section label helpers read them: an address and its labels.
/** @param {any[]} list @returns {{ address: string, labels: Record<string, string> | undefined }[]} */
const toLabeledTerminals = (list) => list.map((x) => ({ address: String(x.address), labels: x.labels }));
// The worktree chips' colours under one lead, in order. Gold and red stay for the crown and "needs you".
const BRANCH_TONES = ["ansi4", "ansi2", "ansi5", "ansi6"];
const spaceFill = (space, t) => (shared(SHARED_KEYS.spaceFills) ?? {})[space] ?? t.dim;
// A machine's name as the omnia spaces list shows it (its machineNames.js getMachineLabel; mods
// can't import each other's files).
const machineName = (machine) => {
  const own = (shared(SHARED_KEYS.machineNames) ?? {})[machine ?? ""];
  return typeof own === "string" && own ? own : machine ?? "This computer";
};
// The custom views (views.js) and the picked view; a custom view that's gone is By status.
const agentViews = () => readAgentViews(shared(AGENT_VIEWS_STORE));
/** @param {(views: import("./views.js").AgentView[]) => import("./views.js").AgentView[]} change */
const saveAgentViews = (change) => setShared(AGENT_VIEWS_STORE, { views: change(agentViews()) });
/** @param {string} prefix */
const newViewPartId = (prefix) => `${prefix}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const currentLayout = () => getAgentsLayout({ saved: shared(AGENTS_LAYOUT_STORE), views: agentViews() });
// Pinning only shows in By status, the one view with a Pinned group.
const isPinnable = () => currentLayout() === "status";

// Closes an agent: its pane, or a sub-agent without one, its terminal.
const closeAgent = (a) => (a.pane ? run("pane.close", { pane: a.pane }) : run("terminal.kill", { terminal: a.address }));

// Hands an action to the list copy, which runs it (a popup closes before async work ends). A queue
// (requests.js): two sent within one poll both run, in order.
const request = (action) => setShared(REQUEST_STORE, addRequest({
  saved: shared(REQUEST_STORE), action, id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, now: Date.now(),
}));

// Sets each terminal's labels; failed: the terminals hc refused.
async function applyLabels(changes) {
  const failed = [];
  for (const c of changes) {
    try {
      const r = await hc(["label", c.terminal, ...c.labels]);
      if (r.code !== 0) failed.push(c.terminal);
    } catch {
      failed.push(c.terminal);
    }
  }
  return failed.length ? { status: "failed", failed } : { status: "done" };
}

// The live list's agents with what a row needs: its words, the lead model and the layout's sections.
function readModel({ isCollapsed }) {
  let list = agents();
  const listed = new Map(list.map((a) => [a.address, a.status]));
  const all = terminals();
  // Under its lead: its hc parent, or the lead a drag moved it to. seen: a label loop can't recurse.
  const tree = (addr, lead = [], seen = new Set([addr])) => {
    const kids = all.filter((k) => getParentOf(k) === addr && k.state === "live" && !seen.has(k.address));
    return kids.flatMap((k, i) => {
      const last = i === kids.length - 1;
      return [{ t: k, lines: [...lead, last ? "└" : "├"] }, ...tree(k.address, [...lead, last ? "" : "│"], new Set([...seen, k.address]))];
    });
  };
  // A kept sub-agent (one with a pane) is in agents() too: where a tree shows
  // it, it gets no row of its own, unless it's pinned.
  const nested = new Set(isCollapsed ? [] : list.flatMap((a) => tree(a.address).map((s) => s.t.address)));
  list = list.filter((a) => a.pinned || !nested.has(a.address));
  // A row reads "space · detail": the detail is a tab someone named or the agent's own title,
  // never an automatic tab number unless two rows would otherwise read the same.
  const tabCounts = new Map();
  for (const a of list) tabCounts.set(a.tab, (tabCounts.get(a.tab) ?? 0) + 1);
  const tabLeads = leadPanes(panes());
  const tabs = new Map(spaces().flatMap((s) => s.tabs).map((tab) => [tab.id, tab]));
  const labels = new Map(list.map((a) => {
    const tab = tabs.get(a.tab);
    const many = tabCounts.get(a.tab) > 1;
    return [a.address, tab ? title(many ? { ...tab, named: false } : tab, many ? a : tabLeads.get(a.tab)) : (a.title || a.program?.name || "")];
  }));
  const label = (a) => labels.get(a.address) ?? "";
  const detail = new Map(list.map((a) => [a.address, /^\d+$/.test(label(a)) ? null : label(a)]));
  const seen = {};
  for (const a of list) { const k = `${a.space_name}\u0000${detail.get(a.address) ?? ""}`; seen[k] = (seen[k] ?? 0) + 1; }
  for (const a of list) if (detail.get(a.address) == null && seen[`${a.space_name}\u0000`] > 1) detail.set(a.address, label(a));
  const labelsOf = new Map(all.map((x) => [x.address, x.labels ?? {}]));
  // Its own title; a name someone gave it (omnia.name) wins.
  const autoWords = (a) => detail.get(a.address) ?? (/^\d+$/.test(label(a)) ? a.program?.name || label(a) : label(a));
  const words = (a) => getDisplayName({ labels: labelsOf.get(a.address), fallback: autoWords(a) });
  // A lead's tab holds its children's panes too, so its tab title follows whichever one shows:
  // a lead is named by its own session's title instead.
  const ownWords = (a) => getDisplayName({ labels: labelsOf.get(a.address), fallback: a.title || autoWords(a) });
  const model = getLeadModel({ agents: list.map((a) => ({ address: a.address, space: a.space, title: ownWords(a) })), terminals: all });
  return { list, all, listed, tree, label, detail, words, autoWords, labelsOf, leads: model.leads, leadOf: model.leadOf };
}

// Herdr's spaces as the views group them: a worktree space under its main checkout's.
const groupSpaces = () => spaces().map((s) => ({ id: s.id, name: s.name, machine: s.machine ?? null, parent: (shared(SHARED_KEYS.spaceParents) ?? {})[s.id] ?? null }));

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

/** @typedef {{ dir: string, files: string[], images: import("./handover.js").HandoverImage[], text: string }} ImageDelivery */

// How a start's new agent is found: exactly (AgentMatch), or, for a new space on another machine
// (space.new prints nothing), as the agent in the space of that name there that wasn't there before.
/** @typedef {import("./handover.js").AgentMatch | { kind: "space", machine: string, name: string, knownSpaces: string[] }} StartMatch */

// The agent a start made, matched exactly (getNewAgent): by address, new tab, folder or new space.
/** @param {{ known: string[], match: StartMatch }} params */
const findNewAgent = ({ known, match }) => {
  const exact = match.kind === "space" ? toNewSpaceMatch(match) : match;
  if (!exact) return null;
  // A tab's space is on one machine: an agent in it counts even on another machine (getNewAgent
  // takes only this computer's otherwise).
  const tabSpace = exact.kind === "tab" ? exact.space : null;
  const seen = agents().map((a) => ({
    address: a.address, space: a.space ?? null, tab: a.tab ?? null, cwd: panes().find((p) => p.terminal === a.address)?.cwd ?? null,
    isLocal: isLocal(a.address) || (tabSpace !== null && a.space === tabSpace),
  }));
  return getNewAgent({ known, agents: seen, match: exact });
};

// A new space on another machine as a tab match: the one space of that name there that wasn't
// there before; null until it shows, or while two do.
/** @param {{ machine: string, name: string, knownSpaces: string[] }} match @returns {import("./handover.js").AgentMatch | null} */
const toNewSpaceMatch = ({ machine, name, knownSpaces }) => {
  const found = spaces().filter((x) => x.machine === machine && x.name === name && !knownSpaces.includes(x.id));
  // Two new spaces of that name: either could be it, so neither is.
  return found.length === 1 ? { kind: "tab", space: found[0].id, knownTabs: [] } : null;
};

// Deletes a start's image folder: only a folder mktemp made for it.
/** @param {string} dir */
async function removeImageFolder(dir) {
  if (!(dir.split("/").pop() ?? "").startsWith(`${IMAGE_FOLDER_PREFIX}.`)) return;
  await exec("rm", ["-rf", dir]).catch(() => null);
}

const getNewAgentFile = () => `${appHome()}/hub/new-agent.json`;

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

// The last queued write: each change reads the file only after the one before it wrote, so two quick
// toggles don't race on the same text and fail the second write's check.
/** @type {Promise<void>} */
let newAgentFileWrites = Promise.resolve();

// Writes a change to hub/new-agent.json (omnia-work and setup.sh read its repos folder too).
/** @param {import("./newAgent.js").SettingsChange} change @returns {Promise<void>} */
function changeNewAgentFile(change) {
  newAgentFileWrites = newAgentFileWrites.then(() => writeNewAgentChange(change));
  return newAgentFileWrites;
}

/** @param {import("./newAgent.js").SettingsChange} change */
async function writeNewAgentChange(change) {
  try {
    await exec("mkdir", ["-p", `${appHome()}/hub`]);
    const before = await readTextFile(getNewAgentFile());
    const next = changeNewAgentSettings({ text: before, change });
    await writeTextFile(getNewAgentFile(), next, before);
    setShared(NEW_AGENT_SETTINGS_STORE, readNewAgentSettings(next));
  } catch (error) {
    notify({ title: "Could not save the New agent settings", body: String(error), level: "warning" });
  }
}

// A repo's name from its main checkout's folder: "/c/web" -> web, "/c/web.git" -> web.
/** @param {string} folder */
const repoNameOf = (folder) => (folder.replace(/\/+$/, "").split("/").pop() ?? "").replace(/\.git$/, "");

// Deletes a view: the list falls back to By status, and its agents lose their section labels.
/** @param {string} viewId */
const removeView = (viewId) => {
  saveAgentViews((views) => deleteView({ views, viewId }));
  if (shared(AGENTS_LAYOUT_STORE) === `${CUSTOM_LAYOUT_PREFIX}${viewId}`) setShared(AGENTS_LAYOUT_STORE, "status");
  request({ kind: "clearSectionLabels", viewId, sectionIds: null });
};

export default class Agents extends View {
  // A popup going: an empty new view's sheet drops its view; the New agent box lets other openers open one again.
  async close() {
    // A new view closed before anything was filled in goes again (Done, Esc or the close button).
    const sheet = props()?.viewSheet;
    if (sheet?.isNew) {
      const view = agentViews().find((v) => v.id === sheet.viewId);
      if (view && isEmptyView(view)) removeView(sheet.viewId);
      return;
    }
    if (!props()?.newAgent) return;
    this.isClosed = true;
    const open = shared(SHARED_KEYS.newAgentOpen);
    if (!open || open.overlay === (props().overlay ?? null)) setShared(SHARED_KEYS.newAgentOpen, null);
  }

  init(_props, cx) {
    const p = props() ?? {};
    if (p.renameAgent) return this.initRename(p.renameAgent);
    if (p.newAgent) return this.initNewAgent(p.newAgent, cx);
    if (p.repoMenu) return this.initRepoMenu(cx);
    if (p.typeMenu) return this.initTypeMenu(cx);
    if (p.viewMenu) {
      this.handle = cx.focus_handle();
      this.handle.focus();
      return;
    }
    if (p.viewSheet) return this.initViewSheet(p.viewSheet, cx);
    if (p.sectionPicker) return this.initSectionPicker(cx);
    if (p.closeAll) {
      this.handle = cx.focus_handle();
      this.handle.focus();
      return;
    }
    if (p.agentMenu || p.groupMenu || p.closedMenu) return;
    try { this.folded = new Set(JSON.parse(localStorage.getItem("folded") ?? "[]")); } catch { this.folded = new Set(); }
    // Each agent's last state and when it changed (ms), kept across restarts.
    try { this.changed = JSON.parse(localStorage.getItem("changed") ?? "{}"); } catch { this.changed = {}; }
    if (!this.changed || typeof this.changed !== "object" || Array.isArray(this.changed)) this.changed = {};
    // The requests already there were for an earlier list.
    this.handled = new Set(readRequests(shared(REQUEST_STORE)).map((r) => r.id));
    cx.timer.every(REQUEST_MS, (cx) => this.handleRequests(cx));
    // Ranks the list sent but doesn't show yet (agent → rank, when), so quick ⌥↑ / ⌥↓ build on each other.
    /** @type {Map<string, { rank: number, at: number }>} */
    this.pendingRanks = new Map();
    this.isClosedView = localStorage.getItem(CLOSED_VIEW_KEY) === "1";
    try { this.closedHidden = JSON.parse(localStorage.getItem(CLOSED_HIDDEN_KEY) ?? "[]"); } catch { this.closedHidden = []; }
    if (!Array.isArray(this.closedHidden)) this.closedHidden = [];
    /** @type {Map<string, import("./closed.js").ClosedTerminal>} */
    this.closedRecords = new Map();
    // Closed rows being reopened, until when they say Resuming (ms).
    /** @type {Map<string, number>} */
    this.resuming = new Map();
    this.closedHover = null;
    // Sessions Reopen started, and when (ms): one isn't started twice (isReopenBusy).
    /** @type {Map<string, number>} */
    this.reopenedAt = new Map();
    /** @type {Promise<void> | null} */
    this.loading = null;
    // The read chained after the one in flight, for loadClosed({ isFresh: true }).
    /** @type {Promise<void> | null} */
    this.freshLoading = null;
    // The live Claude agents at the last look (null: not looked yet), and the closes still undoable.
    /** @type {import("./closed.js").SeenAgent[] | null} */
    this.seenAgents = null;
    /** @type {Map<string, { session: string, team: string[], until: number }>} */
    this.closes = new Map();
    // Agents closed a moment ago, and when (ms): their agents dying next go with their toast.
    /** @type {Map<string, number>} */
    this.closedAt = new Map();
    cx.timer.every(CLOSE_WATCH_MS, (cx) => this.watchCloses(cx));
    // Image folders a delivery left behind (Herdr quit mid-way): gone after an hour.
    if (!checking()) void exec("sh", ["-c", SWEEP_IMAGE_FOLDERS]).catch(() => null);
    cx.spawn(async (cx) => {
      for (;;) {
        if (this.isClosedView) {
          await this.loadClosed();
          cx.notify();
        }
        await cx.sleep(CLOSED_POLL_MS);
      }
    });
    // The list scrolls while a drag rests near its top or bottom edge, one group a step.
    this.listScroll = ScrollHandle.new();
    /** @type {Map<string, number>} */
    this.groupHeights = new Map();
    /** @type {string[]} */
    this.groupIds = [];
    cx.timer.every(SCROLL_STEP_MS, (cx) => this.stepDragScroll(cx));
    // The order the last render drew (syncList sends it on), and the one sent.
    /** @type {string[] | null} */
    this.order = null;
    this.syncedOrder = "";
    cx.timer.every(LIST_SYNC_MS, (cx) => this.syncList(cx));
    cx.spawn(async (cx) => {
      for (;;) {
        const command = await nextCommand();
        // ⌘⇧N (gh44-omnia/keys.json): the New agent box on the focused space's repo, else the last
        // used one; never a lead (a lead's own menu has New agent for that).
        if (command === "new") this.openNewAgent({ space: focused()?.space ?? null });
        // The palette's Move to section: the focused agent's picker.
        if (command === "moveToSection") this.openSectionPicker({ address: focused()?.agent ?? null, isCentered: true });
        // A move toast's Undo.
        if (command.startsWith(UNDO_MOVE_COMMAND)) this.undoMove({ id: command.slice(UNDO_MOVE_COMMAND.length), cx });
        // A close toast's Undo, or ⌘Z while one shows.
        if (command.startsWith(UNDO_CLOSE_COMMAND)) this.undoClose({ id: command.slice(UNDO_CLOSE_COMMAND.length), cx });
        if (command === UNDO_CLOSE_KEY_COMMAND) this.undoLastClose(cx);
        cx.notify();
      }
    });
  }

  // What render leaves out, so it writes nothing: the state stamps (track), the order the other
  // mods read, the rail's size, and the pending ranks the list shows by now. From what the last
  // render drew (this.model, this.order, this.dropSections); a new stamp draws again.
  /** @param {import("gpui-kit").Context} cx */
  syncList(cx) {
    if (!this.model || !this.order) return;
    const now = Date.now();
    const isStamped = this.track(this.model.list, now);
    const orderKey = this.order.join("\n");
    if (orderKey !== this.syncedOrder) {
      setAgentOrder(this.order);
      this.syncedOrder = orderKey;
    }
    fitRail(BLOCK_ID, { px: 17 + this.order.length * RAIL_STEP });
    // A pending rank goes once the list shows it, or after PENDING_RANK_MS (its hc label failed).
    const shownRanks = new Map([...this.dropSections.values()].flatMap((sec) => sec.rows.map((r) => [r.address, r.rank])));
    for (const [address, p] of this.pendingRanks) if (shownRanks.get(address) === p.rank || now - p.at > PENDING_RANK_MS) this.pendingRanks.delete(address);
    if (isStamped) cx.notify();
  }

  // Stamps agents whose state changed; whether any did. Done and idle count as one: looking at a
  // finished agent turns done into idle, and looking isn't the agent doing anything.
  track(list, now) {
    let dirty = false;
    for (const a of list) {
      const s = a.status === "done" ? "idle" : a.status;
      if (this.changed[a.address]?.s === s) continue;
      this.changed[a.address] = { s, at: now };
      dirty = true;
    }
    if (!dirty) return false;
    // Gone and old: the list alone is empty right after a start.
    const listed = new Set(list.map((a) => a.address));
    for (const [k, c] of Object.entries(this.changed)) if (!listed.has(k) && now - c.at > 30 * 86400000) delete this.changed[k];
    localStorage.setItem("changed", JSON.stringify(this.changed));
    return true;
  }

  since(a) {
    return this.changed[a.address]?.at ?? 0;
  }

  // Beside the view button while a custom view is on: opens its Edit view sheet.
  /** @param {any} t @param {string} viewId */
  editViewButton(t, viewId) {
    return div().id("edit-view").size(22).flex_none().flex().items_center().justify_center().rounded(5).text_color(t.dim)
      .cursor_pointer().hover((s) => s.bg(t.hover).text_color(t.foreground)).tooltip("Edit view")
      .on_click(() => this.openViewSheet({ viewId }))
      .child(svg(icon("pen")).size(13));
  }

  // Next to the view button: folds every group and lead the view shows, or opens them all when
  // all are folded already.
  /** @param {any} t @param {{ groups: any[], hasSubAgents: (address: string) => boolean }} params */
  foldAllButton(t, { groups, hasSubAgents }) {
    // The state reads only what shows (not what sits in a folded group); the click acts on everything.
    const ids = getFoldIds({ groups, hasSubAgents });
    const shownIds = getFoldIds({ groups, folded: this.folded, hasSubAgents });
    const isAllFolded = shownIds.length > 0 && shownIds.every((id) => this.folded.has(id));
    return div().id("fold-all").size(22).flex_none().flex().items_center().justify_center().rounded(5).text_color(t.dim)
      .cursor_pointer().hover((s) => s.bg(t.hover).text_color(t.foreground)).tooltip(isAllFolded ? "Expand all" : "Collapse all")
      .on_click((_e, cx) => {
        for (const id of ids) isAllFolded ? this.folded.delete(id) : this.folded.add(id);
        localStorage.setItem("folded", JSON.stringify([...this.folded]));
        cx.notify();
      })
      .child(svg(icon(isAllFolded ? "unfold-all" : "fold-all")).size(14));
  }

  toggleFold(id, cx) {
    this.folded.has(id) ? this.folded.delete(id) : this.folded.add(id);
    localStorage.setItem("folded", JSON.stringify([...this.folded]));
    cx.notify();
  }

  // ── Recently closed ──

  // One read at a time: the poll, a close, an Undo and the clock share the one in flight.
  // isFresh: a read that starts after this call, chained after the one in flight (a close needs one
  // that sees the session finished).
  /** @param {{ isFresh?: boolean }} [params] @returns {Promise<void>} */
  loadClosed({ isFresh = false } = {}) {
    if (isFresh && this.loading) {
      this.freshLoading ??= this.loading.then(() => this.loadClosed()).finally(() => { this.freshLoading = null; });
      return this.freshLoading;
    }
    this.loading ??= this.readClosedRecords().finally(() => { this.loading = null; });
    return this.loading;
  }

  // The finished Claude terminals with their labels: one hc get each, kept while hc lists them (a
  // finished terminal never changes, so it is never read again).
  async readClosedRecords() {
    let listed;
    try {
      listed = await hc(["ls", "--all", "--json"]);
    } catch {
      return; // hc is busy or restarting: the next poll asks again.
    }
    if (listed.code !== 0) return;
    const addresses = readClosedCandidates(listed.stdout);
    const wanted = new Set(addresses);
    for (const address of [...this.closedRecords.keys()]) if (!wanted.has(address)) this.closedRecords.delete(address);
    for (const address of addresses) {
      if (this.closedRecords.has(address)) continue;
      try {
        const got = await hc(["get", address, "--json"]);
        if (got.code === 0) this.closedRecords.set(address, JSON.parse(got.stdout));
      } catch {
        // Not read this time: the next poll tries it again.
      }
    }
  }

  // The closed list: closed.js over the live terminals (a session live again drops out) and the finished ones.
  readClosed() {
    const live = terminals().filter((k) => (k.state ?? "live") === "live");
    return getClosedModel({ terminals: [...live, ...this.closedRecords.values()], now: Date.now(), hidden: this.closedHidden });
  }

  /** @param {{ isOn: boolean, cx: import("gpui-kit").Context }} params */
  setClosedView({ isOn, cx }) {
    this.isClosedView = isOn;
    localStorage.setItem(CLOSED_VIEW_KEY, isOn ? "1" : "0");
    if (isOn) cx.spawn(async (cx) => { await this.loadClosed(); cx.notify(); });
    cx.notify();
  }

  // First in the header: the clock; lit while the closed list shows.
  /** @param {any} t */
  closedButton(t) {
    const isOn = this.isClosedView;
    const lit = `${t.accent}${CLOSED_LIT_ALPHA}`;
    return div().id("closed-button").size(22).flex_none().flex().items_center().justify_center().rounded(5)
      .text_color(isOn ? t.accent : t.dim).when(isOn, (e) => e.bg(lit))
      .cursor_pointer().hover((s) => (isOn ? s.bg(lit) : s.bg(t.hover).text_color(t.foreground)))
      .tooltip(isOn ? "Back to the agents" : "Recently closed")
      .on_click((_e, cx) => this.setClosedView({ isOn: !isOn, cx }))
      .child(svg(icon("clock")).size(14));
  }

  // Under the header while the closed list shows: what it is, in which view, and × back.
  /** @param {any} t @param {string} viewLabel */
  closedBand(t, viewLabel) {
    return h_flex().h(22).mx(6).mb(2).px(8).gap(6).flex_none().items_center().rounded(5).bg(`${t.accent}${CLOSED_BAND_ALPHA}`)
      .text_size(11).text_color(t.accent)
      .child(svg(icon("clock")).size(11).flex_none())
      .child(div().flex_1().min_w(0).truncate().child(`Recently closed · ${viewLabel}`))
      .child(div().id("closed-band-close").size(16).flex_none().flex().items_center().justify_center().rounded(4)
        .cursor_pointer().hover((s) => s.bg(t.hover)).tooltip("Back to the agents")
        .on_click((_e, cx) => this.setClosedView({ isOn: false, cx }))
        .child(svg(icon("x")).size(10)));
  }

  /** @param {any} t */
  closedEmpty(t) {
    return v_flex().px(20).pt(24).gap(6).items_center()
      .child(svg(icon("clock")).size(18).text_color(t.unknown))
      .child(div().text_size(12).text_color(t.dim).child("No recently closed agents"))
      .child(div().text_size(11).text_color(t.unknown).text_center()
        .child("Closed Claude agents stay here for 24 hours, so a mistaken close is one click away."));
  }

  // The closed list's groups in the picked view; By status has Leads, then the rest as one group.
  /** @param {{ closed: ReturnType<Agents["readClosed"]>, layoutId: import("./groupAgents.js").AgentsLayout, machines: { id: string | null, name: string }[] }} params */
  closedGroups({ closed, layoutId, machines }) {
    const { groups } = groupAgents({
      agents: closed.agents.map((a) => ({ address: a.address, space: a.space, status: /** @type {const} */ ("idle"), pinned: false, tab: a.tab, tab_name: "" })),
      layout: getCustomViewId(layoutId) === null ? layoutId : "status", leads: closed.leads, machines,
      spaces: getClosedSpaces({ agents: closed.agents, spaces: groupSpaces() }),
    });
    return groups.map((g) => (g.kind === "status" ? { ...g, title: "Closed" } : g));
  }

  // A closed row's right end: its space (when out of its group) and when it closed; on hover,
  // Reopen ("Reopen all N" on a lead with agents); while it comes back, Resuming.
  /** @param {any} t @param {{ a: import("./closed.js").ClosedAgent, closed: any, now: number, isLead: boolean, hasSpace: boolean }} params */
  closedTrail(t, { a, closed, now, isLead, hasSpace }) {
    if ((this.resuming.get(a.address) ?? 0) > now) {
      return [h_flex().flex_none().ml(8).gap(5).items_center().text_size(11).text_color(t.working)
        .child(svg(chromeIcon("spinner")).size(10).text_color(t.working).spin(900))
        .child("Resuming")];
    }
    if (this.closedHover === a.address) {
      const count = this.reopenCount({ closed, address: a.address, isLead });
      return [h_flex().id(`reopen-${a.address}`).flex_none().ml(8).h(18).px(6).gap(4).items_center().rounded(4).bg(t.raised)
        .text_size(11).text_color(t.foreground).cursor_pointer().hover((s) => s.bg(t.hover))
        .when(Boolean(a.lead), (e) => e.tooltip(CHILD_OF_CLOSED_TIP))
        .on_click((_e, cx) => { cx.stop_propagation(); this.startReopen({ address: a.address, scope: "all", cx }); })
        .child(svg(icon("retry")).size(11).flex_none())
        .child(count > 1 ? `Reopen all ${count}` : "Reopen")];
    }
    return [
      ...(hasSpace ? [this.spaceTag(t, a.space, a.spaceName, true)] : []),
      div().flex_none().ml(8).text_size(11).text_color(t.unknown).child(formatClosedAgo({ finishedAt: a.finishedAt, now })),
    ];
  }

  // A closed row's right-click menu; it gets what it shows, the list keeps the rest.
  /** @param {{ a: import("./closed.js").ClosedAgent, count: number }} params */
  openClosedMenu({ a, count }) {
    const box = getMenuBox({ rows: count > 1 ? 4 : 3, lines: 1 });
    openOverlay({ mod: "gh44-agents", kind: "popup", ...box, props: { closedMenu: { address: a.address, session: a.session, count } } });
  }

  // A reopened session shows again when it closes again, even if it was removed from the list.
  /** @param {string} session */
  unhideClosed(session) {
    if (!this.closedHidden.includes(session)) return;
    this.closedHidden = this.closedHidden.filter((s) => s !== session);
    localStorage.setItem(CLOSED_HIDDEN_KEY, JSON.stringify(this.closedHidden));
  }

  // Remove from list: hides its session here; the terminal stays in hc.
  /** @param {{ session: string, cx: import("gpui-kit").Context }} params */
  hideClosed({ session, cx }) {
    this.closedHidden = [...this.closedHidden.filter((s) => s !== session), session].slice(-CLOSED_HIDDEN_KEPT);
    localStorage.setItem(CLOSED_HIDDEN_KEY, JSON.stringify(this.closedHidden));
    cx.notify();
  }

  // ── Undo a close ──

  // Every live Claude agent that closed (the sidebar's Close, ⌘W, /exit) gets a toast with Undo.
  /** @param {import("gpui-kit").Context} cx */
  watchCloses(cx) {
    const all = terminals();
    // No terminals at all: hc is restarting, not every agent closing.
    if (all.length === 0) return;
    const model = this.model ?? readModel({ isCollapsed: false });
    const after = all.flatMap((k) => {
      const session = getLiveSession(k);
      const lead = getParentOf(k);
      return session ? [{ address: k.address, session, name: this.nameOf(model, k.address), lead, leadName: lead ? this.nameOf(model, lead) : null }] : [];
    });
    const before = this.seenAgents;
    this.seenAgents = after;
    if (!before) return;
    const now = Date.now();
    for (const [address, at] of this.closedAt) if (now - at > LEAD_CLOSE_GRACE_MS) this.closedAt.delete(address);
    const closed = getJustClosed({ before, after, recent: [...this.closedAt.keys()] });
    const live = new Set(after.map((a) => a.address));
    for (const a of before) if (!live.has(a.address)) this.closedAt.set(a.address, now);
    if (closed.length === 0) return;
    // Gone from the list isn't closed yet (an hc reconnect, a label change, Claude left for its
    // shell): only a session hc shows finished gets its toast.
    cx.spawn(async (cx) => {
      await this.loadClosed({ isFresh: true });
      const finished = new Set(this.readClosed().agents.map((a) => a.session));
      for (const a of closed) {
        if (!finished.has(a.session)) continue;
        this.toastClose({ a, team: getTeamSessions({ lead: a.address, seen: before }) });
        // A closed lead takes its agents with it; Undo brings the team back.
        for (const address of getTeamToStop({ lead: a.address, terminals: terminals() })) run("terminal.kill", { terminal: address });
      }
      cx.notify();
    });
  }

  // "Closed X", where it was, and Undo (⌘Z) for 8 seconds.
  // team: the sessions of the agents under it, which its Undo brings back with it.
  /** @param {{ a: import("./closed.js").SeenAgent, team: string[] }} params */
  toastClose({ a, team }) {
    this.closeSeq = (this.closeSeq ?? 0) + 1;
    const id = String(this.closeSeq);
    this.closes.set(id, { session: a.session, team, until: Date.now() + UNDO_TOAST_MS });
    if (this.closes.size > UNDO_CLOSES_KEPT) this.closes.delete(this.closes.keys().next().value ?? "");
    notify({
      title: `Closed ${a.name}`,
      body: a.leadName ? `Under ${a.leadName} · now in Recently closed` : "Now in Recently closed",
      level: "info",
      timeout: UNDO_TOAST_MS,
      action: { name: `gh44-agents.${UNDO_CLOSE_COMMAND}${id}`, args: { label: "Undo", shortcut: UNDO_CLOSE_SHORTCUT, session: a.session } },
    });
  }

  // A close toast's Undo: reopens it as Reopen does (a lead with its agents), once its record is read.
  /** @param {{ id: string, cx: import("gpui-kit").Context }} params */
  undoClose({ id, cx }) {
    const close = this.closes.get(id);
    if (!close) return;
    this.closes.delete(id);
    cx.spawn(async (cx) => {
      await this.loadClosed();
      // A lead comes back with its team: wait until its agents show finished too, or give up waiting.
      for (let waited = 0; waited < TEAM_WAIT.for; waited += TEAM_WAIT.every) {
        const finished = new Set(this.readClosed().agents.map((x) => x.session));
        if (getPendingTeam({ team: close.team, finished }).length === 0) break;
        await cx.sleep(TEAM_WAIT.every);
        await this.loadClosed();
      }
      const a = this.readClosed().agents.find((x) => x.session === close.session);
      if (!a) {
        notify({ title: "Could not undo the close", body: "Its session is not in Recently closed.", level: "warning" });
        return;
      }
      this.startReopen({ address: a.address, scope: "all", cx });
    });
  }

  // ⌘Z: undoes the newest close whose toast still shows, and takes the toast away; with none, the
  // key goes on to the focused terminal as if unbound.
  /** @param {import("gpui-kit").Context} cx */
  undoLastClose(cx) {
    const now = Date.now();
    const id = [...this.closes.entries()].reverse().find(([, c]) => c.until > now)?.[0];
    if (!id) {
      run("terminal.send_key", { keys: "cmd-z" });
      return;
    }
    const action = `gh44-agents.${UNDO_CLOSE_COMMAND}${id}`;
    const toasts = shared(SHARED_KEYS.toasts);
    if (Array.isArray(toasts)) setShared(SHARED_KEYS.toasts, toasts.filter((n) => n?.action?.name !== action));
    this.undoClose({ id, cx });
  }

  // How many Reopen brings back: a lead with everything under it, else one.
  /** @param {{ closed: any, address: string, isLead: boolean }} params */
  reopenCount({ closed, address, isLead }) {
    return isLead ? getReopenPlan({ model: closed.model, address, scope: "all", liveNames: [] }).length : 1;
  }

  // The pointer over a closed row: its Reopen shows.
  /** @param {string} address */
  closedHoverHandler(address) {
    return (/** @type {boolean} */ isHovered, /** @type {any} */ cx) => {
      if (isHovered) this.closedHover = address;
      else if (this.closedHover === address) this.closedHover = null;
      cx.notify();
    };
  }

  /** @param {{ address: string, scope: "all" | "one", cx: import("gpui-kit").Context }} params */
  startReopen({ address, scope, cx }) {
    cx.spawn(async (cx) => {
      const outcome = await this.reopenClosed({ address, scope, cx });
      switch (outcome.status) {
        case "done":
        case "gone":
          break;
        case "busy":
          notify({ title: `${outcome.name} is already coming back`, level: "info" });
          break;
        case "failed":
          notify({ title: `Could not reopen ${outcome.name}`, body: outcome.reason, level: "error" });
          break;
        default: {
          /** @type {never} */
          const unknownOutcome = outcome;
          return unknownOutcome;
        }
      }
      cx.notify();
    });
  }

  // Reopens a closed agent (scope all: a lead with its agents) as omnia-child opens a child: a pane
  // in its tab, claude --resume its session. Its agents open under the reopened lead, in the tab it
  // got (a gone tab opens a new space for the lead). Its row leaves once its session is live again.
  /** @param {{ address: string, scope: "all" | "one", cx: import("gpui-kit").Context }} params */
  async reopenClosed({ address, scope, cx }) {
    const closed = this.readClosed();
    const liveNames = terminals().filter((k) => (k.state ?? "live") === "live").map((k) => k.name).filter(Boolean);
    const plan = getReopenPlan({ model: closed, address, scope, liveNames });
    const nameOf = (/** @type {string} */ old) => closed.agents.find((a) => a.address === old)?.name ?? old;
    if (plan.length === 0) return /** @type {const} */ ({ status: "gone" });
    const finishedAt = (/** @type {string} */ old) => closed.agents.find((a) => a.address === old)?.finishedAt ?? 0;
    const liveSessions = new Set(terminals().map(getLiveSession).filter((x) => x !== null));
    // A start whose session is live is busy anyway (liveSessions); one older than REOPEN_KEEP_MS came back or failed.
    for (const [session, at] of this.reopenedAt) if (liveSessions.has(session) || Date.now() - at > REOPEN_KEEP_MS) this.reopenedAt.delete(session);
    const steps = plan.map((step) => ({ session: step.session, finishedAt: finishedAt(step.address) }));
    if (isReopenBusy({ steps, liveSessions, startedAt: this.reopenedAt })) return /** @type {const} */ ({ status: "busy", name: nameOf(address) });
    const until = Date.now() + RESUMING_MS;
    for (const step of plan) this.resuming.set(step.address, until);
    cx.notify();
    /** @type {Map<string, string>} the old address, the new one */
    const started = new Map();
    let leadPlacement = null;
    for (const step of plan) {
      const parent = step.parent ? started.get(step.parent) ?? null : null;
      const placement = step.parent && leadPlacement ? leadPlacement : { space: step.space, tab: step.tab };
      const failed = (/** @type {string} */ reason) => {
        for (const s of plan) if (!started.has(s.address)) this.resuming.delete(s.address);
        return /** @type {const} */ ({ status: "failed", name: nameOf(step.address), reason });
      };
      let opened;
      // Marked before it starts: a second Reopen meanwhile sees it busy.
      const startedAt = Date.now();
      this.reopenedAt.set(step.session, startedAt);
      const unmark = (/** @type {string} */ reason) => {
        if (this.reopenedAt.get(step.session) === startedAt) this.reopenedAt.delete(step.session);
        return failed(reason);
      };
      try {
        opened = await hc(getReopenArgs({ step, placement, parent }));
      } catch (error) {
        return unmark(String(error));
      }
      const newAddress = readReopenedAddress(opened.stdout);
      if (opened.code !== 0 || !newAddress) return unmark((opened.stderr || opened.stdout).trim().split("\n", 1)[0] || "hc run failed.");
      started.set(step.address, newAddress);
      this.unhideClosed(step.session);
      if (!step.parent && plan.length > 1) leadPlacement = (await this.placementOf({ address: newAddress, cx })) ?? placement;
    }
    return /** @type {const} */ ({ status: "done" });
  }

  // Where a just started terminal's pane is: its tab and space, once Herdr shows it; else its labels.
  /** @param {{ address: string, cx: import("gpui-kit").Context }} params @returns {Promise<{ space: string, tab: string } | null>} */
  async placementOf({ address, cx }) {
    for (let waited = 0; waited < REOPEN_PANE_WAIT.for; waited += REOPEN_PANE_WAIT.every) {
      const pane = panes().find((p) => p.terminal === address);
      const space = pane ? spaces().find((s) => s.tabs.some((tab) => tab.id === pane.tab)) : null;
      if (pane && space) return { space: space.id, tab: pane.tab };
      await cx.sleep(REOPEN_PANE_WAIT.every);
    }
    try {
      const got = await hc(["get", address, "--json"]);
      const labels = got.code === 0 ? JSON.parse(got.stdout)?.labels : null;
      return labels?.["herdr.space"] && labels?.["herdr.tab"] ? { space: labels["herdr.space"], tab: labels["herdr.tab"] } : null;
    } catch {
      return null; // Its agents open where they were instead.
    }
  }

  // A closed agent's row: a live row's look (icon, crown, its lead, its space) without a status,
  // and when it closed.
  /** @param {any} t @param {any} r @param {any} ctx */
  closedRow(t, r, { closed, now }) {
    const isLeadRow = r.kind === "lead";
    const address = isLeadRow ? r.lead.address : r.agent.address;
    const a = closed.byAddress.get(address);
    if (!a) return div();
    const foldKey = `fold:${address}`;
    const isFoldable = isLeadRow && r.children.length > 0;
    const isFolded = isFoldable && this.folded.has(foldKey);
    const leadName = isLeadRow ? null : (r.lead?.name ?? (a.liveLead ? closed.liveName(a.liveLead) : null));
    return this.rowBox(`row-${address}`, isFoldable).hover((s) => s.bg(t.hover))
      .on_hover(this.closedHoverHandler(address))
      .on_mouse_down("right", () => this.openClosedMenu({ a, count: this.reopenCount({ closed, address, isLead: isLeadRow }) }))
      .when(isFoldable, (e) => e.child(this.foldChevron(t, { address, foldKey, isFolded })))
      .child(this.agentIcon(t, { program: closed.program, isLead: isLeadRow, state: "closed" }))
      .child(h_flex().flex_1().min_w(0).items_center()
        .child(div().flex_initial().min_w(0).truncate().text_size(ROW_TEXT).text_color(t.muted).child(a.name))
        .when(isFolded, (e) => e.child(div().flex_none().ml(6).font_family(MONO_FONT).text_size(10.5).text_color(t.unknown).child(String(r.children.length))))
        .when(Boolean(leadName), (e) => e.child(h_flex().flex_shrink(100).min_w(10).ml(6).gap(4).items_center().text_size(ROW_LABEL_TEXT).text_color(t.unknown)
          .child(svg(icon("crown")).size(10).flex_none().text_color(crownColor(t)))
          .child(div().min_w(0).truncate().child(leadName ?? "")))))
      .children(this.closedTrail(t, { a, closed, now, isLead: isLeadRow, hasSpace: r.isCross }));
  }

  // By lead, a closed lead as its group's header.
  /** @param {any} t @param {any} g @param {any} ctx */
  closedLeadHeader(t, g, { closed, now }) {
    const lead = g.lead;
    const a = closed.byAddress.get(lead.address);
    const isOpen = !this.folded.has(g.id);
    return h_flex().id(`lh-${lead.address}`).relative().h(28).mt(6).mx(6).px(10).gap(7).flex_none().items_center().rounded(5)
      .text_size(ROW_TEXT).text_color(t.muted).hover((s) => s.bg(t.hover))
      .on_hover(this.closedHoverHandler(lead.address))
      .when(Boolean(a), (e) => e.on_mouse_down("right", () => a && this.openClosedMenu({ a, count: this.reopenCount({ closed, address: lead.address, isLead: true }) })))
      .child(div().id(`lh-fold-${lead.address}`).flex_none().rounded(4).text_color(t.unknown).cursor_pointer().hover((s) => s.text_color(t.foreground))
        .on_click((_e, cx) => this.toggleFold(g.id, cx))
        .child(svg(icon(isOpen ? "chevron" : "chevron-right")).size(12)))
      .child(this.agentIcon(t, { program: closed.program, isLead: true, state: "closed" }))
      .child(div().flex_none().max_w(140).truncate().child(lead.name))
      .child(div().flex_none().font_family(MONO_FONT).text_size(10.5).text_color(t.unknown).child(String(g.count)))
      .child(div().flex_1())
      .when(Boolean(a), (e) => e.children(a ? this.closedTrail(t, { a, closed, now, isLead: true, hasSpace: true }) : []));
  }

  // ── Drag an agent onto a lead (under it) or a group header (out of its lead) ──

  // A row's press: it becomes a drag once the pointer moves past DRAG_THRESHOLD; less stays a click.
  /** @param {string} address */
  dragSource(address) {
    return (/** @type {any} */ e) => { this.press = { address, x: e.position.x, y: e.position.y }; };
  }

  // Every pointer move in the window: starts the drag past the threshold, then moves its ghost.
  handleDragMove(e, cx) {
    if (!this.press || !e.local_position) return;
    const z = zoom();
    if (!this.drag) {
      if (Math.hypot(e.position.x - this.press.x, e.position.y - this.press.y) < DRAG_THRESHOLD * z) return;
      this.drag = { address: this.press.address, x: 0, y: 0 };
    }
    this.drag.x = e.local_position.x / z;
    this.drag.y = e.local_position.y / z;
    cx.notify();
  }

  // The pointer is over the list but no target: nothing lit. A target stops its moves before here.
  handleDragAway(cx) {
    if (!this.drag || !this.dropAt) return;
    this.dropAt = null;
    cx.notify();
  }

  // A drop target: a lead's whole group or row (to), or a group header (to: null); in a custom
  // view, a section's header (section: the drop appends to it, or takes it out on Unsorted). While a
  // drag is over it, it shows the move in the accent colour, or a muted ring with a not-allowed pointer.
  // A folded lead opens after the drag rests on it for EXPAND_MS.
  /** @param {any} el @param {any} t @param {{ key: string, to: string | null, section?: DropSection | null, foldId?: string | null, inset?: { top: number, bottom: number, x: number } }} target */
  dropTarget(el, t, { key, to, section = null, foldId = null, inset = { top: 0, bottom: 0, x: 0 } }) {
    const at = this.drag && this.dropAt?.key === key ? this.dropAt : null;
    const isAllowed = Boolean(at?.hint.isAllowed);
    return el
      .when(Boolean(this.drag), (e) => (at && !isAllowed ? e.cursor_not_allowed() : e.cursor_grabbing()))
      // A ring over the target, so its hover colour doesn't hide it and nothing shifts.
      .when(Boolean(at), (e) => e.child(div().absolute().top(inset.top).bottom(inset.bottom).left(inset.x).right(inset.x).rounded(7)
        .border(1).border_color(isAllowed ? t.accent : t.border).bg(isAllowed ? `${t.accent}1A` : `${t.background}66`)))
      .on_mouse_move((_e, cx) => {
        if (!this.drag) return;
        cx.stop_propagation();
        if (this.dropAt?.key === key) return;
        if (section) {
          this.setSectionDropAt({ key, section, slot: null, line: null });
          if (this.dropAt?.hint.isAllowed && foldId && this.folded.has(foldId)) this.expandAfterRest({ key, foldId, cx });
          cx.notify();
          return;
        }
        const model = this.model ?? readModel({ isCollapsed: false });
        const move = getLeadMove({ terminals: model.all, agent: this.drag.address, to });
        const from = move.status === "move" ? move.from : getParentOf(model.all.find((k) => k.address === this.drag?.address) ?? { address: "" });
        const hint = getDropHint({ move, toName: to ? this.nameOf(model, to) : null, fromName: from ? this.nameOf(model, from) : null });
        this.dropAt = { key, to, hint };
        if (hint.isAllowed && foldId && this.folded.has(foldId)) this.expandAfterRest({ key, foldId, cx });
        cx.notify();
      });
  }

  // A folded group or lead opens once the drag rests on it for EXPAND_MS.
  /** @param {{ key: string, foldId: string, cx: import("gpui-kit").Context }} params */
  expandAfterRest({ key, foldId, cx }) {
    cx.timer.after(EXPAND_MS, (cx) => {
      if (!this.drag || this.dropAt?.key !== key || !this.folded.has(foldId)) return;
      this.toggleFold(foldId, cx);
    });
  }

  // The drag over a section: where it would land (slot: before which row; null: its header) and
  // what that does. line: the row edge that shows the slot.
  /** @param {{ key: string, section: DropSection, slot: number | null, line: { address: string, edge: "top" | "bottom" } | null }} params */
  setSectionDropAt({ key, section, slot, line }) {
    if (!this.drag) return;
    const { hint, rank } = getAgentDrop({ rows: section.rows, agent: this.drag.address, slot, sectionName: section.name, isUnsorted: section.isUnsorted });
    this.dropAt = { key, to: null, hint, section: { viewId: section.viewId, sectionId: section.sectionId, rank }, line };
  }

  // A row in a section of a custom view: the drag over its top half drops it before the row, over
  // its bottom half after it; an accent line on that edge shows where.
  /** @param {any} el @param {any} t @param {{ section: DropSection, index: number, address: string }} target */
  slotTarget(el, t, { section, index, address }) {
    const line = this.drag && this.dropAt?.hint.isAllowed && this.dropAt.line?.address === address ? this.dropAt.line.edge : null;
    return el
      .when(Boolean(this.drag), (/** @type {any} */ e) => (this.dropAt?.line?.address === address && !this.dropAt.hint.isAllowed ? e.cursor_not_allowed() : e.cursor_grabbing()))
      .when(Boolean(line), (/** @type {any} */ e) => e.child(div().absolute().left(8).right(8).h(2).rounded(1).bg(t.accent)
        .when(line === "top", (x) => x.top(-1))
        .when(line === "bottom", (x) => x.bottom(-1))))
      .on_mouse_move((/** @type {import("gpui-kit").MouseMoveEvent} */ e, /** @type {import("gpui-kit").Context} */ cx) => {
        if (!this.drag || !e.local_position || !e.bounds) return;
        cx.stop_propagation();
        const edge = e.local_position.y < e.bounds.height / 2 ? "top" : "bottom";
        const slot = edge === "top" ? index : index + 1;
        const key = `slot-${section.sectionId}-${slot}-${address}-${edge}`;
        if (this.dropAt?.key === key) return;
        this.setSectionDropAt({ key, section, slot, line: { address, edge } });
        cx.notify();
      });
  }

  // The dragged agent under the pointer: its icon, name and space, and what a drop here does.
  /** @param {any} t @param {{ isCustom: boolean }} params */
  dragGhost(t, { isCustom }) {
    const drag = this.drag;
    if (!drag) return null;
    const model = this.model ?? readModel({ isCollapsed: false });
    const a = model.list.find((x) => x.address === drag.address) ?? null;
    const k = model.all.find((x) => x.address === drag.address) ?? null;
    const isLead = model.leads.some((l) => l.address === drag.address);
    const space = a?.space ?? model.leads.find((l) => l.address === drag.address)?.space ?? null;
    const spaceName = spaces().find((s) => s.id === space)?.name ?? a?.space_name ?? "";
    const hint = this.dropAt?.hint ?? null;
    return v_flex().absolute().left(drag.x + 14).top(drag.y + 10).w(GHOST_WIDTH).px(10).py(7).gap(5)
      .rounded(7).border(1).border_color(t.border).bg(t.popover).shadow_lg()
      .child(h_flex().gap(8).items_center()
        .child(this.agentIcon(t, { program: a?.program ?? k?.program ?? null, isLead, state: getCrewState(a?.status) }))
        .child(div().flex_1().min_w(0).truncate().text_size(12.5).text_color(t.foreground).child(this.nameOf(model, drag.address)))
        .when(Boolean(space), (e) => e.child(this.spaceTag(t, space, spaceName, true))))
      .child(h_flex().gap(5).items_center().text_size(11.5)
        .text_color(!hint ? t.unknown : hint.isAllowed ? t.accent : t.dim)
        .when(Boolean(hint && !hint.isAllowed), (e) => e.child(svg(icon("x")).size(11).flex_none()))
        .child(div().min_w(0).truncate().child(hint?.text ?? (isCustom ? "Drop on a section, or between its agents" : "Drop on a lead, or on a group to take it out"))));
  }

  // The left button's release anywhere: over an allowed target, the dragged agent moves there.
  handleDrop(cx) {
    const drag = this.drag;
    const at = this.dropAt;
    this.press = null;
    this.drag = null;
    this.dropAt = null;
    this.scrollDir = 0;
    if (!drag) return;
    cx.notify();
    if (!at?.hint.isAllowed) return;
    const section = at.section;
    if (section) cx.spawn(async (cx) => this.moveToSection({ agent: drag.address, ...section, cx }));
    else cx.spawn(async (cx) => this.moveAgent({ agent: drag.address, to: at.to, cx }));
  }

  // The list's pointer against its edges while a drag is on: near the top or bottom, it scrolls.
  handleListDragMove(e) {
    if (!this.drag || !e.local_position || !e.bounds) { this.scrollDir = 0; return; }
    const z = zoom();
    const x = e.local_position.x / z;
    const isBeside = x >= 0 && x <= e.bounds.width / z;
    this.scrollDir = isBeside ? getEdgeDirection({ y: e.local_position.y / z, height: e.bounds.height / z }) : 0;
  }

  // One edge-scroll step: the next group cut off in that direction comes into view.
  stepDragScroll(cx) {
    if (!this.drag || !this.scrollDir || !this.listScroll) return;
    const step = getScrollStep({
      heights: this.groupIds.map((id) => this.groupHeights.get(id) ?? 0),
      offset: this.listScroll.offset().y,
      viewport: this.listScroll.viewport_size().height,
      direction: this.scrollDir,
    });
    if (step === null) return;
    this.listScroll.scroll_to_item(step);
    cx.notify();
  }

  /** @param {any} model @param {string} address */
  nameOf(model, address) {
    const lead = model.leads.find((l) => l.address === address);
    if (lead) return lead.name;
    const a = model.list.find((x) => x.address === address);
    if (a) return model.words(a);
    const k = model.all.find((x) => x.address === address);
    return getDisplayName({ labels: k?.labels, fallback: k?.name || address });
  }

  // A moved row lights up in the accent, then fades out, wherever the move put it.
  /** @param {any} t @param {string} address */
  settleMark(t, address) {
    if (this.settle?.address !== address) return null;
    return div().id(`settle-${address}`).absolute().top(0).bottom(0).left(0).right(0).rounded(6).bg(`${t.accent}2E`)
      .opacity(this.settle.isFading ? 0 : 1)
      .transition("opacity", { duration: SETTLE_FADE_MS, easing: "ease-out" });
  }

  // Sets the agent's lead label, then tells it, its new lead and its old one, lights its row and
  // posts a toast whose Undo moves it back. Its pane stays where it is: Herdr has no command that
  // moves a pane to another tab.
  /** @param {{ agent: string, to: string | null, cx: any, isUndo?: boolean }} params */
  async moveAgent({ agent, to, cx, isUndo = false }) {
    const model = readModel({ isCollapsed: false });
    const move = getLeadMove({ terminals: model.all, agent, to });
    if (move.status !== "move") return;
    const named = (/** @type {string | null} */ address) => (address ? { address, name: this.nameOf(model, address) } : null);
    const agentName = this.nameOf(model, agent);
    const failed = await applyLabels([{ terminal: agent, labels: [move.label] }]);
    if (failed.status === "failed") {
      notify({ title: `${agentName} did not move`, body: "hc refused its label.", level: "error" });
      return;
    }
    // Each move's toast undoes that move: its id is in the command (a command carries no args to
    // nextCommand); args keep the move too, for whoever reads the toast.
    const undoId = isUndo ? null : this.keepMove({ kind: "lead", agent, from: move.from });
    notify({
      title: getMoveToast({ agentName, toName: named(to)?.name ?? null, fromName: named(move.from)?.name ?? null, isUndo }),
      level: "success",
      timeout: UNDO_TOAST_MS,
      ...(undoId ? { action: { name: `gh44-agents.${UNDO_MOVE_COMMAND}${undoId}`, args: { label: "Undo", agent, from: move.from } } } : {}),
    });
    // Lit now, while the notes go out.
    const settled = this.settleRow({ address: agent, cx });
    const notes = getMoveNotes({ agent: { address: agent, name: agentName }, to: named(to), from: named(move.from) });
    const sent = await Promise.all(notes.map(async (n) => {
      try {
        return (await hc(["send", n.terminal, n.text])).code === 0 ? null : n.terminal;
      } catch {
        return n.terminal;
      }
    }));
    const unsent = sent.filter(Boolean);
    if (unsent.length) notify({ title: `${agentName} moved`, body: `Could not tell ${unsent.join(", ")}.`, level: "warning" });
    await settled;
  }

  // Puts the agent in a section of a custom view at a rank (section and rank in one hc label
  // call), or in Unsorted (sectionId null: both labels off), lights its row and posts a toast whose
  // Undo puts back the section and rank it had. Remote agents too: the labels are only the view's.
  // isQuiet: no toast (⌥↑ / ⌥↓ in the picker, pressed again and again).
  /** @param {{ agent: string, viewId: string, sectionId: string | null, rank: number | null, cx: any, isUndo?: boolean, isQuiet?: boolean }} params */
  async moveToSection({ agent, viewId, sectionId, rank, cx, isUndo = false, isQuiet = false }) {
    const model = readModel({ isCollapsed: false });
    const before = getAgentSection({ labels: model.labelsOf.get(agent), viewId });
    const agentName = this.nameOf(model, agent);
    const section = agentViews().find((v) => v.id === viewId)?.sections.find((x) => x.id === sectionId) ?? null;
    const sectionName = section ? getSectionName(section) : UNSORTED_TITLE;
    const r = await applyLabels(getSectionLabels({ terminal: agent, viewId, sectionId: section ? sectionId : null, rank }));
    if (r.status === "failed") {
      this.pendingRanks.delete(agent);
      notify({ title: `${agentName} did not move`, body: "hc refused its label.", level: "error" });
      return;
    }
    if (isQuiet) {
      cx.notify();
      return;
    }
    const undoId = isUndo ? null : this.keepMove({ kind: "section", agent, viewId, ...before });
    notify({
      title: getSectionMoveToast({ agentName, sectionName, isUndo }),
      level: "success",
      timeout: UNDO_TOAST_MS,
      ...(undoId ? { action: { name: `gh44-agents.${UNDO_MOVE_COMMAND}${undoId}`, args: { label: "Undo", agent, ...before } } } : {}),
    });
    await this.settleRow({ address: agent, cx });
  }

  // The picker's pick: the agent goes last in that section (or to Unsorted); where it is already,
  // nothing happens.
  /** @param {{ agent: string, sectionId: string | null, cx: any }} params */
  moveToPickedSection({ agent, sectionId, cx }) {
    const section = [...(this.dropSections?.values() ?? [])].find((s) => s.sectionId === sectionId);
    if (!section) return;
    const { hint, rank } = getAgentDrop({ rows: this.sectionRows(section), agent, slot: null, sectionName: section.name, isUnsorted: section.isUnsorted });
    if (!hint.isAllowed) return;
    cx.spawn(async (/** @type {any} */ cx) => this.moveToSection({ agent, viewId: section.viewId, sectionId, rank, cx }));
  }

  // ⌥↑ / ⌥↓ in the picker: the agent one place up or down in its section.
  /** @param {{ agent: string, step: -1 | 1, cx: any }} params */
  nudgeInSection({ agent, step, cx }) {
    const section = [...(this.dropSections?.values() ?? [])].find((s) => !s.isUnsorted && s.rows.some((r) => r.address === agent));
    const rank = section ? getNudgeRank({ rows: this.sectionRows(section), agent, step }) : null;
    if (!section || rank === null) return;
    this.pendingRanks.set(agent, { rank, at: Date.now() });
    cx.spawn(async (/** @type {any} */ cx) => this.moveToSection({ agent, viewId: section.viewId, sectionId: section.sectionId, rank, cx, isQuiet: true }));
  }

  // A section's rows as the list will show them: with the ranks sent but not shown yet.
  /** @param {DropSection} section */
  sectionRows(section) {
    const pending = new Map([...this.pendingRanks].map(([address, p]) => [address, p.rank]));
    return withPendingRanks({ rows: section.rows, pending });
  }

  // A moved row lights up, then fades.
  /** @param {{ address: string, cx: any }} params */
  async settleRow({ address: agent, cx }) {
    this.settle = { address: agent, isFading: false };
    cx.notify();
    await cx.sleep(SETTLE_LIT_MS);
    if (this.settle?.address !== agent) return;
    this.settle = { address: agent, isFading: true };
    cx.notify();
    await cx.sleep(SETTLE_FADE_MS);
    if (this.settle?.address === agent && this.settle.isFading) this.settle = null;
    cx.notify();
  }

  // Keeps a move for its toast's Undo and answers its id; only the latest few are kept.
  /** @param {KeptMove} move */
  keepMove(move) {
    this.moveSeq = (this.moveSeq ?? 0) + 1;
    const id = String(this.moveSeq);
    /** @type {Map<string, KeptMove>} */
    this.moves ??= new Map();
    this.moves.set(id, move);
    if (this.moves.size > UNDO_MOVES_KEPT) this.moves.delete(this.moves.keys().next().value ?? "");
    return id;
  }

  // A move's toast Undo: that agent goes back to the lead it had (or out, if it had none), or to
  // the section and rank it had (or Unsorted).
  /** @param {{ id: string, cx: import("gpui-kit").Context }} params */
  undoMove({ id, cx }) {
    const move = /** @type {KeptMove | undefined} */ (this.moves?.get(id));
    if (!move) return;
    this.moves?.delete(id);
    switch (move.kind) {
      case "lead":
        cx.spawn(async (cx) => this.moveAgent({ agent: move.agent, to: move.from, cx, isUndo: true }));
        return;
      case "section":
        cx.spawn(async (cx) => this.moveToSection({ agent: move.agent, viewId: move.viewId, sectionId: move.sectionId, rank: move.rank, cx, isUndo: true }));
        return;
      default: {
        /** @type {never} */
        const unknownMove = move;
        return unknownMove;
      }
    }
  }

  // ── Actions the list runs (its own, and the popups' requests) ──

  // Every request not run yet, oldest first; then only the ones still queued are remembered.
  /** @param {import("gpui-kit").Context} cx */
  handleRequests(cx) {
    const saved = shared(REQUEST_STORE);
    for (const req of getNewRequests({ saved, handled: this.handled })) this.handleRequest(req, cx);
    this.handled = new Set(readRequests(saved).map((r) => r.id));
  }

  handleRequest(req, cx) {
    switch (req.kind) {
      case "newAgent": this.startNewAgent(req, cx); break;
      case "useStart": void changeNewAgentFile({ kind: "useStart", start: req.start, tokens: req.tokens ?? [] }); break;
      case "watchLead": this.labelNewLead({ known: req.known ?? [], match: null, rowId: req.rowId ?? null, cx }); break;
      case "deliverImages": this.deliverImages({ known: req.known ?? [], match: null, rowId: req.rowId ?? null, images: req.images, cx }); break;
      case "rename": cx.spawn(async (cx) => { await this.renameAgent(req); cx.notify(); }); break;
      case "editView": this.openViewSheet({ viewId: req.viewId ?? null }); break;
      case "moveToSection": this.moveToPickedSection({ agent: req.agent, sectionId: req.sectionId ?? null, cx }); break;
      case "nudgeInSection": this.nudgeInSection({ agent: req.agent, step: req.step === -1 ? -1 : 1, cx }); break;
      // Only an explicit null clears the whole view; a request without sectionIds (an older one) does nothing.
      case "clearSectionLabels": if (req.sectionIds !== undefined) void this.clearSectionLabels({ viewId: req.viewId, sectionIds: req.sectionIds }); break;
      case "reopenClosed": this.startReopen({ address: req.address, scope: req.scope, cx }); break;
      case "hideClosed": this.hideClosed({ session: req.session, cx }); break;
      default: break;
    }
  }

  // A new agent: a Claude tab in its space, a new space on a machine, or a new space (a worktree,
  // or the repo's main checkout) that omnia-work opens; or a lead's child. The box worked out the
  // plan. A lead's first message is the lead brief with the task, so it leads from the start. A tab
  // starts with the task's first words as its name; Haiku names it a moment later. With pasted
  // images, it starts with no first message: deliverImages finds exactly that agent (the address
  // omnia-child prints, the tab's new tab, the folder omnia-work prints), pastes them, then sends it.
  // place: the custom view's section it lands in (placeNewAgent).
  /** @param {{ plan?: import("./newAgent.js").StartPlan | null, asLead?: boolean, lead?: string | null, childArgs?: string[], name: string, isNamed?: boolean, task?: string, images?: ImageDelivery | null, place?: NewAgentPlace | null }} params @param {import("gpui-kit").Context} cx */
  startNewAgent({ plan = null, asLead = false, lead = null, childArgs = [], name, isNamed = true, task = "", images = null, place = null }, cx) {
    const known = agents().map((a) => a.address);
    if (lead) {
      void this.startChild({ lead, name, task: images ? "" : task, childArgs }).then((address) => {
        if (images) this.deliverImages({ known, match: address ? { kind: "address", address } : null, rowId: null, images, cx });
        if (address && place) void this.placeAgent({ address, place });
      }).catch((error) => this.reportStartError({ name, error, images }));
      return;
    }
    if (!plan) return;
    const prompt = asLead ? getLeadPrompt({ task: images ? images.text : task, brief: this.leadBrief }) : images?.text ?? task;
    const first = images ? "" : prompt;
    switch (plan.kind) {
      case "machine": {
        const knownSpaces = spaces().map((x) => x.id);
        run("space.new", { name, machine: plan.machine, argv: ["claude"], ...(first ? { task: first } : {}), focus: false });
        if (place) this.placeNewAgent({ known, match: { kind: "space", machine: plan.machine, name, knownSpaces }, place, cx });
        return;
      }
      case "tab": {
        const knownTabs = spaces().find((x) => x.id === plan.space)?.tabs.map((x) => x.id) ?? [];
        run("tab.new", { space: plan.space, name, argv: ["claude"], ...(first ? { task: first } : {}), focus: false });
        /** @type {StartMatch} */
        const match = { kind: "tab", space: plan.space, knownTabs };
        if (images) this.deliverImages({ known, match, rowId: null, images: { ...images, text: prompt }, cx });
        if (asLead) this.labelNewLead({ known, match, rowId: null, cx });
        if (place) this.placeNewAgent({ known, match, place, cx });
        if (!isNamed && task) void this.autoName({ space: plan.space, knownTabs, from: name, task });
        return;
      }
      case "work":
        notify({ title: `Starting ${name}`, body: `${plan.what} · ${plan.how}`, level: "info" });
        // omnia-work gets your own words, for its repo pick and branch name: a lead's brief would name
        // every lead's branch you-are-a-lead-now, so it goes in --prompt. With images Claude opens
        // without a message (--prompt-later); its note for Claude, if any, goes after the task.
        void this.openWork({
          name, args: [...plan.args, ...(asLead ? ["--lead"] : []), ...getWorkPromptArgs({ first, task, images: images ? images.text : null })],
        }).then((opened) => {
          /** @type {StartMatch | null} */
          const match = opened ? { kind: "folder", folder: opened.folder } : null;
          if (match && place) this.placeNewAgent({ known, match, place, cx });
          if (!images) return;
          const text = opened?.note ? `${prompt}\n\n${opened.note}` : prompt;
          this.deliverImages({ known, match, rowId: null, images: { ...images, text }, cx });
        }).catch((error) => this.reportStartError({ name, error, images }));
        return;
      default: {
        /** @type {never} */
        const unknownPlan = plan;
        return unknownPlan;
      }
    }
  }

  // A start that threw after it began: it says so, and its image folder goes.
  /** @param {{ name: string, error: unknown, images: ImageDelivery | null }} params */
  reportStartError({ name, error, images }) {
    notify({ title: `${name} may not have started`, body: error instanceof Error ? error.message : String(error), level: "error" });
    if (images) void removeImageFolder(images.dir);
  }

  // A lead just started (a tab, an Omnia row): its agent, matched exactly like a start's images
  // (match, or a row's folder under rowId: waitForNewAgent), gets omnia.role=lead, so it wears the
  // crown and is in the type menu before it has agents. Herdr's start commands take no labels.
  /** @param {{ known: string[], match: StartMatch | null, rowId: string | null, cx: import("gpui-kit").Context }} params */
  labelNewLead({ known, match, rowId, cx }) {
    cx.spawn(async (/** @type {import("gpui-kit").AsyncContext} */ cx) => {
      // A row's folder names it exactly, however long it takes; a tab or space only for a while.
      const address = await this.waitForNewAgent({ known, match, rowId, forMs: rowId ? IMAGE_HANDOVER.agentFor : NEW_AGENT_WATCH_MS, cx });
      if (!address) return;
      const r = await applyLabels([{ terminal: address, labels: [LEAD_ROLE_LABEL] }]);
      if (r.status === "failed") notify({ title: "Could not mark the new lead", body: `hc label failed for ${address}`, level: "warning" });
      cx.notify();
    });
  }

  // New agent… from a custom view's section: the start's agent, matched exactly (waitForNewAgent),
  // goes last in that section (views.js getNewAgentSectionLabels).
  /** @param {{ known: string[], match: StartMatch, place: NewAgentPlace, cx: import("gpui-kit").Context }} params */
  placeNewAgent({ known, match, place, cx }) {
    if (place.sectionId === null) return;
    cx.spawn(async (/** @type {import("gpui-kit").AsyncContext} */ cx) => {
      const address = await this.waitForNewAgent({ known, match, rowId: null, forMs: NEW_AGENT_WATCH_MS, cx });
      if (!address) return;
      await this.placeAgent({ address, place });
      cx.notify();
    });
  }

  /** @param {{ address: string, place: NewAgentPlace }} params */
  async placeAgent({ address, place }) {
    const r = await applyLabels(getNewAgentSectionLabels({ terminal: address, ...place, terminals: toLabeledTerminals(terminals()) }));
    if (r.status === "failed") notify({ title: "Could not put the new agent in its section", body: `hc label failed for ${address}`, level: "warning" });
  }

  // A start's pasted images reach its new agent, matched exactly (match; a row's from the folder
  // gh44-omnia reports in SHARED_KEYS.rowStarted under rowId): once it is idle at its prompt, each image
  // goes on the clipboard and is pasted (ctrl+v) until Claude shows it as [Image #n]; each file is
  // deleted once pasted, and the clipboard's text comes back. One delivery at a time holds the
  // clipboard (pasteQueue). Then the task is sent. Whatever happens, the folder goes, the task is
  // sent when the agent is there, and a warning names the images Claude did not get.
  /** @param {{ known: string[], match: import("./handover.js").AgentMatch | null, rowId: string | null, images: ImageDelivery, cx: import("gpui-kit").Context }} params */
  deliverImages({ known, match, rowId, images, cx }) {
    cx.spawn(async (/** @type {import("gpui-kit").AsyncContext} */ cx) => {
      let delivered = 0;
      /** @type {string | null} */
      let failure = null;
      try {
        const address = await this.waitForNewAgent({ known, match, rowId, cx });
        if (!address) {
          failure = "the new agent did not show up, so its task was not sent either.";
          return;
        }
        const idle = await hc(["wait", address, "--timeout", IMAGE_HANDOVER.idleSeconds]).catch(() => null);
        if (idle?.code !== 0) failure = "Claude was not ready in time.";
        else {
          const paste = async () => {
            const saved = cx.read_from_clipboard();
            try {
              for (const [i, image] of images.images.entries()) {
                const file = images.files[i];
                const copied = await exec("osascript", [...IMAGE_TO_CLIPBOARD, file]).catch(() => null);
                await exec("rm", ["-f", file]).catch(() => null);
                if (copied?.code !== 0) return "the image could not be put on the clipboard.";
                // Claude's input can lag behind its idle state: one more ctrl+v before giving up.
                let isShown = false;
                for (let attempt = 0; attempt < IMAGE_HANDOVER.pasteAttempts && !isShown; attempt += 1) {
                  const pasted = await hc(["keys", address, "ctrl+v"]).catch(() => null);
                  isShown = pasted?.code === 0 && await this.waitForOutput({ address, text: `[Image #${image.as}]`, cx });
                }
                if (!isShown) return "Claude did not show the pasted image.";
                delivered += 1;
              }
              return null;
            } finally {
              if (saved !== undefined) cx.write_to_clipboard(saved);
            }
          };
          /** @type {Promise<string | null>} */
          const turn = (this.pasteQueue ?? Promise.resolve()).then(paste);
          // The next delivery waits for this one, whatever its outcome.
          this.pasteQueue = turn.catch(() => null);
          failure = await turn.catch((error) => `the paste failed: ${error instanceof Error ? error.message : String(error)}`);
        }
        if (images.text) {
          const sent = await hc(["send", address, images.text]).catch(() => null);
          if (sent?.code !== 0) notify({ title: "The task did not reach Claude", body: `hc send failed for ${address}`, level: "warning" });
        }
      } catch (error) {
        failure = error instanceof Error ? error.message : String(error);
      } finally {
        await removeImageFolder(images.dir);
        if (failure || delivered < images.images.length) {
          notify({
            title: "Pasted images did not reach Claude",
            body: `${getMissedImages({ images: images.images, delivered })}: ${failure ?? "not pasted."}`, level: "warning",
          });
        }
      }
    });
  }

  // The start's new agent (getNewAgent), looked for until IMAGE_HANDOVER.agentFor; null when it
  // never shows or its start failed. A row's match comes from gh44-omnia once it started the row.
  /** @param {{ known: string[], match: StartMatch | null, rowId: string | null, forMs?: number, cx: import("gpui-kit").AsyncContext }} params */
  async waitForNewAgent({ known, match, rowId, forMs = IMAGE_HANDOVER.agentFor, cx }) {
    const until = Date.now() + forMs;
    let target = match;
    while (Date.now() < until) {
      if (!target && rowId) {
        const started = /** @type {{ id?: unknown, folder?: unknown } | undefined} */ (shared(SHARED_KEYS.rowStarted));
        if (started?.id === rowId) {
          if (typeof started.folder !== "string" || !started.folder) return null;
          target = { kind: "folder", folder: started.folder };
        }
      }
      if (!target && !rowId) return null;
      const address = target ? findNewAgent({ known, match: target }) : null;
      if (address) return address;
      await cx.sleep(IMAGE_HANDOVER.every);
    }
    return null;
  }

  // Whether an agent's screen shows text within IMAGE_HANDOVER.pasteFor (hc read, looked at every so often).
  /** @param {{ address: string, text: string, cx: import("gpui-kit").AsyncContext }} params */
  async waitForOutput({ address, text, cx }) {
    const until = Date.now() + IMAGE_HANDOVER.pasteFor;
    while (Date.now() < until) {
      const r = await hc(["read", address]).catch(() => null);
      if (r?.code === 0 && r.stdout.includes(text)) return true;
      await cx.sleep(IMAGE_HANDOVER.every);
    }
    return false;
  }

  // A child of a lead: omnia-child, run as if from the lead's terminal. Its pane opens in the lead's
  // tab; childArgs say where it works (the lead's folder, another repo's checkout, a worktree).
  // Resolves with the child's address (omnia-child prints it last), or null when it did not start.
  /** @param {{ lead: string, name: string, task: string, childArgs: string[] }} params @returns {Promise<string | null>} */
  async startChild({ lead, name, task, childArgs }) {
    const cwd = panes().find((p) => p.terminal === lead)?.cwd;
    if (!cwd) {
      notify({ title: `${name} did not start`, body: "Its lead's folder is unknown.", level: "error" });
      return null;
    }
    const args = [lead, cwd, ...childArgs, "--name", name, ...(task ? ["--", task] : [])];
    const r = await exec("zsh", ["-lc", START_CHILD, "omnia-child", ...args], { timeout: START_CHILD_MS }).catch(() => /** @type {null} */ (null));
    if (r?.code === 0) return r.stdout.trim().split("\n").pop()?.trim() || null;
    notify({ title: `${name} did not start`, body: r?.stderr?.trim() || "omnia-child is not on your PATH: run ./setup.sh", level: "error" });
    return null;
  }

  // Runs omnia-work in a login shell (for its PATH). It opens the space and Claude itself. Resolves
  // with the folder it printed and, with --prompt-later, its note for Claude (the lines after it);
  // null when it failed.
  /** @param {{ name: string, args: string[] }} params @returns {Promise<{ folder: string, note: string } | null>} */
  async openWork({ name, args }) {
    const r = await exec("zsh", ["-lc", `${OPEN_WORK} "$@"`, OPEN_WORK, ...args], { timeout: OPEN_WORK_MS }).catch(() => null);
    if (r?.code === 0) {
      const [folder = "", ...note] = r.stdout.trim().split("\n");
      return { folder: folder.trim(), note: note.join("\n").trim() };
    }
    notify({ title: `${name} did not start`, body: r?.stderr?.trim() || `${OPEN_WORK} is not on your PATH: run ./setup.sh`, level: "error" });
    return null;
  }

  // Haiku names a new tab from its task: the new tab in its space still called `from` (not one
  // that was there before, nor one someone renamed meanwhile) gets the name, and its agent too.
  async autoName({ space, knownTabs, from, task }) {
    const r = await exec("zsh", ["-lc", 'claude "$@" </dev/null', "claude", ...getNameArgs(task)], { timeout: NAME_MS }).catch(() => null);
    const name = r?.code === 0 ? readNameReply(r.stdout) : null;
    if (!name || name === from) return;
    const tab = spaces().find((x) => x.id === space)?.tabs.find((x) => !knownTabs.includes(x.id) && x.name === from);
    if (!tab) return;
    const agent = agents().find((a) => a.tab === tab.id);
    if (agent) await this.renameAgent({ address: agent.address, name });
    else run("tab.rename", { id: tab.id, name });
  }

  // A deleted section's agents and its subsections' (or a deleted view's, sectionIds null) lose their section and rank labels.
  /** @param {{ viewId: string, sectionIds: string[] | null }} params */
  async clearSectionLabels({ viewId, sectionIds }) {
    const r = await applyLabels(getClearSectionLabels({ terminals: toLabeledTerminals(terminals()), viewId, sectionIds }));
    if (r.status === "failed") notify({ title: "Could not clear the agents' sections", body: `hc label failed for ${r.failed.join(", ")}`, level: "error" });
  }

  // The name on its terminal (empty: its own title again), and on its tab so the tab bar matches.
  async renameAgent({ address, name }) {
    const a = agents().find((x) => x.address === address);
    const r = await applyLabels(getRenameLabels({ terminal: address, name }));
    if (r.status === "failed") {
      notify({ title: "Could not rename the agent", body: `hc label failed for ${r.failed.join(", ")}`, level: "error" });
      return;
    }
    // The tab bar follows only when the tab is this agent's alone.
    if (a && panes().filter((x) => x.tab === a.tab && x.terminal).length === 1) run("tab.rename", { id: a.tab, name: name.trim() });
  }

  // ── Pieces ──

  // The status mark on an agent's icon (and a status group's header): a ring (idle), a dot (done),
  // a spinner (working), a ! (needs you). With Omnia icons, the Crew helmet in that state.
  status(t, a) {
    if (isCrewOn()) return crewIcon(t, { state: getCrewState(a.status), tier: "row" });
    const mark = (() => {
      switch (a.status) {
        case "working": return svg(chromeIcon("spinner")).size(12).text_color(t.working).spin(900);
        case "blocked": return div().size(16).rounded(5).bg(`${t.blocked}40`).text_size(12).font_bold().text_color(t.blocked).flex().items_center().justify_center().child("!");
        case "done": return div().size(9).rounded(5).bg(t.done);
        default: return div().size(9).rounded(5).border(1).border_color(t.muted);
      }
    })();
    return h_flex().w(16).flex_none().items_center().justify_center().child(mark);
  }

  // The agent's own program icon (the Claude glyph), as Herdr's program table draws it; a lead's
  // wears a gold crown on its top right. With Omnia icons, the Crew helmet in its state (idle when
  // not given), whatever its program; a lead's wears its crown, a sub-agent's is outlined.
  /** @param {any} t @param {{ program?: any, isLead?: boolean, isChild?: boolean, state?: any, color?: string | null, size?: number, tier?: import("./crew.js").CrewTier }} [params] */
  agentIcon(t, { program = null, isLead = false, isChild = false, state = "idle", color = null, size = AGENT_ICON, tier = "row" } = {}) {
    if (isCrewOn()) return crewIcon(t, { state, role: isLead ? "lead" : isChild ? "child" : "agent", tier });
    const box = h_flex().w(size).h(size).flex_none().relative().items_center().justify_center();
    const glyph = program?.icon
      ? (program.tint ? svg(program.icon).size(size).text_color(color ?? program.color ?? t.muted) : image(program.icon).w(size).h(size))
      : svg(icon("agent")).size(size).text_color(color ?? t.unknown);
    return box.child(glyph)
      // The crown sits on the icon's head: centred above it, its base just over the glyph's top.
      .when(isLead, (el) => el.child(h_flex().absolute().left(-4).right(-4).top(-LEAD_CROWN + 2).justify_center()
        .child(svg(icon("crown")).size(LEAD_CROWN).text_color(t.ansi3))));
  }

  // The agent's icon with its status as a badge on the bottom right, as the rail and the rows show it.
  agentBadge(t, a, { isLead = false, isChild = false, size = AGENT_ICON } = {}) {
    if (isCrewOn()) return this.agentIcon(t, { program: a?.program, isLead, isChild, state: getCrewState(a?.status), size });
    return h_flex().relative().flex_none()
      .child(this.agentIcon(t, { program: a?.program, isLead, size }))
      .when(Boolean(a), (el) => el.child(div().absolute().right(-9).bottom(-5).child(this.status(t, a))));
  }

  // A space's tag: its name in a faint chip of its colour, so it reads as a label, never a status dot.
  // Calm (a row that doesn't wait on me): fainter tint, its colour mixed toward the muted text.
  spaceTag(t, space, name, isCalm = false) {
    const fill = spaceFill(space, t);
    const isHex = /^#[0-9a-f]{6}$/i.test(fill);
    const tint = isHex ? `${fill}${isCalm ? "14" : "24"}` : t.hover;
    return h_flex().flex_none().max_w(120).ml(8).h(16).px(6).items_center().rounded(4).bg(tint)
      .text_size(ROW_LABEL_TEXT).text_color(isCalm ? mixHex(fill, t.muted, 0.45) : fill)
      .child(div().min_w(0).truncate().child(name));
  }

  // A worktree's tag: ⑂ and its branch in that branch's colour, on a sub-agent's row.
  /** @param {any} t @param {string} branch @param {string} tone */
  branchTag(t, branch, tone) {
    return h_flex().flex_none().max_w(130).ml(8).h(16).px(5).gap(3).items_center().rounded(4).bg(/^#[0-9a-f]{6}$/i.test(tone) ? `${tone}1F` : t.hover)
      .text_size(ROW_LABEL_TEXT).text_color(tone)
      .child(this.worktreeMark(t, { color: tone, size: 10, tier: "inline" }))
      .child(div().min_w(0).truncate().child(branch));
  }

  // One child of a tree: its elements, and where its elbow meets it. reach: where a row's icon (or
  // chevron) starts, so its elbow ends ELBOW_GAP before it; null (a group header) keeps ELBOW_W.
  node(els, mid = ROW_MID, reach = null) {
    return { els, mid, reach };
  }

  // Indented under a parent: a line in the parent's colour runs down; each child branches off it
  // with a rounded elbow, and the line ends at the last child. Rows start right of the elbow.
  // isContinued: more children follow in another call, so the line runs past the last one.
  kids(nodes, { color, indent = TREE_STEP, guide = TREE_GUIDE, isContinued = false }) {
    const line = mixHex(color, theme().chrome, LINE_MIX);
    return v_flex().ml(indent).children(nodes.map((n, i) => v_flex().relative().children(n.els)
      .when(isContinued || i < nodes.length - 1, (e) => e.child(div().absolute().left(guide).top(4).bottom(0).w(LINE_W).bg(line)))
      .child(div().absolute().left(guide).top(0).w(n.reach === null ? ELBOW_W + LINE_W : n.reach - ELBOW_GAP - guide).h(n.mid)
        .border_l(LINE_W).border_b(LINE_W).border_color(line).rounded_bl(ELBOW_RADIUS))));
  }

  // A group header: chevron, a mark (space square, status, crown, machine), name, count. Quiet:
  // agents carry the weight. A space's right-click: New tab, New agent there and Close space; a
  // machine's: New agent there.
  // In a custom view, a section's header (section) takes a dragged agent into that section, and its
  // right-click has New agent… there.
  /** @param {any} t @param {any} g @param {{ mark: any, isMachine?: boolean, menuSpace?: string | null, menuMachine?: string, section?: DropSection | null }} options */
  header(t, g, { mark, isMachine = false, menuSpace = null, menuMachine = undefined, section = null }) {
    const hasMenu = Boolean(menuSpace) || menuMachine !== undefined;
    const place = section ? { viewId: section.viewId, sectionId: section.sectionId } : null;
    const isOpen = !this.folded.has(g.id);
    return this.dropTarget(h_flex().id(`gh-${g.id}`).relative().h(24).mt(6).mx(6).px(10).gap(7).flex_none().items_center().rounded(5), t,
      { key: `gh-${g.id}`, to: null, section, foldId: section ? g.id : null })
      .text_size(ROW_TEXT).text_color(isMachine ? t.muted : t.dim).when(isMachine, (e) => e.font_semibold())
      .when(!this.drag, (e) => e.cursor_pointer().hover((s) => s.bg(t.hover)))
      .on_click((_e, cx) => this.toggleFold(g.id, cx))
      .when(hasMenu, (e) => e.on_mouse_down("right", () => openOverlay({ mod: "gh44-agents", kind: "popup", ...getMenuBox({ rows: menuSpace ? 3 : 1, lines: menuSpace ? 1 : 0 }), props: { groupMenu: { space: menuSpace, machine: menuMachine ?? null } } })))
      .when(place !== null, (e) => e.on_mouse_down("right", () => this.openSectionMenu({ g, section: /** @type {DropSection} */ (section) })))
      .child(svg(icon(isOpen ? "chevron" : "chevron-right")).size(12).flex_none().text_color(t.unknown))
      .when(Boolean(mark), (e) => e.child(mark))
      .child(div().min_w(0).truncate().child(g.title))
      .child(div().flex_none().font_family(MONO_FONT).text_size(10.5).font_normal().text_color(t.unknown).child(String(g.count)));
  }

  // A section's or Unsorted's right-click (openPlaceMenu): its agents and its subsections' for Close
  // all; New section inside it, unless it's Unsorted or at the deepest level.
  /** @param {{ g: any, section: DropSection }} params */
  openSectionMenu({ g, section }) {
    const live = new Set(readModel({ isCollapsed: false }).list.map((a) => a.address));
    const sections = agentViews().find((v) => v.id === section.viewId)?.sections ?? [];
    openPlaceMenu({
      place: { viewId: section.viewId, sectionId: section.sectionId },
      agents: getGroupAgentAddresses({ groups: [g], live }),
      newSection: getNewSectionParent({ sections, sectionId: section.sectionId, isUnsorted: section.isUnsorted }),
    });
  }

  // The view header's right-click: Close all closes every agent the view shows; New section adds one
  // at the top level.
  /** @param {{ viewId: string, groups: any[] }} params */
  openViewPlaceMenu({ viewId, groups }) {
    const live = new Set(readModel({ isCollapsed: false }).list.map((a) => a.address));
    openPlaceMenu({ place: { viewId, sectionId: null }, agents: getGroupAgentAddresses({ groups, live }), newSection: { parentId: null } });
  }

  // A custom view's section (or Unsorted): with Omnia icons, a space's square in its colour with its
  // loudest live agent's mark, as a space's header; without them, a dot in its colour.
  /** @param {any} t @param {{ g: any, model: any, color: string }} params */
  sectionMark(t, { g, model, color }) {
    if (!isCrewOn()) return div().size(8).rounded(4).flex_none().bg(color);
    /** @type {(group: any) => any[]} */
    const agentsOf = (group) => [
      ...group.rows.map((/** @type {any} */ r) => (r.kind === "lead" ? model.list.find((/** @type {any} */ x) => x.address === r.lead.address) : r.agent)).filter(Boolean),
      ...(group.groups ?? []).flatMap(agentsOf),
    ];
    const spaceState = getSpaceStates({ agents: agentsOf(g).map((a) => ({ ...a, space: g.id })) }).get(g.id) ?? "none";
    return familyIcon(t, { kind: "space", tier: "row", color, spaceState });
  }

  spaceMark(t, space) {
    // With Omnia icons, the space's square in its colour with its loudest live agent's mark (crew.js).
    if (isCrewOn()) {
      const spaceState = getSpaceStates({ agents: agents() }).get(space);
      return familyIcon(t, { kind: "space", tier: "row", color: spaceFill(space, t), spaceState });
    }
    return div().size(8).rounded(2).flex_none().bg(spaceFill(space, t));
  }

  // A worktree's mark in its branch colour: ⑂, or with Omnia icons a pod docked off the branch.
  // tier: its Omnia icon's place (a chip's inline, a header's header); size: the ⑂ without them.
  /** @param {any} t @param {{ color: string, size: number, tier: import("./crew.js").CrewTier }} params */
  worktreeMark(t, { color, size, tier }) {
    if (isCrewOn()) return familyIcon(t, { kind: "worktree", tier, color });
    return svg(chromeIcon("branch")).size(size).flex_none().text_color(color);
  }

  // An agent's right-click menu: Rename, Pin (By status only) and Close.
  /** @param {string} address */
  openAgentMenu(address) {
    // (New agent, for a lead on this computer), Rename, (Pin), Close.
    const isLead = readModel({ isCollapsed: false }).leads.some((l) => l.address === address) && isLocal(address);
    const isCustom = getCustomViewId(currentLayout()) !== null;
    const box = getMenuBox({ rows: (isLead ? 1 : 0) + (isPinnable() ? 3 : 2) + (isCustom ? 1 : 0), lines: isLead ? 2 : 1 });
    openOverlay({ mod: "gh44-agents", kind: "popup", ...box, props: { agentMenu: { address } } });
  }

  // A row's box, in its group right of the guide line, sized like a Spaces row. hasChevron: a lead with
  // something under it, its icon one TREE_STEP in, after its chevron (a nested header's layout).
  rowBox(id, hasChevron = false) {
    return h_flex().id(id).relative().h(26).my(ROW_GAP / 2).flex_none().ml(12).pl(4 + (hasChevron ? TREE_STEP : 0)).pr(10).mr(6).gap(9).items_center().rounded(6);
  }

  // The Move to section picker for an agent, in a custom view: from the palette (centered, for the
  // focused agent) or an agent's right-click (at the pointer).
  /** @param {{ address: string | null, isCentered: boolean }} params */
  openSectionPicker({ address, isCentered }) {
    const viewId = getCustomViewId(currentLayout());
    const view = agentViews().find((v) => v.id === viewId);
    if (!view) {
      notify({ title: "Pick a custom view first", body: "Move to section works in a custom view: pick one from the view menu.", level: "info" });
      return;
    }
    if (!address) {
      notify({ title: "No agent is focused", body: "Focus an agent, then Move to section.", level: "info" });
      return;
    }
    const height = SECTION_PICKER_BOX.frame + (view.sections.length + 1) * SECTION_PICKER_BOX.row;
    openOverlay({ mod: "gh44-agents", kind: isCentered ? "dialog" : "popup", width: SECTION_PICKER_BOX.width, height, props: { sectionPicker: { address, viewId: view.id } } });
  }

  openRename(address) {
    openOverlay({ mod: "gh44-agents", kind: "popup", ...RENAME_BOX, props: { renameAgent: { address } } });
  }

  // The New agent box, always centered (a dialog): from ⌘⇧N (the focused space's repo picked) or a
  // space's, machine's or lead's menu (there).
  // One is open already: it takes the keyboard instead (isNewAgentOpen).
  // trigger: what opened it, for its repo hint (a lead's menu says so itself, through lead).
  // place: a custom view's section it lands in (a view's or section's menu).
  /** @param {{ space?: string | null, machine?: string | null, where?: string, lead?: string | null, trigger?: "focused" | "spaceMenu", place?: NewAgentPlace | null }} params */
  openNewAgent({ space = null, machine = null, where = "space", lead = null, trigger = "focused", place = null }) {
    if (isNewAgentOpen({ state: shared(SHARED_KEYS.newAgentOpen), now: Date.now() })) {
      setShared(SHARED_KEYS.newAgentFocus, Date.now());
      return;
    }
    openOverlay({ mod: "gh44-agents", kind: "dialog", ...NEW_AGENT_BOX, props: { newAgent: { space, machine, where, lead, trigger, place } } });
  }

  // A row: icon with its status badge, title (and its space when out of its group). Grey = the focused
  // tab, sky + check = picked. A lead's row looks like any row but for its crown.
  row(t, r, ctx) {
    if (ctx.closed) return this.closedRow(t, r, ctx);
    const { model } = ctx;
    const isLeadRow = r.kind === "lead";
    const lead = isLeadRow ? r.lead : null;
    const a = isLeadRow ? (model.list.find((x) => x.address === lead.address) ?? null) : r.agent;
    const address = isLeadRow ? lead.address : a.address;
    const space = isLeadRow ? lead.space : a.space;
    const spaceName = spaces().find((x) => x.id === space)?.name ?? a?.space_name ?? "";
    const name = isLeadRow ? lead.name : model.words(a);
    // A lead folds what is under it: its sub-agents and the agents it follows here. Folded, it says
    // how many it hides. Status shows only on the icon, never at the row's end.
    const foldKey = `fold:${address}`;
    const subs = isLeadRow ? model.tree(address) : [];
    const isFoldable = isLeadRow && (r.children.length > 0 || subs.length > 0);
    const isFolded = isFoldable && this.folded.has(foldKey);
    const isLoud = a?.status === "blocked" || a?.status === "done";
    const hidden = isLeadRow ? r.children : [];
    const hiddenCount = hidden.length + subs.length;
    const box = this.rowBox(`row-${address}`, isFoldable)
      .when(Boolean(a?.focused), (e) => e.bg(t.selected))
      .when(!this.drag, (e) => e.cursor_pointer().hover((s) => s.bg(t.hover)))
      .when(this.drag?.address === address, (e) => e.opacity(DRAGGED_OPACITY))
      .on_mouse_down("left", this.dragSource(address));
    const el = box
      .when(Boolean(a), (e) => e
        .on_click(() => run("pane.focus", { pane: a.pane }))
        .on_mouse_down("right", () => this.openAgentMenu(address)))
      .when(isFoldable, (e) => e.child(this.foldChevron(t, { address, foldKey, isFolded })))
      .child(this.agentBadge(t, a, { isLead: isLeadRow }))
      .child(h_flex().flex_1().min_w(0).items_center()
        // Loud only when it waits on me (needs you, done): bright and bold. Working and idle stay calm.
        .child(div().id(`title-${address}`).flex_initial().min_w(0).truncate().text_size(ROW_TEXT)
          .text_color(isLoud || a?.focused ? t.foreground : t.muted).when(isLoud, (e) => e.font_semibold())
          .child(name))
        .when(isFolded, (e) => e.child(div().flex_none().ml(6).font_family(MONO_FONT).text_size(10.5).text_color(t.unknown).child(String(hiddenCount))))
        .when(!isLeadRow && Boolean(r.lead), (e) => e.child(h_flex().flex_shrink(100).min_w(10).ml(6).gap(4).items_center().text_size(ROW_LABEL_TEXT).text_color(t.unknown)
          .child(svg(icon("crown")).size(10).flex_none().text_color(crownColor(t)))
          .child(div().min_w(0).truncate().child(r.lead?.name ?? "")))))
      // Its space's chip sits at the right when the row is out of its space's group.
      .when(r.isCross, (e) => e.child(this.spaceTag(t, space, spaceName, !isLoud && !a?.focused)))
      .when(this.settle?.address === address, (e) => e.child(this.settleMark(t, address)));
    return el;
  }

  // A lead row's chevron, where a nested header's sits, left of its icon: folds what is under it.
  /** @param {any} t @param {{ address: string, foldKey: string, isFolded: boolean }} params */
  foldChevron(t, { address, foldKey, isFolded }) {
    return div().id(`fold-${address}`).absolute().left(FOLD_CHEVRON_LEFT).top(5).size(16).flex().items_center().justify_center().rounded(4)
      .text_color(t.unknown).hover((s) => s.text_color(t.foreground)).tooltip(isFolded ? "Show its agents" : "Fold its agents")
      .on_mouse_down("left", stop)
      .on_click((_e, cx) => { cx.stop_propagation(); this.toggleFold(foldKey, cx); })
      .child(svg(icon(isFolded ? "chevron-right" : "chevron")).size(12));
  }

  // A row with its sub-agents under it; under a lead (By space, By machine), its agents too. A lead's
  // row and everything under it is one drop target.
  // In a custom view, a lead takes no drops (it shows flat); a section's rows are its slots.
  rowTree(t, r, ctx) {
    const section = /** @type {DropSection | null} */ (ctx.section ?? null);
    if (section) {
      const address = r.kind === "lead" ? r.lead.address : r.agent.address;
      const index = section.rows.findIndex((x) => x.address === address);
      return [this.slotTarget(v_flex().id(`sr-${address}`).relative().flex_none().children(this.rowTreeEls(t, r, ctx)), t, { section, index, address })];
    }
    if (r.kind !== "lead" || ctx.isCustom) return this.rowTreeEls(t, r, ctx);
    const address = r.lead.address;
    return [this.dropTarget(v_flex().id(`lr-${address}`).relative().flex_none().children(this.rowTreeEls(t, r, ctx)), t,
      { key: `lr-${address}`, to: address, foldId: `fold:${address}`, inset: { top: -1, bottom: -1, x: 8 } })];
  }

  rowTreeEls(t, r, ctx) {
    const isFolded = r.kind === "lead" && this.folded.has(`fold:${r.lead.address}`);
    const color = spaceFill(r.kind === "lead" ? r.lead.space : r.agent.space, t);
    // Where the row's icon starts: a lead with a chevron has it one step in, so what is under it goes one more.
    const hasChevron = this.hasFoldChevron(r, ctx);
    const inset = ROW_INSET + (hasChevron ? TREE_STEP : 0);
    const built = [this.row(t, r, ctx), ...(isFolded ? [] : this.subRows(t, r.kind === "lead" ? r.lead.address : r.agent.address, ctx, { color, inset }))];
    if (r.kind === "lead" && r.children.length && !isFolded) {
      built.push(this.kids(r.children.map((c) => this.node(this.rowTree(t, c, ctx), ROW_MID, ROW_INSET)), { color, indent: TREE_STEP + (hasChevron ? TREE_STEP : 0) }));
    }
    return built;
  }

  // A group's rows: plain rows' icons in one column, a lead with a chevron laid out as a nested header.
  groupRows(t, rows, ctx) {
    return rows.map((r) => this.node(this.rowTree(t, r, ctx), ROW_MID, ROW_INSET));
  }

  // A lead row shows its fold chevron when something is under it (row and closedRow's isFoldable).
  /** @param {any} r @param {any} ctx */
  hasFoldChevron(r, ctx) {
    return r.kind === "lead" && (r.children.length > 0 || (!ctx.closed && ctx.model.tree(r.lead.address).length > 0));
  }

  // The sub-agents an agent or a lead started (readModel leaves them out of the list for this).
  // A sub-agent on its own branch (a worktree) shows it; one on its lead's branch shows none. The
  // other branches under one lead take colours in order, so siblings never share one.
  // color: its parent's, for the tree lines; inset: where its parent's icon (or a header's chevron) starts.
  /** @param {any} t @param {string} address @param {any} ctx @param {{ color: string, inset?: number }} lines */
  subRows(t, address, ctx, { color, inset = ROW_INSET }) {
    const branchOf = (/** @type {string} */ terminal) => panes().find((p) => p.terminal === terminal)?.branch ?? null;
    const own = branchOf(address);
    const tree = ctx.model.tree(address).map((s) => ({ s, branch: branchOf(s.t.address) }));
    const others = [...new Set(tree.map((x) => x.branch).filter((b) => b && b !== own))];
    return tree.map(({ s, branch }) => this.subRow(t, {
      s, shown: ctx.shown, model: ctx.model, isCustom: Boolean(ctx.isCustom), color, inset,
      worktree: branch && branch !== own ? { branch, tone: t[BRANCH_TONES[others.indexOf(branch) % BRANCH_TONES.length]] ?? t.dim } : null,
    }));
  }

  // By lead: the lead is the group header. A click opens its terminal; its chevron folds it.
  leadHeader(t, g, ctx) {
    if (ctx.closed) return this.closedLeadHeader(t, g, ctx);
    const lead = g.lead;
    const a = ctx.model.list.find((x) => x.address === lead.address) ?? null;
    const isOpen = !this.folded.has(g.id);
    const spaceName = spaces().find((x) => x.id === lead.space)?.name ?? "";
    return h_flex().id(`lh-${lead.address}`).relative().h(28).mt(6).mx(6).px(10).gap(7).flex_none().items_center().rounded(5)
      .on_mouse_down("left", this.dragSource(lead.address))
      .when(this.drag?.address === lead.address, (e) => e.opacity(DRAGGED_OPACITY))
      .text_size(ROW_TEXT).text_color(a?.focused ? t.foreground : t.muted).when(Boolean(a?.focused), (e) => e.bg(t.selected))
      .when(!this.drag, (e) => e.cursor_pointer().hover((s) => s.bg(t.hover)))
      .when(Boolean(a), (e) => e.on_click(() => run("pane.focus", { pane: a.pane }))
        .on_mouse_down("right", () => this.openAgentMenu(lead.address)))
      .child(div().id(`lh-fold-${lead.address}`).flex_none().rounded(4).text_color(t.unknown).hover((s) => s.text_color(t.foreground))
        .on_mouse_down("left", stop)
        .on_click((_e, cx) => { cx.stop_propagation(); this.toggleFold(g.id, cx); })
        .child(svg(icon(isOpen ? "chevron" : "chevron-right")).size(12)))
      .child(this.agentBadge(t, a, { isLead: true }))
      // With Omnia icons the name shrinks first, so the space tag stays whole in a narrow sidebar.
      .child(div().id(`lh-name-${lead.address}`).when(isCrewOn(), (e) => e.flex_initial().min_w(0)).when(!isCrewOn(), (e) => e.flex_none()).max_w(140).truncate()
        .child(lead.name))
      .child(div().flex_none().font_family(MONO_FONT).text_size(10.5).text_color(t.unknown).child(String(g.count)))
      .child(div().flex_1())
      .child(this.spaceTag(t, lead.space, spaceName))
      .when(this.settle?.address === lead.address, (e) => e.child(this.settleMark(t, lead.address)));
  }

  // A top-level group in one block, so the list can scroll to it and a lead's whole group (its
  // header and everything under it) is one drop target.
  groupBlock(t, g, ctx) {
    const el = v_flex().id(`grp-${g.id}`).relative().flex_none()
      .on_size_change((size) => { this.groupHeights.set(g.id, size.height / zoom()); })
      .children(this.groupTree(t, g, ctx));
    if (g.kind !== "lead") return el;
    return this.dropTarget(el, t, { key: `lg-${g.lead.address}`, to: g.lead.address, foldId: g.id, inset: { top: 3, bottom: -2, x: 3 } });
  }

  // A group and what is under it, as the view draws it.
  groupTree(t, g, ctx) {
    const isOpen = !this.folded.has(g.id);
    const color = g.space ? spaceFill(g.space, t) : t.unknown;
    const rows = () => this.groupRows(t, g.rows, ctx);
    switch (g.kind) {
      case "lead": {
        const head = this.leadHeader(t, g, ctx);
        if (!isOpen) return [head];
        const sub = this.subRows(t, g.lead.address, ctx, { color });
        // A lead started as one, with nobody under it yet: say so, and that a drag adds one.
        const empty = g.rows.length || sub.length || ctx.closed ? [] : [div().pl(TREE_STEP + ROW_INSET + 2).pt(2).pb(4).text_size(11).text_color(t.unknown).child("No agents yet · drag one here")];
        return [head, ...sub, ...empty,
          ...(g.rows.length ? [this.kids(rows(), { color })] : [])];
      }
      case "machine": {
        const kind = g.machine ? "remote" : "machine";
        // A remote's link light pulses while it answers: it lists agents only then.
        const mark = isCrewOn() ? familyIcon(t, { kind, tier: "row", isActive: g.groups.length > 0 }) : svg(icon(g.machine ? "server" : "laptop")).size(12).flex_none();
        return [this.header(t, g, { mark, isMachine: true, menuMachine: g.machine ?? "" }), ...(isOpen ? [this.kids(g.groups.map((/** @type {any} */ inner) => this.node(this.groupTree(t, inner, ctx), HEADER_MID, ROW_INSET)), { color: t.unknown })] : [])];
      }
      case "space": {
        // A worktree nests under its main space, on that space's guide, with a branch in its own colour.
        const mark = g.isWorktree ? this.worktreeMark(t, { color, size: 12, tier: "row" }) : this.spaceMark(t, g.space);
        const inner = () => [...rows(), ...g.groups.map((w) => this.node(this.groupTree(t, w, ctx), HEADER_MID, ROW_INSET))];
        return [this.header(t, g, { mark, menuSpace: g.space }), ...(isOpen ? [this.kids(inner(), { color })] : [])];
      }
      case "leads":
        return [this.header(t, g, { mark: isCrewOn() ? familyIcon(t, { kind: "leads", tier: "row" }) : svg(icon("crown")).size(12).flex_none().text_color(crownColor(t)) }), ...(isOpen ? [this.kids(rows(), { color })] : [])];
      case "status": {
        const mark = ctx.closed ? svg(icon("clock")).size(12).flex_none().text_color(t.unknown) : this.status(t, { status: g.status });
        return [this.header(t, g, { mark }), ...(isOpen ? [this.kids(rows(), { color })] : [])];
      }
      case "noLead":
        return [this.header(t, g, { mark: isCrewOn() ? familyIcon(t, { kind: "nolead", tier: "row" }) : svg(icon("agent")).size(12).flex_none().text_color(t.unknown)}), ...(isOpen ? [this.kids(rows(), { color })] : [])];
      case "pinned":
        return [this.header(t, g, { mark: null }), ...(isOpen ? [this.kids(rows(), { color })] : [])];
      case "section": {
        const fill = t[g.color] ?? t.unknown;
        const section = this.dropSections.get(g.id) ?? null;
        // Its own agents, then its subsections.
        const inner = () => [...this.groupRows(t, g.rows, { ...ctx, section }), ...g.groups.map((/** @type {any} */ sub) => this.node(this.groupTree(t, sub, ctx), HEADER_MID, ROW_INSET))];
        return [this.header(t, g, { mark: this.sectionMark(t, { g, model: ctx.model, color: fill }), section }), ...(isOpen ? [this.kids(inner(), { color: fill })] : [])];
      }
      case "unsorted":
        return [this.header(t, g, { mark: isCrewOn() ? this.sectionMark(t, { g, model: ctx.model, color: t.unknown }) : null, section: this.dropSections.get(g.id) ?? null }), ...(isOpen ? [this.kids(rows(), { color })] : [])];
      default: {
        /** @type {never} */
        const unknownKind = g.kind;
        return unknownKind;
      }
    }
  }

  // isCustom: in a custom view a lead takes no drops; its section slot (around it) does.
  // Its tree lines on the tree grid: one TREE_STEP per level, a rounded elbow in its parent's colour.
  /** @param {any} t @param {{ s: any, shown: string | undefined, model: any, worktree?: { branch: string, tone: string } | null, isCustom?: boolean, color: string, inset: number }} params */
  subRow(t, { s, shown, model, worktree = null, isCustom = false, color, inset }) {
    const line = mixHex(color, theme().chrome, LINE_MIX);
    const k = s.t;
    const st = kidStatus(k, model.listed);
    const on = k.address === shown;
    const isLead = model.leads.some((/** @type {any} */ l) => l.address === k.address);
    const el = h_flex()
      .id(`sub-${k.address}`)
      .ml(12)
      .pl(inset + ELBOW_GAP - 12)
      .pr(10)
      .mr(6)
      .rounded(6)
      .h(26)
      .my(ROW_GAP / 2)
      .flex_none()
      .items_center()
      .text_size(ROW_TEXT)
      .relative()
      .when(on, (el) => el.bg(t.selected))
      .when(!this.drag, (e) => e.hover((x) => x.bg(t.hover)))
      .when(this.drag?.address === k.address, (e) => e.opacity(DRAGGED_OPACITY))
      .when(this.settle?.address === k.address, (e) => e.child(this.settleMark(t, k.address)))
      .on_mouse_down("left", this.dragSource(k.address));
    return (isLead && !isCustom ? this.dropTarget(el, t, { key: `sub-${k.address}`, to: k.address, inset: { top: -1, bottom: -1, x: -2 } }) : el)
      .on_click(() => (model.listed.has(k.address) ? run("pane.focus", { terminal: k.address }) : run("terminal.peek", { terminal: k.address })))
      // A column per level: an ancestor's a full step (its line runs on, or nothing); the last one's holds
      // the elbow, then ELBOW_GAP to the icon.
      .children(s.lines.map((l, i) => div().relative().self_stretch().flex_none().w(i === s.lines.length - 1 ? TREE_STEP - ELBOW_GAP : TREE_STEP)
        .when(l === "│" || l === "├", (el) => el.child(div().absolute().left(0).top(-ROW_GAP / 2).bottom(-ROW_GAP / 2).w(LINE_W).bg(line)))
        .when(l === "└" || l === "├", (el) => el.child(div().absolute().left(0).top(-ROW_GAP / 2).w(TREE_STEP - 2 * ELBOW_GAP).h(ROW_MID - ROW_GAP / 2)
          .border_l(LINE_W).border_b(LINE_W).border_color(line).rounded_bl(ELBOW_RADIUS)))))
      .child(h_flex().mr(9).flex_none().justify_center().child(this.agentBadge(t, { program: k.program, status: st }, { isChild: true })))
      .child(div().flex_1().truncate().text_color(on ? t.foreground : t.muted).child(getDisplayName({ labels: k.labels, fallback: k.name || k.template || k.program?.name || k.address })))
      .when(Boolean(worktree), (el) => el.child(this.branchTag(t, worktree?.branch ?? "", worktree?.tone ?? t.dim)));
  }

  // ── Popups ──

  // The view menu, as the Omnia panel's menus: a titled list, a check on the current view; the
  // built-in views, then a Custom group with the custom views and "+ New view". ⌃1 to ⌃9 pick a
  // view while it is open.
  renderViewMenu(t) {
    const current = currentLayout();
    const choices = getViewChoices(agentViews());
    const pick = (id) => { setShared(AGENTS_LAYOUT_STORE, id); closeOverlay(props().overlay); };
    const handleNewView = () => { closeOverlay(props().overlay); request({ kind: "editView", viewId: null }); };
    const title = (/** @type {string} */ text) => div().px(8).pt(5).pb(3).text_size(11).font_medium().text_color(t.unknown).child(text);
    /** @param {{ id: string, label: string, mark: any, shortcut: number | null, onPick: () => void }} params */
    const item = ({ id, label, mark, shortcut, onPick }) => h_flex().id(id).h(VIEW_MENU_ROW).px(8).gap(8).items_center().rounded(5).text_color(t.foreground)
      .cursor_pointer().hover((s) => s.bg(t.hover))
      .on_click(onPick)
      .child(h_flex().w(14).flex_none().justify_center().when(Boolean(mark), (el) => el.child(mark)))
      .child(div().flex_1().truncate().child(label))
      .when(shortcut !== null, (el) => el.child(div().flex_none().font_family(MONO_FONT).text_size(11).text_color(t.unknown).child(`⌃${shortcut}`)));
    /** @param {ReturnType<typeof getViewChoices>[number]} c */
    const choiceItem = (c) => item({
      id: `view-${c.id}`, label: c.label, shortcut: c.shortcut, onPick: () => pick(c.id),
      mark: c.id === current ? svg(icon("tick")).size(13).text_color(t.accent) : null,
    });
    return v_flex().id("view-menu").track_focus(this.handle).w_full().p(4).bg(t.popover).text_size(12.5)
      .on_key_down((e, cx) => {
        const n = Number(e.key);
        const choice = choices.find((c) => c.shortcut === n);
        if (e.key === "escape") closeOverlay(props().overlay);
        else if (choice) pick(choice.id);
        cx.stop_propagation();
      })
      .child(title("Group agents"))
      .children(choices.filter((c) => !c.isCustom).map(choiceItem))
      .child(div().mx(7).my(4).h(1).bg(t.border))
      .child(title("Custom"))
      .children(choices.filter((c) => c.isCustom).map(choiceItem))
      .child(item({ id: "view-new", label: "New view", shortcut: null, onPick: handleNewView, mark: svg(icon("plus")).size(13).text_color(t.dim) }));
  }

  // A right-click menu's item: its icon, its label; isApart puts a line above it.
  /** @param {any} t @param {{ id: string, label: string, iconName: string, onPick: (cx: any) => void, isApart?: boolean, trail?: string | null }} item */
  menuItem(t, { id, label, iconName, onPick, isApart = false, trail = null }) {
    return v_flex()
      .when(isApart, (el) => el.child(div().mx(7).my(4).h(1).bg(t.border)))
      .child(h_flex().id(`menu-${id}`).h(28).px(8).gap(8).rounded(5).items_center()
        .text_color(t.foreground).cursor_pointer().hover((s) => s.bg(t.hover))
        .on_click((_e, cx) => { closeOverlay(props().overlay); onPick(cx); })
        .child(h_flex().w(14).flex_none().justify_center().child(svg(icon(iconName)).size(13).text_color(t.dim)))
        .child(div().flex_1().truncate().child(label))
        .when(Boolean(trail), (el) => el.child(div().flex_none().font_family(MONO_FONT).text_size(11).text_color(t.unknown).child(trail ?? ""))));
  }

  // Right-click on an agent: New agent (a lead: one under it), Rename, Pin (By status only) and Close.
  renderMenu(t) {
    const model = readModel({ isCollapsed: false });
    const a = model.list.find((x) => x.address === props().agentMenu.address);
    if (!a) return div().p(10).bg(t.popover).text_size(12).text_color(t.dim).child("That agent is gone.");
    const isLead = model.leads.some((l) => l.address === a.address) && isLocal(a.address);
    return v_flex().id("agent-menu").w_full().p(4).bg(t.popover).text_size(12.5)
      .when(isLead, (el) => el.child(this.menuItem(t, { id: "new-child", label: "New agent", iconName: "plus",
        onPick: () => this.openNewAgent({ space: a.space, lead: a.address }) })))
      .child(this.menuItem(t, { id: "rename", label: "Rename", iconName: "pen", isApart: isLead, onPick: () => this.openRename(a.address) }))
      .when(getCustomViewId(currentLayout()) !== null, (el) => el.child(this.menuItem(t, { id: "move-to-section", label: "Move to section", iconName: "view",
        onPick: () => this.openSectionPicker({ address: a.address, isCentered: false }) })))
      .when(isPinnable(), (el) => el.child(this.menuItem(t, { id: "pin", label: a.pinned ? "Unpin" : "Pin to the top", iconName: "pin",
        onPick: () => run("terminal.pin", { terminal: a.address, pinned: !a.pinned }) })))
      .child(this.menuItem(t, { id: "close", label: "Close", iconName: "x", isApart: true, onPick: () => closeAgent(a) }));
  }

  // Right-click on a closed row: Reopen (a lead: all, or only the lead), Copy session id, Remove
  // from list. The list copy does the work (request): this popup closes first.
  /** @param {any} t */
  renderClosedMenu(t) {
    const { address, session, count } = props().closedMenu;
    const isTeam = count > 1;
    return v_flex().id("closed-menu").w_full().p(4).bg(t.popover).text_size(12.5)
      .child(this.menuItem(t, { id: "reopen", label: isTeam ? `Reopen all ${count}` : "Reopen", iconName: "retry",
        onPick: () => request({ kind: "reopenClosed", address, scope: "all" }) }))
      .when(isTeam, (el) => el.child(this.menuItem(t, { id: "reopen-lead", label: "Reopen only the lead", iconName: "crown",
        onPick: () => request({ kind: "reopenClosed", address, scope: "one" }) })))
      .child(this.menuItem(t, { id: "copy-session", label: "Copy session id", iconName: "copy", isApart: true, trail: session.slice(0, SHORT_SESSION),
        onPick: (cx) => cx.write_to_clipboard(session) }))
      .child(this.menuItem(t, { id: "remove", label: "Remove from list", iconName: "x",
        onPick: () => request({ kind: "hideClosed", session }) }));
  }

  // Right-click on a space's or machine's header: New agent there; a space also Close space. On a
  // custom view's header or a section's (place): New agent… that lands there, New section and
  // Close all… (asks first, closeAll).
  /** @param {any} t */
  renderGroupMenu(t) {
    const { space, machine, place = null, agents: toClose = [], newSection = null } = props().groupMenu;
    if (place) {
      const items = getPlaceMenuItems({ sectionId: place.sectionId, agentCount: toClose.length, newSection });
      const firstApart = items.find((item) => item === "deleteSection" || item === "closeAll");
      /** @param {ReturnType<typeof getPlaceMenuItems>[number]} item */
      const itemOf = (item) => {
        const isApart = item === firstApart;
        switch (item) {
          case "newAgent": return this.menuItem(t, { id: "new", label: "New agent…", iconName: "plus", onPick: () => this.openNewAgent({ space: focused()?.space ?? null, place }) });
          case "newSection": return this.menuItem(t, { id: "new-section", label: "New section", iconName: "view",
            onPick: () => this.addSectionFromMenu({ viewId: place.viewId, parentId: newSection?.parentId ?? null }) });
          case "deleteSection": return this.menuItem(t, { id: "delete-section", label: "Delete section…", iconName: "x", isApart,
            onPick: () => openOverlay({ mod: "gh44-agents", kind: "dialog", ...VIEW_SHEET_BOX, props: { viewSheet: { viewId: place.viewId, focusSectionId: null, deleteSectionId: place.sectionId } } }) });
          case "closeAll": return this.menuItem(t, { id: "close-all", label: "Close all…", iconName: "x", isApart, trail: String(toClose.length),
            onPick: () => openOverlay({ mod: "gh44-agents", kind: "popup", ...CLOSE_ALL_BOX, props: { closeAll: { agents: toClose } } }) });
          default: {
            /** @type {never} */
            const unknownItem = item;
            return unknownItem;
          }
        }
      };
      return v_flex().id("group-menu").w_full().p(4).bg(t.popover).text_size(12.5).children(items.map(itemOf));
    }
    return v_flex().id("group-menu").w_full().p(4).bg(t.popover).text_size(12.5)
      .when(Boolean(space), (el) => el.child(this.menuItem(t, { id: "new-tab", label: "New tab", iconName: "plus",
        onPick: () => run("tab.new", { space }) })))
      .child(this.menuItem(t, { id: "new", label: "New agent", iconName: "plus",
        onPick: () => this.openNewAgent(space ? { space, trigger: "spaceMenu" } : { machine }) }))
      .when(Boolean(space), (el) => el.child(this.menuItem(t, { id: "close-space", label: "Close space", iconName: "x", isApart: true,
        onPick: () => run("space.close", { id: space }) })));
  }

  // New section from a view's or section's menu: the + button's new section (addSection), then the
  // Edit view sheet with its name field focused.
  /** @param {{ viewId: string, parentId: string | null }} params */
  addSectionFromMenu({ viewId, parentId }) {
    const sectionId = newViewPartId("s");
    saveAgentViews((views) => addSection({ views, viewId, sectionId, parentId }));
    openOverlay({ mod: "gh44-agents", kind: "dialog", ...VIEW_SHEET_BOX, props: { viewSheet: { viewId, focusSectionId: sectionId } } });
  }

  // Close all's question: how many agents close, Cancel and Close (↵ closes, Esc cancels). Each
  // closes like an agent menu's Close; one gone meanwhile is skipped.
  /** @param {any} t */
  renderCloseAll(t) {
    const { agents: toClose } = props().closeAll;
    const handleCancel = () => closeOverlay(props().overlay);
    const handleClose = () => {
      const byAddress = new Map(readModel({ isCollapsed: false }).list.map((a) => [a.address, a]));
      for (const address of toClose) {
        const a = byAddress.get(address);
        if (a) void closeAgent(a);
      }
      closeOverlay(props().overlay);
    };
    return v_flex().id("close-all").track_focus(this.handle).w_full().p(4).bg(t.popover).text_size(12.5)
      .on_key_down((e, cx) => {
        cx.stop_propagation();
        if (e.key === "escape") handleCancel();
        else if (e.key === "enter") handleClose();
      })
      .child(h_flex().h(MENU_ROW).px(8).items_center().text_color(t.foreground).child(div().min_w(0).truncate().child(getCloseAllPrompt({ agentCount: toClose.length }))))
      .child(h_flex().h(MENU_ROW).px(4).gap(6).items_center().justify_end()
        .child(div().id("close-all-cancel").h(24).px(9).flex().items_center().rounded(6).text_size(12).text_color(t.dim)
          .cursor_pointer().hover((s) => s.text_color(t.foreground)).on_click(handleCancel).child("Cancel"))
        .child(div().id("close-all-confirm").h(24).px(10).flex().items_center().rounded(6).text_size(12).font_medium()
          .bg(t.blocked).text_color(t.solid_foreground).cursor_pointer().hover((s) => s.opacity(0.88)).on_click(handleClose).child("Close")));
  }

  // ── The Move to section picker ──
  // ↑↓ move the highlight, ↵ picks (the agent goes last there), ⌥↑ / ⌥↓ move the agent within its
  // section, Esc closes. The moves go to the list via request().

  /** @param {import("gpui-kit").Context} cx */
  initSectionPicker(cx) {
    this.handle = cx.focus_handle();
    this.handle.focus();
    /** @type {number | null} The highlighted choice; null: the current one. */
    this.pickIndex = null;
  }

  /** @param {any} t */
  renderSectionPicker(t) {
    const { address, viewId } = props().sectionPicker;
    const view = agentViews().find((v) => v.id === viewId);
    const model = readModel({ isCollapsed: false });
    if (!view) return div().p(10).bg(t.popover).text_size(12).text_color(t.dim).child("That view is gone.");
    const choices = getSectionChoices({ view, labels: model.labelsOf.get(address) });
    const picked = Math.min(this.pickIndex ?? choices.findIndex((c) => c.isCurrent), choices.length - 1);
    /** @param {string | null} sectionId */
    const pick = (sectionId) => { request({ kind: "moveToSection", agent: address, sectionId }); closeOverlay(props().overlay); };
    return v_flex().id("section-picker").track_focus(this.handle).w_full().p(4).bg(t.popover).text_size(12.5)
      .on_key_down((e, cx) => {
        cx.stop_propagation();
        const isArrow = e.key === "up" || e.key === "down";
        if (e.key === "escape") closeOverlay(props().overlay);
        else if (isArrow && e.modifiers.alt) request({ kind: "nudgeInSection", agent: address, step: e.key === "up" ? -1 : 1 });
        else if (isArrow) { this.pickIndex = getMenuStep({ index: picked, step: e.key === "up" ? -1 : 1, count: choices.length }); cx.notify(); }
        else if (e.key === "enter") pick(choices[picked]?.sectionId ?? null);
      })
      .child(div().px(8).pt(5).pb(3).text_size(11).font_medium().text_color(t.unknown).truncate().child(`Move ${this.nameOf(model, address)} to`))
      .children(choices.map((c, i) => h_flex().id(`pick-section-${c.sectionId ?? "unsorted"}`).h(SECTION_PICKER_BOX.row).px(8).gap(8).items_center().rounded(5)
        .text_color(t.foreground).cursor_pointer().when(i === picked, (el) => el.bg(t.hover)).hover((st) => st.bg(t.hover))
        .on_click(() => pick(c.sectionId))
        .child(h_flex().w(14).flex_none().justify_center().when(c.isCurrent, (el) => el.child(svg(icon("tick")).size(13).text_color(t.accent))))
        .when(c.depth > 0, (el) => el.child(div().w(c.depth * PICKER_SECTION_INDENT).flex_none()))
        .child(div().size(8).rounded(4).flex_none().when(Boolean(c.color), (el) => el.bg(t[c.color] ?? t.unknown)))
        .child(div().flex_1().min_w(0).truncate().when(c.sectionId === null, (el) => el.text_color(t.dim)).child(c.name))))
      .child(div().px(8).pt(4).pb(2).text_size(10).text_color(t.dim).child("↑↓ move · ↵ pick · ⌥↑↓ reorder · esc close"));
  }

  // The rename box: the machine name box's look, one name field.
  initRename({ address }) {
    const model = readModel({ isCollapsed: false });
    const a = model.list.find((x) => x.address === address);
    this.nameInput = InputState.new({ placeholder: a ? model.autoWords(a) : "Name" });
    this.nameInput.set_value(model.labelsOf.get(address)?.[AGENT_NAME_LABEL] ?? "");
    this.nameInput.on("change", (_e, cx) => cx.notify());
    this.nameInput.on("submit", () => this.handleRename());
    this.nameInput.focus();
  }

  // Empty name: its own title again.
  handleRename() {
    request({ kind: "rename", address: props().renameAgent.address, name: this.nameInput.value() });
    closeOverlay(props().overlay);
  }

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


  renderRename(t) {
    const { address } = props().renameAgent;
    return v_flex().id("rename-agent").size_full().p(14).gap(12).bg(t.popover).text_size(12.5)
      .child(this.boxHeader(t, { title: "Rename agent" }))
      .child(this.field(t, { label: "Agent name", hint: address, input: this.nameInput }))
      .child(div().flex_1())
      .child(this.boxFooter(t, { hint: "↵ save · empty: its own title", label: "Save", onSave: () => this.handleRename() }));
  }

  // ── The Edit view sheet ──
  // Every edit goes straight to shared(AGENT_VIEWS_STORE), so the list follows as you type; Done
  // or Esc closes. Label work (a deleted section's or view's agents) goes to the list via request().

  // deleteSectionId: opened from a section's Delete section…: the footer asks about it at once.
  /** @param {{ viewId: string, focusSectionId: string | null, deleteSectionId?: string | null }} params @param {import("gpui-kit").Context} cx */
  initViewSheet({ viewId, focusSectionId, deleteSectionId = null }, cx) {
    cx.bind_keys(VIEW_SHEET_KEYS);
    const view = agentViews().find((v) => v.id === viewId);
    /** The field with the keyboard: "view" (its name), a section's id, or null. @type {string | null} */
    this.sheetFocus = null;
    /** The section whose colors show. @type {string | null} */
    this.colorOpen = null;
    this.viewNameInput = this.sheetInput({ field: "view", placeholder: "View name", value: view?.name ?? "",
      onChange: (name) => saveAgentViews((views) => renameView({ views, viewId, name })) });
    /** @type {Map<string, import("gpui-base").InputState>} */
    this.sectionInputs = new Map((view?.sections ?? []).map((s) => [s.id, this.sectionInput({ sectionId: s.id, name: s.name })]));
    // Each section's color, add subsection and delete buttons, for Tab.
    /** @type {Map<string, SectionStops>} */
    this.sectionStops = new Map((view?.sections ?? []).map((s) => [s.id, this.newSectionStops(cx)]));
    this.sheetStops = { add: cx.focus_handle(), deleteView: cx.focus_handle(), done: cx.focus_handle(), cancelDelete: cx.focus_handle(), confirmDelete: cx.focus_handle() };
    // Delete view asks first: the footer turns into its question, Cancel focused.
    this.isConfirmingDelete = false;
    // So does deleting a section with subsections: the section that asks.
    /** @type {string | null} */
    this.deletingSectionId = null;
    // A grip's press, a drag once past DRAG_THRESHOLD: the section, where the pointer started (window
    // px) and how far it moved (px at zoom 1). Each row's height, for where it lands.
    /** @type {{ sectionId: string, startX: number, startY: number, dx: number, dy: number, isMoving: boolean } | null} */
    this.sectionDrag = null;
    /** @type {Map<string, number>} */
    this.sectionHeights = new Map();
    const focusInput = focusSectionId ? this.sectionInputs.get(focusSectionId) : null;
    if (focusInput) focusInput.focus();
    else this.viewNameInput.focus();
    if (deleteSectionId && view?.sections.some((s) => s.id === deleteSectionId)) {
      this.deletingSectionId = deleteSectionId;
      this.sheetStops.cancelDelete.focus();
    }
  }

  /** @param {import("gpui-kit").Context} cx @returns {SectionStops} */
  newSectionStops(cx) {
    return { color: cx.focus_handle(), addChild: cx.focus_handle(), remove: cx.focus_handle() };
  }

  /** @param {{ field: string, placeholder: string, value: string, onChange: (value: string) => void }} params */
  sheetInput({ field, placeholder, value, onChange }) {
    const input = InputState.new({ placeholder, value });
    input.on("change", (_e, cx) => { onChange(input.value()); cx.notify(); });
    input.on("focus", (_e, cx) => { this.sheetFocus = field; cx.notify(); });
    input.on("blur", (_e, cx) => { if (this.sheetFocus === field) this.sheetFocus = null; cx.notify(); });
    return input;
  }

  /** @param {{ sectionId: string, name: string }} params */
  sectionInput({ sectionId, name }) {
    const { viewId } = props().viewSheet;
    return this.sheetInput({ field: sectionId, placeholder: "Section name", value: name,
      onChange: (value) => saveAgentViews((views) => updateSection({ views, viewId, sectionId, change: { name: value } })) });
  }

  // A new section, last at the top level or (parentId) last in that section.
  /** @param {import("gpui-kit").Context} cx @param {string | null} [parentId] */
  handleAddSection(cx, parentId = null) {
    const { viewId } = props().viewSheet;
    const sectionId = newViewPartId("s");
    saveAgentViews((views) => addSection({ views, viewId, sectionId, parentId }));
    if (!this.sheetSections().some((s) => s.id === sectionId)) return;
    const input = this.sectionInput({ sectionId, name: "" });
    this.sectionInputs.set(sectionId, input);
    this.sectionStops.set(sectionId, this.newSectionStops(cx));
    input.focus();
  }

  // The sheet's view's sections, as saved now.
  sheetSections() {
    const { viewId } = props().viewSheet;
    return agentViews().find((v) => v.id === viewId)?.sections ?? [];
  }

  // A section without subsections goes at once; one with them asks first (the footer's question).
  /** @param {string} sectionId */
  handleDeleteSection(sectionId) {
    if (getSectionSubtreeIds({ sections: this.sheetSections(), sectionId }).length === 1) {
      this.deleteSectionNow(sectionId);
      return;
    }
    this.isConfirmingDelete = false;
    this.deletingSectionId = sectionId;
    this.sheetStops.cancelDelete.focus();
  }

  // The section and its subsections go; their agents go to Unsorted: the list takes their section and rank labels off.
  /** @param {string} sectionId */
  deleteSectionNow(sectionId) {
    const { viewId } = props().viewSheet;
    const sectionIds = getSectionSubtreeIds({ sections: this.sheetSections(), sectionId });
    const wasFocused = this.sectionStops.get(sectionId)?.remove.is_focused() || this.deletingSectionId === sectionId;
    saveAgentViews((views) => deleteSection({ views, viewId, sectionId }));
    request({ kind: "clearSectionLabels", viewId, sectionIds });
    for (const id of sectionIds) {
      this.sectionInputs.get(id)?.release();
      this.sectionInputs.delete(id);
      this.sectionStops.delete(id);
    }
    this.deletingSectionId = null;
    if (wasFocused) this.sheetStops.add.focus();
  }

  // The section with the keyboard: its name, its color, add subsection or delete button.
  focusedSectionId() {
    if (this.sheetFocus && this.sectionInputs.has(this.sheetFocus)) return this.sheetFocus;
    return [...this.sectionStops].find(([, h]) => h.color.is_focused() || h.addChild.is_focused() || h.remove.is_focused())?.[0] ?? null;
  }

  // Delete view's first press: ask, with Cancel focused so ↵ never deletes by accident.
  handleDeleteView() {
    this.isConfirmingDelete = true;
    this.sheetStops.cancelDelete.focus();
  }

  handleCancelDelete() {
    const sectionId = this.deletingSectionId;
    this.isConfirmingDelete = false;
    this.deletingSectionId = null;
    const stops = sectionId ? this.sectionStops.get(sectionId) : null;
    (stops ? stops.remove : this.sheetStops.deleteView).focus();
  }

  // How many subsections and live agents a section's delete takes with it, for its question.
  /** @param {string} sectionId */
  sectionDeleteCounts(sectionId) {
    const { viewId } = props().viewSheet;
    const sectionIds = getSectionSubtreeIds({ sections: this.sheetSections(), sectionId });
    const live = terminals().filter((k) => (k.state ?? "live") === "live");
    return { subsectionCount: sectionIds.length - 1, agentCount: getClearSectionLabels({ terminals: toLabeledTerminals(live), viewId, sectionIds }).length };
  }

  // The view, its agents' labels, and the list falls back to By status.
  handleConfirmDelete() {
    removeView(props().viewSheet.viewId);
    closeOverlay(props().overlay);
  }

  // How many live agents the view places, for the delete question.
  /** @param {string} viewId */
  viewAgentCount(viewId) {
    const live = terminals().filter((k) => (k.state ?? "live") === "live");
    return getClearSectionLabels({ terminals: toLabeledTerminals(live), viewId, sectionIds: null }).length;
  }

  // ⌥↑ / ⌥↓: the focused section one place up or down among its siblings.
  /** @param {number} step */
  handleMoveSection(step) {
    const { viewId } = props().viewSheet;
    const sections = this.sheetSections();
    const section = sections.find((s) => s.id === this.focusedSectionId());
    if (!section) return;
    const index = sections.filter((s) => s.parentId === section.parentId).indexOf(section);
    saveAgentViews((views) => moveSection({ views, viewId, sectionId: section.id, to: index + step }));
  }

  // ⌘] / ⌘[: the focused section into the sibling above it, or out a level.
  /** @param {-1 | 1} step */
  handleIndentSection(step) {
    const { viewId } = props().viewSheet;
    const sectionId = this.focusedSectionId();
    if (!sectionId) return;
    saveAgentViews((views) => indentSection({ views, viewId, sectionId, step }));
    // At the deepest level its add subsection button goes: the keyboard moves to its delete.
    const stops = this.sectionStops.get(sectionId);
    if (stops?.addChild.is_focused() && !canAddSubsection({ sections: this.sheetSections(), sectionId })) stops.remove.focus();
  }

  // The sheet's Tab order: the view name, each section's color, name, add subsection and delete
  // (as the outline shows them), Add section, Done, Delete view (last, so ↵ right after Add
  // section never lands on it).
  /** @param {{ sections: import("./views.js").AgentSection[], isBack: boolean }} params */
  moveSheetFocus({ sections, isBack }) {
    /** @param {import("gpui-kit").FocusHandle} h */
    const of = (h) => ({ focus: () => h.focus(), isFocused: () => h.is_focused() });
    /** @param {string} field @param {import("gpui-base").InputState} input */
    const ofInput = (field, input) => ({ focus: () => input.focus(), isFocused: () => this.sheetFocus === field });
    if (this.isConfirmingDelete || this.deletingSectionId) {
      const confirm = [of(this.sheetStops.cancelDelete), of(this.sheetStops.confirmDelete)];
      const next = getTabStep({ index: confirm.findIndex((x) => x.isFocused()), isBack, count: confirm.length });
      confirm[next]?.focus();
      return;
    }
    const stops = [
      ofInput("view", this.viewNameInput),
      ...getSectionOutline(sections).flatMap(({ section: s }) => {
        const input = this.sectionInputs.get(s.id);
        const stops = this.sectionStops.get(s.id);
        const canAdd = canAddSubsection({ sections, sectionId: s.id });
        return [...(stops ? [of(stops.color)] : []), ...(input ? [ofInput(s.id, input)] : []),
          ...(stops && canAdd ? [of(stops.addChild)] : []), ...(stops ? [of(stops.remove)] : [])];
      }),
      of(this.sheetStops.add), of(this.sheetStops.done), of(this.sheetStops.deleteView),
    ];
    const next = getTabStep({ index: stops.findIndex((x) => x.isFocused()), isBack, count: stops.length });
    stops[next]?.focus();
  }

  // A button in the sheet's Tab order: ↵ or Space presses it.
  /** @param {any} t @param {{ id: string, handle: import("gpui-kit").FocusHandle, onPress: (cx: import("gpui-kit").Context) => void }} params */
  sheetButton(t, { id, handle, onPress }) {
    return this.sheetStop(div().id(id).h(24).px(9).flex().items_center().gap(6).rounded(6).text_size(12).cursor_pointer(), t, { handle, onPress })
      .on_click((_e, cx) => { onPress(cx); cx.notify(); });
  }

  // An element in the sheet's Tab order: a ring while focused; ↵ or Space presses it.
  /**
   * @template T
   * @param {T} el @param {any} t @param {{ handle: import("gpui-kit").FocusHandle, onPress: (cx: import("gpui-kit").Context) => void }} params
   * @returns {T}
   */
  sheetStop(el, t, { handle, onPress }) {
    return /** @type {any} */ (el).track_focus(handle).border(1).border_color(handle.is_focused() ? t.accent : NO_RING)
      .on_key_down((/** @type {import("gpui-kit").KeyEvent} */ e, /** @type {import("gpui-kit").Context} */ cx) => {
        if (e.key !== "enter" && e.key !== "space") return;
        cx.stop_propagation();
        onPress(cx);
        cx.notify();
      });
  }

  // Where the dragged section would land (its outline slot, depth and new parent), or null when no
  // drag moves it or there's no room there.
  /** @param {import("./views.js").SectionLine[]} outline */
  sectionDrop(outline) {
    const drag = this.sectionDrag;
    const from = drag ? outline.findIndex((l) => l.section.id === drag.sectionId) : -1;
    if (!drag?.isMoving || from < 0) return null;
    const heights = outline.map((l) => this.sectionHeights.get(l.section.id) ?? 0);
    return getSectionTreeDrop({ outline, heights, gap: SECTION_ROW_GAP, from, dy: drag.dy, dx: drag.dx, indent: SHEET_SECTION_INDENT });
  }

  // A grip drag's pointer moves: a drag once past DRAG_THRESHOLD; the button up elsewhere ends it.
  /** @param {any} e @param {import("gpui-kit").Context} cx */
  handleSectionDragMove(e, cx) {
    const drag = this.sectionDrag;
    if (!drag) return;
    if (e.pressed_button !== "left") { this.sectionDrag = null; cx.notify(); return; }
    const z = zoom();
    drag.dx = (e.position.x - drag.startX) / z;
    drag.dy = (e.position.y - drag.startY) / z;
    if (!drag.isMoving && Math.abs(drag.dy) < DRAG_THRESHOLD && Math.abs(drag.dx) < DRAG_THRESHOLD) return;
    drag.isMoving = true;
    cx.notify();
  }

  // The grip let go: the section (with its subsections) moves where its drop line showed.
  /** @param {{ outline: import("./views.js").SectionLine[], cx: import("gpui-kit").Context }} params */
  handleSectionDrop({ outline, cx }) {
    if (!this.sectionDrag) return;
    const drop = this.sectionDrop(outline);
    const { sectionId } = this.sectionDrag;
    this.sectionDrag = null;
    const { viewId } = props().viewSheet;
    if (drop?.isMoved) saveAgentViews((views) => nestSection({ views, viewId, sectionId, parentId: drop.parentId, to: drop.to }));
    cx.notify();
  }

  // A section's row, indented by its depth: its grip (drag it to move the section with its
  // subsections; sideways to nest it), its color (a click or ↵ shows the colors to pick; ← / →
  // step through them), its name, add subsection (while there's room for one), delete. drop: the
  // drag's landing, for the drop line above or below it at its depth. dragged: the rows that move.
  /**
   * @param {any} t
   * @param {{ line: import("./views.js").SectionLine, index: number, count: number, drop: { slot: number, depth: number, isMoved: boolean } | null, dragged: Set<string>, sections: import("./views.js").AgentSection[] }} params
   */
  sectionRow(t, { line: { section, depth }, index, count, drop, dragged, sections }) {
    const input = this.sectionInputs.get(section.id);
    const isFocused = this.sheetFocus === section.id;
    const isColorOpen = this.colorOpen === section.id;
    const isGrabbed = this.sectionDrag?.isMoving && this.sectionDrag.sectionId === section.id;
    const isDragged = dragged.has(section.id);
    const isMoved = Boolean(drop?.isMoved);
    const canAdd = canAddSubsection({ sections, sectionId: section.id });
    const { viewId } = props().viewSheet;
    const stops = this.sectionStops.get(section.id);
    /** @param {string} color */
    const recolor = (color) => saveAgentViews((views) => updateSection({ views, viewId, sectionId: section.id, change: { color } }));
    const toggleColors = () => { this.colorOpen = isColorOpen ? null : section.id; };
    /** @param {any} el */
    const colorStop = (el) => (stops ? this.sheetStop(el, t, { handle: stops.color, onPress: toggleColors })
      .on_key_down((/** @type {import("gpui-kit").KeyEvent} */ e, /** @type {import("gpui-kit").Context} */ cx) => {
        if (e.key !== "left" && e.key !== "right") return;
        cx.stop_propagation();
        recolor(getSectionColorStep({ color: section.color, step: e.key === "left" ? -1 : 1 }));
        cx.notify();
      }) : el);
    /** @param {any} el */
    const removeStop = (el) => (stops ? this.sheetStop(el, t, { handle: stops.remove, onPress: () => this.handleDeleteSection(section.id) }) : el);
    /** @param {any} el */
    const addChildStop = (el) => (stops ? this.sheetStop(el, t, { handle: stops.addChild, onPress: (cx) => this.handleAddSection(cx, section.id) }) : el);
    // The drop line starts at the depth the section would land at (the row's box isn't indented, its row is).
    const lineLeft = (drop?.depth ?? depth) * SHEET_SECTION_INDENT;
    const line = (/** @type {"top" | "bottom"} */ edge) => div().absolute().left(lineLeft).right(0).h(2).rounded(1).bg(t.accent)
      .when(edge === "top", (el) => el.top(-SECTION_ROW_GAP / 2 - 1))
      .when(edge === "bottom", (el) => el.bottom(-SECTION_ROW_GAP / 2 - 1));
    const row = h_flex().id(`sheet-section-${section.id}`).h(28).gap(6).items_center()
      .child(div().id(`sheet-grip-${section.id}`).w(12).h_full().flex_none().flex().items_center().justify_center()
        .text_size(12).text_color(isGrabbed ? t.accent : t.unknown).cursor_grab().tooltip("Drag to move · sideways to nest")
        .on_mouse_down("left", (e, cx) => {
          this.sectionDrag = { sectionId: section.id, startX: e.position.x, startY: e.position.y, dx: 0, dy: 0, isMoving: false };
          cx.stop_propagation();
        })
        .child("⠿"))
      .child(colorStop(div().id(`sheet-color-${section.id}`).size(18).flex_none().flex().items_center().justify_center().rounded(5)
        .cursor_pointer().hover((st) => st.bg(t.hover)).tooltip("Color · ← → to change")
        .on_click((_e, cx) => { toggleColors(); cx.notify(); })
        .child(div().size(10).rounded(5).bg(t[section.color] ?? t.unknown))))
      .child(h_flex().flex_1().min_w(0).h(26).px(8).items_center().rounded(6).border(1).border_color(isFocused ? t.accent : t.border).bg(t.background)
        .on_mouse_down("left", stop)
        .when(Boolean(input), (el) => el.child(Input.new(input).flex_1().text_size(12.5).text_color(t.foreground))))
      .when(canAdd, (el) => el.child(addChildStop(div().id(`sheet-add-child-${section.id}`).role("button").accessibility_label("Add subsection").tooltip("Add subsection")
        .size(22).flex_none().flex().items_center().justify_center().rounded(5).text_color(t.dim).cursor_pointer()
        .hover((st) => st.bg(t.hover).text_color(t.foreground))
        .on_click((_e, cx) => { this.handleAddSection(cx, section.id); cx.notify(); })
        .child(svg(icon("plus")).size(13)))))
      // Room for the missing add subsection button, so the delete buttons line up.
      .when(!canAdd, (el) => el.child(div().size(22).flex_none()))
      .child(removeStop(div().id(`sheet-delete-${section.id}`).role("button").accessibility_label("Delete section").tooltip("Delete section")
        .size(22).flex_none().flex().items_center().justify_center().rounded(5).text_color(t.dim).cursor_pointer()
        .hover((st) => st.bg(t.hover).text_color(t.foreground))
        .on_click((_e, cx) => { this.handleDeleteSection(section.id); cx.notify(); })
        .child(svg(icon("x")).size(13))));
    const colors = () => h_flex().pl(18 + depth * SHEET_SECTION_INDENT).gap(6).items_center()
      .children(SECTION_COLORS.map((color) => div().id(`sheet-pick-${section.id}-${color}`).size(18).flex().items_center().justify_center().rounded(5)
        .border(1).border_color(color === section.color ? t.accent : NO_RING).cursor_pointer().hover((st) => st.bg(t.hover))
        .on_click((_e, cx) => {
          recolor(color);
          this.colorOpen = null;
          cx.notify();
        })
        .child(div().size(10).rounded(5).bg(t[color]))));
    return v_flex().id(`sheet-row-${section.id}`).relative().gap(4)
      .on_size_change((size) => { this.sectionHeights.set(section.id, size.height / zoom()); })
      .when(isDragged, (el) => el.opacity(DRAGGED_OPACITY))
      .child(row.pl(depth * SHEET_SECTION_INDENT))
      .when(isColorOpen, (el) => el.child(colors()))
      .when(isMoved && drop.slot === index, (el) => el.child(line("top")))
      .when(isMoved && drop.slot === count && index === count - 1, (el) => el.child(line("bottom")));
  }

  /** @param {any} t */
  renderViewSheet(t) {
    const { viewId } = props().viewSheet;
    const view = agentViews().find((v) => v.id === viewId);
    if (!view) return div();
    /** @param {boolean} isBack @param {import("gpui-kit").Context} cx */
    const handleTab = (isBack, cx) => { this.moveSheetFocus({ sections: view.sections, isBack }); cx.notify(); };
    /** @param {number} step @param {import("gpui-kit").Context} cx */
    const handleMove = (step, cx) => { this.handleMoveSection(step); cx.notify(); };
    /** @param {-1 | 1} step @param {import("gpui-kit").Context} cx */
    const handleIndent = (step, cx) => { this.handleIndentSection(step); cx.notify(); };
    const outline = getSectionOutline(view.sections);
    const drop = this.sectionDrop(outline);
    const drag = this.sectionDrag;
    const dragged = new Set(drag?.isMoving ? getSectionSubtreeIds({ sections: view.sections, sectionId: drag.sectionId }) : []);
    return v_flex().id("view-sheet").w_full().p(16).gap(12).bg(t.popover).text_size(12.5)
      .key_context(VIEW_SHEET_CONTEXT)
      .on_window_mouse_move((e, cx) => this.handleSectionDragMove(e, cx))
      .on_window_mouse_up("left", (_e, cx) => this.handleSectionDrop({ outline, cx }))
      // Esc during a drag drops it where it started, during the delete question cancels it; otherwise it closes the sheet.
      .on_key_down((e, cx) => {
        if (e.key !== "escape") return;
        if (this.sectionDrag) this.sectionDrag = null;
        else if (this.isConfirmingDelete || this.deletingSectionId) this.handleCancelDelete();
        else return;
        cx.stop_propagation();
        cx.notify();
      })
      .when(Boolean(this.sectionDrag?.isMoving), (el) => el.cursor_grabbing())
      .on_action("sheet-next", (_e, cx) => handleTab(false, cx))
      .on_action("sheet-prev", (_e, cx) => handleTab(true, cx))
      .on_action("sheet-up", (_e, cx) => handleMove(-1, cx))
      .on_action("sheet-down", (_e, cx) => handleMove(1, cx))
      .on_action("sheet-indent", (_e, cx) => handleIndent(1, cx))
      .on_action("sheet-outdent", (_e, cx) => handleIndent(-1, cx))
      .child(this.boxHeader(t, { title: "Edit view", mark: svg(icon("pen")).size(14).flex_none().text_color(t.dim) }))
      .child(this.field(t, { label: "View name", hint: "", input: this.viewNameInput, isFocused: this.sheetFocus === "view" }))
      .child(v_flex().gap(4)
        .child(h_flex().justify_between().text_size(10.5).text_color(t.dim).child("Sections").child("⌥↑↓ move · ⌘] ⌘[ nest"))
        .children(outline.map((line, index) => this.sectionRow(t, { line, index, count: outline.length, drop, dragged, sections: view.sections })))
        .child(this.sheetButton(t, { id: "sheet-add", handle: this.sheetStops.add, onPress: (cx) => this.handleAddSection(cx) })
          .self_start().text_color(t.dim).hover((st) => st.text_color(t.foreground))
          .child(svg(icon("plus")).size(13)).child("Add section")))
      .child(this.deletingSectionId ? this.deleteSectionQuestion(t, this.deletingSectionId)
        : this.isConfirmingDelete ? this.deleteViewQuestion(t, viewId) : h_flex().mt(2).gap(6).items_center()
        .child(this.sheetButton(t, { id: "sheet-delete-view", handle: this.sheetStops.deleteView, onPress: () => this.handleDeleteView() })
          .text_color(t.blocked).hover((st) => st.opacity(0.8)).child("Delete view"))
        .child(div().flex_1().min_w(0).truncate().text_size(10.5).text_color(t.dim).child("tab next field · esc close"))
        .child(this.sheetButton(t, { id: "sheet-done", handle: this.sheetStops.done, onPress: () => closeOverlay(props().overlay) })
          .font_medium().bg(t.solid).text_color(t.solid_foreground).hover((st) => st.opacity(0.88)).child("Done")));
  }

  // The sheet's footer while deleting a section with subsections asks: the question, Cancel and Delete.
  /** @param {any} t @param {string} sectionId */
  deleteSectionQuestion(t, sectionId) {
    // Its subsections went another way meanwhile: no more to ask.
    if (!this.sheetSections().some((s) => s.id === sectionId)) this.deletingSectionId = null;
    return h_flex().mt(2).gap(6).items_center()
      .child(div().flex_1().min_w(0).truncate().text_size(12).text_color(t.foreground).child(getDeleteSectionPrompt(this.sectionDeleteCounts(sectionId))))
      .child(this.sheetButton(t, { id: "sheet-cancel-delete", handle: this.sheetStops.cancelDelete, onPress: () => this.handleCancelDelete() })
        .text_color(t.dim).hover((st) => st.text_color(t.foreground)).child("Cancel"))
      .child(this.sheetButton(t, { id: "sheet-confirm-delete", handle: this.sheetStops.confirmDelete, onPress: () => this.deleteSectionNow(sectionId) })
        .font_medium().bg(t.blocked).text_color(t.solid_foreground).hover((st) => st.opacity(0.88)).child("Delete"));
  }

  // The sheet's footer while Delete view asks: the question, Cancel and Delete.
  /** @param {any} t @param {string} viewId */
  deleteViewQuestion(t, viewId) {
    return h_flex().mt(2).gap(6).items_center()
      .child(div().flex_1().min_w(0).truncate().text_size(12).text_color(t.foreground).child(getDeleteViewPrompt({ agentCount: this.viewAgentCount(viewId) })))
      .child(this.sheetButton(t, { id: "sheet-cancel-delete", handle: this.sheetStops.cancelDelete, onPress: () => this.handleCancelDelete() })
        .text_color(t.dim).hover((st) => st.text_color(t.foreground)).child("Cancel"))
      .child(this.sheetButton(t, { id: "sheet-confirm-delete", handle: this.sheetStops.confirmDelete, onPress: () => this.handleConfirmDelete() })
        .font_medium().bg(t.blocked).text_color(t.solid_foreground).hover((st) => st.opacity(0.88)).child("Delete"));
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

  // ── The list ──

  // The view button's box, from its mouse down: the view menu opens under it.
  openViewMenu() {
    const box = this.viewAnchor;
    const at = box ? { x: Math.max(0, box.left + box.width - VIEW_MENU_BOX.width), y: box.top + box.height + 4 } : "pointer";
    openOverlay({ mod: "gh44-agents", kind: "popup", ...getViewMenuBox({ customViews: agentViews().length }), at, props: { viewMenu: true } });
  }

  // The Edit view sheet for a custom view. viewId null starts a new view with one empty section,
  // picks it and opens the sheet on that section; closed still empty, it goes again (close()).
  /** @param {{ viewId: string | null }} params */
  openViewSheet({ viewId }) {
    if (viewId !== null) {
      openOverlay({ mod: "gh44-agents", kind: "dialog", ...VIEW_SHEET_BOX, props: { viewSheet: { viewId, focusSectionId: null } } });
      return;
    }
    const id = newViewPartId("v");
    const sectionId = newViewPartId("s");
    saveAgentViews((views) => addView({ views, viewId: id, sectionId }));
    setShared(AGENTS_LAYOUT_STORE, `${CUSTOM_LAYOUT_PREFIX}${id}`);
    openOverlay({ mod: "gh44-agents", kind: "dialog", ...VIEW_SHEET_BOX, props: { viewSheet: { viewId: id, focusSectionId: sectionId, isNew: true } } });
  }

  render() {
    const t = theme();
    const p = props() ?? {};
    if (p.renameAgent) return this.renderRename(t);
    if (p.viewSheet) return this.renderViewSheet(t);
    if (p.newAgent) return this.renderNewAgent(t);
    if (p.repoMenu) return this.renderRepoMenu(t);
    if (p.typeMenu) return this.renderTypeMenu(t);
    if (p.viewMenu) return this.renderViewMenu(t);
    if (p.sectionPicker) return this.renderSectionPicker(t);
    if (p.agentMenu) return this.renderMenu(t);
    if (p.groupMenu) return this.renderGroupMenu(t);
    if (p.closeAll) return this.renderCloseAll(t);
    if (p.closedMenu) return this.renderClosedMenu(t);
    const collapsed = narrow();
    const isFolded = !collapsed && isSectionFolded();
    const views = agentViews();
    const layoutId = getAgentsLayout({ saved: shared(AGENTS_LAYOUT_STORE), views });
    const model = readModel({ isCollapsed: collapsed });
    this.model = model;
    const shown = focused()?.agent;
    const now = Date.now();
    const listed = new Set(model.list.map((a) => a.address));
    // By status walks the stock priority order: most recently changed first.
    const byRecent = layoutId === "status" ? [...model.list].sort((x, y) => this.since(y) - this.since(x) || y.seq - x.seq) : model.list;
    const machines = [null, ...new Set(spaces().map((s) => s.machine).filter(Boolean))].map((m) => ({ id: m, name: machineName(m) }));
    // A custom view places each agent by its labels.
    const grouped = getCustomViewId(layoutId) === null ? byRecent : byRecent.map((a) => ({ ...a, labels: model.labelsOf.get(a.address) }));
    const { groups, order } = groupAgents({
      agents: grouped, layout: layoutId, leads: model.leads, machines, views, spaces: groupSpaces(),
    });
    this.order = order;
    const byAddress = new Map(model.list.map((a) => [a.address, a]));
    const viewId = getCustomViewId(layoutId);
    // A custom view's sections (subsections too) and Unsorted as drop targets, by group id.
    /** @param {any[]} gs @returns {any[]} */
    const withSubsections = (gs) => gs.flatMap((g) => [g, ...withSubsections(g.groups)]);
    /** @type {Map<string, DropSection>} */
    this.dropSections = new Map(viewId === null ? [] : withSubsections(groups).map((g) => [g.id, {
      viewId, sectionId: g.sectionId === UNSORTED_SECTION ? null : g.sectionId, name: g.kind === "section" ? getSectionName({ name: g.title }) : UNSORTED_TITLE,
      isUnsorted: g.kind === "unsorted",
      rows: g.rows.map((r) => {
        const address = r.kind === "lead" ? r.lead.address : r.agent.address;
        return { address, rank: getAgentSection({ labels: model.labelsOf.get(address), viewId }).rank };
      }),
    }]));
    const closed = this.readClosed();
    // The closed list shows in the full sidebar only; the rail keeps the live agents.
    const isClosed = this.isClosedView && !collapsed;
    const closedCtx = {
      byAddress: new Map(closed.agents.map((a) => [a.address, a])),
      liveName: (/** @type {string} */ address) => this.nameOf(model, address),
      program: this.claudeProgram(),
      model: closed,
    };
    const shownGroups = isClosed ? this.closedGroups({ closed, layoutId, machines }) : groups;
    // Closed rows have no sub-agents or live tree: the views' tree reads an empty one.
    const ctx = isClosed
      ? { model: { tree: () => [], listed: new Map(), leads: closed.leads, list: [] }, closed: closedCtx, now, shown: null, isCustom: false }
      : { model, now, shown, isCustom: viewId !== null };

    const compactRow = (a) => h_flex().flex_none().justify_center().child(h_flex()
      .id(`ag-${a.address}`).relative().size(RAIL_CELL - 2).rounded(7).flex_none().items_center().justify_center()
      .when(a.focused, (el) => el.bg(t.selected))
      .hover((s) => s.bg(t.hover))
      .on_click(() => run("pane.focus", { pane: a.pane }))
      .child(this.agentBadge(t, a, { isLead: model.leads.some((l) => l.address === a.address) })));
    const rows = collapsed
      ? order.map((address) => compactRow(byAddress.get(address)))
      : shownGroups.map((g) => this.groupBlock(t, g, ctx));
    if (!collapsed) this.groupIds = shownGroups.map((g) => g.id);
    const viewLabel = getViewLabel({ layout: layoutId, views });
    const editViewId = getCustomViewId(layoutId);

    return v_flex()
      .id("agents-root")
      .size_full()
      .relative()
      .on_window_mouse_up("left", (_e, cx) => this.handleDrop(cx))
      .on_window_mouse_move((e, cx) => this.handleDragMove(e, cx))
      .on_mouse_move((_e, cx) => this.handleDragAway(cx))
      .on_hover((hovered, cx) => { if (!hovered) this.handleDragAway(cx); })
      .when(Boolean(this.drag), (e) => e.cursor_grabbing())
      .min_h(0)
      .when(!collapsed, (el) => el.border_t(1).border_color(t.border))
      .when(collapsed, (el) => el.child(h_flex().h(9).flex_none().items_end().justify_center().child(div().w(16).h(1).bg(t.border))))
      .text_size(13)
      .when(!collapsed, (el) => el.child(h_flex().h(HEADER_PX).pl(10).pr(10).flex_none().gap(8).items_center()
        .child(h_flex().id("agents-fold").flex_1().min_w(0).h_full().gap(6).items_center().cursor_pointer()
          .on_click(() => toggleSectionFold())
          .when(!isClosed && editViewId !== null, (el) => el.on_mouse_down("right", () => this.openViewPlaceMenu({ viewId: /** @type {string} */ (editViewId), groups })))
          .child(svg(icon(isFolded ? "chevron-right" : "chevron")).size(12).flex_none().text_color(t.unknown))
          .child(div().flex_none().text_size(11.5).font_medium().text_color(t.dim).child("Agents"))
          .child(div().flex_1().min_w(0).truncate().text_size(11.5).text_color(t.unknown).child(`· ${isClosed ? "Recently closed" : viewLabel}`)))
        .child(this.closedButton(t))
        .when(!isClosed && editViewId !== null, (el) => el.child(this.editViewButton(t, /** @type {string} */ (editViewId))))
        .child(this.foldAllButton(t, { groups: shownGroups, hasSubAgents: (address) => ctx.model.tree(address).length > 0 }))
        .child(div().id("view-button").size(22).flex_none().flex().items_center().justify_center().rounded(5).text_color(t.dim)
          .cursor_pointer().hover((s) => s.bg(t.hover).text_color(t.foreground)).tooltip("Group agents")
          .on_mouse_down("left", (e, cx) => {
            this.viewAnchor = toPartBox(e);
            cx.stop_propagation();
          })
          .on_click(() => this.openViewMenu())
          .child(svg(icon("view")).size(14)))))
      .when(isClosed && !isFolded, (el) => el.child(this.closedBand(t, viewLabel)))
      .when(isClosed && !isFolded && closed.agents.length === 0, (el) => el.child(this.closedEmpty(t)))
      .when(!isClosed && model.list.length === 0 && !collapsed && !isFolded, (el) =>
        el.child(div().px(16).pt(6).text_size(12).text_color(t.dim).child("No agent status yet. Agents show up here when they report their status. Older versions and agents inside tmux may not.")))
      .when(!isFolded && !collapsed, (el) => el.child(v_flex().id("ag-list").flex_1().min_h(0).pt(2).pb(10).overflow_y_scrollbar().mode("always").track_scroll(this.listScroll)
        .on_window_mouse_move((e) => this.handleListDragMove(e))
        .children(rows)))
      // The rail has no room for a scrollbar: it would push its cells off center.
      .when(collapsed, (el) => el.child(v_flex().id("ag-list").flex_1().min_h(0).pt(8).gap(2).overflow_y_scroll().children(rows)))
      // Last, so it draws over the list.
      .when(Boolean(this.drag) && !collapsed, (el) => el.child(this.dragGhost(t, { isCustom: ctx.isCustom })));
  }
}
