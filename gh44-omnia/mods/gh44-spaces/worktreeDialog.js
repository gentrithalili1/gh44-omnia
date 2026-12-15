// Omnia's Open worktree dialog: the spaces mod opened as a dialog (props().worktreeOpen) from a
// space's menu, in place of Herdr's worktree mod. The same list (a filter, the main checkout, then
// worktrees with branch, path and age; ↵ opens one), plus an x on each worktree that removes it:
// asked once inside the dialog when work would be lost, its spaces closed first, its branch kept
// unless Delete branch is ticked. The list updates in place and the keyboard stays here.
import { div, svg } from "gpui-kit";
import { v_flex, h_flex, InputState, Input, Scrollbar } from "gpui-base";
import { run, props, closeOverlay, theme, exec, home, openOverlay } from "herdr";
import { listSpaces, listPanes, listTerminals } from "./live.js";
import {
  parseCheckouts, getShownCheckouts, getCheckoutCount, formatAge, toTilde, getSpacesInCheckout,
  getRemoveStep, getRemoveCommands, getRiskText, getChosenAfterRemove,
} from "./worktreeList.js";

const WORKTREE_DIALOG_SIZE = { width: 560, height: 480 };
const chromeIcon = (name) => `mods/workspace-chrome/${name}.svg`;
const icon = (name) => `mods/gh44-spaces/icons/${name}.svg`;
const REMOVE_TIMEOUT_MS = 600_000;
// How long closing a space may take to stop its programs, and how often that is looked at.
const STOP_WAIT_MS = 10_000;
const STOP_POLL_MS = 50;
// The filter takes the keyboard once the list has mounted.
const FOCUS_DELAY_MS = 100;
const SPINNER = ["⠋", "⠙", "⠹", "⠸", "⠼", "⠴", "⠦", "⠧", "⠇", "⠏"];
const SPINNER_MS = 90;

/** @typedef {import("./worktreeList.js").Checkout} Checkout */
/** @typedef {import("./worktreeList.js").RemoveRisk} RemoveRisk */
/** @typedef {{ status: "idle" } | { status: "checking" | "removing", path: string } | { status: "asking", path: string, risks: RemoveRisk[] }} RemoveState */

/** @param {string} space */
export const openWorktreeDialog = (space) => openOverlay({ mod: "gh44-spaces", kind: "dialog", ...WORKTREE_DIALOG_SIZE, props: { worktreeOpen: { space } } });

// Where a space is now: its first terminal's live folder, else where it was made.
const placeOf = (s, ps) => {
  const tabs = new Set((s.tabs ?? []).map((c) => c.id));
  return ps.find((p) => tabs.has(p.tab) && p.cwd)?.cwd || s.folder || null;
};

/** @param {{ cwd: string, args: string[], on: string | null, timeout?: number }} params */
const git = async ({ cwd, args, on, timeout }) => {
  const r = await exec("git", args, { cwd, on, ...(timeout === undefined ? {} : { timeout }) });
  return { isOk: r.code === 0, out: (r.stdout ?? "").trim(), err: (r.stderr ?? r.stdout ?? "").trim() };
};

const stop = (_e, cx) => cx.stop_propagation();

export class WorktreeDialog {
  /** @param {{ cx: import("gpui-kit").Context }} params */
  constructor({ cx }) {
    const space = listSpaces().find((s) => s.id === props()?.worktreeOpen?.space);
    /** @type {string | null} */
    this.on = space?.machine ?? null;
    this.userHome = this.on ? null : home();
    this.folder = space ? placeOf(space, listPanes()) : null;
    /** @type {{ main: string, name: string } | null | undefined} undefined: looking, null: not in git */
    this.repo = undefined;
    /** @type {Checkout[] | undefined} */
    this.list = undefined;
    /** @type {string | null} the branch "not merged" means, e.g. origin/main */
    this.base = null;
    this.at = 0;
    this.error = "";
    this.isOpened = false;
    this.shouldDeleteBranch = false;
    /** @type {RemoveState} */
    this.removal = { status: "idle" };
    this.input = InputState.new({ placeholder: "filter worktrees" });
    this.input.on("change", (_e, cx) => { this.at = 0; this.error = ""; cx.notify(); });
    this.input.on("submit", () => this.handleOpen(this.shown()[this.at]));
    this.isInputFocused = true;
    this.input.on("focus", (_e, cx) => { this.isInputFocused = true; cx.notify(); });
    this.input.on("blur", (_e, cx) => { this.isInputFocused = false; cx.notify(); });
    this.handle = cx.focus_handle();
    this.handle.focus(); // the root is mounted from the first frame: keep the keyboard here while loading
    cx.spawn(async (cx) => {
      try {
        if (this.on) this.userHome = await this.loadRemoteHome();
        this.folder ||= this.userHome;
        const repo = this.folder ? await this.loadRepo(this.folder) : null;
        if (repo) [this.list, this.base] = await Promise.all([this.loadCheckouts(repo.main), this.loadBase(repo.main)]);
        this.repo = repo;
      } catch (error) { this.repo = null; this.error = String(error); }
      cx.notify();
      // The filter mounts only now: a focus call made while loading lands on nothing.
      this.handle.focus();
      cx.timer.after(FOCUS_DELAY_MS, () => this.input.focus());
    });
  }

  async loadRemoteHome() {
    const r = await exec("sh", ["-c", 'printf %s "$HOME"'], { on: this.on });
    if (r.code !== 0 || !r.stdout.trim()) throw new Error("Could not find the remote home folder.");
    return r.stdout.trim().replace(/\\/g, "/");
  }

  // The repo a folder is in: its main checkout and name. null outside git.
  /** @param {string} folder */
  async loadRepo(folder) {
    const common = await git({ cwd: folder, args: ["rev-parse", "--path-format=absolute", "--git-common-dir"], on: this.on });
    if (!common.isOk) {
      if (/not a git repository/i.test(common.err)) return null;
      throw new Error(common.err || "git rev-parse failed.");
    }
    const main = common.out.endsWith("/.git") ? common.out.slice(0, -5) : common.out;
    // A bare repo hidden beside its worktrees (<project>/.bare) is named after its project.
    const parts = main.split("/");
    return { main, name: parts.at(-1) === ".bare" ? parts.at(-2) ?? main : parts.at(-1) ?? main };
  }

  /** @param {string} main */
  async loadCheckouts(main) {
    const [list, refs] = await Promise.all([
      git({ cwd: main, args: ["-c", "core.quotePath=false", "worktree", "list", "--porcelain"], on: this.on }),
      git({ cwd: main, args: ["for-each-ref", "--format=%(refname:short)%09%(committerdate:unix)", "refs/heads"], on: this.on }),
    ]);
    if (!list.isOk) throw new Error(list.err || "git worktree list failed.");
    return parseCheckouts({ listText: list.out, refsText: refs.out });
  }

  // The remote's default branch (origin/HEAD), else the main checkout's branch.
  /** @param {string} main */
  async loadBase(main) {
    const remote = await git({ cwd: main, args: ["rev-parse", "--abbrev-ref", "origin/HEAD"], on: this.on });
    if (remote.isOk && remote.out && remote.out !== "origin/HEAD") return remote.out;
    const local = await git({ cwd: main, args: ["symbolic-ref", "--short", "-q", "HEAD"], on: this.on });
    return local.isOk && local.out ? local.out : null;
  }

  shown() {
    return getShownCheckouts({ checkouts: this.list ?? [], filter: this.input.value() });
  }

  /** @param {string} path */
  spacesIn(path) {
    const ps = listPanes();
    return getSpacesInCheckout({ path, checkouts: this.list ?? [], machine: this.on, spaces: listSpaces().map((s) => ({ id: s.id, machine: s.machine ?? null, at: placeOf(s, ps) })) });
  }

  close() {
    closeOverlay(props().overlay);
  }

  // Its space if one is open there, else a new space in it.
  /** @param {Checkout | undefined} c */
  handleOpen(c) {
    if (!c || this.isOpened || this.removal.status !== "idle") return;
    this.isOpened = true;
    this.close();
    const [id] = this.spacesIn(c.path);
    if (id) run("space.select", { id });
    else run("space.new", { folder: c.path, machine: this.on ?? "" });
  }

  // The x: looks for work that would be lost, asks once when there is some, else removes.
  /** @param {{ c: Checkout, isConfirmed: boolean, cx: import("gpui-kit").Context }} params */
  handleRemove({ c, isConfirmed, cx }) {
    if (c.isMain || !this.repo || (this.removal.status !== "idle" && this.removal.status !== "asking")) return;
    this.error = "";
    this.removal = { status: "checking", path: c.path };
    cx.notify();
    cx.spawn(async (cx) => {
      try {
        const step = getRemoveStep({ ...(await this.loadRisks(c)), isConfirmed });
        if (step.status === "ask") this.removal = { status: "asking", path: c.path, risks: step.risks };
        else {
          this.removal = { status: "removing", path: c.path };
          cx.notify();
          this.error = await this.remove({ c, isForced: step.isForced, cx });
          if (this.repo) this.list = await this.loadCheckouts(this.repo.main);
          this.at = getChosenAfterRemove({ at: this.at, count: this.shown().length });
          this.removal = { status: "idle" };
        }
      } catch (error) { this.error = String(error); this.removal = { status: "idle" }; }
      cx.notify();
      this.input.focus();
    });
  }

  /** @param {Checkout} c */
  async loadRisks(c) {
    const [status, submodules] = await Promise.all([
      git({ cwd: c.path, args: ["--no-optional-locks", "-c", "core.fsmonitor=false", "status", "--porcelain"], on: this.on }),
      git({ cwd: c.path, args: ["submodule", "status"], on: this.on }),
    ]);
    if (!status.isOk) throw new Error(status.err || "git status failed.");
    // No base or no commit to check: nothing says it is merged, so it asks.
    const isMerged = Boolean(this.base && c.head)
      && (await git({ cwd: c.path, args: ["merge-base", "--is-ancestor", c.head ?? "", this.base ?? ""], on: this.on })).isOk;
    return { isDirty: status.out !== "", isMerged, hasSubmodules: submodules.isOk && submodules.out !== "" };
  }

  // Closes its spaces, waits for their programs to stop, then removes it (and its branch when
  // ticked). The error to show, "" when done.
  /** @param {{ c: Checkout, isForced: boolean, cx: import("gpui-kit").Context }} params */
  async remove({ c, isForced, cx }) {
    const ids = new Set(this.spacesIn(c.path));
    const tabs = new Set(listSpaces().filter((s) => ids.has(s.id)).flatMap((s) => (s.tabs ?? []).map((tab) => tab.id)));
    const closing = new Set(listPanes().filter((p) => p.terminal && tabs.has(p.tab)).map((p) => p.terminal));
    for (const id of ids) run("space.close", { id, confirmed: true });
    const deadline = Date.now() + STOP_WAIT_MS;
    while (closing.size && listTerminals().some((t) => t.state === "live" && closing.has(t.address))) {
      if (Date.now() >= deadline) return "Its space's terminals haven't stopped yet. Try again.";
      await cx.sleep(STOP_POLL_MS);
    }
    const main = this.repo?.main ?? c.path;
    const commands = getRemoveCommands({ path: c.path, branch: c.branch, isForced, isLocked: c.isLocked, shouldDeleteBranch: this.shouldDeleteBranch });
    const removed = await git({ cwd: main, args: commands.worktree, on: this.on, timeout: REMOVE_TIMEOUT_MS });
    if (!removed.isOk) return removed.err || "git worktree remove failed.";
    if (!commands.branch) return "";
    const deleted = await git({ cwd: main, args: commands.branch, on: this.on });
    return deleted.isOk ? "" : `Removed, but the branch stayed: ${deleted.err}`;
  }

  /** @param {import("gpui-kit").Context} cx */
  handleCancelAsk(cx) {
    this.removal = { status: "idle" };
    cx.notify();
    this.input.focus();
  }

  /** @param {import("gpui-kit").KeyEvent} e @param {import("gpui-kit").Context} cx */
  handleKey(e, cx) {
    if (e.key === "escape") {
      if (this.removal.status === "asking") this.handleCancelAsk(cx);
      else this.close();
      cx.stop_propagation();
      return;
    }
    const n = this.shown().length;
    if (e.key === "enter" && !this.isInputFocused) this.handleOpen(this.shown()[this.at]);
    else if ((e.key === "down" || e.key === "up") && n) this.at = (this.at + (e.key === "down" ? 1 : n - 1)) % n;
    else return;
    cx.stop_propagation();
    cx.notify();
  }

  /** @param {{ t: any, id: string, label: string, isPrimary?: boolean, onClick: (cx: import("gpui-kit").Context) => void }} params */
  button({ t, id, label, isPrimary = false, onClick }) {
    return div().id(id).h(24).px(10).flex().flex_none().items_center().rounded(6).text_size(12).role("button").cursor_pointer()
      .when(isPrimary, (el) => el.font_medium().bg(t.blocked).text_color(t.background).hover((s) => s.opacity(0.88)))
      .when(!isPrimary, (el) => el.text_color(t.dim).hover((s) => s.text_color(t.foreground)))
      .on_mouse_down("left", stop)
      .on_click((_e, cx) => { cx.stop_propagation(); onClick(cx); })
      .child(label);
  }

  /** @param {any} t @param {Checkout} c */
  removeButton(t, c) {
    const isBusy = this.removal.status !== "idle" && this.removal.status !== "asking";
    return div().id(`wt-remove-${c.path}`).size(22).flex_none().flex().items_center().justify_center().rounded(5)
      .role("button").accessibility_label("Remove worktree").tooltip("Remove worktree")
      .text_color(t.dim)
      .when(!isBusy, (el) => el.cursor_pointer().hover((s) => s.bg(t.hover).text_color(t.blocked)))
      .on_mouse_down("left", stop)
      .on_click((_e, cx) => { cx.stop_propagation(); this.handleRemove({ c, isConfirmed: false, cx }); })
      .child(svg(chromeIcon("x")).size(13));
  }

  /** @param {any} t @param {RemoveRisk[]} risks @param {Checkout} c */
  askRow(t, risks, c) {
    return h_flex().id("wt-ask").role("alert").gap(8).mt(4).items_center()
      .child(div().flex_1().min_w(0).text_size(11.5).text_color(t.blocked).child(`${getRiskText({ risks, base: this.base })} Remove anyway?`))
      .child(this.button({ t, id: "wt-ask-keep", label: "Keep", onClick: (cx) => this.handleCancelAsk(cx) }))
      .child(this.button({ t, id: "wt-ask-remove", label: "Remove", isPrimary: true, onClick: (cx) => this.handleRemove({ c, isConfirmed: true, cx }) }));
  }

  /** @param {any} t @param {Checkout} c @param {number} i @param {{ isOpen: boolean }} state */
  row(t, c, i, { isOpen }) {
    const isChosen = i === this.at;
    const r = this.removal;
    const isThis = r.status !== "idle" && r.path === c.path;
    const tag = (text, color) => div().flex_none().text_size(11).text_color(color).child(text);
    return v_flex().id(`wt-${i}`).flex_none().min_h(44).px(10).py(5).justify_center().rounded(7).cursor_pointer()
      .role("list_box_option").aria_selected(isChosen)
      .when(isChosen, (el) => el.bg(t.selected))
      .when(!isChosen, (el) => el.hover((s) => s.bg(t.hover)))
      .on_click(() => this.handleOpen(c))
      .child(h_flex().gap(8).items_center()
        .child(v_flex().flex_1().min_w(0)
          .child(h_flex().gap(8).items_center()
            .child(div().flex_1().min_w(0).truncate().text_color(t.foreground).child(c.branch ?? "detached"))
            .when(c.isMain, (el) => el.child(tag("main checkout", t.dim)))
            .when(c.isLocked, (el) => el.child(tag("locked", t.dim)))
            .when(isOpen, (el) => el.child(tag("open", t.accent)))
            .when(!isOpen && c.at > 0, (el) => el.child(tag(formatAge({ at: c.at, now: Date.now() }), t.dim))))
          .child(div().truncate().text_size(11.5).text_color(t.dim).child(toTilde({ path: c.path, home: this.userHome }))))
        .when(isThis && (r.status === "checking" || r.status === "removing"), (el) => el.child(h_flex().gap(6).flex_none().text_size(11).text_color(t.dim)
          .child(div().frames(SPINNER, SPINNER_MS)).child(r.status === "removing" ? "removing…" : "checking…")))
        .when(!c.isMain && !(isThis && r.status !== "asking"), (el) => el.child(this.removeButton(t, c))))
      .when(isThis && r.status === "asking", (el) => el.child(this.askRow(t, r.status === "asking" ? r.risks : [], c)));
  }

  /** @param {any} t */
  deleteBranchBox(t) {
    const isOn = this.shouldDeleteBranch;
    return h_flex().id("wt-delete-branch").gap(6).items_center().cursor_pointer().role("check_box").checked(isOn)
      .accessibility_label("Delete branch when removing")
      .text_color(isOn ? t.foreground : t.dim).hover((s) => s.text_color(t.foreground))
      .on_mouse_down("left", stop)
      .on_click((_e, cx) => { this.shouldDeleteBranch = !isOn; cx.notify(); this.input.focus(); })
      .child(svg(icon(isOn ? "checkbox-checked" : "checkbox")).size(14).flex_none())
      .child("Delete branch too");
  }

  render() {
    const t = theme();
    const r = this.repo;
    const all = this.list ?? [];
    const rows = this.shown();
    const count = r ? getCheckoutCount({ shown: rows.length, total: all.length }) : "";
    const notInGit = `${this.folder ? toTilde({ path: this.folder, home: this.userHome }) : "This folder"} is not in a git repository.`;
    return v_flex().id("worktree").role("dialog").accessibility_label("Open worktree")
      .track_focus(this.handle).on_key_down((e, cx) => this.handleKey(e, cx))
      .size_full().p(16).gap(10).bg(t.popover).text_size(13)
      .child(h_flex().gap(8).items_center()
        .child(div().flex_1().min_w(0).truncate().font_semibold().text_color(t.foreground).child(`Open worktree${r ? ` of ${r.name}` : ""}`))
        .child(div().flex_none().text_size(11).text_color(t.dim).child(count))
        .child(div().id("wt-close").size(22).flex_none().flex().items_center().justify_center().rounded(5).cursor_pointer()
          .role("button").accessibility_label("Close").tooltip("Close")
          .text_color(t.dim).hover((s) => s.bg(t.hover).text_color(t.foreground))
          .on_mouse_down("left", stop).on_click(() => this.close())
          .child(svg(icon("x")).size(14))))
      .when(r === undefined, (el) => el.child(div().text_color(t.muted).child("…")))
      .when(r === null && !this.error, (el) => el.child(div().text_color(t.muted).child(notInGit)))
      .when(Boolean(this.error), (el) => el.child(div().role("alert").text_color(t.blocked).child(this.error)))
      .when(Boolean(r), (el) => el
        .child(Input.new(this.input).h(32).px(10).items_center().rounded(6).border(1).border_color(this.isInputFocused ? t.accent : t.input).bg(t.background).text_color(t.foreground))
        .child(div().relative().flex_1().min_h(0)
          .child(v_flex().id("wt-list").role("list_box").size_full().overflow_y_scroll()
            .children(rows.map((c, i) => this.row(t, c, i, { isOpen: this.spacesIn(c.path).length > 0 })))
            .when(rows.length === 0, (el) => el.child(div().p(10).text_color(t.dim).child("No matching worktrees."))))
          .child(Scrollbar.vertical("wt-list").absolute().inset_0())))
      .child(h_flex().gap(8).items_center().text_size(11).text_color(t.dim)
        .when(Boolean(r), (el) => el.child(this.deleteBranchBox(t)))
        .child(div().flex_1())
        .child("↑↓ choose · ↵ open · esc close"));
  }
}
