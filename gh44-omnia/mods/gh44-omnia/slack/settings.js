// The settings' Slack section: the user token the Brain watcher reads Slack with, who it is, and the
// channels it watches besides mentions and DMs (saved in the Brain config).
import { div } from "gpui-kit";
import { h_flex, InputState, Input } from "gpui-base";
import { theme, notify } from "herdr";
import { palette, stop } from "../ui.js";
import { bay, controlRow, selectButton, getPickedText, button, statusLine, fieldBox, linkLine } from "../controls.js";
import { loadBrainConfig, loadSlackAccount, saveSlackToken, removeSlackToken, loadSlackChannels, saveSlackChannels } from "../data.js";

/** @typedef {"slackToken"} SlackInputId */
/** @typedef {import("../brain/config.js").SlackChannel} SlackChannel */

const CHANNELS_SELECT = "hub.slack.channelsSelect";
const SLACK_APPS_URL = "https://api.slack.com/apps";
const SLACK_SCOPES = ["search:read", "channels:history", "channels:read", "groups:history", "groups:read", "im:history", "im:read", "users:read"];

export class SlackSettings {
  /**
   * @param {{
   *   trackFocus: (params: { input: import("gpui-base").InputState, id: SlackInputId }) => void,
   *   isFocused: (id: SlackInputId) => boolean,
   *   openSettingSelect: (params: { store: string, title: string, value: string[], options: { value: string, label: string }[], isMulti: boolean, anchor: import("../ui.js").Anchor | null, apply: (value: unknown) => void }) => void,
   *   onTokenChange: () => void,
   * }} host
   */
  constructor(host) {
    this.host = host;
    /** @type {{ status: "idle" | "checking" | "connected" | "missing" | "failed", user?: string, team?: string, message?: string }} */
    this.account = { status: "idle" };
    /** @type {{ status: "idle" | "saving" | "failed", message?: string }} */
    this.tokenSave = { status: "idle" };
    /** @type {{ status: "idle" | "loading" | "success" | "failed", items: SlackChannel[], message?: string }} */
    this.channels = { status: "idle", items: [] };
    /** @type {SlackChannel[]} */
    this.watched = [];
    this.tokenInput = InputState.new({ placeholder: "xoxp-…" });
    this.tokenInput.set_masked(true);
    this.tokenInput.on("submit", (_e, cx) => this.handleSaveToken(cx));
    host.trackFocus({ input: this.tokenInput, id: "slackToken" });
  }

  // Who the token is and the channels to pick from, read again each time the section opens.
  /** @param {import("gpui-kit").Context} cx */
  open(cx) {
    if (this.account.status === "checking") return;
    this.account = { status: "checking" };
    cx.spawn(async (cx) => {
      const [r, config] = await Promise.all([loadSlackAccount(), loadBrainConfig()]);
      this.watched = config.slackChannels;
      this.account = toAccount(r);
      cx.notify();
      if (this.account.status === "connected") await this.loadChannels(cx);
    });
  }

  /** @param {import("gpui-kit").Context} cx */
  async loadChannels(cx) {
    this.channels = { ...this.channels, status: "loading" };
    cx.notify();
    const r = await loadSlackChannels();
    this.channels = r.status === "success" ? { status: "success", items: r.channels } : { status: "failed", items: this.channels.items, message: r.message };
    cx.notify();
  }

  /** @param {import("gpui-kit").Context} cx */
  handleSaveToken(cx) {
    const token = this.tokenInput.value();
    if (!token.trim() || this.tokenSave.status === "saving") return;
    this.tokenSave = { status: "saving" };
    cx.notify();
    cx.spawn(async (cx) => {
      const r = await saveSlackToken(token);
      if (r.status === "success") {
        this.tokenSave = { status: "idle" };
        this.tokenInput.set_value("");
        this.account = { status: "connected", user: r.user, team: r.team };
        this.host.onTokenChange();
        await this.loadChannels(cx);
      } else {
        this.tokenSave = { status: "failed", message: r.message ?? "Slack did not accept this token" };
      }
      cx.notify();
    });
  }

  /** @param {import("gpui-kit").Context} cx */
  handleRemoveToken(cx) {
    cx.spawn(async (cx) => {
      const r = await removeSlackToken();
      if (r.status === "success") {
        this.account = { status: "missing" };
        this.channels = { status: "idle", items: [] };
        this.host.onTokenChange();
      } else {
        notify({ title: "Could not remove the Slack token", body: r.message, level: "warning" });
      }
      cx.notify();
    });
  }

  /** @param {unknown} value */
  async handleChannelsPick(value) {
    const ids = Array.isArray(value) ? value.filter((v) => typeof v === "string") : [];
    const known = [...this.channels.items, ...this.watched];
    const picked = ids.flatMap((id) => known.find((c) => c.id === id) ?? []).filter((c, i, all) => all.findIndex((o) => o.id === c.id) === i);
    if (picked.map((c) => c.id).join() === this.watched.map((c) => c.id).join()) return;
    this.watched = picked;
    const r = await saveSlackChannels(picked);
    if (r.status !== "success") notify({ title: "Could not save the Slack channels", body: r.message, level: "warning" });
  }

  /** @returns {ReturnType<typeof bay>[]} */
  groups() {
    return [
      bay({
        title: "User token",
        description: `A Slack user token (xoxp-) with ${SLACK_SCOPES.join(", ")}. It stays on this machine, readable only by you. Messages the watcher keeps go to the model you picked in ⚙ General › AI.`,
        children: this.accountRows(),
      }),
      ...(this.account.status === "connected" ? [bay({
        title: "Channels", description: "Besides your mentions and DMs, the watcher reads these channels and keeps what links to your PRs and Linear issues.",
        children: [this.channelsRow()],
      })] : []),
    ];
  }

  accountRows() {
    const t = theme();
    const account = this.account;
    switch (account.status) {
      case "idle":
      case "checking": return [statusLine({ id: "slack-token-checking", tone: "checking", text: "Checking the Slack token…" })];
      case "connected": return [statusLine({
        id: "slack-token-connected", tone: "connected", text: `Connected as ${account.user ?? "you"} in ${account.team ?? "Slack"}`,
        action: button({ id: "slack-token-remove", label: "Remove", onClick: (cx) => this.handleRemoveToken(cx) }),
      })];
      case "missing": return [
        ...(account.message ? [statusLine({ id: "slack-token-rejected", tone: "rejected", text: "Token rejected by Slack", help: "Paste a new one." })] : []),
        ...this.tokenField(),
      ];
      case "failed": return [
        div().text_size(11.5).text_color(palette(t).warning).child(`Could not check the token: ${account.message ?? "unknown error"}`),
        ...this.tokenField(),
      ];
      default: {
        /** @type {never} */
        const unknownStatus = account.status;
        return unknownStatus;
      }
    }
  }

  // [xoxp-•••• ] [Save], Slack's answer when it turns a token down, and where to make one.
  tokenField() {
    const t = theme();
    const isSaving = this.tokenSave.status === "saving";
    return [
      h_flex().flex_none().gap(6).items_center().on_mouse_down("left", stop)
        .child(div().flex_1().min_w(0).child(fieldBox({
          id: "slack-token", isFocused: this.host.isFocused("slackToken"), input: Input.new(this.tokenInput).flex_1().text_size(12).text_color(t.foreground),
        })))
        .child(button({ id: "slack-token-save", label: isSaving ? "Checking…" : "Save", variant: isSaving ? "busy" : "primary", onClick: (cx) => this.handleSaveToken(cx) })),
      ...(this.tokenSave.status === "failed" ? [div().text_size(11.5).text_color(palette(t).danger).child(this.tokenSave.message ?? "")] : []),
      linkLine({ id: "slack-token-link", label: "Make a Slack app with these user scopes ↗", url: SLACK_APPS_URL }),
    ];
  }

  // [deploys +3 ▾]: the panel's multiselect with search, over the channels you are in.
  channelsRow() {
    if (this.channels.status === "loading" && this.channels.items.length === 0) return statusLine({ id: "slack-channels", tone: "checking", text: "Loading channels…" });
    if (this.channels.status === "failed" && this.channels.items.length === 0) {
      return statusLine({ id: "slack-channels", tone: "warning", text: `Could not load channels: ${this.channels.message ?? "unknown error"}` });
    }
    const options = [...this.watched, ...this.channels.items.filter((c) => !this.watched.some((w) => w.id === c.id))]
      .map((c) => ({ value: c.id, label: `#${c.name}` }));
    const picked = getPickedText(this.watched.map((c) => `#${c.name}`));
    return controlRow({
      id: "slack-channels", label: "Watched channels", help: `${this.watched.length} of ${this.channels.items.length} you are in.`,
      control: selectButton({
        id: "slack-channels", ...picked,
        onOpen: ({ anchor }) => this.host.openSettingSelect({
          store: CHANNELS_SELECT, title: "Watched channels", value: this.watched.map((c) => c.id), options, isMulti: true, anchor,
          apply: (value) => { void this.handleChannelsPick(value); },
        }),
      }),
    });
  }
}

/** @param {{ status: string, user?: string, team?: string, reason?: string, message?: string }} r @returns {SlackSettings["account"]} */
function toAccount(r) {
  if (r.status === "success") return { status: "connected", user: r.user, team: r.team };
  return r.reason === "auth" ? { status: "missing", message: r.message } : { status: "failed", message: r.message };
}
