// The Updates bay in the General settings, and the daily release check behind it. A gallery install
// updates itself from GitHub releases; a checkout linked by install.sh updates with git pull.
import { notify, shared, setShared } from "herdr";
import { bay, controlRow, button } from "./controls.js";
import { loadIsLinked } from "./actions.js";
import { OMNIA_VERSION } from "./version.js";
import { isCheckDue, getUpdateState, shouldToastUpdate, isFreshlyUpdated } from "./update.js";
import { loadLatestVersion, applyUpdate } from "./updater.js";
import { toMessage } from "./guards.js";

// A started swap that never reloads this mod frees the button after this.
const SWAP_SETTLE_MS = 60_000;
// { checkedAt, latest, toastedVersion, lastRunVersion }, kept across restarts.
const UPDATE_STORE = "gh44-omnia.update";
const UPDATE_ERRORS = {
  download: "Could not download the release. Check your network and GitHub access.",
  mismatch: "The release's version does not match its tag. Try again after the next release.",
  start: "Could not start the update. Your install is unchanged.",
};

/** @typedef {{ checkedAt: number | null, latest: string | null, toastedVersion: string | null, lastRunVersion: string | null }} UpdateRecord */

/** @returns {UpdateRecord} */
const readRecord = () => ({ checkedAt: null, latest: null, toastedVersion: null, lastRunVersion: null, ...(shared(UPDATE_STORE) ?? {}) });

/** @param {Partial<UpdateRecord>} patch */
const patchRecord = (patch) => setShared(UPDATE_STORE, { ...readRecord(), ...patch });

// Started once per Herdr run, however often the panel is drawn; every copy of the panel shares it.
let hasStarted = false;
// Linked from a gh44-omnia checkout by install.sh. A gallery copy has no uninstall.sh either.
// null: not checked yet, or the check failed. Unknown is never self-updated: a swap would replace a linked checkout with a copy.
/** @type {boolean | null} */
let isModLinked = null;

export class OmniaUpdate {
  constructor() {
    /** @type {{ status: "idle" | "checking" | "updating" }} */
    this.run = { status: "idle" };
  }

  get isLinked() {
    return isModLinked === true;
  }

  // Whether the self-update stays off: linked, or not known.
  get isUpdateOff() {
    return isModLinked !== false;
  }

  // On the first draw: says so after an update, then checks for a release once a day.
  /** @param {import("gpui-kit").Context} cx */
  start(cx) {
    if (hasStarted) return;
    hasStarted = true;
    const { lastRunVersion } = readRecord();
    if (isFreshlyUpdated({ lastRunVersion, current: OMNIA_VERSION })) {
      notify({ title: `Omnia updated to v${OMNIA_VERSION}`, body: "Release notes are on GitHub.", level: "info" });
    }
    if (lastRunVersion !== OMNIA_VERSION) patchRecord({ lastRunVersion: OMNIA_VERSION });
    cx.spawn(async (cx) => {
      isModLinked = await loadIsLinked();
      if (!this.isUpdateOff && isCheckDue({ checkedAt: readRecord().checkedAt, now: Date.now() })) await this.check(cx);
      cx.notify();
    });
  }

  /** @param {import("gpui-kit").Context} cx */
  async check(cx) {
    this.run = { status: "checking" };
    cx.notify();
    const latest = await loadLatestVersion();
    this.run = { status: "idle" };
    // Offline keeps the last known release and tries again on the next start.
    if (latest === null) {
      cx.notify();
      return;
    }
    patchRecord({ checkedAt: Date.now(), latest });
    const state = getUpdateState({ current: OMNIA_VERSION, latest, isLinked: this.isUpdateOff });
    if (shouldToastUpdate({ state, toastedVersion: readRecord().toastedVersion }) && state.status === "available") {
      notify({ title: `Omnia v${state.latest} is out`, body: "Update it in the Omnia panel's ⚙ settings › General.", level: "info", action: { name: "gh44-omnia.settings-general" } });
      patchRecord({ toastedVersion: state.latest });
    }
    cx.notify();
  }

  /** @param {{ cx: import("gpui-kit").Context, version: string }} params */
  handleUpdate({ cx, version }) {
    if (this.run.status !== "idle") return;
    this.run = { status: "updating" };
    cx.notify();
    cx.spawn(async (cx) => {
      /** @type {import("./updater.js").UpdateOutcome} */
      const r = await applyUpdate({ version }).catch((error) => ({ status: /** @type {const} */ ("failed"), reason: /** @type {const} */ ("start"), message: toMessage(error) }));
      if (r.status === "started" && r.count > 0) {
        // Once the swap reaches this mod, Herdr reloads it and the new version says so on its first start.
        // Until then the button stays busy, so a second click can't race the running swap.
        cx.timer.after(SWAP_SETTLE_MS, (cx) => {
          this.run = { status: "idle" };
          cx.notify();
        });
        return;
      }
      this.run = { status: "idle" };
      if (r.status === "started") notify({ title: "Nothing to update", body: "No gh44-omnia mods were found to replace.", level: "warning" });
      if (r.status === "failed") notify({ title: "Could not update Omnia", body: r.message || UPDATE_ERRORS[r.reason], level: "warning" });
      cx.notify();
    });
  }

  /** @param {import("gpui-kit").Context} cx */
  handleCheck(cx) {
    if (this.run.status !== "idle") return;
    cx.spawn(async (cx) => this.check(cx));
  }

  bay() {
    const state = getUpdateState({ current: OMNIA_VERSION, latest: readRecord().latest, isLinked: this.isUpdateOff });
    return bay({
      title: "Updates",
      children: [controlRow({ id: "omnia-version", label: `Omnia v${OMNIA_VERSION}`, help: this.help(state), control: this.control(state) })],
    });
  }

  /** @param {import("./update.js").UpdateState} state @returns {string} */
  help(state) {
    switch (state.status) {
      case "linked": return this.isLinked
        ? "Linked from your gh44-omnia checkout: update it with git pull."
        : "Could not tell how Omnia is installed, so it does not update itself. Restart Herdr to check again.";
      case "unknown": return "No release found yet.";
      case "upToDate": return "Up to date. Checked once a day.";
      case "available": return `v${state.latest} is out. Your layout, keys and settings stay as they are.`;
      default: {
        /** @type {never} */
        const unknownState = state;
        return unknownState;
      }
    }
  }

  /** @param {import("./update.js").UpdateState} state */
  control(state) {
    if (state.status === "linked") return null;
    if (this.run.status === "updating") return button({ id: "omnia-update", label: "Updating…", variant: "busy" });
    if (this.run.status === "checking") return button({ id: "omnia-update", label: "Checking…", variant: "busy" });
    if (state.status === "available") {
      return button({ id: "omnia-update", label: `Update to v${state.latest}`, variant: "primary", onClick: (cx) => this.handleUpdate({ cx, version: state.latest }) });
    }
    return button({ id: "omnia-update", label: "Check now", onClick: (cx) => this.handleCheck(cx) });
  }
}
