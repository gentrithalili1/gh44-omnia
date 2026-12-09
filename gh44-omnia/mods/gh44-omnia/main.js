// Omnia panel: GitHub PRs of the current repo and Linear issues, with filters
// and a split button that starts a gh44 skill in a new Claude tab.
// The same mod opened as a popup (props().menu) draws the dropdown menus.
import { View, div, svg, image } from "gpui-kit";
import { h_flex, v_flex, InputState, Input, ScrollHandle, HoverCard } from "gpui-base";
import { theme, settings, run, focused, layout, spaces, panes, shared, setShared, openOverlay, closeOverlay, props, checking, nextCommand, home, notify } from "herdr";
import {
  GITHUB_DEFAULTS, LINEAR_DEFAULTS, GITHUB_SCOPES, LINEAR_SCOPES, CI_OPTIONS, PRIORITY_OPTIONS, UNASSIGNED,
  REVIEW_OPTIONS, SORT_OPTIONS, LINEAR_SORT_OPTIONS, NO_ASSIGNEE,
  filterPullRequests, filterIssues, groupIssuesByState, toOptions, getUserOptions, getTeamOptions, buildIssueFilter, getProjectOptions, buildPullRequestQuery,
  isAlreadyReviewed, isReviewScope, groupPullRequests, isGithubQuery, isMyPullRequest, getPullRequestGroup, PULL_REQUEST_GROUPS,
} from "./filters.js";
import { PAGE_SIZE, loadAvatar, getPullRequestRepo, toPullRequestUrl } from "./github.js";
import {
  removeWorktree, isWorktreeDirty, nudgeReviewers, loadPullRequests, loadRepoName, loadRepoId, loadRepoLabels, loadRepoUsers, loadOrgTeams, loadGithubLogin,
  loadWorktrees, loadMergedWorktrees, loadIssues, loadLinearMeta, findAgentFor, runInAgent, DEMO_STORE, isDemo,
} from "./data.js";
import {
  icon, palette, stop, toAnchor, holderLook, splitButtonLook, selectedRowLook, isNeutralTone, MONO_FONT, GUTTER, HOLDER_WIDTH, ACTION_COLUMN_WIDTH, SPLIT_BUTTON_HEIGHT, SPINNER_ICON, SPINNER_PERIOD_MS,
  DISABLED_OPACITY,
} from "./ui.js";
import { findSpaceOnBranch, findRepoSpace, focusAgent, startSkill, selectTabNamed, getAskTabName, loadRepoSkills, toggleOmniaIcons } from "./actions.js";
import { getTicketBranch } from "./worktree-path.js";
import { toMessage } from "./guards.js";
import { SettingsView } from "./settings-view.js";
import { applySetupAnswersFile, writeSetupState } from "./setup-answers.js";
import { button } from "./controls.js";
import { getFittingCount, getChipWidth, doTabsFit } from "./label-fit.js";
import {
  getRowAction, getRowMenu, getPullRequestFacts, getFactParts, getRowDetails, getCaseRunPlace, getNewlyBlocked, getPullRequestLinks, getPullRequestActions, getRowBoxStart,
  getTicketActions, formatNames,
} from "./row-action.js";
import { RowDetailsDialog, ROW_DETAILS_DIALOG, openRowDetails } from "./row-details.js";
import { CaseEditorDialog, CASE_EDITOR_DIALOG, openCaseEditor, getCaseLabel } from "./case-editor.js";
import { Gh44Dialog, GH44_DIALOG, openGh44Dialog } from "./gh44-dialog.js";
import { OmniaIconsDialog, OMNIA_ICONS_DIALOG, openOmniaIconsDialog } from "./omnia-icons-dialog.js";
import { familyIcon, isOmniaIconsShown } from "./crewIcon.js";
import { SHARED_KEYS, focusOpenNewAgent } from "./stores.js";
import { OncallTextDialog, ONCALL_TEXT_DIALOG } from "./oncall/text-dialog.js";
import { OncallTriageDialog, ONCALL_TRIAGE_DIALOG, openOncallTriageDialog } from "./oncall/triage-dialog.js";
import { resumeOncall, loadReport } from "./oncall/client.js";
import { loadOncallConfig, startOncall, stopOncall } from "./data.js";
import { OncallView, ReportView, runSkillOnIssue, runOncallAction, ONCALL_MENU_ITEMS } from "./oncall/view.js";
import { ONCALL_FILTERS_STORE, ONCALL_DEFAULTS } from "./oncall/decisions.js";
import { ContextView } from "./context/view.js";
import { toAgentCommand } from "./context/state.js";
import { SAVED_FILTERS_STORE, getFilterSets, removeFilterSet, findActiveSet, getFilterChips, suggestSetName } from "./saved-filters.js";
import { FilterSavePopup, SAVE_POPUP_SIZE } from "./filter-save-popup.js";
import {
  getSettings, getGithubSituation, getLinearSituation, getSkillRole,
  getKeySkills, getReviewSkills, getTicketPullRequest, getIssueStage, shortSkill, hasNoDefaults, getShownTab, getRunnableSkills, getTabOrder, moveTab,
  getCaseRun, withStartCollapsed, isLinkEntry, ASK_ACTION, NUDGE_ENTRY, OPEN_ENTRY,
} from "./settings.js";

const NO_MENU_ROW = -1;
// The menu's search field: ↑↓ move the highlight (wrapping), ↵ picks, Esc closes; typing still searches.
const PICK_KEYS = [
  { keystroke: "up", action: "pick-prev" },
  { keystroke: "down", action: "pick-next" },
  { keystroke: "enter", action: "pick-enter" },
  { keystroke: "escape", action: "pick-close" },
].map((k) => ({ ...k, context: `${SHARED_KEYS.pickContext} > Input` }));
const GITHUB_URL = "https://github.com";

// A PR and a ticket from the lists, as the case editor and the agent watch read them.
/**
 * @typedef {import("./settings.js").PullRequestShape & import("./row-action.js").PullRequestFactsShape
 *   & { id: string, number: number, title: string, branch: string, url: string, labels: string[], requestedUsers: string[], failingChecks: string[], authorAvatarUrl?: string | null,
 *   labelColors: Record<string, string>, requestedTeams: { value: string, label: string }[] }} PullRequestItem
 */
/**
 * @typedef {{ id: string, identifier: string, title: string, url: string, state: string, stateType: string, isMyPullRequest: boolean, prUrl: string | null,
 *   branch: string | null, project: string | null, labels: string[], labelColors: Record<string, string>, priority: number, team: string, assignee: string | null }} IssueItem
 */
// A strip button's main part: a row's main action, dimmed and not clickable when isDisabled.
/** @typedef {ReturnType<Hub["primaryFor"]> & { isDisabled?: boolean }} StripPrimary */
// A strip's bulk selection (the On-call list): its holder shows a checkbox while isBoxShown, and
// onClick gets a click first; it returns true when the click changed the selection.
/**
 * @typedef {{ isSelected: boolean, isBoxShown: boolean,
 *   onClick: (params: { modifiers: import("gpui-kit").Modifiers, isOnBox: boolean }) => boolean,
 *   onHover: (params: { isHovered: boolean, cx: import("gpui-kit").Context }) => void }} StripSelect
 */

const STORE = {
  tab: "hub.tab",
  // The header tabs' order, changed by dragging a tab.
  tabOrder: "hub.tabOrder",
  github: "hub.github.filters",
  linear: "hub.linear.filters",
  collapsed: "hub.collapsed",
  // Merged worktree paths whose notice was closed with ✕.
  dismissedMerged: "hub.dismissedMerged",
  settings: "hub.settings",
};
// GitHub filters are kept per repo ("hub.github.filters|<repo id>"); Linear's are shared.
const isGithubStore = (store) => store.startsWith(STORE.github);
/** @param {string} store */
const defaultsFor = (store) => {
  if (store === ONCALL_FILTERS_STORE) return ONCALL_DEFAULTS;
  return isGithubStore(store) ? GITHUB_DEFAULTS : LINEAR_DEFAULTS;
};

const TICK_MS = 1000;
const REFRESH_MS = 120_000;
// Other repos' PR lists load in the background at most this often, while the panel is open.
const PREFETCH_MS = REFRESH_MS;
// A failed load or "not a repo" is retried this soon, so a hiccup never sticks.
const ERROR_RETRY_MS = 5_000;
// Opening the panel or switching space/tab refreshes the shown list, at most this often.
const MIN_REVALIDATE_MS = 15_000;
// Typing in the PR search runs the GitHub query once it pauses this long.
const SEARCH_DEBOUNCE_MS = 700;
const MENU_ROW_HEIGHT = 30;
const MENU_PADDING = 12;
const MENU_SEARCH_HEIGHT = 38;
const MENU_MAX_HEIGHT = 420;
// A menu separator line: 1px plus 3px above and below.
const MENU_SEPARATOR_HEIGHT = 7;
const MENU_TITLE_HEIGHT = 26;
const MENU_SECTION_TITLE_HEIGHT = 22;
// A multiselect's "3 picked · Clear" line under its options.
const MENU_FOOTER_HEIGHT = 30;
// Where a ticket's first run goes, asked until the ticket has a worktree.
const WHERE_OPTIONS = [
  { id: "worktree", label: "New worktree", icon: "branch", isWorktree: true },
  { id: "here", label: "This space", icon: "play", isWorktree: false },
];
const MENU_WIDTH = 240;
// Closing a menu hands focus back after its start ran; a foreground tab is selected again after this.
const REFOCUS_AFTER_MENU_MS = 200;
// The Filters popover is frameless and this big; its visible box grows with the open section.
const FILTER_POPOVER_WIDTH = 260;
// The scope picker in the search box: a long saved set name truncates instead of squeezing the search.
const SCOPE_PICKER_MAX_WIDTH = 150;
const FILTER_POPOVER_HEIGHT = 580;
const FILTER_OPTIONS_VISIBLE = 7;
const SKELETON_ROWS = 4;

// A PR strip's holder glyph, per group (filters.js PULL_REQUEST_GROUPS).
/** @type {Record<string, string>} */
const PR_GROUP_GLYPH = { fix: "x", merge: "check", approve: "check", replied: "alert", rereview: "refresh", review: "state-review", waiting: "state-progress", reviewed: "check", draft: "state-backlog" };
const STRIP_MIN_HEIGHT = 46;
const IDLE_RING_SIZE = 8;
const HOLDER_GLYPH_SIZE = 13;
// The checkbox that takes the holder glyph's slot while rows are picked.
const HOLDER_BOX_SIZE = 15;
const STAGE_STATUS = { backlog: "neutral", todo: "quiet", progress: "warning", review: "warning" };
const URGENT = 1;
const HIGH = 2;
const TAB_BAR_HEIGHT = 42;
// The tab bar's width outside the tab list: side padding, refresh and settings (26 px each) and the gaps.
// A window-px size in the px a script writes (on_size_change reports window px).
/** @param {number} px */
const toLogicalPx = (px) => Math.floor(px / (Number(settings().zoom) || 1));
const TAB_BAR_CHROME = 2 * (GUTTER - 4) + 2 * 26 + 2 * 2;
// A strip's labels that don't fit on its meta line show in a card on hover.
const HOVER_CARD_WIDTH = 300;
// The gap between a strip's facts and its labels.
// A label chip's color dot and the gap after it; an avatar chip's gap after the picture.
const LABEL_DOT_WIDTH = 12;
const AVATAR_CHIP_GAP = 5;
const HOVER_CARD_DELAY_MS = 200;

// Module scope so results survive tab switches and new panel copies:
// key -> { result, at }. A key is a repo + scope, or a Linear filter.
const cache = new Map();
const inflight = new Set();
// The cache keeps the most recently written lists only: one per repo, filter and search seen.
const CACHE_LIMIT = 30;
function cacheSet(key, value) {
  cache.delete(key);
  cache.set(key, value);
  while (cache.size > CACHE_LIMIT) cache.delete(cache.keys().next().value);
}
// folder -> repo id (shared git dir) or null; when a null was last checked.
const repoIds = new Map();
const repoCheckedAt = new Map();
const repoNames = new Map();
const repoLabels = new Map();
const repoUsers = new Map();
const repoNameCheckedAt = new Map();
// org -> its teams, mine marked, for the Team filter.
/** @type {Map<string, { value: string, label: string, isMine: boolean }[]>} */
const orgTeams = new Map();
// login -> its avatar's image() path; null while loading or when it failed.
/** @type {Map<string, string | null>} */
const avatars = new Map();
const AVATAR_SIZE = 16;
// Filters whose options are people, shown with their avatars.
const PEOPLE_FIELDS = ["authors", "assignees"];
// Avatar downloads at a time: a repo's people can be hundreds on the first load.
const AVATAR_CONCURRENCY = 4;
/** @type {{ login: string, url: string }[]} */
const avatarQueue = [];
let avatarsLoading = 0;

// Queues each person's avatar once; downloads a few at a time and redraws as each lands.
/** @param {{ people: { login: string, avatarUrl: string | null | undefined }[], cx: import("gpui-kit").Context }} params */
function requestAvatars({ people, cx }) {
  for (const { login, avatarUrl } of people) {
    if (!login || !avatarUrl || avatars.has(login)) continue;
    avatars.set(login, null);
    avatarQueue.push({ login, url: avatarUrl });
  }
  while (avatarsLoading < AVATAR_CONCURRENCY && avatarQueue.length > 0) {
    const next = avatarQueue.shift();
    if (!next) break;
    avatarsLoading += 1;
    cx.spawn(async (/** @type {import("gpui-kit").Context} */ cx) => {
      avatars.set(next.login, await loadAvatar(next));
      avatarsLoading -= 1;
      requestAvatars({ people: [], cx });
      cx.notify();
    });
  }
}

// A person's round avatar, their name on hover; their initial until the picture lands.
/** @param {{ id: string, login: string, tip: string }} params */
function avatarChip({ id, login, tip }) {
  const t = theme();
  const path = avatars.get(login) ?? null;
  return div().id(id).flex_none().size(AVATAR_SIZE).rounded_full().border_1().border_color(t.border).bg(t.hover).tooltip(tip)
    .flex().items_center().justify_center().text_size(9).font_bold().text_color(t.muted)
    .when(path !== null, (el) => el.child(image(path ?? "").size_full().rounded_full()))
    .when(path === null, (el) => el.child(login.slice(0, 1).toUpperCase()));
}

// A person as a pill, the way GitHub shows an author: avatar and login, their full name on hover.
// A click opens their GitHub profile; hover fills it like a ref chip.
/** @param {{ id: string, login: string, tip: string }} params */
function personChip({ id, login, tip }) {
  const t = theme();
  return h_flex().id(id).flex_none().h(AVATAR_SIZE + 4).pl(2).pr(7).gap(5).items_center().rounded_full()
    .border_1().border_color(t.border).bg(t.raised).text_size(11.5).text_color(t.muted).tooltip(`${tip} · Open profile on GitHub`)
    .cursor_pointer().hover((s) => s.bg(t.border).text_color(t.foreground))
    .on_mouse_down("left", stop).on_click((_e, cx) => { cx.stop_propagation(); cx.open_url(`${GITHUB_URL}/${login}`); })
    .child(avatarChip({ id: `${id}-avatar`, login, tip }))
    // The login takes the pill's color, so hover lights it like a ref chip's text.
    .child(div().child(login));
}
// The merged worktrees the open Clean up dialog is about; its confirm runs `gh44-omnia.cleanup`.
let pendingCleanup = null;
// Merged worktree paths being removed right now: their rows show a spinner.
const removing = new Set();
// A skill picked in a popup; the panel runs it (`gh44-omnia.start`), since a closed popup's
// async work (creating a worktree) would be cancelled.
let pendingStart = null;
// A skill picked in a row's details, or a row whose details its menu asked for: the panel runs
// it on that row (`gh44-omnia.row-start`, `gh44-omnia.details`), where the row's own start and data live. Same for
// an On-call row's own action picked in its details (`gh44-omnia.row-action`).
// tab: the panel tab the row is on (an Overview row's is "context").
/** @type {{ tab: import("./settings.js").PanelTab, rowId: string, skill: string } | null} */
let pendingRowStart = null;
/** @type {{ tab: import("./settings.js").PanelTab, rowId: string } | null} */
let pendingDetails = null;
// A row whose button Enter in its details ran (`gh44-omnia.row-run`).
/** @type {{ tab: import("./settings.js").PanelTab, rowId: string } | null} */
let pendingRowRun = null;
/** @type {{ tab: import("./settings.js").PanelTab, rowId: string, action: import("./row-action.js").OncallMenuId | import("./context/state.js").LinkRowAction } | null} */
let pendingRowAction = null;
// A case whose editor a row's details or menu asked for: the panel opens it (`gh44-omnia.edit-case`) with
// the rows it matches now.
/** @type {{ tab: import("./settings.js").Tab, situation: import("./settings.js").Situation } | null} */
let pendingCaseEdit = null;
// Each watched row's agent status as last seen, to notify once when one turns to needing you,
// and the agent the last such notification is about (its click, `gh44-omnia.agent-needs-you`, goes there).
/** @type {Record<string, import("herdr").Status>} */
let agentStatuses = {};
/** @type {{ space: string, tab: string } | null} */
let blockedAgent = null;
// The groups set to start collapsed are collapsed once per app run.
let hasAppliedStartCollapsed = false;
// Labels of items whose new worktree is being prepared (fetch, branch): their button shows a spinner.
const preparing = new Set();
// Bumped by each Linear meta load and key change: only the newest load writes session.meta.
let metaLoad = 0;
// linearAccount: who the saved Linear key belongs to, checked when the settings open.
const session = {
  login: null,
  meta: { status: "idle", teams: [], projects: [] },
  /** @type {{ status: "idle" | "checking" | "connected" | "missing" | "failed", name?: string, message?: string }} */
  linearAccount: { status: "idle" },
  // Folder names in ~/.claude/skills; null until listed.
  /** @type {string[] | null} */
  installedSkills: null,
  // The focused repo (id: its shared git dir) with its name and own skills, for repo actions.
  /** @type {{ id: string | null, folder: string | null } & import("./settings.js").RepoSkills} */
  repo: { id: null, folder: null, name: null, skills: null },
};

// The focused repo's name ("owner/name", else its folder's name) and its .claude skills.
// Loaded again for another worktree of the same repo; kept only while the panel still shows that folder.
/** @param {{ cx: import("gpui-kit").Context, repoId: string | null, folder: string | null }} params */
function loadFocusedRepo({ cx, repoId, folder }) {
  const isOtherFolder = session.repo.folder !== folder;
  session.repo = session.repo.id === repoId ? { ...session.repo, folder } : { id: repoId, folder, name: null, skills: null };
  if (!repoId) return;
  const machine = activeMachine();
  cx.spawn(async (cx) => {
    const [name, skills] = await Promise.all([loadRepoName({ folder, machine }), loadRepoSkills({ folder, machine })]);
    // A newer focus (another repo or worktree) loads its own.
    if (session.repo.id !== repoId || session.repo.folder !== folder) return;
    const fallbackName = repoId.replace(/\/\.git\/?$/, "").split("/").pop() ?? null;
    session.repo = { ...session.repo, name: name ?? fallbackName, skills: skills ?? (isOtherFolder ? null : session.repo.skills) };
    cx.notify();
  });
}
/** @type {Record<string, "general" | "github" | "linear" | "oncall">} */
const SETTINGS_COMMANDS = { "settings-general": "general", "settings-github": "github", "settings-linear": "linear", "settings-oncall": "oncall" };
// On-call was on when Herdr last closed: its service is started again once per app run.
let hasResumedOncall = false;
/** @param {string} url */
const toGithubLink = (url) => ({ id: "github", label: "Open in GitHub", icon: "github", url });
/** @param {string} url */
const toLinearLink = (url) => ({ id: "linear", label: "Open in Linear", icon: "linear", url });

// Why a nudge failed, for its toast.
/** @param {{ reason: import("./github.js").NudgeFailure, detail: string }} params */
const getNudgeFailureText = ({ reason, detail }) => {
  switch (reason) {
    case "notPullRequest": return `Not a GitHub PR: ${detail}`;
    case "auth": return "gh is not logged in: run gh auth login";
    case "failed": return detail.split("\n")[0];
    default: {
      /** @type {never} */
      const unknownReason = reason;
      return unknownReason;
    }
  }
};

// Why an Overview row's skill was not sent to its agent, for its toast.
/** @param {"badSkill" | "badRef"} reason */
const getRefusalText = (reason) => {
  switch (reason) {
    case "badSkill": return "Its skill name is not one a slash command takes.";
    case "badRef": return "Its link is not a GitHub PR or a ticket ID.";
    default: {
      /** @type {never} */
      const unknownReason = reason;
      return unknownReason;
    }
  }
};

// Why nothing reached the agent, for its toast.
/** @param {{ reason: import("./context/state.js").SendFailureReason, message: string }} params */
const getSendFailureText = ({ reason, message }) => {
  switch (reason) {
    case "blocked": return "The agent is waiting for you; answer it first.";
    case "notFound": return "Its terminal is gone.";
    case "failed": return message;
    default: {
      /** @type {never} */
      const unknownReason = reason;
      return unknownReason;
    }
  }
};

// Asks my PR's pending reviewers again, then says so in a toast.
/** @param {{ url: string, number: number, requestedUsers: string[] }} pr */
async function nudgePullRequest(pr) {
  const reviewers = pr.requestedUsers;
  const r = await nudgeReviewers({ pr, reviewers });
  if (r.status === "success") {
    notify({ title: `Asked ${formatNames(reviewers)} again`, level: "success" });
    return;
  }
  notify({ title: `Could not nudge the reviewers of #${pr.number}`, body: getNudgeFailureText({ reason: r.reason, detail: r.detail }), level: "warning" });
}

const getFilters = (store) => {
  // A repo without its own filters starts from the ones saved before filters were per repo.
  const saved = shared(store) ?? (isGithubStore(store) ? shared(STORE.github) : null) ?? {};
  const f = { ...defaultsFor(store), ...saved };
  // A scope saved by an older version falls back to review requests.
  if (isGithubStore(store) && !GITHUB_SCOPES.some((o) => o.value === f.scope)) f.scope = "review";
  return f;
};
const patchFilters = ({ store, patch }) => setShared(store, { ...getFilters(store), ...patch });
// Saved filter sets are kept per tab; GitHub's apply to whichever repo is shown.
/** @param {string} store @returns {import("./settings.js").Tab} */
const tabOfStore = (store) => {
  if (store === ONCALL_FILTERS_STORE) return "oncall";
  return isGithubStore(store) ? "github" : "linear";
};
/** @param {string} store */
const getSavedSets = (store) => getFilterSets({ saved: shared(SAVED_FILTERS_STORE), tab: tabOfStore(store) });
// The scope picker's extra group: the saved sets. Saving is in the Filters popover.
const SAVED_FIELD = "__saved";
/** @param {string} store */
const savedSetGroups = (store) => {
  const sets = getSavedSets(store);
  return sets.length ? [{ title: "Saved", field: SAVED_FIELD, isMulti: false, options: sets.map((set) => ({ value: set.id, label: set.name })) }] : [];
};
// Puts a saved set's scope and filters in place; the search text stays.
/** @param {{ store: string, id: string }} params */
const applySavedSet = ({ store, id }) => {
  const set = getSavedSets(store).find((s) => s.id === id);
  if (set) setShared(store, { ...defaultsFor(store), ...set.filters });
};
/** @param {{ store: string, scopeLabel: string, defs: any[] }} params */
const openSaveFilters = ({ store, scopeLabel, defs }) => {
  const filters = getFilters(store);
  const name = suggestSetName({ scopeLabel, chips: getFilterChips({ defs, filters, defaults: defaultsFor(store) }) });
  openOverlay({ mod: "gh44-omnia", kind: "popup", ...SAVE_POPUP_SIZE, at: "pointer", props: { saveFilters: { tab: tabOfStore(store), filters, name } } });
};
// Group ids ("pr-fix", "ln-In Progress") whose rows are hidden; kept across reloads.
// "thu-4696-fe-2-remove-ff_jobs" -> { key: "THU-4696", title: "fe 2 remove ff_jobs" }; else the folder name.
const worktreeName = (w) => {
  const folder = w.path.split("/").pop();
  const match = folder.match(/^([a-z]+-\d+)-?(.*)$/i);
  return match ? { key: match[1].toUpperCase(), title: match[2].replace(/-/g, " ") } : { key: folder, title: "" };
};
// "https://linear.app/orbit/issue/" from a loaded issue's URL.
const LINEAR_ISSUE_BASE = /^https:\/\/linear\.app\/[^/]+\/issue\//;
// A Linear issue's page by its key: the loaded issue's URL, else built from any loaded issue's
// workspace. null: no Linear list loaded yet.
/** @param {string} key @returns {string | null} */
const findLinearIssueUrl = (key) => {
  const issues = [...cache.entries()].filter(([k]) => k.startsWith("ln|")).flatMap(([, entry]) => entry.result?.items ?? []);
  const issue = issues.find((i) => i.identifier === key);
  if (issue?.url) return issue.url;
  const base = issues.map((i) => i.url?.match(LINEAR_ISSUE_BASE)?.[0]).find(Boolean);
  return base ? `${base}${key}` : null;
};

const isCollapsed = (id) => (shared(STORE.collapsed) ?? []).includes(id);
const toggleCollapsed = (id) => {
  const ids = shared(STORE.collapsed) ?? [];
  setShared(STORE.collapsed, ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]);
};
// Only what the user changed is saved; getSettings fills in the rest.
const getSavedSettings = () => {
  const saved = shared(STORE.settings);
  return saved && typeof saved === "object" ? saved : {};
};
/** @param {Record<string, unknown>} patch */
const patchSettings = (patch) => setShared(STORE.settings, { ...getSavedSettings(), ...patch });
// Only the tab that changed is saved; the other keeps following the defaults until edited.
/** @param {{ tab: import("./settings.js").Tab, skills: import("./settings.js").Skills }} params */
const saveSkills = ({ tab, skills }) => {
  const saved = getSavedSettings();
  const savedSkills = "skills" in saved && saved.skills && typeof saved.skills === "object" ? saved.skills : {};
  patchSettings({ skills: { ...savedSkills, [tab]: skills[tab] } });
};
// setup.sh's answers and state files (setup-answers.js). setup.sh repeats its command until the
// file shows, so a step already running skips the repeat. A failure is told, the panel goes on.
let isSetupStepRunning = false;
const SETUP_STEP_ERRORS = { apply: "setup.sh's answers were not applied", state: "The settings were not handed to setup.sh" };
/** @param {"apply" | "state"} step */
const runSetupStep = async (step) => {
  if (isSetupStepRunning) return;
  isSetupStepRunning = true;
  try {
    if (step === "apply") await applySetupAnswersFile({ readSaved: getSavedSettings, writeSaved: (next) => setShared(STORE.settings, next) });
    else await writeSetupState({ readSaved: getSavedSettings });
  } catch (error) {
    notify({ title: SETUP_STEP_ERRORS[step], body: String(error), level: "error" });
  } finally {
    isSetupStepRunning = false;
  }
};
// One render reads settings and the shown tab for every row; build them once per render.
// Outside a render (handlers, ticks) they are read fresh.
/** @type {{ settings: import("./settings.js").Settings, tab: import("./settings.js").PanelTab, rowSkills?: import("./settings.js").Skills } | null} */
let frame = null;
const readPanelSettings = () => getSettings({ saved: shared(STORE.settings), installedSkills: session.installedSkills });
const getPanelSettings = () => frame?.settings ?? readPanelSettings();
// The skills rows run: the settings' ones without those not installed. Once per render: every
// row reads them, and fitting each tab's cases per row ran the render past its time limit.
const readRowSkills = () => getRunnableSkills({ skills: getPanelSettings().skills, installedSkills: session.installedSkills, repo: session.repo });
const getRowSkills = () => {
  if (!frame) return readRowSkills();
  frame.rowSkills ??= readRowSkills();
  return frame.rowSkills;
};
/** @param {string} skill */
const getRole = (skill) => getSkillRole({ skills: getPanelSettings().skills, skill });
const currentTab = () => frame?.tab ?? getShownTab({ saved: shared(STORE.tab), settings: getPanelSettings() });

// The shown space's repo folder: its focused terminal, else any terminal in the shown tab,
// else any terminal in the space, else where the space was made.
function currentFolder() {
  const space = spaces().find((s) => s.active);
  if (!space) return null;
  const f = focused();
  if (f?.space === space.id && f.cwd) return f.cwd;
  const tabIds = new Set((space.tabs ?? []).map((tab) => tab.id));
  const activeTab = (space.tabs ?? []).find((tab) => tab.active)?.id;
  const terminals = panes().filter((p) => tabIds.has(p.tab) && p.cwd);
  return terminals.find((p) => p.tab === activeTab && p.focused)?.cwd
    ?? terminals.find((p) => p.tab === activeTab)?.cwd
    ?? terminals[0]?.cwd
    ?? space.folder
    ?? null;
}
const activeMachine = () => spaces().find((s) => s.active)?.machine ?? undefined;

function findNode(node, id) {
  if (node?.id === id) return node;
  for (const child of node?.children ?? []) {
    const found = findNode(child, id);
    if (found) return found;
  }
  return null;
}

// The Omnia panel is open and showing this mod (not Files or Changes).
const isPanelShown = () => {
  const root = layout();
  const panel = findNode(root, "panel");
  return Boolean(panel) && !panel.hidden && findNode(root, "panel-body")?.active === "omnia";
};


// How many of a filter's values are picked; a single choice counts when it differs from the default.
const countPicked = ({ store, def }) => {
  const value = getFilters(store)[def.field];
  return def.isMulti ? value.length : Number(value !== defaultsFor(store)[def.field]);
};

// The panel's select with search, for a setting: the pick (a list when isMulti) lands in
// shared(store).value, where the setting reads it back.
/**
 * @param {{ store: string, title: string, value: string | string[], options: { value: string, label: string }[], isMulti?: boolean,
 *   anchor?: import("./ui.js").Anchor | null }} params
 */
const openSelect = ({ store, title, value, options, isMulti = false, anchor = null }) => {
  setShared(store, { value });
  openMenu({ store, groups: [{ title, field: "value", isMulti, options }], anchor, align: "left" });
};

// Menus open MENU_GAP below the button pressed to open them: its left edge (align "left") or its
// right edge (align "right", for buttons at the panel's right side). Without a box: at the pointer.
const MENU_GAP = 5;
// The menu button pressed last, kept from its mouse down for the click that opens the menu. A
// press with no menu after it (or a menu opened from the keyboard later) goes stale.
const PRESS_FRESH_MS = 1_000;
/** @type {{ anchor: import("./ui.js").Anchor | null, at: number } | null} */
let pressed = null;
/** @param {import("gpui-kit").MouseButtonEvent} e @param {import("gpui-kit").Context} cx */
const pressMenuButton = (e, cx) => {
  pressed = { anchor: toAnchor(e), at: Date.now() };
  cx.stop_propagation();
};
/** @param {{ anchor: import("./ui.js").Anchor | null, align: "left" | "right", width: number }} params @returns {{ x: number, y: number } | "pointer"} */
const menuSpot = ({ anchor, align, width }) => {
  if (!anchor) return "pointer";
  const x = align === "right" ? anchor.left + anchor.width - width : anchor.left;
  return { x: Math.max(0, x), y: anchor.top + anchor.height + MENU_GAP };
};

// A menu of one multiselect (a filter, a setting): its footer counts the picks and clears them.
/** @param {Record<string, any>} menu */
const isMultiSelect = (menu) => !menu.isFilterList && !menu.skills && (menu.groups ?? []).length === 1 && Boolean(menu.groups[0].isMulti);

function openMenu(menu) {
  // The box it opens under: its own (a reopened menu keeps it), else the button just pressed.
  const anchor = menu.anchor ?? (pressed && Date.now() - pressed.at < PRESS_FRESH_MS ? pressed.anchor : null);
  pressed = null;
  const align = menu.align ?? "right";
  const groups = menu.groups ?? [];
  const groupRows = groups.reduce((sum, g) => sum + g.options.length + (groups.length > 1 ? 1 : 0), 0);
  const hasSearch = !menu.skills && !menu.isFilterList;
  /** @type {import("./row-action.js").RowMenuSection[]} */
  const sections = menu.sections ?? [];
  const sectionRows = sections.reduce((sum, section) => sum + section.items.length, 0);
  const rows = menu.isFilterList ? groups.length + 1 : sectionRows + groupRows;
  // A row's menu: a line between sections, and their titles.
  const sectionHeight = Math.max(0, sections.length - 1) * MENU_SEPARATOR_HEIGHT + sections.filter((section) => section.title).length * MENU_SECTION_TITLE_HEIGHT;
  const listHeight = Math.max(1, rows) * MENU_ROW_HEIGHT + sectionHeight;
  // A ticket's "where" step (title, the options, Back) opens as its own popup, sized to it.
  const askHeight = MENU_TITLE_HEIGHT + (WHERE_OPTIONS.length + 1) * MENU_ROW_HEIGHT + MENU_SEPARATOR_HEIGHT;
  const footerHeight = isMultiSelect(menu) ? MENU_FOOTER_HEIGHT : 0;
  const height = menu.askSkill ? askHeight + MENU_PADDING
    : Math.min(MENU_MAX_HEIGHT, listHeight + MENU_PADDING + (hasSearch ? MENU_SEARCH_HEIGHT : 0) + footerHeight);
  if (menu.isFilterList) {
    openOverlay({
      mod: "gh44-omnia", kind: "popup", frame: "none", width: FILTER_POPOVER_WIDTH, height: FILTER_POPOVER_HEIGHT,
      at: menuSpot({ anchor, align, width: FILTER_POPOVER_WIDTH }), props: { menu: { ...menu, anchor } },
    });
    return;
  }
  openOverlay({ mod: "gh44-omnia", kind: "popup", width: MENU_WIDTH, height, at: menuSpot({ anchor, align, width: MENU_WIDTH }), props: { menu: { ...menu, anchor, height } } });
}

// Where a row's skill runs (row-action.js getCaseRunPlace): its case's own pick, else a ticket's
// worktree when it has one, else what "Where runs go" says; a PR's reviews in a background tab.
/**
 * @param {{ tab: "github" | "linear", situation: import("./settings.js").Situation, skill: string,
 *   target: Record<string, any> }} params
 */
const getRunFor = ({ tab, situation, skill, target }) => {
  const settings = getPanelSettings();
  return getCaseRunPlace({
    caseWhere: getCaseRun({ skills: settings.skills, tab, situation }).where, where: settings.whereToRun, role: getRole(skill),
    hasWorktreeTarget: Boolean(target.main && target.branch), hasWorktree: Boolean(target.worktree), isBackgroundDefault: tab === "github",
  });
};

// startSkill with the Linear setting that lets a work skill move its ticket.
/** @param {Parameters<typeof startSkill>[0]} start */
// Demo mode starts nothing: its rows are made up, and a real start could move a real ticket.
const runSkill = async (start) => {
  if (isDemo()) return null;
  return startSkill({ ...start, shouldMoveToInProgress: getPanelSettings().shouldMoveToInProgress });
};

// Since when an agent works (its tab's working_since) or needs you (its tab's last change).
// null: Herdr has no time for it, so none is shown.
/** @param {{ status: string, tab: string }} agent @returns {number | null} */
const agentSince = (agent) => {
  const tab = spaces().flatMap((sp) => sp.tabs ?? []).find((tb) => tb.id === agent.tab);
  if (!tab) return null;
  if (agent.status === "working") return tab.working_since ?? null;
  return agent.status === "blocked" ? tab.changed_at ?? null : null;
};

// An agent as row-action.js reads it.
/** @param {ReturnType<typeof findAgentFor>} agent @returns {import("./row-action.js").RowAgent | null} */
const toRowAgent = (agent) => (agent ? { status: agent.status, tabName: agent.tab_name, since: "since" in agent && typeof agent.since === "number" ? agent.since : agentSince(agent) } : null);

// The agents mod's New agent box (gh44-agents NEW_AGENT_BOX): it starts the agent.
const NEW_AGENT_BOX = { width: 660 };

// The box hands a start without a lead back here (gh44-omnia.start-row): startSkill makes the
// worktree and moves the ticket, as a row's own start does.
const ROW_START_STORE = "omnia.agents.rowStart";

// A row's skill opens the New agent box, filled in, so nothing starts in the wrong repo unasked:
// the skill on the row's PR or ticket, where the case runs it (a new worktree on its branch, or the
// repo's own space). Only a lead's own menu starts under a lead. false: start as before (demo, Ask).
/** @param {{ skill: string, target: { ref: string } & Record<string, any>, place: string, isBackground?: boolean }} params */
const openRowBox = ({ skill, target, place, isBackground = false }) => {
  if (skill === ASK_ACTION || isDemo()) return false;
  const role = getRole(skill);
  const repoSpace = target.space ?? findRepoSpace(target.main ?? target.folder ?? null);
  const start = getRowBoxStart({ skill, role, place, target, repoSpace, focusedSpace: focused()?.space ?? null });
  if (focusOpenNewAgent({ shared, setShared })) return true;
  openOverlay({
    mod: "gh44-agents", kind: "dialog", ...NEW_AGENT_BOX,
    props: { newAgent: {
      space: start.space, machine: null, where: start.where, task: start.task, branch: start.branch, repo: start.repo,
      row: { skill, target, role, isBackground, canWorktree: start.canWorktree, worktreeName: start.worktreeName, store: ROW_START_STORE },
    } },
  });
  return true;
};

function startTicketSkill({ skill, menu }) {
  const { place, isBackground } = getRunFor({ tab: "linear", situation: menu.situation, skill, target: menu.target });
  if (openRowBox({ skill, target: menu.target, place, isBackground })) return;
  if (place === "ask") {
    openMenu({ ...menu, askSkill: skill });
    return;
  }
  void runSkill({ skill, target: menu.target, role: getRole(skill), isWorktree: place === "worktree", isBackground });
}

export default class Hub extends View {
  init(_props, cx) {
    if (props()?.dialog === GH44_DIALOG) {
      this.gh44Dialog = new Gh44Dialog({ cx, getSettings: readPanelSettings, patchSettings });
      return;
    }
    if (props()?.dialog === OMNIA_ICONS_DIALOG) {
      this.omniaIconsDialog = new OmniaIconsDialog();
      return;
    }
    if (props()?.dialog === ONCALL_TEXT_DIALOG) {
      this.oncallTextDialog = new OncallTextDialog({ cx, field: props().field });
      return;
    }
    if (props()?.dialog === ONCALL_TRIAGE_DIALOG) {
      this.oncallTriageDialog = new OncallTriageDialog({ cx, openSelect });
      return;
    }
    if (props()?.dialog === CASE_EDITOR_DIALOG) {
      this.caseEditorDialog = new CaseEditorDialog({
        cx, editor: props().editor, getSettings: readPanelSettings, getRowSkills, getSession: () => session, saveSkills, getRole, openSelect,
      });
      return;
    }
    if (props()?.dialog === ROW_DETAILS_DIALOG) {
      /** @type {import("./row-details.js").RowDetailsProps} */
      const details = props().details;
      this.rowDetailsDialog = new RowDetailsDialog({
        cx, details,
        onRunMain: () => { pendingRowRun = { tab: details.listTab ?? details.tab, rowId: details.rowId }; run("gh44-omnia.row-run"); },
        onEditCase: () => { pendingCaseEdit = { tab: details.tab, situation: details.situation }; run("gh44-omnia.edit-case"); },
        loadReport,
      });
      return;
    }
    if (props()?.saveFilters) {
      this.filterSavePopup = new FilterSavePopup({ request: props().saveFilters });
      return;
    }
    if (props()?.report) {
      this.reportView = new ReportView(props().report);
      if (!checking()) this.reportView.load(cx, loadReport);
      return;
    }
    if (props()?.menu) {
      this.isMenu = true;
      this.expanded = null;
      this.menuSearch = InputState.new({ placeholder: "Search" });
      this.menuSearch.on("change", (_e, cx) => {
        this.handleMenuSearchChange();
        cx.notify();
      });
      this.menuItems = [];
      const isKeyboardMenu = Boolean(props().menu.skills || props().menu.isFilterList);
      this.resetMenuStep();
      this.menuListOffset = 0;
      this.menuHandle = cx.focus_handle();
      cx.bind_keys(PICK_KEYS);
      this.menuScroll = ScrollHandle.new();
      this.optionScroll = ScrollHandle.new();
      // Without a search box to type in, the menu itself takes the keyboard for ↑/↓/↵.
      if (isKeyboardMenu) this.menuHandle.focus();
      else this.menuSearch.focus();
      // What was picked when the menu opened goes first; the order stays put while clicking.
      const menu = props().menu;
      this.pinned = new Set((menu.groups ?? []).flatMap((def) => [].concat(getFilters(menu.store)[def.field]).map((v) => `${def.field}:${v}`)));
      return;
    }
    // A header tab pressed (and, once moved onto another tab, dragged) and where it would land.
    /** @type {{ tab: import("./settings.js").PanelTab, to: number | null, isMoved: boolean } | null} */
    this.tabDrag = null;
    this.selected = { github: null, linear: null, oncall: null, context: null };
    // Each strip's free width on its meta line for labels, measured after layout.
    /** @type {Map<string, number>} */
    this.metaWidths = new Map();
    // The header tab list's width, measured after layout: tabs that don't fit show only their icon.
    /** @type {number | null} */
    this.tabListWidth = null;
    // The shown tab each list last followed, and a row to scroll to once it is laid out.
    this.followedTab = { github: undefined, linear: undefined };
    this.scrollToRow = { github: null, linear: null };
    // Overview's rows (context/view.js) are its PRs, ticket, Slack threads and docs.
    this.visible = { github: [], linear: [], oncall: [], context: [] };
    this.isSearchFocused = false;
    this.isShowingReviewed = false;
    this.folder = undefined;
    this.githubKey = null;
    this.linearKey = null;
    this.handle = cx.focus_handle();
    this.scroll = ScrollHandle.new();
    this.committedSearch = "";
    this.searchChangedAt = 0;
    // The PR search runs on GitHub: after a pause in typing, or at once on Enter or leaving the box.
    this.githubSearch = this.createSearch({
      placeholder: "Search titles or #number",
      onChange: () => { this.searchChangedAt = Date.now(); },
      onCommit: (cx) => { this.searchChangedAt = 0; this.tick(cx); },
    });
    this.lastGithub = null;
    this.linearSearch = this.createSearch({ placeholder: "Search ID or title" });
    this.oncallView = new OncallView({ hub: this });
    this.contextView = new ContextView({ hub: this });
    this.settingsView = new SettingsView({
      session, getSettings: getPanelSettings, patchSettings, saveSkills,
      onLinearKeyChange: (cx) => this.reloadLinear(cx),
      reloadRepoSkills: (cx) => loadFocusedRepo({ cx, repoId: session.repo.id, folder: session.repo.folder }),
      focusPanel: () => this.handle.focus(),
      openSelect,
      openCaseEditor: ({ tab, situation }) => this.openCaseEditorFor({ tab, situation }),
      getCaseMatches: ({ tab, situation }) => this.getCaseMatches({ tab, situation }),
      getGroupOptions: () => this.getGroupOptions(),
    });
    if (checking()) return;
    if (!hasAppliedStartCollapsed) {
      hasAppliedStartCollapsed = true;
      setShared(STORE.collapsed, withStartCollapsed({ collapsed: shared(STORE.collapsed), startCollapsed: getPanelSettings().startCollapsed }));
    }
    this.settingsView.loadSkillList(cx);
    // Answers setup.sh left before the panel started.
    cx.spawn(async (/** @type {import("gpui-kit").Context} */ cx) => { await runSetupStep("apply"); cx.notify(); });
    this.settingsView.omniaUpdate.start(cx);
    if (!session.login) cx.spawn(async (cx) => { session.login = await loadGithubLogin(); cx.notify(); });
    if (session.meta.status !== "success" && getPanelSettings().shouldShowLinear) this.loadMeta(cx);
    // pane.go and Herdr hand the panel the keyboard with "focus".
    cx.spawn(async (cx) => {
      for (;;) {
        const command = await nextCommand();
        // One failed command must not end the loop: later commands still run.
        try {
          if (command === "focus") this.handle.focus();
          // `herdr-app do gh44-omnia.github` / `.linear` / `.context` (the Overview tab): show that tab (bindable in keys.json).
          if (command === "github" || command === "linear" || command === "context") setShared(STORE.tab, command);
          // `herdr-app do gh44-omnia.oncall` (also a nudge toast's click): the Omnia panel on the On-call tab.
          if (command === "oncall") {
            setShared(STORE.tab, "oncall");
            this.settingsView.close();
            run("layout.select", { stack: "panel-body", child: "omnia" });
            run("layout.show", { id: "panel" });
          }
          // `herdr-app do gh44-omnia.settings` opens the ⚙ settings on their last section;
          // gh44-omnia.settings-general / -github / -linear / -oncall on that one; -icons on General, with its Icons section.
          if (command === "settings") this.settingsView.open({ cx });
          const section = SETTINGS_COMMANDS[command];
          if (section) this.settingsView.open({ cx, section });
          if (command === "settings-icons") this.settingsView.open({ cx, section: "general", scrollTo: "icons" });
          // `herdr-app do gh44-omnia.omnia-icons`: flips Settings › General › Icons' "Use Omnia icons" (bindable in keys.json).
          if (command === "omnia-icons") toggleOmniaIcons();
          // `herdr-app do gh44-omnia.omnia-icons-preview`: the Omnia icons dialog.
          if (command === "omnia-icons-preview") openOmniaIconsDialog();
          // `herdr-app do gh44-omnia.gh44-skills`: the gh44 skills dialog.
          if (command === "gh44-skills") openGh44Dialog();
          // `herdr-app do gh44-omnia.oncall-triage`: triage an issue by its link (bindable in keys.json).
          if (command === "oncall-triage") openOncallTriageDialog();
          // `herdr-app do gh44-omnia.oncall-start` / `gh44-omnia.oncall-stop`: go on or off call (bindable in keys.json).
          if (command === "oncall-start" || command === "oncall-stop") await this.switchOncall({ isOn: command === "oncall-start" });
          // ⌘Z in the Omnia layout (keys.json): the On-call Mark as seen undo, else gh44-agents' undo close.
          if (command === "undo") this.oncallView.handleUndoKey();
          if (command === "cleanup") await this.runCleanup(cx);
          // `herdr-app do gh44-omnia.setup-state` / `gh44-omnia.setup-apply`: setup.sh reads and sets the settings.
          if (command === "setup-state") await runSetupStep("state");
          if (command === "setup-apply") { await runSetupStep("apply"); cx.notify(); }
          // `herdr-app do gh44-omnia.demo-on` / `gh44-omnia.demo-off`, then ./reload.sh: made-up data for screenshots (data.js).
          if (command === "demo-on" || command === "demo-off") {
            setShared(DEMO_STORE, command === "demo-on");
            this.resetLoadedData();
            session.login = await loadGithubLogin();
          }
          if (command === "row-start" && pendingRowStart) {
            const { tab, rowId, skill } = pendingRowStart;
            pendingRowStart = null;
            this.visible[tab].find((r) => r.id === rowId)?.start({ skill, cx });
          }
          if (command === "row-action" && pendingRowAction) {
            const { tab, rowId, action } = pendingRowAction;
            pendingRowAction = null;
            const row = this.visible[tab].find((r) => r.id === rowId);
            if (row?.runAction) cx.spawn(async (/** @type {import("gpui-kit").Context} */ cx) => { await row.runAction({ action, cx }); cx.notify(); });
          }
          if (command === "edit-case" && pendingCaseEdit) {
            const edit = pendingCaseEdit;
            pendingCaseEdit = null;
            this.openCaseEditorFor(edit);
          }
          // A "needs you" notification clicked: its agent's tab.
          if (command === "agent-needs-you" && blockedAgent) focusAgent(blockedAgent);
          if (command === "row-run" && pendingRowRun) {
            const { tab, rowId } = pendingRowRun;
            pendingRowRun = null;
            this.visible[tab].find((r) => r.id === rowId)?.primary(cx);
          }
          if (command === "details" && pendingDetails) {
            const { tab, rowId } = pendingDetails;
            pendingDetails = null;
            this.visible[tab].find((r) => r.id === rowId)?.openDetails();
          }
          // The New agent box's Start for a row, without a lead: its pick, run as the row's own start.
          if (command === "start-row" && shared(ROW_START_STORE)) {
            const { rowId = null, ...start } = /** @type {Parameters<typeof runSkill>[0] & { rowId?: string | null }} */ (shared(ROW_START_STORE));
            setShared(ROW_START_STORE, null);
            cx.spawn(async (/** @type {import("gpui-kit").AsyncContext} */ cx) => {
              preparing.add(start.target.label);
              cx.notify();
              /** @type {string | null} */
              let folder = null;
              try {
                folder = await runSkill(start);
              } catch (error) {
                notify({ title: `Could not start ${start.target.label}`, body: toMessage(error), level: "error" });
              } finally {
                // A start with pasted images: the agents mod finds its agent by this folder.
                if (rowId) setShared(SHARED_KEYS.rowStarted, { id: rowId, folder });
                preparing.delete(start.target.label);
                cx.notify();
              }
            });
          }
          if (command === "start" && pendingStart) {
            const start = pendingStart;
            pendingStart = null;
            // Its own task, so the command loop keeps going while the branch is prepared.
            cx.spawn(async (cx) => {
              preparing.add(start.target.label);
              cx.notify();
              try {
                await runSkill(start);
                if (start.skill === ASK_ACTION) cx.timer.after(REFOCUS_AFTER_MENU_MS, () => selectTabNamed(getAskTabName(start.target)));
              } catch (error) {
                notify({ title: `Could not start ${start.target.label}`, body: toMessage(error), level: "error" });
              } finally {
                preparing.delete(start.target.label);
                cx.notify();
              }
            });
          }
          cx.notify();
        } catch (error) {
          notify({ title: `Omnia command "${command}" failed`, body: String(error), level: "error" });
        }
      }
    });
    if (!hasResumedOncall) {
      hasResumedOncall = true;
      cx.spawn(async () => {
        const r = await resumeOncall();
        if (r.status === "error") notify({ title: "Could not restart On-call", body: r.message, level: "warning" });
      });
    }
    cx.timer.every(TICK_MS, (cx) => this.tick(cx));
    this.tick(cx);
  }

  // A row's details closed with Esc (not by one of its actions), or the case editor closed: the
  // list takes the keyboard back.
  async close() {
    if (this.caseEditorDialog) await this.caseEditorDialog.close();
    if (this.rowDetailsDialog && !this.rowDetailsDialog.hasActed) run("gh44-omnia.focus");
  }

  /** @param {{ isOn: boolean }} params */
  async switchOncall({ isOn }) {
    const config = await loadOncallConfig();
    const r = isOn ? await startOncall(config) : await stopOncall(config);
    if (r.status === "success") notify({ title: isOn ? "You are on call" : "Off call", level: "info" });
    else notify({ title: isOn ? "Could not start On-call" : "Could not stop On-call", body: r.message, level: "warning" });
  }

  // One handler per event: the input may keep only one.
  createSearch({ placeholder, onChange = () => {}, onCommit = () => {} }) {
    const state = InputState.new({ placeholder });
    state.on("change", (_e, cx) => { onChange(); cx.notify(); });
    state.on("submit", (_e, cx) => { onCommit(cx); cx.notify(); });
    state.on("focus", (_e, cx) => { this.isSearchFocused = true; cx.notify(); });
    state.on("blur", (_e, cx) => { this.isSearchFocused = false; onCommit(cx); cx.notify(); });
    return state;
  }

  // Every second, no I/O unless needed: pick the cache keys for what is shown,
  // and fetch only what is missing or older than REFRESH_MS.
  tick(cx) {
    this.settingsView.tick(cx);
    this.watchAgents();
    this.oncallView.tick({ cx, isShown: isPanelShown() && currentTab() === "oncall" && !this.settingsView.isOpen });
    this.contextView.tick({ cx, isShown: isPanelShown() && currentTab() === "context" && !this.settingsView.isOpen, isHeadlineOn: getPanelSettings().shouldAutoHeadline });
    const folder = currentFolder();
    const isIdStale = repoIds.get(folder) === null && Date.now() - (repoCheckedAt.get(folder) ?? 0) > ERROR_RETRY_MS;
    if (folder !== this.folder || isIdStale) {
      this.folder = folder;
      if (!repoIds.has(folder) || isIdStale) {
        const machine = activeMachine();
        repoCheckedAt.set(folder, Date.now());
        cx.spawn(async (cx) => { repoIds.set(folder, await loadRepoId({ folder, machine })); this.tick(cx); });
        if (!repoIds.has(folder)) return;
      }
    }
    if (!repoIds.has(folder)) return;
    const repoId = repoIds.get(folder);

    // Another repo: refresh its cached list in the background. Opening the panel, worktrees
    // of the same repo and tab switches show the cache; it refreshes once older than REFRESH_MS.
    const isShown = isPanelShown();
    if (repoId !== this.repoId) this.shouldRevalidate = true;
    this.repoId = repoId;
    // Another worktree of the same repo has its own .claude skills.
    if (repoId !== session.repo.id || folder !== session.repo.folder) loadFocusedRepo({ cx, repoId, folder });

    const ln = getFilters(STORE.linear);
    const linearKey = `ln|${JSON.stringify(buildIssueFilter(ln))}`;
    // Back to a filter combination seen before: refresh its cached list if it's not recent.
    if (this.shouldRevalidate || linearKey !== this.linearKey) this.revalidate(linearKey);
    this.linearKey = linearKey;
    // Nothing is fetched while the panel is closed; opening it refreshes both tabs.
    if (isShown && getPanelSettings().shouldShowLinear) this.ensure({ cx, key: this.linearKey, load: () => loadIssues(ln) });
    // A hidden GitHub tab loads nothing of its own: no repo details, PRs, worktrees or prefetch.
    if (!getPanelSettings().shouldShowGithub) {
      this.shouldRevalidate = false;
      return;
    }

    // The repo's name (for the search query) and labels (for the Label filter), once per repo.
    // A failed name lookup is retried after ERROR_RETRY_MS instead of blocking the repo for good.
    const isNameStale = repoId && repoNames.get(repoId) === null && Date.now() - (repoNameCheckedAt.get(repoId) ?? 0) > ERROR_RETRY_MS;
    if (repoId && (!repoNames.has(repoId) || isNameStale)) {
      const machine = activeMachine();
      repoNames.set(repoId, null);
      repoNameCheckedAt.set(repoId, Date.now());
      cx.spawn(async (cx) => {
        repoNames.set(repoId, await loadRepoName({ folder, machine }));
        this.tick(cx);
      });
      return;
    }
    const repo = repoId ? repoNames.get(repoId) : null;
    if (repoId && !repo) return;
    // Labels and people only feed the filters, so they load after the PR list has started.
    if (!repoLabels.has(repoId)) {
      const machine = activeMachine();
      repoLabels.set(repoId, []);
      cx.spawn(async (cx) => {
        const [labels, users] = await Promise.all([loadRepoLabels({ folder, machine }), loadRepoUsers({ repo, machine })]);
        repoLabels.set(repoId, labels);
        repoUsers.set(repoId, users);
        requestAvatars({ people: users, cx });
        cx.notify();
      });
    }
    const org = repo?.split("/")[0];
    if (org && session.login && !orgTeams.has(org)) {
      orgTeams.set(org, []);
      const login = session.login;
      cx.spawn(async (cx) => { orgTeams.set(org, await loadOrgTeams({ org, login })); cx.notify(); });
    }
    if (Date.now() - this.searchChangedAt > SEARCH_DEBOUNCE_MS) this.committedSearch = this.githubSearch.value();
    this.githubQuery = repo ? buildPullRequestQuery({ repo, filters: getFilters(this.githubStore()), search: this.committedSearch }) : null;
    const githubKey = `gh|${repoId}|${this.githubQuery}`;
    if (githubKey !== this.githubKey) this.revalidate(githubKey);
    this.githubKey = githubKey;
    requestAvatars({ people: (cache.get(githubKey)?.result?.items ?? []).map((/** @type {PullRequestItem} */ pr) => ({ login: pr.author, avatarUrl: pr.authorAvatarUrl })), cx });
    // The repo's worktrees (to reuse a ticket's checkout) and which are merged (to clean up).
    const main = this.repoMain();
    if (isShown && repo && main) {
      const machine = activeMachine();
      this.ensure({
        cx, key: `wt|${repoId}`,
        load: async () => {
          const items = await loadWorktrees({ main, machine });
          // Only checkouts made for tickets: gh44's .worktrees/ and Herdr's worktree folder.
          const ours = items.filter((w) => w.path.startsWith(`${main}/.worktrees/`) || w.path.startsWith(`${home()}/.herdr/worktrees/`));
          return { status: "success", items, merged: await loadMergedWorktrees({ repo, main, worktrees: ours, machine }) };
        },
      });
    }
    if (this.shouldRevalidate) this.revalidate(this.githubKey);
    this.shouldRevalidate = false;
    const query = this.githubQuery;
    if (isShown) this.ensure({ cx, key: this.githubKey, load: () => (query ? loadPullRequests({ query }) : Promise.resolve({ status: "error", reason: "notRepo" })) });
    if (isShown && Date.now() - (session.prefetchedAt ?? 0) > PREFETCH_MS) this.prefetchOtherRepos(cx);
  }

  // The PR lists of the other repos with an open space, one after another in the background,
  // with each repo's saved filters and no search: a first switch to one shows its list at once.
  prefetchOtherRepos(cx) {
    session.prefetchedAt = Date.now();
    const shownRepoId = this.repoId;
    const targets = spaces().filter((sp) => sp.folder).map((sp) => ({ folder: sp.folder, machine: sp.machine }));
    cx.spawn(async () => {
      for (const { folder, machine } of targets) {
        if (!repoIds.has(folder)) repoIds.set(folder, await loadRepoId({ folder, machine }));
        const repoId = repoIds.get(folder);
        if (!repoId || repoId === shownRepoId) continue;
        if (!repoNames.get(repoId)) repoNames.set(repoId, await loadRepoName({ folder, machine }));
        const repo = repoNames.get(repoId);
        if (!repo) continue;
        const query = buildPullRequestQuery({ repo, filters: getFilters(`${STORE.github}|${repoId}`), search: "" });
        const key = `gh|${repoId}|${query}`;
        const entry = cache.get(key);
        if ((entry && Date.now() - entry.at < REFRESH_MS) || inflight.has(key)) continue;
        inflight.add(key);
        try {
          const result = await loadPullRequests({ query });
          if (result.status === "success") cacheSet(key, { result, at: Date.now() });
        } finally {
          inflight.delete(key);
        }
      }
    });
  }

  // The next page of PRs, added to the cached list.
  loadMore(cx) {
    const key = this.githubKey;
    const entry = cache.get(key);
    const moreKey = `${key}|more`;
    if (!entry?.result.hasMore || inflight.has(moreKey)) return;
    inflight.add(moreKey);
    cx.notify();
    const query = this.githubQuery;
    cx.spawn(async (cx) => {
      try {
        const next = await loadPullRequests({ query, after: entry.result.cursor });
        const current = cache.get(key);
        if (next.status === "success" && current?.result.status === "success") {
          const seen = new Set(current.result.items.map((pr) => pr.id));
          const items = [...current.result.items, ...next.items.filter((pr) => !seen.has(pr.id))];
          cacheSet(key, { ...current, result: { ...current.result, items, cursor: next.cursor, hasMore: next.hasMore } });
        }
      } finally {
        inflight.delete(moreKey);
        cx.notify();
      }
    });
  }

  // Mark a list stale so the next ensure refetches it in the background; the old list stays on screen.
  revalidate(key) {
    const entry = cache.get(key);
    if (entry && Date.now() - entry.at > MIN_REVALIDATE_MS) cacheSet(key, { ...entry, at: 0 });
  }

  ensure({ cx, key, load }) {
    const entry = cache.get(key);
    const maxAge = entry?.result.status === "error" ? ERROR_RETRY_MS : REFRESH_MS;
    if ((entry && Date.now() - entry.at < maxAge) || inflight.has(key)) return;
    inflight.add(key);
    // A throw anywhere below still clears the key, so the spinner can't stick.
    try {
      cx.notify();
      cx.spawn(async (cx) => {
        try {
          /** @type {{ status: string, reason?: string, message?: string }} */
          let result;
          try {
            result = await load();
          } catch (error) {
            // A loader that throws shows as a failed load, retried after ERROR_RETRY_MS.
            result = { status: "error", reason: "failed", message: toMessage(error) };
          }
          // A failed refresh keeps the last good list on screen.
          const keepOld = result.status !== "success" && entry?.result.status === "success";
          cacheSet(key, { result: keepOld ? entry.result : result, at: Date.now() });
          if (result.status === "success" && key.startsWith("ln|") && session.meta.status !== "success") this.loadMeta(cx);
        } finally {
          inflight.delete(key);
          cx.notify();
        }
      });
    } catch (error) {
      inflight.delete(key);
      throw error;
    }
  }

  loadMeta(cx) {
    if (session.meta.status === "loading") return;
    session.meta = { ...session.meta, status: "loading" };
    const load = ++metaLoad;
    cx.spawn(async (cx) => {
      let meta;
      try {
        const result = await loadLinearMeta();
        meta = result.status === "success" ? result : { ...result, teams: [], projects: [] };
      } catch (error) {
        meta = { status: "error", reason: "failed", message: toMessage(error), teams: [], projects: [] };
      }
      // A load started before a key change answers for the old key.
      if (load !== metaLoad) return;
      session.meta = meta;
      cx.notify();
    });
  }

  handleRefresh(cx) {
    for (const key of [this.githubKey, this.linearKey]) {
      const entry = cache.get(key);
      if (entry) cacheSet(key, { ...entry, at: 0 });
    }
    if (getPanelSettings().shouldShowLinear) this.loadMeta(cx);
    if (currentTab() === "context") this.contextView.refresh();
    this.tick(cx);
  }

  handleKey(e, cx) {
    if (this.settingsView.isTyping()) return;
    if (this.settingsView.isOpen) {
      if (e.key === "escape") { this.settingsView.close(); cx.stop_propagation(); cx.notify(); }
      return;
    }
    if (this.isSearchFocused) {
      if (e.key === "escape" || e.key === "enter") { this.handle.focus(); cx.stop_propagation(); cx.notify(); }
      return;
    }
    // The On-call list's selection keys (Esc, cmd+A) go first: cmd+A carries a modifier.
    if (currentTab() === "oncall" && this.oncallView.handleKey(e)) {
      cx.stop_propagation();
      cx.notify();
      return;
    }
    if (e.modifiers.control || e.modifiers.platform || e.modifiers.alt) return;
    const tab = currentTab();
    const rows = this.visible[tab];
    const at = rows.findIndex((r) => r.id === this.selected[tab]);
    const row = rows[at];
    const move = (step) => {
      if (rows.length === 0) return;
      const from = at === -1 ? (step > 0 ? -1 : rows.length) : at;
      const next = rows[Math.max(0, Math.min(rows.length - 1, from + step))];
      this.selected[tab] = next.id;
      this.scroll.scroll_to_item(next.index);
    };
    switch (e.key) {
      case "j": case "down": move(1); break;
      case "k": case "up": move(-1); break;
      case "enter": row?.primary(cx); break;
      case "space": row?.openDetails(); break;
      case "o": if (row?.url) cx.open_url(row.url); break;
      case "/": this.searchFor(tab)?.focus(); break;
      case "1": if (getPanelSettings().shouldShowGithub) setShared(STORE.tab, "github"); break;
      case "2": if (getPanelSettings().shouldShowLinear) setShared(STORE.tab, "linear"); break;
      case "3": if (getPanelSettings().shouldShowOncall) setShared(STORE.tab, "oncall"); break;
      case "4": if (getPanelSettings().shouldShowContext) setShared(STORE.tab, "context"); break;
      default: {
        // Keys start only the row's suggested skills (the menu shows them with their key); others do nothing.
        // An Overview row's keys are its case's (a PR's GitHub ones, a ticket's Linear ones).
        const keyTab = row?.caseTab ?? (tab === "context" ? null : tab);
        const skill = row && keyTab ? getKeySkills({ skills: getRowSkills(), tab: keyTab, actions: row.actions })[e.key] : undefined;
        if (!skill) return;
        row.start({ skill, cx });
      }
    }
    cx.stop_propagation();
    cx.notify();
  }

  // ---------- shared pieces ----------

  // [Review: me + teams ▾ | search...] like GitHub's search box with its scope picker, and under
  // it (a General setting) the filters in use as chips. The picker also lists the saved sets.
  searchRow({ store, scopeDef, state, defs }) {
    const t = theme();
    const filters = getFilters(store);
    const value = filters[scopeDef.field];
    const scopeLabel = scopeDef.options.find((o) => o.value === value)?.label ?? "";
    const activeSet = findActiveSet({ sets: getSavedSets(store), filters, defaults: defaultsFor(store) });
    const search = h_flex().h(30).items_center().rounded(6).border(1).border_color(this.isSearchFocused ? t.accent : t.input).bg(t.background).overflow_hidden()
      .child(h_flex().id(`scope-${scopeDef.field}`).h_full().max_w(SCOPE_PICKER_MAX_WIDTH).px(8).gap(4).items_center().flex_none().cursor_pointer()
        .text_size(12).text_color(t.foreground).bg(t.raised).hover((s) => s.bg(t.hover))
        .on_mouse_down("left", pressMenuButton)
        .on_click(() => openMenu({ store, groups: [scopeDef, ...savedSetGroups(store)], align: "left" }))
        .tooltip(activeSet ? `★ ${activeSet.name}` : scopeLabel)
        .child(div().min_w(0).truncate().child(activeSet ? `★ ${activeSet.name}` : scopeLabel))
        .child(svg(icon("chevron")).size(12).flex_none().text_color(t.muted)))
      .child(div().w(1).h_full().bg(t.border))
      .child(h_flex().flex_1().min_w(0).px(8).gap(6).items_center()
        .child(svg(icon("search")).size(13).text_color(t.dim))
        .child(Input.new(state).flex_1().text_size(12).text_color(t.foreground))
        .child(this.clearButton({ id: `clear-${scopeDef.field}`, state, onClear: (cx) => { this.searchChangedAt = 0; this.tick(cx); } })))
      .child(div().w(1).h_full().bg(t.border))
      .child(this.filtersButton({ store, defs, scopeLabel }));
    const chips = getFilterChips({ defs, filters, defaults: defaultsFor(store) });
    if (!getPanelSettings().shouldShowFilterChips || chips.length === 0) return search;
    return v_flex().gap(6).child(search).child(this.filterChipRow({ store, chips, defs, scopeLabel }));
  }

  // [Team is FE ✕][CI is failing ✕] +   Clear: scrolls sideways when it overflows. A chip
  // opens its filter's options; ✕ resets it; + opens every filter.
  /** @param {{ store: string, chips: import("./saved-filters.js").FilterChip[], defs: any[], scopeLabel: string }} params */
  filterChipRow({ store, chips, defs, scopeLabel }) {
    const t = theme();
    const textButton = (/** @type {string} */ id, /** @type {string} */ label, /** @type {() => void} */ onClick) => div().id(id).h(22).px(6).flex().flex_none().items_center().rounded(5)
      .text_size(11.5).text_color(t.muted).cursor_pointer().hover((s) => s.bg(t.hover).text_color(t.foreground))
      .on_mouse_down("left", pressMenuButton).on_click(onClick).child(label);
    const chip = (/** @type {import("./saved-filters.js").FilterChip} */ c) => {
      const def = defs.find((d) => d.field === c.field);
      return h_flex().id(`chip-${c.field}`).h(22).flex_none().items_center().rounded(5).border(1).border_color(t.border).bg(t.raised).text_size(11.5).overflow_hidden()
        .child(h_flex().id(`chip-${c.field}-open`).h_full().pl(7).pr(5).gap(4).items_center().cursor_pointer().hover((s) => s.bg(t.hover))
          .on_mouse_down("left", pressMenuButton)
          .on_click(() => { if (def) openMenu({ store, groups: [def], align: "left" }); })
          .child(div().text_color(t.muted).child(c.title))
          .child(div().text_color(t.dim).child("is"))
          .child(div().text_color(t.foreground).child(c.text)))
        .child(div().id(`chip-${c.field}-remove`).h_full().px(4).flex().items_center().cursor_pointer().border_l(1).border_color(t.border)
          .text_color(t.dim).hover((s) => s.bg(t.hover).text_color(t.foreground)).tooltip(`Clear ${c.title}`)
          .on_click(() => patchFilters({ store, patch: { [c.field]: defaultsFor(store)[c.field] } }))
          .child(svg(icon("x")).size(10)));
    };
    return h_flex().gap(6).items_center()
      .child(h_flex().id(`chips-row-${tabOfStore(store)}`).flex_1().min_w(0).gap(5).items_center().overflow_x_scrollbar()
        .children(chips.map(chip))
        .child(textButton(`chips-add-${tabOfStore(store)}`, "+", () => openMenu({ store, groups: defs, isFilterList: true, align: "left", saveContext: { scopeLabel, defs } }))))
      .child(textButton(`chips-clear-${tabOfStore(store)}`, "Clear", () => patchFilters({ store, patch: Object.fromEntries(defs.map((d) => [d.field, defaultsFor(store)[d.field]])) })));
  }

  // An X at the end of a search box with text: empties it and keeps the keyboard in it.
  clearButton({ id, state, onClear }) {
    const t = theme();
    if (!state.value()) return div();
    return div().id(id).size(18).flex_none().flex().items_center().justify_center().rounded(4).cursor_pointer()
      .text_color(t.dim).hover((s) => s.bg(t.hover).text_color(t.foreground)).tooltip("Clear")
      .on_click((_e, cx) => {
        state.set_value("");
        state.focus();
        onClear(cx);
        cx.notify();
      })
      .child(svg(icon("x")).size(12));
  }

  // [≡ Filters ②]: every filter in one popover, with search, Clear and Save.
  filtersButton({ store, defs, scopeLabel }) {
    const t = theme();
    const count = defs.reduce((sum, def) => sum + countPicked({ store, def }), 0);
    const isOn = count > 0;
    return h_flex().id(`filters-${store}`).h_full().px(8).gap(5).items_center().flex_none().cursor_pointer().text_size(12)
      .text_color(isOn ? t.foreground : t.muted).hover((s) => s.bg(t.hover).text_color(t.foreground))
      .on_mouse_down("left", pressMenuButton)
      .on_click(() => openMenu({ store, groups: defs, isFilterList: true, align: "right", saveContext: { scopeLabel, defs } }))
      .child(svg(icon("filter")).size(13))
      .child("Filters")
      .when(isOn, (el) => el.child(div().px(5).rounded(8).bg(t.accent).text_color(t.accent_foreground).text_size(10.5).child(String(count))));
  }

  // A detail on a row: icon and text in its tone, on a raised surface. With a url it opens that page
  // (onOpen, when given, opens it instead: an Overview link opens in its app).
  // `content` builds custom inner content; a function, since one chip can be drawn in two places.
  chip({ id, label = null, content = null, tone = "quiet", iconName = null, tip = null, isMono = false, url = null, onOpen = null }) {
    const t = theme();
    const color = palette(t)[tone];
    return h_flex().id(`chip-${id}`).flex_none().max_w(220).h(20).px(6).gap(4).items_center().rounded(5).bg(t.raised)
      .text_size(11).text_color(color)
      .when(Boolean(tip), (el) => el.tooltip(tip))
      // Hover fills it one step stronger: t.hover sits below t.raised and would empty the chip.
      .when(Boolean(url), (el) => el.cursor_pointer().hover((s) => s.bg(t.border).text_color(t.foreground))
        .on_mouse_down("left", stop).on_click((_e, cx) => {
          cx.stop_propagation();
          if (onOpen) onOpen(cx);
          else cx.open_url(url);
        }))
      .when(Boolean(iconName), (el) => el.child(svg(icon(iconName)).size(11).flex_none().text_color(color)))
      .child(content ? content() : div().truncate().when(isMono, (el) => el.font_family(MONO_FONT)).child(label));
  }

  // One label: its chip, with a dot in the repo's or team's color.
  /** @param {{ id: string, name: string, color?: string }} params */
  labelChip({ id, name, color }) {
    const content = () => h_flex().min_w(0).gap(5).items_center()
      .child(div().flex_none().size(7).rounded(4).bg(color ?? theme().dim))
      .child(div().truncate().child(name));
    return { id, content, tone: "neutral" };
  }

  // "Ana Arrastia (ana)" from the repo's people, else the login.
  /** @param {string} login */
  personName(login) {
    const name = (repoUsers.get(this.repoId) ?? []).find((/** @type {{ login: string, name: string }} */ u) => u.login === login)?.name;
    return name ? `${name} (${login})` : login;
  }

  // A strip's one meta line: every item a chip, left to right (the author, the refs, the facts, the
  // labels), in importance order. As many as fit show; the rest show as "+N", and hovering it shows them.
  /** @param {{ id: string, refs: { text: string, url: string | null, tip: string, onOpen?: (cx: import("gpui-kit").Context) => void }[], facts: string[], labels?: string[], labelColors?: Record<string, string>, author?: { login: string, tip: string } | null }} params */
  metaLine({ id, refs, facts, labels = [], labelColors = {}, author = null }) {
    const t = theme();
    const colors = palette(t);
    /** @param {import("./row-action.js").FactPart} part */
    const toColor = (part) => (part.tone ? colors[part.tone] ?? t.dim : t.muted);
    /** @typedef {{ key: string, width: number, render: () => any }} MetaChip */
    /** @type {MetaChip[]} */
    const chips = [
      ...(author ? [{
        key: "author", width: getChipWidth({ text: author.login, extra: AVATAR_SIZE + AVATAR_CHIP_GAP }),
        render: () => personChip({ id: `${id}-author`, login: author.login, tip: author.tip }),
      }] : []),
      ...refs.map((r) => ({
        key: `ref-${r.text}`, width: getChipWidth({ text: r.text }),
        render: () => this.chip({ id: `${id}-ref-${r.text}`, label: r.text, isMono: true, tip: r.tip, url: r.url, onOpen: r.onOpen ?? null }),
      })),
      ...facts.map((fact) => {
        const parts = getFactParts(fact);
        return {
          key: `fact-${fact}`, width: getChipWidth({ text: fact }),
          render: () => this.chip({
            id: `${id}-fact-${fact}`,
            content: () => h_flex().gap(4).children(parts.map((part) => div().whitespace_nowrap().text_color(toColor(part)).child(part.text))),
          }),
        };
      }),
      ...labels.map((name) => ({
        key: `label-${name}`, width: getChipWidth({ text: name, extra: LABEL_DOT_WIDTH }),
        render: () => this.chip(this.labelChip({ id: `${id}-label-${name}`, name, color: labelColors[name] })),
      })),
    ];
    // Unmeasured (the first frame): all show, and the line clips until its width is known.
    const width = this.metaWidths.get(id);
    const count = width === undefined ? chips.length : getFittingCount({ widths: chips.map((c) => c.width), width });
    const hidden = chips.slice(count);
    const card = () => h_flex().max_w(HOVER_CARD_WIDTH).p(6).gap(4).flex_wrap().rounded(6).bg(t.popover).border(1).border_color(t.border)
      .children(hidden.map((c) => c.render()));
    return h_flex().id(`${id}-meta`).w_full().min_w(0).gap(4).items_center().overflow_hidden()
      .on_size_change((size, cx) => {
        const next = toLogicalPx(size.width);
        if (this.metaWidths.get(id) === next) return;
        this.metaWidths.set(id, next);
        cx.notify();
      })
      .children(chips.slice(0, count).map((c) => c.render()))
      .when(hidden.length > 0, (el) => el.child(HoverCard.new(`${id}-meta-card`).open_delay(HOVER_CARD_DELAY_MS).anchor("top_left")
        .trigger(this.chip({ id: `${id}-more`, label: `+${hidden.length}` })).content(card())));
  }

  // A strip: the holder end in its group's tone with a state glyph, the title over one meta line,
  // and the action column with the split button.
  /**
   * @param {{ id: string, holder: { tone: string, icon: string, tip: string, family?: import("./crew.js").FamilyKind }, title: string, isTitleDim?: boolean, meta: any,
   *   primary: StripPrimary, menu: Record<string, any> | null, openDetails: () => void, select?: StripSelect | null }} params
   */
  strip({ id, holder, title, isTitleDim = false, meta, primary, menu, openDetails, select = null }) {
    const t = theme();
    const tab = currentTab();
    const isSelected = this.selected[tab] === id;
    const isPicked = Boolean(select?.isSelected);
    const look = holderLook({ t, tone: holder.tone });
    const pickedLook = selectedRowLook({ t });
    const isClickOpening = getPanelSettings().rowClick === "details";
    // While rows are picked a click toggles: the row shows as clickable then too.
    const isClickable = isClickOpening || Boolean(select?.isBoxShown);
    const rowBorder = isSelected ? t.input : t.border;
    /** @param {{ modifiers: import("gpui-kit").Modifiers, isOnBox: boolean, cx: import("gpui-kit").Context }} params */
    const handleClick = ({ modifiers, isOnBox, cx }) => {
      this.handle.focus();
      if (select?.onClick({ modifiers, isOnBox })) {
        cx.notify();
        return;
      }
      this.selected[tab] = id;
      if (isClickOpening) openDetails();
      cx.notify();
    };
    const getHolderGlyph = () => {
      // The checkbox takes the glyph's slot: in the glyph's ink on a toned holder, the accent on a quiet one once picked.
      if (select?.isBoxShown) {
        const quietBoxColor = isPicked ? t.accent : t.muted;
        return svg(icon(isPicked ? "checkbox-checked" : "checkbox")).size(HOLDER_BOX_SIZE).text_color(isNeutralTone(holder.tone) ? quietBoxColor : look.glyph);
      }
      // With Omnia icons, a link's holder shows its family icon (crew.js) in its own colour.
      return holder.family && isOmniaIconsShown()
        ? familyIcon(t, { kind: holder.family, tier: "row" })
        : svg(icon(holder.icon)).size(HOLDER_GLYPH_SIZE).text_color(look.glyph);
    };
    return h_flex().id(`row-${id}`).flex_none().mx(GUTTER - 4).mb(3).min_h(STRIP_MIN_HEIGHT).rounded(4).overflow_hidden()
      .bg(isPicked ? pickedLook.bg : t.popover).border(1).border_color(isPicked ? pickedLook.border : rowBorder)
      // A click opens the row's details, or toggles it while rows are picked: it shows as clickable.
      .when(isClickable, (el) => el.cursor_pointer().hover((s) => s.bg(isPicked ? pickedLook.hoverBg : t.hover)))
      .when(select !== null, (el) => el.on_hover((isHovered, cx) => select?.onHover({ isHovered, cx })))
      .on_click((e, cx) => handleClick({ modifiers: e.modifiers, isOnBox: false, cx }))
      .child(div().id(`holder-${id}`).w(HOLDER_WIDTH).flex_none().self_stretch().flex().items_center().justify_center().bg(look.bg)
        .tooltip(select?.isBoxShown ? `${isPicked ? "Deselect" : "Select"} · ${holder.tip}` : holder.tip)
        .when(select !== null, (el) => el.on_click((e, cx) => { cx.stop_propagation(); handleClick({ modifiers: e.modifiers, isOnBox: true, cx }); }))
        .child(getHolderGlyph()))
      .child(v_flex().flex_1().min_w(0).px(10).py(6).gap(2).justify_center()
        .child(div().truncate().text_size(13.5).font_medium().text_color(isTitleDim ? t.muted : t.foreground).child(title))
        .child(meta))
      // As wide as its button (up to ACTION_COLUMN_WIDTH), so a short one leaves no gap after the title.
      .child(h_flex().max_w(ACTION_COLUMN_WIDTH).flex_none().self_stretch().px(8).items_center().justify_end()
        .border_l(1).border_color(t.border)
        .child(this.stripButton({ id: `run-${id}`, primary, menu })));
  }

  // [▶ review | ▾] in a strip: the main part runs the row's main action, ▾ opens its menu.
  // Filled for a step to take, outlined for an agent or a link, red when an agent needs you.
  // The row's agent shows in an agent's button itself: its mark leads (spinning while it works, a check
  // once done, a ring while idle) and how long it has worked or waited follows the label. A filled
  // button (a step to take) keeps its own icon; the tooltip still says the agent's status.
  // isDisabled: dimmed and not clickable; no menu: no ▾.
  /** @param {{ id: string, primary: StripPrimary, menu: Record<string, any> | null }} params */
  stripButton({ id, primary, menu }) {
    const t = theme();
    const look = splitButtonLook({ t, style: primary.style });
    const status = primary.status;
    // On a filled button the mark takes the button's ink; on a quiet one, the agent's color.
    const statusColor = status && primary.style === "quiet" ? t[status.tone] ?? look.text : look.text;
    const isAgentMark = primary.style === "quiet" || status?.tone === "blocked";
    const getMark = () => {
      if (primary.isLoading) return svg(SPINNER_ICON).size(11).flex_none().text_color(look.text).spin(SPINNER_PERIOD_MS);
      switch (isAgentMark ? status?.tone : undefined) {
        case "working": return svg(SPINNER_ICON).size(11).flex_none().text_color(statusColor).spin(SPINNER_PERIOD_MS);
        case "blocked": return svg(icon("alert")).size(11).flex_none().text_color(statusColor);
        case "done": return svg(icon("check")).size(11).flex_none().text_color(statusColor);
        case "idle": return div().size(IDLE_RING_SIZE).mx(1.5).flex_none().rounded(IDLE_RING_SIZE).border(1.5).border_color(t.dim);
        default: return svg(icon(primary.icon)).size(11).flex_none().text_color(look.text);
      }
    };
    const elapsed = isAgentMark ? status?.elapsed ?? null : null;
    const tip = status ? `Agent ${status.text}${status.elapsed ? ` for ${status.elapsed}` : ""}. ${primary.tip}` : primary.tip;
    return h_flex().id(id).max_w_full().h(SPLIT_BUTTON_HEIGHT).flex_none().items_center().rounded(6).overflow_hidden()
      .bg(look.bg).border(1).border_color(look.border).text_size(12).font_medium().text_color(look.text)
      .when(Boolean(primary.isDisabled), (el) => el.opacity(DISABLED_OPACITY))
      .child(h_flex().id(`${id}-run`).min_w(0).h_full().pl(7).pr(6).gap(5).items_center().tooltip(tip)
        .when(!primary.isDisabled, (el) => el.cursor_pointer().hover((s) => s.bg(look.hover))
          .on_mouse_down("left", pressMenuButton).on_click((_e, cx) => { cx.stop_propagation(); primary.run(cx); }))
        .child(getMark())
        .child(div().min_w(0).truncate().child(primary.label))
        .when(elapsed !== null, (el) => el.child(div().flex_none().font_family(MONO_FONT).text_size(11).font_normal().opacity(0.7).child(elapsed ?? ""))))
      .when(menu !== null, (el) => el
        .child(div().w(1).h_full().flex_none().bg(look.divider))
        .child(div().id(`${id}-more`).h_full().px(4).flex_none().flex().items_center().cursor_pointer()
          .hover((s) => s.bg(look.hover))
          .on_mouse_down("left", pressMenuButton).on_click((_e, cx) => { cx.stop_propagation(); if (menu) openMenu(menu); })
          .child(svg(icon("chevron")).size(12))));
  }

  // A group's header: chevron, name and count, quiet above its strips (their holders carry the tone).
  // Clicking it collapses or expands the group.
  /** @param {{ id: string, label: string, count: number }} params */
  listHeader({ id, label, count }) {
    const t = theme();
    const isClosed = isCollapsed(id);
    return h_flex().id(`grp-${id}`).flex_none().mx(GUTTER - 4).mt(10).mb(5).px(2).h(22).gap(6).items_center().rounded(4).cursor_pointer()
      .text_color(t.muted).hover((s) => s.text_color(t.foreground))
      .tooltip(isClosed ? "Show this group" : "Hide this group")
      .on_click((_e, cx) => { toggleCollapsed(id); cx.notify(); })
      .child(svg(icon(isClosed ? "chevron-right" : "chevron")).size(11).flex_none().text_color(t.dim))
      .child(div().text_size(12).font_semibold().child(label))
      .child(div().text_size(11).font_family(MONO_FONT).text_color(t.dim).child(String(count)));
  }

  message({ title, body, action }) {
    const t = theme();
    return v_flex().p(16).gap(8).items_center().text_size(12.5)
      .child(div().text_color(t.foreground).child(title))
      .when(Boolean(body), (el) => el.child(div().text_color(t.dim).child(body)))
      .when(Boolean(action), (el) => el.child(div().id(`msg-${action.label}`).h(26).px(10).flex().items_center().rounded(6)
        .border(1).border_color(t.accent).text_color(t.foreground).cursor_pointer().hover((s) => s.bg(t.hover))
        .on_click((_e, cx) => action.onClick(cx)).child(action.label)));
  }

  skeleton() {
    const t = theme();
    const bar = (isFull) => div().h(10).when(isFull, (el) => el.w_full()).when(!isFull, (el) => el.w(140)).rounded(4)
      .bg(t.raised).loop("opacity", { from: 0.4, to: 1, period: 1200 });
    return v_flex().p(10).gap(14).children(Array.from({ length: SKELETON_ROWS }, (_, i) =>
      v_flex().id(`sk-${i}`).gap(7).child(bar(true)).child(bar(false))));
  }

  // Error, first-load and empty states; null when there are rows to show.
  listState({ source, label, shownCount, hasFilters, onClear }) {
    if (!source) return this.skeleton();
    if (source.status === "error") {
      if (source.reason === "auth" && label === "Linear") return this.settingsView.linearConnect(source.message);
      if (source.reason === "auth") {
        const argv = ["gh", "auth", "login"];
        return this.message({ title: `${label} CLI is not logged in`, body: `Runs \`${argv.join(" ")}\` in a new tab.`, action: { label: "Log in", onClick: () => run("tab.new", { name: `${label} login`, argv }) } });
      }
      if (source.reason === "notRepo") return this.message({ title: "Not a GitHub repo", body: `${this.folder ?? "No folder"} is not inside a repo. Focus a terminal in one.` });
      return this.message({ title: `${label} failed to load`, body: source.message, action: { label: "Retry", onClick: (cx) => this.handleRefresh(cx) } });
    }
    if (shownCount > 0) return null;
    return hasFilters
      ? this.message({ title: "Nothing matches these filters", action: { label: "Clear filters", onClick: onClear } })
      : this.message({ title: "Nothing here", body: "No open items for this view." });
  }

  note({ id, text, action }) {
    const t = theme();
    return h_flex().id(id).flex_none().px(10).py(8).gap(6).text_size(11.5).text_color(t.dim)
      .child(text)
      .when(Boolean(action), (el) => el.child(div().id(`${id}-action`).text_color(t.accent).cursor_pointer()
        .on_click((_e, cx) => action.onClick(cx)).child(action.label)));
  }

  // The end of a paged list, centered: a "Load 30 more" button over "30 of 142".
  // While a page loads, the button shows a spinner and does nothing.
  loadMoreFooter({ shown, total, hasMore }) {
    const t = theme();
    const isLoading = inflight.has(`${this.githubKey}|more`);
    const next = Math.min(PAGE_SIZE, total - shown);
    const button = h_flex().id("gh-load-more").h(30).px(14).gap(6).items_center().rounded(6).text_size(12.5)
      .border(1).border_color(t.border).bg(t.raised).text_color(isLoading ? t.muted : t.foreground)
      .when(!isLoading, (el) => el.cursor_pointer().hover((s) => s.bg(t.hover)).on_click((_e, cx) => this.loadMore(cx)))
      .child(isLoading
        ? svg(SPINNER_ICON).size(12).text_color(t.working).spin(SPINNER_PERIOD_MS)
        : svg(icon("chevron")).size(12).text_color(t.muted))
      .child(isLoading ? "Loading…" : `Load ${next} more`);
    return v_flex().id("gh-more").flex_none().py(14).gap(6).items_center()
      .when(hasMore, (el) => el.child(button))
      .child(div().text_size(11).text_color(t.dim).child(`${shown} of ${total}`));
  }

  // A scrolling list whose direct children are the rows, so the keyboard can scroll to one.
  // An empty, loading or failed list shows its state below the notes, so a note like the
  // merged worktrees one still shows on a tab with no rows.
  list({ id, state, notes, entries }) {
    return v_flex().id(id).flex_1().min_h(0).overflow_y_scrollbar().track_scroll(this.scroll)
      .on_mouse_down("left", () => this.handle.focus())
      .children(state ? [...notes, state] : entries);
  }

  // The row's main action (row-action.js) with what it runs. afterDone: its case's, for a done agent.
  /**
   * @param {{
   *   agent: ReturnType<typeof findAgentFor>, branch: string | null, skill: string | null, target: { ref: string, label: string, worktree?: string },
   *   link: { icon: string, label: string, url: string }, place: import("./row-action.js").RunPlace, isBackground?: boolean,
   *   isMergeReady?: boolean, afterDone?: import("./settings.js").AfterDone, links?: import("./row-action.js").RowLinkEntry[],
   *   start: (params: { skill: string, cx: import("gpui-kit").Context }) => void, runsInAgent?: boolean,
   * }} params
   */
  primaryFor({ agent, branch, skill, target, link, place, isBackground = false, isMergeReady = false, afterDone = null, links = [], start, runsInAgent = false }) {
    const space = findSpaceOnBranch(branch);
    const action = getRowAction({
      isPreparing: preparing.has(target.label), agent: toRowAgent(agent),
      spaceName: space?.name ?? null, isMergeReady, skill, link, place, isBackground, target, afterDone, links, runsInAgent,
    });
    /** @returns {(cx: import("gpui-kit").Context) => void} */
    const toRun = () => {
      switch (action.kind) {
        case "preparing": return () => {};
        case "agent": return () => focusAgent(agent);
        case "merge": return (cx) => cx.open_url(link.url);
        case "link": return (cx) => cx.open_url(action.url ?? link.url);
        case "nudge": return (cx) => start({ skill: action.skill ?? NUDGE_ENTRY, cx });
        case "resume": return () => run("space.select", { id: space.id });
        case "skill": return (cx) => { if (action.skill) start({ skill: action.skill, cx }); };
        default: {
          /** @type {never} */
          const unknownKind = action.kind;
          return unknownKind;
        }
      }
    };
    return { ...action, run: toRun() };
  }

  githubStore() {
    return `${STORE.github}|${this.repoId ?? "none"}`;
  }

  // Forgets everything loaded, so the next tick loads it again (after demo mode switches).
  resetLoadedData() {
    for (const map of [cache, repoIds, repoCheckedAt, repoNames, repoLabels, repoUsers, repoNameCheckedAt, orgTeams]) map.clear();
    session.login = null;
    session.repo = { id: null, folder: null, name: null, skills: null };
    this.folder = null;
    this.repoId = null;
    this.githubKey = null;
    this.linearKey = null;
  }

  // Where a branch is checked out: a space on it (it may be in another repo), else one of the
  // focused repo's worktrees. null: nowhere known.
  /** @param {string | null} branch @returns {string | null} */
  worktreeFor(branch) {
    if (!branch) return null;
    const space = spaces().find((sp) => sp.branch === branch);
    return space?.folder ?? (cache.get(`wt|${this.repoId}`)?.result.items ?? []).find((w) => w.branch === branch)?.path ?? null;
  }

  // A ticket's branch (worktree-path.js getTicketBranch): thu-123, or Linear's long one if only it is checked out.
  /** @param {IssueItem} issue @returns {string} */
  ticketBranch(issue) {
    return getTicketBranch({ identifier: issue.identifier, linearBranch: issue.branch, isCheckedOut: (b) => Boolean(this.worktreeFor(b)) });
  }

  // The repo's main checkout (the folder holding the shared .git), for new worktrees.
  repoMain() {
    return this.repoId?.endsWith("/.git") ? this.repoId.slice(0, -"/.git".length) : null;
  }

  // Merged worktrees, at the top of the GitHub list: a banner with Clean up all and ✕, which expands
  // to one row per worktree with its own Remove. ✕ hides it until another worktree merges.
  cleanupNote() {
    const t = theme();
    // Alpha suffixes below need a 6-digit hex; every shipped theme has one for done.
    const done = t.done ?? t.accent;
    const merged = cache.get(`wt|${this.repoId}`)?.result.merged ?? [];
    const saved = shared(STORE.dismissedMerged);
    const dismissed = new Set(Array.isArray(saved) ? saved : []);
    if (merged.length === 0 || merged.every((w) => dismissed.has(w.path))) return [];
    const count = merged.length;
    const handleDismiss = (cx) => {
      // Only paths still merged are kept, so the list stays short.
      setShared(STORE.dismissedMerged, merged.map((w) => w.path));
      cx.notify();
    };
    const handleToggle = (cx) => { this.isMergedOpen = !this.isMergedOpen; cx.notify(); };
    const rose = t.blocked ?? t.accent;
    // Rows use the full width: the icon starts at the left edge, Remove ends at the right edge.
    const button = ({ id, label, variant, onClick }) => div().id(id).flex_none().w(88).h(24).flex().items_center().justify_center()
      .rounded(6).text_size(12).font_semibold().cursor_pointer()
      .when(variant === "primary", (el) => el.bg(done).text_color(t.solid_foreground ?? t.background).hover((s) => s.bg(done + "e6")))
      .on_click((_e, cx) => { cx.stop_propagation(); onClick(cx); })
      .child(label);
    // One 36px line, open or closed, so nothing moves on expand.
    const head = h_flex().id("wt-merged-head").h(36).px(10).gap(8).items_center().cursor_pointer()
      .tooltip(this.isMergedOpen ? "Hide the list" : "Show each worktree")
      .on_click((_e, cx) => handleToggle(cx))
      .child(svg(icon(this.isMergedOpen ? "chevron" : "chevron-right")).size(12).flex_none().text_color(done))
      .child(svg(icon("branch")).size(15).flex_none().text_color(done))
      .child(div().flex_1().min_w(0).truncate().text_size(12.5).font_semibold().text_color(t.foreground)
        .child(`${count} worktree${count === 1 ? " is" : "s are"} merged`))
      .child(merged.some((w) => removing.has(w.path))
        ? h_flex().id("wt-merged-all").flex_none().w(88).h(24).gap(6).items_center().justify_center().rounded(6)
          .bg(done + "33").text_size(12).font_semibold().text_color(done)
          .child(svg(SPINNER_ICON).size(12).spin(SPINNER_PERIOD_MS)).child("Removing")
        : button({ id: "wt-merged-all", label: count === 1 ? "Clean up" : "Clean up all", variant: "primary", onClick: () => this.openCleanup(merged) }))
      .child(div().id("wt-merged-dismiss").flex_none().size(24).flex().items_center().justify_center().rounded(6).cursor_pointer()
        .text_color(t.dim).hover((s) => s.bg(t.hover).text_color(t.foreground)).tooltip("Hide until another worktree merges")
        .on_click((_e, cx) => { cx.stop_propagation(); handleDismiss(cx); })
        .child(svg(icon("x")).size(13)));
    // A ref that opens its page; plain text when its URL isn't known.
    /** @param {{ id: string, text: string, url: string | null, tip: string, base: ReturnType<typeof div> }} params */
    const link = ({ id, text, url, tip, base }) => (url
      ? base.id(id).flex_none().cursor_pointer().hover((s) => s.text_color(t.accent)).tooltip(tip)
        .on_mouse_down("left", stop).on_click((_e, cx) => { cx.stop_propagation(); cx.open_url(url); }).child(text)
      : base.flex_none().child(text));
    const row = (w) => {
      const { key, title } = worktreeName(w);
      return h_flex().id(`wt-merged-${w.path}`).h(34).px(10).gap(8).items_center().border_t(1).border_color(done + "40")
        .child(svg(icon("branch")).size(15).flex_none().text_color(t.dim))
        .child(h_flex().flex_1().min_w(0).gap(6).items_center().text_size(12.5)
          .child(link({ id: `wt-key-${w.path}`, text: key, url: findLinearIssueUrl(key), tip: "Open in Linear", base: div().font_semibold().text_color(t.foreground) }))
          .child(div().flex_1().min_w(0).truncate().text_color(t.muted).child(title))
          .child(link({ id: `wt-pr-${w.path}`, text: `#${w.pr}`, url: w.prUrl ?? null, tip: "Open on GitHub", base: div().text_size(11.5).text_color(t.dim) })))
        // A red ✕ in the banner ✕'s column: removes this one worktree.
        .child(removing.has(w.path)
          ? div().id(`wt-remove-${w.path}`).flex_none().size(24).flex().items_center().justify_center().tooltip(`Removing ${key}…`)
            .child(svg(SPINNER_ICON).size(14).text_color(rose).spin(SPINNER_PERIOD_MS))
          : div().id(`wt-remove-${w.path}`).flex_none().size(24).flex().items_center().justify_center().rounded(6).cursor_pointer()
            .bg(rose + "1f").text_color(rose).hover((s) => s.bg(rose + "40")).tooltip(`Remove ${key}`)
            .on_click((_e, cx) => { cx.stop_propagation(); this.openCleanup([w]); })
            .child(svg(icon("x")).size(13)));
    };
    return [v_flex().id("wt-merged").flex_none().mx(GUTTER - 4).mt(8).rounded(8).overflow_hidden()
      .bg(done + "1f").border(1).border_color(done + "59")
      .child(head)
      .when(Boolean(this.isMergedOpen), (el) => el.children(merged.map(row)))];
  }

  // A tab where no kind of row runs a skill (a fresh install): a line pointing to the settings.
  /** @param {"github" | "linear"} tab */
  skillsBanner(tab) {
    if (session.installedSkills === null || !hasNoDefaults({ skills: getRowSkills(), tab })) return [];
    return [this.note({
      id: `${tab}-skills-banner`,
      text: "Choose which skills your rows run.",
      action: { label: "Open settings", onClick: (/** @type {import("gpui-kit").Context} */ cx) => { this.settingsView.open({ cx, section: tab }); cx.notify(); } },
    })];
  }

  // The confirm dialog for removing some merged worktrees; its confirm runs `gh44-omnia.cleanup`.
  openCleanup(items) {
    pendingCleanup = { main: this.repoMain(), repoId: this.repoId, machine: activeMachine(), items };
    const names = items.map((w) => `${worktreeName(w).key} (PR #${w.pr})`).join(", ");
    openOverlay({
      mod: "confirm", kind: "dialog", width: 460, height: 230,
      props: {
        title: items.length === 1 ? `Remove ${worktreeName(items[0]).key}?` : `Clean up ${items.length} merged worktrees?`,
        detail: `${names}.\n\nCloses their spaces, removes the worktree${items.length === 1 ? "" : "s"} and deletes the local branch${items.length === 1 ? "" : "es"}. A worktree with uncommitted changes is skipped.`,
        command: { name: "gh44-omnia.cleanup" },
      },
    });
  }

  // Close each merged worktree's spaces, then remove the worktree and its branch.
  async runCleanup(cx) {
    const job = pendingCleanup;
    pendingCleanup = null;
    if (!job) return;
    const inside = (folder, path) => folder === path || folder?.startsWith(`${path}/`);
    const key = `wt|${job.repoId}`;
    // A removed worktree leaves the list at once; the refetch takes a few seconds.
    const drop = (path) => {
      const entry = cache.get(key);
      if (entry?.result.status !== "success") return;
      const keep = (w) => w.path !== path;
      cacheSet(key, { at: 0, result: { ...entry.result, items: entry.result.items.filter(keep), merged: entry.result.merged.filter(keep) } });
    };
    const removed = [];
    const skipped = [];
    // Each row shows a spinner until its worktree is removed or skipped.
    for (const w of job.items) removing.add(w.path);
    cx.notify();
    for (const w of job.items) {
      try {
        // A dirty worktree is skipped before its spaces close, so its agents keep running.
        if (await isWorktreeDirty({ path: w.path, machine: job.machine })) {
          skipped.push(worktreeName(w).key);
          continue;
        }
        const tabsInside = new Set(panes().filter((p) => inside(p.cwd, w.path)).map((p) => p.tab));
        for (const space of spaces().filter((sp) => inside(sp.folder, w.path) || (sp.tabs ?? []).some((tab) => tabsInside.has(tab.id)))) {
          run("space.close", { id: space.id, confirmed: true });
        }
        const result = await removeWorktree({ main: job.main, path: w.path, branch: w.branch, machine: job.machine });
        if (result.status === "removed") drop(w.path);
        (result.status === "removed" ? removed : skipped).push(worktreeName(w).key);
      } finally {
        removing.delete(w.path);
        cx.notify();
      }
    }
    notify({
      title: removed.length ? `Cleaned up ${removed.join(", ")}` : "Nothing cleaned up",
      body: skipped.length ? `Skipped (uncommitted changes): ${skipped.join(", ")}` : undefined,
      level: skipped.length ? "warning" : "success",
    });
    const entry = cache.get(key);
    if (entry) cacheSet(key, { ...entry, at: 0 });
    cx.notify();
  }


  // A newly shown tab selects its row: a hub tab is named "<label> <skill>", else the
  // space's branch matches the row's. Only on a change, so j/k keep their pick meanwhile.
  followShownTab({ tab, items, label }) {
    const space = spaces().find((sp) => sp.active);
    const shownTab = space?.tabs.find((tb) => tb.active);
    if (!shownTab || shownTab.id === this.followedTab[tab] || items.length === 0) return;
    this.followedTab[tab] = shownTab.id;
    const item = items.find((i) => shownTab.name.startsWith(`${label(i)} `))
      ?? (space.branch ? items.find((i) => i.branch === space.branch) : undefined);
    if (!item) return;
    this.selected[tab] = item.id;
    this.scrollToRow[tab] = item.id;
  }

  scrollToFollowed({ tab, rows }) {
    const row = rows.find((r) => r.id === this.scrollToRow[tab]);
    if (!row) return;
    this.scrollToRow[tab] = null;
    this.scroll.scroll_to_item(row.index);
  }

  // ---------- GitHub ----------

  // isOverview: a row on the Overview tab, which starts nothing in a new tab: its actions go to runIn,
  // the focused agent. rowId: Overview's own, the same while the PR loads and once it has.
  /**
   * @param {{ pr: PullRequestItem, group: { id: import("./row-action.js").PullRequestGroupId, label: string, tone: string },
   *   isOverview?: boolean, runIn?: import("herdr").AgentInfo | null, rowId?: string }} params
   */
  pullRequestEntry({ pr, group, isOverview = false, runIn = null, rowId = pr.id }) {
    const skills = getRowSkills();
    const situation = getGithubSituation({ pr, login: session.login });
    const entryLinks = getPullRequestLinks({ pr, login: session.login });
    // The case's actions the row can run, a rule's pick first.
    const rowActions = getPullRequestActions({ skills, pr, login: session.login, links: entryLinks });
    const skill = rowActions.main;
    const actions = rowActions.suggested;
    // prBranch: only for the New agent box (openRowBox), so worktree starts stay as they are.
    const target = { ref: pr.url, label: `#${pr.number}`, folder: this.folder, prBranch: pr.branch };
    const agent = runIn ?? findAgentFor({ label: target.label, branch: pr.branch });
    // A link entry opens its page or nudges. Ready to merge: merging happens on GitHub. Else the case
    // says where (reviews: a background tab, so several can start in a row), or its agent runs it.
    /** @param {{ skill: string, cx: import("gpui-kit").Context }} params */
    const start = ({ skill: s, cx }) => {
      if (isLinkEntry(s)) {
        const entryLink = entryLinks.find((l) => l.entry === s);
        if (entryLink?.url) cx.open_url(entryLink.url);
        else if (entryLink) void nudgePullRequest(pr);
        return;
      }
      if (isOverview) {
        if (runIn) this.sendSkillToAgent({ agent: runIn, skill: s, ref: pr.url, cx });
        return;
      }
      const { place, isBackground } = getRunFor({ tab: "github", situation, skill: s, target });
      if (openRowBox({ skill: s, target, place, isBackground })) return;
      void runSkill({ skill: s, target, role: getRole(s), isWorktree: place === "worktree", isBackground });
    };
    // A reply to me: the row's Open goes to it, not the PR's top.
    const openUrl = entryLinks.find((l) => l.entry === OPEN_ENTRY)?.url ?? pr.url;
    const runAt = skill && !isLinkEntry(skill) && !isOverview ? getRunFor({ tab: "github", situation, skill, target }) : { place: /** @type {const} */ ("here"), isBackground: !isOverview };
    const primary = this.primaryFor({
      agent, branch: pr.branch, skill, target, link: toGithubLink(openUrl), ...runAt, isMergeReady: group.id === "merge",
      afterDone: getCaseRun({ skills, tab: "github", situation }).afterDone, links: entryLinks, start, runsInAgent: Boolean(runIn),
    });
    const holder = { tone: group.tone, icon: PR_GROUP_GLYPH[group.id] ?? "github", tip: group.label };
    const menu = this.rowMenu({
      tab: "github", situation, suggested: actions, target, links: [toGithubLink(pr.url)], entryLinks, reason: rowActions.reason, agent, rowId,
      pullRequest: isMyPullRequest({ pr, login: session.login }) ? "mine" : "others", isInAgent: isOverview,
    });
    const openDetails = () => {
      const details = getRowDetails({
        row: { kind: "pullRequest", pr, groupId: group.id, login: session.login }, skills, menu: menu.sections, agent: toRowAgent(agent),
        worktree: this.worktreeFor(pr.branch), repoMain: this.repoMain(), main: primary.skill,
      });
      // An Overview PR can be another repo's: its URL names it.
      const repo = isOverview ? getPullRequestRepo(pr.url) : repoNames.get(this.repoId);
      openRowDetails({
        ...details, tab: "github", listTab: menu.listTab, rowId, situation, holder, title: pr.title,
        refs: [`#${pr.number}`, ...(repo ? [repo] : []), ...(details.owner ? [details.owner] : [])],
        caseLabel: getCaseLabel({ tab: "github", situation }),
      });
    };
    const element = this.strip({
      id: rowId, title: pr.title, isTitleDim: pr.isDraft, primary, holder, menu, openDetails,
      meta: this.metaLine({
        // Overview's rows measure their own width, and its PRs may come from several repos.
        id: isOverview ? `context-${pr.url}` : `pr-${pr.number}`,
        refs: [{ text: `#${pr.number}`, url: pr.url, tip: pr.branch ? `Open on GitHub · ${pr.branch}` : "Open on GitHub" }],
        facts: getPullRequestFacts({ pr, groupId: group.id, login: session.login }),
        labels: pr.labels, labelColors: pr.labelColors,
        author: pr.author ? { login: pr.author, tip: this.personName(pr.author) } : null,
      }),
    });
    return {
      id: rowId, url: pr.url, element, primary: primary.run, actions, openDetails, start, caseTab: /** @type {const} */ ("github"),
    };
  }

  // The shown repo above the list; opens it on GitHub.
  repoLink(repo) {
    const t = theme();
    return h_flex().px(GUTTER - 6).pt(10).pb(2).child(h_flex().id("repo-link").min_w(0).px(6).py(3).gap(6).items_center().rounded(5).cursor_pointer()
      .text_size(12.5).text_color(t.muted).hover((s) => s.bg(t.hover).text_color(t.foreground)).tooltip("Open on GitHub")
      .on_click((_e, cx) => cx.open_url(`${GITHUB_URL}/${repo}`))
      .child(svg(icon("github")).size(13).flex_none())
      .child(div().truncate().child(repo)));
  }

  githubView() {
    const t = theme();
    const store = this.githubStore();
    const f = getFilters(store);
    // While a new search or filter loads, keep showing the last list of this repo.
    const fresh = cache.get(this.githubKey)?.result;
    if (fresh) this.lastGithub = { repoId: this.repoId, result: fresh };
    const result = fresh ?? (this.lastGithub && this.lastGithub.repoId === this.repoId ? this.lastGithub.result : undefined);
    const items = result?.items ?? [];
    const search = this.githubSearch.value();
    const isPasted = isGithubQuery(this.committedSearch);
    const shown = filterPullRequests({ items, filters: f, login: session.login, isShowingReviewed: this.isShowingReviewed, search: this.committedSearch });
    const org = repoNames.get(this.repoId)?.split("/")[0];
    const teamOptions = getTeamOptions({ teams: orgTeams.get(org ?? "") ?? [], picked: f.teams });
    const reviewedCount = isReviewScope(f.scope) && !isPasted ? items.filter((pr) => isAlreadyReviewed({ pr, login: session.login })).length : 0;
    const defs = [
      { title: "Author", field: "authors", isMulti: true, options: getUserOptions({ users: repoUsers.get(this.repoId) ?? [], logins: [...items.map((p) => p.author), ...f.authors] }) },
      { title: "Label", field: "labels", isMulti: true, options: toOptions([...(repoLabels.get(this.repoId) ?? []), ...f.labels]) },
      { title: "Team", field: "teams", isMulti: true, options: teamOptions },
      { title: "Reviews", field: "reviews", isMulti: false, options: REVIEW_OPTIONS },
      {
        title: "Assignee", field: "assignees", isMulti: true,
        options: [
          { value: NO_ASSIGNEE, label: "Assigned to nobody" },
          ...getUserOptions({ users: repoUsers.get(this.repoId) ?? [], logins: [...items.flatMap((p) => p.assignees), ...f.assignees.filter((a) => a !== NO_ASSIGNEE)] }),
        ],
      },
      { title: "CI", field: "checks", isMulti: false, options: CI_OPTIONS },
      { title: "Sort", field: "sort", isMulti: false, options: SORT_OPTIONS },
    ];
    const handleClear = () => { this.githubSearch.set_value(""); setShared(store, { ...GITHUB_DEFAULTS, scope: f.scope }); };
    const state = this.listState({
      source: result, label: "GitHub", shownCount: shown.length, onClear: handleClear,
      hasFilters: defs.some((def) => countPicked({ store, def }) > 0) || search.trim() !== "",
    });
    // Notes, headers and rows side by side, so a row's child index is known for scrolling.
    const notes = [
      ...this.skillsBanner("github"),
      ...this.cleanupNote(),
      ...(isPasted ? [this.note({ id: "gh-pasted", text: "Running your GitHub query as is. Show and Filters are off until you clear it." })] : []),
    ];
    const elements = [...notes];
    const selectable = [];
    this.followShownTab({ tab: "github", items: shown, label: (pr) => `#${pr.number}` });
    for (const group of groupPullRequests({ items: shown, login: session.login })) {
      const headerId = `pr-${group.id}`;
      elements.push(this.listHeader({ id: headerId, label: group.label, count: group.items.length }));
      if (isCollapsed(headerId)) continue;
      for (const pr of group.items) {
        const entry = this.pullRequestEntry({ pr, group });
        selectable.push({ ...entry, index: elements.length });
        elements.push(entry.element);
      }
    }
    this.visible.github = selectable;
    this.scrollToFollowed({ tab: "github", rows: selectable });
    const repo = repoNames.get(this.repoId);
    const footer = [
      ...(reviewedCount > 0 ? [this.note({
        id: "gh-reviewed",
        text: this.isShowingReviewed ? `Showing ${reviewedCount} you already reviewed.` : `${reviewedCount} you already reviewed hidden.`,
        action: { label: this.isShowingReviewed ? "Hide" : "Show", onClick: (cx) => { this.isShowingReviewed = !this.isShowingReviewed; cx.notify(); } },
      })] : []),
      ...(result?.status === "success" && result.total > items.length ? [this.loadMoreFooter({ shown: items.length, total: result.total, hasMore: result.hasMore })] : []),
    ];
    return v_flex().flex_1().min_h(0)
      .child(v_flex().px(GUTTER).pt(12).pb(12).gap(6).border_b(1).border_color(t.border)
        .child(this.searchRow({ store, scopeDef: { title: "Show", field: "scope", isMulti: false, options: GITHUB_SCOPES }, state: this.githubSearch, defs })))
      .when(Boolean(repo), (el) => el.child(this.repoLink(repo)))
      .child(this.list({ id: "gh-list", state, notes, entries: [...elements, ...footer] }));
  }

  // ---------- Linear ----------

  // isOverview: a row on the Overview tab, which starts nothing in a new tab: its actions go to runIn,
  // the focused agent. rowId: Overview's own, the same while the ticket loads and once it has.
  /** @param {{ issue: IssueItem, showAssignee: boolean, isOverview?: boolean, runIn?: import("herdr").AgentInfo | null, rowId?: string }} params */
  issueEntry({ issue, showAssignee, isOverview = false, runIn = null, rowId = issue.id }) {
    const situation = getLinearSituation(issue);
    const rowSkills = getRowSkills();
    const pullRequest = getTicketPullRequest(issue);
    // The case's skills the ticket can run, a rule's pick first.
    const rowActions = getTicketActions({ skills: rowSkills, issue });
    const skill = rowActions.main;
    const stage = getIssueStage(issue);
    const branch = this.ticketBranch(issue);
    const space = spaces().find((sp) => sp.branch === branch);
    const worktree = this.worktreeFor(branch);
    const target = {
      ref: issue.identifier, prRef: issue.prUrl, label: issue.identifier, branch, folderName: issue.identifier, main: this.repoMain(), issue,
      ...(worktree ? { worktree } : {}), ...(space ? { space: space.id } : {}),
    };
    const agent = runIn ?? findAgentFor({ label: issue.identifier, branch });
    const skills = rowActions.suggested;
    const link = toLinearLink(issue.url);
    const menu = this.rowMenu({
      tab: "linear", situation, suggested: skills, target, links: [link], reason: rowActions.reason, agent, pullRequest, rowId, isInAgent: isOverview,
    });
    const runAt = skill && !isOverview ? getRunFor({ tab: "linear", situation, skill, target }) : { place: /** @type {const} */ ("here"), isBackground: false };
    // On Overview its agent runs it (a review skill on the ticket's PR, by the PR's own URL), else the case says where.
    /** @param {{ skill: string, cx: import("gpui-kit").Context }} params */
    const start = ({ skill: s, cx }) => {
      if (!isOverview) {
        startTicketSkill({ skill: s, menu });
        return;
      }
      const prUrl = getRole(s) === "review" && issue.prUrl ? toPullRequestUrl(issue.prUrl) : null;
      if (runIn) this.sendSkillToAgent({ agent: runIn, skill: s, ref: prUrl ?? issue.identifier, cx });
    };
    const primary = this.primaryFor({
      agent, branch, skill, target, link, ...runAt, afterDone: getCaseRun({ skills: rowSkills, tab: "linear", situation }).afterDone, start, runsInAgent: Boolean(runIn),
    });
    const priority = PRIORITY_OPTIONS.find((p) => p.value === issue.priority);
    const isPressing = issue.priority === URGENT || issue.priority === HIGH;
    const holder = { tone: STAGE_STATUS[stage], icon: `state-${stage}`, tip: issue.state };
    const openDetails = () => {
      const details = getRowDetails({
        row: { kind: "issue", issue }, skills: rowSkills, menu: menu.sections, agent: toRowAgent(agent), worktree, repoMain: this.repoMain(), main: primary.skill,
      });
      openRowDetails({
        ...details, tab: "linear", listTab: menu.listTab, rowId, situation, holder, title: issue.title,
        links: [...details.links, ...(issue.prUrl ? [{ ...toGithubLink(issue.prUrl), entry: null }] : [])],
        refs: [issue.identifier, ...(issue.team ? [issue.team] : []), ...(details.owner ? [details.owner] : [])],
        caseLabel: getCaseLabel({ tab: "linear", situation }),
      });
    };
    const element = this.strip({
      id: rowId, title: issue.title, primary, holder, openDetails,
      meta: this.metaLine({
        id: isOverview ? `context-${issue.identifier}` : issue.identifier,
        refs: [
          { text: issue.identifier, url: issue.url, tip: "Open in Linear" },
          ...(issue.prUrl ? [{ text: `#${issue.prUrl.split("/").pop()}`, url: issue.prUrl, tip: "Open on GitHub" }] : []),
        ],
        facts: [
          ...(isPressing && priority ? [priority.label.toLowerCase()] : []),
          ...(issue.project ? [issue.project] : []),
          ...(showAssignee ? [issue.assignee ?? UNASSIGNED] : []),
        ],
        labels: issue.labels, labelColors: issue.labelColors,
      }),
      menu,
    });
    return { id: rowId, url: issue.url, element, primary: primary.run, actions: skills, openDetails, start, caseTab: /** @type {const} */ ("linear") };
  }

  linearView() {
    const t = theme();
    const store = STORE.linear;
    const f = getFilters(store);
    const result = cache.get(this.linearKey)?.result;
    const items = result?.items ?? [];
    const search = this.linearSearch.value();
    const shown = filterIssues({ items, filters: f, search });
    const defs = [
      { title: "Team", field: "teams", isMulti: true, options: session.meta.teams },
      { title: "Project", field: "projects", isMulti: true, options: getProjectOptions({ projects: session.meta.projects, teams: f.teams }) },
      { title: "Status", field: "statuses", isMulti: true, options: toOptions([...items.map((i) => i.state), ...f.statuses]) },
      { title: "Priority", field: "priorities", isMulti: true, options: PRIORITY_OPTIONS },
      { title: "Label", field: "labels", isMulti: true, options: toOptions([...items.flatMap((i) => i.labels), ...f.labels]) },
      ...(f.mine ? [] : [{ title: "Assignee", field: "assignees", isMulti: true, options: [{ value: UNASSIGNED, label: UNASSIGNED }, ...toOptions(items.map((i) => i.assignee))] }]),
      { title: "Sort", field: "sort", isMulti: false, options: LINEAR_SORT_OPTIONS },
    ];
    const handleClear = () => { this.linearSearch.set_value(""); setShared(store, { ...LINEAR_DEFAULTS, mine: f.mine }); };
    const state = this.listState({
      source: cache.get(this.linearKey)?.result, label: "Linear", shownCount: shown.length, onClear: handleClear,
      hasFilters: defs.some((def) => countPicked({ store, def }) > 0) || search.trim() !== "",
    });
    // Notes, headers and rows side by side, so a row's child index is known for scrolling.
    const notes = this.skillsBanner("linear");
    const elements = [...notes];
    const selectable = [];
    this.followShownTab({ tab: "linear", items: shown, label: (issue) => issue.identifier });
    for (const group of groupIssuesByState(shown, f.sort)) {
      const headerId = `ln-${group.state}`;
      elements.push(this.listHeader({ id: headerId, label: group.state, count: group.items.length }));
      if (isCollapsed(headerId)) continue;
      for (const issue of group.items) {
        const entry = this.issueEntry({ issue, showAssignee: !f.mine });
        selectable.push({ ...entry, index: elements.length });
        elements.push(entry.element);
      }
    }
    this.visible.linear = selectable;
    this.scrollToFollowed({ tab: "linear", rows: selectable });
    if (result?.isCapped) elements.push(this.note({ id: "ln-cap", text: "Showing the 100 most recently updated. Narrow the filters to see more." }));
    return v_flex().flex_1().min_h(0)
      .child(v_flex().px(GUTTER).pt(12).pb(12).gap(6).border_b(1).border_color(t.border)
        .child(this.searchRow({ store, scopeDef: { title: "Show", field: "mine", isMulti: false, options: LINEAR_SCOPES }, state: this.linearSearch, defs })))
      .child(this.list({ id: "ln-list", state, notes, entries: elements }));
  }

  // ---------- settings ----------

  // The Linear lists and filters load again with the new key, or show the key field without one.
  /** @param {import("gpui-kit").Context} cx */
  reloadLinear(cx) {
    for (const key of [...cache.keys()]) if (key.startsWith("ln|")) cache.delete(key);
    metaLoad++;
    session.meta = { status: "idle", teams: [], projects: [] };
    if (getPanelSettings().shouldShowLinear) this.loadMeta(cx);
    this.tick(cx);
  }

  // ---------- cases ----------

  // The rows the panel's lists show now, of a tab; null while its list is not loaded.
  /**
   * @param {import("./settings.js").Tab} tab
   * @returns {{ ref: string, situation: import("./settings.js").Situation, toPreview: () => import("./case-editor.js").CasePreview }[] | null}
   */
  shownItems(tab) {
    switch (tab) {
      case "github": {
        const result = cache.get(this.githubKey)?.result;
        if (result?.status !== "success") return null;
        return filterPullRequests({ items: result.items, filters: getFilters(this.githubStore()), login: session.login, isShowingReviewed: this.isShowingReviewed, search: this.committedSearch })
          .map((/** @type {PullRequestItem} */ pr) => ({ ref: `#${pr.number}`, situation: getGithubSituation({ pr, login: session.login }), toPreview: () => this.pullRequestPreview(pr) }));
      }
      case "linear": {
        const result = cache.get(this.linearKey)?.result;
        if (result?.status !== "success") return null;
        return filterIssues({ items: result.items, filters: getFilters(STORE.linear), search: this.linearSearch.value() })
          .map((/** @type {IssueItem} */ issue) => ({ ref: issue.identifier, situation: getLinearSituation(issue), toPreview: () => this.issuePreview(issue) }));
      }
      case "oncall": return this.oncallView.shownItems();
      default: {
        /** @type {never} */
        const unknownTab = tab;
        return unknownTab;
      }
    }
  }

  // How many of the shown rows a case matches, and their refs.
  /** @param {{ tab: import("./settings.js").Tab, situation: import("./settings.js").Situation }} params */
  getCaseMatches({ tab, situation }) {
    const items = this.shownItems(tab);
    if (!items) return null;
    const refs = items.filter((item) => item.situation === situation).map((item) => item.ref);
    return { count: refs.length, refs };
  }

  /** @param {PullRequestItem} pr @returns {import("./case-editor.js").CasePreview} */
  pullRequestPreview(pr) {
    const groupId = getPullRequestGroup({ pr, login: session.login });
    const group = PULL_REQUEST_GROUPS.find((g) => g.id === groupId);
    return {
      title: pr.title, meta: [`#${pr.number}`, pr.author, ...getPullRequestFacts({ pr, groupId, login: session.login })].join(" · "),
      holder: { tone: group?.tone ?? "quiet", icon: PR_GROUP_GLYPH[groupId] ?? "github" }, targetLabel: `#${pr.number}`,
      isMergeReady: groupId === "merge", hasWorktreeTarget: false, hasWorktree: false, oncall: null,
      source: { kind: "pullRequest", pr, login: session.login, links: getPullRequestLinks({ pr, login: session.login }) },
    };
  }

  /** @param {IssueItem} issue @returns {import("./case-editor.js").CasePreview} */
  issuePreview(issue) {
    const stage = getIssueStage(issue);
    return {
      title: issue.title, meta: [issue.identifier, issue.state, ...(issue.project ? [issue.project] : [])].join(" · "),
      holder: { tone: STAGE_STATUS[stage], icon: `state-${stage}` }, targetLabel: issue.identifier, isMergeReady: false,
      hasWorktreeTarget: Boolean(this.repoMain()), hasWorktree: Boolean(this.worktreeFor(this.ticketBranch(issue))), oncall: null,
      source: { kind: "issue", issue },
    };
  }

  // The case editor dialog, with the rows the case matches now and the first of them as its preview.
  /** @param {{ tab: import("./settings.js").Tab, situation: import("./settings.js").Situation }} params */
  openCaseEditorFor({ tab, situation }) {
    const first = this.shownItems(tab)?.find((item) => item.situation === situation);
    openCaseEditor({
      editor: { tab, situation, matches: this.getCaseMatches({ tab, situation }), preview: first ? first.toPreview() : null },
      skills: getPanelSettings().skills,
    });
  }

  // The list groups Start collapsed offers: GitHub's, and the Linear states shown now.
  getGroupOptions() {
    const linear = cache.get(this.linearKey)?.result;
    /** @type {string[]} */
    const states = linear?.status === "success" ? [...new Set(linear.items.map((/** @type {{ state: string }} */ issue) => issue.state))] : [];
    return [
      ...PULL_REQUEST_GROUPS.map((g) => ({ value: `pr-${g.id}`, label: `GitHub · ${g.label}` })),
      ...states.map((state) => ({ value: `ln-${state}`, label: `Linear · ${state}` })),
    ];
  }

  // Each tick: a row's agent that just turned to needing you notifies once, its click goes to the agent.
  watchAgents() {
    const github = cache.get(this.githubKey)?.result;
    const linear = cache.get(this.linearKey)?.result;
    const rows = [
      ...(github?.status === "success" ? github.items.map((/** @type {PullRequestItem} */ pr) => ({
        id: `pr-${pr.id}`, ref: `#${pr.number}`, title: pr.title, agent: findAgentFor({ label: `#${pr.number}`, branch: pr.branch }),
      })) : []),
      ...(linear?.status === "success" ? linear.items.map((/** @type {IssueItem} */ issue) => ({
        id: `ln-${issue.id}`, ref: issue.identifier, title: issue.title, agent: findAgentFor({ label: issue.identifier, branch: this.ticketBranch(issue) }),
      })) : []),
    ];
    const { notices, next } = getNewlyBlocked({ previous: agentStatuses, rows: rows.map((row) => ({ ...row, status: row.agent?.status ?? null })) });
    agentStatuses = next;
    if (!getPanelSettings().shouldNotifyBlocked) return;
    for (const notice of notices) {
      const agent = rows.find((row) => row.id === notice.id)?.agent;
      if (!agent) continue;
      blockedAgent = { space: agent.space, tab: agent.tab };
      notify({ title: `${notice.ref} needs you`, body: notice.title, level: "warning", action: { name: "gh44-omnia.agent-needs-you" } });
    }
  }

  // The On-call rows' skills: the settings' ones that can run here.
  getOncallSkills() {
    return getRowSkills();
  }

  // The agent on an On-call row's issue (in a tab named after its short id), and as row-action.js reads it.
  /** @param {string} label */
  findOncallAgent(label) {
    const agent = findAgentFor({ label, branch: null });
    return { agent, rowAgent: toRowAgent(agent) };
  }

  // The Linear tab is showing its key field: ⚙ then opens on the Linear section.
  isLinearKeyMissing() {
    const result = cache.get(this.linearKey)?.result;
    return currentTab() === "linear" && result?.status === "error" && result.reason === "auth";
  }

  // ---------- menu popup ----------

  // Every pickable row registers here, in order, so ↑/↓ and ↵ can reach it.
  registerMenuItem({ onClick, scroll = null }) {
    const index = this.menuItems.length;
    this.menuItems.push({ onClick, scroll });
    return index === this.menuIndex;
  }

  // An action row gets a leading `actionIcon`; a choice row (`isChecked` set) gets a leading checkbox.
  // isDisabled: dimmed, not clickable and skipped by ↑/↓. isLoading: a spinner in place of the icon.
  // onEdit, onRemove: a trailing ✎ and ✕, like a saved filter set's rename and delete.
  /**
   * @param {{ id: string, label: string, actionIcon?: string | null, iconColor?: string | null, isChecked?: boolean | null,
   *   onClick: (cx: import("gpui-kit").Context) => void, scroll?: { handle: any, index: number } | null, isDisabled?: boolean, isLoading?: boolean,
   *   onRemove?: (() => void) | null, onEdit?: (() => void) | null, hint?: string | null, avatarLogin?: string | null }} params
   */
  menuRow({ id, label, actionIcon = null, optionIcon = null, iconColor = null, isChecked = null, onClick, scroll = null, isDisabled = false, isLoading = false, onRemove = null, onEdit = null, hint = null, avatarLogin = null }) {
    const t = theme();
    if (isDisabled) {
      return h_flex().id(id).h(MENU_ROW_HEIGHT).flex_none().px(9).gap(8).items_center().rounded(6).bg(t.popover).text_color(t.dim)
        .child(isLoading
          ? svg(SPINNER_ICON).size(11).flex_none().text_color(t.working).spin(SPINNER_PERIOD_MS)
          : svg(icon(actionIcon ?? "x")).size(11).flex_none().text_color(t.dim))
        .child(div().flex_1().truncate().child(label));
    }
    const isActive = this.registerMenuItem({ onClick, scroll });
    return h_flex().id(id).h(MENU_ROW_HEIGHT).flex_none().px(9).gap(8).items_center().rounded(6).cursor_pointer()
      .bg(isActive ? t.selected : t.popover).text_color(t.foreground).hover((s) => s.bg(t.selected)).on_click((_e, cx) => onClick(cx))
      .when(isChecked !== null, (el) => el.child(svg(icon(isChecked ? "checkbox-checked" : "checkbox")).size(14).flex_none().text_color(isChecked ? t.accent : t.dim)))
      .when(Boolean(actionIcon), (el) => el.child(svg(icon(actionIcon)).size(11).flex_none().text_color(iconColor ?? t.accent)))
      // An option's own icon (a path from the mod that opened the menu), as its picker part shows it.
      .when(Boolean(optionIcon), (el) => el.child(svg(optionIcon ?? "").size(13).flex_none().text_color(iconColor ?? t.dim)))
      .when(avatarLogin !== null, (el) => el.child(avatarChip({ id: `${id}-avatar`, login: avatarLogin ?? "", tip: label })))
      .child(div().flex_1().truncate().child(label))
      // The key that starts it on the selected row.
      .when(Boolean(hint), (el) => el.child(div().flex_none().font_family(MONO_FONT).text_size(11).text_color(t.dim).child(hint)))
      .when(Boolean(onEdit), (el) => el.child(div().id(`${id}-edit`).size(18).flex_none().flex().items_center().justify_center().rounded(4)
        .text_color(t.dim).hover((s) => s.bg(t.hover).text_color(t.foreground)).tooltip("Rename")
        .on_click((_e, cx) => { cx.stop_propagation(); onEdit?.(); })
        .child(svg(icon("pencil")).size(11))))
      .when(Boolean(onRemove), (el) => el.child(div().id(`${id}-remove`).size(18).flex_none().flex().items_center().justify_center().rounded(4)
        .text_color(t.dim).hover((s) => s.bg(t.hover).text_color(t.foreground)).tooltip("Delete")
        .on_click((_e, cx) => { cx.stop_propagation(); onRemove?.(); cx.notify(); })
        .child(svg(icon("x")).size(10))));
  }

  handleMenuKey(e, cx) {
    if (e.key !== "down" && e.key !== "up" && e.key !== "enter" && e.key !== "escape") return;
    cx.stop_propagation();
    this.handleMenuStep(e.key, cx);
  }

  // ↑↓ move the highlight and wrap at the ends (no row yet: ↓ the first, ↑ the last); only
  // pickable rows are registered, so headers and disabled rows are skipped. ↵ picks, Esc closes.
  /** @param {"up" | "down" | "enter" | "escape"} key @param {import("gpui-kit").Context} cx */
  handleMenuStep(key, cx) {
    if (key === "escape") {
      this.closeMenu();
      return;
    }
    const count = this.menuItems.length;
    if (count === 0) return;
    if (key === "enter") {
      this.menuItems[this.menuIndex]?.onClick(cx);
      cx.notify();
      return;
    }
    const step = key === "down" ? 1 : -1;
    const from = this.menuIndex;
    this.menuIndex = from < 0 || from >= count ? (step > 0 ? 0 : count - 1) : (from + step + count) % count;
    const scroll = this.menuItems[this.menuIndex]?.scroll;
    if (scroll) scroll.handle.scroll_to_item(scroll.index);
    cx.notify();
  }

  // Closes the menu after a pick or Esc and says so: a box that opened it from the keyboard takes it back.
  closeMenu() {
    setShared(SHARED_KEYS.pickClosed, { store: props().menu?.store ?? null, at: Date.now() });
    closeOverlay(props().overlay);
  }

  matchesMenuSearch(label) {
    return String(label).toLowerCase().includes(this.menuSearch.value().trim().toLowerCase());
  }

  optionRows({ store, def, scrollHandle }) {
    if (def.field === SAVED_FIELD) return this.savedSetRows({ store });
    const value = getFilters(store)[def.field];
    const isPinned = (o) => def.isMulti && this.pinned.has(`${def.field}:${o.value}`);
    const options = def.options.filter((o) => this.matchesMenuSearch(o.label))
      .sort((a, b) => Number(isPinned(b)) - Number(isPinned(a)));
    if (options.length === 0) return [div().flex_none().px(9).py(6).text_color(theme().dim).child(def.options.length ? "No matches" : "No options yet")];
    const firstIndex = this.menuItems.length;
    return options.map((o, i) => {
      const isChecked = def.isMulti ? value.includes(o.value) : value === o.value;
      return this.menuRow({
        // The list's own children: a group title (in a combined menu) may sit before them.
        id: `opt-${def.field}-${o.value}`, label: o.label, isChecked, optionIcon: o.icon ?? null, iconColor: o.iconColor ?? null,
        avatarLogin: PEOPLE_FIELDS.includes(def.field) && o.value !== NO_ASSIGNEE ? o.value : null,
        scroll: scrollHandle ? { handle: scrollHandle, index: firstIndex - this.menuListOffset + i } : null,
        onClick: () => {
          const next = def.isMulti ? (isChecked ? value.filter((v) => v !== o.value) : [...value, o.value]) : o.value;
          patchFilters({ store, patch: { [def.field]: next } });
          if (!def.isMulti && !props().menu.isFilterList) this.closeMenu();
        },
      });
    });
  }

  // "3 picked · Clear" under a multiselect's options; it stays open while picking.
  /** @param {{ store: string, def: { field: string } }} params */
  multiFooter({ store, def }) {
    const t = theme();
    const count = getFilters(store)[def.field].length;
    return h_flex().id(`multi-footer-${def.field}`).h(MENU_FOOTER_HEIGHT - 4).flex_none().px(9).gap(6).items_center().text_size(12)
      .child(div().flex_1().text_color(t.dim).child(count > 0 ? `${count} picked` : "None picked"))
      .when(count > 0, (el) => el.child(div().id(`multi-clear-${def.field}`).px(6).py(2).rounded(5).text_color(t.accent).cursor_pointer().hover((s) => s.bg(t.selected))
        .on_click((_e, cx) => { patchFilters({ store, patch: { [def.field]: [] } }); cx.notify(); })
        .child("Clear")));
  }

  // The scope picker's saved sets: ✓ on the one in use, ✎ to rename, ✕ to delete.
  savedSetRows({ store }) {
    // Read fresh, not from the menu's props: a set deleted here leaves the list at once.
    const sets = getSavedSets(store);
    const active = findActiveSet({ sets, filters: getFilters(store), defaults: defaultsFor(store) });
    if (sets.length === 0) return [div().flex_none().px(9).py(6).text_color(theme().dim).child("No saved filters")];
    return sets.filter((set) => this.matchesMenuSearch(set.name)).map((set) => this.menuRow({
      id: `saved-${set.id}`, label: `★ ${set.name}`, isChecked: active?.id === set.id,
      onClick: () => { applySavedSet({ store, id: set.id }); closeOverlay(props().overlay); },
      onRemove: () => setShared(SAVED_FILTERS_STORE, removeFilterSet({ saved: shared(SAVED_FILTERS_STORE), tab: tabOfStore(store), id: set.id })),
      onEdit: () => {
        closeOverlay(props().overlay);
        openOverlay({ mod: "gh44-omnia", kind: "popup", ...SAVE_POPUP_SIZE, at: "pointer", props: { saveFilters: { tab: tabOfStore(store), filters: set.filters, name: set.name, editId: set.id } } });
      },
    }));
  }

  // A row's ▾ menu (row-action.js getRowMenu): its sections, a line between them.
  /** @param {Record<string, any>} menu */
  skillRows(menu) {
    const t = theme();
    /** @param {{ skill: string, place: import("./row-action.js").RunPlace, isBackground: boolean }} params */
    const handleSkill = ({ skill, place, isBackground }) => {
      if (openRowBox({ skill, target: menu.target, place, isBackground })) {
        closeOverlay(props().overlay);
        return;
      }
      if (place === "ask") {
        this.switchMenuStep(skill);
        return;
      }
      this.queueStart({ skill, target: menu.target, role: getRole(skill), isWorktree: place === "worktree", isBackground });
    };
    const close = () => closeOverlay(props().overlay);
    // The panel tab the row is on: the panel finds the row there to run on it.
    /** @type {import("./settings.js").PanelTab} */
    const listTab = menu.listTab ?? menu.tab;
    /** @param {string} skill */
    const startOnRow = (skill) => {
      pendingRowStart = { tab: listTab, rowId: menu.rowId, skill };
      close();
      run("gh44-omnia.row-start");
    };
    /** @param {{ label: string, reason?: string | null }} params */
    const withReason = ({ label, reason }) => (reason ? `${label} · ${reason}` : label);
    /** @param {import("./row-action.js").RowMenuItem} item */
    const itemRow = (item) => {
      switch (item.kind) {
        case "skill": {
          // An On-call row's skill runs on its issue, from here.
          if (menu.tab === "oncall") {
            return this.menuRow({
              id: `skill-${item.skill}`, label: item.skill, actionIcon: "play", hint: item.key,
              onClick: () => { runSkillOnIssue({ skill: item.skill, ...menu.oncall }); close(); },
            });
          }
          // An Overview row's skill goes to its agent: no worktree, tab or where to ask about.
          if (menu.isInAgent) {
            return this.menuRow({
              id: `skill-${item.skill}`, label: withReason({ label: item.skill, reason: item.reason }), actionIcon: "play", hint: item.key,
              onClick: () => startOnRow(item.skill),
            });
          }
          const { place, isBackground } = getRunFor({ tab: menu.tab, situation: menu.situation, skill: item.skill, target: menu.target });
          return this.menuRow({
            id: `skill-${item.skill}`, label: withReason({ label: item.skill, reason: item.reason }), actionIcon: place === "worktree" ? "branch" : "play", hint: item.key,
            onClick: () => handleSkill({ skill: item.skill, place, isBackground }),
          });
        }
        case "link": return this.menuRow({
          id: `link-${item.label}`, label: item.label, actionIcon: item.icon, iconColor: t.muted,
          onClick: (cx) => { cx.open_url(item.url); close(); },
        });
        // A page opens from here; the nudge runs gh, so the panel runs it on the row (`gh44-omnia.row-start`).
        case "linkEntry": return this.menuRow({
          id: `entry-${item.entry}`, label: withReason({ label: item.label, reason: item.reason }), actionIcon: item.icon, iconColor: t.muted, hint: item.key,
          onClick: (cx) => {
            if (item.url) {
              cx.open_url(item.url);
              close();
              return;
            }
            startOnRow(item.entry);
          },
        });
        // A re-run writes a file first: the popup stays until it is written, or closing would cancel it.
        // While one is pending (or the AI is on the issue), Re-run spins and can't be clicked again.
        case "oncall": {
          const isTriaging = item.id === "rerun" && Boolean(menu.oncall.isTriaging);
          return this.menuRow({
            id: `oncall-${item.id}`, label: isTriaging ? "Triaging…" : ONCALL_MENU_ITEMS[item.id].label, actionIcon: ONCALL_MENU_ITEMS[item.id].icon,
            iconColor: t.muted, hint: item.key, isDisabled: isTriaging, isLoading: isTriaging,
            onClick: (cx) => {
              cx.spawn(async () => {
                try {
                  await runOncallAction({ action: item.id, decision: menu.oncall.decision, config: menu.oncall.config });
                } catch (error) {
                  notify({ title: `Could not ${ONCALL_MENU_ITEMS[item.id].label.toLowerCase()}`, body: toMessage(error), level: "error" });
                } finally {
                  close();
                }
              });
            },
          });
        }
        case "agent": return this.menuRow({
          id: "agent", label: "Go to agent tab", actionIcon: "resume", iconColor: t.muted,
          onClick: () => { focusAgent(menu.agent); close(); },
        });
        case "details": return this.menuRow({
          id: "details", label: "Details", actionIcon: "chevron-right", iconColor: t.muted, hint: "space",
          onClick: () => { pendingDetails = { tab: listTab, rowId: menu.rowId }; close(); run("gh44-omnia.details"); },
        });
        case "editCase": return this.menuRow({
          id: "edit-case", label: "Edit this case", actionIcon: "settings", iconColor: t.muted,
          onClick: () => { pendingCaseEdit = { tab: menu.tab, situation: menu.situation }; close(); run("gh44-omnia.edit-case"); },
        });
        // A panel command (`gh44-omnia.oncall-triage`), for a menu that is not a row's.
        case "command": return this.menuRow({
          id: `command-${item.id}`, label: item.label, actionIcon: item.icon, iconColor: t.muted,
          onClick: () => { close(); run(item.command); },
        });
        // An Overview link row's own action (open in its app, copy the link): the panel runs it on the row.
        case "rowAction": return this.menuRow({
          id: `row-action-${item.id}`, label: item.label, actionIcon: item.icon, iconColor: t.muted,
          onClick: () => { pendingRowAction = { tab: listTab, rowId: menu.rowId, action: item.id }; close(); run("gh44-omnia.row-action"); },
        });
        default: {
          /** @type {never} */
          const unknownItem = item;
          return unknownItem;
        }
      }
    };
    /** @type {import("./row-action.js").RowMenuSection[]} */
    const sections = menu.sections ?? [];
    return sections.flatMap((section, index) => [
      ...(index > 0 ? [this.menuSeparator(section.id)] : []),
      ...(section.title ? [div().h(MENU_SECTION_TITLE_HEIGHT).flex_none().px(9).pt(4).flex().items_center().text_size(10.5).font_semibold().text_color(t.dim)
        .child(section.title.toUpperCase())] : []),
      ...section.items.map(itemRow),
    ]);
  }

  // A row's ▾ menu: its case's actions first, then the tab's other skills, links, Details and Edit this case.
  // listTab: the shown tab, where the panel finds the row (Overview shows GitHub and Linear rows too).
  // isInAgent: an Overview row with an agent: its skills go to that agent, which is shown already.
  /**
   * @param {{ tab: "github" | "linear", situation: import("./settings.js").Situation, suggested: string[], target: Record<string, any>,
   *   links: ReturnType<typeof toGithubLink>[], agent: ReturnType<typeof findAgentFor>, pullRequest: import("./settings.js").PullRequestOwner,
   *   rowId: string, entryLinks?: import("./row-action.js").RowLinkEntry[], reason?: string | null, isInAgent?: boolean }} params
   */
  rowMenu({ tab, situation, suggested, target, links, agent, pullRequest, rowId, entryLinks = [], reason = null, isInAgent = false }) {
    const skills = getRowSkills();
    const menuAgent = isInAgent ? null : agent;
    const sections = getRowMenu({
      suggested, list: skills[tab].list, links, hasAgent: Boolean(menuAgent), reviewSkills: getReviewSkills({ skills, tab }), pullRequest, entryLinks, reason,
    });
    return { skills: suggested, sections, target, tab, listTab: currentTab(), isInAgent, situation, rowId, agent: menuAgent ? { space: menuAgent.space, tab: menuAgent.tab } : null };
  }

  // A ticket's first run: "THU-123 · where should plan run?": New worktree (its branch) / This space
  // (the shown space), then Back.
  askRows({ skill, target }) {
    const t = theme();
    const title = div().h(MENU_TITLE_HEIGHT).flex_none().px(9).flex().items_center().text_size(11.5).text_color(t.muted).truncate()
      .child(`${target.label} · where should ${shortSkill(skill)} run?`);
    const back = this.menuRow({
      id: "where-back", label: "Back", actionIcon: "chevron-left", iconColor: t.muted,
      onClick: () => this.switchMenuStep(null),
    });
    /** @type {Record<string, string | null>} */
    const hints = { worktree: target.folderName ?? target.branch ?? null, here: spaces().find((sp) => sp.active)?.name ?? null };
    return [title, ...WHERE_OPTIONS.map((o) => this.menuRow({
      id: `where-${o.id}`, label: o.label, actionIcon: o.icon, hint: hints[o.id],
      onClick: () => this.queueStart({ skill, target, role: getRole(skill), isWorktree: o.isWorktree }),
    })), this.menuSeparator("back"), back];
  }

  // A popup cannot resize, so the skill list and "where" reopen as their own popup, each sized to fit.
  /** @param {string | null} askSkill */
  switchMenuStep(askSkill) {
    const menu = props().menu;
    closeOverlay(props().overlay);
    openMenu({ ...menu, askSkill });
  }

  menuSeparator(id) {
    return div().id(`sep-${id}`).h(1).flex_none().my(3).bg(theme().border);
  }

  // The panel runs the start (`gh44-omnia.start`): this popup closes, which would cancel its async work.
  queueStart(start) {
    pendingStart = start;
    closeOverlay(props().overlay);
    run("gh44-omnia.start");
  }

  // A search shrinks the list, so it scrolls back to the top; a kept offset would show it empty.
  handleMenuSearchChange() {
    this.menuIndex = this.expanded ? this.firstOptionIndex ?? 0 : 0;
    this.optionScroll.scroll_to_item(0);
    this.menuScroll.scroll_to_item(0);
  }

  menuSearchBox() {
    const t = theme();
    return h_flex().h(30).flex_none().px(8).gap(6).items_center().rounded(6).border(1).border_color(t.input).bg(t.background)
      .child(svg(icon("search")).size(13).text_color(t.dim))
      .child(Input.new(this.menuSearch).flex_1().text_size(12).text_color(t.foreground))
      .child(this.clearButton({ id: "clear-menu", state: this.menuSearch, onClear: () => this.handleMenuSearchChange() }));
  }

  // The Filters popover: one row per filter; clicking a row opens its options in place (one at a time).
  filterListRows(menu) {
    const t = theme();
    const { store, groups } = menu;
    const total = groups.reduce((sum, def) => sum + countPicked({ store, def }), 0);
    const rows = groups.flatMap((def) => {
      const count = countPicked({ store, def });
      const isOpen = this.expanded === def.field;
      const handleToggle = (cx) => {
        this.expanded = isOpen ? null : def.field;
        this.menuSearch.set_value("");
        this.shouldSelectFirstOption = !isOpen;
        if (!isOpen) this.menuSearch.focus();
        cx.notify();
      };
      const isActive = this.registerMenuItem({ onClick: handleToggle });
      const header = h_flex().id(`fl-${def.field}`).h(MENU_ROW_HEIGHT).flex_none().px(9).gap(6).items_center().rounded(6).cursor_pointer()
        .bg(isOpen || isActive ? t.selected : t.popover).text_color(count > 0 || isOpen ? t.foreground : t.muted)
        .hover((s) => s.bg(t.selected).text_color(t.foreground))
        .on_click((_e, cx) => handleToggle(cx))
        .child(div().flex_1().child(def.title))
        .when(count > 0, (el) => el.child(div().px(5).rounded(8).bg(t.accent).text_color(t.accent_foreground).text_size(10.5).child(String(count))))
        .child(svg(icon(isOpen ? "chevron-up" : "chevron")).size(12));
      if (!isOpen) return [header];
      this.firstOptionIndex = this.menuItems.length;
      if (this.shouldSelectFirstOption) { this.menuIndex = this.firstOptionIndex; this.shouldSelectFirstOption = false; }
      this.menuListOffset = this.firstOptionIndex;
      const options = this.optionRows({ store, def, scrollHandle: this.optionScroll });
      return [header, v_flex().flex_none().pl(8).pt(4).pb(4).gap(4)
        .child(this.menuSearchBox())
        .child(v_flex().id(`fl-list-${def.field}`).h(Math.min(options.length, FILTER_OPTIONS_VISIBLE) * MENU_ROW_HEIGHT).overflow_y_scrollbar().track_scroll(this.optionScroll).children(options))
        .when(Boolean(def.isMulti), (el) => el.child(this.multiFooter({ store, def })))];
    });
    const handleSave = () => {
      closeOverlay(props().overlay);
      openSaveFilters({ store, scopeLabel: menu.saveContext?.scopeLabel ?? "", defs: menu.saveContext?.defs ?? groups });
    };
    // [Clear all        Save as set…]: Save keeps the filters as a set in the scope picker.
    return [...rows, div().h(1).flex_none().my(3).bg(t.border),
      h_flex().flex_none().h(MENU_FOOTER_HEIGHT).px(4).gap(4).items_center().text_size(12)
        .child(h_flex().id("fl-clear").h(MENU_ROW_HEIGHT - 6).px(6).items_center().rounded(6).text_color(total > 0 ? t.foreground : t.dim)
          .when(total > 0, (el) => el.cursor_pointer().hover((s) => s.bg(t.selected))
            .on_click(() => patchFilters({ store, patch: Object.fromEntries(groups.map((def) => [def.field, defaultsFor(store)[def.field]])) })))
          .child(total > 0 ? "Clear all" : "No filters on"))
        .child(div().flex_1())
        .when(total > 0, (el) => el.child(button({ id: "fl-save", label: "Save as set…", onClick: handleSave })))];
  }

  // A ticket's skill without a worktree first asks where to run. The popup view can outlive one
  // opening, so each new overlay starts on its own step (the skill list, or "where" via askSkill).
  resetMenuStep() {
    this.menuOverlay = props().overlay;
    this.askSkill = props().menu.askSkill ?? null;
    // A skill menu opens with no active row, so nothing looks preselected; ↑/↓ picks one.
    this.menuIndex = props().menu.skills && !this.askSkill ? NO_MENU_ROW : 0;
  }

  menuView() {
    const t = theme();
    const menu = props().menu;
    if (props().overlay !== this.menuOverlay) this.resetMenuStep();
    const groups = menu.groups ?? [];
    this.menuItems = [];
    this.menuListOffset = 0;
    if (menu.isFilterList) {
      // Frameless popup: draw the box ourselves, sized to its content.
      return v_flex().id("hub-filters").size_full().text_size(12.8)
        .track_focus(this.menuHandle).on_key_down((e, cx) => this.handleMenuKey(e, cx))
        .child(v_flex().w_full().flex_none().p(5).gap(1).rounded(8).border(1).border_color(t.border).bg(t.popover).shadow_lg()
          .children(this.filterListRows(menu)));
    }
    const hasSearch = !menu.skills;
    const rows = this.askSkill ? this.askRows({ skill: this.askSkill, target: menu.target })
      : menu.skills ? this.skillRows(menu)
      : groups.filter((def) => groups.length === 1 || def.options.some((o) => this.matchesMenuSearch(o.label))).flatMap((def) => [
        ...(groups.length > 1 && def.title ? [div().flex_none().px(9).pt(8).pb(2).text_size(11).font_semibold().text_color(t.muted).child(def.title)] : []),
        ...(groups.length > 1 && !def.title ? [div().h(1).flex_none().my(3).bg(t.border)] : []),
        ...this.optionRows({ store: menu.store, def, scrollHandle: groups.length === 1 ? this.menuScroll : null }),
      ]);
    this.menuIndex = Math.min(this.menuIndex, Math.max(0, this.menuItems.length - 1));
    const isMulti = !this.askSkill && isMultiSelect(menu);
    const listHeight = menu.height - MENU_PADDING - (hasSearch ? MENU_SEARCH_HEIGHT : 0) - (isMulti ? MENU_FOOTER_HEIGHT : 0);
    return v_flex().id("hub-menu").w_full().bg(t.popover).p(5).gap(4).text_size(12.8)
      .track_focus(this.menuHandle).on_key_down((e, cx) => this.handleMenuKey(e, cx))
      .key_context(SHARED_KEYS.pickContext)
      .on_action("pick-prev", (_e, cx) => this.handleMenuStep("up", cx))
      .on_action("pick-next", (_e, cx) => this.handleMenuStep("down", cx))
      .on_action("pick-enter", (_e, cx) => this.handleMenuStep("enter", cx))
      .on_action("pick-close", (_e, cx) => this.handleMenuStep("escape", cx))
      .when(hasSearch, (el) => el.child(this.menuSearchBox()))
      .child(v_flex().id("hub-menu-list").h(listHeight).overflow_y_scrollbar().track_scroll(this.menuScroll).children(rows))
      .when(isMulti, (el) => el.child(div().h(1).flex_none().bg(t.border)).child(this.multiFooter({ store: menu.store, def: groups[0] })));
  }

  // ---------- panel ----------

  // A main tab: icon, name and count pill, with an accent underline when shown. Pressing and
  // moving onto another tab drags it; the accent line shows where it lands. A plain click shows it.
  /**
   * @param {{ id: import("./settings.js").PanelTab, label: string, iconName: string, count: number | null, isOn: boolean,
   *   isAlert?: boolean, isCompact?: boolean, index: number, order: import("./settings.js").PanelTab[] }} params
   */
  tabButton({ id, label, iconName, count, isOn, isAlert = false, isCompact = false, index, order }) {
    const t = theme();
    const drag = this.tabDrag;
    const isDragging = Boolean(drag?.isMoved);
    const isLineBefore = isDragging && drag?.to === index;
    const isLineAfter = isDragging && drag?.to === order.length && index === order.length - 1;
    return v_flex().id(`tab-${id}`).relative().flex_none().h_full().px(4).cursor_pointer()
      .when(isDragging && drag?.tab === id, (el) => el.opacity(0.5))
      .when(isLineBefore || isLineAfter, (el) => el.child(div().absolute().top(6).bottom(6).w(2).rounded(1).bg(t.accent)
        .when(isLineBefore, (line) => line.left(-1))
        .when(isLineAfter, (line) => line.right(-1))))
      .on_mouse_down("left", (_e, cx) => { this.tabDrag = { tab: id, to: null, isMoved: false }; cx.notify(); })
      .on_mouse_move((e, cx) => {
        if (!this.tabDrag) return;
        const to = index + Number(e.local_position.x > e.bounds.width / 2);
        const isMoved = this.tabDrag.isMoved || this.tabDrag.tab !== id;
        if (to === this.tabDrag.to && isMoved === this.tabDrag.isMoved) return;
        this.tabDrag = { ...this.tabDrag, to, isMoved };
        cx.notify();
      })
      .on_mouse_up("left", (_e, cx) => {
        const done = this.tabDrag;
        this.tabDrag = null;
        if (done?.isMoved && done.to !== null) {
          setShared(STORE.tabOrder, moveTab({ order, tab: done.tab, to: done.to }));
        } else {
          this.settingsView.close();
          setShared(STORE.tab, id);
        }
        cx.notify();
      })
      .when(isCompact && !isOn, (el) => el.tooltip(label))
      .child(h_flex().flex_1().px(isCompact ? 6 : 8).gap(isCompact ? 5 : 7).items_center().text_size(13.5).font_medium()
        .text_color(isOn ? t.foreground : t.muted).hover((s) => s.text_color(t.foreground))
        .child(svg(icon(iconName)).size(15))
        .when(!isCompact || isOn, (el) => el.child(label))
        .when(count !== null, (el) => el.child(div().px(6).rounded(8).text_size(11)
          .bg(isAlert ? palette(t).danger : isOn ? t.accent : t.raised).text_color(isAlert ? t.background : isOn ? t.accent_foreground : t.muted).child(String(count)))))
      .child(div().h(2).w_full().rounded(1).bg(isOn ? t.accent : t.surface));
  }

  // The shown tabs in the saved order.
  /** @param {{ tab: import("./settings.js").PanelTab, settings: import("./settings.js").Settings, countOf: (key: string) => number | null }} params */
  headerTabs({ tab, settings, countOf }) {
    const shown = getTabOrder(shared(STORE.tabOrder)).filter((id) => {
      switch (id) {
        case "github": return settings.shouldShowGithub;
        case "linear": return settings.shouldShowLinear;
        case "oncall": return settings.shouldShowOncall;
        case "context": return settings.shouldShowContext;
        default: {
          /** @type {never} */
          const unknownTab = id;
          return unknownTab;
        }
      }
    });
    /** @param {import("./settings.js").PanelTab} id */
    const details = (id) => {
      switch (id) {
        case "github": return { label: "GitHub", iconName: "github", count: countOf(this.githubKey), isAlert: false };
        case "linear": return { label: "Linear", iconName: "linear", count: countOf(this.linearKey), isAlert: false };
        case "oncall": return { label: "On-call", iconName: "oncall", count: this.oncallView.unseenCount() || null, isAlert: true };
        case "context": return { label: "Overview", iconName: "context", count: this.contextView.attentionCount() || null, isAlert: true };
        default: {
          /** @type {never} */
          const unknownTab = id;
          return unknownTab;
        }
      }
    };
    const tabs = shown.map((id) => ({ id, ...details(id) }));
    // Too narrow for every label: the tabs not shown keep their icon and count; the label is their tooltip.
    const isCompact = this.tabListWidth !== null && !doTabsFit({ tabs, width: this.tabListWidth });
    return tabs.map((t, index) => this.tabButton({ ...t, isOn: tab === t.id, isCompact, index, order: shown }));
  }

  // The search box "/" focuses on a tab; Context has none.
  /** @param {import("./settings.js").PanelTab} tab */
  searchFor(tab) {
    switch (tab) {
      case "github": return this.githubSearch;
      case "linear": return this.linearSearch;
      case "oncall": return this.oncallView.search;
      case "context": return null;
      default: {
        /** @type {never} */
        const unknownTab = tab;
        return unknownTab;
      }
    }
  }

  // ---------- Overview ----------

  // The current repo's loaded PRs, for Overview to find the PR on the agent's branch (and its title's ticket).
  /** @returns {{ branch: string, url: string, title: string }[]} */
  contextPullRequests() {
    const result = cache.get(this.githubKey)?.result;
    return result?.status === "success" ? result.items.map((/** @type {PullRequestItem} */ pr) => ({ branch: pr.branch, url: pr.url, title: pr.title })) : [];
  }

  // A PR's group in the GitHub tab's grouping, for an Overview row.
  /** @param {PullRequestItem} pr */
  pullRequestGroupOf(pr) {
    const id = getPullRequestGroup({ pr, login: session.login });
    return PULL_REQUEST_GROUPS.find((g) => g.id === id);
  }

  // A PR or ticket a GitHub or Linear list loaded already, from the freshest list that has it, and
  // when that list loaded: an Overview row shows it until its own fetch lands, and again whenever the
  // list is newer than that fetch.
  /** @param {{ prefix: "gh|" | "ln|", isItem: (item: Record<string, any>) => boolean }} params @returns {{ item: any, at: number } | null} */
  findListed({ prefix, isItem }) {
    /** @type {{ item: any, at: number } | null} */
    let found = null;
    for (const [key, entry] of cache) {
      const item = key.startsWith(prefix) && entry.result?.status === "success" ? entry.result.items.find(isItem) : undefined;
      const at = typeof entry.at === "number" ? entry.at : 0;
      if (item && (!found || at > found.at)) found = { item, at };
    }
    return found;
  }

  /** @param {string} url @returns {{ item: PullRequestItem, at: number } | null} */
  findListedPullRequest(url) {
    return this.findListed({ prefix: "gh|", isItem: (pr) => pr.url === url });
  }

  /** @param {string} identifier @returns {{ item: IssueItem, at: number } | null} */
  findListedIssue(identifier) {
    return this.findListed({ prefix: "ln|", isItem: (issue) => issue.identifier === identifier });
  }

  // Sends an Overview row's skill to the focused agent as its slash command; a skill or ref that is not
  // one is not sent, and a toast says why.
  /** @param {{ agent: import("herdr").AgentInfo, skill: string, ref: string, cx: import("gpui-kit").Context }} params */
  sendSkillToAgent({ agent, skill, ref, cx }) {
    const command = toAgentCommand({ skill, ref });
    if (command.status === "error") {
      notify({ title: `Did not send ${shortSkill(skill)} to ${agent.tab_name}`, body: getRefusalText(command.reason), level: "warning" });
      return;
    }
    this.sendToAgent({ agent, text: command.text, what: shortSkill(skill), cx });
  }

  // Sends an Overview row's action to the focused agent (context/client.js runInAgent); a failure says why.
  /** @param {{ agent: import("herdr").AgentInfo, text: string, what: string, cx: import("gpui-kit").Context }} params */
  sendToAgent({ agent, text, what, cx }) {
    cx.spawn(async () => {
      const r = await runInAgent({ terminal: agent.address, text });
      if (r.status === "error") notify({ title: `Did not send ${what} to ${agent.tab_name}`, body: getSendFailureText(r), level: "warning" });
    });
  }

  /** @param {import("./settings.js").PanelTab} tab */
  mainView(tab) {
    if (this.settingsView.isOpen) return this.settingsView.render();
    switch (tab) {
      case "github": return this.githubView();
      case "linear": return this.linearView();
      case "oncall": return this.oncallView.render({ openSettings: (cx) => { this.settingsView.open({ cx, section: "oncall" }); cx.notify(); } });
      case "context": return this.contextView.render();
      default: {
        /** @type {never} */
        const unknownTab = tab;
        return unknownTab;
      }
    }
  }

  render(cx) {
    if (this.gh44Dialog) return this.gh44Dialog.render();
    if (this.omniaIconsDialog) return this.omniaIconsDialog.render();
    if (this.caseEditorDialog) return this.caseEditorDialog.render();
    if (this.rowDetailsDialog) return this.rowDetailsDialog.render();
    if (this.oncallTextDialog) return this.oncallTextDialog.render();
    if (this.oncallTriageDialog) return this.oncallTriageDialog.render();
    if (this.filterSavePopup) return this.filterSavePopup.render();
    if (this.reportView) return this.reportView.render();
    if (this.isMenu) return this.menuView();
    const settings = readPanelSettings();
    frame = { settings, tab: getShownTab({ saved: shared(STORE.tab), settings }) };
    try {
      return this.renderPanel(cx);
    } finally {
      frame = null;
    }
  }

  /** @param {import("gpui-kit").Context} cx */
  renderPanel(cx) {
    // Herdr re-renders on every space, tab or focus change: switch repos now instead of on the
    // next tick. render may not notify, and spawn runs its body at once, so the task sleeps
    // past this render before the tick (a notify inside render throws and strands the load).
    const folder = currentFolder();
    if (folder !== this.folder && folder !== this.pendingFolder) {
      this.pendingFolder = folder;
      cx.spawn(async (cx) => { await cx.sleep(0); this.pendingFolder = undefined; this.tick(cx); });
    }
    const t = theme();
    const tab = currentTab();
    const settings = getPanelSettings();
    const isLoading = inflight.has(this.githubKey) || inflight.has(this.linearKey);
    const countOf = (key) => {
      const result = cache.get(key)?.result;
      return result?.status === "success" ? (result.total ?? result.items.length) : null;
    };
    // Flat on the layout's sheet: the sheet draws the rounded edge, its divider the line beside the terminals.
    return v_flex().id("hub").size_full().min_h(0).overflow_hidden().bg(t.background)
      .text_color(t.foreground).text_size(13)
      .track_focus(this.handle).on_key_down((e, cx) => this.handleKey(e, cx))
      // Only the root reports its size: the tab list gets the panel width less the bar's padding and buttons.
      .on_size_change((size, cx) => {
        const next = toLogicalPx(size.width) - TAB_BAR_CHROME;
        if (this.tabListWidth === next) return;
        this.tabListWidth = next;
        cx.notify();
      })
      .child(h_flex().id("hub-tabs").flex_none().h(TAB_BAR_HEIGHT).px(GUTTER - 4).gap(2).items_end().bg(t.background).border_b(1).border_color(t.border)
        // Let go anywhere else in the bar: the drag ends where it was.
        .on_mouse_up("left", (_e, cx) => { if (this.tabDrag) { this.tabDrag = null; cx.notify(); } })
        // Tabs scroll sideways in a narrow panel; refresh and settings stay pinned on the right.
        .child(h_flex().id("hub-tab-list").flex_1().min_w(0).h_full().gap(2).items_end().overflow_x_scroll()
          .children(this.headerTabs({ tab, settings, countOf })))
        .child(div().id("hub-refresh").flex_none().self_center().size(26).flex().items_center().justify_center().rounded(6).cursor_pointer()
          .text_color(t.muted).hover((s) => s.bg(t.hover)).tooltip("Refresh")
          .on_click((_e, cx) => this.handleRefresh(cx))
          .child(isLoading ? svg(SPINNER_ICON).size(14).text_color(t.working).spin(SPINNER_PERIOD_MS) : svg(icon("refresh")).size(14)))
        .child(div().id("hub-settings").flex_none().self_center().size(26).flex().items_center().justify_center().rounded(6).cursor_pointer()
          .text_color(this.settingsView.isOpen ? t.foreground : t.muted).when(this.settingsView.isOpen, (el) => el.bg(t.hover)).hover((s) => s.bg(t.hover))
          .tooltip(this.settingsView.isOpen ? "Close settings" : "Settings")
          .on_click((_e, cx) => {
            if (this.settingsView.isOpen) this.settingsView.close();
            // On a Linear tab asking for its key, land on the key.
            else this.settingsView.open({ cx, section: this.isLinearKeyMissing() ? "linear" : undefined });
            cx.notify();
          })
          .child(svg(icon("settings")).size(14))))
      .child(this.mainView(tab));
  }
}
