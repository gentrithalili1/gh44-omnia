// Render-check scenes of New work (slice 6.1), spread into parts/scenes.js. All on the demo world:
// the comp's three tabs with Omnia redesign shown, then the dialog, or a start already made.
import { openTeam } from "../model/tabs.js";
import { NEW_BRANCH, DEMO_BLOCKED_BRANCH } from "../model/newWork.js";
import { getStoreDefault } from "../store.js";
import { closeOverlay } from "herdr";
import { DEMO_GITHUB_REPOS, getDemoPrs } from "../model/githubDemo.js";
import { openPrNewWork } from "../io/githubNewWork.js";
import { openNewWork, requestStart, loadNwSources, toggleFolder } from "../io/newWork.js";
import { readStore } from "../io/shared.js";

/** @typedef {import("./scenes.js").SceneTools} SceneTools */

const COMP_TEXT = "Fix the #171 review comments in the layout recipe";

// The comp's tabs (Omnia redesign, State tokens, learn tidy), no draft or demo starts.
/** @param {SceneTools} tools */
const base = ({ run, writeStore }) => {
  // A dialog left open by an earlier scene goes first.
  const open = readStore("nwOverlay");
  if (open) closeOverlay(String(open));
  writeStore({ name: "nwOverlay", value: null });
  writeStore({ name: "collapsed", value: false });
  run("layout.select", { stack: "side", child: "sidebar" });
  const state = ["t41", "t51", "t61"].reduce((s, root) => openTeam({ ...s, root }), { tabs: /** @type {any[]} */ ([]), active: null });
  writeStore({ name: "fold", value: getStoreDefault("fold") });
  writeStore({ name: "tabs", value: state.tabs });
  writeStore({ name: "active", value: "team:t41" });
  writeStore({ name: "toasts", value: [] });
  writeStore({ name: "nwDemo", value: [] });
  writeStore({ name: "nwOpen", value: null });
  writeStore({ name: "nwDrafts", value: [] });
  writeStore({ name: "nwWidth", value: null });
  writeStore({ name: "nw", value: getStoreDefault("nw") });
};

// ⌘⇧N on Omnia redesign's tab: the empty field, This computer / omnia / + new worktree → Agent.
/** @param {SceneTools} tools */
const newWork = (tools) => {
  base(tools);
  openNewWork();
};

// "New child of Omnia redesign…" from its menu, with the comp's sentence typed.
/** @param {SceneTools} tools */
const newWorkChild = (tools) => {
  base(tools);
  openNewWork({ lead: "t41", text: COMP_TEXT });
};

// Start as a child of Omnia redesign: it joins its lead's tab, on the stage, with its toast.
/** @param {SceneTools} tools */
const startedChild = (tools) => {
  base(tools);
  requestStart({ text: COMP_TEXT, choice: { space: "omnia", repo: null, checkout: "current", type: "child", machine: "local" }, lead: "t41" });
};

// Start as an agent in the theme space: its own tab opens next to the shown one.
/** @param {SceneTools} tools */
const startedAgent = (tools) => {
  base(tools);
  requestStart({ text: "Tidy the state token names", choice: { space: "theme", repo: null, checkout: "new", type: "agent", machine: "local" }, lead: null });
};

// Round 6: a repo of the repos folder with no open space, a ticket in the task: the new worktree's
// branch field holds the ticket.
/** @param {SceneTools} tools */
const newWorkRepo = (tools) => {
  base(tools);
  openNewWork({ text: "Show who created a job, THU-5448" });
  tools.writeStore({ name: "nw", value: { space: null, repo: "frontend", checkout: "new", type: "agent", machine: "local" } });
};

// Opened from a PR in the GitHub tab: its repo, its branch for a new worktree, the PR as a chip.
/** @param {SceneTools} tools @param {{ isFork?: boolean }} [options] */
const newWorkPr = (tools, { isFork = false } = {}) => {
  base(tools);
  const [repo] = DEMO_GITHUB_REPOS;
  const pr = getDemoPrs({ repo: repo.repo, now: Date.now() }).find((p) => p.number === 1281);
  if (pr) openPrNewWork({ pr: { ...pr, isFork }, repo });
};

// A named prompt on a main checkout: the Name row holds "Flaky CI", the 200 tall field the prompt.
/** @param {SceneTools} tools */
const newWorkNamed = (tools) => {
  base(tools);
  tools.writeStore({ name: "nw", value: { space: "omnia", repo: null, checkout: "main", type: "agent", machine: "local" } });
  openNewWork({ text: "The desk tests fail on CI only: find the flaky one and fix it", name: "Flaky CI" });
};

// Two saved drafts in the rail, the named one open: its words, name and branch back in the dialog,
// "Draft · saved 3h" in the head.
/** @param {SceneTools} tools @param {{ isFull?: boolean, press?: "railDelete" | null, isRailOpen?: boolean }} [options] */
const newWorkDrafts = (tools, { isFull = false, press = null, isRailOpen = true } = {}) => {
  base(tools);
  const now = Date.now();
  const none = /** @type {string | null} */ (null);
  const choice = { space: "omnia", repo: none, checkout: "new", type: "agent", machine: "local" };
  const theme = {
    id: "dscene1", name: "Theme tokens migration", choice, lead: none, branch: "theme-tokens", at: now - 3 * 3_600_000,
    text: "Move every color in the desk to the gh44 tokens.\n\nSteps:\n1. List each raw value and its token\n2. Replace them one part at a time\n3. Light and dark shots",
  };
  const audit = {
    id: "dscene2", name: "", choice: { ...choice, space: "theme" }, lead: none, branch: "", at: now - 26 * 3_600_000,
    text: "Audit the sidebar drag code for the dropped-row flicker",
  };
  tools.writeStore({ name: "nwDrafts", value: [{ ...theme, content: theme.text }, { ...audit, content: audit.text }] });
  tools.writeStore({ name: "nw", value: choice });
  tools.writeStore({ name: "nwRail", value: isRailOpen });
  // As a click on its rail row, then full screen, hand it over.
  openNewWork({ isFull, press, prompt: { content: theme.text, name: theme.name, branch: theme.branch, draftId: theme.id } });
};

// The same draft in full screen: the dialog fills the window 24px in, the rail beside it, the field
// taking what the window leaves; the bar says ⌘↵ start · ↵ new line.
/** @param {SceneTools} tools */
const newWorkFull = (tools) => newWorkDrafts(tools, { isFull: true });

// The head's drafts toggle clicked off: no rail, the dialog alone, the toggle unpressed ("Show drafts").
/** @param {SceneTools} tools */
const newWorkDraftsHidden = (tools) => newWorkDrafts(tools, { isRailOpen: false });

// Tab in the rail, then ⌫: the first draft goes, "Draft deleted · Undo ⌘Z" shows on top, the
// keyboard's ring on the row left.
/** @param {SceneTools} tools */
const newWorkDraftUndo = (tools) => newWorkDrafts(tools, { press: "railDelete" });

// The dialog dragged to 1100 wide (kept in omnia.desk.nwWidth), centered, its prompt column wider.
/** @param {SceneTools} tools */
const newWorkWide = (tools) => {
  base(tools);
  tools.writeStore({ name: "nwWidth", value: 1100 });
  openNewWork({ text: "Fix the #171 review comments in the layout recipe, then run the desk tests and shoot every New work scene" });
};

// esc with an unsaved prompt: the footer asks "Close with an unsaved prompt?" (Discard, Keep
// writing, Save draft).
/** @param {SceneTools} tools */
const newWorkClose = (tools) => {
  base(tools);
  openNewWork({ text: "Fix the #171 review comments in the layout recipe", press: "close" });
};

// Start with no words: the prompt's well has the red border, "Describe the work first." under the line.
/** @param {SceneTools} tools */
const newWorkEmpty = (tools) => {
  base(tools);
  openNewWork({ press: "start" });
};

// Start with a new worktree and no branch: the branch field marked, "Name the new worktree's branch
// to start." under the line, the keyboard in the branch field.
/** @param {SceneTools} tools */
const newWorkNoBranch = (tools) => {
  base(tools);
  tools.writeStore({ name: "nw", value: { space: "omnia", repo: null, checkout: "new", type: "agent", machine: "local" } });
  openNewWork({ text: "Fix the THU-5448 review comments", press: "start" });
};

// Round 6: an open worktree space on its own checkout, as a lead, a # token in the task.
/** @param {SceneTools} tools */
const newWorkCurrent = (tools) => {
  base(tools);
  openNewWork({ text: "Address the review on #171 and ship it" });
  tools.writeStore({ name: "nw", value: { space: "theme", repo: null, checkout: "current", type: "lead", machine: "local" } });
};

// The main checkout with a branch picked: "/ fix-tab-drag" beside it, and the line under it that says
// Start switches to it.
/** @param {SceneTools} tools */
const newWorkBranch = (tools) => {
  base(tools);
  openNewWork({ text: "Fix the tab drag flicker" });
  tools.writeStore({ name: "nw", value: { space: null, repo: "gh44-omnia", checkout: "main", type: "agent", machine: "local", mainBranch: "fix-tab-drag" } });
};

// Start with a branch git refuses to switch to: the reason under the line, the prompt still there.
/** @param {SceneTools} tools */
const newWorkSwitchBlocked = (tools) => {
  base(tools);
  const nw = { space: null, repo: "gh44-omnia", checkout: "main", type: "agent", machine: "local", mainBranch: DEMO_BLOCKED_BRANCH };
  tools.writeStore({ name: "nw", value: nw });
  openNewWork({ press: "start", text: "Fix the tab drag flicker" });
  tools.writeStore({ name: "nw", value: nw });
};

// The same with its branch menu open: the one checked out first, then the rest.
/** @param {SceneTools} tools */
const newWorkBranchMenu = (tools) => {
  base(tools);
  openNewWork({ text: "Fix the tab drag flicker", menu: "mainBranch" });
  tools.writeStore({ name: "nw", value: { space: null, repo: "gh44-omnia", checkout: "main", type: "agent", machine: "local" } });
};

// "new branch" picked in it: the name typed in place, as a new worktree's; press: Start without one.
/** @param {SceneTools} tools @param {{ branch?: string, press?: "start" | null }} [options] */
const newWorkNewBranch = (tools, { branch = "tab-drag", press = null } = {}) => {
  base(tools);
  tools.writeStore({ name: "nw", value: { space: null, repo: "gh44-omnia", checkout: "main", type: "agent", machine: "local", mainBranch: NEW_BRANCH } });
  openNewWork({ press, prompt: { content: "Fix the tab drag flicker", name: "", branch, draftId: null } });
  tools.writeStore({ name: "nw", value: { space: null, repo: "gh44-omnia", checkout: "main", type: "agent", machine: "local", mainBranch: NEW_BRANCH } });
};

// A model and effort picked, their menu open: two lists side by side.
/** @param {SceneTools} tools @param {{ isFull?: boolean }} [options] */
const newWorkModel = (tools, { isFull = false } = {}) => {
  base(tools);
  openNewWork({ text: "Fix the tab drag flicker", menu: "model", isFull });
  tools.writeStore({ name: "nw", value: { space: null, repo: "gh44-omnia", checkout: "main", type: "agent", machine: "local", model: "opus", effort: "high" } });
};

// Nothing picked: the button and both lists say what Default is.
/** @param {SceneTools} tools */
const newWorkModelDefault = (tools) => {
  base(tools);
  openNewWork({ text: "Fix the tab drag flicker", menu: "model" });
  tools.writeStore({ name: "nw", value: { space: null, repo: "gh44-omnia", checkout: "main", type: "agent", machine: "local" } });
};

/** @param {SceneTools} tools */
const newWorkModelFull = (tools) => newWorkModel(tools, { isFull: true });

// Round 9: the + menu open on gh44-omnia (Files…, Folder…, Issue or PR…, Docs link…, Instructions…, Recent).
/** @param {SceneTools} tools */
const newWorkPlus = (tools) => {
  base(tools);
  openNewWork({ text: "Fix the layout recipe", menu: "plus" });
  tools.writeStore({ name: "nw", value: { space: "omnia", repo: null, checkout: "new", type: "agent", machine: "local" } });
};

// Round 9: [where] open, a repo pinned (frontend) first after Auto, pins on the repo rows.
/** @param {SceneTools} tools */
const newWorkPinned = (tools) => {
  base(tools);
  openNewWork({ text: "Fix the layout recipe", menu: "where" });
};

// [where] open with the Repos folder folded: its title, a right chevron and its count, no rows.
/** @param {SceneTools} tools */
const newWorkFolded = (tools) => {
  base(tools);
  void loadNwSources().then(async (sources) => {
    if (!sources.collapsed.includes("Repos folder")) await toggleFolder({ folder: "Repos folder" });
    openNewWork({ text: "Fix the layout recipe", menu: "where" });
  });
};

// Round 9: # typed on the task's second line: the PR list opens right under that line.
/** @param {SceneTools} tools */
const newWorkLinks = (tools) => {
  base(tools);
  openNewWork({ text: "Fix the layout recipe\nand address #" });
  tools.writeStore({ name: "nw", value: { space: "omnia", repo: null, checkout: "new", type: "agent", machine: "local" } });
};

/** @type {Record<string, (tools: SceneTools) => void>} */
export const NEW_WORK_SCENES = {
  "new-work-links": newWorkLinks,
  "new-work-plus": newWorkPlus,
  "new-work-pinned": newWorkPinned,
  "new-work-folded": newWorkFolded,
  "new-work": newWork,
  "new-work-light": newWork,
  "new-work-child": newWorkChild,
  "new-work-child-light": newWorkChild,
  "new-work-started-child": startedChild,
  "new-work-started-agent": startedAgent,
  "new-work-pr": newWorkPr,
  "new-work-pr-light": newWorkPr,
  "new-work-pr-fork": (tools) => newWorkPr(tools, { isFork: true }),
  "new-work-pr-fork-light": (tools) => newWorkPr(tools, { isFork: true }),
  "new-work-repo": newWorkRepo,
  "new-work-repo-light": newWorkRepo,
  "new-work-current": newWorkCurrent,
  "new-work-empty": newWorkEmpty,
  "new-work-empty-light": newWorkEmpty,
  "new-work-no-branch": newWorkNoBranch,
  "new-work-branch": newWorkBranch,
  "new-work-branch-menu": newWorkBranchMenu,
  "new-work-switch-blocked": newWorkSwitchBlocked,
  "new-work-new-branch": newWorkNewBranch,
  "new-work-model": newWorkModel,
  "new-work-model-light": newWorkModel,
  "new-work-model-full": newWorkModelFull,
  "new-work-model-default": newWorkModelDefault,
  "new-work-named": newWorkNamed,
  "new-work-drafts": newWorkDrafts,
  "new-work-drafts-hidden": newWorkDraftsHidden,
  "new-work-close": newWorkClose,
  "new-work-wide": newWorkWide,
  "new-work-wide-light": newWorkWide,
  "new-work-full": newWorkFull,
  "new-work-draft-undo": newWorkDraftUndo,
  "new-work-draft-undo-light": newWorkDraftUndo,
  "new-work-full-light": newWorkFull,
  "new-work-close-light": newWorkClose,
  "new-work-drafts-light": newWorkDrafts,
  "new-work-named-light": newWorkNamed,
  "new-work-no-branch-light": newWorkNoBranch,
};
