// The New work dialog (slice 6.1, desk.js renderNewWork, 03 §4.8): a head, one field, the line
// "[machine] / [where] / [checkout] → [type]" (the New agent box's order, round 7), then Recent,
// Cancel esc and Start ↵.
// Opened with io/newWork.js openNewWork as a dialog overlay of gh44-desk ({ part: "newWork" }); the
// panel pops in (A5). ↵ starts, ⇧↵ adds a line, ⌘↵ starts too; / picks a skill, @ a file and # a
// PR or issue of the repo (a token: #171 shown, its link sent). Tab walks field, pickers and buttons.
// esc closes the innermost open thing: an open select's menu or the / @ # list, else the dialog
// (from any field in it). esc or Cancel keeps the draft (omnia.desk.nwDraft); the picks live in
// omnia.desk.nw.
// Round 6 brings back the New agent box's picks: [where] searches repos and spaces (Recent first),
// [checkout] lists the repo's main checkout and worktrees, and a new worktree's branch is typed in
// place (a ticket in the task fills it; empty shows the name it will get). [type] offers "Under a
// lead" for the leads on this computer in the picked repo. The menus are parts/newWorkSelect.js.
import { div } from "gpui-kit";
import { v_flex, h_flex, TextareaState, Textarea, InputState, Input, ScrollHandle, Popup } from "gpui-base";
import { props, closeOverlay, exec, spaces, checking, home } from "herdr";
import {
  NEW_WORK_COPY, getWhereValue, getWhereGroups, pickWhere, pickMachine, filterGroups, getChoiceRepo, getRepoMain,
  getCheckoutOptions, fitCheckout, getTypeGroups, getTypeLabel, getLeadChoices, getTypeValue, readTypeValue, getMachineOptions, getOptionLabel, fitChoice, pickSpace,
  getSuggestedWorktree, getBranchPlaceholder, getShownRecent, getRecentText, getPickerQuery, insertPick, getLinkMatches,
} from "../model/newWork.js";
import { getMember, LOCAL_MACHINE } from "../model/world.js";
import { AUTO_REPO, NEW_WORKTREE } from "../lib/agents/newAgent.js";
import { getTriggerMatches, readRepoPathSteps, getPathMatches, toToken } from "../lib/agents/triggers.js";
import { LIST_SKILLS, readSkills } from "../lib/agents/skills.js";
import { button, iconButton, hoverLayer, field, trackHover, isHovered } from "../ui/kit.js";
import { icon } from "../ui/icons.js";
import { pop, enter, isEntered } from "../ui/motion.js";
import { readStore, writeStore } from "../io/shared.js";
import { readWorld, isDemo } from "../io/live.js";
import { requestStart, forgetNewWork, loadNwSources, readNwSourcesSeen, loadWorktrees, loadLinks } from "../io/newWork.js";
import { showToast } from "../io/toasts.js";
import { MENU_KEYS, selectMenu, getMenuItems, getMenuChild } from "./newWorkSelect.js";

/** @typedef {import("../ui/kit.js").Ui} Ui */
/** @typedef {import("../model/newWork.js").NwChoice} NwChoice */
/** @typedef {import("../model/newWork.js").NwOption} NwOption */
/** @typedef {import("../model/newWork.js").NwGroup} NwGroup */
/** @typedef {import("../model/newWork.js").NwWorktree} NwWorktree */
/** @typedef {import("../model/newWork.js").SpaceRepo} SpaceRepo */
/** @typedef {import("../lib/agents/triggers.js").TriggerItem} TriggerItem */
/** @typedef {"where" | "checkout" | "type" | "machine"} PickerKey */

// desk.css #nwDlg: 760 wide, the field at least 112 tall, 15px text.
const PANEL_W = 760;
const TEXT_H = 112;
// The / @ # list: rows shown, and where it sits (over the sentence, under the field's text).
const PICK_ROWS = 6;
const PICK_OVERLAP = 8;
// A select's menu: the [where] menu is wider, for repo paths and hints.
const MENU_W = { where: 300, other: 240 };
// The type menu searches once it lists this many (a child of each lead).
const TYPE_SEARCH_MIN = 7;
// A new worktree's branch field: wide enough for a ticket's or a few words' branch.
const BRANCH_W = 150;
// A press outside an open menu closes it; its click on the same picker must not reopen it.
const REOPEN_GUARD_MS = 400;
// The draft is saved once typing pauses this long (every save re-renders every Desk part).
const DRAFT_PAUSE_MS = 400;
const PATHS_MS = 15_000;
const SKILLS_MS = 10_000;
const STAGE_KEY = "panel";
// Tab order: the field, the four pickers (a new worktree's branch field stands for the checkout), Cancel, Start.
const STOPS = ["text", "machine", "where", "checkout", "type", "cancel", "start"];

const TASK_CONTEXT = "DeskNwTask";
const PICK_CONTEXT = "DeskNwPick";
const BRANCH_CONTEXT = "DeskNwBranch";
const DIALOG_CONTEXT = "DeskNw";
// esc closes the dialog from its fields (an Input would keep it from Herdr's own esc). The / @ #
// list and a select's menu bind their own esc, deeper, so it closes only them.
const ESCAPE_KEYS = [DIALOG_CONTEXT, TASK_CONTEXT, BRANCH_CONTEXT]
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
    { keystroke: "up", action: "nw-pick-prev" },
    { keystroke: "down", action: "nw-pick-next" },
    { keystroke: "enter", action: "nw-pick" },
    { keystroke: "tab", action: "nw-pick" },
    { keystroke: "escape", action: "nw-pick-dismiss" },
  ].map((k) => ({ ...k, context: `${PICK_CONTEXT} > Input` })),
  ...[
    { keystroke: "enter", action: "nw-start" },
    { keystroke: "down", action: "nw-branch-menu" },
    { keystroke: "tab", action: "nw-next" },
    { keystroke: "shift-tab", action: "nw-prev" },
  ].map((k) => ({ ...k, context: `${BRANCH_CONTEXT} > Input` })),
  ...MENU_KEYS,
  ...ESCAPE_KEYS,
  { keystroke: "tab", action: "nw-next", context: DIALOG_CONTEXT },
  { keystroke: "shift-tab", action: "nw-prev", context: DIALOG_CONTEXT },
];

/**
 * A list read for the dialog: loading, failed, or its value.
 * @template T @typedef {{ status: "loading" } | { status: "error" } | { status: "success", value: T }} Loaded
 */

/**
 * The dialog's own state, on the view (one dialog per overlay copy).
 * @typedef {{ input: any, overlay: string | null, handles: Record<string, any>, stages: Record<string, "from" | "to">,
 *   menu: PickerKey | null, menuIndex: number, search: any, scroll: any, branch: any, branchSuggested: string, isBranchEdited: boolean,
 *   isBranchFocused: boolean, pickIndex: number, dismissed: string | null, lastQuery: string | null,
 *   skills: { name: string, description: string }[] | null, paths: Record<string, any>, links: Record<string, Loaded<TriggerItem[]>>,
 *   worktrees: Record<string, Loaded<NwWorktree[]>>, sources: import("../io/newWork.js").NwSources | null,
 *   draftAt: number, isStarted: boolean, closedMenu: PickerKey | null, closedAt: number }} NwState
 */

/** @param {any} view @returns {NwState | null} */
const stateOf = (view) => view.newWork ?? null;

/** @param {{ view: any, cx: any }} params */
export const init = ({ view, cx }) => {
  if (checking() || view.part !== "newWork") return;
  // No placeholder of its own: Textarea draws it in the text color; body() draws it in fg-subtle.
  const input = TextareaState.new({ value: "" });
  const draft = readStore("nwDraft");
  input.set_value(draft && typeof draft === "object" ? /** @type {any} */ (draft) : String(draft ?? ""));
  input.set_soft_wrap(true);
  const search = InputState.new({ value: "" });
  const branch = InputState.new({ value: "" });
  /** @type {NwState} */
  const nw = {
    input, overlay: props()?.overlay ?? null,
    handles: Object.fromEntries([...STOPS.filter((s) => s !== "text"), "menu"].map((s) => [s, cx.focus_handle()])),
    stages: {}, menu: null, menuIndex: 0, search, scroll: ScrollHandle.new(), branch, branchSuggested: "", isBranchEdited: false, isBranchFocused: false,
    pickIndex: 0, dismissed: null, lastQuery: null, skills: null, paths: {}, links: {}, worktrees: {}, sources: readNwSourcesSeen(),
    draftAt: 0, isStarted: false, closedMenu: null, closedAt: 0,
  };
  view.newWork = nw;
  cx.bind_keys(KEYS);
  input.on("change", (_e, cx) => handleChange({ view, cx }));
  input.on("submit", (e, cx) => {
    if (e.secondary) handleStart({ view, cx });
  });
  search.on("change", (_e, cx) => {
    nw.menuIndex = 0;
    cx.notify();
  });
  branch.on("change", (_e, cx) => {
    const value = branch.value();
    nw.isBranchEdited = value !== "" && value !== nw.branchSuggested;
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
  syncBranch(nw);
  input.focus();
  const len = input.value().length;
  input.set_selected_range({ start: len, end: len });
  enter({ stages: nw.stages, key: STAGE_KEY, cx, motion: view.motion });
  cx.spawn(async (/** @type {any} */ cx) => {
    nw.sources = await loadNwSources();
    cx.notify();
  });
};

// The dialog went (Cancel, esc, a click away, Start): keep what was typed, unless it started or
// another dialog replaced it (that one already read the draft, and a lead's menu may have set it).
/** @param {{ view: any }} params */
export const close = ({ view }) => {
  const nw = stateOf(view);
  if (!nw) return;
  const current = readStore("nwOverlay");
  if (!nw.isStarted && (current === null || current === nw.overlay)) writeStore({ name: "nwDraft", value: readDraft(nw) });
  forgetNewWork(nw.overlay);
};

// The draft: the text, or with its # tokens a snapshot that restores them.
/** @param {NwState} nw */
const readDraft = (nw) => (nw.input.tokens().length ? nw.input.content() : nw.input.value());

// ── What the dialog reads ──

/** @returns {NwChoice} */
const readChoice = () => /** @type {NwChoice} */ ({ ...readStore("nw") });

const readLeadId = () => /** @type {string | null} */ (readStore("nwLead"));

/** @param {NwState | null} nw @returns {SpaceRepo[]} */
const readSpaceRepos = (nw) => nw?.sources?.spaceRepos ?? [];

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
  syncBranch(nw);
  nw.draftAt = Date.now();
  cx.timer.after(DRAFT_PAUSE_MS, () => {
    if (Date.now() - nw.draftAt < DRAFT_PAUSE_MS || nw.isStarted) return;
    writeStore({ name: "nwDraft", value: readDraft(nw) });
  });
  cx.notify();
};

// The branch field follows the task's ticket until you type in it (the New agent box's syncBranch).
/** @param {NwState} nw */
const syncBranch = (nw) => {
  const suggested = getSuggestedWorktree({ text: nw.input.value(), isChild: readWhere(nw).isChild });
  if (nw.isBranchEdited || suggested === nw.branchSuggested) return;
  nw.branchSuggested = suggested;
  nw.branch.set_value(suggested);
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
  const lead = readLeadId();
  const { choice, spaceRepos, repo, isChild } = readWhere(nw);
  const worktrees = readWorktreesSeen({ nw, repo });
  const checkout = fitCheckout({ checkout: choice.checkout, options: readCheckoutOptions({ nw, choice, repo, isChild, worktrees }) });
  nw.isStarted = true;
  requestStart({
    text, choice: { ...choice, checkout }, lead, spaceRepos, worktrees,
    branch: checkout === NEW_WORKTREE ? nw.branch.value().trim() || null : null,
  });
  closeDialog(nw);
};

/** @param {{ view: any }} params */
const handleCancel = ({ view }) => {
  const nw = stateOf(view);
  if (!nw) return;
  writeStore({ name: "nwDraft", value: readDraft(nw) });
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
  syncBranch(nw);
  writeStore({ name: "nwDraft", value: text });
  cx.notify();
};

/** @param {{ view: any, step: number, cx: any }} params */
const handleTab = ({ view, step, cx }) => {
  const nw = stateOf(view);
  if (!nw) return;
  const { choice, isLocal } = readWhere(nw);
  const hasBranch = isLocal && choice.checkout === NEW_WORKTREE;
  // A remote start has no checkout to tab to.
  const stops = isLocal ? STOPS : STOPS.filter((s) => s !== "checkout");
  const at = nw.isBranchFocused ? stops.indexOf("checkout") : stops.findIndex((s) => (s === "text" ? false : nw.handles[s]?.is_focused()));
  const next = stops[((at < 0 ? 0 : at) + step + stops.length) % stops.length];
  nw.menu = null;
  if (next === "text") nw.input.focus();
  else if (next === "checkout" && hasBranch) nw.branch.focus();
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

// A pick: a skill or path as text; a PR or issue as a token over the # word (#171 shown, its link
// sent, as the New agent box did), with a space after it.
/** @param {{ view: any, item: { kind: string, value: string }, cx: any }} params */
const handlePick = ({ view, item, cx }) => {
  const nw = stateOf(view);
  const query = nw ? readQuery(nw) : null;
  if (!nw || !query) return;
  const text = nw.input.value();
  const cursor = nw.input.selected_range().end;
  if (item.kind === "pr" || item.kind === "issue") {
    const rest = /^\S*/.exec(text.slice(cursor))?.[0].length ?? 0;
    nw.input.replace_range_with_token({ start: query.start, end: cursor + rest }, toToken({ kind: item.kind, value: item.value, repo: readWhere(nw).repo }));
    if (!/^\s/.test(nw.input.value().slice(nw.input.selected_range().end))) nw.input.replace(" ");
  } else {
    const next = insertPick({ text, cursor, query, value: item.value });
    nw.input.set_value(next.text);
    nw.input.set_selected_range({ start: next.cursor, end: next.cursor });
  }
  nw.input.focus();
  syncBranch(nw);
  cx.notify();
};

// ── Choices ──

/** @param {{ key: PickerKey, value: string, nw: NwState }} params */
const writeChoice = ({ key, value, nw }) => {
  const world = readWorld();
  const choice = readChoice();
  switch (key) {
    case "where":
      writeStore({ name: "nw", value: pickWhere({ world, choice, value, spaceRepos: readSpaceRepos(nw) }) });
      return;
    case "machine":
      writeStore({ name: "nw", value: pickMachine({ world, choice, machine: value }) });
      return;
    case "type": {
      const { type, lead } = readTypeValue(value);
      // A lead's child starts in its lead's space, as "New child" from its menu does.
      const leadSpace = lead ? getMember({ world, id: lead })?.space ?? null : null;
      if (lead) writeStore({ name: "nwLead", value: lead });
      writeStore({ name: "nw", value: leadSpace ? { ...pickSpace({ world, choice, space: leadSpace }), type } : { ...choice, type } });
      nw.isBranchEdited = false;
      syncBranch(nw);
      return;
    }
    case "checkout":
      writeStore({ name: "nw", value: { ...choice, checkout: value } });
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
  cx.notify();
};

/** @param {{ view: any, key: PickerKey, value: string | null, cx: any }} params */
const closeMenu = ({ view, key, value, cx }) => {
  const nw = stateOf(view);
  if (!nw) return;
  if (value !== null) writeChoice({ key, value, nw });
  nw.menu = null;
  if (key === "checkout" && value === NEW_WORKTREE) nw.branch.focus();
  else nw.handles[key]?.focus();
  cx.notify();
};

// ── Pieces ──

/**
 * A select in the sentence: the field look sized to its value, a 12px chevron; its menu pops under
 * it (Popup, parts/newWorkSelect.js). children: what the field shows in place of the value's label.
 * @param {{ view: any, ui: Ui, key: PickerKey, groups: NwGroup[], value: string | null, isSearchable?: boolean, searchPlaceholder?: string,
 *   children?: any[] | null, iconName?: string | null, label?: string | null }} params
 */
const picker = ({ view, ui, key, groups, value, isSearchable = false, searchPlaceholder = "", children = null, iconName = null, label = null }) => {
  const { tokens, c } = ui;
  const nw = stateOf(view);
  const isOpen = nw?.menu === key;
  const handle = nw?.handles[key];
  const isFocused = Boolean(handle?.is_focused()) && !isOpen;
  const id = `nw-${key}`;
  const options = getMenuItems(groups).options;
  /** @param {any} cx */
  const toggle = (cx) => {
    // The press that closed this menu from outside (on_mouse_down_out) does not open it again.
    if (nw?.closedMenu === key && Date.now() - nw.closedAt < REOPEN_GUARD_MS) return;
    if (isOpen) closeMenu({ view, key, value: null, cx });
    else openMenu({ view, key, groups, value, isSearchable, cx });
  };
  const shown = label ?? getOptionLabel({ options, value });
  let trigger = field({
    id, ui, isFocused,
    onClick: children ? null : toggle,
    children: children ?? [
      ...(iconName ? [icon({ name: iconName, size: tokens.size.iconSm, color: c.textMuted })] : []),
      div().whitespace_nowrap().child(shown),
      icon({ name: "down", size: tokens.size.iconSm, color: c.textMuted }),
    ],
  });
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
    emptyText: NEW_WORK_COPY.noMatch, focus: nw.handles.menu, scroll: nw.scroll, width: key === "where" ? MENU_W.where : MENU_W.other,
    onMove: (step, cx) => {
      if (count === 0) return;
      nw.menuIndex = (Math.min(nw.menuIndex, count - 1) + step + count) % count;
      nw.scroll.scroll_to_item(Math.max(0, getMenuChild({ groups: shown, n: nw.menuIndex })));
      cx.notify();
    },
    onPick: (picked, cx) => closeMenu({ view, key, value: picked, cx }),
    onClose: (cx) => closeMenu({ view, key, value: null, cx }),
    onMouseDownOut: (cx) => {
      nw.menu = null;
      nw.closedMenu = key;
      nw.closedAt = Date.now();
      cx.notify();
    },
  });
};

// A new worktree's checkout: its branch typed in place (the New agent box's checkout part), the
// name it will get shown while empty, and the chevron that opens the checkout menu.
/** @param {{ view: any, ui: Ui, text: string, repo: string, isChild: boolean, groups: NwGroup[] }} params */
const branchChildren = ({ view, ui, text, repo, isChild, groups }) => {
  const { tokens, c } = ui;
  const nw = /** @type {NwState} */ (stateOf(view));
  const chevronId = "nw-checkout-open";
  const isChevronHover = isHovered({ ui, id: chevronId });
  return [
    icon({ name: "branch", size: tokens.size.iconSm, color: c.action }),
    div().id("nw-branch").relative().w(BRANCH_W).key_context(BRANCH_CONTEXT)
      .on_action("nw-start", (/** @type {any} */ _e, /** @type {any} */ cx) => handleStart({ view, cx }))
      .on_action("nw-branch-menu", (/** @type {any} */ _e, /** @type {any} */ cx) => openMenu({ view, key: "checkout", groups, value: NEW_WORKTREE, isSearchable: false, cx }))
      .when(nw.branch.value() === "", (/** @type {any} */ b) => b.child(div().absolute().top(0).left(0).w_full().truncate().text_size(tokens.type.sm).text_color(c.textSubtle)
        .child(getBranchPlaceholder({ text, repo, isChild }))))
      .child(Input.new(nw.branch).w_full().text_size(tokens.type.sm).text_color(c.text))
      .tooltip(NEW_WORK_COPY.branchTip),
    trackHover(div().id(chevronId).relative().flex_none().size(tokens.size.ctlHSm - 4).flex().items_center().justify_center().rounded(tokens.radius.sm).cursor_pointer()
      .child(hoverLayer({ id: `${chevronId}-hover`, ui, isOn: isChevronHover, color: c.hover, radius: tokens.radius.sm }))
      .child(icon({ name: "down", size: tokens.size.iconSm, color: isChevronHover ? c.text : c.textMuted }))
      .on_mouse_down("left", (/** @type {any} */ _e, /** @type {any} */ cx) => cx.stop_propagation())
      .on_click((/** @type {any} */ _e, /** @type {any} */ cx) => {
        if (nw.closedMenu === "checkout" && Date.now() - nw.closedAt < REOPEN_GUARD_MS) return;
        if (nw.menu === "checkout") closeMenu({ view, key: "checkout", value: null, cx });
        else openMenu({ view, key: "checkout", groups, value: NEW_WORKTREE, isSearchable: false, cx });
      }), { ui, id: chevronId }),
  ];
};

// The / @ # list under the field's text: mono values, a skill's description or a link's title after it.
/** @param {{ view: any, ui: Ui, list: NonNullable<ReturnType<typeof readPicker>> }} params */
const pickList = ({ view, ui, list }) => {
  const { tokens, c } = ui;
  const nw = /** @type {NwState} */ (stateOf(view));
  const picked = Math.min(nw.pickIndex, list.items.length - 1);
  const box = v_flex().id("nw-pick").absolute().top(tokens.size.headH + 1 + TEXT_H - PICK_OVERLAP).left(tokens.space.s6).right(tokens.space.s6)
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

// A # token in the field: the link's #number in mono on a quiet chip; a ring while it is selected.
/** @param {{ ui: Ui, ctx: import("gpui-base").InlineTokenContext }} params */
const tokenChip = ({ ui, ctx }) => {
  const { tokens, c } = ui;
  return h_flex().h(Math.min(tokens.size.chipH, ctx.line_height)).px(tokens.space.s2).items_center().rounded(tokens.radius.sm).bg(c.selected)
    .border(1).border_color(ctx.selected ? c.focus : c.selected)
    .child(div().font_family(ui.mono).text_size(tokens.type.sm).text_color(c.text).child(ctx.token.label ?? ctx.token.text));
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
    if (!list || list.items.length === 0) return;
    nw.pickIndex = (Math.min(nw.pickIndex, list.items.length - 1) + step + list.items.length) % list.items.length;
    cx.notify();
  };
  const textarea = Textarea.new(nw.input).size_full().text_size(tokens.type.md).text_color(c.text)
    .token((/** @type {any} */ ctx) => tokenChip({ ui, ctx }));
  const placeholder = div().absolute().top(tokens.space.s5).left(tokens.space.s6).text_size(tokens.type.md).text_color(c.textMuted)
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
  return box.key_context(TASK_CONTEXT)
    .on_action("nw-start", (/** @type {any} */ _e, /** @type {any} */ cx) => handleStart({ view, cx }))
    .on_action("nw-newline", (/** @type {any} */ _e, /** @type {any} */ cx) => {
      nw.input.replace("\n");
      cx.notify();
    })
    .child(textarea);
};

// "[machine] / [where] / [checkout] → [type]", the New agent box's order. Another machine drops
// the checkout: its space decides.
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
  const recent = /** @type {unknown[]} */ (readStore("nwWhere") ?? []);
  const seeded = recent.length ? recent : (nw?.sources?.recentRepos ?? []).map((r) => `repo:${r}`);
  const whereGroups = getWhereGroups({ spaces: world.spaces, spaceRepos: readSpaceRepos(nw), listed: nw?.sources?.listed ?? [], recent: seeded });
  const whereValue = getWhereValue(choice);
  const whereIcon = !isLocal ? "server" : whereValue === AUTO_REPO ? "search" : "folder";
  const sep = (/** @type {string} */ text) => div().flex_none().text_color(c.textSubtle).child(text);
  /** @type {NwGroup[]} */
  const checkoutGroups = [{ title: null, options: checkoutOptions }];
  return h_flex().id("nw-sentence").w_full().flex_wrap().items_center().gap(tokens.space.s3).px(tokens.space.s6).py(tokens.space.s5)
    .border_t(1).border_color(c.hairline).text_size(tokens.type.sm).text_color(c.textMuted)
    .child(picker({
      view, ui, key: "machine", groups: [{ title: null, options: getMachineOptions({ spaces: world.spaces }) }], value: choice.machine,
      iconName: isLocal ? "laptop" : "server",
    }))
    .child(sep("/"))
    .child(picker({
      view, ui, key: "where", groups: whereGroups, value: whereValue, isSearchable: true, searchPlaceholder: NEW_WORK_COPY.searchWhere, iconName: whereIcon,
    }))
    .when(isLocal, (/** @type {any} */ el) => el.child(sep("/"))
      .child(picker({
        view, ui, key: "checkout", groups: checkoutGroups, value: checkout,
        iconName: checkout === NEW_WORKTREE ? null : "branch",
        children: checkout === NEW_WORKTREE && nw ? branchChildren({ view, ui, text: nw.input.value(), repo, isChild, groups: checkoutGroups }) : null,
      })))
    .child(sep("→"))
    .child(picker({
      view, ui, key: "type", groups: typeGroups, value: typeValue, label: getTypeLabel({ groups: typeGroups, value: typeValue }),
      iconName: choice.type === "agent" ? null : "crown",
      isSearchable: getMenuItems(typeGroups).options.length >= TYPE_SEARCH_MIN, searchPlaceholder: NEW_WORK_COPY.searchType,
    }));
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
    .on_action("nw-close", () => handleCancel({ view }))
    .child(pop(div().id("nw-pop").relative().w(PANEL_W).child(panel), { isIn, motion: ui.motion }));
};
