// Render-check scenes of the keyboard tree and multi-select (slice 2.6), spread into parts/scenes.js.
// All on the demo world: the comp's three tabs with Omnia redesign shown and the Sections sidebar,
// then the keyboard on a row (its ring), a selection with its bar, or ⇧F10's menu under a row.
import { openTeam } from "../model/tabs.js";
import { getStoreDefault } from "../store.js";
import { closeRowMenu } from "../io/rowActions.js";
import { askTreeFocus, writeSelection } from "../io/tree.js";
import { NO_SELECTION } from "../model/treeNav.js";

/** @typedef {import("./scenes.js").SceneTools} SceneTools */

/** @param {SceneTools} tools @param {{ side?: string }} [opts] */
const base = ({ run, writeStore }, { side = "sections" } = {}) => {
  closeRowMenu();
  writeStore({ name: "collapsed", value: false });
  writeStore({ name: "right", value: "overview" });
  run("layout.select", { stack: "side", child: "sidebar" });
  run("layout.resize", { id: "side", px: 272 });
  run("layout.show", { id: "right" });
  run("layout.select", { stack: "stage-body", child: "term" });
  const state = ["t41", "t51", "t61"].reduce((s, root) => openTeam({ ...s, root }), { tabs: /** @type {any[]} */ ([]), active: null });
  writeStore({ name: "fold", value: getStoreDefault("fold") });
  writeStore({ name: "tabs", value: state.tabs });
  writeStore({ name: "active", value: "team:t41" });
  writeStore({ name: "toasts", value: [] });
  writeStore({ name: "side", value: side });
  writeStore({ name: "lens", value: "spaces" });
  writeStore({ name: "seenDemo", value: null });
  writeStore({ name: "menuDemo", value: {} });
  writeStore({ name: "renaming", value: null });
  writeSelection(NO_SELECTION);
};

// The keyboard on 2 · clean-view: the 2px lavender ring inside the row.
/** @param {SceneTools} tools */
const treeFocus = (tools) => {
  base(tools);
  askTreeFocus({ key: "ag-t43" });
};

// The keyboard on the gh44-theme group head (a head takes the ring too).
/** @param {SceneTools} tools */
const treeFocusHead = (tools) => {
  base(tools);
  askTreeFocus({ key: "as-theme" });
};

// Three agents of Omnia redesign selected (⌘-click audit, ⇧-click task-doc) and the bar.
/** @param {SceneTools} tools */
const multiSelect = (tools) => {
  base(tools);
  writeSelection({ ids: ["t42", "t43", "t44"], anchor: "t42" });
};

// Merged: the bar has no Move.
/** @param {SceneTools} tools */
const multiSelectMerged = (tools) => {
  base(tools, { side: "merged" });
  writeSelection({ ids: ["t52", "t53"], anchor: "t52" });
};

// ⇧F10 on 1 · audit: its row menu opens under the row, left edges lined up.
/** @param {SceneTools} tools */
const treeMenu = (tools) => {
  base(tools);
  askTreeFocus({ key: "ag-t42", isMenu: true });
};

// Round 5 item 5: a child of 2 · clean-view, so the demo team shows three generations on lines.
const GRANDCHILD = {
  address: "t49", name: "readview", parent: "t43", state: "live", status: "working", report: null, status_ms: null, turn: 1,
  labels: { "omnia.n": "1" }, program: { agent: true },
};

// Round 5: a worktree space of gh44-omnia (omnia-work's), with a lead and two children, so the tree
// shows space > worktree > lead > children (r5-tree-original-omnia.png).
const WORKTREE = { id: "demo-wt", index: 5, name: "tree-lines", branch: "tree-lines", machine: null, parent: "omnia" };
/** @param {{ address: string, name: string, parent?: string, n?: number, status: string }} p */
const worktreeAgent = ({ address, name, parent, n, status }) => ({
  address, name, parent: parent ?? null, state: "live", status, report: null, status_ms: null, turn: 1, program: { agent: true },
  labels: { "herdr.space": WORKTREE.id, ...(n ? { "omnia.n": String(n) } : { "omnia.role": "lead" }) },
});
const WORKTREE_TEAM = [
  { ...worktreeAgent({ address: "t90", name: "Tree lines", status: "working" }), newSpace: WORKTREE },
  worktreeAgent({ address: "t91", name: "guides", parent: "t90", n: 1, status: "working" }),
  worktreeAgent({ address: "t92", name: "crown", parent: "t90", n: 2, status: "idle" }),
];

// Round 5 item 5 (r5-tree-original-omnia.png): Merged with a grandchild and the worktree space,
// 1 · guides on the stage (its row current) and 3 · task-doc under the pointer: the fills start
// right of the lines.
/** @param {SceneTools} tools @param {{ side?: string }} [opts] */
const treeLines = (tools, { side = "merged" } = {}) => {
  base(tools, { side });
  const next = openTeam({ tabs: [], active: null, root: "t90", focus: "t91" });
  tools.writeStore({ name: "tabs", value: next.tabs });
  tools.writeStore({ name: "active", value: next.active });
  tools.writeStore({ name: "nwDemo", value: [GRANDCHILD, ...WORKTREE_TEAM] });
  tools.writeStore({ name: "hoverDemo", value: "ag-t44" });
  if (side === "sections") tools.writeStore({ name: "fold", value: { ...getStoreDefault("fold"), "sec:spaces": false } });
};

// Round 8 (the mark is the team): the worktree's lead idle, one sub agent needs you, one done. Folded,
// the lead's ring shows needs you under its crown and Omnia redesign's its team's; each space's
// square holds the white mark of the most urgent state under it. isWorktreeFolded: the worktree's
// row folds too and shows needs you in a ring at its end.
/** @param {SceneTools} tools @param {{ isWorktreeFolded?: boolean }} [opts] */
const treeRollup = (tools, { isWorktreeFolded = false } = {}) => {
  treeLines(tools);
  const statuses = { t90: "idle", t91: "blocked", t92: "done" };
  tools.writeStore({ name: "nwDemo", value: [GRANDCHILD, ...WORKTREE_TEAM.map((a) => ({ ...a, status: statuses[/** @type {keyof typeof statuses} */ (a.address)] }))] });
  tools.writeStore({ name: "hoverDemo", value: null });
  tools.writeStore({ name: "fold", value: { ...getStoreDefault("fold"), "ld:t90": true, "ld:t41": true, ...(isWorktreeFolded ? { [`sp:${WORKTREE.id}`]: true } : {}) } });
};

// Folded with every agent idle, a group says nothing: the worktree's row has no ring at its end and
// the quiet space's square no ring in it.
/** @type {{ id: string, index: number, name: string, branch: string, machine: string | null }} */
const QUIET_SPACE = { id: "demo-quiet", index: 6, name: "quiet", branch: "main", machine: null };
/** @type {Record<string, unknown>} */
const QUIET_AGENT = {
  address: "t95", name: "Resting", parent: null, state: "live", status: "idle", report: null, status_ms: null, turn: 1, program: { agent: true },
  labels: { "herdr.space": QUIET_SPACE.id, "omnia.role": "lead" }, newSpace: QUIET_SPACE,
};
/** @param {SceneTools} tools */
const treeRollupIdle = (tools) => {
  treeRollup(tools, { isWorktreeFolded: true });
  tools.writeStore({ name: "nwDemo", value: [GRANDCHILD, ...WORKTREE_TEAM.map((a) => ({ ...a, status: "idle" })), QUIET_AGENT] });
  tools.writeStore({ name: "fold", value: { ...getStoreDefault("fold"), "ld:t90": true, "ld:t41": true, [`sp:${WORKTREE.id}`]: true, [`sp:${QUIET_SPACE.id}`]: true } });
};

/** @type {Record<string, (tools: SceneTools) => void>} */
export const TREE_SCENES = {
  "tree-rollup": treeRollup,
  "tree-rollup-light": treeRollup,
  "tree-rollup-worktree": (tools) => treeRollup(tools, { isWorktreeFolded: true }),
  "tree-rollup-idle": treeRollupIdle,
  "tree-lines": treeLines,
  "tree-lines-light": treeLines,
  "tree-lines-sections": (tools) => treeLines(tools, { side: "sections" }),
  "tree-lines-sections-light": (tools) => treeLines(tools, { side: "sections" }),
  "tree-focus": treeFocus,
  "tree-focus-light": treeFocus,
  "tree-focus-head": treeFocusHead,
  "multi-select": multiSelect,
  "multi-select-light": multiSelect,
  "multi-select-merged": multiSelectMerged,
  "tree-menu": treeMenu,
};
