// The settings' AI bay, in General: the "Watch my work" switch that starts or stops the Brain
// watcher, and the model that judges what it finds.
import { div } from "gpui-kit";
import { v_flex } from "gpui-base";
import { theme, notify } from "herdr";
import { bay, controlRow, selectButton, button, holderStrip, switchMark, statusLine } from "../controls.js";
import { MODELS } from "../ai/models.js";
import { loadBrainConfig, saveBrainConfig, loadBrainStatus, startBrain, stopBrain } from "../data.js";

/** @typedef {import("./config.js").BrainConfig} BrainConfig */

// While the section shows, the watcher's status is read this often.
const STATUS_REFRESH_MS = 5_000;
const MODEL_SELECT = "hub.brain.modelSelect";
const MINUTE_MS = 60_000;
const HOUR_MS = 3_600_000;

// "just now", "4m ago", "2h ago".
/** @param {string | null} iso */
const formatAgo = (iso) => {
  const ms = Date.now() - Date.parse(iso ?? "");
  if (!Number.isFinite(ms)) return null;
  if (ms < MINUTE_MS) return "just now";
  return ms < HOUR_MS ? `${Math.round(ms / MINUTE_MS)}m ago` : `${Math.round(ms / HOUR_MS)}h ago`;
};

export class BrainSettings {
  /**
   * @param {{
   *   openSettingSelect: (params: { store: string, title: string, value: string, options: { value: string, label: string }[], anchor: import("../ui.js").Anchor | null, apply: (value: unknown) => void }) => void,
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
  }

  /** @param {import("gpui-kit").Context} cx */
  open(cx) {
    this.statusReadAt = Date.now();
    cx.spawn(async (cx) => {
      const [config, status] = await Promise.all([loadBrainConfig(), loadBrainStatus()]);
      Object.assign(this, { config, status });
      cx.notify();
    });
  }

  // Called every panel tick while General shows.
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

  /** @param {unknown} value */
  async handleModelPick(value) {
    const model = MODELS.find((m) => m.id === value)?.id;
    if (!this.config || !model || model === this.config.model) return;
    this.config = { ...this.config, model };
    const r = await saveBrainConfig(this.config);
    if (r.status !== "success") notify({ title: "Could not save the model", body: r.message, level: "warning" });
  }

  /** @returns {ReturnType<typeof bay>[]} */
  groups() {
    const config = this.config;
    if (!config) return [];
    return [bay({
      title: "AI",
      description: "Watches your GitHub PRs and Linear issues in the background, tells you on Home what needs you and picks the skill for your rows.",
      children: [this.watchStrip(config), this.modelRow(config)],
    })];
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
      if (!isRunning) return config.isOn ? "On, but the watcher is not running" : "Off. While on, your PRs and Linear issues are checked in the background, even with Herdr closed.";
      return lastCheck ? `Checking in the background · last check ${lastCheck}` : "First check running";
    };
    const tone = isRunning ? (this.status?.lastError ? "warning" : "ai") : config.isOn ? "danger" : "neutral";
    const control = isBusy
      ? button({ id: "brain-switch-busy", label: this.switching === "starting" ? "Starting…" : "Stopping…", variant: "busy" })
      : switchMark({ isOn: isRunning });
    const body = v_flex().min_w(0).gap(1)
      .child(div().truncate().text_size(12.5).text_color(t.foreground).child("Watch my work"))
      .child(div().truncate().text_size(11.5).text_color(t.dim).child(getMeta()));
    const strip = holderStrip({
      id: "brain-switch", tone, iconName: "sparkle", body, trailing: control,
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
      id: "brain-model", label: "Model", help: "The Claude model that decides what needs you. Haiku is enough for most.",
      control: selectButton({
        id: "brain-model", text: MODELS.find((m) => m.id === config.model)?.label ?? config.model,
        onOpen: ({ anchor }) => this.host.openSettingSelect({
          store: MODEL_SELECT, title: "Model", value: config.model, options, anchor,
          apply: (value) => { void this.handleModelPick(value); },
        }),
      }),
    });
  }
}
