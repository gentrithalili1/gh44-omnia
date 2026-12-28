// The ⚙ settings view: General · GitHub · Linear · On-call · Agent session, shown in the Omnia panel in place of its list.
// Groups are cards of strips and control rows (controls.js settingsGroup). It owns its inputs and edit state; the
// panel hands it the settings, the session, what to do when the Linear key changes, and how to
// count a case's rows and open its editor.
import { div, svg } from "gpui-kit";
import { h_flex, v_flex, InputState, Input, ScrollHandle } from "gpui-base";
import { theme, notify, shared, setShared, pickFolder, openOverlay, closeOverlay, props } from "herdr";
import { icon, palette, stop, GUTTER } from "./ui.js";
import {
  settingsGroup, groupCell, controlRow, toggleRow, switchMark, radioRow, selectButton, getPickedText, button, iconButton, statusLine, listTag, keyCell, keyCellEditing, fieldBox, fieldAction, linkLine, holderStrip,
  dialogHeader,
} from "./controls.js";
import { loadLinearViewer, saveLinearKey, removeLinearKey, loadHeadlineUsageToday } from "./data.js";
import { loadInstalledSkills, uninstallGh44Omnia, setOmniaSidebar, toggleOmniaIcons } from "./actions.js";
import { Gh44Setup } from "./gh44-dialog.js";
import { OmniaUpdate } from "./omnia-update.js";
import { caseStrips } from "./case-editor.js";
import { OncallSettings } from "./oncall/settings.js";
import { AgentSessionView } from "./agent-session-view.js";
import { OMNIA_SIDEBAR_STORE, isOmniaSidebarOn } from "./omnia-sidebar.js";
import { OMNIA_ICONS_STORE, OMNIA_ICONS_OPTIONS_STORE, isOmniaIconsOn, getCrewOptions, CREW_STYLES } from "./crew.js";
import { openOmniaIconsDialog } from "./omnia-icons-dialog.js";
import { loadReposFolder, saveReposFolder } from "./new-agent-settings.js";
import { getEditorLabel, KNOWN_EDITORS, AUTO_EDITOR } from "./review/state.js";
import {
  addSkill, removeSkill, setSkillKey, isValidSkillName, getSkillCandidates, GITHUB_SITUATIONS, LINEAR_SITUATIONS, ONCALL_SITUATIONS, canRunEntry, shortRepo,
  getLinkEntry, isLinkEntry, ASK_ACTION, ASK_DESCRIPTION, CONTINUE_ACTION, CONTINUE_DESCRIPTION, LINK_ENTRIES, isSameList,
  SKILL_NAME_PLACEHOLDER, SKILL_NAME_RULE, NO_MORE_SKILLS, getSavedSection, SETTINGS_SECTION_IDS,
} from "./settings.js";

/** @typedef {"general" | "github" | "linear" | "oncall" | "session"} SectionId */
/** @typedef {"linearKey" | "skillKey" | "addSkill" | import("./oncall/settings.js").OncallInputId} InputId */
/** @typedef {"github" | "linear" | "oncall"} SkillTab */
/** @typedef {import("./settings.js").Situation} Situation */
/** @typedef {{ value: string, label: string, mark?: import("./controls.js").OptionMark }} SelectOption */
/**
 * @typedef {{
 *   login: string | null,
 *   linearAccount: { status: "idle" | "checking" | "connected" | "missing" | "failed", name?: string, message?: string },
 *   installedSkills: string[] | null,
 *   repo: import("./settings.js").RepoSkills,
 * }} Session
 */

/** @type {{ tab: SkillTab, situations: { id: Situation, label: string }[] }[]} */
const SKILL_TABS = [
  { tab: "github", situations: GITHUB_SITUATIONS },
  { tab: "linear", situations: LINEAR_SITUATIONS },
  { tab: "oncall", situations: ONCALL_SITUATIONS },
];
// Agent session: how Claude Code draws the conversation (agent-session-view.js).
/** @type {Record<SectionId, { label: string, iconName: string }>} */
const SECTION_LOOK = {
  general: { label: "General", iconName: "settings" },
  session: { label: "Agent session", iconName: "prompt" },
  github: { label: "GitHub", iconName: "github" },
  linear: { label: "Linear", iconName: "linear" },
  oncall: { label: "On-call", iconName: "oncall" },
};
// The rail's order is settings.js's section list, so the two cannot drift.
/** @type {{ id: SectionId, label: string, iconName: string }[]} */
const SECTIONS = SETTINGS_SECTION_IDS.map((id) => ({ id: /** @type {SectionId} */ (id), ...SECTION_LOOK[/** @type {SectionId} */ (id)] }));
// The Settings dialog (the Omnia mod opened as a dialog, props().dialog === SETTINGS_DIALOG): from the panel's ⚙
// or a command. Its last section is kept in shared() so it opens there again.
export const SETTINGS_DIALOG = "settings";
const SETTINGS_DIALOG_SIZE = { width: 900, height: 680 };
const SECTION_STORE = "omnia.settingsSection";
const SETTINGS_RAIL_WIDTH = 180;
// repo: the panel's focused repo ({ id, folder }), so the dialog offers that repo's own skills.
/** @param {{ section?: SectionId | null, scrollTo?: "icons" | null, repo?: { id: string | null, folder: string | null } | null }} params */
export const openSettingsDialog = ({ section = null, scrollTo = null, repo = null } = {}) => openOverlay({
  mod: "gh44-omnia", kind: "dialog", ...SETTINGS_DIALOG_SIZE, props: { dialog: SETTINGS_DIALOG, section, scrollTo, repo },
});

/** @type {{ id: import("./settings.js").WhereToRun, label: string }[]} */
const WHERE_TO_RUN_OPTIONS = [
  { id: "ask", label: "Ask every time" },
  { id: "worktree", label: "Always a new worktree" },
  { id: "here", label: "Always this space" },
];
/** @type {{ value: import("./settings.js").RowClick, label: string }[]} */
const ROW_CLICK_OPTIONS = [
  { value: "details", label: "Open details" },
  { value: "select", label: "Select" },
];
// Where a settings select leaves its pick; the view reads it back each tick.
const ROW_CLICK_SELECT = "omnia.rowClickSelect";
const START_COLLAPSED_SELECT = "omnia.startCollapsedSelect";
const REVIEW_EDITOR_SELECT = "omnia.reviewEditorSelect";
// Installed skills offered under the Add skill field.
const SKILL_SUGGESTIONS = 6;
const LINEAR_API_KEYS_URL = "https://linear.app/settings/account/security";
const LAST_TAB_HELP = "The last tab on can't be turned off";
// How long "Click again to uninstall" waits for the second click.
const UNINSTALL_CONFIRM_MS = 5_000;
/** @type {Record<"notLinked" | "start", string>} */
const UNINSTALL_ERRORS = {
  notLinked: "The Omnia mod is not linked from gh44-omnia, so its uninstall.sh is not known.",
  start: "uninstall.sh did not start.",
};

// Puts the other pair of mods in the sidebar blocks of the shown layout, and keeps the choice.
const handleOmniaSidebarToggle = () => setOmniaSidebar(!isOmniaSidebarOn(shared(OMNIA_SIDEBAR_STORE)));

// No Linear key, Linear turned it down, or it is being checked. A key that could not be checked
// (offline) or was never checked (Linear tab hidden) keeps the rest shown.
/** @param {Session["linearAccount"]["status"]} status */
const isLinearKeyPending = (status) => status === "missing" || status === "checking";


// Today's headline runs as a line: "3 runs today, $0.0042". Small sums keep 4 decimals so a cent's fraction shows.
const CENT = 0.01;
/** @param {{ runs: number, costUsd: number } | null} usage */
const getHeadlineUsageText = (usage) => {
  if (!usage) return "Reading today's runs…";
  if (usage.runs === 0) return "No runs today";
  const cost = `$${usage.costUsd.toFixed(usage.costUsd < CENT ? 4 : 2)}`;
  return `${usage.runs} ${usage.runs === 1 ? "run" : "runs"} today, ${cost}`;
};

export class SettingsView {
  /**
   * InputState needs a live host call, so this runs in the panel's init.
   * @param {{
   *   session: Session,
   *   getSettings: () => import("./settings.js").Settings,
   *   patchSettings: (patch: Record<string, unknown>) => void,
   *   saveSkills: (params: { tab: SkillTab, skills: import("./settings.js").Skills }) => void,
   *   onLinearKeyChange: (cx: import("gpui-kit").Context) => void,
   *   reloadRepoSkills: (cx: import("gpui-kit").Context) => void,
   *   focusPanel: () => void,
   *   openSelect: (params: { store: string, title: string, value: string | string[], options: SelectOption[], isMulti?: boolean, isPlain?: boolean, anchor?: import("./ui.js").Anchor | null }) => void,
   *   openCaseEditor: (params: { tab: SkillTab, situation: Situation }) => void,
   *   getCaseMatches: (params: { tab: SkillTab, situation: Situation }) => { count: number, refs: string[] } | null,
   *   getGroupOptions: () => SelectOption[],
   * }} host
   */
  constructor({ session, getSettings, patchSettings, saveSkills, onLinearKeyChange, reloadRepoSkills, focusPanel, openSelect, openCaseEditor, getCaseMatches, getGroupOptions }) {
    this.session = session;
    this.getSettings = getSettings;
    this.patchSettings = patchSettings;
    this.saveSkills = saveSkills;
    this.onLinearKeyChange = onLinearKeyChange;
    this.reloadRepoSkills = reloadRepoSkills;
    this.focusPanel = focusPanel;
    this.openSelect = openSelect;
    this.openCaseEditor = openCaseEditor;
    this.getCaseMatches = getCaseMatches;
    this.getGroupOptions = getGroupOptions;
    // The selects opened from here: store -> how its pick is saved. Read back each tick.
    /** @type {Map<string, (value: unknown) => void>} */
    this.openSelects = new Map();
    // The settings list's scroll, so a command can land on one of its sections (scrollTo).
    this.listScroll = ScrollHandle.new();
    /** @type {"icons" | null} */
    this.scrollTo = null;
    // General's Sidebar section (Omnia icons) as last drawn, found again for scrollTo.
    /** @type {any} */
    this.iconsBay = null;
    // The last section shown, kept for the session.
    /** @type {SectionId} */
    this.sectionId = "general";
    /** @type {InputId | null} */
    this.focusedInput = null;
    // The Linear API key field, in the settings and in the Linear tab until a key works.
    /** @type {{ status: "idle" | "saving" | "failed", message?: string }} */
    this.keySave = { status: "idle" };
    // A working key opened with Change: its field and Remove show.
    this.isChangingLinearKey = false;
    // Uninstall takes a second click within UNINSTALL_CONFIRM_MS; confirmedAt tells one click from the next.
    /** @type {{ status: "idle" | "confirming" | "starting", confirmedAt?: number }} */
    this.uninstall = { status: "idle" };
    this.omniaUpdate = new OmniaUpdate();
    // New agent's repos folder (hub/new-agent.json), loaded each time the settings open (setup.sh
    // may write it meanwhile); null until set.
    /** @type {string | null} */
    this.reposFolder = null;
    // Today's Overview headline runs and their cost; null until read (each time the settings open).
    /** @type {{ runs: number, costUsd: number } | null} */
    this.headlineUsage = null;
    this.gh44 = new Gh44Setup({ getSettings, patchSettings });
    this.linearKeyInput = InputState.new({ placeholder: "lin_api_…" });
    this.linearKeyInput.set_masked(true);
    this.linearKeyInput.on("submit", (_e, cx) => this.handleSaveLinearKey(cx));
    this.trackFocus({ input: this.linearKeyInput, id: "linearKey" });
    // The skills editor: one key letter field and one Add skill field, moved to the row being edited.
    /** @type {{ tab: SkillTab, skill: string } | null} */
    this.keyEditing = null;
    /** @type {SkillTab | null} */
    this.addingTab = null;
    this.skillKeyInput = InputState.new({ placeholder: "" });
    this.skillKeyInput.on("change", (_e, cx) => this.handleSkillKeyChange(cx));
    this.trackFocus({ input: this.skillKeyInput, id: "skillKey" });
    // The typed name was turned down: it is not one word.
    this.isAddSkillRefused = false;
    // Add a link… was picked: the field offers the link entries instead of skills.
    this.isPickingLink = false;
    this.addSkillInput = InputState.new({ placeholder: SKILL_NAME_PLACEHOLDER });
    this.addSkillInput.on("change", (_e, cx) => { this.isAddSkillRefused = false; cx.notify(); });
    this.addSkillInput.on("submit", (_e, cx) => this.handleAddSkill({ skill: this.addSkillInput.value(), repo: this.getTypedSkillRepo(), cx }));
    this.trackFocus({ input: this.addSkillInput, id: "addSkill" });
    this.oncall = new OncallSettings({
      trackFocus: (params) => this.trackFocus(params),
      isFocused: (id) => this.focusedInput === id,
      openSelect,
      skillGroups: () => this.skillGroups({ ...SKILL_TABS[2], skills: this.getSettings().skills }),
    });
    this.agentSession = new AgentSessionView({ openSettingSelect: (params) => this.openSettingSelect(params) });
  }

  isOncallShown() {
    return this.sectionId === "oncall";
  }

  // Called every panel tick: saves the picks of the selects opened from here.
  /** @param {import("gpui-kit").Context} cx */
  tick(cx) {
    if (this.isOncallShown()) this.oncall.tick(cx);
    for (const [store, apply] of this.openSelects) {
      const saved = shared(store);
      if (saved && typeof saved === "object" && "value" in saved) apply(saved.value);
    }
  }

  /** @param {{ store: string, title: string, value: string | string[], options: SelectOption[], isMulti?: boolean, isPlain?: boolean, anchor: import("./ui.js").Anchor | null, apply: (value: unknown) => void }} params */
  openSettingSelect({ store, title, value, options, isMulti = false, isPlain = false, anchor, apply }) {
    this.openSelects.set(store, apply);
    this.openSelect({ store, title, value, options, isMulti, isPlain, anchor });
  }

  // Which of the view's inputs has the keyboard, so the panel's own keys stay off while typing.
  /** @param {{ input: import("gpui-base").InputState | import("gpui-base").TextareaState, id: InputId }} params */
  trackFocus({ input, id }) {
    input.on("focus", (_e, cx) => { this.focusedInput = id; cx.notify(); });
    input.on("blur", (_e, cx) => {
      if (this.focusedInput === id) this.focusedInput = null;
      cx.notify();
    });
  }

  isTyping() {
    return this.focusedInput !== null;
  }

  // section: where to land; without one, the last section shown. scrollTo: General's Sidebar section, with Omnia icons.
  /** @param {{ cx: import("gpui-kit").Context, section?: SectionId, scrollTo?: "icons" | null }} params */
  open({ cx, section, scrollTo = null }) {
    if (section) this.sectionId = section;
    else this.sectionId = /** @type {SectionId} */ (getSavedSection(shared(SECTION_STORE)));
    setShared(SECTION_STORE, this.sectionId);
    this.scrollTo = scrollTo;
    if (this.sectionId === "oncall") this.oncall.open(cx);
    if (this.sectionId === "session") this.agentSession.load(cx);
    this.loadSkillList(cx);
    this.gh44.load(cx);
    this.reloadRepoSkills(cx);
    this.reloadReposFolder(cx);
    this.reloadHeadlineUsage(cx);
    if (!this.getSettings().shouldShowLinear || this.session.linearAccount.status === "checking") return;
    this.session.linearAccount = { status: "checking" };
    cx.spawn(async (cx) => {
      const r = await loadLinearViewer();
      if (r.status === "success") this.session.linearAccount = { status: "connected", name: r.name };
      else this.session.linearAccount = r.reason === "auth" ? { status: "missing", message: r.message } : { status: "failed", message: r.message };
      cx.notify();
    });
  }

  // A skill added to ~/.claude/skills shows up the next time the settings open.
  /** @param {import("gpui-kit").Context} cx */
  loadSkillList(cx) {
    cx.spawn(async (cx) => {
      this.session.installedSkills = (await loadInstalledSkills()) ?? this.session.installedSkills;
      cx.notify();
    });
  }

  /** @param {import("gpui-kit").Context} cx */
  handleSkillKeyChange(cx) {
    const value = this.skillKeyInput.value();
    const editing = this.keyEditing;
    if (!value || !editing) return;
    this.saveSkills({ tab: editing.tab, skills: setSkillKey({ skills: this.getSettings().skills, tab: editing.tab, skill: editing.skill, key: value.slice(-1) }) });
    this.keyEditing = null;
    this.skillKeyInput.set_value("");
    this.focusPanel();
    cx.notify();
  }

  // A typed name only the focused repo has is added as that repo's skill.
  getTypedSkillRepo() {
    const name = this.addSkillInput.value().trim();
    const { repo, installedSkills } = this.session;
    const isRepoOnly = Boolean(repo.skills?.includes(name)) && !installedSkills?.includes(name);
    return isRepoOnly ? repo.name : null;
  }

  /** @param {{ skill: string, repo: string | null, cx: import("gpui-kit").Context }} params */
  handleAddSkill({ skill, repo, cx }) {
    const name = skill.trim();
    if (!this.addingTab || !name) return;
    if (!isValidSkillName(name) && !isLinkEntry(name)) {
      this.isAddSkillRefused = true;
      cx.notify();
      return;
    }
    this.saveSkills({ tab: this.addingTab, skills: addSkill({ skills: this.getSettings().skills, tab: this.addingTab, skill: name, repo }) });
    this.addSkillInput.set_value("");
    this.addingTab = null;
    this.isPickingLink = false;
    this.focusPanel();
    cx.notify();
  }

  /** @param {import("gpui-kit").Context} cx */
  handleSaveLinearKey(cx) {
    const key = this.linearKeyInput.value();
    if (!key.trim() || this.keySave.status === "saving") return;
    this.keySave = { status: "saving" };
    cx.notify();
    cx.spawn(async (cx) => {
      const r = await saveLinearKey(key);
      if (r.status === "success") {
        this.session.linearAccount = { status: "connected", name: r.name };
        this.keySave = { status: "idle" };
        this.isChangingLinearKey = false;
        this.linearKeyInput.set_value("");
        this.onLinearKeyChange(cx);
      } else {
        this.keySave = { status: "failed", message: r.message ?? "Linear did not accept this key" };
      }
      cx.notify();
    });
  }

  /** @param {import("gpui-kit").Context} cx */
  handleRemoveLinearKey(cx) {
    cx.spawn(async (cx) => {
      const r = await removeLinearKey();
      if (r.status === "success") {
        this.session.linearAccount = { status: "missing" };
        this.isChangingLinearKey = false;
        this.onLinearKeyChange(cx);
      } else {
        notify({ title: "Could not remove the Linear key", body: r.message, level: "warning" });
      }
      cx.notify();
    });
  }

  // The Linear tab without a working key: what to do, then the key field.
  // It sits in the list, whose mouse down takes the keyboard for j/k; stop that so the field keeps focus.
  /** @param {string | undefined} reason */
  linearConnect(reason) {
    const t = theme();
    return v_flex().id("linear-connect").p(16).gap(10).text_size(12).on_mouse_down("left", stop)
      .child(div().text_color(t.foreground).font_semibold().child("Connect Linear"))
      .child(div().text_color(t.dim).child(reason ?? "Paste a personal API key. It stays on this machine, readable only by you."))
      .children(this.linearKeyField());
  }

  // The secret field: [lin_api_••••] [Save], Linear's answer when it turns a key down, and where to make one.
  linearKeyField() {
    const t = theme();
    const isSaving = this.keySave.status === "saving";
    return [
      h_flex().flex_none().gap(6).items_center().on_mouse_down("left", stop)
        .child(div().flex_1().min_w(0).child(fieldBox({
          id: "linear-key", isFocused: this.focusedInput === "linearKey",
          input: Input.new(this.linearKeyInput).flex_1().text_size(12).text_color(t.foreground),
        })))
        .child(button({
          id: "linear-key-save", label: isSaving ? "Checking…" : "Save", variant: isSaving ? "busy" : "primary",
          onClick: (cx) => this.handleSaveLinearKey(cx),
        })),
      ...(this.keySave.status === "failed" ? [statusLine({ id: "linear-key-failed", tone: "rejected", text: this.keySave.message ?? "" })] : []),
      linkLine({ id: "linear-key-link", label: "Create a key in Linear ↗", url: LINEAR_API_KEYS_URL }),
    ];
  }

  // The key field as one cell of the API key group.
  linearKeyCell() {
    return groupCell({ id: "linear-key", children: this.linearKeyField() });
  }

  // The API key's states: checking; connected with Change, which opens the field and Remove; rejected
  // or missing with the field.
  linearAccountRows() {
    const account = this.session.linearAccount;
    switch (account.status) {
      case "checking": return [statusLine({ id: "linear-key-checking", tone: "checking", text: "Checking the key…" })];
      case "connected": return this.isChangingLinearKey
        ? [statusLine({
          id: "linear-key-connected", tone: "connected", text: `Connected as ${account.name}`, help: "Paste a new key to replace it.",
          action: h_flex().gap(6).items_center()
            .child(button({ id: "linear-key-remove", label: "Remove", onClick: (cx) => this.handleRemoveLinearKey(cx) }))
            .child(button({ id: "linear-key-done", label: "Done", onClick: () => { this.isChangingLinearKey = false; } })),
        }), this.linearKeyCell()]
        : [statusLine({
          id: "linear-key-connected", tone: "connected", text: `Connected as ${account.name}`,
          action: button({ id: "linear-key-change", label: "Change", onClick: () => { this.isChangingLinearKey = true; } }),
        })];
      case "missing": return [
        ...(account.message ? [statusLine({ id: "linear-key-rejected", tone: "rejected", text: "Key rejected by Linear", help: "Paste a new one." })] : []),
        this.linearKeyCell(),
      ];
      case "failed": return [
        statusLine({ id: "linear-key-failed-check", tone: "warning", text: `Could not check the key: ${account.message ?? "unknown error"}` }),
        this.linearKeyCell(),
      ];
      case "idle": return [this.linearKeyCell()];
      default: {
        /** @type {never} */
        const unknownStatus = account.status;
        return unknownStatus;
      }
    }
  }

  // The dialog: its header, then the section rail beside the picked section's bays. Esc closes it.
  /** @param {{ cx: import("gpui-kit").Context, handle: ReturnType<import("gpui-kit").Context["focus_handle"]> }} params */
  render({ cx, handle }) {
    const t = theme();
    this.tick(cx);
    const settings = this.getSettings();
    const groups = this.settingsGroups(settings);
    if (this.scrollTo === "icons" && this.iconsBay) this.listScroll.scroll_to_item(groups.indexOf(this.iconsBay));
    this.scrollTo = null;
    const section = SECTIONS.find((s) => s.id === this.sectionId);
    return v_flex().id("settings-dialog").size_full().min_h(0).rounded(8).overflow_hidden().bg(t.popover).text_color(t.foreground)
      .track_focus(handle)
      .on_key_down((e, cx) => {
        if (e.key !== "escape" || this.isTyping()) return;
        cx.stop_propagation();
        closeOverlay(props().overlay);
      })
      .child(dialogHeader({ tone: "accent", iconName: "settings", title: "Settings", subtitle: section?.label ?? null }))
      .child(h_flex().flex_1().min_h(0)
        .child(this.sectionRail())
        .child(v_flex().id("settings-list").flex_1().min_w(0).min_h(0).overflow_y_scrollbar().track_scroll(this.listScroll).px(GUTTER).pt(14).pb(14).gap(18)
          .children(groups)));
  }

  // The sections, down the left: each its icon and name, the picked one lit with its icon in the accent.
  sectionRail() {
    const t = theme();
    return v_flex().id("settings-rail").w(SETTINGS_RAIL_WIDTH).flex_none().h_full().p(8).gap(2).border_r(1).border_color(t.border).bg(t.background)
      .children(SECTIONS.map((section) => {
        const isOn = section.id === this.sectionId;
        return h_flex().id(`settings-section-${section.id}`).h(32).px(10).gap(10).items_center().rounded(6).border(1).text_size(12.5).text_color(t.foreground).cursor_pointer()
          .when(isOn, (el) => el.bg(t.raised).border_color(t.input).font_semibold())
          .when(!isOn, (el) => el.hover((s) => s.bg(t.hover)))
          .on_click((_e, cx) => this.handlePickSection({ id: section.id, cx }))
          .child(svg(icon(section.iconName)).size(14).flex_none().text_color(isOn ? t.accent : t.muted))
          .child(section.label);
      }));
  }

  /** @param {{ id: SectionId, cx: import("gpui-kit").Context }} params */
  handlePickSection({ id, cx }) {
    this.sectionId = id;
    setShared(SECTION_STORE, id);
    this.keyEditing = null;
    this.addingTab = null;
    if (id === "oncall") this.oncall.open(cx);
    if (id === "session") this.agentSession.load(cx);
    cx.notify();
  }

  // The bays of the shown section.
  /** @param {import("./settings.js").Settings} settings */
  settingsGroups(settings) {
    switch (this.sectionId) {
      case "general": return this.generalGroups(settings);
      case "github":
        return [
          settingsGroup({
            title: "Repo", description: "Which repo's PRs the GitHub tab shows. Pick another from the repo name above the list.",
            children: [toggleRow({
              id: "follow-space", label: "Follow the active space", help: settings.shouldFollowSpace ? "Switching space loads its repo." : "The repo you picked stays until you pick another.",
              isOn: settings.shouldFollowSpace, onToggle: () => this.patchSettings({ shouldFollowSpace: !settings.shouldFollowSpace }),
            })],
          }),
          ...this.skillGroups({ ...SKILL_TABS[0], skills: settings.skills }),
        ];
      case "linear":
        return [
          settingsGroup({ title: "API key", description: "Your personal Linear key. It stays on this machine, readable only by you.", children: this.linearAccountRows() }),
          // Without a working key (or while it is checked) only the key shows.
          ...(isLinearKeyPending(this.session.linearAccount.status) ? [] : [
            ...this.skillGroups({ ...SKILL_TABS[1], skills: settings.skills }),
            settingsGroup({ title: "Where runs go", children: this.whereToRunRows(settings) }),
          ]),
        ];
      case "oncall":
        return this.oncall.groups();
      case "session":
        return this.agentSession.groups();
      default: {
        /** @type {never} */
        const unknownSection = this.sectionId;
        return unknownSection;
      }
    }
  }

  /** @param {import("./settings.js").Settings} settings */
  generalGroups(settings) {
    /** @param {boolean} isOn */
    const isLastTab = (isOn) => isOn && !(settings.shouldShowGithub && settings.shouldShowLinear);
    /** @param {{ id: string, label: string, isOn: boolean, key: string }} params */
    const tabToggle = ({ id, label, isOn, key }) => toggleRow({
      id, label, isOn, isDisabled: isLastTab(isOn), help: isLastTab(isOn) ? LAST_TAB_HELP : null, onToggle: () => this.patchSettings({ [key]: !isOn }),
    });
    return [
      settingsGroup({
        title: "Tabs",
        children: [
          tabToggle({ id: "github", label: "GitHub", isOn: settings.shouldShowGithub, key: "shouldShowGithub" }),
          tabToggle({ id: "linear", label: "Linear", isOn: settings.shouldShowLinear, key: "shouldShowLinear" }),
          toggleRow({ id: "oncall", label: "On-call", isOn: settings.shouldShowOncall, onToggle: () => this.patchSettings({ shouldShowOncall: !settings.shouldShowOncall }) }),
          toggleRow({ id: "context", label: "Overview", isOn: settings.shouldShowContext, onToggle: () => this.patchSettings({ shouldShowContext: !settings.shouldShowContext }) }),
          toggleRow({ id: "review", label: "Review", isOn: settings.shouldShowReview, onToggle: () => this.patchSettings({ shouldShowReview: !settings.shouldShowReview }) }),
          toggleRow({
            id: "context-headline", label: "Overview headline with AI", isOn: settings.shouldAutoHeadline, help: getHeadlineUsageText(this.headlineUsage),
            onToggle: () => this.patchSettings({ shouldAutoHeadline: !settings.shouldAutoHeadline }),
          }),
          toggleRow({ id: "filter-chips", label: "Show active filters inline", isOn: settings.shouldShowFilterChips, onToggle: () => this.patchSettings({ shouldShowFilterChips: !settings.shouldShowFilterChips }) }),
        ],
      }),
      settingsGroup({
        title: "Review",
        children: [
          toggleRow({
            id: "review-confirm-reject", label: "Ask before rejecting a file or all changes", help: "A single change's Reject never asks.",
            isOn: settings.shouldConfirmReject, onToggle: () => this.patchSettings({ shouldConfirmReject: !settings.shouldConfirmReject }),
          }),
          toggleRow({
            id: "review-syntax-colors", label: "Syntax colors", help: "JS and TS files, in gh44's colors on a gh44 theme.",
            isOn: settings.shouldShowSyntaxColors, onToggle: () => this.patchSettings({ shouldShowSyntaxColors: !settings.shouldShowSyntaxColors }),
          }),
          controlRow({
            id: "review-editor", label: "Open files in", help: "Auto: $VISUAL or $EDITOR, else Zed, Cursor or VS Code, whichever is installed.",
            control: this.reviewEditorSelect(settings),
          }),
        ],
      }),
      // Kept so open({ scrollTo: "icons" }) can find it.
      (this.iconsBay = this.sidebarBay()),
      settingsGroup({
        title: "New agent", description: "Where Auto and lead children find your repos by name.",
        children: [controlRow({
          id: "repos-folder", label: "Repos folder", help: this.reposFolder ?? "Not set: Auto cannot pick a repo", isHelpMono: Boolean(this.reposFolder),
          control: button({ id: "repos-folder-pick", label: this.reposFolder ? "Change…" : "Pick folder…", onClick: (cx) => this.handlePickReposFolder(cx) }),
        })],
      }),
      settingsGroup({
        title: "Rows", description: "What a GitHub or Linear row does. Space opens its details either way.",
        children: [
          controlRow({ id: "row-click", label: "Click on a row", control: this.rowClickSelect(settings) }),
          toggleRow({
            id: "notify-blocked", label: "Notify when an agent needs you", help: "Once, with the row it works on.",
            isOn: settings.shouldNotifyBlocked, onToggle: () => this.patchSettings({ shouldNotifyBlocked: !settings.shouldNotifyBlocked }),
          }),
          controlRow({ id: "start-collapsed", label: "Start collapsed", help: "Groups that start closed when the panel loads.", control: this.startCollapsedSelect(settings) }),
        ],
      }),
      settingsGroup({
        title: "gh44 setup", description: "The gh44-brain skills: plan, implement and review tickets and PRs, one skill per step.",
        children: this.gh44.cards(),
      }),
      settingsGroup({
        title: "gh44-omnia",
        children: [
          this.omniaUpdate.row(),
          ...(this.omniaUpdate.isLinked ? [controlRow({
            id: "uninstall", label: "Uninstall", help: "Herdr switches to its main layout; your old keys and settings come back from their backup.",
            control: this.uninstallButton(),
          })] : []),
        ],
      }),
    ];
  }

  /** @param {import("gpui-kit").Context} cx */
  reloadHeadlineUsage(cx) {
    cx.spawn(async (cx) => {
      try {
        this.headlineUsage = await loadHeadlineUsageToday();
      } catch {
        // An unreadable log reads as no runs today.
        this.headlineUsage = { runs: 0, costUsd: 0 };
      }
      cx.notify();
    });
  }

  /** @param {import("gpui-kit").Context} cx */
  reloadReposFolder(cx) {
    cx.spawn(async (cx) => {
      this.reposFolder = await loadReposFolder();
      cx.notify();
    });
  }

  // The system folder picker; the pick is saved for New agent and Omnia's agent commands.
  /** @param {import("gpui-kit").Context} cx */
  handlePickReposFolder(cx) {
    cx.spawn(async (cx) => {
      const folder = await pickFolder({ prompt: "Use this repos folder" });
      if (!folder) return;
      const saved = await saveReposFolder(folder);
      if (saved.status === "failed") {
        notify({ title: "Could not save the repos folder", body: saved.message, level: "warning" });
        return;
      }
      this.reposFolder = await loadReposFolder();
      cx.notify();
    });
  }

  /** @param {import("./settings.js").Settings} settings */
  rowClickSelect(settings) {
    const label = ROW_CLICK_OPTIONS.find((o) => o.value === settings.rowClick)?.label ?? "";
    return selectButton({
      id: "row-click", text: label,
      onOpen: ({ anchor }) => this.openSettingSelect({
        store: ROW_CLICK_SELECT, title: "Click on a row", value: settings.rowClick, options: ROW_CLICK_OPTIONS, anchor,
        apply: (value) => {
          const option = ROW_CLICK_OPTIONS.find((o) => o.value === value);
          if (option && option.value !== this.getSettings().rowClick) this.patchSettings({ rowClick: option.value });
        },
      }),
    });
  }

  // Review's editor: Auto, Zed, Cursor or VS Code, and another name saved in settings.json, kept as an option.
  /** @param {import("./settings.js").Settings} settings */
  reviewEditorSelect(settings) {
    const names = [...KNOWN_EDITORS, ...(KNOWN_EDITORS.includes(settings.reviewEditor) || settings.reviewEditor === AUTO_EDITOR ? [] : [settings.reviewEditor])];
    const options = [{ value: AUTO_EDITOR, label: "Auto" }, ...names.map((name) => ({ value: name, label: getEditorLabel(name) }))];
    return selectButton({
      id: "review-editor", text: options.find((o) => o.value === settings.reviewEditor)?.label ?? "",
      onOpen: ({ anchor }) => this.openSettingSelect({
        store: REVIEW_EDITOR_SELECT, title: "Open files in", value: settings.reviewEditor, options, anchor,
        apply: (value) => {
          const option = options.find((o) => o.value === value);
          if (option && option.value !== this.getSettings().reviewEditor) this.patchSettings({ reviewEditor: option.value });
        },
      }),
    });
  }

  // General's Sidebar section: the Omnia sidebar, and Omnia icons on or off. Their style is picked in
  // the icons dialog (Preview…).
  sidebarBay() {
    const style = getCrewOptions(shared(OMNIA_ICONS_OPTIONS_STORE)).style;
    return settingsGroup({
      title: "Sidebar",
      children: [
        toggleRow({
          id: "omnia-sidebar", label: "Omnia sidebar", help: "Leads, agent kinds and colors. Off: Herdr's own spaces and agents lists.",
          isOn: isOmniaSidebarOn(shared(OMNIA_SIDEBAR_STORE)), onToggle: () => handleOmniaSidebarToggle(),
        }),
        controlRow({
          id: "omnia-icons", label: "Omnia icons", help: `${CREW_STYLES.find((o) => o.id === style)?.label ?? ""} style`,
          onClick: () => toggleOmniaIcons(),
          control: h_flex().gap(8).items_center()
            .child(button({ id: "omnia-icons-preview", label: "Preview…", onClick: () => openOmniaIconsDialog() }))
            .child(switchMark({ isOn: isOmniaIconsOn(shared(OMNIA_ICONS_STORE)) })),
        }),
      ],
    });
  }

  // The groups listed here start collapsed; picked ones stay listed even when no row has them now.
  /** @param {import("./settings.js").Settings} settings */
  startCollapsedSelect(settings) {
    const known = this.getGroupOptions();
    const options = [...known, ...settings.startCollapsed.filter((id) => !known.some((o) => o.value === id)).map((id) => ({ value: id, label: id }))];
    const picked = getPickedText(settings.startCollapsed.map((id) => options.find((o) => o.value === id)?.label ?? id));
    return selectButton({
      id: "start-collapsed", ...picked,
      onOpen: ({ anchor }) => this.openSettingSelect({
        store: START_COLLAPSED_SELECT, title: "Start collapsed", value: settings.startCollapsed, options, isMulti: true, anchor,
        apply: (value) => {
          const ids = Array.isArray(value) ? value.filter((id) => typeof id === "string") : [];
          if (!isSameList({ a: ids, b: this.getSettings().startCollapsed })) this.patchSettings({ startCollapsed: ids });
        },
      }),
    });
  }

  // First click: asks for a second one within UNINSTALL_CONFIRM_MS. Second click: runs uninstall.sh.
  /** @param {import("gpui-kit").Context} cx */
  handleUninstall(cx) {
    const status = this.uninstall.status;
    switch (status) {
      case "idle": {
        const confirmedAt = Date.now();
        this.uninstall = { status: "confirming", confirmedAt };
        cx.spawn(async (cx) => {
          await cx.sleep(UNINSTALL_CONFIRM_MS);
          if (this.uninstall.confirmedAt !== confirmedAt || this.uninstall.status !== "confirming") return;
          this.uninstall = { status: "idle" };
          cx.notify();
        });
        break;
      }
      case "confirming":
        this.uninstall = { status: "starting" };
        cx.spawn(async (cx) => {
          const r = await uninstallGh44Omnia();
          this.uninstall = { status: "idle" };
          if (r.status === "started") notify({ title: "Uninstalling gh44-omnia", body: "Herdr switches to its main layout.", level: "info" });
          else notify({ title: "Could not uninstall gh44-omnia", body: r.message || UNINSTALL_ERRORS[r.reason], level: "warning" });
          cx.notify();
        });
        break;
      case "starting":
        return;
      default: {
        /** @type {never} */
        const unknownStatus = status;
        return unknownStatus;
      }
    }
    cx.notify();
  }

  // A danger button; filled, it asks for the second click while it waits for one.
  uninstallButton() {
    const status = this.uninstall.status;
    switch (status) {
      case "idle": return button({ id: "gh44-uninstall", label: "Uninstall", variant: "danger", onClick: (cx) => this.handleUninstall(cx) });
      case "confirming": return button({ id: "gh44-uninstall", label: "Click again to uninstall", variant: "dangerConfirm", onClick: (cx) => this.handleUninstall(cx) });
      case "starting": return button({ id: "gh44-uninstall", label: "Uninstalling…", variant: "busy" });
      default: {
        /** @type {never} */
        const unknownStatus = status;
        return unknownStatus;
      }
    }
  }

  // "Where runs go": one choice (review skills never ask either way), and whether implement moves the ticket.
  /** @param {import("./settings.js").Settings} settings */
  whereToRunRows(settings) {
    return [
      ...WHERE_TO_RUN_OPTIONS.map((o) => radioRow({
        id: `where-${o.id}`, label: o.label, isOn: settings.whereToRun === o.id,
        onPick: () => this.patchSettings({ whereToRun: o.id }),
      })),
      toggleRow({
        id: "move-in-progress", label: "Move to In progress when implement starts", help: "A ticket in Backlog or Todo moves once its work skill starts.",
        isOn: settings.shouldMoveToInProgress, onToggle: () => this.patchSettings({ shouldMoveToInProgress: !settings.shouldMoveToInProgress }),
      }),
    ];
  }

  // A tab's Actions and By case bays.
  /** @param {{ tab: SkillTab, situations: { id: Situation, label: string }[], skills: import("./settings.js").Skills }} params */
  skillGroups({ tab, situations, skills }) {
    return [
      settingsGroup({
        title: "Actions", count: skills[tab].list.length, description: "What the ▾ menu on a row offers, and the key that starts each one.",
        children: this.skillListRows({ tab, skills }),
      }),
      settingsGroup({
        title: "By case", count: situations.length, description: "What each kind of row suggests, in order. Click a case to edit it.",
        children: caseStrips({ tab, skills, getMatches: this.getCaseMatches, onOpen: this.openCaseEditor }),
      }),
    ];
  }

  // A tab's actions as strips (name with its tags, key cell, remove), then Add action. Built-in
  // actions have no remove. A repo skill carries its repo's name; rows offer it only in that repo.
  /** @param {{ tab: SkillTab, skills: import("./settings.js").Skills }} params */
  skillListRows({ tab, skills }) {
    const t = theme();
    const list = skills[tab].list;
    const { installedSkills, repo } = this.session;
    const skillRows = list.map((entry) => {
      const isBuiltIn = entry.name === ASK_ACTION || entry.name === CONTINUE_ACTION;
      const isOtherRepo = Boolean(entry.repo) && entry.repo !== repo.name;
      const isRunnable = isOtherRepo || canRunEntry({ entry, installedSkills, repo });
      const link = getLinkEntry(entry.name);
      return holderStrip({
        id: `skill-${tab}-${entry.name}`, tone: "neutral", iconName: link?.icon ?? "play",
        body: h_flex().min_w(0).gap(6).items_center()
          .child(div().min_w(0).truncate().text_size(12).text_color(isRunnable && !isOtherRepo ? t.foreground : t.dim).child(link?.label ?? entry.name))
          .when(Boolean(entry.repo), (el) => el.child(listTag({ kind: "repo", text: shortRepo(entry.repo ?? ""), tip: `Only in ${entry.repo}`, isDim: isOtherRepo })))
          .when(!isRunnable, (el) => el.child(listTag({ kind: entry.repo ? "notInRepo" : "notInstalled" })))
          .when(isBuiltIn, (el) => el.child(listTag({ kind: "builtIn", tip: entry.name === ASK_ACTION ? ASK_DESCRIPTION : CONTINUE_DESCRIPTION }))),
        trailing: h_flex().gap(4).items_center()
          .child(this.skillKeyCell({ tab, entry }))
          .child(isBuiltIn ? div().size(22).flex_none() : this.removeSkillButton({ tab, skills, skill: entry.name })),
      });
    });
    return [...skillRows, ...this.addSkillRows({ tab, list })];
  }

  /** @param {{ tab: SkillTab, skills: import("./settings.js").Skills, skill: string }} params */
  removeSkillButton({ tab, skills, skill }) {
    return iconButton({ id: `skill-remove-${tab}-${skill}`, tip: "Remove this action", onClick: () => this.saveSkills({ tab, skills: removeSkill({ skills, tab, skill }) }) });
  }

  // The key cell: idle shows the letter; clicking it takes the next letter typed, or "No key".
  /** @param {{ tab: SkillTab, entry: { name: string, key: string | null } }} params */
  skillKeyCell({ tab, entry }) {
    const t = theme();
    const isEditing = this.keyEditing?.tab === tab && this.keyEditing.skill === entry.name;
    if (isEditing) {
      return h_flex().flex_none().gap(4).items_center()
        .child(keyCellEditing({ input: Input.new(this.skillKeyInput).w_full().text_size(12).text_color(t.foreground) }))
        .child(div().on_mouse_down("left", stop).child(button({
          id: `skill-key-clear-${tab}-${entry.name}`, label: "No key", variant: "ghost",
          onClick: () => {
            this.saveSkills({ tab, skills: setSkillKey({ skills: this.getSettings().skills, tab, skill: entry.name, key: null }) });
            this.keyEditing = null;
            this.focusPanel();
          },
        })));
    }
    return keyCell({
      id: `skill-key-${tab}-${entry.name}`, letter: entry.key,
      tip: entry.key ? `Key ${entry.key}: click, then type a new letter` : "Click, then type a key letter",
      onClick: () => {
        this.keyEditing = { tab, skill: entry.name };
        this.skillKeyInput.set_value("");
        this.skillKeyInput.focus();
      },
    });
  }

  // "+ Add action", or a search over the focused repo's skills and the installed ones not in the list
  // yet. On GitHub, Add a link… swaps them for the link entries not in the list.
  /** @param {{ tab: SkillTab, list: { name: string }[] }} params */
  addSkillRows({ tab, list }) {
    const t = theme();
    if (this.addingTab !== tab) {
      return [h_flex().id(`skill-add-${tab}`).flex_none().gap(6).items_center().rounded(4).cursor_pointer().text_size(12)
        .text_color(t.accent).hover((s) => s.bg(t.hover))
        .on_click((_e, cx) => {
          this.addingTab = tab;
          this.isPickingLink = false;
          this.addSkillInput.set_value("");
          this.addSkillInput.focus();
          cx.notify();
        })
        .child("+ Add action")];
    }
    const typed = this.addSkillInput.value().trim();
    const { repo, installedSkills } = this.session;
    const names = list.map((e) => e.name);
    const links = tab === "github" ? LINK_ENTRIES.filter((e) => isLinkEntry(e.name) && !names.includes(e.name)) : [];
    const suggestions = this.isPickingLink ? [] : getSkillCandidates({ names, installedSkills, repo, typed }).slice(0, SKILL_SUGGESTIONS);
    /** @param {{ id: string, iconName: string, label: string, tag: ReturnType<typeof div>, onClick: (cx: import("gpui-kit").Context) => void }} params */
    const option = ({ id, iconName, label, tag, onClick }) => h_flex().id(id).h(26).px(8).gap(6).items_center().rounded(6).cursor_pointer()
      .text_size(12).text_color(t.foreground).hover((st) => st.bg(t.hover))
      .on_mouse_down("left", stop)
      .on_click((_e, cx) => onClick(cx))
      .child(svg(icon(iconName)).size(10).flex_none().text_color(t.muted))
      .child(div().flex_1().min_w(0).truncate().child(label))
      .child(tag);
    const linkOptions = this.isPickingLink
      ? links.map((e) => option({ id: `skill-link-${tab}-${e.id}`, iconName: e.icon, label: e.label, tag: listTag({ kind: "link" }), onClick: (cx) => this.handleAddSkill({ skill: e.name, repo: null, cx }) }))
      : [];
    const addLink = !this.isPickingLink && links.length > 0
      ? [option({ id: `skill-add-link-${tab}`, iconName: "link", label: "Add a link…", tag: div(), onClick: (cx) => { this.isPickingLink = true; cx.notify(); } })]
      : [];
    return [groupCell({ id: `skill-add-${tab}`, children: [
      fieldBox({
        id: `skill-add-${tab}`, isFocused: this.focusedInput === "addSkill", iconName: "search",
        input: Input.new(this.addSkillInput).flex_1().text_size(12).text_color(t.foreground),
        trailing: div().h_full().on_mouse_down("left", stop)
          .child(fieldAction({ id: `skill-add-cancel-${tab}`, label: "Cancel", onClick: () => { this.addingTab = null; this.focusPanel(); } })),
      }),
      v_flex().flex_none().p(3).gap(1).rounded(6).border(1).border_color(t.border).bg(t.popover)
        .children(suggestions.map((c) => option({
          id: `skill-suggest-${tab}-${c.name}`, iconName: "play", label: c.name,
          tag: c.repo ? listTag({ kind: "repo", text: shortRepo(c.repo) }) : listTag({ kind: "installed" }),
          onClick: (cx) => this.handleAddSkill({ skill: c.name, repo: c.repo, cx }),
        })))
        .children(linkOptions)
        .children(addLink)
        .when(suggestions.length === 0 && !this.isPickingLink, (el) => el.child(div().px(8).py(4).text_size(11.5).text_color(t.dim)
          .child(typed ? "↵ adds it by this name" : NO_MORE_SKILLS)))
        .when(this.isAddSkillRefused, (el) => el.child(div().px(8).py(4).text_size(11.5).text_color(palette(t).danger).child(SKILL_NAME_RULE))),
    ] })];
  }
}
