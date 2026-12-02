// The ⚙ Brain section: the "Watch my work" switch that starts or stops the Brain service, the model
// that judges what it finds, how often it checks, and one rule line per source.
import { div } from "gpui-kit";
import { h_flex, v_flex, InputState, Input } from "gpui-base";
import { theme, notify } from "herdr";
import { bay, controlRow, selectButton, button, holderStrip, switchMark, statusLine, fieldBox } from "../controls.js";
import { stop } from "../ui.js";
import { MODELS } from "../ai/models.js";
import { formatAgo } from "../ai/client.js";
import { CHECK_MINUTES, RULE_SOURCES, setBrainRule } from "./config.js";
import { loadBrainConfig, saveBrainConfig, loadBrainStatus, startBrain, stopBrain } from "../data.js";

/** @typedef {import("./config.js").BrainConfig} BrainConfig */
/** @typedef {import("./config.js").RuleSource} RuleSource */
/** @typedef {`brainRule-${RuleSource}`} BrainInputId */

// While the section shows, the service's status is read this often.
const STATUS_REFRESH_MS = 5_000;
const MODEL_SELECT = "hub.brain.modelSelect";
const CHECK_SELECT = "hub.brain.checkSelect";

/** @type {Record<RuleSource, { label: string, placeholder: string }>} */
const RULE_FIELDS = {
  github: { label: "GitHub", placeholder: "ignore dependabot PRs" },
  linear: { label: "Linear", placeholder: "skip tickets labeled spike" },
};

/** @param {number} minutes */
const formatMinutes = (minutes) => `${minutes} minutes`;

export class BrainSettings {
  /**
   * InputState needs a live host call, so this runs in the panel's init.
   * @param {{
   *   openSettingSelect: (params: { store: string, title: string, value: string, options: { value: string, label: string }[], anchor: import("../ui.js").Anchor | null, apply: (value: unknown) => void }) => void,
   *   trackFocus: (params: { input: import("gpui-base").InputState, id: BrainInputId }) => void,
   *   isFocused: (id: BrainInputId) => boolean,
   * }} host
   */
  constructor(host) {
    this.host = host;
    /** @type {BrainConfig | null} */
    this.config = null;
    /** @type {import("./client.js").BrainStatus | null} */
    this.status = null;
    /** @type {"idle" | "starting" | "stopping"} */
    this.switching = "idle";
    this.statusReadAt = 0;
    /** @type {Record<RuleSource, import("gpui-base").InputState>} */
    this.ruleInputs = Object.fromEntries(RULE_SOURCES.map((source) => {
      const input = InputState.new({ placeholder: RULE_FIELDS[source].placeholder });
      input.on("change", (_e, cx) => cx.notify());
      // An input keeps one handler per event, and blur tracks focus: Enter saves.
      input.on("submit", (_e, cx) => { void this.handleSaveRule({ cx, source }); });
      host.trackFocus({ input, id: `brainRule-${source}` });
      return [source, input];
    }));
  }

  /** @param {import("gpui-kit").Context} cx */
  open(cx) {
    this.statusReadAt = Date.now();
    cx.spawn(async (cx) => {
      const [config, status] = await Promise.all([loadBrainConfig(), loadBrainStatus()]);
      Object.assign(this, { config, status });
      for (const source of RULE_SOURCES) this.ruleInputs[source].set_value(config.rules[source]);
      cx.notify();
    });
  }

  // Called every panel tick while the section shows.
  /** @param {import("gpui-kit").Context} cx */
  tick(cx) {
    if (Date.now() - this.statusReadAt < STATUS_REFRESH_MS) return;
    this.statusReadAt = Date.now();
    cx.spawn(async (cx) => {
      this.status = await loadBrainStatus();
      cx.notify();
    });
  }

  /** @param {{ cx: import("gpui-kit").Context, isOn: boolean }} params */
  async switchBrain({ cx, isOn }) {
    if (!this.config || this.switching !== "idle") return;
    this.switching = isOn ? "starting" : "stopping";
    cx.notify();
    const r = isOn ? await startBrain(this.config) : await stopBrain(this.config);
    this.switching = "idle";
    if (r.status === "success") {
      this.config = r.config;
      notify({ title: isOn ? "Watching your work" : "Stopped watching your work", body: isOn ? "Your PRs and Linear issues are checked in the background." : undefined, level: "info" });
    } else {
      notify({ title: isOn ? "Could not start watching" : "Could not stop watching", body: r.message, level: "warning" });
    }
    this.status = await loadBrainStatus();
    cx.notify();
  }

  // Saved at once; the service reads the config on its next check.
  /** @param {{ next: BrainConfig, what: string }} params @returns {Promise<"success" | "error">} */
  async save({ next, what }) {
    this.config = next;
    const r = await saveBrainConfig(next);
    if (r.status !== "success") notify({ title: `Could not save the ${what}`, body: r.message, level: "warning" });
    return r.status;
  }

  /** @param {unknown} value */
  async handleModelPick(value) {
    const model = MODELS.find((m) => m.id === value)?.id;
    if (!this.config || !model || model === this.config.model) return;
    await this.save({ next: { ...this.config, model }, what: "model" });
  }

  /** @param {unknown} value */
  async handleCheckPick(value) {
    const minutes = CHECK_MINUTES.find((m) => String(m) === value);
    if (!this.config || !minutes || minutes === this.config.checkMinutes) return;
    await this.save({ next: { ...this.config, checkMinutes: minutes }, what: "check interval" });
  }

  /** @param {{ cx: import("gpui-kit").Context, source: RuleSource }} params */
  async handleSaveRule({ cx, source }) {
    if (!this.config) return;
    const next = setBrainRule({ config: this.config, source, text: this.ruleInputs[source].value() });
    this.ruleInputs[source].set_value(next.rules[source]);
    if (next.rules[source] === this.config.rules[source]) return;
    // Not saved: save already showed the error.
    const status = await this.save({ next, what: `${RULE_FIELDS[source].label} rule` });
    if (status === "success") notify({ title: next.rules[source] ? `${RULE_FIELDS[source].label} rule saved` : `${RULE_FIELDS[source].label} rule cleared`, level: "info" });
    cx.notify();
  }

  /** @returns {ReturnType<typeof bay>[]} */
  groups() {
    const config = this.config;
    if (!config) return [];
    return [
      bay({
        title: "Watch my work",
        description: "Checks your own PRs and Linear issues in the background. The Assist tab shows what to do next, and GitHub and Linear rows get the skill the model picks.",
        children: [this.watchStrip(config)],
      }),
      bay({ title: "Model", children: [this.modelRow(config), this.checkRow(config)] }),
      bay({
        title: "Rules",
        description: "One line per source, in your words. The model follows it when it judges your items.",
        children: RULE_SOURCES.map((source) => this.ruleRow(source)),
      }),
    ];
  }

  // [● Watch my work · last check 4m ago ⏻]
  /** @param {BrainConfig} config */
  watchStrip(config) {
    const t = theme();
    const isRunning = Boolean(this.status?.isRunning);
    const isBusy = this.switching !== "idle";
    const lastCheck = formatAgo(this.status?.lastCheckAt ?? null);
    /** @returns {string} */
    const getMeta = () => {
      if (!isRunning) return config.isOn ? "On, but the service is not running" : "Off. While on, your PRs and Linear issues are checked in the background, even with Herdr closed.";
      return lastCheck ? `Checking in the background · last check ${lastCheck}` : "First check running";
    };
    /** @returns {string} */
    const getTone = () => {
      if (isRunning) return this.status?.lastError ? "warning" : "ai";
      return config.isOn ? "danger" : "neutral";
    };
    const control = isBusy
      ? button({ id: "brain-switch-busy", label: this.switching === "starting" ? "Starting…" : "Stopping…", variant: "busy" })
      : switchMark({ isOn: isRunning });
    const body = v_flex().min_w(0).gap(1)
      .child(div().truncate().text_size(12.5).text_color(t.foreground).child("Watch my work"))
      .child(div().truncate().text_size(11.5).text_color(t.dim).child(getMeta()));
    const strip = holderStrip({
      id: "brain-switch", tone: getTone(), iconName: "sparkle", body, trailing: control,
      onClick: isBusy ? null : (cx) => { cx.spawn(async (cx) => this.switchBrain({ cx, isOn: !isRunning })); },
    });
    const lastError = isRunning ? this.status?.lastError ?? null : null;
    return v_flex().flex_none().gap(4).child(strip)
      .when(lastError !== null, (el) => el.child(statusLine({ id: "brain-last-error", tone: "warning", text: `Last check failed: ${lastError?.message ?? ""}` })));
  }

  /** @param {BrainConfig} config */
  modelRow(config) {
    const options = MODELS.map((m) => ({ value: m.id, label: `${m.label} · ${m.description}` }));
    return controlRow({
      id: "brain-model", label: "Model", help: "The Claude model that judges your items. Haiku is enough for most.",
      control: selectButton({
        id: "brain-model", text: MODELS.find((m) => m.id === config.model)?.label ?? config.model,
        onOpen: ({ anchor }) => this.host.openSettingSelect({
          store: MODEL_SELECT, title: "Model", value: config.model, options, anchor,
          apply: (value) => { void this.handleModelPick(value); },
        }),
      }),
    });
  }

  /** @param {BrainConfig} config */
  checkRow(config) {
    const options = CHECK_MINUTES.map((m) => ({ value: String(m), label: formatMinutes(m) }));
    return controlRow({
      id: "brain-check", label: "Check every", help: "Every 3 minutes instead while checks run on your PR or items wait for the model.",
      control: selectButton({
        id: "brain-check", text: formatMinutes(config.checkMinutes),
        onOpen: ({ anchor }) => this.host.openSettingSelect({
          store: CHECK_SELECT, title: "Check every", value: String(config.checkMinutes), options, anchor,
          apply: (value) => { void this.handleCheckPick(value); },
        }),
      }),
    });
  }

  // [GitHub  ignore dependabot PRs…  Save]
  /** @param {RuleSource} source */
  ruleRow(source) {
    const t = theme();
    const id = /** @type {const} */ (`brainRule-${source}`);
    return h_flex().flex_none().gap(8).items_center().on_mouse_down("left", stop)
      .child(div().w(52).flex_none().text_size(12.5).text_color(t.muted).child(RULE_FIELDS[source].label))
      .child(div().flex_1().min_w(0).child(fieldBox({
        id, isFocused: this.host.isFocused(id), input: Input.new(this.ruleInputs[source]).flex_1().text_size(12).text_color(t.foreground),
      })))
      .child(button({ id: `${id}-save`, label: "Save", onClick: (cx) => { void this.handleSaveRule({ cx, source }); } }));
  }
}
