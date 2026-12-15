// The Review tab: the focused agent's edited files as a diff against what is staged, a ledger of files that fold
// open in place. It follows the focused agent and stays on it while the panel or a plain shell has
// focus. Rows are hand-drawn, as the Changes mod draws them.
import { div, svg } from "gpui-kit";
import { h_flex, v_flex, TextareaState } from "gpui-base";
import { agents, notify } from "herdr";
import { icon, palette, themeColors, MONO_FONT, GUTTER, DISABLED_OPACITY } from "../ui.js";
import { switchMark, button } from "../controls.js";
import { readFocusedTab, sendToAgent } from "../data.js";
import { getPanelSettings } from "../panel-data.js";
import { formatShortElapsed } from "../context/state.js";
import { formatClock } from "../row-action.js";
import { focusAgent } from "../actions.js";
import {
  nextAgent, filterFiles, countBlocks, toBlockPatch, toUndoPatch, toFilesPatch, needsRejectConfirm, toAnchor, findRow, locateAnchor, placeDrafts, toRowKey,
  toReviewMessage, pickReviewSend, settleReviewSend, toSendSummary, getSendStep, restoreReview, toBlockKey, findNewBlocks, getReviewBadge,
  lexLines, getSyntaxColors, shouldColorFile, toFileDiffKey,
} from "./state.js";
import { loadReview, loadSources, applyBlock, watchWorktree, readWorktreeFile } from "./client.js";
import { fileDiff, segmentedPair, commentComposer, draftCard, newPill, getNewColor } from "./diff-view.js";

/** @typedef {import("./state.js").DiffFile} DiffFile */
/** @typedef {import("./state.js").ReviewAgent} ReviewAgent */
/** @typedef {import("./client.js").ReviewLoad} ReviewLoad */
/** @typedef {import("./state.js").ChangeBlock} ChangeBlock */
/** @typedef {import("./state.js").ApplyAction} ApplyAction */
/** @typedef {import("./state.js").DiffRow} DiffRow */
/** @typedef {import("./state.js").CommentAnchor} CommentAnchor */
/** @typedef {import("./state.js").DraftComment} DraftComment */
// A rejected block, kept for Undo and for the agent ("Rejected, don't redo"). patch: the block with
// the lines around it, put back by Undo. undoError: why the last Undo failed ("can't undo, file
// changed" when the lines around it changed), null when none did. isSent: a review named it already.
/**
 * @typedef {{ id: string, path: string, line: number, symbol: string, add: number, del: number, patch: string, undoError: string | null,
 *   isSent: boolean }} RejectedBlock
 */
/** @typedef {import("./client.js").ApplyResult} ApplyResult */
// A review on its way: its message, its summary ("2 comments · 1 rejected") and the drafts and rejected blocks it carries.
/** @typedef {{ text: string, summary: string, sent: { drafts: DraftComment[], rejected: RejectedBlock[] } }} ReviewSend */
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
const CANT_UNDO = "can't undo, file changed";
const DECIDED_ROW_HEIGHT = 26;
// A Reject that asks first waits this long for the second click.
const CONFIRM_MS = 4000;
const CONFIRM_LABEL = "Click again";
const FILE_BUTTON_SIZE = 22;
const PATH_NAME_MAX_WIDTH = 260;
// The send preview and the last sent message scroll past this height.
const SEND_TEXT_MAX_HEIGHT = 160;
// The "n new" chip's hover: its blue at about 10%.
const NEW_HOVER_ALPHA = "1a";
// A banner's tint: its color at about 10%.
const BANNER_ALPHA = "1a";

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
  // Draft comments per agent, oldest first.
  /** @type {Record<string, DraftComment[]>} */
  drafts: {},
  draftSeq: 0,
  // The worktree texts of files with drafts, per agent and path, read after each read of the diff; null: gone.
  /** @type {Record<string, Record<string, string | null>>} */
  fileTexts: {},
  // The open comment box: its agent, the row first clicked (a shift-click extends from it) and its anchor.
  /** @type {{ address: string, from: { side: CommentAnchor["side"], line: number }, anchor: CommentAnchor } | null} */
  composer: null,
  // Agents a review is being sent to.
  /** @type {Set<string>} */
  sending: new Set(),
  // Each agent's last sent review: when, what it said, and its summary.
  /** @type {Record<string, { at: number, text: string, summary: string }>} */
  lastSent: {},
  // Reviews waiting for their agent's turn to end, by address; their drafts are out of the list until sent or cancelled.
  /** @type {Record<string, { agent: ReviewAgent, review: ReviewSend }>} */
  queued: {},
  // Agents whose last send hc refused as blocked, though their status said otherwise: the blocked banner
  // shows, Send still retries. Cleared by a sent review, or once the status was blocked and left it
  // (the value: whether it was seen blocked since).
  /** @type {Record<string, boolean>} */
  refusedBlocked: {},
  // Each agent's last sent review in the action order (seq), and the agents waiting for a read that
  // started after it to take the keys of their pending blocks from.
  /** @type {Record<string, number>} */
  sentSeq: {},
  /** @type {Set<string>} */
  awaitingKeys: new Set(),
  // The keys of the blocks pending at each agent's last send (toBlockKey): blocks without one are new.
  /** @type {Record<string, Set<string>>} */
  seenKeys: {},
  // Agents whose list shows only the new blocks (the toolbar's "n new" chip).
  /** @type {Set<string>} */
  newOnly: new Set(),
  // Agents whose send preview or last sent message is folded open.
  /** @type {Set<string>} */
  previewOpen: new Set(),
  /** @type {Set<string>} */
  sentOpen: new Set(),
};

/** @param {{ set: Set<string>, key: string }} params */
const toggle = ({ set, key }) => {
  if (set.has(key)) set.delete(key);
  else set.add(key);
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
  add: block.newLines.length, del: block.oldLines.length, patch: toUndoPatch({ file, block }), undoError: null, isSent: false,
});

/** @param {{ address: string, entries: RejectedBlock[] }} params */
const keepRejected = ({ address, entries }) => {
  state.rejected[address] = [...(state.rejected[address] ?? []), ...entries];
};

export class ReviewView {
  // hub: the panel (main.js), whose keyboard and scroll the tab shares.
  /** @param {{ hub: import("../main.js").Panel }} params */
  constructor({ hub }) {
    this.hub = hub;
    // The comment box's text, made fresh for each comment (its placeholder names the agent).
    /** @type {import("gpui-base").TextareaState | null} */
    this.commentInput = null;
    this.isCommentFocused = false;
  }

  // The comment box has the keyboard: the panel's own keys stay off.
  isTyping() {
    return this.isCommentFocused && state.composer !== null && state.composer.address === state.agent?.address;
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

  // An agent's last read, filtered to the files it edited (all files without a transcript); null before a good read.
  /** @param {string} address */
  listed(address) {
    const load = state.loads[address];
    if (load?.status !== "success") return null;
    const isAll = this.isAll(address);
    const ignore = getPanelSettings().reviewIgnore;
    const filtered = filterFiles({ files: load.files, edited: load.edited, isAll, ignore });
    const staged = filterFiles({ files: load.staged, edited: load.edited, isAll: false, ignore }).files;
    return { load, isAll, staged, ...filtered };
  }

  // The followed agent's read, as listed.
  shown() {
    const agent = state.agent;
    const listed = agent ? this.listed(agent.address) : null;
    return agent && listed ? { agent, ...listed } : null;
  }

  // The tab's badge: the blocks new since the last send (isNew, blue), else every change block still to review.
  badge() {
    const shown = this.shown();
    if (!shown) return { count: 0, isNew: false };
    return getReviewBadge({ files: shown.files, seenKeys: state.seenKeys[shown.agent.address] ?? null });
  }

  // The keys of an agent's pending blocks in its last read, as the list filters them.
  /** @param {string} address @returns {Set<string>} */
  pendingKeys(address) {
    const files = this.listed(address)?.files ?? [];
    return new Set(files.flatMap((file) => file.blocks.map((block) => toBlockKey({ path: file.path, block }))));
  }

  // A refused-as-blocked agent whose status was blocked and left it: the prompt was answered, the banner goes.
  clearRefusedBlocked() {
    for (const [address, hasSeenBlocked] of Object.entries(state.refusedBlocked)) {
      const isBlocked = agents().find((a) => a.address === address)?.status === "blocked";
      if (isBlocked) state.refusedBlocked[address] = true;
      else if (hasSeenBlocked) delete state.refusedBlocked[address];
    }
  }

  // The comment box closes once its last row left the followed agent's list (decided, gone, or its file folded).
  dropLostComposer() {
    const open = state.composer;
    const shown = this.shown();
    if (!open || !shown || shown.agent.address !== open.address) return;
    const { path, side, end } = open.anchor;
    const file = shown.files.find((f) => f.path === path);
    const isFolded = state.foldedFiles.has(toFileKey({ address: open.address, path }));
    if (file && !isFolded && findRow({ file, side, line: end })) return;
    this.closeComposer();
  }

  // Every panel tick: follow the focused agent, and read its worktree when it changed or is due.
  /** @param {{ cx: import("gpui-kit").Context, isShown: boolean }} params */
  tick({ cx, isShown }) {
    this.sendQueued(cx);
    this.clearRefusedBlocked();
    const agent = this.follow();
    this.dropLostComposer();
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
        if (state.awaitingKeys.has(address) && seq > (state.sentSeq[address] ?? 0)) {
          state.awaitingKeys.delete(address);
          state.seenKeys[address] = this.pendingKeys(address);
        }
        if (load.status === "success") {
          this.watch({ cx, root: load.root, address });
          await this.readDraftFiles({ address, root: load.root });
        }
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

  // The worktree text of each file a draft is on, for the outdated check.
  /** @param {{ address: string, root: string }} params */
  async readDraftFiles({ address, root }) {
    const paths = [...new Set((state.drafts[address] ?? []).filter((d) => d.anchor.side === "new").map((d) => d.anchor.path))];
    /** @type {Record<string, string | null>} */
    const texts = {};
    for (const path of paths) texts[path] = await readWorktreeFile({ root, path });
    state.fileTexts[address] = texts;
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

  // The pointer on a block's control outlines its rows; off it, the outline goes unless another took it.
  /** @param {{ block: ChangeBlock, isHovered: boolean, cx: import("gpui-kit").Context }} params */
  handleHoverBlock({ block, isHovered, cx }) {
    const next = isHovered ? block.id : state.hoveredBlock === block.id ? null : state.hoveredBlock;
    if (next === state.hoveredBlock) return;
    state.hoveredBlock = next;
    cx.notify();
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

  // A row clicked: the comment box opens on it. Shift-click extends the open box's range to it, in the same file.
  /** @param {{ cx: import("gpui-kit").Context, agent: ReviewAgent, file: DiffFile, row: DiffRow, isShift: boolean }} params */
  handleRowClick({ cx, agent, file, row, isShift }) {
    const open = state.composer;
    if (isShift && open && open.address === agent.address && open.anchor.path === file.path) {
      const from = findRow({ file, ...open.from }) ?? row;
      state.composer = { ...open, anchor: toAnchor({ file, from, to: row }) };
      return;
    }
    const anchor = toAnchor({ file, from: row, to: row });
    const isSameAgent = open?.address === agent.address;
    state.composer = { address: agent.address, from: { side: anchor.side, line: anchor.start }, anchor };
    // The box moves to the clicked row with what was typed in it; a new one only for another agent (its placeholder names it).
    if (isSameAgent && this.commentInput) {
      this.commentInput.focus();
      return;
    }
    const old = this.commentInput;
    const input = TextareaState.new({ placeholder: `What should ${agent.name} change?` });
    input.on("change", (_e, cx) => cx.notify());
    input.on("submit", (_e, cx) => { this.handleAddDraft(); cx.notify(); });
    input.on("focus", (_e, cx) => { this.isCommentFocused = true; cx.notify(); });
    // The old box's blur can come after the new one's focus: only the shown box counts.
    input.on("blur", (_e, cx) => { if (this.commentInput === input) this.isCommentFocused = false; cx.notify(); });
    this.commentInput = input;
    input.focus();
    // Freed once its blur went by.
    if (old) cx.spawn(async (cx) => { await cx.sleep(0); old.release(); });
  }

  // Add to review (or ⌘↵): the comment becomes a draft under its row.
  handleAddDraft() {
    const open = state.composer;
    const text = this.commentInput?.value().trim() ?? "";
    if (!open || !text) return;
    const draft = { id: `draft-${++state.draftSeq}`, anchor: open.anchor, text };
    state.drafts[open.address] = [...(state.drafts[open.address] ?? []), draft];
    this.closeComposer();
  }

  // Cancel, Esc, Add, or its row gone: the box closes empty, and the panel takes the keyboard back if the box had it.
  closeComposer() {
    const hadFocus = this.isCommentFocused;
    state.composer = null;
    this.commentInput?.set_value("");
    this.commentInput?.blur();
    this.isCommentFocused = false;
    if (hadFocus) this.hub.handle.focus();
  }

  /** @param {{ address: string, id: string }} params */
  handleDeleteDraft({ address, id }) {
    state.drafts[address] = (state.drafts[address] ?? []).filter((d) => d.id !== id);
  }

  // The composer's Send now: the comment becomes a draft and goes alone; a failed send leaves the draft.
  /** @param {{ cx: import("gpui-kit").Context, agent: ReviewAgent }} params */
  handleSendComposer({ cx, agent }) {
    const before = state.drafts[agent.address]?.length ?? 0;
    this.handleAddDraft();
    const added = state.drafts[agent.address]?.[before];
    if (added) this.handleSend({ cx, agent, draftId: added.id });
  }

  // What a send carries and its message: every draft and the rejected blocks not named yet, or (draftId) one draft.
  /** @param {{ agent: ReviewAgent, draftId: string | null }} params @returns {ReviewSend} */
  toSend({ agent, draftId }) {
    const sent = pickReviewSend({ drafts: state.drafts[agent.address] ?? [], rejected: state.rejected[agent.address] ?? [], draftId });
    const files = this.shown()?.files ?? [];
    const drafts = sent.drafts.map((draft) => {
      const located = this.locateDraft({ address: agent.address, draft, files });
      return { draft: { ...draft, anchor: located.anchor }, isOutdated: located.isOutdated };
    });
    const text = toReviewMessage({ branch: agent.branch, drafts, rejected: sent.rejected });
    return { sent, text, summary: toSendSummary({ comments: sent.drafts.length, rejected: sent.rejected.length }) };
  }

  // Send now is off while a send goes, a review is queued (Send to agent re-queues with it) or the agent is blocked or gone.
  /** @param {string} address */
  canSendNow(address) {
    const step = getSendStep({ status: agents().find((a) => a.address === address)?.status ?? null });
    return !state.sending.has(address) && !state.queued[address] && (step === "send" || step === "queue");
  }

  // A draft's anchor where its text is now, and whether it is outdated.
  /** @param {{ address: string, draft: DraftComment, files: DiffFile[] }} params */
  locateDraft({ address, draft, files }) {
    const fileText = state.fileTexts[address]?.[draft.anchor.path];
    return locateAnchor({ anchor: draft.anchor, fileText, file: files.find((f) => f.path === draft.anchor.path) });
  }

  // Send to agent (or a draft's Send now), by the agent's status: idle or done, it goes now; working,
  // it waits in the queue; blocked, nothing goes and the drafts stay (the banner says why).
  /** @param {{ cx: import("gpui-kit").Context, agent: ReviewAgent, draftId: string | null }} params */
  handleSend({ cx, agent, draftId }) {
    const { address } = agent;
    if (state.sending.has(address)) return;
    const step = getSendStep({ status: agents().find((a) => a.address === address)?.status ?? null });
    switch (step) {
      case "send": {
        const review = this.toSend({ agent, draftId });
        if (review.sent.drafts.length + review.sent.rejected.length > 0) this.deliver({ cx, agent, review, isQueued: false });
        return;
      }
      case "queue": return this.handleQueue({ agent, draftId });
      case "hold": return;
      case "fail": {
        notify({ title: `Did not send the review to ${agent.name}`, body: "Its terminal is gone. The drafts are kept.", level: "warning" });
        return;
      }
      default: {
        /** @type {never} */
        const unknownStep = step;
        return unknownStep;
      }
    }
  }

  // Queue for agent: the review leaves the list and waits for the agent's turn to end. Queuing again
  // puts the waiting one back first, so one review carries everything.
  /** @param {{ agent: ReviewAgent, draftId: string | null }} params */
  handleQueue({ agent, draftId }) {
    const { address } = agent;
    this.handleCancelQueued(address);
    const review = this.toSend({ agent, draftId });
    if (review.sent.drafts.length + review.sent.rejected.length === 0) return;
    const next = settleReviewSend({ drafts: state.drafts[address] ?? [], rejected: state.rejected[address] ?? [], sent: review.sent, isSent: true });
    state.drafts[address] = next.drafts;
    state.rejected[address] = next.rejected;
    state.queued[address] = { agent, review };
  }

  // The queued banner's Cancel (or a queued send refused): its drafts back, its rejected blocks not named.
  /** @param {string} address */
  handleCancelQueued(address) {
    const queued = state.queued[address];
    if (!queued) return;
    delete state.queued[address];
    const back = restoreReview({ drafts: state.drafts[address] ?? [], rejected: state.rejected[address] ?? [], sent: queued.review.sent });
    state.drafts[address] = back.drafts;
    state.rejected[address] = back.rejected;
  }

  // Every tick: a queued review goes once its agent is idle or done; it comes back if the agent closed.
  /** @param {import("gpui-kit").Context} cx */
  sendQueued(cx) {
    for (const [address, { agent, review }] of Object.entries(state.queued)) {
      if (state.sending.has(address)) continue;
      const step = getSendStep({ status: agents().find((a) => a.address === address)?.status ?? null });
      if (step === "send") {
        delete state.queued[address];
        this.deliver({ cx, agent, review, isQueued: true });
      } else if (step === "fail") {
        this.handleCancelQueued(address);
        notify({ title: `Did not send the review to ${agent.name}`, body: "Its terminal is gone. The drafts are back.", level: "warning" });
      }
    }
  }

  // One review into the agent's terminal, the focus left where it is. Sent: its drafts clear and its
  // rejected blocks count as named (a queued one's were already out). Failed: everything stays (a queued
  // one's come back); refused as blocked, the banner says so, else a toast says why.
  /** @param {{ cx: import("gpui-kit").Context, agent: ReviewAgent, review: ReviewSend, isQueued: boolean }} params */
  deliver({ cx, agent, review, isQueued }) {
    const { address } = agent;
    state.sending.add(address);
    cx.spawn(async (cx) => {
      try {
        const r = await sendToAgent({ terminal: address, text: review.text });
        const lists = { drafts: state.drafts[address] ?? [], rejected: state.rejected[address] ?? [] };
        const isSent = r.status === "success";
        // A queued review's lists changed when it was queued: a failure puts them back, a success leaves them.
        const next = isQueued
          ? (isSent ? lists : restoreReview({ ...lists, sent: review.sent }))
          : settleReviewSend({ ...lists, sent: review.sent, isSent });
        state.drafts[address] = next.drafts;
        state.rejected[address] = next.rejected;
        if (r.status === "success") {
          state.lastSent[address] = { at: Date.now(), text: review.text, summary: review.summary };
          delete state.refusedBlocked[address];
          state.newOnly.delete(address);
          // The new-block keys come from the first read that started after this send (the last one may be 10s old).
          state.sentSeq[address] = ++state.seq;
          state.awaitingKeys.add(address);
          state.dirty.add(address);
          state.previewOpen.delete(address);
        } else if (r.reason === "blocked") {
          state.refusedBlocked[address] = false;
        } else {
          notify({ title: `Did not send the review to ${agent.name}`, body: r.message, level: "warning" });
        }
      } finally {
        state.sending.delete(address);
        cx.notify();
      }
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
    const drafts = state.drafts[agent.address] ?? [];
    const placed = placeDrafts({ drafts, files: shown.files, fileTexts: state.fileTexts[agent.address] });
    const newBlocks = findNewBlocks({ files: shown.files, seenKeys: state.seenKeys[agent.address] ?? null });
    const isNewOnly = newBlocks.size > 0 && state.newOnly.has(agent.address);
    // The "n new" filter keeps the files with drafts or the open comment box too.
    /** @param {DiffFile} file */
    const isKept = (file) => file.blocks.some((block) => newBlocks.has(block.id)) || drafts.some((d) => d.anchor.path === file.path)
      || (state.composer?.address === agent.address && state.composer.anchor.path === file.path);
    const listed = isNewOnly ? shown.files.filter(isKept) : shown.files;
    return v_flex().id("review").flex_1().min_h(0)
      .child(this.header({ t, agent, info, isAll: shown.isAll, hasTranscript: load.edited !== null }))
      .child(h_flex().id("review-toolbar").flex_none().h(TOOLBAR_HEIGHT).px(GUTTER).gap(6).items_center().border_t(1).border_b(1).border_color(t.border)
        .child(div().font_semibold().text_color(t.foreground).child(String(blocks)))
        .child(div().text_color(t.foreground).child(blocks === 1 ? "change" : "changes"))
        .child(div().text_color(t.dim).child(`in ${shown.files.length} ${shown.files.length === 1 ? "file" : "files"}`))
        .when(newBlocks.size > 0, (el) => el.child(this.newChip({ t, address: agent.address, count: newBlocks.size, isOn: isNewOnly })))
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
        .children(listed.flatMap((file) => this.fileSection({ t, colors, agent, root: load.root, file, placed, newBlocks, isNewOnly })))
        .when(placed.loose.length > 0, (el) => el.child(this.looseDrafts({ t, agent, drafts: placed.loose })))
        .child(this.acceptedSection({ t, agent, root: load.root, files: shown.staged }))
        .child(this.rejectedSection({ t, agent, root: load.root }))
        .when(shown.others.length > 0, (el) => el.child(this.othersSection({ t, agent, files: shown.others }))))
      .child(this.sendBar({ t, agent, info }));
  }

  // The tab's foot: the last sent review (folds open to its message), the queued or blocked banner,
  // then what the next review carries (folds open to a preview) and Send to agent (Queue for agent
  // while the agent works; off while it is blocked). Nothing to send, queued or sent: no foot.
  /** @param {{ t: Colors, agent: ReviewAgent, info: import("herdr").AgentInfo | undefined }} params */
  sendBar({ t, agent, info }) {
    const { address } = agent;
    const next = this.toSend({ agent, draftId: null });
    const hasNext = next.summary !== "";
    const last = state.lastSent[address];
    const queued = state.queued[address];
    if (!hasNext && !last && !queued) return div();
    const step = getSendStep({ status: info?.status ?? null });
    const isBlocked = step === "hold" || address in state.refusedBlocked;
    const isSending = state.sending.has(address);
    const isPreviewOpen = hasNext && state.previewOpen.has(address);
    const isSentOpen = Boolean(last) && state.sentOpen.has(address);
    /** @param {{ id: string, text: string }} params */
    const message = ({ id, text }) => div().id(id).flex_none().max_h(SEND_TEXT_MAX_HEIGHT).mx(GUTTER).mb(6).px(8).py(6).rounded(6).border(1).border_color(t.border)
      .bg(t.background).overflow_y_scrollbar().font_family(MONO_FONT).text_size(11).text_color(t.muted).child(text);
    return v_flex().id("review-send").flex_none().border_t(1).border_color(t.border).bg(t.raised)
      .when(Boolean(last), (el) => el
        .child(h_flex().id("review-sent").flex_none().h(DECIDED_ROW_HEIGHT).px(GUTTER).gap(6).items_center().cursor_pointer().text_size(11.5).text_color(t.dim)
          .hover((s) => s.text_color(t.foreground))
          .on_click((_e, cx) => { toggle({ set: state.sentOpen, key: address }); cx.notify(); })
          .child(svg(icon(isSentOpen ? "chevron" : "chevron-right")).size(10).flex_none())
          .child(svg(icon("check")).size(12).flex_none().text_color(palette(t).success))
          .child(div().min_w(0).truncate().child(last ? `Sent to ${agent.name} at ${formatClock({ at: last.at, now: Date.now() })} · ${last.summary}` : "")))
        .when(isSentOpen, (el) => el.child(message({ id: "review-sent-text", text: last?.text ?? "" }))))
      .when(Boolean(queued), (el) => el.child(this.banner({
        t, id: "review-queued", color: t.accent, title: `Queued for ${agent.name}`, body: `Sends when its turn ends · ${queued?.review.summary ?? ""}`,
        action: { label: "Cancel", onClick: () => this.handleCancelQueued(address) },
      })))
      .when(isBlocked && (hasNext || Boolean(queued)), (el) => el.child(this.banner({
        t, id: "review-blocked", color: palette(t).warning, title: `${agent.name} is waiting on a permission prompt`,
        body: "Your draft is kept. Answer the prompt, then send.",
        action: { label: "Open pane", onClick: () => { if (info) focusAgent(info); } },
      })))
      .when(hasNext, (el) => el
        .when(isPreviewOpen, (el) => el.child(message({ id: "review-send-preview", text: next.text })))
        .child(h_flex().flex_none().px(GUTTER).py(8).gap(8).items_center()
          .child(h_flex().id("review-send-summary").flex_1().min_w(0).gap(6).items_center().cursor_pointer().text_size(12).text_color(t.muted)
            .hover((s) => s.text_color(t.foreground)).tooltip(isPreviewOpen ? "Hide the message" : "Preview the message")
            .on_click((_e, cx) => { toggle({ set: state.previewOpen, key: address }); cx.notify(); })
            .child(svg(icon(isPreviewOpen ? "chevron" : "chevron-right")).size(10).flex_none())
            .child(div().min_w(0).truncate().child(next.summary)))
          .child(this.sendButton({ agent, step, isSending }))));
  }

  // Send to agent; Queue for agent while it works; off while its status is blocked or it is gone.
  // After hc refused a send as blocked it stays on, so Send retries once the prompt is answered.
  /** @param {{ agent: ReviewAgent, step: import("./state.js").SendStep, isSending: boolean }} params */
  sendButton({ agent, step, isSending }) {
    const id = "review-send-button";
    if (isSending) return button({ id, label: "Sending…", variant: "busy" });
    const label = step === "queue" ? "Queue for agent" : "Send to agent";
    const isOff = step === "hold" || step === "fail";
    return button({ id, label, variant: isOff ? "normal" : "primary", onClick: isOff ? null : (cx) => this.handleSend({ cx, agent, draftId: null }) })
      .when(isOff, (el) => el.opacity(DISABLED_OPACITY));
  }

  // A banner over the send row: a colored edge, its title and line, and one action.
  /**
   * @param {{ t: Colors, id: string, color: `#${string}`, title: string, body: string,
   *   action: { label: string, onClick: (cx: import("gpui-kit").Context) => void } }} params
   */
  banner({ t, id, color, title, body, action }) {
    return h_flex().id(id).flex_none().mx(GUTTER).mt(8).px(10).py(6).gap(8).items_center().rounded(6).border(1).border_color(color).bg(`${color}${BANNER_ALPHA}`)
      .child(v_flex().flex_1().min_w(0).gap(2)
        .child(div().min_w(0).truncate().text_size(12).font_medium().text_color(t.foreground).child(title))
        .child(div().min_w(0).truncate().text_size(11.5).text_color(t.muted).child(body)))
      .child(div().id(`${id}-action`).flex_none().text_size(12).text_color(color).cursor_pointer().hover((s) => s.underline())
        .on_click((_e, cx) => { action.onClick(cx); cx.notify(); })
        .child(action.label));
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

  // The toolbar's "n new" chip: shows only the blocks new since the last send, or everything again.
  /** @param {{ t: Colors, address: string, count: number, isOn: boolean }} params */
  newChip({ t, address, count, isOn }) {
    const color = getNewColor(t);
    return div().id("review-new-only").flex_none().h(20).px(8).flex().items_center().rounded(10).border(1).border_color(color).text_size(11).font_medium()
      .cursor_pointer().tooltip(isOn ? "Show every change" : "Show only the changes new since the last send")
      .when(isOn, (el) => el.bg(color).text_color(t.background))
      .when(!isOn, (el) => el.text_color(color).hover((s) => s.bg(`${color}${NEW_HOVER_ALPHA}`)))
      .on_click((_e, cx) => { toggle({ set: state.newOnly, key: address }); cx.notify(); })
      .child(`${count} new`);
  }

  // A file's row, the drafts whose row left its diff, then its diff when open.
  /**
   * @param {{ t: Colors, colors: SyntaxColors, agent: ReviewAgent, root: string, file: DiffFile, placed: ReturnType<typeof placeDrafts>, newBlocks: Set<string>,
   *   isNewOnly: boolean }} params
   */
  fileSection({ t, colors, agent, root, file, placed, newBlocks, isNewOnly }) {
    const newCount = file.blocks.filter((block) => newBlocks.has(block.id)).length;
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
      .when(newCount > 0, (el) => el.child(newPill({ t, count: newCount })))
      .child(div().flex_none().px(6).rounded(8).bg(t.raised).font_family(MONO_FONT).text_size(10.5).text_color(t.muted).child(String(file.blocks.length)))
      .child(lineCounts({ t, add: file.add, del: file.del }))
      // A binary file has no blocks to stage or discard here.
      .when(file.blocks.length > 0, (el) => el
        .child(this.fileButton({ t, file, action: "reject", onClick: (cx) => this.handleDecideMany({ cx, address: agent.address, root, files: [file], action: "reject", scope: "file" }) }))
        .child(this.fileButton({ t, file, action: "accept", onClick: (cx) => this.handleDecideMany({ cx, address: agent.address, root, files: [file], action: "accept", scope: "file" }) })));
    const leftDrafts = (placed.byFile.get(file.path) ?? []).map((draft) => this.draftCard({ t, agent, draft, file }));
    const fileDrafts = leftDrafts.length > 0 ? [v_flex().id(`review-file-drafts-${file.path}`).flex_none().mx(GUTTER - 8).children(leftDrafts)] : [];
    if (!isOpen) return [row, ...fileDrafts];
    const composer = state.composer?.address === agent.address && state.composer.anchor.path === file.path ? state.composer : null;
    const isColored = shouldColorFile({ path: file.path, isOn: getPanelSettings().shouldShowSyntaxColors });
    const lines = isColored ? state.sources[toSourceKey({ root, path: file.path })]?.lines ?? null : null;
    return [row, ...fileDrafts, fileDiff({
      t, colors, lines, file, hoveredBlock: state.hoveredBlock, isDisabled: this.isBusy(agent.address), selection: composer?.anchor ?? null, newBlocks, isNewOnly,
      onDecide: ({ cx, block, action }) => this.handleDecide({ cx, address: agent.address, root, file, block, action }),
      onHoverBlock: ({ block, isHovered, cx }) => this.handleHoverBlock({ block, isHovered, cx }),
      onRowClick: ({ cx, row, isShift }) => this.handleRowClick({ cx, agent, file, row, isShift }),
      belowRow: (row) => this.belowRow({ t, agent, file, row, placed, composer }),
    })];
  }

  // Under a row: the drafts on its line, then the comment box when its range ends there.
  /**
   * @param {{ t: Colors, agent: ReviewAgent, file: DiffFile, row: DiffRow, placed: ReturnType<typeof placeDrafts>,
   *   composer: typeof state.composer }} params
   */
  belowRow({ t, agent, file, row, placed, composer }) {
    const side = row.kind === "-" ? "old" : "new";
    const line = side === "old" ? row.oldNo : row.newNo;
    if (line === null) return [];
    const cards = (placed.byRow.get(toRowKey({ path: file.path, side, line })) ?? []).map((draft) => this.draftCard({ t, agent, draft, file }));
    const input = this.commentInput;
    if (!composer || !input || composer.anchor.side !== side || composer.anchor.end !== line) return cards;
    return [...cards, commentComposer({
      t, anchor: composer.anchor, input, isFocused: this.isCommentFocused,
      onQuick: (text) => { input.set_value(text); input.focus(); },
      onCancel: () => this.closeComposer(),
      onAdd: () => this.handleAddDraft(),
      onSendNow: this.canSendNow(agent.address) ? (cx) => this.handleSendComposer({ cx, agent }) : null,
    })];
  }

  /** @param {{ t: Colors, agent: ReviewAgent, draft: DraftComment, file: DiffFile | undefined }} params */
  draftCard({ t, agent, draft, file }) {
    return draftCard({
      t, draft, isOutdated: this.locateDraft({ address: agent.address, draft, files: file ? [file] : [] }).isOutdated,
      onDelete: () => this.handleDeleteDraft({ address: agent.address, id: draft.id }),
      onSendNow: this.canSendNow(agent.address) ? (cx) => this.handleSend({ cx, agent, draftId: draft.id }) : null,
    });
  }

  // Drafts on files no longer listed (decided or reverted): still kept and sent.
  /** @param {{ t: Colors, agent: ReviewAgent, drafts: DraftComment[] }} params */
  looseDrafts({ t, agent, drafts }) {
    return v_flex().id("review-loose-drafts").flex_none().pt(10)
      .child(div().px(GUTTER).pb(4).text_size(11).font_semibold().text_color(t.muted).child("Drafts on files no longer listed"))
      .child(v_flex().mx(GUTTER - 8).children(drafts.map((draft) => this.draftCard({ t, agent, draft, file: undefined }))));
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
