// The worktrees and branches dialog (docs/redesign/spikes/worktrees-dialog): a repo's worktrees
// (folders) and branches (no folder) in two tabs, one list with a search that also creates, and on
// the right what is chosen, or the step it is in: new, rename, remove, or a selection to remove.
// A space's, a worktree's and a stand-in's right-click menu open it at a step (io/worktrees.js
// openWorktrees; { part: "worktrees", space, step, folder }). Rows show from git's lists at once;
// uncommitted files, commits and PRs fill in as they answer. ↑↓ choose, ← → switch tabs while the
// search is empty, ↵ goes there, ⌘⌫ asks to remove, esc steps back once. The panel pops in (A5).
import { div } from "gpui-kit";
import { v_flex, h_flex, Input, InputState, Popup, ScrollHandle } from "gpui-base";
import { props, closeOverlay, checking } from "herdr";
import {
  TABS, TAB_COPY, GROUP_COPY, NO_FACTS, count, getHits, getTab, getItemIcon, getGroup, getFact, getRowState, getLead, isOpen, isSafe, isCleanable, getLoss, getAgentsText,
  getBranchText, getKeptReason, getRemovedText, getNameProblem, getTypedName, getStarts, getDemoWorktrees,
} from "../model/worktrees.js";
import { cleanBranch } from "../model/newWork.js";
import { formatAge } from "../lib/spaces/worktreeList.js";
import { button, iconButton, hoverLayer, ringLayer, kbd, trackHover, isHovered, PRIMARY_HOVER_OPACITY } from "../ui/kit.js";
import { icon, hueColor } from "../ui/icons.js";
import { glyph } from "../ui/glyphs.js";
import { pop, enter, isEntered } from "../ui/motion.js";
import { selectMenu, getMenuChild, MENU_KEYS } from "./newWorkSelect.js";
import { showToast } from "../io/toasts.js";
import {
  readPlace, loadRepo, initRepo, loadLists, loadFacts, readItems, readFetchedAt, fetchRepo, readRoot, showItem, startAgentIn, showInFinder, runInTabRow, addWorktree,
  addBranch, renameBranch, mergeBase, removeItem, restoreItems, forgetWorktrees,
} from "../io/worktrees.js";
import { isDemo, readWorld } from "../io/live.js";
import { getWorktreePath } from "../lib/omnia/worktree-path.js";

/** @typedef {import("../ui/kit.js").Ui} Ui */
/** @typedef {import("../model/worktrees.js").WtItem} WtItem */
/** @typedef {import("../model/worktrees.js").WtTab} WtTab */
/** @typedef {import("../io/worktrees.js").WtRepo} WtRepo */
/** @typedef {"info" | "new" | "rename" | "remove"} WtStep */
/** @typedef {{ text: string, isError?: boolean, removed?: import("../io/worktrees.js").WtRemoved[], branch?: string | null }} WtSaid */
/**
 * The dialog's own state, on the view. chosen: a row's id, or CREATE for the search's typed name.
 * ticked: a selection's ids; busy: rows being changed; query: the search's words last acted on; said: the footer's last result.
 * stops: the buttons drawn last, in Tab order.
 * @typedef {{ overlay: string | null, space: string, place: { folder: string | null, on: string | null }, repo: WtRepo | null,
 *   load: { status: "loading" } | { status: "none" } | { status: "error", reason: string } | { status: "success", lists: import("../model/worktrees.js").WtLists },
 *   facts: import("../model/worktrees.js").WtFacts, fetchedAt: number | null, isFetching: boolean, root: string | null,
 *   tab: WtTab, chosen: string, step: WtStep, kind: WtTab, from: string | null, shouldDeleteBranch: boolean, ticked: Set<string>, busy: Set<string>,
 *   query: string, isWorking: boolean, said: WtSaid | null, isClosed: boolean, menu: { index: number } | null,
 *   search: any, name: any, fromSearch: any, handles: Record<string, any>, stops: string[], scroll: any, menuScroll: any,
 *   stages: Record<string, "from" | "to"> }} WtState
 */

const STAGE_KEY = "panel";
const CREATE = "+create";
const DETAIL_W = 304;
const HEAD_H = 44;
const FOOT_H = 36;
const ROW_H = 30;
const LIST_ROW_GAP = 2;
const TICK = 14;
const RADIO = 14;
const RADIO_DOT = 6;
// Rows drawn at most; the search finds the rest.
const MAX_ROWS = 150;
const LOADING_ROWS = [150, 190, 120, 170, 140];
const FROM_MENU_W = DETAIL_W - 32;
const FROM_MENU_ROWS = 6;

// Every button's focus handle: made at init, since none can be made while drawing.
const STOPS = [
  "new", "cleanup", "other", "open", "agent", "pr", "merge", "copy", "finder", "rename", "remove", "from", "from-menu", "cancel", "create-agent", "create", "rename-go",
  "pick-keep", "pick-both", "also", "confirm", "more", "undo", "show-branch", "init", "retry", "fetch", "close",
];

const CONTEXT = "DeskWt";
const SEARCH_CONTEXT = "DeskWtSearch";
const KEYS = [
  ...[CONTEXT, `${CONTEXT} > Input`].flatMap((context) => [
    { keystroke: "escape", action: "wt-back", context },
    { keystroke: "tab", action: "wt-next", context },
    { keystroke: "shift-tab", action: "wt-prev", context },
  ]),
  ...[CONTEXT, `${SEARCH_CONTEXT} > Input`].flatMap((context) => [
    { keystroke: "up", action: "wt-up", context },
    { keystroke: "down", action: "wt-down", context },
    { keystroke: "left", action: "wt-tab", context },
    { keystroke: "right", action: "wt-tab", context },
    { keystroke: "cmd-backspace", action: "wt-remove", context },
  ]),
];

/** @param {any} view @returns {WtState | null} */
const stateOf = (view) => view.wtUi ?? null;

/** @param {{ view: any, cx: any }} params */
export const init = ({ view, cx }) => {
  if (checking() || view.part !== "worktrees") return;
  const p = props() ?? {};
  const space = String(p.space ?? "");
  const folder = typeof p.folder === "string" ? p.folder : null;
  /** @type {WtState} */
  const wt = {
    ...blankState(), overlay: typeof p.overlay === "string" ? p.overlay : null, space, place: readPlace({ space, folder }),
    search: InputState.new({ value: "" }), name: InputState.new({ value: "" }), fromSearch: InputState.new({ value: "" }), handles: Object.fromEntries(STOPS.map((name) => [name, cx.focus_handle()])),
    scroll: ScrollHandle.new(), menuScroll: ScrollHandle.new(),
  };
  view.wtUi = wt;
  cx.bind_keys(KEYS);
  cx.bind_keys(MENU_KEYS);
  wt.search.on("change", (/** @type {any} */ _e, /** @type {any} */ cx) => {
    if (getQuery(wt) === wt.query) return;
    wt.query = getQuery(wt);
    choose({ wt, id: getRowIds(wt)[0] ?? "" });
    cx.notify();
  });
  wt.search.on("submit", (/** @type {any} */ _e, /** @type {any} */ cx) => handleEnter({ wt, cx }));
  wt.name.on("change", (/** @type {any} */ _e, /** @type {any} */ cx) => cx.notify());
  wt.name.on("submit", (/** @type {any} */ _e, /** @type {any} */ cx) => {
    if (wt.step === "rename") handleRename({ wt, cx });
    else handleCreate({ wt, isAgent: false, cx });
  });
  wt.fromSearch.on("change", (/** @type {any} */ _e, /** @type {any} */ cx) => {
    if (wt.menu) wt.menu.index = 0;
    cx.notify();
  });
  wt.search.focus();
  enter({ stages: wt.stages, key: STAGE_KEY, cx, motion: view.motion });
  cx.spawn(async (/** @type {any} */ cx) => {
    await openRepo({ wt, step: String(p.step ?? "manage"), cx });
  });
};

/** @returns {WtState} */
const blankState = () => ({
  overlay: null, space: "", place: { folder: null, on: null }, repo: null, load: { status: "loading" }, facts: NO_FACTS, fetchedAt: null, isFetching: false, root: null,
  tab: "worktree", chosen: "", step: "info", kind: "worktree", from: null, shouldDeleteBranch: false, ticked: new Set(), busy: new Set(), query: "", isWorking: false, said: null,
  isClosed: false, menu: null, search: null, name: null, fromSearch: null, handles: {}, stops: [], scroll: null, menuScroll: null, stages: {},
});

// Under `herdr-app check` there is no overlay: the demo repo stands in, on its remove step.
/** @returns {WtState} */
const checkState = () => {
  const demo = getDemoWorktrees({ now: Date.now() });
  return { ...blankState(), repo: { main: "/demo", name: "gh44-omnia", on: null }, load: { status: "success", lists: demo.lists }, facts: demo.facts, chosen: "omnia-v2", step: "remove" };
};

/** @param {{ view: any }} params */
export const close = ({ view }) => {
  const wt = stateOf(view);
  if (!wt) return;
  wt.isClosed = true;
  forgetWorktrees(wt.overlay);
};

/** @param {WtState} wt */
const closeDialog = (wt) => {
  wt.isClosed = true;
  forgetWorktrees(wt.overlay);
  if (wt.overlay) closeOverlay(wt.overlay);
};

// ── What shows ──

/** @param {WtState} wt @returns {WtItem[]} */
const getRows = (wt) => (wt.load.status === "success" ? readItems({ lists: wt.load.lists, facts: wt.facts, on: wt.place.on }) : []);
/** @param {WtState} wt */
const getBaseOf = (wt) => (wt.load.status === "success" ? wt.load.lists.base : null);
/** @param {WtState} wt */
const getQuery = (wt) => String(wt.search?.value() ?? "");
/** @param {WtState} wt @param {WtItem[] | null} [items] */
const getTyped = (wt, items = null) => (getQuery(wt).trim() ? getTypedName({ items: items ?? getRows(wt), query: getQuery(wt) }) : null);
/** @param {WtState} wt @param {WtItem[]} [items] */
const getShown = (wt, items = getRows(wt)) => getHits({ items, tab: wt.tab, query: getQuery(wt) }).slice(0, MAX_ROWS);
/** @param {WtState} wt */
const getRowIds = (wt) => [...getShown(wt).map((i) => i.id), ...(getTyped(wt) ? [CREATE] : [])];
/** @param {WtState} wt */
const getChosen = (wt) => getRows(wt).find((i) => i.id === wt.chosen) ?? null;

// ── State steps ──

// Set by the dialog, not typed: what is chosen stays.
/** @param {WtState} wt */
const clearSearch = (wt) => {
  wt.query = "";
  wt.search.set_value("");
};

/** @param {{ wt: WtState, id: string }} params */
const choose = ({ wt, id }) => {
  wt.chosen = id;
  wt.step = "info";
  wt.said = null;
  wt.menu = null;
  wt.ticked.clear();
};

/** @param {{ wt: WtState, text: string, isError?: boolean }} params */
const say = ({ wt, ...said }) => {
  wt.said = said;
};

/** @param {{ wt: WtState, step: WtStep }} params */
const toStep = ({ wt, step }) => {
  const item = getChosen(wt);
  if ((step === "remove" || step === "rename") && (!item || item.isProtected || wt.busy.has(item.id) || (step === "rename" && !item.branch))) return;
  wt.step = step;
  wt.said = null;
  wt.menu = null;
  wt.ticked.clear();
  if (step === "remove" && item) {
    wt.shouldDeleteBranch = item.isMerged || item.path === null;
    // Red: the keyboard starts on Cancel.
    const loss = getLoss({ item, shouldDeleteBranch: wt.shouldDeleteBranch });
    handleOf({ wt, name: loss && !loss.isLossy ? "confirm" : "cancel" })?.focus();
    return;
  }
  if (step === "rename") wt.name.set_value(item?.branch ?? "");
  (step === "info" ? wt.search : wt.name).focus();
};

/** @param {{ wt: WtState, kind: WtTab }} params */
const startNew = ({ wt, kind }) => {
  wt.kind = kind;
  wt.from = null;
  wt.name.set_value(getTyped(wt) ?? "");
  toStep({ wt, step: "new" });
};

/** @param {{ wt: WtState, tab: WtTab }} params */
const toTab = ({ wt, tab }) => {
  wt.tab = tab;
  choose({ wt, id: getRowIds(wt)[0] ?? "" });
  wt.search.focus();
};

// ── Loading ──

/** @param {{ wt: WtState, cx: any }} params */
const refresh = async ({ wt, cx }) => {
  const { repo } = wt;
  if (!repo) return;
  const lists = await loadLists(repo);
  wt.load = { status: "success", lists };
  cx.notify();
  await loadFacts({
    repo, lists,
    onFacts: (more) => {
      wt.facts = { folders: { ...wt.facts.folders, ...more.folders }, commits: { ...wt.facts.commits, ...more.commits }, prs: more.prs ?? wt.facts.prs };
      cx.notify();
    },
  });
};

/** @param {{ wt: WtState, step: string, cx: any }} params */
const openRepo = async ({ wt, step, cx }) => {
  const { folder, on } = wt.place;
  try {
    wt.repo = folder ? await loadRepo({ folder, on }) : null;
    if (!wt.repo) {
      wt.load = { status: "none" };
      cx.notify();
      return;
    }
    const { repo } = wt;
    void Promise.all([readFetchedAt(repo), readRoot(repo)]).then(([at, root]) => {
      wt.fetchedAt = at;
      wt.root = root;
      cx.notify();
    }).catch((error) => console.log(`gh44-desk: worktrees folder: ${error}`));
    const lists = await loadLists(repo);
    wt.load = { status: "success", lists };
    const items = getRows(wt);
    // The folder first: a worktree not open is listed under another one's space.
    const here = items.find((i) => folder !== null && i.path === folder) ?? items.find((i) => i.spaces.includes(wt.space)) ?? items.find((i) => i.isMain) ?? items[0];
    wt.chosen = here?.id ?? "";
    if (step === "new") startNew({ wt, kind: "worktree" });
    else if (step === "remove") toStep({ wt, step: "remove" });
    cx.notify();
    await refresh({ wt, cx });
  } catch (error) {
    wt.load = { status: "error", reason: getReason(error) };
    cx.notify();
  }
};

/** @param {unknown} error */
const getReason = (error) => (error instanceof Error ? error.message : String(error));

// ── Changing ──

// Run one change with the tab row's cx, then read the repo again. Closed meanwhile: a toast says how it ended.
/** @param {{ wt: WtState, cx: any, ids?: string[], work: (cx: any) => Promise<import("../io/worktrees.js").WtOutcome>, onDone: (outcome: { note?: string }) => WtSaid | null }} params */
const change = ({ wt, cx, ids = [], work, onDone }) => {
  if (wt.isWorking) return;
  if (isDemo()) {
    say({ wt, text: "This is the demo: nothing changes." });
    cx.notify();
    return;
  }
  wt.isWorking = true;
  for (const id of ids) wt.busy.add(id);
  wt.said = null;
  cx.notify();
  cx.spawn(async (/** @type {any} */ cx) => {
    const outcome = await runInTabRow({ cx, work: async (rowCx) => {
      const done = await work(rowCx);
      if (wt.isClosed) showToast({ text: done.status === "failed" ? done.reason : onDone(done)?.text ?? "Done." });
      return done;
    } });
    if (wt.isClosed) return;
    try {
      if (wt.repo) wt.load = { status: "success", lists: await loadLists(wt.repo) };
      wt.said = outcome.status === "failed" ? { text: outcome.reason, isError: true } : onDone(outcome);
    } catch (error) {
      say({ wt, text: getReason(error), isError: true });
    }
    wt.isWorking = false;
    wt.busy.clear();
    cx.notify();
    await refresh({ wt, cx }).catch((error) => console.log(`gh44-desk: worktrees refresh: ${error}`));
  });
};

/** @param {{ wt: WtState, items: WtItem[], cx: any }} params */
const handleRemove = ({ wt, items, cx }) => {
  const { repo, shouldDeleteBranch } = wt;
  if (!repo || items.length === 0 || wt.isWorking) return;
  const isLossless = items.every((item) => getLoss({ item, shouldDeleteBranch })?.isLossy === false);
  const order = getShown(wt).map((i) => i.id);
  const goneIds = items.map((i) => i.id);
  const at = Math.min(...goneIds.map((id) => order.indexOf(id)));
  const left = order.filter((id) => !goneIds.includes(id));
  const next = left[Math.min(at, left.length - 1)] ?? "";
  /** @type {import("../io/worktrees.js").WtRemoved[]} */
  const removed = [];
  choose({ wt, id: goneIds[0] });
  wt.search.focus();
  change({
    wt, cx, ids: goneIds,
    work: async (rowCx) => {
      /** @type {string | undefined} */
      let note;
      for (const item of items) {
        const one = await removeItem({ repo, item, shouldDeleteBranch, cx: rowCx });
        if (one.status === "failed") {
          if (removed.length === 0) return one;
          return { status: "done", note: `Removed ${removed.length} of ${items.length}. ${one.reason}` };
        }
        note ??= one.note;
        removed.push({ item, didDeleteBranch: !one.note && (shouldDeleteBranch || item.path === null) });
      }
      return { status: "done", note };
    },
    onDone: ({ note }) => {
      wt.chosen = next;
      const [one] = removed;
      return {
        text: note ?? getRemovedText({ items, shouldDeleteBranch }), removed: isLossless ? removed : undefined,
        branch: items.length === 1 && one?.item.path && !one.didDeleteBranch ? one.item.branch : null,
      };
    },
  });
};

/** @param {{ wt: WtState, cx: any }} params */
const handleUndo = ({ wt, cx }) => {
  const removed = wt.said?.removed;
  const { repo } = wt;
  if (!removed || !repo) return;
  change({
    wt, cx, work: () => restoreItems({ repo, removed }),
    onDone: () => {
      const [{ item }] = removed;
      wt.tab = getTab(item);
      wt.chosen = item.id;
      // git never had them, so they cannot come back.
      return { text: item.path ? "Put back, without ignored files like .env. Agents that ended are in Recently closed." : "Put back." };
    },
  });
  wt.search.focus();
};

/** @param {{ wt: WtState, name: string, from: string | null, kind: WtTab, isAgent: boolean, cx: any }} params from null: the branch exists */
const create = ({ wt, name, from, kind, isAgent, cx }) => {
  const { repo, space } = wt;
  if (!repo) return;
  change({
    wt, cx,
    work: async () => {
      if (kind === "branch") {
        await addBranch({ repo, branch: name, from: from ?? "HEAD" });
        return { status: "done" };
      }
      const path = await addWorktree({ repo, branch: name, from });
      const item = /** @type {WtItem} */ ({ path, spaces: /** @type {string[]} */ ([]) });
      if (isAgent) startAgentIn({ item, space });
      else showItem({ item, on: repo.on });
      closeDialog(wt);
      return { status: "done" };
    },
    onDone: () => {
      clearSearch(wt);
      wt.tab = kind;
      choose({ wt, id: name });
      wt.search.focus();
      return { text: kind === "branch" ? `Created branch ${name}.` : `Created worktree ${name}.` };
    },
  });
};

/** @param {{ wt: WtState, isAgent: boolean, cx: any }} params the new step's buttons */
const handleCreate = ({ wt, isAgent, cx }) => {
  const { name, problem, from } = getNewForm(wt);
  if (!name || problem || !from) return;
  create({ wt, name, from: from.ref, kind: wt.kind, isAgent, cx });
};

// The search's typed name, from the base.
/** @param {{ wt: WtState, cx: any }} params */
const handleCreateTyped = ({ wt, cx }) => {
  const name = getTyped(wt);
  const [from] = getStarts({ items: getRows(wt), base: getBaseOf(wt) });
  if (name && from) create({ wt, name, from: from.ref, kind: wt.tab, isAgent: false, cx });
};

/** @param {{ wt: WtState, cx: any }} params */
const handleRename = ({ wt, cx }) => {
  const item = getChosen(wt);
  const { repo } = wt;
  const name = cleanBranch(String(wt.name.value()));
  if (!item?.branch || !repo || !name || getNameProblem({ items: getRows(wt), name, own: item.branch })) return;
  const old = item.branch;
  if (name === old) {
    toStep({ wt, step: "info" });
    cx.notify();
    return;
  }
  change({
    wt, cx, ids: [old],
    work: async () => {
      await renameBranch({ repo, from: old, to: name });
      return { status: "done" };
    },
    onDone: () => {
      choose({ wt, id: name });
      wt.search.focus();
      return { text: `Renamed ${old} to ${name}.` };
    },
  });
};

/** @param {{ wt: WtState, item: WtItem, cx: any }} params */
const handleMerge = ({ wt, item, cx }) => {
  const { repo } = wt;
  const base = getBaseOf(wt);
  if (!repo || !base) return;
  change({ wt, cx, ids: [item.id], work: () => mergeBase({ repo, item, base }), onDone: () => ({ text: `Merged ${base.branch} into ${item.name}. Not pushed yet.` }) });
};

/** @param {{ wt: WtState, cx: any }} params */
const handleFetch = ({ wt, cx }) => {
  const { repo } = wt;
  if (!repo || wt.isFetching) return;
  wt.isFetching = true;
  wt.said = null;
  cx.notify();
  cx.spawn(async (/** @type {any} */ cx) => {
    try {
      await fetchRepo(repo);
      wt.fetchedAt = Math.round(Date.now() / 1000);
      say({ wt, text: "Fetched just now." });
      await refresh({ wt, cx });
    } catch (error) {
      say({ wt, text: getReason(error), isError: true });
    }
    wt.isFetching = false;
    cx.notify();
  });
};

/** @param {{ wt: WtState, cx: any }} params */
const handleInit = ({ wt, cx }) => {
  const { folder, on } = wt.place;
  if (!folder) return;
  wt.load = { status: "loading" };
  cx.notify();
  cx.spawn(async (/** @type {any} */ cx) => {
    try {
      await initRepo({ folder, on });
      await openRepo({ wt, step: "manage", cx });
    } catch (error) {
      wt.load = { status: "error", reason: getReason(error) };
    }
    cx.notify();
  });
};

// The row's own way there: its space, a new space in its folder, or a worktree for a branch.
/** @param {{ wt: WtState, cx: any }} params */
const handleOpen = ({ wt, cx }) => {
  const item = getChosen(wt);
  if (!item || wt.busy.has(item.id)) return;
  if (item.path === null) {
    if (item.branch) create({ wt, name: item.branch, from: null, kind: "worktree", isAgent: false, cx });
    return;
  }
  showItem({ item, on: wt.place.on });
  closeDialog(wt);
};

/** @param {{ wt: WtState, cx: any }} params */
const handleEnter = ({ wt, cx }) => {
  if (wt.load.status !== "success") return;
  if (wt.ticked.size > 0) handleOf({ wt, name: "confirm" })?.focus();
  else if (wt.chosen === CREATE) handleCreateTyped({ wt, cx });
  else handleOpen({ wt, cx });
  cx.notify();
};

/** @param {{ wt: WtState, item: WtItem, cx: any }} params */
const handleTick = ({ wt, item, cx }) => {
  if (item.isProtected || item.branch === null) return;
  if (!wt.ticked.delete(item.id)) wt.ticked.add(item.id);
  wt.step = "info";
  wt.said = null;
  wt.shouldDeleteBranch = getRows(wt).filter((i) => wt.ticked.has(i.id)).every((i) => i.isMerged);
  wt.search.focus();
  cx.notify();
};

/** @param {{ wt: WtState, cx: any }} params */
const handleCleanUp = ({ wt, cx }) => {
  wt.step = "info";
  wt.said = null;
  wt.ticked = new Set(getRows(wt).filter(isCleanable).map((i) => i.id));
  wt.shouldDeleteBranch = true;
  handleOf({ wt, name: "confirm" })?.focus();
  cx.notify();
};

// ── Keys ──

// esc: one step back, the selection, the search, then the dialog.
/** @param {{ wt: WtState, cx: any }} params */
const handleBack = ({ wt, cx }) => {
  if (wt.menu) {
    wt.menu = null;
    wt.name.focus();
  } else if (wt.step !== "info") toStep({ wt, step: "info" });
  else if (wt.ticked.size > 0) {
    wt.ticked.clear();
    wt.search.focus();
  } else if (getQuery(wt)) {
    clearSearch(wt);
    choose({ wt, id: getRowIds(wt)[0] ?? "" });
    wt.search.focus();
  } else closeDialog(wt);
  cx.notify();
};

/** @param {{ wt: WtState, step: number, cx: any }} params */
const handleMove = ({ wt, step, cx }) => {
  if (wt.step === "remove") wt.shouldDeleteBranch = getChosen(wt)?.path ? !wt.shouldDeleteBranch : wt.shouldDeleteBranch;
  else if (wt.step === "info") {
    const ids = getRowIds(wt);
    if (ids.length === 0) return;
    const at = ids.indexOf(wt.chosen);
    choose({ wt, id: ids[at < 0 ? 0 : (at + step + ids.length) % ids.length] });
    scrollToChosen(wt);
  }
  cx.notify();
};

// A click or Tab chooses what is on screen already; only the arrows can leave it.
/** @param {WtState} wt */
const scrollToChosen = (wt) => {
  const index = getListRows(wt).findIndex((r) => r.kind !== "head" && r.id === wt.chosen);
  if (index >= 0) wt.scroll?.scroll_to_item(index);
};

/** @param {{ wt: WtState, step: number, cx: any }} params Tab and ⇧Tab: the fields, then the buttons as drawn */
const handleFocusStep = ({ wt, step, cx }) => {
  const field = wt.step === "new" || wt.step === "rename" ? wt.name : wt.search;
  const at = wt.stops.findIndex((s) => wt.handles[s]?.is_focused());
  const total = wt.stops.length + 1;
  const next = (at + 1 + step + total) % total;
  if (next === 0) field.focus();
  else wt.handles[wt.stops[next - 1]]?.focus();
  cx.notify();
};

// A button's focus handle; none under check.
/** @param {{ wt: WtState, name: string }} params */
const handleOf = ({ wt, name }) => wt.handles[name] ?? null;

// Put a button in the Tab order; ↵ or space presses it.
/** @param {any} el @param {{ wt: WtState, name: string, onPress: (cx: any) => void, isDisabled?: boolean }} params */
const tabStop = (el, { wt, name, onPress, isDisabled = false }) => {
  const handle = isDisabled ? null : handleOf({ wt, name });
  if (!handle) return el;
  wt.stops.push(name);
  return el.track_focus(handle).on_key_down((/** @type {any} */ e, /** @type {any} */ cx) => {
    if (e.key !== "enter" && e.key !== "space") return;
    cx.stop_propagation();
    onPress(cx);
  });
};
/** @param {{ wt: WtState, name: string }} params */
const isFocused = ({ wt, name }) => Boolean(wt.handles[name]?.is_focused());

// ── Controls ──

/** @param {{ wt: WtState, ui: Ui, name: string, label: string, variant?: "default" | "primary" | "ghost", isDisabled?: boolean, onClick: (cx: any) => void }} params */
const actionButton = ({ wt, ui, name, label, variant = "default", isDisabled = false, onClick }) => tabStop(
  button({ id: `wt-${name}`, ui, label, variant, isDisabled, isFocused: isFocused({ wt, name }), onClick }), { wt, name, onPress: onClick, isDisabled },
);

// The kit's button in a color of its own: lavender tint for New, solid red for a removal that loses work, lavender across the right side.
/** @param {{ wt: WtState, ui: Ui, name: string, label: string, tone: "tint" | "danger" | "primary", iconName?: string | null, isWide?: boolean, isDisabled?: boolean, onClick: (cx: any) => void }} params */
const toneButton = ({ wt, ui, name, label, tone, iconName = null, isWide = false, isDisabled = false, onClick }) => {
  const { tokens, c } = ui;
  const id = `wt-${name}`;
  const look = { tint: { bg: c.actionTint, text: c.action }, danger: { bg: c.palette.redSolid, text: c.onSolid }, primary: { bg: c.actionSolid, text: c.onSolid } }[tone];
  const color = isDisabled ? c.textDisabled : look.text;
  const el = div().id(id).relative().flex_none().h(tokens.size.ctlH).rounded(tokens.radius.md).when(isWide, (/** @type {any} */ b) => b.w_full())
    .when(!isDisabled, (/** @type {any} */ b) => b.bg(look.bg).cursor_pointer().on_click((/** @type {any} */ _e, /** @type {any} */ cx) => onClick(cx)))
    .child(hoverLayer({ id: `${id}-hover`, ui, isOn: !isDisabled && isHovered({ ui, id }), color: tone === "tint" ? c.actionTint : c.onSolid, radius: tokens.radius.md }).opacity(tone === "tint" ? 1 : PRIMARY_HOVER_OPACITY))
    .child(ringLayer({ id: `${id}-ring`, ui, isOn: isFocused({ wt, name }), radius: tokens.radius.md }))
    .child(h_flex().relative().h_full().items_center().justify_center().gap(tokens.space.s3).px(tokens.space.s5).text_size(tokens.type.sm).font_weight(500).text_color(color).whitespace_nowrap()
      .when(iconName !== null, (/** @type {any} */ b) => b.child(icon({ name: iconName ?? "", size: tokens.size.icon, color })))
      .child(label));
  return tabStop(trackHover(el, { ui, id }), { wt, name, onPress: onClick, isDisabled });
};

/** @param {{ wt: WtState, ui: Ui, name: string, label: string, color?: string, onClick: (cx: any) => void }} params */
const link = ({ wt, ui, name, label, color = ui.c.action, onClick }) => {
  const id = `wt-${name}`;
  const el = div().id(id).relative().flex_none().px(ui.tokens.space.s2).rounded(ui.tokens.radius.sm).cursor_pointer().role("button").text_size(ui.tokens.type.sm).text_color(color)
    .child(hoverLayer({ id: `${id}-hover`, ui, isOn: isHovered({ ui, id }), color: ui.c.hover, radius: ui.tokens.radius.sm }))
    .child(ringLayer({ id: `${id}-ring`, ui, isOn: isFocused({ wt, name }), radius: ui.tokens.radius.sm }))
    .child(div().relative().child(label))
    .on_click((/** @type {any} */ _e, /** @type {any} */ cx) => onClick(cx));
  return tabStop(trackHover(el, { ui, id }), { wt, name, onPress: onClick });
};

/** @param {{ ui: Ui, input: any, children?: any[], placeholder?: string }} params */
const textField = ({ ui, input, children = [], placeholder = "" }) => {
  const { tokens, c } = ui;
  return h_flex().flex_1().min_w(0).h(tokens.size.ctlH).items_center().gap(tokens.space.s4).px(tokens.space.s4).rounded(tokens.radius.md).bg(c.island).border(1).border_color(c.border)
    .children(children)
    .child(div().relative().flex_1().min_w(0)
      .when(placeholder !== "" && !input?.value(), (/** @type {any} */ el) => el.child(div().absolute().top(0).left(0).text_size(tokens.type.sm).text_color(c.textSubtle).whitespace_nowrap().child(placeholder)))
      .when(Boolean(input), (/** @type {any} */ el) => el.child(Input.new(input).w_full().text_size(tokens.type.sm).text_color(c.text))));
};

/** @param {{ ui: Ui, text: string, color?: string }} params */
const note = ({ ui, text, color = ui.c.textMuted }) => div().w_full().text_size(ui.tokens.type.sm).text_color(color).child(text);

// ── The head ──

/** @param {{ wt: WtState, ui: Ui, items: WtItem[] }} params */
const tabs = ({ wt, ui, items }) => {
  const { tokens, c } = ui;
  return h_flex().flex_none().gap(tokens.space.s2).role("tab_list").children(TABS.map((tab) => {
    const copy = TAB_COPY[tab];
    const id = `wt-tab-${tab}`;
    const isOn = wt.tab === tab;
    const color = isOn || isHovered({ ui, id }) ? c.text : c.textMuted;
    return trackHover(div().id(id).relative().h(tokens.size.ctlH).rounded(tokens.radius.md).cursor_pointer().role("tab").aria_selected(isOn)
      .tooltip(`${copy.label}: ${copy.hint}  ← →`)
      .child(hoverLayer({ id: `${id}-on`, ui, isOn, color: c.selected, radius: tokens.radius.md }))
      .child(hoverLayer({ id: `${id}-hover`, ui, isOn: !isOn && isHovered({ ui, id }), color: c.hover, radius: tokens.radius.md }))
      .child(h_flex().relative().h_full().items_center().gap(tokens.space.s3).px(tokens.space.s4).text_size(tokens.type.sm).text_color(color).whitespace_nowrap()
        .child(icon({ name: copy.icon, size: tokens.size.icon, color }))
        .child(div().when(isOn, (/** @type {any} */ el) => el.font_weight(600)).child(copy.label))
        .when(wt.load.status === "success", (/** @type {any} */ el) => el.child(div().text_color(c.textMuted).child(String(getHits({ items, tab, query: getQuery(wt) }).length)))))
      .on_click((/** @type {any} */ _e, /** @type {any} */ cx) => {
        toTab({ wt, tab });
        cx.notify();
      }), { ui, id });
  }));
};

/** @param {{ wt: WtState, ui: Ui, items: WtItem[] }} params */
const head = ({ wt, ui, items }) => {
  const { tokens, c } = ui;
  const isLoaded = wt.load.status === "success";
  const fetched = wt.fetchedAt === null ? "Not fetched yet" : `Fetched ${formatAge({ at: wt.fetchedAt, now: Date.now() })}`;
  // The repo's color: its main checkout's space, else the space the dialog opened on.
  const mainSpace = items.find((i) => i.isMain)?.spaces[0] ?? wt.space;
  const hue = readWorld().spaces.find((s) => s.id === mainSpace)?.hue;
  const handleSync = (/** @type {any} */ cx) => handleFetch({ wt, cx });
  return h_flex().id("wt-head").flex_none().h(HEAD_H).w_full().items_center().gap(tokens.space.s4).pl(tokens.space.s6).pr(tokens.space.s4).border_b(1).border_color(c.hairline)
    .child(icon({ name: "space", size: tokens.size.icon, color: hueColor({ ui, hue, fallback: c.textMuted }) }))
    .child(div().min_w(0).truncate().text_size(tokens.type.base).font_weight(600).text_color(c.text).child(wt.repo?.name ?? "Worktrees and branches"))
    .child(div().w(tokens.space.s2))
    .when(wt.load.status === "success" || wt.load.status === "loading", (/** @type {any} */ el) => el.child(tabs({ wt, ui, items })))
    .child(div().flex_1())
    .when(isLoaded, (/** @type {any} */ el) => el.child(tabStop(iconButton({
      id: "wt-fetch", ui, iconName: "sync", size: "sm", idleColor: c.textMuted, isDisabled: wt.isFetching, ariaLabel: "Fetch again",
      tooltip: wt.isFetching ? "Fetching…" : `${fetched}. Fetch again`, isFocused: isFocused({ wt, name: "fetch" }), onClick: handleSync,
    }), { wt, name: "fetch", onPress: handleSync, isDisabled: wt.isFetching })))
    .child(tabStop(iconButton({
      id: "wt-close", ui, iconName: "x", size: "sm", idleColor: c.textMuted, ariaLabel: "Close", tooltip: "Close  esc", isFocused: isFocused({ wt, name: "close" }), onClick: () => closeDialog(wt),
    }), { wt, name: "close", onPress: () => closeDialog(wt) }));
};

// ── The list ──

/** @typedef {{ kind: "head", id: string, label: string, isMerged: boolean } | { kind: "item", id: string, item: WtItem } | { kind: "create", id: string, name: string }} ListRow */
/** @param {WtState} wt @param {WtItem[]} [items] @returns {ListRow[]} */
const getListRows = (wt, items = getRows(wt)) => {
  /** @type {ListRow[]} */
  const rows = [];
  let last = "";
  for (const item of getShown(wt, items)) {
    const group = getGroup(item);
    if (wt.tab === "worktree" && group !== last) rows.push({ kind: "head", id: `group-${group}`, label: GROUP_COPY[group], isMerged: group === "merged" });
    last = group;
    rows.push({ kind: "item", id: item.id, item });
  }
  const typed = getTyped(wt, items);
  if (typed) rows.push({ kind: "create", id: CREATE, name: typed });
  return rows;
};

// The row's icon, or its checkbox while the pointer is on the icon or once something is ticked.
/** @param {{ wt: WtState, ui: Ui, item: WtItem }} params */
const rowMark = ({ wt, ui, item }) => {
  const { tokens, c } = ui;
  const id = `wt-mark-${item.id}`;
  const isTicked = wt.ticked.has(item.id);
  const canTick = !item.isProtected && item.branch !== null;
  const isBox = canTick && (wt.ticked.size > 0 || isHovered({ ui, id }));
  const box = div().size(TICK).rounded(tokens.radius.sm).border(1).border_color(isTicked ? c.actionSolid : c.textSubtle).flex().items_center().justify_center()
    .when(isTicked, (/** @type {any} */ el) => el.bg(c.actionSolid).child(icon({ name: "check", size: tokens.size.iconXs, color: c.onSolid })));
  const el = div().id(id).flex_none().w(tokens.space.s7).h_full().flex().items_center().justify_center()
    .child(isBox ? box : icon({ name: wt.busy.has(item.id) ? "sync" : getItemIcon(item), size: tokens.size.icon, color: c.textMuted }));
  if (!canTick) return el;
  return trackHover(el.role("check_box").accessibility_label(`Select ${item.name}`).tooltip("Select, or ⌘ click the row")
    .on_click((/** @type {any} */ _e, /** @type {any} */ cx) => {
      cx.stop_propagation();
      handleTick({ wt, item, cx });
    }), { ui, id });
};

/** @param {{ wt: WtState, ui: Ui, item: WtItem, view: any }} params */
const itemRow = ({ wt, ui, item, view }) => {
  const { tokens, c } = ui;
  const id = `wt-row-${item.id}`;
  const isBusy = wt.busy.has(item.id);
  const isTicked = wt.ticked.has(item.id);
  const isOn = wt.ticked.size === 0 && wt.chosen === item.id;
  const isLit = isHovered({ ui, id }) || isHovered({ ui, id: `wt-mark-${item.id}` });
  const state = isBusy ? null : getRowState(item);
  const fact = isBusy ? { text: "Working…", tone: "plain" } : getFact(item);
  const color = fact?.tone === "warn" ? c.needsText : fact?.tone === "merged" ? c.action : c.textMuted;
  return trackHover(div().id(id).relative().flex_none().h(ROW_H).mb(LIST_ROW_GAP).w_full().rounded(tokens.radius.md).when(isBusy, (/** @type {any} */ el) => el.opacity(0.55))
    .role("list_box_option").aria_selected(isTicked || isOn)
    .child(hoverLayer({ id: `${id}-on`, ui, isOn, color: c.selected, radius: tokens.radius.md }))
    .child(hoverLayer({ id: `${id}-tick`, ui, isOn: isTicked, color: c.multiSelected, radius: tokens.radius.md }))
    .child(hoverLayer({ id: `${id}-hover`, ui, isOn: isLit && !isOn && !isTicked, color: c.hover, radius: tokens.radius.md }))
    .child(h_flex().relative().size_full().items_center().gap(tokens.space.s2).pl(tokens.space.s2).pr(tokens.space.s4).min_w(0)
      .child(rowMark({ wt, ui, item }))
      .child(h_flex().flex_1().min_w(0).items_center().gap(tokens.space.s4)
        .child(div().min_w(0).truncate().font_family(ui.mono).text_size(tokens.type.sm).text_color(c.text).child(item.name))
        .when(state !== null, (/** @type {any} */ el) => el.child(glyph({ id: `${id}-state`, state: state ?? "idle", tokens, motion: view.motion, isLabelled: true }))))
      .when(fact !== null, (/** @type {any} */ el) => el.child(div().flex_none().text_size(tokens.type.sm).text_color(color).whitespace_nowrap().child(fact?.text ?? ""))))
    .on_click((/** @type {any} */ e, /** @type {any} */ cx) => {
      if (isBusy) return;
      if (e.modifiers?.platform) {
        handleTick({ wt, item, cx });
        return;
      }
      if (e.click_count === 2) {
        handleOpen({ wt, cx });
        return;
      }
      choose({ wt, id: item.id });
      wt.search.focus();
      cx.notify();
    }), { ui, id });
};

/** @param {{ wt: WtState, ui: Ui, name: string }} params */
const createRow = ({ wt, ui, name }) => {
  const { tokens, c } = ui;
  const id = "wt-row-create";
  const isOn = wt.chosen === CREATE;
  return trackHover(div().id(id).relative().flex_none().h(ROW_H).w_full().rounded(tokens.radius.md).cursor_pointer()
    .child(hoverLayer({ id: `${id}-on`, ui, isOn: isOn || isHovered({ ui, id }), color: isOn ? c.selected : c.hover, radius: tokens.radius.md }))
    .child(h_flex().relative().size_full().items_center().gap(tokens.space.s2).pl(tokens.space.s2).pr(tokens.space.s4).min_w(0).text_size(tokens.type.sm).text_color(c.text)
      .child(div().flex_none().w(tokens.space.s7).flex().justify_center().child(icon({ name: "plus", size: tokens.size.icon, color: c.action })))
      .child(div().flex_none().child(TAB_COPY[wt.tab].create))
      .child(div().min_w(0).truncate().font_family(ui.mono).child(name)))
    .on_click((/** @type {any} */ _e, /** @type {any} */ cx) => {
      choose({ wt, id: CREATE });
      wt.search.focus();
      cx.notify();
    }), { ui, id });
};

/** @param {{ ui: Ui, width: number | string, height?: number }} params */
const bone = ({ ui, width, height = 10 }) => div().flex_none().w(width).h(height).rounded(ui.tokens.radius.sm).bg(ui.c.hover);

/** @param {{ wt: WtState, ui: Ui, items: WtItem[], view: any }} params */
const list = ({ wt, ui, items, view }) => {
  const { tokens, c } = ui;
  const el = v_flex().id("wt-list").flex_1().min_h(0).overflow_y_scroll().px(tokens.space.s4).pb(tokens.space.s5).role("list_box").when(Boolean(wt.scroll), (/** @type {any} */ b) => b.track_scroll(wt.scroll));
  if (wt.load.status === "loading") return el.children(LOADING_ROWS.map((width) => h_flex().h(ROW_H).pl(tokens.space.s7 + tokens.space.s4).items_center().child(bone({ ui, width }))));
  const rows = getListRows(wt, items);
  const other = TABS.find((t) => t !== wt.tab) ?? wt.tab;
  const others = getQuery(wt).trim() ? getHits({ items, tab: other, query: getQuery(wt) }).length : 0;
  const hidden = getHits({ items, tab: wt.tab, query: getQuery(wt) }).length - MAX_ROWS;
  return el.children(rows.map((row, n) => {
    switch (row.kind) {
      case "head":
        return h_flex().id(`wt-${row.id}`).flex_none().h(tokens.size.rowH).when(n > 0, (/** @type {any} */ b) => b.mt(tokens.space.s5)).pl(tokens.space.s4).pr(tokens.space.s2).items_center().justify_between()
          .child(div().text_size(tokens.type.sm).font_weight(500).text_color(c.textSubtle).child(row.label))
          .when(row.isMerged, (/** @type {any} */ b) => b.child(link({ wt, ui, name: "cleanup", label: "Clean up", color: c.done, onClick: (cx) => handleCleanUp({ wt, cx }) })));
      case "item":
        return itemRow({ wt, ui, item: row.item, view });
      case "create":
        return createRow({ wt, ui, name: row.name });
      default:
        throw new Error(`unknown list row ${JSON.stringify(row)}`);
    }
  }))
    .when(rows.length === 0, (/** @type {any} */ b) => b.child(div().p(tokens.space.s4).child(note({ ui, text: getQuery(wt).trim() ? `Nothing in ${TAB_COPY[wt.tab].label} matches.` : TAB_COPY[wt.tab].none }))))
    .when(hidden > 0, (/** @type {any} */ b) => b.child(div().p(tokens.space.s4).child(note({ ui, text: `${hidden} more. Search to find them.` }))))
    .when(others > 0, (/** @type {any} */ b) => b.child(h_flex().p(tokens.space.s2).child(link({
      wt, ui, name: "other", label: `${others} ${others === 1 ? "match" : "matches"} in ${TAB_COPY[other].label}`, onClick: (cx) => {
        toTab({ wt, tab: other });
        cx.notify();
      },
    }))));
};

// ── The right side ──

/** @param {{ ui: Ui, title: string, lead: string, isMono?: boolean, isLeadMono?: boolean }} params */
const title = ({ ui, title: text, lead, isMono = false, isLeadMono = false }) => v_flex().w_full().flex_none().gap(ui.tokens.space.s1)
  .child(div().w_full().text_size(isMono ? ui.tokens.type.base : ui.tokens.type.md).font_weight(600).text_color(ui.c.text).when(isMono, (/** @type {any} */ el) => el.font_family(ui.mono)).child(text))
  .child(div().w_full().text_size(ui.tokens.type.sm).text_color(ui.c.textMuted).when(isLeadMono, (/** @type {any} */ el) => el.font_family(ui.mono)).child(lead));

/** @param {{ ui: Ui, children: any[] }} params the buttons at the bottom right */
const endRow = ({ ui, children }) => h_flex().flex_none().w_full().justify_end().gap(ui.tokens.space.s4).pt(ui.tokens.space.s6).children(children);

/** @param {{ wt: WtState, ui: Ui }} params */
const cancelButton = ({ wt, ui }) => actionButton({
  wt, ui, name: "cancel", label: "Cancel", variant: "ghost", onClick: (cx) => {
    toStep({ wt, step: "info" });
    cx.notify();
  },
});

/**
 * @typedef {{ name: string, icon: string, label: string, note?: string, noteColor?: string, tip?: string | null, isDanger?: boolean, isDisabled?: boolean, kbdText?: string, onClick: (cx: any) => void }} WtAction
 */
/** @param {{ wt: WtState, ui: Ui, action: WtAction }} params */
const actionRow = ({ wt, ui, action }) => {
  const { tokens, c } = ui;
  const id = `wt-act-${action.name}`;
  const isOff = action.isDisabled === true;
  const color = isOff ? c.textDisabled : action.isDanger ? c.blocked : c.text;
  const el = div().id(id).relative().flex_none().h(ROW_H).w_full().rounded(tokens.radius.md)
    .when(!isOff, (/** @type {any} */ b) => b.cursor_pointer().on_click((/** @type {any} */ _e, /** @type {any} */ cx) => action.onClick(cx)))
    .child(hoverLayer({ id: `${id}-hover`, ui, isOn: !isOff && isHovered({ ui, id }), color: action.isDanger ? c.blockedSubtle : c.hover, radius: tokens.radius.md }))
    .child(ringLayer({ id: `${id}-ring`, ui, isOn: isFocused({ wt, name: action.name }), radius: tokens.radius.md }))
    .child(h_flex().relative().size_full().items_center().gap(tokens.space.s4).px(tokens.space.s4).text_size(tokens.type.sm)
      .child(icon({ name: action.icon, size: tokens.size.icon, color: isOff || action.isDanger ? color : c.textMuted }))
      .child(div().flex_1().min_w(0).truncate().text_color(color).child(action.label))
      .when(Boolean(action.note), (/** @type {any} */ b) => b.child(div().flex_none().text_color(action.noteColor ?? c.textMuted).child(action.note ?? "")))
      .when(Boolean(action.kbdText), (/** @type {any} */ b) => b.child(kbd({ ui, text: action.kbdText ?? "", color: c.textMuted }))));
  const tracked = tabStop(trackHover(el, { ui, id }), { wt, name: action.name, onPress: action.onClick, isDisabled: isOff });
  return action.tip ? tracked.tooltip(action.tip) : tracked;
};

/** @param {{ wt: WtState, ui: Ui, item: WtItem }} params only what helps choose an action: no lists that grow */
const infoPane = ({ wt, ui, item }) => {
  const { tokens, c } = ui;
  const { path, pr } = item;
  const base = getBaseOf(wt);
  const isBusy = wt.busy.has(item.id);
  /** @param {WtStep} step */
  const go = (step) => (/** @type {any} */ cx) => {
    toStep({ wt, step });
    cx.notify();
  };
  const prColors = { open: c.done, draft: c.textMuted, merged: c.action, closed: c.blockedText };
  /** @type {(WtAction | false | null)[][]} */
  const groups = [[
    path !== null && { name: "agent", icon: "plus", label: "New agent…", onClick: () => {
      startAgentIn({ item, space: wt.space });
      closeDialog(wt);
    } },
    pr && { name: "pr", icon: "pr", label: "Open PR", note: `#${pr.number} ${pr.state}`, noteColor: prColors[pr.state], onClick: (cx) => {
      if (pr.url) cx.open_url(pr.url);
    } },
    path !== null && !item.isBase && base !== null && Boolean(item.behind) && {
      name: "merge", icon: "merge", label: `Merge ${base.branch} in`, note: item.changed ? "commit first" : `${item.behind} behind`, isDisabled: item.changed !== 0 || wt.isWorking,
      onClick: (cx) => handleMerge({ wt, item, cx }),
    },
  ], [
    path !== null && { name: "copy", icon: "copy", label: "Copy path", tip: path, onClick: (cx) => {
      cx.write_to_clipboard(path);
      say({ wt, text: "Path copied." });
      cx.notify();
    } },
    path !== null && wt.place.on === null && { name: "finder", icon: "folder", label: "Show in Finder", onClick: () => {
      showInFinder(path).catch((error) => say({ wt, text: getReason(error), isError: true }));
    } },
    !item.isProtected && item.branch !== null && { name: "rename", icon: "pencil", label: "Rename branch…", isDisabled: isBusy, onClick: go("rename") },
  ], [
    !item.isProtected && { name: "remove", icon: "trash", label: path === null ? "Delete branch…" : "Remove worktree…", kbdText: "⌘⌫", isDanger: true, isDisabled: isBusy, onClick: go("remove") },
  ]];
  const drawn = groups.map((g) => /** @type {WtAction[]} */ (g.filter(Boolean))).filter((g) => g.length > 0);
  const label = path === null ? "Create worktree" : isOpen(item) ? "Go to space" : "Open as a space";
  return [
    title({ ui, title: item.name, lead: getLead({ item, now: Date.now() }), isMono: true }),
    div().w_full().flex_none().pt(tokens.space.s6).child(toneButton({ wt, ui, name: "open", label, tone: "primary", isWide: true, isDisabled: isBusy || wt.isWorking, onClick: (cx) => handleOpen({ wt, cx }) })),
    // The rows reach past the text column, so their labels line up with it on hover.
    v_flex().flex_none().mt(tokens.space.s5).mx(-tokens.space.s4).children(drawn.map((group, n) => v_flex().w_full()
      .when(n > 0, (/** @type {any} */ el) => el.child(div().h(1).mx(tokens.space.s4).my(tokens.space.s3).bg(c.hairline)))
      .children(group.map((action) => actionRow({ wt, ui, action }))))),
  ];
};

// What the new step's fields say now.
/** @param {WtState} wt */
const getNewForm = (wt) => {
  const items = getRows(wt);
  const name = cleanBranch(String(wt.name?.value() ?? ""));
  const starts = getStarts({ items, base: getBaseOf(wt) });
  return { name, starts, from: starts.find((s) => s.label === wt.from) ?? starts[0] ?? null, problem: getNameProblem({ items, name, tab: wt.kind }) };
};

/** @param {{ wt: WtState, ui: Ui, starts: { label: string }[], from: { label: string } | null }} params */
const startSelect = ({ wt, ui, starts, from }) => {
  const { tokens, c } = ui;
  const id = "wt-from";
  const query = String(wt.fromSearch?.value() ?? "").trim().toLowerCase();
  const groups = [{ title: null, options: starts.filter((s) => s.label.toLowerCase().includes(query)).map((s) => ({ value: s.label, label: s.label, icon: "branch" })) }];
  const total = groups[0].options.length;
  const handleToggle = (/** @type {any} */ cx) => {
    wt.menu = wt.menu ? null : { index: 0 };
    wt.fromSearch.set_value("");
    if (wt.menu) wt.fromSearch.focus();
    cx.notify();
  };
  const handleClose = (/** @type {any} */ cx) => {
    wt.menu = null;
    handleOf({ wt, name: "from" })?.focus();
    cx.notify();
  };
  const trigger = tabStop(trackHover(div().id(id).relative().w(FROM_MENU_W).h(tokens.size.ctlH).rounded(tokens.radius.md).bg(c.island).border(1)
    .border_color(isFocused({ wt, name: "from" }) ? c.focus : c.border).cursor_pointer()
    .child(h_flex().size_full().items_center().gap(tokens.space.s4).px(tokens.space.s4).text_size(tokens.type.sm).text_color(c.text)
      .child(div().flex_1().min_w(0).truncate().font_family(ui.mono).child(from?.label ?? ""))
      .child(icon({ name: "down", size: tokens.size.iconSm, color: c.textSubtle })))
    .on_click((/** @type {any} */ _e, /** @type {any} */ cx) => handleToggle(cx)), { ui, id }), { wt, name: "from", onPress: handleToggle });
  return Popup.new("wt-from-popup", trigger).anchor("top_left").when(wt.menu !== null, (/** @type {any} */ el) => el.content(selectMenu({
    id: "wt-from-menu", ui, groups, value: from?.label ?? null, index: wt.menu?.index ?? 0, search: wt.fromSearch, searchPlaceholder: "Find a branch", emptyText: "No branch matches.",
    focus: handleOf({ wt, name: "from-menu" }), scroll: wt.menuScroll, width: FROM_MENU_W, maxRows: FROM_MENU_ROWS,
    onMove: (step, cx) => {
      if (!wt.menu || total === 0) return;
      wt.menu.index = (wt.menu.index + step + total) % total;
      wt.menuScroll.scroll_to_item(Math.max(0, getMenuChild({ groups, n: wt.menu.index })));
      cx.notify();
    },
    onPick: (value, cx) => {
      wt.from = value;
      handleClose(cx);
    },
    onClose: handleClose, onMouseDownOut: handleClose,
  })));
};

/** @param {{ wt: WtState, ui: Ui }} params */
const newPane = ({ wt, ui }) => {
  const { tokens, c } = ui;
  const { name, problem, starts, from } = getNewForm(wt);
  const isWorktree = wt.kind === "worktree";
  const folder = name && wt.root && wt.repo ? getWorktreePath({ root: wt.root, repo: wt.repo.name, name, attempt: 0 }) : null;
  const hint = isWorktree ? folder ?? "The folder takes the same name." : "No folder is made.";
  const isOff = !name || problem !== null || from === null || wt.isWorking;
  const label = (/** @type {string} */ text) => div().text_size(tokens.type.sm).text_color(c.textMuted).child(text);
  return [
    title({ ui, title: TAB_COPY[wt.kind].create, lead: isWorktree ? "A new branch in its own folder, opened as a space." : "Only a branch. Give it a worktree when you start on it." }),
    v_flex().w_full().flex_none().pt(tokens.space.s6).gap(tokens.space.s2).child(label("Branch name")).child(h_flex().w_full().child(textField({ ui, input: wt.name })))
      .child(note({ ui, text: problem ?? hint, color: problem ? c.blockedText : c.textMuted })),
    v_flex().w_full().flex_none().pt(tokens.space.s6).gap(tokens.space.s2).child(label("Start from")).child(startSelect({ wt, ui, starts, from })),
    div().flex_1(),
    endRow({ ui, children: [
      cancelButton({ wt, ui }),
      ...(isWorktree ? [actionButton({ wt, ui, name: "create-agent", label: "Create, then agent…", isDisabled: isOff, onClick: (cx) => handleCreate({ wt, isAgent: true, cx }) })] : []),
      actionButton({ wt, ui, name: "create", label: wt.isWorking ? "Creating…" : "Create", variant: "primary", isDisabled: isOff, onClick: (cx) => handleCreate({ wt, isAgent: false, cx }) }),
    ] }),
  ];
};

/** @param {{ wt: WtState, ui: Ui, item: WtItem }} params */
const renamePane = ({ wt, ui, item }) => {
  const { tokens, c } = ui;
  const name = cleanBranch(String(wt.name?.value() ?? ""));
  const problem = getNameProblem({ items: getRows(wt), name, own: item.branch });
  return [
    title({ ui, title: "Rename branch", lead: "The folder and its agents stay where they are." }),
    v_flex().w_full().flex_none().pt(tokens.space.s6).gap(tokens.space.s2).child(div().text_size(tokens.type.sm).text_color(c.textMuted).child("Branch name"))
      .child(h_flex().w_full().child(textField({ ui, input: wt.name })))
      .when(problem !== null, (/** @type {any} */ el) => el.child(note({ ui, text: problem ?? "", color: c.blockedText })))
      .when(item.pr !== null, (/** @type {any} */ el) => el.child(note({ ui, text: `#${item.pr?.number} keeps the old name on GitHub.` }))),
    div().flex_1(),
    endRow({ ui, children: [
      cancelButton({ wt, ui }),
      actionButton({ wt, ui, name: "rename-go", label: "Rename", variant: "primary", isDisabled: !name || problem !== null || wt.isWorking, onClick: (cx) => handleRename({ wt, cx }) }),
    ] }),
  ];
};

/** @param {{ ui: Ui, iconName: string, text: string, isLost?: boolean }} params */
const warnLine = ({ ui, iconName, text, isLost = false }) => {
  const { tokens, c } = ui;
  return h_flex().flex_none().w_full().mt(tokens.space.s5).items_start().gap(tokens.space.s4).text_size(tokens.type.sm).text_color(isLost ? c.text : c.textMuted)
    .when(isLost, (/** @type {any} */ el) => el.p(tokens.space.s4).rounded(tokens.radius.md).bg(c.blockedSubtle))
    .child(div().flex_none().pt(tokens.space.s1).child(icon({ name: iconName, size: tokens.size.icon, color: isLost ? c.blocked : c.textMuted })))
    .child(div().flex_1().min_w(0).child(text));
};

/** @param {{ wt: WtState, ui: Ui, value: boolean, label: string, text: string, isLost?: boolean }} params one of the two ways to remove a worktree */
const pickCard = ({ wt, ui, value, label, text, isLost = false }) => {
  const { tokens, c } = ui;
  const name = value ? "pick-both" : "pick-keep";
  const id = `wt-${name}`;
  const isOn = wt.shouldDeleteBranch === value;
  const handlePick = (/** @type {any} */ cx) => {
    wt.shouldDeleteBranch = value;
    cx.notify();
  };
  return tabStop(trackHover(h_flex().id(id).relative().flex_none().w_full().p(tokens.space.s4 + 2).gap(tokens.space.s4 + 2).items_start().rounded(tokens.radius.md).cursor_pointer()
    .border(1).border_color(isOn || isFocused({ wt, name }) ? c.action : c.border).bg(isOn ? c.actionTint : isHovered({ ui, id }) ? c.hover : c.surface)
    .role("radio_button").aria_selected(isOn)
    .child(div().flex_none().mt(tokens.space.s1).size(RADIO).rounded(RADIO / 2).border(1).border_color(isOn ? c.actionSolid : c.textSubtle).flex().items_center().justify_center()
      .when(isOn, (/** @type {any} */ el) => el.bg(c.actionSolid).child(div().size(RADIO_DOT).rounded(RADIO_DOT / 2).bg(c.onSolid))))
    .child(v_flex().flex_1().min_w(0).gap(tokens.space.s1)
      .child(div().text_size(tokens.type.base).font_weight(600).text_color(c.text).child(label))
      .child(note({ ui, text, color: isLost ? c.blockedText : c.textMuted })))
    .on_click((/** @type {any} */ _e, /** @type {any} */ cx) => handlePick(cx)), { ui, id }), { wt, name, onPress: handlePick });
};

/** @param {{ wt: WtState, ui: Ui, item: WtItem }} params */
const removePane = ({ wt, ui, item }) => {
  const { tokens } = ui;
  const { shouldDeleteBranch } = wt;
  const loss = getLoss({ item, shouldDeleteBranch });
  const branch = getBranchText(item);
  const agents = getAgentsText(item);
  const isFolder = item.path !== null;
  const verb = !isFolder ? "Delete branch" : shouldDeleteBranch ? "Remove both" : "Remove worktree";
  const handleConfirm = (/** @type {any} */ cx) => handleRemove({ wt, items: [item], cx });
  return [
    title({ ui, title: isFolder ? "Remove this worktree?" : "Delete this branch?", lead: item.name, isLeadMono: true }),
    ...(item.changed ? [warnLine({ ui, iconName: "trash", text: `${count(item.changed, "uncommitted file")} will be lost`, isLost: true })] : []),
    ...(item.hasSubmodules ? [warnLine({ ui, iconName: "trash", text: "Its submodules go too, with any commits not pushed there", isLost: true })] : []),
    ...(item.isLocked ? [warnLine({ ui, iconName: "x", text: "It is locked in git. Removing it ignores that." })] : []),
    ...(agents ? [warnLine({ ui, iconName: "x", text: agents })] : []),
    ...(isFolder && item.branch !== null
      ? [v_flex().flex_none().w_full().mt(tokens.space.s6).gap(tokens.space.s4).role("radio_group")
        .child(pickCard({ wt, ui, value: false, label: "Only the worktree", text: "Deletes the folder, with ignored files like .env. The branch and its commits stay." }))
        .child(pickCard({ wt, ui, value: true, label: "Worktree and branch", text: branch.text, isLost: branch.isLost }))]
      : [warnLine({ ui, iconName: "branch", text: branch.text, isLost: branch.isLost })]),
    ...(loss === null ? [div().pt(tokens.space.s5).child(note({ ui, text: "Looking for work that would be lost…" }))] : []),
    div().flex_1(),
    endRow({ ui, children: [
      cancelButton({ wt, ui }),
      loss?.isLossy
        ? toneButton({ wt, ui, name: "confirm", label: verb, tone: "danger", isDisabled: wt.isWorking, onClick: handleConfirm })
        : actionButton({ wt, ui, name: "confirm", label: verb, variant: "primary", isDisabled: loss === null || wt.isWorking, onClick: handleConfirm }),
    ] }),
  ];
};

/** @param {{ wt: WtState, ui: Ui, items: WtItem[] }} params a selection: only what has nothing to lose goes */
const bulkPane = ({ wt, ui, items }) => {
  const { tokens, c } = ui;
  const all = items.filter((i) => wt.ticked.has(i.id));
  const go = all.filter(isSafe);
  const keep = all.filter((i) => !isSafe(i));
  /** @param {{ label: string, rows: { item: WtItem, iconName: string, why: string }[] }} params */
  const ledger = ({ label, rows }) => v_flex().w_full().flex_none().pt(tokens.space.s6).gap(tokens.space.s2)
    .child(div().text_size(tokens.type.sm).font_weight(600).text_color(c.text).child(label))
    .children(rows.map(({ item, iconName, why }) => h_flex().w_full().items_center().gap(tokens.space.s4).text_size(tokens.type.sm).text_color(c.textMuted)
      .child(icon({ name: iconName, size: tokens.size.icon, color: c.textMuted }))
      .child(div().flex_1().min_w(0).truncate().font_family(ui.mono).text_color(c.text).child(item.name))
      .child(div().flex_none().child(why))));
  const handleToggle = (/** @type {any} */ cx) => {
    wt.shouldDeleteBranch = !wt.shouldDeleteBranch;
    cx.notify();
  };
  const isOn = wt.shouldDeleteBranch;
  return [
    title({ ui, title: `${all.length} selected`, lead: "Only what has nothing to lose goes." }),
    ...(go.length > 0 ? [ledger({ label: `Goes away (${go.length})`, rows: go.map((item) => ({ item, iconName: getItemIcon(item), why: item.pr ? `#${item.pr.number} ${item.pr.state}` : "" })) })] : []),
    ...(keep.length > 0 ? [ledger({ label: `Kept (${keep.length})`, rows: keep.map((item) => ({ item, iconName: "check", why: getKeptReason(item) })) })] : []),
    ...(go.some((i) => i.path !== null) ? [tabStop(h_flex().id("wt-also").flex_none().mt(tokens.space.s6).gap(tokens.space.s4).items_center().cursor_pointer().role("check_box").aria_selected(isOn)
      .child(div().size(TICK).rounded(tokens.radius.sm).border(1).border_color(isOn ? c.actionSolid : isFocused({ wt, name: "also" }) ? c.focus : c.textSubtle).flex().items_center().justify_center()
        .when(isOn, (/** @type {any} */ el) => el.bg(c.actionSolid).child(icon({ name: "check", size: tokens.size.iconXs, color: c.onSolid }))))
      .child(div().text_size(tokens.type.base).text_color(c.text).child("Delete their branches too"))
      .on_click((/** @type {any} */ _e, /** @type {any} */ cx) => handleToggle(cx)), { wt, name: "also", onPress: handleToggle })] : []),
    div().flex_1(),
    endRow({ ui, children: [
      actionButton({ wt, ui, name: "cancel", label: "Clear selection", variant: "ghost", onClick: (cx) => handleBack({ wt, cx }) }),
      actionButton({ wt, ui, name: "confirm", label: `Remove ${go.length}`, variant: "primary", isDisabled: go.length === 0 || wt.isWorking, onClick: (cx) => handleRemove({ wt, items: go, cx }) }),
    ] }),
  ];
};

/** @param {{ wt: WtState, ui: Ui }} params the search's typed name */
const typedPane = ({ wt, ui }) => {
  const isWorktree = wt.tab === "worktree";
  const base = getBaseOf(wt)?.branch ?? "here";
  return [
    title({ ui, title: getTyped(wt) ?? "", lead: isWorktree ? `New branch from ${base}, in its own folder` : `New branch from ${base}, no folder`, isMono: true }),
    h_flex().flex_none().pt(ui.tokens.space.s6).gap(ui.tokens.space.s4)
      .child(actionButton({ wt, ui, name: "open", label: wt.isWorking ? "Creating…" : isWorktree ? "Create and open" : "Create branch", variant: "primary", isDisabled: wt.isWorking, onClick: (cx) => handleCreateTyped({ wt, cx }) }))
      .child(actionButton({ wt, ui, name: "more", label: "More options…", isDisabled: wt.isWorking, onClick: (cx) => {
        startNew({ wt, kind: wt.tab });
        cx.notify();
      } })),
  ];
};

/** @param {{ wt: WtState, ui: Ui, items: WtItem[] }} params */
const detail = ({ wt, ui, items }) => {
  const { tokens, c } = ui;
  const el = v_flex().id("wt-detail").flex_none().w(DETAIL_W).h_full().overflow_y_scroll().p(tokens.space.s6).border_l(1).border_color(c.hairline);
  if (wt.load.status === "loading") return el.gap(tokens.space.s5).child(bone({ ui, width: 160, height: 14 })).child(bone({ ui, width: 220 })).child(bone({ ui, width: 120 }));
  if (wt.step === "new") return el.children(newPane({ wt, ui }));
  if (wt.ticked.size > 0) return el.children(bulkPane({ wt, ui, items }));
  if (wt.chosen === CREATE && getTyped(wt)) return el.children(typedPane({ wt, ui }));
  const item = items.find((i) => i.id === wt.chosen);
  if (!item) return el;
  switch (wt.step) {
    case "info":
      return el.children(infoPane({ wt, ui, item }));
    case "rename":
      return el.children(renamePane({ wt, ui, item }));
    case "remove":
      return el.children(removePane({ wt, ui, item }));
    default:
      throw new Error(`unknown step ${wt.step}`);
  }
};

// ── The foot ──

/** @param {{ wt: WtState, ui: Ui, items: WtItem[] }} params the last result, else what ↵ and esc do now */
const foot = ({ wt, ui, items }) => {
  const { tokens, c } = ui;
  const { said } = wt;
  const item = items.find((i) => i.id === wt.chosen);
  const hint = (/** @type {string} */ keys, /** @type {string} */ text) => h_flex().flex_none().gap(tokens.space.s3).items_center().child(kbd({ ui, text: keys, color: c.text })).child(text);
  const enterText = wt.load.status !== "success" ? null : wt.step === "new" ? "create" : wt.step === "rename" ? "rename" : wt.step === "remove" || wt.ticked.size > 0 ? null
    : wt.chosen === CREATE ? "create" : !item ? null : item.path === null ? "create worktree" : isOpen(item) ? "go to space" : "open";
  const escText = wt.step !== "info" ? "back" : wt.ticked.size > 0 ? "clear selection" : getQuery(wt) ? "clear search" : "close";
  return h_flex().id("wt-foot").flex_none().h(FOOT_H).w_full().items_center().gap(tokens.space.s5).px(tokens.space.s6).border_t(1).border_color(c.hairline).text_size(tokens.type.sm).text_color(c.textMuted)
    .when(said !== null, (/** @type {any} */ el) => el
      // git's reason can be long: one line here, all of it in the tooltip.
      .child(div().id("wt-said").min_w(0).truncate().text_color(said?.isError ? c.blockedText : c.textMuted).tooltip(said?.text ?? "").child((said?.text ?? "").split("\n")[0]))
      .when(Boolean(said?.removed), (/** @type {any} */ b) => b.child(link({ wt, ui, name: "undo", label: "Undo", onClick: (cx) => handleUndo({ wt, cx }) })))
      .when(Boolean(said?.branch), (/** @type {any} */ b) => b.child(link({ wt, ui, name: "show-branch", label: "Show the branch", onClick: (cx) => {
        const id = said?.branch ?? "";
        toTab({ wt, tab: "branch" });
        choose({ wt, id });
        cx.notify();
      } }))))
    .when(said === null && enterText !== null, (/** @type {any} */ el) => el.child(hint("↵", enterText ?? "")))
    .child(div().flex_1())
    .when(said === null, (/** @type {any} */ el) => el.child(hint("esc", escText)));
};

// ── Render ──

/** @param {{ wt: WtState, ui: Ui }} params not a repo, or git failed */
const blank = ({ wt, ui }) => {
  const { tokens, c } = ui;
  const isNone = wt.load.status === "none";
  const { folder } = wt.place;
  return v_flex().flex_1().items_center().justify_center().gap(tokens.space.s4).p(tokens.space.s8)
    .child(div().text_size(tokens.type.md).font_weight(600).text_color(c.text).child(isNone ? "Not a git repository" : "Could not read this repository"))
    .child(div().text_size(tokens.type.sm).text_color(c.textMuted).child(wt.load.status === "error" ? wt.load.reason : `${folder ?? "This space"} has no git history, so there is nothing to manage here.`))
    .when(isNone && folder !== null, (/** @type {any} */ el) => el.child(actionButton({ wt, ui, name: "init", label: "Run git init", onClick: (cx) => handleInit({ wt, cx }) })))
    .when(!isNone, (/** @type {any} */ el) => el.child(actionButton({ wt, ui, name: "retry", label: "Try again", onClick: (cx) => {
      wt.load = { status: "loading" };
      cx.notify();
      cx.spawn(async (/** @type {any} */ cx) => openRepo({ wt, step: "manage", cx }));
    } })));
};

/** @param {{ view: any, ui: Ui }} params */
export const render = ({ view, ui }) => {
  const { tokens, c } = ui;
  const wt = stateOf(view) ?? checkState();
  wt.stops = [];
  const items = getRows(wt);
  const isBlank = wt.load.status === "none" || wt.load.status === "error";
  const newName = TAB_COPY[wt.tab].create;
  const body = isBlank ? blank({ wt, ui }) : h_flex().flex_1().min_h(0).w_full().items_stretch()
    .child(v_flex().flex_1().min_w(0).min_h(0).h_full()
      .child(h_flex().flex_none().w_full().gap(tokens.space.s4).px(tokens.space.s5).pt(tokens.space.s5).pb(tokens.space.s4)
        .child(h_flex().flex_1().min_w(0).key_context(SEARCH_CONTEXT).child(textField({
          ui, input: wt.search, placeholder: "Find one, or type a new name", children: [icon({ name: "search", size: tokens.size.icon, color: c.textSubtle })],
        })))
        .child(toneButton({ wt, ui, name: "new", label: newName, tone: "tint", iconName: "plus", isDisabled: wt.load.status !== "success" || wt.isWorking, onClick: (cx) => {
          startNew({ wt, kind: wt.tab });
          cx.notify();
        } })))
      .child(list({ wt, ui, items, view })))
    .child(detail({ wt, ui, items }));
  const footer = foot({ wt, ui, items });
  // Built last, so fetch and close come last in the Tab order.
  const top = head({ wt, ui, items });
  const on = (/** @type {(cx: any) => void} */ act) => (/** @type {any} */ _e, /** @type {any} */ cx) => act(cx);
  const panel = v_flex().id("wt-panel").relative().size_full().bg(c.surface).border(1).border_color(c.border).rounded(tokens.radius.lg).shadow_2xl().overflow_hidden()
    .role("dialog").accessibility_label("Worktrees and branches")
    .child(top).child(body).child(footer);
  return div().id("wt-root").size_full().key_context(CONTEXT)
    .on_action("wt-back", on((cx) => handleBack({ wt, cx })))
    .on_action("wt-next", on((cx) => handleFocusStep({ wt, step: 1, cx })))
    .on_action("wt-prev", on((cx) => handleFocusStep({ wt, step: -1, cx })))
    .on_action("wt-up", on((cx) => handleMove({ wt, step: -1, cx })))
    .on_action("wt-down", on((cx) => handleMove({ wt, step: 1, cx })))
    .on_action("wt-tab", on((cx) => {
      // With words in the search, the arrows move its caret.
      if (getQuery(wt) || wt.step !== "info" || wt.load.status !== "success") {
        cx.propagate();
        return;
      }
      toTab({ wt, tab: wt.tab === "worktree" ? "branch" : "worktree" });
      cx.notify();
    }))
    .on_action("wt-remove", on((cx) => {
      if (getQuery(wt) || wt.step !== "info") {
        cx.propagate();
        return;
      }
      toStep({ wt, step: "remove" });
      cx.notify();
    }))
    .child(pop(panel, { isIn: checking() || isEntered({ stages: wt.stages, key: STAGE_KEY }), motion: ui.motion }));
};
