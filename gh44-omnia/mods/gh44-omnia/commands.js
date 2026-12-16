// The Omnia panel's commands (`herdr-app do gh44-omnia.<command>`, a popup's or a toast's) and the
// starts they run: the requests popups and dialogs leave for the panel, and where a row's skill runs.
// CommandMethods is taken as Hub's own in main.js.
import { focused, notify, openOverlay, run, setShared, shared } from "herdr";
import { ASK_ACTION, getCaseRun } from "./settings.js";
import { openSettingsDialog } from "./settings-view.js";
import { DEMO_STORE, isDemo, loadGithubLogin, loadOncallConfig, startOncall, stopOncall } from "./data.js";
import { SHARED_KEYS, focusOpenNewAgent } from "./stores.js";
import { STORE, blockedAgent, getPanelSettings, getRole, getSavedSettings, session } from "./panel-data.js";
import { applySetupAnswersFile, writeSetupState } from "./setup-answers.js";
import { findRepoSpace, focusAgent, getAskTabName, selectTabNamed, startSkill, toggleOmniaIcons } from "./actions.js";
import { getCaseRunPlace, getRowBoxStart } from "./row-action.js";
import { openGh44Dialog } from "./gh44-dialog.js";
import { openOmniaIconsDialog } from "./omnia-icons-dialog.js";
import { openOncallTriageDialog } from "./oncall/triage-dialog.js";
import { toMessage } from "./guards.js";

// Closing a menu hands focus back after its start ran; a foreground tab is selected again after this.
const REFOCUS_AFTER_MENU_MS = 200;
/** @type {Record<string, "general" | "github" | "linear" | "oncall">} */
const SETTINGS_COMMANDS = { "settings-general": "general", "settings-github": "github", "settings-linear": "linear", "settings-oncall": "oncall", "settings-session": "session" };
// What a popup or a dialog asked the panel to run on its next command.
export const pending = {
  // A skill picked in a popup; the panel runs it (`gh44-omnia.start`), since a closed popup's
  // async work (creating a worktree) would be cancelled.
  start: null,
  // A skill picked in a row's details, or a row whose details its menu asked for: the panel runs
  // it on that row (`gh44-omnia.row-start`, `gh44-omnia.details`), where the row's own start and data live. Same for
  // an On-call row's own action picked in its details (`gh44-omnia.row-action`).
  // tab: the panel tab the row is on (an Overview row's is "context").
  /** @type {{ tab: import("./settings.js").PanelTab, rowId: string, skill: string } | null} */
  rowStart: null,
  /** @type {{ tab: import("./settings.js").PanelTab, rowId: string } | null} */
  details: null,
  // A row whose button Enter in its details ran (`gh44-omnia.row-run`).
  /** @type {{ tab: import("./settings.js").PanelTab, rowId: string } | null} */
  rowRun: null,
  /** @type {{ tab: import("./settings.js").PanelTab, rowId: string, action: import("./row-action.js").OncallMenuId | import("./context/state.js").LinkRowAction } | null} */
  rowAction: null,
  // A case whose editor a row's details or menu asked for: the panel opens it (`gh44-omnia.edit-case`) with
  // the rows it matches now.
  /** @type {{ tab: import("./settings.js").Tab, situation: import("./settings.js").Situation } | null} */
  caseEdit: null,
};
// Labels of items whose new worktree is being prepared (fetch, branch): their button shows a spinner.
export const preparing = new Set();
// setup.sh's answers and state files (setup-answers.js). setup.sh repeats its command until the
// file shows, so a step already running skips the repeat. A failure is told, the panel goes on.
let isSetupStepRunning = false;
const SETUP_STEP_ERRORS = { apply: "setup.sh's answers were not applied", state: "The settings were not handed to setup.sh" };
/** @param {"apply" | "state"} step */
export const runSetupStep = async (step) => {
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

// Where a row's skill runs (row-action.js getCaseRunPlace): its case's own pick, else a ticket's
// worktree when it has one, else what "Where runs go" says; a PR's reviews in a background tab.
/**
 * @param {{ tab: "github" | "linear", situation: import("./settings.js").Situation, skill: string,
 *   target: Record<string, any> }} params
 */
export const getRunFor = ({ tab, situation, skill, target }) => {
  const settings = getPanelSettings();
  return getCaseRunPlace({
    caseWhere: getCaseRun({ skills: settings.skills, tab, situation }).where, where: settings.whereToRun, role: getRole(skill),
    hasWorktreeTarget: Boolean(target.main && target.branch), hasWorktree: Boolean(target.worktree), isBackgroundDefault: tab === "github",
  });
};

// startSkill with the Linear setting that lets a work skill move its ticket.
/** @param {Parameters<typeof startSkill>[0]} start */
// Demo mode starts nothing: its rows are made up, and a real start could move a real ticket.
export const runSkill = async (start) => {
  if (isDemo()) return null;
  return startSkill({ ...start, shouldMoveToInProgress: getPanelSettings().shouldMoveToInProgress });
};

// The agents mod's New agent box (gh44-agents NEW_AGENT_BOX): it starts the agent.
const NEW_AGENT_BOX = { width: 660 };

// The box hands a start without a lead back here (gh44-omnia.start-row): startSkill makes the
// worktree and moves the ticket, as a row's own start does.
const ROW_START_STORE = "omnia.agents.rowStart";

// A row's skill opens the New agent box, filled in, so nothing starts in the wrong repo unasked:
// the skill on the row's PR or ticket, where the case runs it (a new worktree on its branch, or the
// repo's own space). Only a lead's own menu starts under a lead. false: start as before (demo, Ask).
/** @param {{ skill: string, target: { ref: string } & Record<string, any>, place: string, isBackground?: boolean }} params */
export const openRowBox = ({ skill, target, place, isBackground = false }) => {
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

export class CommandMethods {
  /** @param {{ isOn: boolean }} params */
  async switchOncall({ isOn }) {
    const config = await loadOncallConfig();
    const r = isOn ? await startOncall(config) : await stopOncall(config);
    if (r.status === "success") notify({ title: isOn ? "You are on call" : "Off call", level: "info" });
    else notify({ title: isOn ? "Could not start On-call" : "Could not stop On-call", body: r.message, level: "warning" });
  }

  // One command; the loop in init runs them one after another.
  /** @param {string} command @param {import("gpui-kit").Context} cx */
  async handleCommand(command, cx) {
    if (command === "focus") this.handle.focus();
    // `herdr-app do gh44-omnia.github` / `.linear` / `.context` (the Overview tab): show that tab (bindable in keys.json).
    if (command === "github" || command === "linear" || command === "context") setShared(STORE.tab, command);
    // `herdr-app do gh44-omnia.oncall` (also a nudge toast's click): the Omnia panel on the On-call tab.
    if (command === "oncall") {
      setShared(STORE.tab, "oncall");
      run("layout.select", { stack: "panel-body", child: "omnia" });
      run("layout.show", { id: "panel" });
    }
    // `herdr-app do gh44-omnia.github-repo` (command palette): the GitHub tab, with its repo picker open.
    if (command === "github-repo" && getPanelSettings().shouldShowGithub) {
      setShared(STORE.tab, "github");
      run("layout.select", { stack: "panel-body", child: "omnia" });
      run("layout.show", { id: "panel" });
      this.openRepoPicker({ isCentered: true });
    }
    // `herdr-app do gh44-omnia.settings` opens the Settings dialog on its last section;
    // gh44-omnia.settings-general / -github / -linear / -oncall / -session on that one; -icons on General, with its Icons section.
    if (command === "settings") openSettingsDialog({ repo: session.repo });
    const section = SETTINGS_COMMANDS[command];
    if (section) openSettingsDialog({ section, repo: session.repo });
    if (command === "settings-icons") openSettingsDialog({ section: "general", scrollTo: "icons", repo: session.repo });
    // `herdr-app do gh44-omnia.omnia-icons`: flips Settings › General › Sidebar's "Omnia icons" (bindable in keys.json).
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
    if (command === "row-start" && pending.rowStart) {
      const { tab, rowId, skill } = pending.rowStart;
      pending.rowStart = null;
      this.visible[tab].find((r) => r.id === rowId)?.start({ skill, cx });
    }
    if (command === "row-action" && pending.rowAction) {
      const { tab, rowId, action } = pending.rowAction;
      pending.rowAction = null;
      const row = this.visible[tab].find((r) => r.id === rowId);
      if (row?.runAction) cx.spawn(async (/** @type {import("gpui-kit").Context} */ cx) => { await row.runAction({ action, cx }); cx.notify(); });
    }
    if (command === "edit-case" && pending.caseEdit) {
      const edit = pending.caseEdit;
      pending.caseEdit = null;
      this.openCaseEditorFor(edit);
    }
    // A "needs you" notification clicked: its agent's tab.
    if (command === "agent-needs-you" && blockedAgent) focusAgent(blockedAgent);
    if (command === "row-run" && pending.rowRun) {
      const { tab, rowId } = pending.rowRun;
      pending.rowRun = null;
      this.visible[tab].find((r) => r.id === rowId)?.primary(cx);
    }
    if (command === "details" && pending.details) {
      const { tab, rowId } = pending.details;
      pending.details = null;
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
          // A lead started from the box: the agents mod finds its agent by this folder.
          if (rowId) setShared(SHARED_KEYS.rowStarted, { id: rowId, folder });
          preparing.delete(start.target.label);
          cx.notify();
        }
      });
    }
    if (command === "start" && pending.start) {
      const start = pending.start;
      pending.start = null;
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
  }
}
