// The gh44 setup: gh44-brain's skills on the GitHub and Linear tabs, and the gh44-theme themes.
// Gh44Setup holds what is installed and runs the installs, for the General settings' cards and for
// the gh44 dialog (the Omnia mod opened as a dialog, props().dialog === GH44_DIALOG).
import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { theme, notify, openOverlay } from "herdr";
import { palette } from "./ui.js";
import { button, controlRow, statusLine, statusMark, factRow, dialogHeader, dialogSection, DIALOG_WIDTH, DIALOG_FOOTER_HEIGHT } from "./controls.js";
import { loadInstalledSkills, loadHasGh44Theme, installGh44Brain, installGh44Theme, INSTALL_ERRORS } from "./actions.js";
import { getGh44Setup, isUsingGh44Setup, countInstalledSkills, shortSkill, isLinkEntry, ASK_ACTION, CONTINUE_ACTION } from "./settings.js";

export const GH44_DIALOG = "gh44";
// No footer: the header's × closes it.
const DIALOG_SIZE = { width: DIALOG_WIDTH, height: 380 - DIALOG_FOOTER_HEIGHT };
/** @typedef {"brain" | "theme"} Gh44Repo */
/** @type {Record<Gh44Repo, { name: string, install: () => Promise<import("./actions.js").InstallOutcome> }>} */
const REPOS = {
  brain: { name: "gh44-brain", install: installGh44Brain },
  theme: { name: "gh44-theme", install: installGh44Theme },
};
/** @type {{ tab: "github" | "linear", label: string }[]} */
const BRAIN_TABS = [{ tab: "github", label: "GitHub" }, { tab: "linear", label: "Linear" }];

export const openGh44Dialog = () => openOverlay({ mod: "gh44-omnia", kind: "dialog", ...DIALOG_SIZE, props: { dialog: GH44_DIALOG } });

// gh44-brain's next step: install it, use it on both tabs, or done.
/** @typedef {{ status: "loading" } | { status: "installing" } | { status: "install", installed: number, total: number } | { status: "use" } | { status: "inUse" }} BrainState */
/** @typedef {"loading" | "installing" | "install" | "installed"} ThemeState */

// "GitHub: code-review · address-review · resolve-conflicts": the skills gh44-brain sets up on a
// tab (no built-in action or link entry).
/** @param {"github" | "linear"} tab */
const getBrainLine = (tab) => getGh44Setup()[tab].list.map((e) => e.name)
  .filter((name) => name !== ASK_ACTION && name !== CONTINUE_ACTION && !isLinkEntry(name)).map(shortSkill).join(" · ");

export class Gh44Setup {
  /**
   * @param {{
   *   getSettings: () => import("./settings.js").Settings,
   *   patchSettings: (patch: Record<string, unknown>) => void,
   * }} params
   */
  constructor({ getSettings, patchSettings }) {
    this.getSettings = getSettings;
    this.patchSettings = patchSettings;
    /** @type {string[] | null} */
    this.installedSkills = null;
    /** @type {boolean | null} */
    this.hasTheme = null;
    /** @type {Set<Gh44Repo>} */
    this.installing = new Set();
  }

  /** @param {import("gpui-kit").Context} cx */
  load(cx) {
    cx.spawn(async (cx) => {
      this.installedSkills = (await loadInstalledSkills()) ?? this.installedSkills;
      this.hasTheme = (await loadHasGh44Theme()) ?? this.hasTheme;
      cx.notify();
    });
  }

  /** @param {{ cx: import("gpui-kit").Context, repo: Gh44Repo }} params */
  handleInstall({ cx, repo }) {
    if (this.installing.has(repo)) return;
    this.installing.add(repo);
    cx.notify();
    const { name, install } = REPOS[repo];
    cx.spawn(async (cx) => {
      const r = await install();
      this.installing.delete(repo);
      if (r.status === "success") {
        notify({ title: `${name} installed`, level: "info" });
        this.load(cx);
      } else {
        notify({ title: `Could not install ${name}`, body: r.message || INSTALL_ERRORS[r.reason], level: "warning" });
      }
      cx.notify();
    });
  }

  handleUseSkills() {
    this.patchSettings({ skills: getGh44Setup() });
    notify({ title: "gh44 skills in use on both tabs", level: "info" });
  }

  /** @returns {BrainState} */
  getBrainState() {
    if (this.installing.has("brain")) return { status: "installing" };
    if (!this.installedSkills) return { status: "loading" };
    const count = countInstalledSkills({ skills: getGh44Setup(), installedSkills: this.installedSkills });
    if (count.installed < count.total) return { status: "install", ...count };
    return isUsingGh44Setup({ skills: this.getSettings().skills }) ? { status: "inUse" } : { status: "use" };
  }

  /** @returns {ThemeState} */
  getThemeState() {
    if (this.installing.has("theme")) return "installing";
    if (this.hasTheme === null) return "loading";
    return this.hasTheme ? "installed" : "install";
  }

  // "4 of 7 installed"; null until the skills are listed.
  getBrainCount() {
    if (!this.installedSkills) return null;
    return countInstalledSkills({ skills: getGh44Setup(), installedSkills: this.installedSkills });
  }

  // gh44-brain's button: Install, Use on both tabs, or a quiet In use (a green dot).
  /** @param {string} id */
  brainButton(id) {
    const state = this.getBrainState();
    switch (state.status) {
      case "loading": return button({ id, label: "Checking…", variant: "busy" });
      case "installing": return button({ id, label: "Installing…", variant: "busy" });
      case "install": return button({ id, label: "Install", variant: "primary", onClick: (cx) => this.handleInstall({ cx, repo: "brain" }) });
      case "use": return button({ id, label: "Use on both tabs", variant: "primary", onClick: () => this.handleUseSkills() });
      case "inUse": return doneText("In use");
      default: {
        /** @type {never} */
        const unknownState = state;
        return unknownState;
      }
    }
  }

  /** @param {string} id */
  themeButton(id) {
    const state = this.getThemeState();
    switch (state) {
      case "loading": return button({ id, label: "Checking…", variant: "busy" });
      case "installing": return button({ id, label: "Installing…", variant: "busy" });
      case "install": return button({ id, label: "Install", variant: "primary", onClick: (cx) => this.handleInstall({ cx, repo: "theme" }) });
      case "installed": return doneText("Installed");
      default: {
        /** @type {never} */
        const unknownState = state;
        return unknownState;
      }
    }
  }

  // The General settings' rows: name, what it sets up and how much of it is installed, and its
  // button; once done, a status line in the connected tone.
  cards() {
    const t = theme();
    const count = this.getBrainCount();
    const isMissing = count !== null && count.installed < count.total;
    const brainHelp = v_flex().gap(1).text_size(11.5).text_color(t.dim)
      .children(BRAIN_TABS.map(({ tab, label }) => div().child(`${label}: ${getBrainLine(tab)}`)))
      .when(count !== null, (el) => el.child(div().when(isMissing, (line) => line.text_color(palette(t).warning))
        .child(`${count?.installed} of ${count?.total} installed${isMissing ? " · rows skip missing skills and show \"open\"" : ""}`)));
    const themeHelp = "gh44-dark and gh44-light. Pick one in Herdr's settings.";
    return [
      this.getBrainState().status === "inUse"
        ? statusLine({ id: "gh44-card-brain", tone: "connected", text: `${REPOS.brain.name} · In use`, help: brainHelp })
        : controlRow({ id: "gh44-card-brain", label: REPOS.brain.name, help: brainHelp, control: this.brainButton("gh44-brain-button") }),
      this.getThemeState() === "installed"
        ? statusLine({ id: "gh44-card-theme", tone: "connected", text: `${REPOS.theme.name} · Installed`, help: themeHelp })
        : controlRow({ id: "gh44-card-theme", label: REPOS.theme.name, help: themeHelp, control: this.themeButton("gh44-theme-button") }),
    ];
  }
}

// A step that is done: a green dot and what it is.
/** @param {string} text */
const doneText = (text) => {
  const t = theme();
  return h_flex().flex_none().gap(6).items_center().text_size(12).text_color(t.muted).child(statusMark({ tone: "connected" })).child(text);
};

export class Gh44Dialog {
  /**
   * @param {{
   *   cx: import("gpui-kit").Context,
   *   getSettings: () => import("./settings.js").Settings,
   *   patchSettings: (patch: Record<string, unknown>) => void,
   * }} params
   */
  constructor({ cx, getSettings, patchSettings }) {
    this.setup = new Gh44Setup({ getSettings, patchSettings });
    this.setup.load(cx);
  }

  render() {
    const t = theme();
    const count = this.setup.getBrainCount();
    const isComplete = this.setup.getBrainState().status === "inUse" && this.setup.getThemeState() === "installed";
    const brainText = count ? `${count.installed} of ${count.total} skills` : "Checking…";
    return v_flex().id("gh44-dialog").size_full().min_h(0).rounded(8).overflow_hidden().bg(t.popover).text_color(t.foreground)
      .child(dialogHeader({
        tone: isComplete ? "success" : "warning", iconName: isComplete ? "check" : "alert",
        title: "gh44 setup", subtitle: "Skills and theme from gh44-brain and gh44-theme. Optional: the panel works with your own.",
      }))
      .child(v_flex().id("gh44-dialog-body").flex_1().min_h(0).overflow_y_scrollbar()
        .child(dialogSection({
          id: "gh44",
          children: [
            factRow({ id: "gh44-fact-brain", label: REPOS.brain.name, value: h_flex().flex_1().gap(8).items_center()
              .child(div().flex_1().text_color(count && count.installed < count.total ? palette(t).warning : t.foreground).child(brainText))
              .child(this.setup.brainButton("gh44-dialog-brain")) }),
            factRow({ id: "gh44-fact-tabs", label: "Use on tabs", value: div().text_color(t.muted).child(BRAIN_TABS.map((b) => b.label).join(" and ")) }),
            factRow({ id: "gh44-fact-theme", label: REPOS.theme.name, value: h_flex().flex_1().gap(8).items_center()
              .child(div().flex_1().text_color(t.muted).child("gh44-dark and gh44-light"))
              .child(this.setup.themeButton("gh44-dialog-theme")) }),
          ],
        })));
  }
}
