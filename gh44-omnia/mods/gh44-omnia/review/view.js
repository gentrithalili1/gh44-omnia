// The Review tab: the focused agent's edited files as a diff against what is staged, a ledger of files that fold
// open in place. It follows the focused agent and stays on it while the panel or a plain shell has
// focus. Rows are hand-drawn, as the Changes mod draws them.
import { div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { agents, notify } from "herdr";
import { icon, palette, themeColors, MONO_FONT, GUTTER, DISABLED_OPACITY } from "../ui.js";
import { switchMark } from "../controls.js";
import { readFocusedTab } from "../data.js";
import { getPanelSettings } from "../panel-data.js";
import { formatShortElapsed } from "../context/state.js";
import { nextAgent, filterFiles, countBlocks, toBlockPatch, toUndoPatch, toFilesPatch, needsRejectConfirm, lexLines, getSyntaxColors, getRowTokens, shouldColorFile, toFileDiffKey } from "./state.js";
import { loadReview, loadSources, applyBlock, watchWorktree } from "./client.js";

/** @typedef {import("./state.js").DiffFile} DiffFile */
/** @typedef {import("./state.js").DiffRow} DiffRow */
/** @typedef {import("./state.js").ReviewAgent} ReviewAgent */
/** @typedef {import("./client.js").ReviewLoad} ReviewLoad */
/** @typedef {import("./state.js").ChangeBlock} ChangeBlock */
/** @typedef {import("./state.js").ApplyAction} ApplyAction */
// A rejected block, kept for Undo and for the agent ("Rejected, don't redo"). patch: the block with
// the lines around it, put back by Undo. undoError: why the last Undo failed ("can't undo, file
// changed" when the lines around it changed), null when none did.
/** @typedef {{ id: string, path: string, line: number, symbol: string, add: number, del: number, patch: string, undoError: string | null }} RejectedBlock */
/** @typedef {import("./client.js").ApplyResult} ApplyResult */
/** @typedef {ReturnType<typeof themeColors>} Colors */
/** @typedef {import("./state.js").SourceLines} SourceLines */
/** @typedef {import("./state.js").SyntaxToken} SyntaxToken */
/** @typedef {ReturnType<typeof getSyntaxColors>} SyntaxColors */
// A file's text per side and its token lines, as last read. diffKey: the file's diff it was read for
// (toFileDiffKey); read again only when that changes. Too large or failed: both sides null.
/** @typedef {{ diffKey: string, texts: { old: string | null, new: string | null }, lines: SourceLines }} FileSource */

const EMPTY_ICON = 24;
// The worktree is read again this often even without a watch event (a missed one, a remote edit).
const POLL_MS = 10_000;
const TOOLBAR_HEIGHT = 40;
const FILE_ROW_HEIGHT = 30;
const HUNK_HEADER_HEIGHT = 26;
const DIFF_ROW_HEIGHT = 20;
const LINE_NO_WIDTH = 38;
const SIGN_WIDTH = 14;
const DIFF_TEXT_SIZE = 11.5;
// A diff row's tint: the theme's green or red at about 12%.
const TINT_ALPHA = "1f";
// A file shows this many diff rows; the rest are counted.
const MAX_FILE_ROWS = 600;
const SEGMENT_HEIGHT = 20;
// A hovered block's tint and outline.
const HOVER_TINT_ALPHA = "33";
const CANT_UNDO = "can't undo, file changed";
const DECIDED_ROW_HEIGHT = 26;
// A Reject that asks first waits this long for the second click.
const CONFIRM_MS = 4000;
const CONFIRM_LABEL = "Click again";
const FILE_BUTTON_SIZE = 22;
const PATH_NAME_MAX_WIDTH = 260;

// Kept at module scope, so a new panel copy shows the last read at once.
const state = {
  /** @type {ReviewAgent | null} */
  agent: null,
  // Each agent's last read, by address.
  /** @type {Record<string, ReviewLoad>} */
  loads: {},
  /** @type {Record<string, number>} */
  loadedAt: {},
  /** @type {Set<string>} */
  loading: new Set(),
  // Agents whose worktree changed since their last read.
  /** @type {Set<string>} */
  dirty: new Set(),
  /** @type {{ root: string, address: string, pending: { cancel: () => void } | null } | null} */
  watch: null,
  // Folded files, as "<address>\0<path>"; every file starts open.
  /** @type {Set<string>} */
  foldedFiles: new Set(),
  // The All files switch per agent, for this session; unset: the reviewScope setting.
  /** @type {Record<string, boolean>} */
  allFiles: {},
  // An action runs per agent at a time, and the next waits for a read that started after it, so
  // every patch is made from the diff as it is now. One counter orders actions and reads: actedSeq,
  // each agent's last action; readSeq, the start of its last finished read.
  /** @type {Set<string>} */
  applying: new Set(),
  seq: 0,
  /** @type {Record<string, number>} */
  actedSeq: {},
  /** @type {Record<string, number>} */
  readSeq: {},
  // The block whose control the pointer is on: its rows are outlined.
  /** @type {string | null} */
  hoveredBlock: null,
  // Rejected blocks per agent, newest last.
  /** @type {Record<string, RejectedBlock[]>} */
  rejected: {},
  // A file's or Reject all's first click, waiting for the second: "all" or "file:<path>".
  /** @type {{ key: string, at: number } | null} */
  confirming: null,
  // The Accepted and Rejected sections, folded.
  /** @type {Set<string>} */
  foldedSections: new Set(),
  // Open files' text and token lines for syntax colors, by "<root>\0<path>".
  /** @type {Record<string, FileSource>} */
  sources: {},
  /** @type {Set<string>} */
  sourcesLoading: new Set(),
};

/** @param {{ address: string, path: string }} params */
const toFileKey = ({ address, path }) => `${address}\0${path}`;

/** @param {{ root: string, path: string }} params */
const toSourceKey = ({ root, path }) => `${root}\0${path}`;

// A side's token lines: the last ones while its text is the same, else lexed again.
/** @param {{ text: string | null, path: string, kept: FileSource | undefined, side: "old" | "new" }} params */
const toSideLines = ({ text, path, kept, side }) => {
  if (text === null) return null;
  if (kept && kept.texts[side] === text) return kept.lines[side];
  return lexLines({ text, path });
};

// "src/review/view.js" -> ["src/review/", "view.js"].
/** @param {string} path */
const splitPath = (path) => {
  const at = path.lastIndexOf("/") + 1;
  return [path.slice(0, at), path.slice(at)];
};

// The agent's state for the header: "Idle", "Working 3m", "Needs permission".
/** @param {import("herdr").AgentInfo | undefined} info */
const getStatusText = (info) => {
  if (!info) return "Closed";
  const elapsed = info.since === null ? "" : ` ${formatShortElapsed(Math.max(0, Date.now() - info.since))}`;
  switch (info.status) {
    case "working": return `Working${elapsed}`;
    case "blocked": return "Needs permission";
    case "done": return "Done";
    case "idle": return "Idle";
    default: {
      /** @type {never} */
      const unknownStatus = info.status;
      return unknownStatus;
    }
  }
};

/** @param {{ t: Colors, info: import("herdr").AgentInfo | undefined }} params */
const getStatusColor = ({ t, info }) => {
  if (!info) return t.dim;
  switch (info.status) {
    case "working": return t.accent;
    case "blocked": return palette(t).warning;
    case "done": return palette(t).success;
    case "idle": return t.dim;
    default: {
      /** @type {never} */
      const unknownStatus = info.status;
      return unknownStatus;
    }
  }
};

/** @param {ApplyAction} action */
const getApplyFailTitle = (action) => {
  switch (action) {
    case "accept": return "Could not stage the change";
    case "reject": return "Could not discard the change";
    case "unstage": return "Could not unstage the change";
    case "redo": return "Could not put the change back";
    default: {
      /** @type {never} */
      const unknownAction = action;
      return unknownAction;
    }
  }
};

/** @param {{ t: Colors, add: number, del: number }} params */
const lineCounts = ({ t, add, del }) => h_flex().flex_none().gap(6).font_family(MONO_FONT).text_size(11)
  .when(add > 0, (el) => el.child(div().text_color(palette(t).success).child(`+${add}`)))
  .when(del > 0, (el) => el.child(div().text_color(palette(t).danger).child(`−${del}`)));

// A path in a row: its folder dim, cut first when the row is narrow, then its name.
/** @param {{ t: Colors, path: string, nameColor: `#${string}` }} params */
const pathLabel = ({ t, path, nameColor }) => {
  const [folder, name] = splitPath(path);
  return h_flex().flex_1().min_w(0)
    .child(div().min_w(0).truncate().text_color(t.dim).child(folder))
    .child(div().flex_none().max_w(PATH_NAME_MAX_WIDTH).truncate().text_color(nameColor).child(name));
};

/** @param {{ t: Colors, status: DiffFile["status"] }} params */
const getFileStatusColor = ({ t, status }) => {
  switch (status) {
    case "A": return palette(t).success;
    case "D": return palette(t).danger;
    case "M": return palette(t).warning;
    default: {
      /** @type {never} */
      const unknownStatus = status;
      return unknownStatus;
    }
  }
};

/** @param {{ t: Colors, status: DiffFile["status"] }} params */
const statusLetter = ({ t, status }) => {
  return div().w(14).flex_none().font_family(MONO_FONT).text_size(11).text_color(getFileStatusColor({ t, status })).child(status);
};

// A rejected block as kept for Undo and the agent.
/** @param {{ file: DiffFile, block: ChangeBlock }} params @returns {RejectedBlock} */
const toRejected = ({ file, block }) => ({
  id: block.id, path: file.path, line: block.newAt, symbol: file.hunks[block.hunk]?.symbol ?? "",
  add: block.newLines.length, del: block.oldLines.length, patch: toUndoPatch({ file, block }), undoError: null,
});

/** @param {{ address: string, entries: RejectedBlock[] }} params */
const keepRejected = ({ address, entries }) => {
  state.rejected[address] = [...(state.rejected[address] ?? []), ...entries];
};

// A hunk's rows in runs: each change block's rows together, context rows between.
/** @param {DiffRow[]} rows @returns {{ block: number | null, rows: DiffRow[] }[]} */
const groupRows = (rows) => {
  /** @type {{ block: number | null, rows: DiffRow[] }[]} */
  const groups = [];
  for (const row of rows) {
    const last = groups.at(-1);
    if (last && last.block === row.block) last.rows.push(row);
    else groups.push({ block: row.block, rows: [row] });
  }
  return groups;
};

// The Segmented pair: one bordered control, red ✕ on the left, green ✓ on the right, a divider between.
/** @typedef {{ label: string, tip: string, onClick: (cx: import("gpui-kit").Context) => void }} SegmentAction */
/**
 * @param {{ t: Colors, id: string, reject: SegmentAction, accept: SegmentAction, isDisabled: boolean,
 *   onHover?: (isHovered: boolean, cx: import("gpui-kit").Context) => void }} params
 */
const segmentedPair = ({ t, id, reject, accept, isDisabled, onHover }) => {
  /** @param {{ part: string, action: SegmentAction, iconName: string, color: `#${string}` }} params */
  const segment = ({ part, action, iconName, color }) => h_flex().id(`${id}-${part}`).h(SEGMENT_HEIGHT).px(7).gap(4).items_center()
    .text_size(11.5).text_color(t.foreground).tooltip(action.tip)
    .when(isDisabled, (el) => el.opacity(DISABLED_OPACITY))
    .when(!isDisabled, (el) => el.cursor_pointer().hover((s) => s.bg(t.hover))
      .on_click((_e, cx) => { cx.stop_propagation(); action.onClick(cx); cx.notify(); }))
    .child(svg(icon(iconName)).size(11).flex_none().text_color(color))
    .child(action.label);
  return h_flex().id(id).flex_none().rounded(6).border(1).border_color(t.border).bg(t.raised).shadow_sm().overflow_hidden()
    .when(Boolean(onHover), (el) => el.on_hover((isHovered, cx) => onHover?.(isHovered, cx)))
    .child(segment({ part: "reject", action: reject, iconName: "x", color: palette(t).danger }))
    .child(div().w(1).h(SEGMENT_HEIGHT).bg(t.border))
    .child(segment({ part: "accept", action: accept, iconName: "check", color: palette(t).success }));
};

export class ReviewView {
  // hub: the panel (main.js), whose keyboard and scroll the tab shares.
  /** @param {{ hub: import("../main.js").Panel }} params */
  constructor({ hub }) {
    this.hub = hub;
  }

  // The followed agent: the focused one, else the last one.
  follow() {
    state.agent = nextAgent({ prev: state.agent, focused: readFocusedTab() });
    return state.agent;
  }

  /** @param {string} address */
  isAll(address) {
    return state.allFiles[address] ?? getPanelSettings().reviewScope === "all";
  }

  // The followed agent's read, filtered to the files it edited (all files without a transcript).
  shown() {
    const agent = state.agent;
    const load = agent ? state.loads[agent.address] : undefined;
    if (!agent || load?.status !== "success") return null;
    const isAll = this.isAll(agent.address);
    const ignore = getPanelSettings().reviewIgnore;
    const filtered = filterFiles({ files: load.files, edited: load.edited, isAll, ignore });
    const staged = filterFiles({ files: load.staged, edited: load.edited, isAll: false, ignore }).files;
    return { agent, load, isAll, staged, ...filtered };
  }

  // The tab's badge: change blocks still to review.
  pendingCount() {
    const shown = this.shown();
    return shown ? countBlocks(shown.files) : 0;
  }

  // Every panel tick: follow the focused agent, and read its worktree when it changed or is due.
  /** @param {{ cx: import("gpui-kit").Context, isShown: boolean }} params */
  tick({ cx, isShown }) {
    const agent = this.follow();
    if (!isShown || !agent?.folder || agent.address.includes("/")) return;
    const { address, folder } = agent;
    this.readSources({ cx, address });
    const isDue = !state.loads[address] || state.dirty.has(address) || Date.now() - (state.loadedAt[address] ?? 0) > POLL_MS;
    if (!isDue || state.loading.has(address)) return;
    state.loading.add(address);
    state.dirty.delete(address);
    const seq = ++state.seq;
    const settings = getPanelSettings();
    cx.spawn(async (cx) => {
      try {
        const load = await loadReview({ folder, address, ignore: settings.reviewIgnore, isAll: this.isAll(address) });
        state.loads[address] = load;
        state.readSeq[address] = seq;
        if (load.status === "success") this.watch({ cx, root: load.root, address });
      } finally {
        state.loadedAt[address] = Date.now();
        state.loading.delete(address);
        cx.notify();
      }
    });
  }

  // The open files' text on both sides, read again only when a file's diff changed, for their syntax
  // colors (JS/TS files, setting on). Files no longer shown leave the cache.
  /** @param {{ cx: import("gpui-kit").Context, address: string }} params */
  readSources({ cx, address }) {
    const shown = this.shown();
    const isOn = getPanelSettings().shouldShowSyntaxColors;
    if (!shown || shown.agent.address !== address || !isOn) return;
    const root = shown.load.root;
    const shownKeys = new Set(shown.files.map((file) => toSourceKey({ root, path: file.path })));
    for (const key of Object.keys(state.sources)) if (!shownKeys.has(key)) delete state.sources[key];
    for (const file of shown.files) {
      const key = toSourceKey({ root, path: file.path });
      const diffKey = toFileDiffKey(file);
      const isOpen = !state.foldedFiles.has(toFileKey({ address, path: file.path }));
      if (!isOpen || file.isBinary || !shouldColorFile({ path: file.path, isOn }) || state.sources[key]?.diffKey === diffKey || state.sourcesLoading.has(key)) continue;
      state.sourcesLoading.add(key);
      cx.spawn(async (cx) => {
        try {
          const r = await loadSources({ root, path: file.path });
          const kept = state.sources[key];
          // Too large (over 1 MiB a side) or failed: the whole file plain, kept until its diff changes.
          const texts = r.status === "success" ? { old: r.old, new: r.new } : { old: null, new: null };
          state.sources[key] = { diffKey, texts, lines: {
            old: toSideLines({ text: texts.old, path: file.path, kept, side: "old" }), new: toSideLines({ text: texts.new, path: file.path, kept, side: "new" }),
          } };
        } finally {
          state.sourcesLoading.delete(key);
          cx.notify();
        }
      });
    }
  }

  // One watch, on the followed agent's worktree: a change marks it for the next tick.
  /** @param {{ cx: import("gpui-kit").Context, root: string, address: string }} params */
  watch({ cx, root, address }) {
    if (state.watch?.root === root && state.watch.address === address) return;
    state.watch?.pending?.cancel();
    /** @type {NonNullable<typeof state.watch>} */
    const watch = { root, address, pending: null };
    state.watch = watch;
    cx.spawn(async (cx) => {
      try {
        while (state.watch === watch) {
          const pending = watchWorktree(root);
          watch.pending = pending;
          const paths = await pending;
          if (state.watch !== watch) return;
          if (paths.length > 0) {
            state.dirty.add(address);
            this.tick({ cx, isShown: true });
          }
        }
      } catch {
        // The folder went away or cannot be watched: the poll still reads it.
        if (state.watch === watch) state.watch = null;
      }
    });
  }

  // An action waits while another runs, or until the diff was read again after the last one.
  /** @param {string} address */
  isBusy(address) {
    return state.applying.has(address) || (state.actedSeq[address] ?? 0) > (state.readSeq[address] ?? 0);
  }

  // Applies one block's patch to the agent's worktree, then reads it again. A failure says why.
  /** @param {{ cx: import("gpui-kit").Context, address: string, root: string, action: ApplyAction, patch: string, onDone?: (result: ApplyResult) => void }} params */
  apply({ cx, address, root, action, patch, onDone = () => {} }) {
    if (this.isBusy(address)) return;
    state.applying.add(address);
    cx.spawn(async (cx) => {
      try {
        const r = await applyBlock({ root, action, patch });
        if (r.status === "error" && action !== "redo") notify({ title: getApplyFailTitle(action), body: r.message, level: "warning" });
        onDone(r);
      } finally {
        state.applying.delete(address);
        state.actedSeq[address] = ++state.seq;
        state.dirty.add(address);
        this.tick({ cx, isShown: true });
        cx.notify();
      }
    });
  }

  // Accept stages the block; Reject discards it and keeps it for Undo and the agent.
  /** @param {{ cx: import("gpui-kit").Context, address: string, root: string, file: DiffFile, block: ChangeBlock, action: "accept" | "reject" }} params */
  handleDecide({ cx, address, root, file, block, action }) {
    const patch = toBlockPatch({ file, block, action });
    if (action === "accept") {
      this.apply({ cx, address, root, action, patch });
      return;
    }
    this.apply({ cx, address, root, action, patch, onDone: (r) => { if (r.status === "success") keepRejected({ address, entries: [toRejected({ file, block })] }); } });
  }

  // A file's ✕ / ✓, or Reject all / Accept all: every block of those files in one patch. A Reject that
  // asks first (shouldConfirmReject) runs on the second click within CONFIRM_MS.
  /** @param {{ cx: import("gpui-kit").Context, address: string, root: string, files: DiffFile[], action: "accept" | "reject", scope: "file" | "all" }} params */
  handleDecideMany({ cx, address, root, files, action, scope }) {
    if (action === "reject" && needsRejectConfirm({ scope, shouldConfirmReject: getPanelSettings().shouldConfirmReject })) {
      const key = scope === "all" ? "all" : `file:${files[0]?.path ?? ""}`;
      if (!this.isConfirming(key)) {
        state.confirming = { key, at: Date.now() };
        cx.spawn(async (cx) => { await cx.sleep(CONFIRM_MS); cx.notify(); });
        return;
      }
    }
    state.confirming = null;
    const patch = toFilesPatch({ files });
    if (action === "accept") {
      this.apply({ cx, address, root, action, patch });
      return;
    }
    const entries = files.flatMap((file) => file.blocks.map((block) => toRejected({ file, block })));
    this.apply({ cx, address, root, action, patch, onDone: (r) => { if (r.status === "success") keepRejected({ address, entries }); } });
  }

  /** @param {string} key */
  isConfirming(key) {
    return state.confirming?.key === key && Date.now() - state.confirming.at < CONFIRM_MS;
  }

  // Undo on a Rejected block: back into the worktree. When it fails it stays, saying why: "can't undo,
  // file changed" when git apply --check refused it, else git's message.
  /** @param {{ cx: import("gpui-kit").Context, address: string, root: string, rejected: RejectedBlock }} params */
  handleUndoReject({ cx, address, root, rejected }) {
    this.apply({
      cx, address, root, action: "redo", patch: rejected.patch,
      onDone: (r) => {
        const list = state.rejected[address] ?? [];
        if (r.status === "success") {
          state.rejected[address] = list.filter((entry) => entry !== rejected);
          return;
        }
        const undoError = r.reason === "conflict" ? CANT_UNDO : r.message;
        state.rejected[address] = list.map((entry) => (entry === rejected ? { ...entry, undoError } : entry));
      },
    });
  }

  // ↻: read the followed agent's worktree again on the next tick.
  refresh() {
    if (state.agent) state.dirty.add(state.agent.address);
  }

  render() {
    // Herdr renders on every focus change: follow it now, the tick reads the new agent's worktree.
    const agent = this.follow();
    this.hub.visible.review = [];
    if (!agent) return this.empty({ title: "No agent to follow", body: "Focus an agent and Review shows the files it edited." });
    if (agent.address.includes("/")) return this.empty({ title: "Agent on another machine", body: "Review reads worktrees on this computer only." });
    const load = state.loads[agent.address];
    if (!load) return this.empty({ title: "Reading changes…", body: agent.folder ?? "" });
    if (load.status === "error") {
      const title = load.reason === "notRepo" ? "Not a git repository" : "Could not read the changes";
      return this.empty({ title, body: load.message });
    }
    const shown = this.shown();
    if (!shown) return this.empty({ title: "Reading changes…", body: "" });
    const t = themeColors();
    const info = agents().find((a) => a.address === agent.address);
    const add = shown.files.reduce((n, f) => n + f.add, 0);
    const del = shown.files.reduce((n, f) => n + f.del, 0);
    const blocks = countBlocks(shown.files);
    const colors = getSyntaxColors(t);
    return v_flex().id("review").flex_1().min_h(0)
      .child(this.header({ t, agent, info, isAll: shown.isAll, hasTranscript: load.edited !== null }))
      .child(h_flex().id("review-toolbar").flex_none().h(TOOLBAR_HEIGHT).px(GUTTER).gap(6).items_center().border_t(1).border_b(1).border_color(t.border)
        .child(div().font_semibold().text_color(t.foreground).child(String(blocks)))
        .child(div().text_color(t.foreground).child(blocks === 1 ? "change" : "changes"))
        .child(div().text_color(t.dim).child(`in ${shown.files.length} ${shown.files.length === 1 ? "file" : "files"}`))
        .child(div().flex_1())
        .child(lineCounts({ t, add, del }))
        .child(segmentedPair({
          t, id: "review-all",
          reject: {
            label: this.isConfirming("all") ? CONFIRM_LABEL : "Reject all", tip: "Reject all: discard every change left",
            onClick: (cx) => this.handleDecideMany({ cx, address: agent.address, root: load.root, files: shown.files, action: "reject", scope: "all" }),
          },
          accept: {
            label: "Accept all", tip: "Accept all: stage every change left",
            onClick: (cx) => this.handleDecideMany({ cx, address: agent.address, root: load.root, files: shown.files, action: "accept", scope: "all" }),
          },
          isDisabled: blocks === 0 || this.isBusy(agent.address),
        })))
      .child(v_flex().id("review-body").flex_1().min_h(0).pt(6).pb(16).overflow_y_scrollbar().track_scroll(this.hub.scroll)
        .on_mouse_down("left", () => this.hub.handle.focus())
        .when(shown.files.length === 0, (el) => el.child(this.noChanges({
          t, agent, hiddenCount: shown.hiddenCount, hasDecided: shown.staged.length > 0 || (state.rejected[agent.address] ?? []).length > 0,
        })))
        .children(shown.files.flatMap((file) => this.fileSection({ t, colors, agent, root: load.root, file })))
        .child(this.acceptedSection({ t, agent, root: load.root, files: shown.staged }))
        .child(this.rejectedSection({ t, agent, root: load.root }))
        .when(shown.others.length > 0, (el) => el.child(this.othersSection({ t, agent, files: shown.others }))));
  }

  // The agent's line (status, name, terminal, All files switch) and its branch line.
  /** @param {{ t: Colors, agent: ReviewAgent, info: import("herdr").AgentInfo | undefined, isAll: boolean, hasTranscript: boolean }} params */
  header({ t, agent, info, isAll, hasTranscript }) {
    const scope = hasTranscript ? (isAll ? "every changed file" : `files ${agent.name} edited`) : "no transcript, showing all files";
    return v_flex().id("review-header").flex_none().px(GUTTER).pt(10).pb(10).gap(6)
      .child(h_flex().gap(6).items_center().min_w(0)
        .child(div().size(8).flex_none().rounded(4).bg(getStatusColor({ t, info })))
        .child(div().min_w(0).truncate().font_semibold().text_color(t.foreground).child(agent.name))
        .child(div().flex_none().font_family(MONO_FONT).text_size(11).text_color(t.dim).child(agent.address))
        .child(div().flex_none().text_color(t.dim).child(`· ${getStatusText(info)}`))
        .child(div().flex_1())
        .when(hasTranscript, (el) => el.child(h_flex().id("review-all-files").flex_none().gap(6).items_center().cursor_pointer()
          .tooltip(isAll ? "Show only the files the agent edited" : "Also list files the agent did not edit, read-only")
          .on_click((_e, cx) => { state.allFiles[agent.address] = !isAll; state.dirty.add(agent.address); cx.notify(); })
          .child(div().text_size(11.5).text_color(isAll ? t.foreground : t.muted).child("All files"))
          .child(switchMark({ isOn: isAll })))))
      .child(h_flex().gap(4).items_center().min_w(0).text_size(11.5).text_color(t.dim)
        .child(svg(icon("branch")).size(11).flex_none())
        .child(div().flex_none().font_family(MONO_FONT).text_size(11).child(agent.branch ?? "detached"))
        .child(div().min_w(0).truncate().child(`· vs staged · ${scope}`)));
  }

  // A file's row, then its diff when open.
  /** @param {{ t: Colors, colors: SyntaxColors, agent: ReviewAgent, root: string, file: DiffFile }} params */
  fileSection({ t, colors, agent, root, file }) {
    const key = toFileKey({ address: agent.address, path: file.path });
    const isOpen = !state.foldedFiles.has(key);
    const row = h_flex().id(`review-file-${file.path}`).flex_none().h(FILE_ROW_HEIGHT).mx(GUTTER - 8).px(8).gap(8).items_center().rounded(7)
      .cursor_pointer().hover((el) => el.bg(t.hover))
      .on_click((_e, cx) => {
        if (isOpen) state.foldedFiles.add(key);
        else state.foldedFiles.delete(key);
        cx.notify();
      })
      .child(svg(icon(isOpen ? "chevron" : "chevron-right")).size(10).flex_none().text_color(t.muted))
      .child(statusLetter({ t, status: file.status }))
      .child(pathLabel({ t, path: file.path, nameColor: t.foreground }))
      .child(div().flex_none().px(6).rounded(8).bg(t.raised).font_family(MONO_FONT).text_size(10.5).text_color(t.muted).child(String(file.blocks.length)))
      .child(lineCounts({ t, add: file.add, del: file.del }))
      // A binary file has no blocks to stage or discard here.
      .when(file.blocks.length > 0, (el) => el
        .child(this.fileButton({ t, file, action: "reject", onClick: (cx) => this.handleDecideMany({ cx, address: agent.address, root, files: [file], action: "reject", scope: "file" }) }))
        .child(this.fileButton({ t, file, action: "accept", onClick: (cx) => this.handleDecideMany({ cx, address: agent.address, root, files: [file], action: "accept", scope: "file" }) })));
    if (!isOpen) return [row];
    const isColored = shouldColorFile({ path: file.path, isOn: getPanelSettings().shouldShowSyntaxColors });
    const lines = isColored ? state.sources[toSourceKey({ root, path: file.path })]?.lines ?? null : null;
    return [row, this.fileDiff({ t, colors, lines, file, onDecide: ({ cx, block, action }) => this.handleDecide({ cx, address: agent.address, root, file, block, action }) })];
  }

  // A file row's ✕ (Reject file, red on hover; filled while it waits for the second click) or ✓ (Accept file, green on hover).
  /** @param {{ t: Colors, file: DiffFile, action: "accept" | "reject", onClick: (cx: import("gpui-kit").Context) => void }} params */
  fileButton({ t, file, action, onClick }) {
    const isReject = action === "reject";
    const color = isReject ? palette(t).danger : palette(t).success;
    const isConfirming = isReject && this.isConfirming(`file:${file.path}`);
    const isDisabled = state.agent ? this.isBusy(state.agent.address) : true;
    const tip = isConfirming ? "Click again to reject every change in this file" : isReject ? "Reject every change in this file" : "Stage every change in this file";
    return h_flex().id(`review-file-${action}-${file.path}`).h(FILE_BUTTON_SIZE).min_w(FILE_BUTTON_SIZE).flex_none().gap(4).items_center().justify_center().rounded(6)
      .accessibility_label(tip).tooltip(tip)
      .text_color(isConfirming ? t.background : t.dim)
      .when(isConfirming, (el) => el.px(6).bg(color).text_size(11.5).font_medium())
      .when(isDisabled, (el) => el.opacity(DISABLED_OPACITY))
      .when(!isDisabled, (el) => el.cursor_pointer().hover((s) => s.bg(t.hover).text_color(color))
        .on_click((_e, cx) => { cx.stop_propagation(); onClick(cx); cx.notify(); }))
      .child(svg(icon(isReject ? "x" : "check")).size(12))
      .when(isConfirming, (el) => el.child(CONFIRM_LABEL));
  }

  // An open file's hunks: a header each, then its rows, each change block's rows together with its
  // Reject | Accept control on its last row.
  // lines: the file's token lines for syntax colors, null while not read (plain rows).
  /**
   * @param {{ t: Colors, colors: SyntaxColors, lines: SourceLines | null, file: DiffFile,
   *   onDecide: (params: { cx: import("gpui-kit").Context, block: ChangeBlock, action: "accept" | "reject" }) => void }} params
   */
  fileDiff({ t, colors, lines, file, onDecide }) {
    if (file.isBinary) return div().mx(GUTTER).my(4).text_size(11.5).text_color(t.dim).child("Binary file, no text diff");
    let budget = MAX_FILE_ROWS;
    /** @param {{ row: DiffRow, isHovered: boolean }} params */
    const toRow = ({ row, isHovered }) => this.diffRow({ t, colors, row, isHovered, tokens: lines ? getRowTokens({ row, lines }) : null });
    // Rows shown per block: a block cut by MAX_FILE_ROWS gets no control.
    /** @type {number[]} */
    const shownRows = file.blocks.map(() => 0);
    const hunks = file.hunks.map((hunk, index) => {
      const rows = hunk.rows.slice(0, Math.max(0, budget));
      budget -= rows.length;
      for (const row of rows) if (row.block !== null) shownRows[row.block] += 1;
      return v_flex().id(`review-hunk-${file.path}-${index}`).flex_none()
        .when(index > 0, (el) => el.border_t(1).border_color(t.border))
        .child(div().h(HUNK_HEADER_HEIGHT).flex_none().px(10).flex().items_center().bg(t.raised).font_family(MONO_FONT).text_size(11).text_color(t.dim)
          .child(div().min_w(0).truncate().child(hunk.header)))
        .children(groupRows(rows).map((group) => {
          const block = group.block === null ? null : file.blocks[group.block];
          if (!block) return v_flex().flex_none().children(group.rows.map((row) => toRow({ row, isHovered: false })));
          const isHovered = state.hoveredBlock === block.id;
          const isWhole = group.rows.length === block.oldLines.length + block.newLines.length;
          return v_flex().id(`review-block-${block.id}`).flex_none().relative()
            // A border always, colored only on hover, so the outline moves nothing.
            .border(1).when(isHovered, (el) => el.border_color(t.accent))
            .children(group.rows.map((row) => toRow({ row, isHovered })))
            .when(isWhole, (el) => el.child(div().absolute().right(6).bottom(0).child(this.blockControl({ t, block, onDecide }))));
        }));
    });
    const hiddenRows = file.hunks.reduce((n, h) => n + h.rows.length, 0) - MAX_FILE_ROWS;
    const hiddenBlocks = file.blocks.filter((block, i) => shownRows[i] < block.oldLines.length + block.newLines.length).length;
    const hiddenNote = hiddenBlocks > 0 ? `${hiddenRows} more lines not shown · ${hiddenBlocks} more ${hiddenBlocks === 1 ? "change" : "changes"} in hidden rows` : `${hiddenRows} more lines not shown`;
    return v_flex().id(`review-diff-${file.path}`).flex_none().mx(GUTTER).mt(2).mb(8).rounded(6).border(1).border_color(t.border).overflow_hidden()
      .children(hunks)
      .when(hiddenRows > 0, (el) => el.child(div().px(10).py(4).text_size(11).text_color(t.dim).child(hiddenNote)));
  }

  // A block's Reject | Accept pair: one raised control, opaque so the line under it stays hidden.
  // Hovering it outlines the block's rows.
  /**
   * @param {{ t: Colors, block: ChangeBlock,
   *   onDecide: (params: { cx: import("gpui-kit").Context, block: ChangeBlock, action: "accept" | "reject" }) => void }} params
   */
  blockControl({ t, block, onDecide }) {
    return segmentedPair({
      t, id: `review-decide-${block.id}`,
      reject: { label: "Reject", tip: "Reject: discard this change", onClick: (cx) => onDecide({ cx, block, action: "reject" }) },
      accept: { label: "Accept", tip: "Accept: stage this change", onClick: (cx) => onDecide({ cx, block, action: "accept" }) },
      isDisabled: state.agent ? this.isBusy(state.agent.address) : true,
      onHover: (isHovered, cx) => {
        const next = isHovered ? block.id : state.hoveredBlock === block.id ? null : state.hoveredBlock;
        if (next === state.hoveredBlock) return;
        state.hoveredBlock = next;
        cx.notify();
      },
    });
  }

  // tokens: the row's syntax tokens, a span each; null: plain text.
  /** @param {{ t: Colors, colors: SyntaxColors, row: DiffRow, isHovered: boolean, tokens: SyntaxToken[] | null }} params */
  diffRow({ t, colors, row, isHovered, tokens }) {
    const lineNo = row.kind === "-" ? row.oldNo : row.newNo;
    const tint = row.kind === "+" ? palette(t).success : palette(t).danger;
    return h_flex().flex_none().h(DIFF_ROW_HEIGHT).items_center().font_family(MONO_FONT).text_size(DIFF_TEXT_SIZE)
      .when(row.kind !== " ", (el) => el.bg(`${tint}${isHovered ? HOVER_TINT_ALPHA : TINT_ALPHA}`))
      .child(div().w(LINE_NO_WIDTH).flex_none().pr(6).text_right().text_color(t.dim).child(lineNo === null ? "" : String(lineNo)))
      .child(div().w(SIGN_WIDTH).flex_none().text_color(row.kind === " " ? t.dim : tint).child(row.kind === " " ? "" : row.kind))
      .child(this.diffRowText({ t, colors, row, tokens }));
  }

  // A row's text: one span per token; plain when no tokens. Both clip at the row's end, no ellipsis, so
  // a row ends the same with or without colors.
  /** @param {{ t: Colors, colors: SyntaxColors, row: DiffRow, tokens: SyntaxToken[] | null }} params */
  diffRowText({ t, colors, row, tokens }) {
    if (!tokens || tokens.length === 0) {
      return div().flex_1().min_w(0).overflow_hidden().whitespace_nowrap().text_color(row.kind === " " ? t.muted : t.foreground).child(row.text || " ");
    }
    return h_flex().flex_1().min_w(0).overflow_hidden()
      .children(tokens.map((token) => div().flex_none().whitespace_nowrap().text_color(token.kind ? colors[token.kind] : t.foreground).child(token.text)));
  }

  // The staged blocks of the agent's files, each with Undo (unstage).
  /** @param {{ t: Colors, agent: ReviewAgent, root: string, files: DiffFile[] }} params */
  acceptedSection({ t, agent, root, files }) {
    const rows = files.flatMap((file) => file.blocks.map((block) => ({ file, block })));
    if (rows.length === 0) return div();
    const isBusy = this.isBusy(agent.address);
    return this.decidedSection({
      t, id: "accepted", title: "Accepted", count: rows.length, note: "staged",
      rows: rows.map(({ file, block }) => this.decidedRow({
        t, id: `review-accepted-${block.id}`, isAccepted: true, path: file.path, line: block.newAt, symbol: file.hunks[block.hunk]?.symbol ?? "",
        add: block.newLines.length, del: block.oldLines.length, note: null, isBusy,
        onUndo: (cx) => this.apply({ cx, address: agent.address, root, action: "unstage", patch: toBlockPatch({ file, block, action: "unstage" }) }),
      })),
    });
  }

  // The blocks rejected in this session, each with Undo (put back); a stuck one says why.
  /** @param {{ t: Colors, agent: ReviewAgent, root: string }} params */
  rejectedSection({ t, agent, root }) {
    const list = state.rejected[agent.address] ?? [];
    if (list.length === 0) return div();
    const isBusy = this.isBusy(agent.address);
    return this.decidedSection({
      t, id: "rejected", title: "Rejected", count: list.length, note: "discarded",
      rows: list.map((rejected, index) => this.decidedRow({
        t, id: `review-rejected-${index}-${rejected.id}`, isAccepted: false, path: rejected.path, line: rejected.line, symbol: rejected.symbol,
        add: rejected.add, del: rejected.del, note: rejected.undoError, isBusy,
        onUndo: (cx) => this.handleUndoReject({ cx, address: agent.address, root, rejected }),
      })),
    });
  }

  /** @param {{ t: Colors, id: string, title: string, count: number, note: string, rows: ReturnType<ReviewView["decidedRow"]>[] }} params */
  decidedSection({ t, id, title, count, note, rows }) {
    const isFolded = state.foldedSections.has(id);
    return v_flex().id(`review-${id}`).flex_none().pt(10)
      .child(h_flex().id(`review-${id}-head`).flex_none().px(GUTTER).py(4).gap(6).items_center().cursor_pointer().text_size(11.5).text_color(t.muted)
        .hover((el) => el.text_color(t.foreground))
        .on_click((_e, cx) => {
          if (isFolded) state.foldedSections.delete(id);
          else state.foldedSections.add(id);
          cx.notify();
        })
        .child(svg(icon(isFolded ? "chevron-right" : "chevron")).size(10))
        .child(div().font_semibold().child(title))
        .child(div().font_family(MONO_FONT).text_size(11).child(String(count)))
        .child(div().text_color(t.dim).child(`· ${note}`)))
      .when(!isFolded, (el) => el.children(rows));
  }

  /**
   * @param {{ t: Colors, id: string, isAccepted: boolean, path: string, line: number, symbol: string, add: number, del: number,
   *   note: string | null, isBusy: boolean, onUndo: (cx: import("gpui-kit").Context) => void }} params
   */
  decidedRow({ t, id, isAccepted, path, line, symbol, add, del, note, isBusy, onUndo }) {
    const [, name] = splitPath(path);
    const mark = isAccepted ? palette(t).success : palette(t).danger;
    return h_flex().id(id).flex_none().h(DECIDED_ROW_HEIGHT).mx(GUTTER - 8).px(8).gap(8).items_center().rounded(6)
      .child(svg(icon(isAccepted ? "check" : "x")).size(12).flex_none().text_color(mark))
      .child(div().flex_none().max_w(160).truncate().font_family(MONO_FONT).text_size(11.5).text_color(t.foreground).tooltip(path).child(name))
      .child(div().flex_1().min_w(0).truncate().text_size(11.5).text_color(note ? palette(t).warning : t.dim)
        .child(note ?? (symbol ? `L${line} · ${symbol}` : `L${line}`)))
      .child(lineCounts({ t, add, del }))
      .child(div().id(`${id}-undo`).flex_none().text_size(11.5)
        .text_color(isBusy ? t.dim : t.accent)
        .when(!isBusy, (el) => el.cursor_pointer().hover((s) => s.underline()).on_click((_e, cx) => { cx.stop_propagation(); onUndo(cx); }))
        .tooltip(isAccepted ? "Undo: unstage this change" : "Undo: put this change back")
        .child("Undo"));
  }

  // With All files on: the files the agent did not edit, read-only.
  /** @param {{ t: Colors, agent: ReviewAgent, files: DiffFile[] }} params */
  othersSection({ t, agent, files }) {
    return v_flex().id("review-others").flex_none().pt(10)
      .child(div().px(GUTTER).pb(4).text_size(11).font_semibold().text_color(t.muted).child(`Not edited by ${agent.name} · read-only`))
      .children(files.map((file) => {
        return h_flex().id(`review-other-${file.path}`).flex_none().h(FILE_ROW_HEIGHT).mx(GUTTER - 8).px(8).gap(8).items_center()
          .child(statusLetter({ t, status: file.status }))
          .child(pathLabel({ t, path: file.path, nameColor: t.muted }))
          .child(lineCounts({ t, add: file.add, del: file.del }));
      }));
  }

  // Nothing left to review: every change decided, or none yet; what shows new edits, and the files others changed.
  /** @param {{ t: Colors, agent: ReviewAgent, hiddenCount: number, hasDecided: boolean }} params */
  noChanges({ t, agent, hiddenCount, hasDecided }) {
    const title = hasDecided ? "Every change decided" : "No changes to review";
    const body = hasDecided
      ? `New edits by ${agent.name} show up here.`
      : `${agent.name} has no uncommitted edits on ${agent.branch ?? "this branch"}. New edits show here as it saves them.`;
    return v_flex().id("review-none").flex_none().pt(48).px(GUTTER).gap(6).items_center()
      .child(svg(icon("diff")).size(EMPTY_ICON).text_color(t.dim))
      .child(div().text_size(13.5).font_medium().text_color(t.foreground).text_center().child(title))
      .child(div().text_size(12).text_color(t.dim).text_center().child(body))
      .when(hiddenCount > 0, (el) => el.child(div().id("review-show-all").pt(4).text_size(12).text_color(t.accent).cursor_pointer()
        .hover((s) => s.underline())
        .on_click((_e, cx) => { state.allFiles[agent.address] = true; state.dirty.add(agent.address); cx.notify(); })
        .child(`Show all files (${hiddenCount} changed by others)`)));
  }

  // The whole tab when there is nothing to show.
  /** @param {{ title: string, body: string }} params */
  empty({ title, body }) {
    const t = themeColors();
    return v_flex().id("review-empty").flex_1().min_h(0).px(GUTTER).gap(6).items_center().justify_center()
      .child(svg(icon("diff")).size(EMPTY_ICON).text_color(t.dim))
      .child(div().text_size(13.5).font_medium().text_color(t.foreground).text_center().child(title))
      .child(div().text_size(12).text_color(t.dim).text_center().child(body));
  }
}
