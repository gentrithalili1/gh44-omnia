// Omnia spaces: Herdr's spaces list (copied from its `spaces` mod, then changed) in the gh44 look.
// A header per machine (click folds it; its pen names it); a space row is its
// color tile, its name, how far behind its branch is and a ! when
// an agent needs you. Worktrees sit under their checkout. Click to
// switch; its pen or right-click › Rename for the name and color box; its x on hover closes it;
// drag to reorder within a machine: a checkout among checkouts (its worktrees go with it), a
// worktree among its checkout's worktrees.
// One mod, six copies: the list, the name and color box (props().edit), the machine name box
// (props().machineEdit), the space menu (props().spaceMenu), the machine menu (props().machineMenu),
// the header +'s machine pick (props().newSpaceMenu) and the Open worktree dialog (props().worktreeOpen, worktreeDialog.js).
// The boxes are in spaceEdit.js, the menus in spaceMenus.js and the machine header in machineHeader.js,
// each mixed into this view's prototype.

import { View, div, svg, image } from "gpui-kit";
import { v_flex, h_flex, ScrollHandle } from "gpui-base";
import { getCrewState, getSpaceStates } from "./crew.js";
import { crewIcon, familyIcon } from "./crewIcon.js";
import { SHARED_KEYS } from "./stores.js";
import { run, props, exec, hc, theme, settings, shared, setShared, watchFolder, window, layout, keys } from "herdr";
import { listSpaces, listMachines, listPanes, listAgents, isDemo, getWorld } from "./live.js";
import { getDemoGit } from "./demoWorld.js";
import { getSpaceDrop, getSpaceRelease, isPastDragThreshold, getWorktreeParents, getGoneRepo, getMissingMains } from "./spaceOrder.js";
import { getSpaceSummaries } from "./spaceSummary.js";
import { HUES, getNewSpaceColor, getHueFill } from "./spaceColors.js";
import { getShortcutLabel } from "./shortcut.js";
import { WorktreeDialog } from "./worktreeDialog.js";
import { COLORS_STORE, RECONNECTING_STORE, FOLDED_STORE, FOLD_ALL_REQUEST, MONO_FONT, icon, chromeIcon, stop, RAIL_CELL, spaceAvatar, isCrewOn } from "./spaceParts.js";
import { where, repoName, both } from "./spaceGit.js";
import { spaceEdit } from "./spaceEdit.js";
import { spaceMenus } from "./spaceMenus.js";
import { machineHeader } from "./machineHeader.js";

// a mixed into b by w (0..1), for #rrggbb colours; anything else comes back as a.
const mixHex = (a, b, w) => {
  const hex = /^#([0-9a-f]{6})/i;
  const [ma, mb] = [hex.exec(a ?? ""), hex.exec(b ?? "")];
  if (!ma || !mb) return a;
  const ch = (m, i) => parseInt(m[1].slice(i, i + 2), 16);
  return `#${[0, 2, 4].map((i) => Math.round(ch(ma, i) * w + ch(mb, i) * (1 - w)).toString(16).padStart(2, "0")).join("")}`;
};
// A row: 26 tall with 1px above and below (the agents list's ROW_GAP), its tile where the agents
// list's icons start (the list's 6px padding + 29 = x 35).
const ROW_H = 26;
const ROW_GAP = 2;
const TILE_LEFT = 29;
// A worktree row's tree line, on the agents list's tree grid (gh44-agents/main.js): its column starts
// TREE_STEP right of its main space's, so its branch icon sits ROW_INSET into it; the line runs
// TREE_GUIDE into that column, down from the main space's tile, and a rounded elbow ends ELBOW_GAP
// before the branch icon. In the main space's colour mixed solid into the sidebar.
const TREE_STEP = 19;
const ROW_INSET = 16;
const TREE_GUIDE = 2;
const ELBOW_GAP = 5;
const WORKTREE_LEFT = TILE_LEFT + TREE_STEP;
const TREE_LINE_X = TILE_LEFT - ROW_INSET + TREE_STEP + TREE_GUIDE;
const TREE_ELBOW_W = ROW_INSET - ELBOW_GAP - TREE_GUIDE;
const TREE_LINE_W = 1.5;
const TREE_RADIUS = 7;
const TREE_MID = ROW_H / 2;
const TREE_REACH = 5; // up into the gap under the main space's tile
const TREE_MIX = 0.55;
// The "needs you" mark without Omnia icons: the agents list's (gh44-agents/main.js STATUS_MARK).
const BANG = { size: 16, text: 12, alpha: "40" };
// A space whose folder was deleted (a removed worktree) is drawn faded, and says why on hover.
const GONE_OPACITY = 0.5;
const GONE_TOOLTIP = "Its folder was removed. Right-click › Close to close the space.";
// Its tile color, from shared("space.colors"); a space not listed yet gets the first hue.
const fillOf = (w, t) => getHueFill({ color: (shared(COLORS_STORE) ?? {})[w.id] ?? HUES[0].id, t, isDark: settings().dark !== false }) ?? t.dim;

function find(node, id) {
  if (node?.id === id) return node;
  for (const child of node?.children ?? []) {
    const found = find(child, id);
    if (found) return found;
  }
  return null;
}

// The sidebar's rail goes by its width, not a flag: dragging its edge narrows it too.
const narrow = () => (find(layout(), "sidebar")?.size?.px ?? Infinity) < 160;

// On the rail a list takes its cells' height, so the rail's lists stack from the top;
// the list's own size comes back when the sidebar widens.
const RAIL_SIZES = "omnia.rail.sizes";
// A rail cell and the gap below it.
const RAIL_STEP = 32;
/** @param {string} id @param {{ px: number } | { weight: number }} size its size on the rail */
function fitRail(id, size) {
  const node = find(layout(), id);
  if (!node) return;
  const sizes = shared(RAIL_SIZES) ?? {};
  if (narrow()) {
    if (!(id in sizes)) setShared(RAIL_SIZES, { ...sizes, [id]: node.size ?? { weight: 1 } });
    if (node.size?.px !== size.px || node.size?.weight !== size.weight) run("layout.resize", { id, ...size });
    return;
  }
  if (!(id in sizes)) return;
  const { [id]: saved, ...rest } = sizes;
  setShared(RAIL_SIZES, rest);
  run("layout.resize", { id, ...saved });
}

// The header's chevron folds the list down to its header: the block's own size in the layout
// (block id "spaces"), its weight kept to give back. The agents and running lists do the same.
const BLOCK_ID = "spaces";
const WEIGHT_STORE = "omnia.section.weights";
// As tall as the Agents and Terminals headers (and a pane's header, on the Flat rail).
const HEADER_PX = 34;
// On macOS the window buttons take the sidebar's top row, so the search field sits here, over the header
// (as in Herdr's sheet layout); elsewhere and in full screen it is in the top row (sheet-side).
const SEARCH_PX = 28;
// Space above the search field, so it doesn't touch the card's top edge.
const SEARCH_TOP_PX = 8;
const SEARCH_HINT_MIN_WIDTH = 210;
const isSearchShown = () => window()?.platform === "macos" && !window()?.fullscreen && !narrow();
const getFoldedPx = () => HEADER_PX + (isSearchShown() ? SEARCH_TOP_PX + SEARCH_PX : 0);
const isFolded = () => (find(layout(), BLOCK_ID)?.size?.px ?? Infinity) <= getFoldedPx();
function toggleFold() {
  const weights = shared(WEIGHT_STORE) ?? {};
  if (isFolded()) {
    run("layout.resize", { id: BLOCK_ID, weight: weights[BLOCK_ID] ?? 1 });
    return;
  }
  const weight = find(layout(), BLOCK_ID)?.size?.weight;
  if (weight) setShared(WEIGHT_STORE, { ...weights, [BLOCK_ID]: weight });
  run("layout.resize", { id: BLOCK_ID, px: getFoldedPx() });
}

// "Search or run": opens the command palette, with its key on the right when it fits.
/** @param {Record<string, any>} t the theme */
function searchField(t) {
  const hint = getShortcutLabel({ keys: keys().find((k) => k.section === "global" && k.action === "app.palette")?.keys, isMac: true });
  const width = find(layout(), "sidebar")?.size?.px ?? 0;
  return h_flex().h(SEARCH_TOP_PX + SEARCH_PX).pt(SEARCH_TOP_PX).flex_none().px(8).child(h_flex().id("spaces-search").h(SEARCH_PX).flex_1().min_w(0).items_center().px(9).gap(8).rounded(7)
    .bg(t.hover).text_color(t.dim).hover((s) => s.bg(t.selected).text_color(t.foreground)).cursor_pointer()
    .on_mouse_down("left", stop).on_click(() => run("app.palette"))
    .child(image("frame/welcome/herdr.png").size(16).rounded(4).flex_none())
    .child(div().flex_1().min_w(0).truncate().text_size(12.5).child("Search or run"))
    .when(Boolean(hint) && width >= SEARCH_HINT_MIN_WIDTH, (el) => el.child(div().flex_none().text_size(11).child(hint))));
}

// Changes made outside Herdr (an editor's save, a commit in another app): looked
// for this often, in repos the list shows, while the window is in front.
const FALLBACK = 60000;
// Places looked at together (two git runs each). All at once, a few hundred spaces
// run out of the app's open files (256 when started from the Dock on macOS) or
// past a machine core's 16 running execs, and those spaces wait for FALLBACK.
const AT_ONCE = 6;

// A space speaks up only when something in it needs you.
const isLoud = (status) => status === "blocked" || status === "done";
function glyph(status) {
  return isLoud(status) ? "●" : "·";
}

const railCell = (el) => h_flex().flex_none().justify_center().child(el);

function tone(t, status) {
  return t[status] ?? t.unknown;
}

export default class Spaces extends View {
  init(_props, cx) {
    /** @type {Map<string, import("./crew.js").SpaceState>} */
    this.spaceStates = new Map();
    const p = props() ?? {};
    if (p.edit) return this.initEdit(p.edit);
    if (p.machineEdit) return this.initMachineEdit(p.machineEdit.machine);
    if (p.worktreeOpen) { this.worktreeDialog = new WorktreeDialog({ cx }); return; }
    if (p.spaceMenu || p.machineMenu || p.newSpaceMenu) return;
    this.hovered = null;
    this.git = {}; // where() -> { name, branch, ahead, behind, repo, linked, gone }, null: not a repo
    this.checked = {}; // where() -> when it was last looked at
    this.unsure = new Set(); // where()s git couldn't answer for (a machine away)
    this.pending = new Set(); // where()s to look at next
    this.busy = {}; // pane -> an agent working or a program in front of its shell
    this.ready = {}; // machine -> its layout was readable at the last look
    this.at = {}; // space -> its where() at the last look
    this.watching = new Map(); // local repos' pending folder watches
    this.requestedMains = new Set(); // repo keys whose main checkout was opened for a worktree this run
    // Spaces made while this runs wait (at most a moment) for their git, so a
    // worktree appears under its repo instead of jumping there.
    this.shown = new Set(listSpaces().map((s) => s.id));
    this.born = {};
    this.pressed = null; // the space a left press is on, until its release
    this.pressAt = null; // where that press started (window px)
    this.isDragging = false; // the press moved past DRAG_THRESHOLD
    this.over = null;
    this.scroll = ScrollHandle.new(); // the list's position: the active space is brought into view through it
    this.activeAt = -1; // the active space's place among the list's children (headers and rows), -1 when not drawn
    this.machines = [];
    this.isRefreshingMachines = false; // one hc machine ls at a time
    this.isMachinesStale = false; // asked again while one ran (a reconnect): look once more after it
    try {
      this.reconnecting = JSON.parse(localStorage.getItem(RECONNECTING_STORE) ?? "{}");
      if (!this.reconnecting || typeof this.reconnecting !== "object" || Array.isArray(this.reconnecting)) this.reconnecting = {};
      for (const state of Object.values(this.reconnecting)) state.busy = false;
    } catch { this.reconnecting = {}; }
    try { this.folded = new Set(JSON.parse(localStorage.getItem(FOLDED_STORE) ?? "[]")); } catch { this.folded = new Set(); }
    // A Collapse all sent before this list started was for an earlier one.
    this.handledFoldAll = shared(FOLD_ALL_REQUEST)?.id ?? null;
    this.refreshMachines(cx);
    cx.timer.every(15000, cx => this.refreshMachines(cx));
    // Refresh only when the refs could have changed (see `due`).
    cx.timer.every(250, (cx) => this.checkNew(cx));
  }

  checkNew(cx) {
    this.handleFoldAllRequest(cx);
    const now = Date.now();
    const sp = listSpaces();
    for (const s of sp) if (!this.shown.has(s.id)) this.born[s.id] ??= now;
    const ps = listPanes();
    const due = this.due(now, sp, ps);
    if (due.size) this.refreshGit(due, cx);
    const isShownChanged = this.showReady(now, sp, ps);
    const isMoved = this.syncOrder(now, sp, ps);
    if (isShownChanged || isMoved) cx.notify();
  }

  // Places whose git could have changed: new ones (a new space, a cd), where a
  // command or an agent's turn just ended (a checkout, a commit, edits), those on
  // a machine that is back, and repos in view whose fallback is due.
  due(now, sp, ps) {
    // Moved there: what it knew of that place may be old.
    const at = {};
    for (const s of sp) at[s.id] = where(s, ps);
    const keys = new Set(Object.values(at).filter((k) => JSON.parse(k)[1]));
    for (const k of Object.keys(this.git)) if (!keys.has(k)) {
      delete this.git[k];
      delete this.checked[k];
      this.unsure.delete(k);
    }
    const repos = new Set(Object.values(this.git).filter(Boolean).map((g) => g.repo));
    for (const [repo, pending] of this.watching) if (!repos.has(JSON.stringify([null, repo]))) {
      this.watching.delete(repo);
      pending.cancel();
    }
    const due = new Set([...keys].filter((k) => !(k in this.git)));
    for (const [id, k] of Object.entries(at)) if (this.at[id] && this.at[id] !== k && keys.has(k)) due.add(k);
    this.at = at;
    const spaceOf = {};
    for (const s of sp) for (const t of s.tabs ?? []) spaceOf[t.id] = s;
    const busy = {};
    for (const p of ps) {
      if (!p.terminal || !spaceOf[p.tab]) continue;
      busy[p.pane] = p.status === "working" || !(p.program?.shell || p.program?.agent);
      if (this.busy[p.pane] && !busy[p.pane]) this.sameRepo(at[spaceOf[p.tab].id], keys).forEach((k) => due.add(k));
    }
    this.busy = busy;
    for (const m of listMachines()) {
      const ready = m.layout === "ready";
      if (ready && this.ready[m.name] === false) for (const k of keys) if (JSON.parse(k)[0] === m.name) due.add(k);
      this.ready[m.name] = ready;
    }
    if (window().active) {
      for (const k of keys) {
        const asks = this.git[k] || this.unsure.has(k);
        if (asks && !this.folded.has(JSON.parse(k)[0]) && now - (this.checked[k] ?? 0) > FALLBACK) due.add(k);
      }
    }
    return due;
  }

  // `key` and the other places in its repo (a commit there moves their ahead/behind).
  sameRepo(key, keys) {
    const repo = this.git[key]?.repo;
    return [key, ...(repo ? [...keys].filter((k) => this.git[k]?.repo === repo) : [])];
  }

  // hc's machines (machine ls), or the demo's.
  knownMachines() {
    return isDemo() ? getWorld().hcMachines : this.machines;
  }

  refreshMachines(cx, { isAfterChange = false } = {}) {
    if (this.isRefreshingMachines) {
      if (isAfterChange) this.isMachinesStale = true;
      return;
    }
    this.isRefreshingMachines = true;
    cx.spawn(async cx => {
      try {
        const r = await hc(["machine", "ls", "--json"]);
        if (r.code === 0) this.machines = (JSON.parse(r.stdout).machines ?? []).filter((m) => !m.temporary);
        else console.warn("gh44-spaces: machine ls", r.stderr || r.code);
      } catch (error) {
        // Keep the last list; the next look tries again.
        console.warn("gh44-spaces: machine ls", error);
      } finally {
        this.isRefreshingMachines = false;
      }
      cx.notify();
      if (this.isMachinesStale) {
        this.isMachinesStale = false;
        this.refreshMachines(cx);
      }
    });
  }

  // One look at a time, each place once however often it was asked for meanwhile.
  refreshGit(keys, cx) {
    for (const k of keys) this.pending.add(k);
    if (this.refreshing) return;
    this.refreshing = true;
    cx.spawn(async (cx) => {
      while (this.pending.size) {
        const keys = [...this.pending];
        this.pending.clear();
        let next = 0;
        await Promise.all(Array.from({ length: Math.min(AT_ONCE, keys.length) }, async () => {
          while (next < keys.length) await this.check(keys[next++], cx);
        }));
      }
      this.refreshing = false;
      cx.notify();
    });
  }

  // One place's git: branch, ahead/behind, its repo.
  async check(key, cx) {
    const [on, cwd] = JSON.parse(key);
    this.checked[key] = Date.now();
    this.unsure.delete(key);
    // Demo folders don't exist: git's answer comes from the demo world.
    if (isDemo()) {
      Object.assign(this.git, { [key]: getDemoGit({ cwd, on }) });
      return;
    }
    try {
      // Ref-only reads avoid scanning the worktree or waking its index watch.
      // Two reads: a folder name may itself contain a newline.
      const [r, common] = await both(
        exec("git", ["rev-parse", "--path-format=absolute", "--show-toplevel"], { cwd, on }),
        exec("git", ["rev-parse", "--path-format=absolute", "--git-common-dir"], { cwd, on }),
      );
      if (r.code !== 0 || common.code !== 0) {
        if (await this.markGone(key, cwd, on)) return;
        // Only git's own "no" is remembered as no repo; anything else is asked again.
        if (!/not a git repository/i.test(r.code !== 0 ? r.stderr : common.stderr)) {
          this.unsure.add(key);
          this.git[key] ??= null;
        } else this.git[key] = null;
        return;
      }
      // The repo's own .git folder names it; a worktree's top differs from it.
      const top = r.stdout.replace(/\n$/, ""), repo = common.stdout.replace(/\n$/, "");
      const [branch, counts] = await both(
        exec("git", ["symbolic-ref", "-q", "HEAD"], { cwd, on }),
        exec("git", ["rev-list", "--left-right", "--count", "HEAD...@{upstream}"], { cwd, on }),
      );
      const name = repoName(repo);
      const [ahead, behind] = counts.code === 0 ? counts.stdout.trim().split(/\s+/).map(Number) : [0, 0];
      const info = { name, branch: branch.code === 0 ? branch.stdout.trim().replace(/^refs\/heads\//, "") : "(detached)", ahead, behind, repo: JSON.stringify([on, repo]), linked: repo !== `${top}/.git` };
      this.git[key] = info;
      if (!on) this.watch(repo, cx);
    } catch {
      try { if (await this.markGone(key, cwd, on)) return; } catch {}
      // Couldn't ask (the machine is away): keep what it showed, look again later.
      this.git[key] ??= null;
      this.unsure.add(key);
    }
  }

  // A place whose folder was deleted (a removed worktree whose shells are still open) keeps what git
  // last said about it, marked gone, so it still sits under its checkout. True when it is gone.
  async markGone(key, cwd, on) {
    const r = await exec("test", ["-d", cwd], { on });
    if (r.code !== 1) return false;
    const prev = this.git[key];
    this.git[key] = { name: prev?.name ?? null, branch: prev?.branch ?? null, ahead: 0, behind: 0, repo: prev?.repo ?? null, linked: prev?.linked ?? true, gone: true };
    this.unsure.delete(key);
    return true;
  }

  // Each space's git; a gone one git never answered for (Omnia reloaded after its folder went)
  // takes its repo from its folder's place.
  gitBySpace(sp, ps) {
    const at = sp.map((s) => ({ s, key: where(s, ps), g: this.git[where(s, ps)] ?? null }));
    const mains = at.filter(({ g }) => g?.repo && !g.linked && !g.gone).map(({ s, g }) => ({ machine: s.machine ?? null, name: g.name, repo: g.repo }));
    return new Map(at.map(({ s, key, g }) => [s.id, g?.gone && !g.repo
      ? { ...g, repo: getGoneRepo({ path: JSON.parse(key)[1], machine: s.machine ?? null, mains }) }
      : g]));
  }

  watch(repo, cx) {
    if (this.watching.has(repo)) return;
    const pending = watchFolder(repo);
    this.watching.set(repo, pending);
    cx.spawn(async (cx) => {
      let current = pending;
      try {
        for (;;) {
          await current;
          if (this.watching.get(repo) !== current) return;
          const mine = JSON.stringify([null, repo]);
          const keys = Object.keys(this.git).filter((k) => this.git[k]?.repo === mine);
          if (!keys.length) break;
          this.refreshGit(keys, cx);
          current = watchFolder(repo);
          this.watching.set(repo, current);
        }
      } catch {}
      if (this.watching.get(repo) === current) this.watching.delete(repo);
    });
  }

  orderingDue(now) {
    return this.ordering && now - this.ordering.at >= 1000
      && this.ordering.machines.every(name => listMachines().some(m => m.name === name && m.layout === "ready"));
  }

  // Shows a new space once its git is known, or after 1.5 s without it. True when one was added.
  showReady(now, sp, ps) {
    let isAdded = false;
    for (const w of sp) {
      if (this.shown.has(w.id)) continue;
      if (where(w, ps) in this.git || now - (this.born[w.id] ?? now) > 1500) {
        this.shown.add(w.id);
        isAdded = true;
      }
    }
    return isAdded;
  }

  // A worktree's main checkout with no space open: opened once per run, so closing it sticks.
  openMain({ key, folder, machine }) {
    if (isDemo() || this.requestedMains.has(key)) return;
    this.requestedMains.add(key);
    run("space.new", { folder, machine: machine ?? "" });
  }

  // Spaces in order, each worktree space under its main checkout's. Reads only: syncOrder moves them.
  tree(sp, ps) {
    const gits = this.gitBySpace(sp, ps);
    const list = sp.map((w, i) => ({ w, i, g: gits.get(w.id) ?? null }));
    const mains = new Set(list.filter((r) => r.g && !r.g.linked).map((r) => r.g.repo));
    const nested = (r) => r.g?.linked && mains.has(r.g.repo);
    const out = [];
    const placed = new Set(); // repos whose worktrees are listed (under the first of its spaces)
    for (const r of list) {
      if (nested(r)) continue;
      out.push({ ...r, tree: null });
      if (!r.g || r.g.linked || placed.has(r.g.repo)) continue;
      placed.add(r.g.repo);
      const kids = list.filter((k) => nested(k) && k.g.repo === r.g.repo);
      kids.forEach((k, n) => out.push({ ...k, tree: n === kids.length - 1 ? "└─" : "├─" }));
    }
    return out;
  }

  // The shown rows, in tree order.
  ordered() {
    return this.tree(listSpaces(), listPanes()).filter(r => this.shown.has(r.w.id));
  }

  // Moves Herdr's spaces into tree order, from the timer, not from render. True when it sent a move.
  syncOrder(now, sp, ps) {
    // Demo spaces aren't Herdr's: nothing to move.
    if (isDemo()) return false;
    const out = this.tree(sp, ps);
    // Simulate the batch so later indexes include earlier moves. An attempted
    // write can lose a sync conflict: allow the echo to settle before retrying.
    const order = sp.map(w => w.id);
    const target = out.map(r => r.w.id);
    const key = JSON.stringify([order, target, listMachines()]);
    if (order.every((id, i) => id === target[i])) {
      this.ordering = null;
      return false;
    }
    if (this.ordering?.key === key && !this.orderingDue(now)) return false;
    const moved = new Set();
    this.ordering = { key, at: now, machines: [] };
    for (let i = 0; i < out.length; i++) {
      const from = order.indexOf(out[i].w.id);
      if (from === i) continue;
      run("space.move", { id: out[i].w.id, index: i + 1 });
      moved.add(out[i].w.machine ?? null);
      order.splice(i, 0, order.splice(from, 1)[0]);
    }
    this.ordering.machines = [...moved];
    return moved.size > 0;
  }

  // Herdr's spaces in order, each with the checkout its row sits under (rows: tree order), for a drag.
  dragOrder(rows) {
    const parents = new Map();
    let top = null;
    for (const r of rows) {
      if (r.tree) parents.set(r.w.id, top);
      else top = r.w.id;
    }
    return listSpaces().map((s) => ({ id: s.id, machine: s.machine ?? null, parent: parents.get(s.id) ?? null }));
  }

  // The rows, under a section per machine once one isn't this computer.
  grouped(t, collapsed) {
    const rows = this.ordered();
    const summaries = getSpaceSummaries({ agents: listAgents() });
    const order = this.dragOrder(rows);
    const draw = (r) => (collapsed ? this.compact(r, t) : this.row({ ...r, summary: summaries.get(r.w.id) ?? null, order }, t));
    // Where the active space's row lands among the children this returns: the list scrolls by its direct
    // children, and machine headers, login notes and loading rows count too.
    this.activeAt = -1;
    let before = 0;
    const remote = [...new Set([...rows.map(r => r.w.machine).filter(Boolean), ...this.knownMachines().map(m => m.name), ...Object.keys(this.reconnecting)])].sort();
    const loading = m => {
      const layout = listMachines().find(k => k.name === m)?.layout;
      return layout === "loading" || (!layout && this.knownMachines().some(k => k.name === m && k.state === "connected"))
        || listSpaces().some(s => (s.machine ?? null) === m && !this.shown.has(s.id));
    };
    const loadingRow = m => h_flex().id(`machine-loading-${m ?? "local"}`).h(28).flex_none().px(collapsed ? 0 : 16).items_center().when(collapsed, el => el.justify_center()).text_size(12).text_color(t.dim).child(collapsed ? "…" : "Loading…");
    if (!remote.length && collapsed) {
      if (loading(null) && !rows.length) return [loadingRow(null)];
      this.activeAt = rows.findIndex(r => r.w.active);
      return rows.map(draw);
    }
    const machineNames = [null, ...remote];
    this.machineNames = machineNames;
    return machineNames.flatMap((m) => {
      const mine = rows.filter((r) => (r.w.machine ?? null) === m);
      const repair = this.reconnecting[m];
      const machine = this.knownMachines().find(k => k.name === m) ?? repair?.machine;
      const connected = !m || machine?.state === "connected";
      const rebuilt = this.rebuilt(machine) || !!repair;
      const login = machine?.state === "needs_login" ? `hc machine login ${m}` : null;
      const folded = this.folded.has(m);
      const head = this.machineHead({ t, m, collapsed, machine, repair, connected, rebuilt, login, folded });
      if (!collapsed && rebuilt) { before += 1; return [head]; }
      const cell = collapsed ? railCell : (el) => el;
      const guidance = this.machineLoginGuidance({ t, m, collapsed, login });
      const items = [cell(head), ...guidance, ...(folded ? [] : mine.length ? mine.map(draw) : loading(m) ? [loadingRow(m)] : [])];
      const first = folded ? -1 : mine.findIndex(r => r.w.active);
      if (first >= 0) this.activeAt = before + 1 + guidance.length + first;
      before += items.length;
      return items;
    });
  }

  // A row's end: how far behind its branch is, and a ! when an agent needs you (Agents › By space
  // counts its agents).
  meta({ g, summary }, t) {
    const behind = g?.behind > 0 ? g.behind : 0;
    return h_flex().flex_none().gap(7).items_center()
      .when(behind > 0, (el) => el.child(div().flex_none().font_family(MONO_FONT).text_size(11).text_color(t.dim).tooltip(`${behind} behind its upstream`).child(`\u2193${behind}`)))
      .when(Boolean(summary?.isBlocked), (el) => el.child(this.bang(t)));
  }

  bang(t) {
    if (isCrewOn()) return crewIcon(t, { state: "needs", tier: "inline" });
    return div().size(BANG.size).flex_none().flex().items_center().justify_center().rounded(5).bg(`${t.blocked}${BANG.alpha}`)
      .text_size(BANG.text).font_bold().text_color(t.blocked).child("!");
  }

  row({ w, g, tree, summary, order }, t) {
    const isOn = w.active;
    const isGone = Boolean(g?.gone);
    const isDragging = this.isDragging;
    const isHovered = this.hovered === w.id && !isDragging;
    // What a drop on the row under the pointer does: only a move shows its line, on the row it
    // lands next to (past a checkout's worktrees when moving down), and lets the pointer grab.
    const drop = isDragging && this.over ? getSpaceDrop({ spaces: order, from: this.pressed, to: this.over }) : null;
    const line = drop?.status === "move" ? drop.line : null;
    const edge = line?.id === w.id ? line.edge : null;
    const dropLine = div().absolute().left(tree ? WORKTREE_LEFT - 4 : TILE_LEFT - 2).right(8).h(2).rounded(1).bg(t.accent)
      .when(edge === "top", (line) => line.top(-1))
      .when(edge === "bottom", (line) => line.bottom(-1))
      .child(div().absolute().left(-4).top(-3).size(8).rounded(4).border(2).border_color(t.accent).bg(t.chrome));
    // With Omnia icons, the space's square with its status mark (as the agents list's space header), else its letter.
    const tile = isCrewOn()
      ? familyIcon(t, { kind: "space", tier: "row", color: fillOf(w, t), spaceState: this.spaceStates.get(w.id) })
      : h_flex().size(16).flex_none().rounded(4).bg(fillOf(w, t)).items_center().justify_center()
        .text_size(9.5).font_bold().text_color(t.background).child(spaceAvatar(w.name));
    const branch = isCrewOn()
      ? familyIcon(t, { kind: "worktree", tier: "row", color: fillOf(w, t) })
      : svg(chromeIcon("branch")).size(12).flex_none().text_color(fillOf(w, t));
    return h_flex()
      .relative()
      .id(`space-${w.id}`)
      .h(ROW_H)
      .my(ROW_GAP / 2)
      .flex_none()
      .pl(tree ? WORKTREE_LEFT : TILE_LEFT)
      .pr(10)
      .gap(9)
      .items_center()
      .rounded(6)
      .when(isOn, (el) => el.bg(t.selected))
      .when(!isOn && !isDragging, (el) => el.hover((s) => s.bg(t.hover)))
      .when(isDragging, (el) => (drop?.status === "move" ? el.cursor_grabbing() : el.cursor_not_allowed()))
      .when(isDragging && this.pressed === w.id && this.over !== w.id, (el) => el.opacity(0.5))
      .when(edge !== null, (el) => el.child(dropLine))
      .on_hover((hovered, cx) => {
        if (hovered) this.hovered = w.id;
        else if (this.hovered === w.id) this.hovered = null;
        // Off the row: a release now drops nowhere.
        if (!hovered && this.over === w.id) this.over = null;
        cx.notify();
      })
      .on_mouse_down("left", (e) => {
        this.pressed = w.id;
        this.pressAt = { x: e.position.x, y: e.position.y };
        this.isDragging = false;
        this.over = w.id;
      })
      .on_mouse_move((_e, cx) => {
        if (!this.isDragging || this.over === w.id) return;
        this.over = w.id;
        cx.notify();
      })
      .on_mouse_down("right", () => this.menu(w))
      .when(isHovered && !tree, (el) => el.child(div().absolute().left(12).top(7).text_color(t.unknown).child(svg(icon("grip")).size(12))))
      .when(Boolean(tree), (el) => {
        const main = listSpaces().find((s) => s.id === (shared(SHARED_KEYS.spaceParents) ?? {})[w.id]);
        const line = mixHex(main ? fillOf(main, t) : t.unknown, t.chrome, TREE_MIX);
        return el
          .when(tree === "├─", (e) => e.child(div().absolute().left(TREE_LINE_X).top(-TREE_REACH).bottom(0).w(TREE_LINE_W).bg(line)))
          .child(div().absolute().left(TREE_LINE_X).top(-TREE_REACH).w(TREE_ELBOW_W).h(TREE_MID + TREE_REACH)
            .border_l(TREE_LINE_W).border_b(TREE_LINE_W).border_color(line).rounded_bl(TREE_RADIUS));
      })
      .child(tree ? branch : tile)
      .when(isGone && !isOn, (el) => el.opacity(GONE_OPACITY))
      .child(div().id(`space-name-${w.id}`).flex_1().min_w(0).truncate()
        .when(isGone, (el) => el.tooltip(GONE_TOOLTIP))
        // A worktree reads quieter than its checkout, as the agents list's worktree headers.
        .text_color(isOn ? t.foreground : tree ? t.dim : t.muted)
        .child(w.name))
      .child(this.meta({ g, summary }, t));
  }

  // Every pointer move in the window: a press becomes a drag once it moves past DRAG_THRESHOLD.
  handleDragMove(e, cx) {
    if (this.pressed === null || this.isDragging || !this.pressAt) return;
    if (!isPastDragThreshold({ from: this.pressAt, to: e.position, zoom: Number(settings().zoom) || 1 })) return;
    this.isDragging = true;
    cx.notify();
  }

  // The left button's release anywhere in the window (so a drag let go outside the list ends too).
  // A press that never became a drag is a click, which selects its space; a drag over a row it can
  // go to moves the pressed space there with one space.move; syncOrder brings its worktrees after it.
  handleRelease(cx) {
    const from = this.pressed;
    const over = this.over;
    const isDragging = this.isDragging;
    this.pressed = null;
    this.pressAt = null;
    this.isDragging = false;
    this.over = null;
    if (from === null) return;
    const release = getSpaceRelease({ spaces: this.dragOrder(this.ordered()), from, over, isDragging });
    switch (release.status) {
      case "select":
        run("space.select", { id: release.id });
        break;
      case "move":
        run("space.move", { id: release.id, index: release.index });
        break;
      case "none":
        break;
      default: {
        /** @type {never} */
        const unknownRelease = release;
        return unknownRelease;
      }
    }
    cx.notify();
  }

  compact({ w }, t) {
    return railCell(h_flex()
      .id(`space-${w.id}`)
      .relative()
      .size(RAIL_CELL - 2)
      .rounded(7)
      .justify_center()
      .items_center()
      .tooltip(w.name)
      .when(w.active, (el) => el.bg(t.selected))
      .when(!w.active, (el) => el.hover((s) => s.bg(t.hover)))
      .on_click(() => run("space.select", { id: w.id }))
      .child(isCrewOn()
        ? familyIcon(t, { kind: "space", tier: "rail", color: fillOf(w, t), spaceState: this.spaceStates.get(w.id) })
        : h_flex().size(20).rounded(5).bg(fillOf(w, t)).items_center().justify_center()
          .text_size(9.5).font_bold().text_color(t.background).child(spaceAvatar(w.name)))
      .child(isCrewOn() && isLoud(w.status)
        ? div().absolute().right(-2).bottom(-3).child(crewIcon(t, { state: getCrewState(w.status), tier: "inline" }))
        : div().absolute().right(0).bottom(-2).text_size(10).text_color(tone(t, w.status)).child(glyph(w.status))));
  }

  // The machine menu's Collapse all (FOLD_ALL_REQUEST): folds every machine group, or opens them all
  // when all are folded. canFold: more than one machine shows.
  getFoldAll() {
    const names = this.machineNames ?? [];
    return { canFold: names.length > 1, isAllFolded: names.length > 0 && names.every((m) => this.folded.has(m)) };
  }

  /** @param {import("gpui-kit").Context} cx */
  handleFoldAllRequest(cx) {
    const request = shared(FOLD_ALL_REQUEST);
    if (!request?.id || request.id === this.handledFoldAll) return;
    this.handledFoldAll = request.id;
    const { isAllFolded } = this.getFoldAll();
    for (const m of this.machineNames ?? []) isAllFolded ? this.folded.delete(m) : this.folded.add(m);
    localStorage.setItem(FOLDED_STORE, JSON.stringify([...this.folded]));
    cx.notify();
  }

  render() {
    const t = theme();
    const p = props() ?? {};
    if (p.edit) return this.renderEdit(t);
    if (p.machineEdit) return this.renderMachineEdit(t);
    if (p.spaceMenu) return this.renderMenu(t);
    if (p.machineMenu) return this.renderMachineMenu(t);
    if (p.newSpaceMenu) return this.renderNewSpaceMenu(t);
    if (this.worktreeDialog) return this.worktreeDialog.render();
    const collapsed = narrow();
    const folded = !collapsed && isFolded();
    // Each space's loudest live agent, for its Omnia icon's mark.
    this.spaceStates = getSpaceStates({ agents: listAgents() });
    const sp = listSpaces();
    const ids = new Set(sp.map(s => s.id));
    const saved = shared(COLORS_STORE) ?? {};
    // Demo mode keeps the real spaces' colors: they come back when it ends.
    const savedEntries = Object.entries(saved);
    const kept = Object.fromEntries(isDemo() ? savedEntries : savedEntries.filter(([id]) => ids.has(id)));
    let changed = Object.keys(kept).length !== Object.keys(saved).length;
    for (const s of sp) {
      if (kept[s.id] || s.name === "~") continue;
      kept[s.id] = getNewSpaceColor({ used: Object.values(kept) });
      changed = true;
    }
    if (changed) setShared(COLORS_STORE, kept);
    // The agents list tints its icons in these: mods can't import each other's files.
    const fills = Object.fromEntries(sp.map((s) => [s.id, fillOf(s, t)]));
    if (JSON.stringify(fills) !== JSON.stringify(shared(SHARED_KEYS.spaceFills) ?? {})) setShared(SHARED_KEYS.spaceFills, fills);
    const ps = listPanes();
    const gits = this.gitBySpace(sp, ps);
    const repos = Object.fromEntries(sp.map((s) => [s.id, gits.get(s.id)?.repo]).filter(([, repo]) => repo));
    if (JSON.stringify(repos) !== JSON.stringify(shared(SHARED_KEYS.spaceRepos) ?? {})) setShared(SHARED_KEYS.spaceRepos, repos);
    const links = sp.map((s) => { const g = gits.get(s.id); return { id: s.id, machine: s.machine ?? null, repo: g?.repo ?? null, linked: Boolean(g?.linked) }; });
    const parents = getWorktreeParents({ spaces: links });
    for (const main of getMissingMains({ spaces: links })) this.openMain(main);
    if (JSON.stringify(parents) !== JSON.stringify(shared(SHARED_KEYS.spaceParents) ?? {})) setShared(SHARED_KEYS.spaceParents, parents);
    const list = this.grouped(t, collapsed);
    fitRail("spaces", { px: HEADER_PX + list.length * RAIL_STEP + 6 });
    // Bring the active space into view when it, or its place in the list, changes; a row already in view stays put.
    const active = sp.find(s => s.active)?.id;
    if (active !== this.revealed || this.activeAt !== this.revealedAt) {
      this.revealed = active;
      this.revealedAt = this.activeAt;
      if (this.activeAt >= 0) this.scroll.scroll_to_item(this.activeAt);
    }
    return v_flex().id("spaces-root").size_full().min_h(0).text_size(13)
      .on_window_mouse_up("left", (_e, cx) => this.handleRelease(cx))
      // Off a row a release does nothing: a not-allowed pointer.
      .when(this.isDragging, (el) => el.cursor_not_allowed())
      .on_window_mouse_move((e, cx) => this.handleDragMove(e, cx))
      .when(isSearchShown(), (el) => el.child(searchField(t)))
      .child(h_flex().h(HEADER_PX).flex_none().pl(10).pr(10).gap(8).items_center().justify_between().text_size(11.5).text_color(t.dim)
        .when(collapsed, el => el.pl(0).pr(0).justify_center())
        .when(!collapsed, el => el.child(h_flex().id("spaces-fold").flex_1().min_w(0).h_full().gap(6).items_center().cursor_pointer()
          .on_click(() => toggleFold())
          .child(svg(icon(folded ? "chevron-right" : "chevron")).size(12).flex_none().text_color(t.unknown))
          .child(div().flex_1().min_w(0).truncate().font_medium().child("Spaces"))))
        .child(div().id("space-new").size(22).flex_none().flex().items_center().justify_center().rounded(5).cursor_pointer().tooltip("New space").hover(s => s.bg(t.hover).text_color(t.foreground))
          .on_click(() => this.openNewSpaceMenu()).child(svg(icon("plus")).size(14))))
      .when(!folded, el => el.child(v_flex().flex_1().min_h(0).px(collapsed ? 0 : 6).pb(collapsed ? 0 : 14).when(collapsed, el => el.gap(2)).overflow_y_scrollbar().mode(collapsed ? "hover" : "always").track_scroll(this.scroll)
        // A block above (another mod's) growing, or the window resizing, shrinks this list and can push the active space out.
        .on_size_change((_size, cx) => { if (this.activeAt >= 0) { this.scroll.scroll_to_item(this.activeAt); cx.notify(); } })
        .children(list)));
  }
}

Object.assign(Spaces.prototype, spaceEdit, spaceMenus, machineHeader);
