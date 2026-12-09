// The settings' On-call section in the control kit: its state, loading, select picks and handlers.
// The rows it renders live in settings-rows.js.
import { InputState } from "gpui-base";
import { notify, pickFolder, shared } from "herdr";
import { ONCALL_TEXT_SAVED_STORE } from "./text-dialog.js";
import {
  POLL_MINUTES, CATCH_UP_HOURS, NOTIFY_SEVERITY_OPTIONS, PRIORITIES, MODELS,
  BUILT_IN_TRIAGE_SKILL, setOrg, pickProjects, pickSome, parseEnvironments, addRule,
} from "./config.js";
import { playAlertSound } from "./client.js";
import {
  loadOncallConfig, saveOncallConfig, hasTrackerToken, saveTrackerToken, removeTrackerToken, loadTrackerAccount,
  loadTrackerProjects, loadServiceStatus, startOncall, stopOncall, loadPreview, testDomain, scanRepo,
} from "../data.js";
import { loadInstalledSkills, loadRepoSkills } from "../actions.js";
import { isValidSkillName } from "../settings.js";
import { getProvider } from "./providers/catalog.js";
import { MINUTE_MS } from "../time.js";
import { SettingsRowsMethods } from "./settings-rows.js";
import { TRIAGE_SKILL_SELECT, ORG_SELECT, PROJECTS_SELECT, SETTING_SELECTS } from "./selects.js";

/** @typedef {"trackerToken" | "nudgeRules" | "neverRules" | "environments"} OncallInputId */
/** @typedef {import("./config.js").SetupStep} SetupStep */
/** @typedef {import("./selects.js").SettingSelect} SettingSelect */

/** @typedef {import("./config.js").OncallConfig} OncallConfig */
/** @typedef {import("./config.js").Org} Org */
/** @typedef {import("./config.js").Project} Project */

// While the section shows, the service's status is read this often.
const STATUS_REFRESH_MS = 5_000;
// The token and the org's projects are checked again on opening only when older than this; until
// then, and while a check runs, the last answer stays on screen so nothing jumps.
const ACCOUNT_REFRESH_MS = 10 * MINUTE_MS;

export class OncallSettings {
  /**
   * @param {{
   *   trackFocus: (params: { input: import("gpui-base").InputState | import("gpui-base").TextareaState, id: OncallInputId }) => void,
   *   isFocused: (id: OncallInputId) => boolean,
   *   openSelect: (params: { store: string, title: string, value: string | string[], options: { value: string, label: string }[], isMulti?: boolean, anchor?: import("../ui.js").Anchor | null }) => void,
   *   skillGroups: () => any[],
   * }} host
   */
  constructor(host) {
    this.host = host;
    /** @type {OncallConfig | null} */
    this.config = null;
    /** @type {{ status: "idle" | "checking" | "connected" | "missing" | "failed", user?: string | null, orgs?: Org[], message?: string }} */
    this.account = { status: "idle" };
    // When the token was last checked, and whether a check runs now.
    this.accountCheckedAt = 0;
    this.isAccountChecking = false;
    // Each org's loaded projects and when, so switching orgs back and forth shows them at once.
    /** @type {Map<string, { items: Project[], at: number }>} */
    this.projectsByOrg = new Map();
    // The orgs whose projects are loading now.
    /** @type {Set<string>} */
    this.projectsLoading = new Set();
    /** @type {{ status: "idle" | "loading" | "success" | "failed", items: Project[], message?: string }} */
    this.projects = { status: "idle", items: [] };
    /** @type {import("./client.js").ServiceStatus | null} */
    this.service = null;
    this.statusReadAt = 0;
    /** @type {{ status: "idle" | "saving" | "failed", message?: string }} */
    this.tokenSave = { status: "idle" };
    /** @type {"idle" | "starting" | "stopping"} */
    this.switching = "idle";
    // "Preview next check": what it would do, without the AI.
    /** @type {{ status: "idle" | "loading" | "success" | "failed", text?: string, lines?: string[] }} */
    this.preview = { status: "idle" };
    /** @type {{ status: "idle" | "loading" | "success" | "failed", text?: string, lines?: { mine: string, text: string }[] }} */
    this.domainTest = { status: "idle" };
    // A finished setup step opened again with Change or Edit (set up: the token being changed).
    /** @type {SetupStep | null} */
    this.openStep = null;
    this.tokenInput = InputState.new({ placeholder: "Paste the token…" });
    this.tokenInput.set_masked(true);
    this.tokenInput.on("submit", (_e, cx) => this.handleSaveToken(cx));
    host.trackFocus({ input: this.tokenInput, id: "trackerToken" });
    this.nudgeInput = InputState.new({ placeholder: "Describe when you want a nudge…" });
    this.nudgeInput.on("submit", (_e, cx) => this.handleAddRule({ cx, list: "nudgeRules", text: this.nudgeInput.value() }));
    host.trackFocus({ input: this.nudgeInput, id: "nudgeRules" });
    this.neverInput = InputState.new({ placeholder: "Describe what never deserves a nudge…" });
    this.neverInput.on("submit", (_e, cx) => this.handleAddRule({ cx, list: "neverRules", text: this.neverInput.value() }));
    host.trackFocus({ input: this.neverInput, id: "neverRules" });
    // The repo scan: CODEOWNERS and the SDK's noise rules read by code, then a short AI summary.
    /** @type {{ status: "idle" | "scanning" | "failed", message?: string }} */
    this.scan = { status: "idle" };
    // The last save from the long-text dialog this view has read.
    this.textSavedAt = shared(ONCALL_TEXT_SAVED_STORE);
    // The skills the triage skill list offers: ~/.claude/skills and the repo's own.
    /** @type {{ installed: string[], repo: string[] }} */
    this.skillChoices = { installed: [], repo: [] };
    // The select is open: its pick is read back on the next tick.
    this.isSkillSelectOpen = false;
    // The project select stays open while you tick projects: every change is read back.
    this.isProjectSelectOpen = false;
    this.isOrgSelectOpen = false;
    // The setting selects opened since the section opened: their picks are read back on each tick.
    /** @type {Set<SettingSelect>} */
    this.openSettingSelects = new Set();
    this.envInput = InputState.new({ placeholder: "production" });
    /** @type {[import("gpui-base").InputState, "environments"][]} */
    const textFields = [[this.envInput, "environments"]];
    for (const [input, id] of textFields) {
      input.on("change", (_e, cx) => cx.notify());
      // An input keeps one handler per event, and blur tracks focus: Enter saves.
      input.on("submit", (_e, cx) => this.handleSaveText({ cx, id }));
      host.trackFocus({ input, id });
    }
  }

  // Everything fresh: the saved setup, who the token is, the org's projects and the service.
  /** @param {import("gpui-kit").Context} cx */
  open(cx) {
    cx.spawn(async (cx) => {
      this.config = await loadOncallConfig();
      this.fillTextFields();
      cx.notify();
      void this.loadSkillChoices({ cx, folder: this.config.codeFolder });
      // A repo saved before the scan existed, or whose scan failed, gets one now.
      if (this.config.codeFolder && !this.config.repoProfile) void this.runScan(cx);
      await Promise.all([this.loadAccount(cx), this.loadProjects(cx), this.refreshStatus(cx)]);
    });
  }

  // The skills a triage can run: ~/.claude/skills and the code folder's own .claude.
  /** @param {{ cx: import("gpui-kit").Context, folder: string | null }} params */
  async loadSkillChoices({ cx, folder }) {
    const [installed, repo] = await Promise.all([loadInstalledSkills(), loadRepoSkills({ folder })]);
    this.skillChoices = { installed: installed ?? [], repo: repo ?? [] };
    cx.notify();
  }

  // A select's value, as it saved it in shared(store).
  /** @param {string} store @returns {unknown} */
  readSelect(store) {
    const saved = shared(store);
    return saved && typeof saved === "object" && "value" in saved ? saved.value : null;
  }

  // The project select's ticks, once they differ from the saved projects.
  /** @param {import("gpui-kit").Context} cx */
  applyProjectPick(cx) {
    if (!this.isProjectSelectOpen || !this.config) return;
    const picked = this.readSelect(PROJECTS_SELECT);
    if (!Array.isArray(picked)) return;
    const ids = picked.filter((id) => typeof id === "string");
    const savedIds = this.config.projects.map((p) => p.id);
    if ([...ids].sort().join() === [...savedIds].sort().join()) return;
    this.saveConfig({ cx, next: pickProjects({ config: this.config, ids, projects: this.projects.items }) });
  }

  // The setting selects' picks, saved once they differ from the config.
  /** @param {import("gpui-kit").Context} cx */
  applySettingPicks(cx) {
    const config = this.config;
    if (!config) return;
    for (const select of this.openSettingSelects) {
      const next = this.applySettingPick({ config, select, picked: this.readSelect(SETTING_SELECTS[select]) });
      if (next !== config && JSON.stringify(next) !== JSON.stringify(config)) {
        this.saveConfig({ cx, next });
        return;
      }
    }
  }

  // The config with one select's pick in it; the same config for a pick it does not know.
  /** @param {{ config: OncallConfig, select: SettingSelect, picked: unknown }} params @returns {OncallConfig} */
  applySettingPick({ config, select, picked }) {
    const list = Array.isArray(picked) ? picked : [];
    switch (select) {
      case "notify": {
        const severities = pickSome({ picked: list, order: NOTIFY_SEVERITY_OPTIONS });
        return severities ? { ...config, notifySeverities: severities } : config;
      }
      case "priorities": {
        const priorities = pickSome({ picked: list, order: PRIORITIES });
        return priorities ? { ...config, aiPriorities: priorities } : config;
      }
      case "model": {
        const model = MODELS.find((m) => m.id === picked)?.id;
        return model ? { ...config, model } : config;
      }
      case "poll": {
        const minutes = POLL_MINUTES.find((m) => String(m) === picked);
        return minutes ? { ...config, pollMinutes: minutes } : config;
      }
      case "catchUp": {
        const hours = CATCH_UP_HOURS.find((h) => String(h) === picked);
        return hours ? { ...config, catchUpHours: hours } : config;
      }
      default: {
        /** @type {never} */
        const unknownSelect = select;
        return unknownSelect;
      }
    }
  }

  // The org select's pick, once it differs from the saved org.
  /** @param {import("gpui-kit").Context} cx */
  applyOrgPick(cx) {
    if (!this.isOrgSelectOpen || !this.config) return;
    const picked = this.readSelect(ORG_SELECT);
    const org = (this.account.orgs ?? []).find((o) => o.slug === picked);
    if (!org || org.slug === this.config.org?.slug) return;
    this.isOrgSelectOpen = false;
    cx.spawn(async (cx) => this.pickOrg({ cx, org }));
  }

  // The triage skill select's pick, once it differs from the saved skill.
  /** @param {import("gpui-kit").Context} cx */
  applySkillPick(cx) {
    if (!this.isSkillSelectOpen || !this.config) return;
    const picked = this.readSelect(TRIAGE_SKILL_SELECT);
    if (typeof picked !== "string" || picked === this.config.triageSkill) return;
    this.isSkillSelectOpen = false;
    this.handlePickSkill({ cx, skill: picked });
  }

  /** @param {{ cx: import("gpui-kit").Context, skill: string }} params */
  handlePickSkill({ cx, skill }) {
    const config = this.config;
    if (!config || !isValidSkillName(skill)) return;
    if (skill !== config.triageSkill) this.saveConfig({ cx, next: { ...config, triageSkill: skill } });
    cx.notify();
  }

  /** @param {import("gpui-kit").Context} cx */
  async loadAccount(cx) {
    if (this.isAccountChecking || Date.now() - this.accountCheckedAt < ACCOUNT_REFRESH_MS) return;
    this.isAccountChecking = true;
    // Only the first check shows "Checking"; later ones keep the last answer on screen.
    if (this.account.status === "idle") {
      this.account = { status: "checking" };
      cx.notify();
    }
    const r = await loadTrackerAccount();
    this.isAccountChecking = false;
    this.accountCheckedAt = Date.now();
    if (r.status === "success") this.account = { status: "connected", user: r.user, orgs: r.orgs };
    else if (r.reason === "auth") this.account = { status: "missing", message: r.message };
    // A check that failed for another reason (offline) keeps a working token's settings on screen.
    else if (this.account.status !== "connected") this.account = { status: "failed", message: r.message };
    cx.notify();
  }

  /** @param {import("gpui-kit").Context} cx */
  async loadProjects(cx) {
    const org = this.config?.org?.slug ?? null;
    if (!org || !(await hasTrackerToken())) {
      this.projects = { status: "idle", items: [] };
      this.projectsByOrg.clear();
      cx.notify();
      return;
    }
    // Whatever is known for this org shows right away; a fresh list needs no reload.
    const cached = this.projectsByOrg.get(org);
    this.projects = cached ? { status: "success", items: cached.items } : { status: "loading", items: [] };
    cx.notify();
    if ((cached && Date.now() - cached.at < ACCOUNT_REFRESH_MS) || this.projectsLoading.has(org)) return;
    this.projectsLoading.add(org);
    const r = await loadTrackerProjects();
    this.projectsLoading.delete(org);
    if (r.status === "success") this.projectsByOrg.set(org, { items: r.projects, at: Date.now() });
    // Another org picked meanwhile: its own load fills the screen.
    if (this.config?.org?.slug !== org) return;
    this.projects = r.status === "success" ? { status: "success", items: r.projects } : { status: "failed", items: cached?.items ?? [], message: r.message };
    cx.notify();
  }

  /** @param {import("gpui-kit").Context} cx */
  async refreshStatus(cx) {
    this.statusReadAt = Date.now();
    this.service = await loadServiceStatus();
    cx.notify();
  }

  // Called every panel tick while the section shows.
  /** @param {import("gpui-kit").Context} cx */
  tick(cx) {
    this.applySkillPick(cx);
    this.applyOrgPick(cx);
    this.applyProjectPick(cx);
    this.applySettingPicks(cx);
    this.applyTextSave(cx);
    if (Date.now() - this.statusReadAt < STATUS_REFRESH_MS) return;
    this.statusReadAt = Date.now();
    cx.spawn(async (cx) => this.refreshStatus(cx));
  }

  // A save in the long-text dialog: read the config again.
  /** @param {import("gpui-kit").Context} cx */
  applyTextSave(cx) {
    const savedAt = shared(ONCALL_TEXT_SAVED_STORE);
    if (savedAt === this.textSavedAt) return;
    this.textSavedAt = savedAt;
    cx.spawn(async (cx) => {
      this.config = await loadOncallConfig();
      cx.notify();
    });
  }

  /** @param {{ cx: import("gpui-kit").Context, next: OncallConfig }} params */
  saveConfig({ cx, next }) {
    this.config = next;
    cx.notify();
    cx.spawn(async () => {
      const r = await saveOncallConfig(next);
      if (r.status !== "success") notify({ title: "Could not save the On-call setup", body: r.message, level: "warning" });
    });
  }

  /** @param {import("gpui-kit").Context} cx */
  handleSaveToken(cx) {
    const token = this.tokenInput.value();
    if (!token.trim() || this.tokenSave.status === "saving") return;
    this.tokenSave = { status: "saving" };
    cx.notify();
    cx.spawn(async (cx) => {
      const r = await saveTrackerToken(token);
      if (r.status === "success") {
        this.tokenSave = { status: "idle" };
        this.tokenInput.set_value("");
        this.openStep = null;
        this.account = { status: "connected", user: r.user, orgs: r.orgs };
        this.accountCheckedAt = Date.now();
        // One org: picked for you.
        if (!this.config?.org && r.orgs.length === 1 && this.config) await this.pickOrg({ cx, org: r.orgs[0] });
      } else {
        this.tokenSave = { status: "failed", message: r.message ?? `${this.tracker.name} did not accept this token` };
      }
      cx.notify();
    });
  }

  /** @param {import("gpui-kit").Context} cx */
  handleRemoveToken(cx) {
    cx.spawn(async (cx) => {
      if (this.config?.isOn) await this.switchOncall({ cx, isOn: false });
      const r = await removeTrackerToken();
      if (r.status === "success") {
        this.account = { status: "missing" };
        this.accountCheckedAt = Date.now();
        this.projects = { status: "idle", items: [] };
        this.projectsByOrg.clear();
      } else {
        notify({ title: `Could not remove the ${this.tracker.name} token`, body: r.message, level: "warning" });
      }
      cx.notify();
    });
  }

  /** @param {{ cx: import("gpui-kit").Context, org: Org }} params */
  async pickOrg({ cx, org }) {
    if (!this.config) return;
    const next = setOrg({ config: this.config, org });
    if (next === this.config) return;
    this.config = next;
    cx.notify();
    const r = await saveOncallConfig(next);
    if (r.status !== "success") notify({ title: "Could not save the On-call setup", body: r.message, level: "warning" });
    await this.loadProjects(cx);
  }

  /** @param {{ cx: import("gpui-kit").Context, isOn: boolean }} params */
  async switchOncall({ cx, isOn }) {
    if (!this.config || this.switching !== "idle") return;
    this.switching = isOn ? "starting" : "stopping";
    cx.notify();
    const r = isOn ? await startOncall(this.config) : await stopOncall(this.config);
    this.switching = "idle";
    if (r.status === "success") {
      this.config = r.config;
      notify({ title: isOn ? "You are on call" : "Off call", body: isOn ? `${this.tracker.name} is checked in the background.` : "No more checks or alerts.", level: "info" });
    } else {
      notify({ title: isOn ? "Could not start On-call" : "Could not stop On-call", body: r.message, level: "warning" });
    }
    await this.refreshStatus(cx);
  }

  // The issue tracker the setup is for: names, token help and labels (providers/catalog.js).
  get tracker() {
    return getProvider(this.config?.provider);
  }

  /** @param {import("gpui-kit").Context} cx */
  handlePreview(cx) {
    if (this.preview.status === "loading") return;
    this.preview = { status: "loading" };
    cx.spawn(async (cx) => {
      const r = await loadPreview();
      if (r.status !== "success") {
        this.preview = { status: "failed", text: r.message ?? "The preview failed" };
      } else {
        const later = Math.max(0, r.toAi.length - r.aiPerCheck);
        this.preview = {
          status: "success",
          text: `${r.issues} issues · ${r.toAi.length} for the AI${later ? ` (${r.aiPerCheck} per check)` : ""} · ${r.filtered.length} filtered · ${r.decided} already decided`,
          lines: [...r.toAi.map((w) => `AI · ${w.shortId} (${w.trigger}): ${w.title}`), ...r.filtered.map((w) => `skip · ${w.shortId}: ${w.reason}`)],
        };
      }
      cx.notify();
    });
  }
  // The system folder picker; a new repo drops the old profile and is scanned at once.
  /** @param {import("gpui-kit").Context} cx */
  handlePickRepo(cx) {
    cx.spawn(async (cx) => {
      const folder = await pickFolder({ prompt: "Use this repo" });
      if (!folder || !this.config || folder === this.config.codeFolder) return;
      /** @type {OncallConfig} */
      const next = { ...this.config, codeFolder: folder, repoProfile: null };
      this.config = next;
      cx.notify();
      const saved = await saveOncallConfig(next);
      if (saved.status !== "success") {
        notify({ title: "Could not save the On-call setup", body: saved.message, level: "warning" });
        return;
      }
      void this.loadSkillChoices({ cx, folder });
      await this.runScan(cx);
    });
  }
  // Scans the saved repo; the profile lands in the config and the summary field.
  /** @param {import("gpui-kit").Context} cx */
  async runScan(cx) {
    if (this.scan.status === "scanning") return;
    this.scan = { status: "scanning" };
    cx.notify();
    const r = await scanRepo();
    if (r.status !== "success") {
      this.scan = { status: "failed", message: r.message ?? "The scan failed" };
      cx.notify();
      return;
    }
    this.scan = { status: "idle" };
    if (this.config && this.config.codeFolder === r.profile.folder) {
      this.saveConfig({ cx, next: { ...this.config, repoProfile: r.profile } });
    }
    cx.notify();
  }
  /** @param {import("gpui-kit").Context} cx */
  handleTestDomain(cx) {
    if (this.domainTest.status === "loading") return;
    this.domainTest = { status: "loading" };
    cx.spawn(async (cx) => {
      const r = await testDomain();
      this.domainTest = r.status === "success"
        ? {
          status: "success", text: `${r.results.filter((x) => x.mine === "yes").length} of ${r.results.length} latest issues are yours · cost $${r.costUsd.toFixed(3)}`,
          lines: r.results.map((x) => ({ mine: x.mine, text: `${x.shortId}: ${x.reason}` })),
        }
        : { status: "failed", text: r.message ?? "The test failed" };
      cx.notify();
    });
  }
  /** @param {OncallConfig} config */
  handleTestNudge(config) {
    notify({ title: "HIGH · TEST-1", body: "This is how a nudge looks. Click it to open the On-call tab.", level: "warning", action: { name: "gh44-omnia.oncall" } });
    if (config.isSoundOn) void playAlertSound();
  }
  // Where a skill comes from, beside its name.
  /** @param {string} skill */
  skillSource(skill) {
    if (skill === BUILT_IN_TRIAGE_SKILL) return "default";
    if (this.skillChoices.repo.includes(skill)) return "repo";
    if (this.skillChoices.installed.includes(skill) || skill.includes(":")) return null;
    return "not installed";
  }
  /** @param {"environments"} id */
  isUnsaved(id) {
    const config = this.config;
    if (!config) return false;
    return parseEnvironments(this.envInput.value()).join(",") !== config.environments.join(",");
  }
  // The text fields show the saved values; called when the section opens.
  fillTextFields() {
    const config = this.config;
    if (!config) return;
    this.envInput.set_value(config.environments.join(", "));
  }
  /** @param {{ cx: import("gpui-kit").Context, id: "environments" }} params */
  handleSaveText({ cx, id }) {
    const config = this.config;
    if (!config) return;
    switch (id) {
      case "environments": {
        const value = parseEnvironments(this.envInput.value());
        if (value.join(",") !== config.environments.join(",")) this.saveConfig({ cx, next: { ...config, environments: value } });
        break;
      }
      default: {
        /** @type {never} */
        const unknownField = id;
        return unknownField;
      }
    }
  }
  /** @param {{ cx: import("gpui-kit").Context, list: import("./config.js").RuleList, text: string }} params */
  handleAddRule({ cx, list, text }) {
    if (!this.config || !text.trim()) return;
    const id = `${list === "nudgeRules" ? "nudge" : "never"}-${Date.now().toString(36)}`;
    this.saveConfig({ cx, next: addRule({ config: this.config, list, text, id }) });
    (list === "nudgeRules" ? this.nudgeInput : this.neverInput).set_value("");
  }
}

// The rows' methods (settings-rows.js): copied onto the prototype, so they are its own methods as
// if written in the class.
for (const name of Object.getOwnPropertyNames(SettingsRowsMethods.prototype)) {
  if (name === "constructor") continue;
  if (Object.hasOwn(OncallSettings.prototype, name)) throw new Error(`OncallSettings.${name} is defined twice`);
  Object.defineProperty(OncallSettings.prototype, name, /** @type {PropertyDescriptor} */ (Object.getOwnPropertyDescriptor(SettingsRowsMethods.prototype, name)));
}
