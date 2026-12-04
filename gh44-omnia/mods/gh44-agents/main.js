// Omnia agents: Herdr's agents list (copied from its `agents` mod, then changed) with leads.
// Four views (By status, By space, By lead, By machine; groupAgents.js) picked from the view menu
// beside "Agents". The space is the container: rows sit under their group on a guide line in the
// space's color, and rows out of their space's group name it. Each row shows its program's icon (Claude); a lead's
// has a gold crown. Groups fold and stay folded. A lead is a Claude session that follows agents
// in any space or machine (leads.js): an agent with live omnia-child children. The New agent box's
// Start as lead sends the lead brief (lead-brief.md) with the task, which starts the work as its children. Any agent
// can be renamed (names.js): its pen or right-click › Rename. Drag an agent onto a lead to move it
// under that lead, or onto a group header to take it out (leads.js getLeadMove: an omnia.lead label).
// One mod, five copies: the list, the view menu (props().viewMenu), the agent menu
// (props().agentMenu), a space's or machine's menu (props().groupMenu), the rename box (props().renameAgent) and the new agent box (props().newAgent). The popups hand their actions to the list through shared(REQUEST_STORE),
// so the work outlives them.

import { View, div, svg, image } from "gpui-kit";
import { v_flex, h_flex, InputState, Input, TextareaState, Textarea, ScrollHandle, Scrollbar } from "gpui-base";
import {
  agents, terminals, panes, focused, spaces, run, hc, notify, nextCommand, theme, shared, setShared, setAgentOrder,
  openOverlay, closeOverlay, props, window, layout, exec, appHome, readTextFile,
} from "herdr";
import { groupAgents, getAgentsLayout, getFoldIds, AGENTS_LAYOUTS, AGENTS_LAYOUT_STORE } from "./groupAgents.js";
import { getLeadModel, getLeadPrompt, getParentOf, getLeadMove, getMoveNotes, LEAD_BRIEF_FILE } from "./leads.js";
import { getDisplayName, getRenameLabels, AGENT_NAME_LABEL } from "./names.js";
import {
  getStartPlan, getChildPlan, getQuickName, getNameArgs, readNameReply, readSpaceRepo, getRepoGroups, getDefaultRepo, hasWorkLink, getRepoLock, getWorktreeOffReason,
  AUTO_REPO, DEFAULT_NAME,
} from "./newAgent.js";
import { LIST_SKILLS, readSkillNames, getSkillQuery, getSkillMatches, insertSkill } from "./skills.js";

const REQUEST_STORE = "omnia.agents.request";
// Each space's tile color, as the omnia spaces list draws it (it writes them).
const FILLS_STORE = "omnia.space.fills";
// Names given to machines in the omnia spaces list, keyed by Herdr's name ("" for this computer).
const MACHINE_NAMES_STORE = "omnia.machine.names";
// Each space's repo ([machine, git common dir]), as the omnia spaces list knows it (it writes them):
// the New agent box's Repo select defaults to the focused space's and starts in an open space of it.
const REPOS_STORE = "omnia.space.repos";
// Each worktree space's main checkout space, as the omnia spaces list knows it (it writes them).
const PARENTS_STORE = "omnia.space.parents";
const MONO_FONT = "Lilex";
// The agent icon in a row, and the crown a lead wears on it.
// A row's agent icon (a lead's too); its sub-agents' a little smaller. A lead's crown sits on top of it.
const AGENT_ICON = 15;
const SUB_AGENT_ICON = 13;
const LEAD_CROWN = 10;
// How often the list looks for an action a popup handed it.
const REQUEST_MS = 250;
// The left gutter rows get in a group where a lead folds: room for its chevron, icons stay aligned.
const FOLD_GUTTER = 14;
// Tree lines: each child branches off its parent's line with a rounded elbow to its middle (a row's,
// or a group header's under its 6px top margin). Solid colour, so joins never show a seam.
const ROW_MID = 14;
const HEADER_MID = 18;
const ELBOW_W = 7;
const ELBOW_RADIUS = 7;
const LINE_W = 1.5;
// The line's colour: the parent's, mixed into the sidebar's (a solid colour, not opacity).
const LINE_MIX = 0.55;
// By lead: its agents' icons line up under the lead's icon; the guide stays under its chevron.
const LEAD_KIDS_INDENT = 19;
const LEAD_KIDS_GUIDE = 2;
const STATUS_RANK = { blocked: 4, done: 3, working: 2, idle: 1 };
const MENU_WIDTH = 240;
// A menu's popup fits its items: rows of 28, a line of 9 between groups, 4 of padding each side, and the border.
const MENU_ROW = 28;
const MENU_LINE = 9;
const MENU_FRAME = 10;
/** @param {{ rows: number, lines: number }} params */
const getMenuBox = ({ rows, lines }) => ({ width: MENU_WIDTH, height: rows * MENU_ROW + lines * MENU_LINE + MENU_FRAME });
const VIEW_MENU_BOX = { width: 196, height: 138 };
const RENAME_BOX = { width: 360, height: 150 };
// Tall enough for the task at its tallest, the Lead and Repo selects and New worktree; the task
// shrinks (to its min) while its /skill suggestions show.
const NEW_AGENT_BOX = { width: 560, height: 500 };
// The task's height in px: dragged by its bottom edge, between min and max.
const TASK_HEIGHT = { initial: 96, min: 56, max: 200 };
const TASK_GRIP_PX = 8;
// The New agent box's Repo and Lead selects open the Omnia panel's own select menu (gh44-omnia's
// props().menu popup, as its settings' openSelect does): the pick lands in shared(store).value.
const REPO_PICK_STORE = "omnia.agents.new.repo";
// The Lead select: none, start as a lead, or a lead's address (the new agent starts as its child).
const LEAD_PICK_STORE = "omnia.agents.new.lead";
const NO_LEAD = "none";
// A select or check that doesn't apply now: shown dimmed, not hidden.
const DISABLED_OPACITY = 0.5;
// An Omnia row's box opens with where "worktree" when its ticket gets a new worktree.
const WORKTREE_WHERE = "worktree";
const AS_LEAD = "asLead";
// omnia-child (bin/) starts a child of the terminal in HC_TERMINAL_ID: a pane in that lead's tab.
// With a branch: a worktree of the given repo (the row's), else of the repo the lead is in.
const START_CHILD = 'lead=$1 cwd=$2 branch=$3 repo=$4; shift 4; cd "$cwd" || exit 1; export HC_TERMINAL_ID=$lead; '
  + 'if [ -n "$branch" ]; then [ -n "$repo" ] || repo=$(git rev-parse --show-toplevel) || exit 1; exec omnia-child --notify-lead --worktree "$repo" "$branch" "$@"; fi; '
  + 'exec omnia-child --notify-lead "$@"';
const START_CHILD_MS = 120_000;
// The Omnia menu's sizes (gh44-omnia/main.js): its width, a row, its padding and search box, its cap.
// A titled group adds its title's row; an untitled one, in a menu of several, a line.
const PICK_MENU = { width: 240, row: 30, padding: 12, search: 38, max: 420, gap: 5, title: 24, line: 7 };
// omnia-work (bin/) picks the repo, makes the worktree and opens Claude there; Haiku names a new tab.
// It lists the repos folder's repos for the Repo select too.
const OPEN_WORK = "omnia-work";
const OPEN_WORK_MS = 180_000;
const LIST_REPOS_MS = 10_000;
const NAME_MS = 60_000;
// Matches listed at most (the list scrolls), and the rows it shows at once.
const SKILL_SUGGESTIONS = 100;
const SKILL_ROWS = 5;
const SKILL_ROW_PX = 22;
// While suggestions show, these keys work the list instead of the first task: bound to a context
// inside the textarea's own, so they win over its arrows, Enter, Tab and Escape.
const SKILL_PICK_CONTEXT = "SkillPick";
const SKILL_KEYS = [
  { keystroke: "up", action: "skill-prev" },
  { keystroke: "down", action: "skill-next" },
  { keystroke: "enter", action: "skill-pick" },
  { keystroke: "tab", action: "skill-pick" },
  { keystroke: "escape", action: "skill-dismiss" },
].map((k) => ({ ...k, context: `${SKILL_PICK_CONTEXT} > Input` }));
// In the task, without suggestions: Enter starts, ⇧↵ adds a line (⌘↵ still starts, via submit).
const TASK_CONTEXT = "NewAgentTask";
const TASK_KEYS = [
  { keystroke: "enter", action: "task-start" },
  { keystroke: "shift-enter", action: "task-newline" },
].map((k) => ({ ...k, context: `${TASK_CONTEXT} > Input` }));

const icon = (name) => `mods/gh44-agents/icons/${name}.svg`;
const chromeIcon = (name) => `mods/workspace-chrome/${name}.svg`;
const stop = (_e, cx) => cx.stop_propagation();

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

// The header's chevron folds the list down to its header: the block's own size in the layout
// (block id "agents"), its weight kept to give back. The spaces and running lists do the same.
const BLOCK_ID = "agents";
const WEIGHT_STORE = "omnia.section.weights";
// The header's height plus the top border.
const HEADER_PX = 34;
// A rail cell's width, the same in every sidebar list.
const RAIL_CELL = 32;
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

const FOLDED_PX = HEADER_PX + 1;
const isSectionFolded = () => (find(layout(), BLOCK_ID)?.size?.px ?? Infinity) <= FOLDED_PX;
function toggleSectionFold() {
  const weights = shared(WEIGHT_STORE) ?? {};
  if (isSectionFolded()) {
    run("layout.resize", { id: BLOCK_ID, weight: weights[BLOCK_ID] ?? 1 });
    return;
  }
  const weight = find(layout(), BLOCK_ID)?.size?.weight;
  if (weight) setShared(WEIGHT_STORE, { ...weights, [BLOCK_ID]: weight });
  run("layout.resize", { id: BLOCK_ID, px: FOLDED_PX });
}

// Drops what an agent puts before its title: a status glyph or spinner and the separator
// after it ("✦  Working", "⠋ - Thinking"), and Codex's blinking "[ ! ] " / "[ . ] " mark.
// Stops at an opening bracket or quote, so a title that starts with one ("[web] login") keeps it,
// and at an emoji ("🔴 login", "❤️ deploy"), except for known status marks.
const clean = (s) => (s ?? "").replace(/^(?:\[ [!.] \] |[✋⏳]️?(?=\s)|(?!(?:\p{Emoji}️|[#*]⃣))[^\p{L}\p{N}\p{Ps}\p{Pi}\p{Emoji_Presentation}])+/u, "").trim();

function leadPanes(all) {
  const leads = new Map();
  for (const p of all) {
    if (!p.terminal) continue;
    const current = leads.get(p.tab);
    // First agent, else first focused terminal, else first terminal in the tab.
    if (!current || (!current.program?.agent && (p.program?.agent || (!current.focused && p.focused)))) leads.set(p.tab, p);
  }
  return leads;
}

function title(tab, l) {
  const prog = l?.program?.name;
  const live = clean(l?.title);
  // clean() would strip a path's leading ~ or /: test the title with only its status glyph gone.
  const path = /^[~/]|^[A-Za-z]:\\/.test((l?.title ?? "").replace(/^[^\p{L}\p{N}~/]+/u, ""));
  const telling = live && live !== (l?.terminal ?? l?.address) && live !== prog && !path && !live.includes("@") && live.toLowerCase() !== l?.program?.key;
  return (tab.name === prog || !tab.named) && telling ? live : tab.name;
}
// A sub-agent without a pane isn't in agents(): its raw word, error counting as
// blocked. It's never done: it reports to its parent, and the parent's done is the news.
// A kept sub-agent (one with a pane) is in agents() too: it keeps its own status, done included.
const kidStatus = (k, listed) => {
  if (listed.has(k.address)) return listed.get(k.address);
  const s = k.status;
  return s === "error" ? "blocked" : s === "done" ? "idle" : s;
};

// a mixed into b by w (0..1), for #rrggbb colours; anything else comes back as a.
const mixHex = (a, b, w) => {
  const hex = /^#([0-9a-f]{6})/i;
  const [ma, mb] = [hex.exec(a ?? ""), hex.exec(b ?? "")];
  if (!ma || !mb) return a;
  const ch = (m, i) => parseInt(m[1].slice(i, i + 2), 16);
  return `#${[0, 2, 4].map((i) => Math.round(ch(ma, i) * w + ch(mb, i) * (1 - w)).toString(16).padStart(2, "0")).join("")}`;
};
// An agent on this computer (a remote one's address is machine/terminal): omnia-child runs here.
/** @param {string} address */
const isLocal = (address) => !address.includes("/");
// The worktree chips' colours under one lead, in order. Gold and red stay for the crown and "needs you".
const BRANCH_TONES = ["ansi4", "ansi2", "ansi5", "ansi6"];
const spaceFill = (space, t) => (shared(FILLS_STORE) ?? {})[space] ?? t.dim;
// A machine's name as the omnia spaces list shows it (its machineNames.js getMachineLabel; mods
// can't import each other's files).
const machineName = (machine) => {
  const own = (shared(MACHINE_NAMES_STORE) ?? {})[machine ?? ""];
  return typeof own === "string" && own ? own : machine ?? "This computer";
};
// Pinning only shows in By status, the one view with a Pinned group.
const isPinnable = () => getAgentsLayout(shared(AGENTS_LAYOUT_STORE)) === "status";

// Closes an agent: its pane, or a sub-agent without one, its terminal.
const closeAgent = (a) => (a.pane ? run("pane.close", { pane: a.pane }) : run("terminal.kill", { terminal: a.address }));

// Hands an action to the list copy, which runs it (a popup closes before async work ends).
const request = (action) => setShared(REQUEST_STORE, { ...action, id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}` });

// Sets each terminal's labels; failed: the terminals hc refused.
async function applyLabels(changes) {
  const failed = [];
  for (const c of changes) {
    try {
      const r = await hc(["label", c.terminal, ...c.labels]);
      if (r.code !== 0) failed.push(c.terminal);
    } catch {
      failed.push(c.terminal);
    }
  }
  return failed.length ? { status: "failed", failed } : { status: "done" };
}

// The live list's agents with what a row needs: its words, the lead model and the layout's sections.
function readModel({ isCollapsed }) {
  let list = agents();
  const listed = new Map(list.map((a) => [a.address, a.status]));
  const all = terminals();
  // Under its lead: its hc parent, or the lead a drag moved it to. seen: a label loop can't recurse.
  const tree = (addr, lead = [], seen = new Set([addr])) => {
    const kids = all.filter((k) => getParentOf(k) === addr && k.state === "live" && !seen.has(k.address));
    return kids.flatMap((k, i) => {
      const last = i === kids.length - 1;
      return [{ t: k, lines: [...lead, last ? "└" : "├"] }, ...tree(k.address, [...lead, last ? "" : "│"], new Set([...seen, k.address]))];
    });
  };
  // A kept sub-agent (one with a pane) is in agents() too: where a tree shows
  // it, it gets no row of its own, unless it's pinned.
  const nested = new Set(isCollapsed ? [] : list.flatMap((a) => tree(a.address).map((s) => s.t.address)));
  list = list.filter((a) => a.pinned || !nested.has(a.address));
  // A row reads "space · detail": the detail is a tab someone named or the agent's own title,
  // never an automatic tab number unless two rows would otherwise read the same.
  const tabCounts = new Map();
  for (const a of list) tabCounts.set(a.tab, (tabCounts.get(a.tab) ?? 0) + 1);
  const tabLeads = leadPanes(panes());
  const tabs = new Map(spaces().flatMap((s) => s.tabs).map((tab) => [tab.id, tab]));
  const labels = new Map(list.map((a) => {
    const tab = tabs.get(a.tab);
    const many = tabCounts.get(a.tab) > 1;
    return [a.address, tab ? title(many ? { ...tab, named: false } : tab, many ? a : tabLeads.get(a.tab)) : (a.title || a.program?.name || "")];
  }));
  const label = (a) => labels.get(a.address) ?? "";
  const detail = new Map(list.map((a) => [a.address, /^\d+$/.test(label(a)) ? null : label(a)]));
  const seen = {};
  for (const a of list) { const k = `${a.space_name}\u0000${detail.get(a.address) ?? ""}`; seen[k] = (seen[k] ?? 0) + 1; }
  for (const a of list) if (detail.get(a.address) == null && seen[`${a.space_name}\u0000`] > 1) detail.set(a.address, label(a));
  const labelsOf = new Map(all.map((x) => [x.address, x.labels ?? {}]));
  // Its own title; a name someone gave it (omnia.name) wins.
  const autoWords = (a) => detail.get(a.address) ?? (/^\d+$/.test(label(a)) ? a.program?.name || label(a) : label(a));
  const words = (a) => getDisplayName({ labels: labelsOf.get(a.address), fallback: autoWords(a) });
  // A lead's tab holds its children's panes too, so its tab title follows whichever one shows:
  // a lead is named by its own session's title instead.
  const ownWords = (a) => getDisplayName({ labels: labelsOf.get(a.address), fallback: a.title || autoWords(a) });
  const model = getLeadModel({ agents: list.map((a) => ({ address: a.address, space: a.space, title: ownWords(a) })), terminals: all });
  return { list, all, listed, tree, label, detail, words, autoWords, labelsOf, leads: model.leads, leadOf: model.leadOf };
}

// A space's folder: a pane's cwd in it, else the folder it was opened on; "" when it has neither.
/** @param {string | null} space @returns {string} */
function spaceFolder(space) {
  const s = space ? spaces().find((x) => x.id === space) : null;
  const tabs = new Set((s?.tabs ?? []).map((c) => c.id));
  return (s && (panes().find((p) => tabs.has(p.tab) && p.cwd)?.cwd || s.folder)) || "";
}

// This computer's spaces' repos (the omnia spaces list's store); a worktree space has a parent.
/** @returns {import("./newAgent.js").SpaceRepo[]} */
function readSpaceRepos() {
  const repos = /** @type {Record<string, unknown>} */ (shared(REPOS_STORE) ?? {});
  const parents = /** @type {Record<string, string>} */ (shared(PARENTS_STORE) ?? {});
  return spaces().filter((s) => !s.machine).flatMap((s) => {
    const known = readSpaceRepo(repos[s.id]);
    return known ? [{ space: s.id, ...known, isWorktree: s.id in parents }] : [];
  });
}

// The repos in the repos folder, as paths relative to it (omnia-work --list-repos, in a login shell
// for its PATH); [] when it can't list them.
/** @returns {Promise<string[]>} */
async function loadRepos() {
  try {
    const r = await exec("zsh", ["-lc", `${OPEN_WORK} --list-repos`], { timeout: LIST_REPOS_MS });
    return r.code === 0 ? r.stdout.split("\n").map((line) => line.trim()).filter(Boolean) : [];
  } catch {
    return [];
  }
}

// The skills a new agent can run: ~/.claude's and its space's repo's, on its machine; [] when they can't be listed.
/** @param {{ space: string | null, machine: string | null | undefined }} params @returns {Promise<string[]>} */
async function loadSkills({ space, machine }) {
  const s = space ? spaces().find((x) => x.id === space) : null;
  const folder = spaceFolder(space);
  const on = machine ?? s?.machine ?? null;
  try {
    const r = await exec("sh", ["-c", LIST_SKILLS, folder], on ? { on } : undefined);
    return r.code === 0 ? readSkillNames(r.stdout) : [];
  } catch {
    return [];
  }
}

export default class Agents extends View {
  init(_props, cx) {
    const p = props() ?? {};
    if (p.renameAgent) return this.initRename(p.renameAgent);
    if (p.newAgent) return this.initNewAgent(p.newAgent, cx);
    if (p.viewMenu) {
      this.handle = cx.focus_handle();
      this.handle.focus();
      return;
    }
    if (p.agentMenu || p.groupMenu) return;
    try { this.folded = new Set(JSON.parse(localStorage.getItem("folded") ?? "[]")); } catch { this.folded = new Set(); }
    // Each agent's last state and when it changed (ms), kept across restarts.
    try { this.changed = JSON.parse(localStorage.getItem("changed") ?? "{}"); } catch { this.changed = {}; }
    if (!this.changed || typeof this.changed !== "object" || Array.isArray(this.changed)) this.changed = {};
    this.handled = shared(REQUEST_STORE)?.id ?? null;
    cx.timer.every(REQUEST_MS, (cx) => this.handleRequest(shared(REQUEST_STORE), cx));
    cx.spawn(async (cx) => {
      for (;;) {
        const command = await nextCommand();
        // ⌘⇧N (gh44-omnia/keys.json): the New agent box, the focused space's repo picked.
        // ⌘⇧N on a lead, or on one of its children: the new agent starts under that lead. Read fresh:
        // the copy that gets the command may never have rendered.
        if (command === "new") {
          const model = readModel({ isCollapsed: false });
          const at = focused()?.agent ?? "";
          const leadAddress = model.leads.some((l) => l.address === at) ? at : model.leadOf.get(at) ?? null;
          const lead = leadAddress && isLocal(leadAddress) ? leadAddress : null;
          this.openNewAgent({ space: focused()?.space ?? null, lead });
        }
        cx.notify();
      }
    });
  }

  // Stamps agents whose state changed. Done and idle count as one: looking at a
  // finished agent turns done into idle, and looking isn't the agent doing anything.
  track(list, now) {
    let dirty = false;
    for (const a of list) {
      const s = a.status === "done" ? "idle" : a.status;
      if (this.changed[a.address]?.s === s) continue;
      this.changed[a.address] = { s, at: now };
      dirty = true;
    }
    if (!dirty) return;
    // Gone and old: the list alone is empty right after a start.
    const listed = new Set(list.map((a) => a.address));
    for (const [k, c] of Object.entries(this.changed)) if (!listed.has(k) && now - c.at > 30 * 86400000) delete this.changed[k];
    localStorage.setItem("changed", JSON.stringify(this.changed));
  }

  since(a) {
    return this.changed[a.address]?.at ?? 0;
  }

  // Next to the view button: folds every group and lead the view shows, or opens them all when
  // all are folded already.
  foldAllButton(t, groups) {
    // The state reads only what shows (not what sits in a folded group); the click acts on everything.
    const ids = getFoldIds({ groups });
    const shownIds = getFoldIds({ groups, folded: this.folded });
    const isAllFolded = shownIds.length > 0 && shownIds.every((id) => this.folded.has(id));
    return div().id("fold-all").size(22).flex_none().flex().items_center().justify_center().rounded(5).text_color(t.dim)
      .cursor_pointer().hover((s) => s.bg(t.hover).text_color(t.foreground)).tooltip(isAllFolded ? "Expand all" : "Collapse all")
      .on_click((_e, cx) => {
        for (const id of ids) isAllFolded ? this.folded.delete(id) : this.folded.add(id);
        localStorage.setItem("folded", JSON.stringify([...this.folded]));
        cx.notify();
      })
      .child(svg(icon(isAllFolded ? "unfold-all" : "fold-all")).size(14));
  }

  toggleFold(id, cx) {
    this.folded.has(id) ? this.folded.delete(id) : this.folded.add(id);
    localStorage.setItem("folded", JSON.stringify([...this.folded]));
    cx.notify();
  }

  // ── Drag an agent onto a lead (under it) or a group header (out of its lead) ──

  // A row's press starts a drag; a release on the same row stays a click.
  /** @param {string} address */
  dragSource(address) {
    return () => { this.drag = address; this.dropAt = null; };
  }

  // A drop target: a lead (to) or a group header (to: null). Lit while the dragged agent can move here.
  /** @param {any} el @param {any} t @param {{ key: string, to: string | null }} target */
  dropTarget(el, t, { key, to }) {
    const isOver = this.dropAt?.key === key;
    return el
      // A ring over the target, so its hover colour doesn't hide it and nothing shifts.
      .when(isOver, (e) => e.child(div().absolute().top(0).bottom(0).left(0).right(0).rounded(6).border(1).border_color(t.accent).bg(`${t.accent}1F`)))
      .on_mouse_move((_e, cx) => {
        if (!this.drag || this.dropAt?.key === key) return;
        const move = getLeadMove({ terminals: this.model?.all ?? [], agent: this.drag, to });
        const next = move.status === "move" ? { key, to } : null;
        if (next || this.dropAt) { this.dropAt = next; cx.notify(); }
      })
      .on_hover((hovered, cx) => {
        if (hovered || this.dropAt?.key !== key) return;
        this.dropAt = null;
        cx.notify();
      });
  }

  // The left button's release anywhere: over a lit target, the dragged agent moves there.
  handleDrop(cx) {
    const agent = this.drag;
    const at = this.dropAt;
    this.drag = null;
    this.dropAt = null;
    if (!agent || !at) return;
    cx.notify();
    void this.moveAgent({ agent, to: at.to });
  }

  // Sets the agent's lead label, then tells it, its new lead and its old one. Its pane stays where
  // it is: Herdr has no command that moves a pane to another tab.
  /** @param {{ agent: string, to: string | null }} params */
  async moveAgent({ agent, to }) {
    const model = readModel({ isCollapsed: false });
    const move = getLeadMove({ terminals: model.all, agent, to });
    if (move.status !== "move") return;
    const nameOf = (/** @type {string} */ address) => {
      const lead = model.leads.find((l) => l.address === address);
      if (lead) return lead.name;
      const a = model.list.find((x) => x.address === address);
      if (a) return model.words(a);
      const k = model.all.find((x) => x.address === address);
      return getDisplayName({ labels: k?.labels, fallback: k?.name || address });
    };
    const named = (/** @type {string | null} */ address) => (address ? { address, name: nameOf(address) } : null);
    const failed = await applyLabels([{ terminal: agent, labels: [move.label] }]);
    if (failed.status === "failed") {
      notify({ title: `${nameOf(agent)} did not move`, body: "hc refused its label.", level: "error" });
      return;
    }
    const notes = getMoveNotes({ agent: { address: agent, name: nameOf(agent) }, to: named(to), from: named(move.from) });
    const sent = await Promise.all(notes.map(async (n) => {
      try {
        return (await hc(["send", n.terminal, n.text])).code === 0 ? null : n.terminal;
      } catch {
        return n.terminal;
      }
    }));
    const unsent = sent.filter(Boolean);
    if (unsent.length) notify({ title: `${nameOf(agent)} moved`, body: `Could not tell ${unsent.join(", ")}.`, level: "warning" });
  }

  // ── Actions the list runs (its own, and the popups' requests) ──

  handleRequest(req, cx) {
    if (!req?.id || req.id === this.handled) return;
    this.handled = req.id;
    switch (req.kind) {
      case "newAgent": this.startNewAgent(req); break;
      case "rename": cx.spawn(async (cx) => { await this.renameAgent(req); cx.notify(); }); break;
      default: break;
    }
  }

  // A new agent: a Claude tab in its space, a new space on a machine, or a new space (a worktree,
  // or the repo's main checkout) that omnia-work opens. The box worked out the plan. A lead's first
  // message is the lead brief with the task, so it leads from the start. A tab starts with the
  // task's first words as its name; Haiku names it a moment later.
  /** @param {{ plan?: import("./newAgent.js").StartPlan | null, asLead?: boolean, lead?: string | null, branch?: string | null, repo?: string | null, folder?: string | null, name: string, isNamed?: boolean, task?: string }} params */
  startNewAgent({ plan = null, asLead = false, lead = null, branch = null, repo = null, folder = null, name, isNamed = true, task = "" }) {
    if (lead) {
      void this.startChild({ lead, name, task, branch, repo, folder });
      return;
    }
    if (!plan) return;
    const first = asLead ? getLeadPrompt({ task, brief: this.leadBrief }) : task;
    switch (plan.kind) {
      case "machine":
        run("space.new", { name, machine: plan.machine, argv: ["claude"], ...(first ? { task: first } : {}), focus: false });
        return;
      case "tab": {
        const knownTabs = spaces().find((x) => x.id === plan.space)?.tabs.map((x) => x.id) ?? [];
        run("tab.new", { space: plan.space, name, argv: ["claude"], ...(first ? { task: first } : {}), focus: false });
        if (!isNamed && task) void this.autoName({ space: plan.space, knownTabs, from: name, task });
        return;
      }
      case "work":
        notify({ title: `Starting ${name}`, body: `${plan.what} · ${plan.how}`, level: "info" });
        void this.openWork({ name, args: [...plan.args, "--", ...(first ? [first] : [])] });
        return;
      default: {
        /** @type {never} */
        const unknownPlan = plan;
        return unknownPlan;
      }
    }
  }

  // A child of a lead: omnia-child, run as if from the lead's terminal, in the lead's folder (or a
  // new worktree of its repo when the task names a ticket). Its pane opens in the lead's tab.
  // A row of the Omnia panel hands its own branch and repo; else a ticket in the task names the branch.
  /** @param {{ lead: string, name: string, task: string, branch?: string | null, repo?: string | null, folder?: string | null }} params */
  async startChild({ lead, name, task, branch = null, repo = null, folder = null }) {
    const cwd = folder || panes().find((p) => p.terminal === lead)?.cwd;
    if (!cwd) {
      notify({ title: `${name} did not start`, body: "Its lead's folder is unknown.", level: "error" });
      return;
    }
    const worktree = branch ?? (folder ? null : getChildPlan({ task }).branch);
    const args = [lead, cwd, worktree ?? "", worktree ? repo ?? "" : "", "--name", name, ...(task ? ["--", task] : [])];
    const r = await exec("zsh", ["-lc", START_CHILD, "omnia-child", ...args], { timeout: START_CHILD_MS }).catch(() => /** @type {null} */ (null));
    if (r?.code === 0) return;
    notify({ title: `${name} did not start`, body: r?.stderr?.trim() || "omnia-child is not on your PATH: run ./setup.sh", level: "error" });
  }

  // Runs omnia-work in a login shell (for its PATH). It opens the space and Claude itself.
  async openWork({ name, args }) {
    const r = await exec("zsh", ["-lc", `${OPEN_WORK} "$@"`, OPEN_WORK, ...args], { timeout: OPEN_WORK_MS }).catch(() => null);
    if (r?.code === 0) return;
    notify({ title: `${name} did not start`, body: r?.stderr?.trim() || `${OPEN_WORK} is not on your PATH: run ./setup.sh`, level: "error" });
  }

  // Haiku names a new tab from its task: the new tab in its space still called `from` (not one
  // that was there before, nor one someone renamed meanwhile) gets the name, and its agent too.
  async autoName({ space, knownTabs, from, task }) {
    const r = await exec("zsh", ["-lc", 'claude "$@" </dev/null', "claude", ...getNameArgs(task)], { timeout: NAME_MS }).catch(() => null);
    const name = r?.code === 0 ? readNameReply(r.stdout) : null;
    if (!name || name === from) return;
    const tab = spaces().find((x) => x.id === space)?.tabs.find((x) => !knownTabs.includes(x.id) && x.name === from);
    if (!tab) return;
    const agent = agents().find((a) => a.tab === tab.id);
    if (agent) await this.renameAgent({ address: agent.address, name });
    else run("tab.rename", { id: tab.id, name });
  }

  // The name on its terminal (empty: its own title again), and on its tab so the tab bar matches.
  async renameAgent({ address, name }) {
    const a = agents().find((x) => x.address === address);
    const r = await applyLabels(getRenameLabels({ terminal: address, name }));
    if (r.status === "failed") {
      notify({ title: "Could not rename the agent", body: `hc label failed for ${r.failed.join(", ")}`, level: "error" });
      return;
    }
    // The tab bar follows only when the tab is this agent's alone.
    if (a && panes().filter((x) => x.tab === a.tab && x.terminal).length === 1) run("tab.rename", { id: a.tab, name: name.trim() });
  }

  // ── Pieces ──

  // The status mark at a row's end: a ring (idle), a dot (done), a spinner (working), a ! (needs you).
  status(t, a) {
    const mark = (() => {
      switch (a.status) {
        case "working": return svg(chromeIcon("spinner")).size(10).text_color(t.working).spin(900);
        case "blocked": return div().size(14).rounded(4).bg(`${t.blocked}2B`).text_size(10).font_bold().text_color(t.blocked).flex().items_center().justify_center().child("!");
        case "done": return div().size(7).rounded(4).bg(t.done);
        default: return div().size(7).rounded(4).border(1.5).border_color(t.unknown);
      }
    })();
    return h_flex().w(14).flex_none().items_center().justify_center().child(mark);
  }

  // The agent's own program icon (the Claude glyph), as Herdr's program table draws it; a lead's
  // wears a gold crown on its top right.
  agentIcon(t, { program = null, isLead = false, color = null, size = AGENT_ICON }) {
    const box = h_flex().w(size).h(size).flex_none().relative().items_center().justify_center();
    const glyph = program?.icon
      ? (program.tint ? svg(program.icon).size(size).text_color(color ?? program.color ?? t.muted) : image(program.icon).w(size).h(size))
      : svg(icon("agent")).size(size).text_color(color ?? t.unknown);
    return box.child(glyph)
      // The crown sits on the icon's head: centred above it, its base just over the glyph's top.
      .when(isLead, (el) => el.child(h_flex().absolute().left(-4).right(-4).top(-LEAD_CROWN + 2).justify_center()
        .child(svg(icon("crown")).size(LEAD_CROWN).text_color(t.ansi3))));
  }

  // The agent's icon with its status as a badge on the bottom right, as the rail and the rows show it.
  agentBadge(t, a, { isLead = false, size = AGENT_ICON } = {}) {
    return h_flex().relative().flex_none()
      .child(this.agentIcon(t, { program: a?.program, isLead, size }))
      .when(Boolean(a), (el) => el.child(div().absolute().right(-6).bottom(-6).child(this.status(t, a))));
  }

  // A space's tag: its name in a faint chip of its colour, so it reads as a label, never a status dot.
  // Calm (a row that doesn't wait on me): fainter tint, its colour mixed toward the muted text.
  spaceTag(t, space, name, isCalm = false) {
    const fill = spaceFill(space, t);
    const isHex = /^#[0-9a-f]{6}$/i.test(fill);
    const tint = isHex ? `${fill}${isCalm ? "14" : "24"}` : t.hover;
    return h_flex().flex_none().max_w(120).ml(8).h(16).px(6).items_center().rounded(4).bg(tint)
      .text_size(11).text_color(isCalm ? mixHex(fill, t.muted, 0.45) : fill)
      .child(div().min_w(0).truncate().child(name));
  }

  // A worktree's tag: ⑂ and its branch in that branch's colour, on a sub-agent's row.
  /** @param {any} t @param {string} branch @param {string} tone */
  branchTag(t, branch, tone) {
    return h_flex().flex_none().max_w(130).ml(8).h(16).px(5).gap(3).items_center().rounded(4).bg(/^#[0-9a-f]{6}$/i.test(tone) ? `${tone}1F` : t.hover)
      .text_size(11).text_color(tone)
      .child(svg(chromeIcon("branch")).size(10).flex_none())
      .child(div().min_w(0).truncate().child(branch));
  }

  // One child of a tree: its elements, and where its elbow meets it.
  node(els, mid = ROW_MID) {
    return { els, mid };
  }

  // Indented under a parent: a line in the parent's colour runs down; each child branches off it
  // with a rounded elbow, and the line ends at the last child. Rows start right of the elbow.
  kids(nodes, { color, indent = 16, guide = 5 }) {
    const line = mixHex(color, theme().chrome, LINE_MIX);
    return v_flex().ml(indent).children(nodes.map((n, i) => v_flex().relative().children(n.els)
      .when(i < nodes.length - 1, (e) => e.child(div().absolute().left(guide).top(4).bottom(0).w(LINE_W).bg(line)))
      .child(div().absolute().left(guide).top(0).w(ELBOW_W + LINE_W).h(n.mid)
        .border_l(LINE_W).border_b(LINE_W).border_color(line).rounded_bl(ELBOW_RADIUS))));
  }

  // A group header: chevron, a mark (space square, status, crown, machine), name, count. Quiet:
  // agents carry the weight. A space's or machine's right-click: New agent there (and Close space).
  /** @param {any} t @param {any} g @param {{ mark: any, isMachine?: boolean, menuSpace?: string | null, menuMachine?: string }} options */
  header(t, g, { mark, isMachine = false, menuSpace = null, menuMachine = undefined }) {
    const hasMenu = Boolean(menuSpace) || menuMachine !== undefined;
    const isOpen = !this.folded.has(g.id);
    return this.dropTarget(h_flex().id(`gh-${g.id}`).relative().h(24).mt(6).mx(6).px(10).gap(7).flex_none().items_center().rounded(5), t, { key: `gh-${g.id}`, to: null })
      .text_size(11.5).text_color(isMachine ? t.muted : t.dim).when(isMachine, (e) => e.font_semibold())
      .cursor_pointer().hover((s) => s.bg(t.hover))
      .on_click((_e, cx) => this.toggleFold(g.id, cx))
      .when(hasMenu, (e) => e.on_mouse_down("right", () => openOverlay({ mod: "gh44-agents", kind: "popup", ...getMenuBox({ rows: menuSpace ? 2 : 1, lines: menuSpace ? 1 : 0 }), props: { groupMenu: { space: menuSpace, machine: menuMachine ?? null } } })))
      .child(svg(icon(isOpen ? "chevron" : "chevron-right")).size(12).flex_none().text_color(t.unknown))
      .when(Boolean(mark), (e) => e.child(mark))
      .child(div().min_w(0).truncate().child(g.title))
      .child(div().flex_none().font_family(MONO_FONT).text_size(10.5).font_normal().text_color(t.unknown).child(String(g.count)));
  }

  spaceMark(t, space) {
    return div().size(8).rounded(2).flex_none().bg(spaceFill(space, t));
  }

  // An agent's right-click menu: Rename, Pin (By status only) and Close.
  /** @param {string} address */
  openAgentMenu(address) {
    // (New agent, for a lead on this computer), Rename, (Pin), Close.
    const isLead = readModel({ isCollapsed: false }).leads.some((l) => l.address === address) && isLocal(address);
    const box = getMenuBox({ rows: (isLead ? 1 : 0) + (isPinnable() ? 3 : 2), lines: isLead ? 2 : 1 });
    openOverlay({ mod: "gh44-agents", kind: "popup", ...box, props: { agentMenu: { address } } });
  }

  // A row's box, in its group right of the guide line; hasGutter: room on the left for a lead's
  // fold chevron, given to every row of that group so their icons line up.
  rowBox(id, hasGutter = false) {
    return h_flex().id(id).relative().h(28).flex_none().ml(12).pl(4 + (hasGutter ? FOLD_GUTTER : 0)).pr(10).mr(6).gap(8).items_center().rounded(6);
  }

  openRename(address) {
    openOverlay({ mod: "gh44-agents", kind: "popup", ...RENAME_BOX, props: { renameAgent: { address } } });
  }

  // The New agent box, always centered (a dialog): from ⌘⇧N (the focused space's repo picked) or a
  // space's, machine's or lead's menu (there).
  openNewAgent({ space = null, machine = null, where = "space", lead = null }) {
    openOverlay({ mod: "gh44-agents", kind: "dialog", ...NEW_AGENT_BOX, props: { newAgent: { space, machine, where, lead } } });
  }

  // A row: icon, title (and its space when out of its group), time, status. Grey = the focused
  // tab, sky + check = picked. A lead's row looks like any row but for its crown.
  row(t, r, { model, hasGutter = false }) {
    const isLeadRow = r.kind === "lead";
    const lead = isLeadRow ? r.lead : null;
    const a = isLeadRow ? (model.list.find((x) => x.address === lead.address) ?? null) : r.agent;
    const address = isLeadRow ? lead.address : a.address;
    const space = isLeadRow ? lead.space : a.space;
    const spaceName = spaces().find((x) => x.id === space)?.name ?? a?.space_name ?? "";
    const name = isLeadRow ? lead.name : model.words(a);
    // A lead folds what is under it: its sub-agents and the agents it follows here. Folded, it says
    // how many it hides and their most urgent status.
    const foldKey = `fold:${address}`;
    const subs = isLeadRow ? model.tree(address) : [];
    const isFoldable = isLeadRow && (r.children.length > 0 || subs.length > 0);
    const isFolded = isFoldable && this.folded.has(foldKey);
    const isLoud = a?.status === "blocked" || a?.status === "done";
    const hidden = isLeadRow ? r.children : [];
    const hiddenStatuses = [...hidden.filter((c) => c.kind === "agent").map((c) => c.agent.status), ...subs.map((sub) => kidStatus(sub.t, model.listed))];
    const hiddenCount = hidden.length + subs.length;
    const top = hiddenStatuses.reduce((m, st) => ((STATUS_RANK[st] ?? 0) > (STATUS_RANK[m] ?? 0) ? st : m), null);
    const box = this.rowBox(`row-${address}`, hasGutter)
      .when(Boolean(a?.focused), (e) => e.bg(t.selected))
      .cursor_pointer().hover((s) => s.bg(t.hover))
      .when(this.drag === address && Boolean(this.dropAt), (e) => e.opacity(0.5))
      .on_mouse_down("left", this.dragSource(address));
    const el = (isLeadRow ? this.dropTarget(box, t, { key: `row-${address}`, to: address }) : box)
      .when(Boolean(a), (e) => e
        .on_click(() => run("pane.focus", { pane: a.pane }))
        .on_mouse_down("right", () => this.openAgentMenu(address)))
      .when(isFoldable, (e) => e.child(div().id(`fold-${address}`).absolute().left(3).top(5).size(16).flex().items_center().justify_center().rounded(4)
        .text_color(t.unknown).hover((s) => s.text_color(t.foreground)).tooltip(isFolded ? "Show its agents" : "Fold its agents")
        .on_mouse_down("left", stop)
        .on_click((_e, cx) => { cx.stop_propagation(); this.toggleFold(foldKey, cx); })
        .child(svg(icon(isFolded ? "chevron-right" : "chevron")).size(12))))
      .child(this.agentBadge(t, a, { isLead: isLeadRow }))
      .child(h_flex().flex_1().min_w(0).items_center()
        // Loud only when it waits on me (needs you, done): bright and bold. Working and idle stay calm.
        .child(div().id(`title-${address}`).flex_initial().min_w(0).truncate()
          .text_color(isLoud || a?.focused ? t.foreground : t.muted).when(isLoud, (e) => e.font_semibold())
          .child(name))
        .when(isFolded, (e) => e.child(div().flex_none().ml(6).font_family(MONO_FONT).text_size(10.5).text_color(t.unknown).child(String(hiddenCount))))
        .when(!isLeadRow && Boolean(r.lead), (e) => e.child(h_flex().flex_shrink(100).min_w(10).ml(6).gap(4).items_center().text_size(11.5).text_color(t.unknown)
          .child(svg(icon("crown")).size(10).flex_none().text_color(t.ansi3))
          .child(div().min_w(0).truncate().child(r.lead?.name ?? "")))))
      // Its space's chip sits at the right, before the status, when the row is out of its space's group.
      .when(r.isCross, (e) => e.child(this.spaceTag(t, space, spaceName, !isLoud && !a?.focused)))
      .when(isFolded && Boolean(top) && top !== "idle", (e) => e.child(this.status(t, { status: top })));
    return el;
  }

  // A row with its sub-agents under it; under a lead (By space, By machine), its agents too.
  rowTree(t, r, ctx) {
    const isFolded = r.kind === "lead" && this.folded.has(`fold:${r.lead.address}`);
    const built = [this.row(t, r, ctx), ...(isFolded ? [] : this.subRows(t, r.kind === "lead" ? r.lead.address : r.agent.address, ctx))];
    if (r.kind === "lead" && r.children.length && !isFolded) {
      const inner = { ...ctx, hasGutter: false };
      built.push(this.kids(r.children.map((c) => this.node(this.rowTree(t, c, inner))), { color: spaceFill(r.lead.space, t), indent: 14 + (ctx.hasGutter ? FOLD_GUTTER : 0) }));
    }
    return built;
  }

  // A group's rows; when a lead in it folds, every row gets the chevron's gutter.
  groupRows(t, rows, ctx) {
    const hasGutter = rows.some((r) => r.kind === "lead" && (r.children.length > 0 || ctx.model.tree(r.lead.address).length > 0));
    return rows.map((r) => this.node(this.rowTree(t, r, { ...ctx, hasGutter })));
  }

  // The sub-agents an agent or a lead started (readModel leaves them out of the list for this).
  // A sub-agent on its own branch (a worktree) shows it; one on its lead's branch shows none. The
  // other branches under one lead take colours in order, so siblings never share one.
  subRows(t, address, ctx) {
    const branchOf = (/** @type {string} */ terminal) => panes().find((p) => p.terminal === terminal)?.branch ?? null;
    const own = branchOf(address);
    const tree = ctx.model.tree(address).map((s) => ({ s, branch: branchOf(s.t.address) }));
    const others = [...new Set(tree.map((x) => x.branch).filter((b) => b && b !== own))];
    return tree.map(({ s, branch }) => this.subRow(t, s, ctx.shown, ctx.model,
      branch && branch !== own ? { branch, tone: t[BRANCH_TONES[others.indexOf(branch) % BRANCH_TONES.length]] ?? t.dim } : null));
  }

  // By lead: the lead is the group header. A click opens its terminal; its chevron folds it.
  leadHeader(t, g, ctx) {
    const lead = g.lead;
    const a = ctx.model.list.find((x) => x.address === lead.address) ?? null;
    const isOpen = !this.folded.has(g.id);
    const spaceName = spaces().find((x) => x.id === lead.space)?.name ?? "";
    return this.dropTarget(h_flex().id(`lh-${lead.address}`).relative().h(28).mt(6).mx(6).px(10).gap(7).flex_none().items_center().rounded(5), t, { key: `lh-${lead.address}`, to: lead.address })
      .on_mouse_down("left", this.dragSource(lead.address))
      .text_size(12.5).text_color(a?.focused ? t.foreground : t.muted).when(Boolean(a?.focused), (e) => e.bg(t.selected))
      .cursor_pointer().hover((s) => s.bg(t.hover))
      .when(Boolean(a), (e) => e.on_click(() => run("pane.focus", { pane: a.pane }))
        .on_mouse_down("right", () => this.openAgentMenu(lead.address)))
      .child(div().id(`lh-fold-${lead.address}`).flex_none().rounded(4).text_color(t.unknown).hover((s) => s.text_color(t.foreground))
        .on_mouse_down("left", stop)
        .on_click((_e, cx) => { cx.stop_propagation(); this.toggleFold(g.id, cx); })
        .child(svg(icon(isOpen ? "chevron" : "chevron-right")).size(12)))
      .child(this.agentBadge(t, a, { isLead: true }))
      .child(div().id(`lh-name-${lead.address}`).flex_none().max_w(140).truncate()
        .child(lead.name))
      .child(div().flex_none().font_family(MONO_FONT).text_size(10.5).text_color(t.unknown).child(String(g.count)))
      .child(div().flex_1())
      .child(this.spaceTag(t, lead.space, spaceName));
  }

  // A group and what is under it, as the view draws it.
  groupTree(t, g, ctx) {
    const isOpen = !this.folded.has(g.id);
    const color = g.space ? spaceFill(g.space, t) : t.unknown;
    const rows = () => this.groupRows(t, g.rows, ctx);
    switch (g.kind) {
      case "lead": {
        const head = this.leadHeader(t, g, ctx);
        if (!isOpen) return [head];
        return [head, ...this.subRows(t, g.lead.address, ctx),
          ...(g.rows.length ? [this.kids(rows(), { color, indent: LEAD_KIDS_INDENT, guide: LEAD_KIDS_GUIDE })] : [])];
      }
      case "machine": {
        const mark = svg(icon(g.machine ? "server" : "laptop")).size(12).flex_none();
        return [this.header(t, g, { mark, isMachine: true, menuMachine: g.machine ?? "" }), ...(isOpen ? [this.kids(g.groups.map((/** @type {any} */ inner) => this.node(this.groupTree(t, inner, ctx), HEADER_MID)), { color: t.unknown, indent: 10 })] : [])];
      }
      case "space": {
        // A worktree nests under its main space, on that space's guide, with a branch in its own colour.
        const mark = g.isWorktree ? svg(chromeIcon("branch")).size(12).flex_none().text_color(color) : this.spaceMark(t, g.space);
        const inner = () => [...rows(), ...g.groups.map((w) => this.node(this.groupTree(t, w, ctx), HEADER_MID))];
        return [this.header(t, g, { mark, menuSpace: g.space }), ...(isOpen ? [this.kids(inner(), { color })] : [])];
      }
      case "leads":
        return [this.header(t, g, { mark: svg(icon("crown")).size(12).flex_none().text_color(t.ansi3) }), ...(isOpen ? [this.kids(rows(), { color })] : [])];
      case "status":
        return [this.header(t, g, { mark: this.status(t, { status: g.status }) }), ...(isOpen ? [this.kids(rows(), { color })] : [])];
      case "noLead":
        return [this.header(t, g, { mark: svg(icon("agent")).size(12).flex_none().text_color(t.unknown)}), ...(isOpen ? [this.kids(rows(), { color })] : [])];
      case "pinned":
        return [this.header(t, g, { mark: null }), ...(isOpen ? [this.kids(rows(), { color })] : [])];
      default: {
        /** @type {never} */
        const unknownKind = g.kind;
        return unknownKind;
      }
    }
  }

  /** @param {any} t @param {any} s @param {string | undefined} shown @param {any} model @param {{ branch: string, tone: string } | null} worktree */
  subRow(t, s, shown, model, worktree = null) {
    const k = s.t;
    const st = kidStatus(k, model.listed);
    const on = k.address === shown;
    const isLead = model.leads.some((/** @type {any} */ l) => l.address === k.address);
    const el = h_flex()
      .id(`sub-${k.address}`)
      .ml(12)
      .pl(22)
      .pr(10)
      .mr(6)
      .rounded(6)
      .h(26)
      .flex_none()
      .items_center()
      .text_size(12)
      .when(on, (el) => el.bg(t.selected))
      .hover((x) => x.bg(t.hover))
      .when(this.drag === k.address && Boolean(this.dropAt), (e) => e.opacity(0.5))
      .on_mouse_down("left", this.dragSource(k.address));
    return (isLead ? this.dropTarget(el, t, { key: `sub-${k.address}`, to: k.address }) : el)
      .on_click(() => (model.listed.has(k.address) ? run("pane.focus", { terminal: k.address }) : run("terminal.peek", { terminal: k.address })))
      .children(s.lines.map((l) => div().self_start().mt(-4).w(9).h(16).mr(4).flex_none()
        .when(Boolean(l), (el) => el.border_l(1).border_color(t.border))
        .when(l === "└" || l === "├", (el) => el.border_b(1).rounded_bl(6))))
      .child(h_flex().w(AGENT_ICON).mr(8).flex_none().justify_center().child(this.agentBadge(t, { program: k.program, status: st }, { size: SUB_AGENT_ICON })))
      .child(div().flex_1().truncate().text_color(on ? t.foreground : t.muted).child(getDisplayName({ labels: k.labels, fallback: k.name || k.template || k.program?.name || k.address })))
      .when(Boolean(worktree), (el) => el.child(this.branchTag(t, worktree?.branch ?? "", worktree?.tone ?? t.dim)));
  }

  // ── Popups ──

  // The view menu, as the Omnia panel's menus: a titled list, a check on the current view.
  // ⌃1 to ⌃4 pick a view while it is open.
  renderViewMenu(t) {
    const current = getAgentsLayout(shared(AGENTS_LAYOUT_STORE));
    const pick = (id) => { setShared(AGENTS_LAYOUT_STORE, id); closeOverlay(props().overlay); };
    return v_flex().id("view-menu").track_focus(this.handle).w_full().p(4).bg(t.popover).text_size(12.5)
      .on_key_down((e, cx) => {
        const n = Number(e.key);
        if (e.key === "escape") closeOverlay(props().overlay);
        else if (n >= 1 && n <= AGENTS_LAYOUTS.length) pick(AGENTS_LAYOUTS[n - 1].id);
        cx.stop_propagation();
      })
      .child(div().px(8).pt(5).pb(3).text_size(11).font_medium().text_color(t.unknown).child("Group agents"))
      .children(AGENTS_LAYOUTS.map((l, i) => h_flex().id(`view-${l.id}`).h(26).px(8).gap(8).items_center().rounded(5).text_color(t.foreground)
        .cursor_pointer().hover((s) => s.bg(t.hover))
        .on_click(() => pick(l.id))
        .child(h_flex().w(14).flex_none().justify_center().when(l.id === current, (el) => el.child(svg(icon("tick")).size(13).text_color(t.accent))))
        .child(div().flex_1().child(l.label))
        .child(div().flex_none().font_family(MONO_FONT).text_size(11).text_color(t.unknown).child(`⌃${i + 1}`))));
  }

  // A right-click menu's item: its icon, its label; isApart puts a line above it.
  /** @param {any} t @param {{ id: string, label: string, iconName: string, onPick: () => void, isApart?: boolean }} item */
  menuItem(t, { id, label, iconName, onPick, isApart = false }) {
    return v_flex()
      .when(isApart, (el) => el.child(div().mx(7).my(4).h(1).bg(t.border)))
      .child(h_flex().id(`menu-${id}`).h(28).px(8).gap(8).rounded(5).items_center()
        .text_color(t.foreground).cursor_pointer().hover((s) => s.bg(t.hover))
        .on_click(() => { closeOverlay(props().overlay); onPick(); })
        .child(h_flex().w(14).flex_none().justify_center().child(svg(icon(iconName)).size(13).text_color(t.dim)))
        .child(div().flex_1().truncate().child(label)));
  }

  // Right-click on an agent: New agent (a lead: one under it), Rename, Pin (By status only) and Close.
  renderMenu(t) {
    const model = readModel({ isCollapsed: false });
    const a = model.list.find((x) => x.address === props().agentMenu.address);
    if (!a) return div().p(10).bg(t.popover).text_size(12).text_color(t.dim).child("That agent is gone.");
    const isLead = model.leads.some((l) => l.address === a.address) && isLocal(a.address);
    return v_flex().id("agent-menu").w_full().p(4).bg(t.popover).text_size(12.5)
      .when(isLead, (el) => el.child(this.menuItem(t, { id: "new-child", label: "New agent", iconName: "plus",
        onPick: () => this.openNewAgent({ space: a.space, lead: a.address }) })))
      .child(this.menuItem(t, { id: "rename", label: "Rename", iconName: "pen", isApart: isLead, onPick: () => this.openRename(a.address) }))
      .when(isPinnable(), (el) => el.child(this.menuItem(t, { id: "pin", label: a.pinned ? "Unpin" : "Pin to the top", iconName: "pin",
        onPick: () => run("terminal.pin", { terminal: a.address, pinned: !a.pinned }) })))
      .child(this.menuItem(t, { id: "close", label: "Close", iconName: "x", isApart: true, onPick: () => closeAgent(a) }));
  }

  // Right-click on a space's or machine's header: New agent there; a space also Close space.
  /** @param {any} t */
  renderGroupMenu(t) {
    const { space, machine } = props().groupMenu;
    return v_flex().id("group-menu").w_full().p(4).bg(t.popover).text_size(12.5)
      .child(this.menuItem(t, { id: "new", label: "New agent", iconName: "plus",
        onPick: () => this.openNewAgent(space ? { space } : { machine }) }))
      .when(Boolean(space), (el) => el.child(this.menuItem(t, { id: "close-space", label: "Close space", iconName: "x", isApart: true,
        onPick: () => run("space.close", { id: space }) })));
  }

  // The rename box: the machine name box's look, one name field.
  initRename({ address }) {
    const model = readModel({ isCollapsed: false });
    const a = model.list.find((x) => x.address === address);
    this.nameInput = InputState.new({ placeholder: a ? model.autoWords(a) : "Name" });
    this.nameInput.set_value(model.labelsOf.get(address)?.[AGENT_NAME_LABEL] ?? "");
    this.nameInput.on("change", (_e, cx) => cx.notify());
    this.nameInput.on("submit", () => this.handleRename());
    this.nameInput.focus();
  }

  // Empty name: its own title again.
  handleRename() {
    request({ kind: "rename", address: props().renameAgent.address, name: this.nameInput.value() });
    closeOverlay(props().overlay);
  }

  // A box's header: an optional mark, its title and a close button (Esc closes it too).
  /** @param {any} t @param {{ title: string, mark?: any }} params */
  boxHeader(t, { title, mark = null }) {
    return h_flex().flex_none().gap(8).items_center()
      .when(Boolean(mark), (el) => el.child(mark))
      .child(div().flex_1().min_w(0).truncate().text_size(13.5).font_semibold().text_color(t.foreground).child(title))
      .child(div().id("box-close").role("button").accessibility_label("Close").tooltip("Close").size(24).flex_none().flex()
        .items_center().justify_center().rounded(6).text_color(t.dim).cursor_pointer()
        .hover((s) => s.bg(t.hover).text_color(t.foreground))
        .on_mouse_down("left", stop)
        .on_click(() => closeOverlay(props().overlay))
        .child(svg(icon("x")).size(14)));
  }

  // A small box's footer: a hint, Cancel and the main button (off until it can run).
  boxFooter(t, { hint, label, isReady = true, onSave }) {
    return h_flex().mt(2).gap(6).items_center()
      .child(div().flex_1().min_w(0).truncate().text_size(10.5).text_color(t.dim).child(hint))
      .child(div().id("box-cancel").h(24).px(9).flex().items_center().rounded(6).text_size(12).text_color(t.dim)
        .cursor_pointer().hover((s) => s.text_color(t.foreground)).on_click(() => closeOverlay(props().overlay)).child("Cancel"))
      .child(div().id("box-save").h(24).px(10).flex().items_center().rounded(6).text_size(12).font_medium()
        .bg(t.solid).text_color(t.solid_foreground).opacity(isReady ? 1 : 0.5)
        .when(isReady, (el) => el.cursor_pointer().hover((s) => s.opacity(0.88)).on_click(() => onSave()))
        .child(label));
  }

  field(t, { label, hint, input, isFocused = true }) {
    return v_flex().gap(4)
      .child(h_flex().justify_between().text_size(10.5).text_color(t.dim).child(label).child(hint))
      .child(h_flex().h(26).px(8).items_center().rounded(6).border(1).border_color(isFocused ? t.accent : t.border).bg(t.background).on_mouse_down("left", stop)
        .child(Input.new(input).flex_1().text_size(12.5).text_color(t.foreground)));
  }

  // The first task: a growing textarea, and under it the skills matching a typed /word, a list that
  // scrolls. ↑↓ move, ↵ or Tab picks, Esc hides it; a click picks too.
  /** @param {Record<string, `#${string}`>} t The theme colors. */
  taskField(t) {
    const { matches } = this.skillSuggestions();
    const isFocused = Boolean(this.isTaskFocused);
    const isOpen = matches.length > 0;
    const picked = Math.min(this.skillIndex, matches.length - 1);
    /** @param {number} step @param {import("gpui-kit").Context} cx */
    const move = (step, cx) => {
      this.skillIndex = (picked + step + matches.length) % matches.length;
      this.skillScroll.scroll_to_item(this.skillIndex);
      cx.notify();
    };
    return v_flex().gap(4).min_h(0).flex_shrink(1)
      .child(h_flex().justify_between().text_size(10.5).text_color(t.dim)
        .child("Task").child("↵ start · ⇧↵ new line · / skills"))
      .child(v_flex().relative().h(this.taskHeight).min_h(TASK_HEIGHT.min).flex_shrink(1).px(8).py(5).rounded(6).border(1)
        .border_color(isFocused ? t.accent : t.border).bg(t.background).on_mouse_down("left", stop)
        .when(!isOpen, (el) => el.key_context(TASK_CONTEXT)
          .on_action("task-start", () => this.handleNewAgent())
          .on_action("task-newline", (_e, cx) => { this.taskInput.replace("\n"); cx.notify(); }))
        .when(isOpen, (el) => el.key_context(SKILL_PICK_CONTEXT)
          .on_action("skill-prev", (_e, cx) => move(-1, cx))
          .on_action("skill-next", (_e, cx) => move(1, cx))
          .on_action("skill-pick", (_e, cx) => { this.handlePickSkill(matches[picked]); cx.notify(); })
          .on_action("skill-dismiss", (_e, cx) => { this.dismissedQuery = this.queryKey(); cx.notify(); }))
        .child(Textarea.new(this.taskInput).size_full().text_size(12.5).text_color(t.foreground))
        .child(this.taskGrip(t)))
      .when(isOpen, (el) => el.child(v_flex().p(3).rounded(6).border(1).border_color(t.border).bg(t.popover)
        // A fixed height and a plain scroll area: overflow_y_scrollbar's wrapper drops max_h and never scrolls.
        .child(v_flex().relative().h(Math.min(matches.length, SKILL_ROWS) * SKILL_ROW_PX)
          .child(v_flex().id("skill-list").size_full().overflow_y_scroll().track_scroll(this.skillScroll)
          .children(matches.map((name, i) => h_flex().id(`skill-${name}`).h(SKILL_ROW_PX).flex_none().px(6).gap(6).items_center().rounded(4)
            .font_family(MONO_FONT).text_size(11.5).text_color(t.foreground).cursor_pointer()
            .when(i === picked, (row) => row.bg(t.hover))
            .hover((s) => s.bg(t.hover))
            .on_mouse_down("left", stop)
            .on_click((_e, cx) => { this.handlePickSkill(name); cx.notify(); })
            .child(div().flex_1().min_w(0).truncate().child(`/${name}`)))))
          .when(matches.length > SKILL_ROWS, (list) => list.child(Scrollbar.vertical("skill-list").absolute().inset_0())))
        .child(div().px(6).pt(3).text_size(10).text_color(t.dim).child(`${matches.length} ${matches.length === 1 ? "skill" : "skills"} · ↑↓ move · ↵ or tab pick · esc hide`))));
  }

  // The task's bottom edge: drag it to make the task taller or shorter. The box follows the pointer
  // anywhere in the window until the button goes up.
  /** @param {Record<string, `#${string}`>} t The theme colors. */
  taskGrip(t) {
    return h_flex().id("task-grip").absolute().left(0).right(0).bottom(0).h(TASK_GRIP_PX).justify_center().items_end().pb(2)
      .cursor_ns_resize().tooltip("Drag to resize")
      .on_mouse_down("left", (e, cx) => {
        this.taskDrag = { startY: e.position.y, startHeight: this.taskHeight };
        cx.stop_propagation();
      })
      .child(div().w(28).h(3).rounded(2).bg(this.taskDrag ? t.accent : t.border));
  }

  /** @param {{ y: number }} params */
  handleTaskDrag({ y }) {
    if (!this.taskDrag) return;
    const { startY, startHeight } = this.taskDrag;
    this.taskHeight = Math.min(TASK_HEIGHT.max, Math.max(TASK_HEIGHT.min, startHeight + y - startY));
  }

  // A labelled group of fields.
  /** @param {any} t @param {{ title: string }} params */
  section(t, { title }) {
    return v_flex().gap(8).child(div().text_size(10.5).font_medium().text_color(t.dim).child(title));
  }

  renderRename(t) {
    const { address } = props().renameAgent;
    return v_flex().id("rename-agent").size_full().p(14).gap(12).bg(t.popover).text_size(12.5)
      .child(this.boxHeader(t, { title: "Rename agent" }))
      .child(this.field(t, { label: "Agent name", hint: address, input: this.nameInput }))
      .child(div().flex_1())
      .child(this.boxFooter(t, { hint: "↵ save · empty: its own title", label: "Save", onSave: () => this.handleRename() }));
  }

  // The new agent box: its task (several lines, / suggests skills), its repo (the focused space's,
  // or Auto: Claude picks), New worktree and its lead. The task names it.
  // Opened from an Omnia row: its task (/skill ref), branch and repo come filled in, and the row's
  // repo is fixed: New worktree, or its repo's space.
  /** @param {{ space: string | null, machine?: string | null, where?: string, lead?: string | null, task?: string, branch?: string | null, repo?: string | null, row?: Record<string, any> | null }} params @param {import("gpui-kit").Context} cx */
  initNewAgent({ space, machine, where = "space", lead = null, task = "", branch = null, repo = null, row = null }, cx) {
    this.taskInput = TextareaState.new({ placeholder: "What should it do? Paste a Linear ticket or a PR link. / for skills" });
    this.taskHeight = TASK_HEIGHT.initial;
    // A drag of the task's bottom edge: where the pointer and the height were at its press.
    /** @type {{ startY: number, startHeight: number } | null} */
    this.taskDrag = null;
    // An Omnia row: its start, handed back to the panel when no lead takes it (gh44-omnia openRowBox).
    this.rowStart = row;
    // The lead brief, read fresh each time the box opens, for Start as lead's first message.
    /** @type {string | null} */
    this.leadBrief = null;
    void readTextFile(`${appHome()}/${LEAD_BRIEF_FILE}`).then((text) => { this.leadBrief = text; })
      // Unreadable: getLeadPrompt falls back to its short brief.
      .catch(() => { this.leadBrief = null; });
    // The Repo select starts on the space's repo; a pick of another one wins over a ticket's own.
    this.defaultRepo = getDefaultRepo({ space, spaceRepos: readSpaceRepos() });
    setShared(REPO_PICK_STORE, { value: this.defaultRepo });
    /** @type {string[]} */
    this.listedRepos = [];
    // New worktree: null follows the task (on for a ticket or PR link); a click sets it for good.
    /** @type {boolean | null} */
    this.worktreeChoice = row ? where === WORKTREE_WHERE && Boolean(row.canWorktree) : null;
    setShared(LEAD_PICK_STORE, { value: lead ?? NO_LEAD });
    this.rowBranch = branch;
    this.rowRepo = repo;
    if (task) {
      this.taskInput.set_value(task);
      this.taskInput.set_selected_range({ start: task.length, end: task.length });
    }
    this.isTaskFocused = true;
    /** @type {string[]} */
    this.skills = [];
    /** @type {string | null} */
    this.lastQuery = null;
    this.skillIndex = 0;
    this.skillScroll = ScrollHandle.new();
    this.dismissedQuery = null;
    cx.bind_keys([...SKILL_KEYS, ...TASK_KEYS]);
    // A new /word starts the list at its top.
    this.taskInput.on("change", (_e, cx) => {
      const key = this.queryKey();
      if (key !== this.lastQuery) { this.lastQuery = key; this.skillIndex = 0; this.skillScroll.scroll_to_item(0); }
      cx.notify();
    });
    // ⌘↵ starts too.
    this.taskInput.on("submit", (e) => { if (e.secondary) this.handleNewAgent(); });
    this.taskInput.on("focus", (_e, cx) => { this.isTaskFocused = true; cx.notify(); });
    this.taskInput.on("blur", (_e, cx) => { this.isTaskFocused = false; cx.notify(); });
    this.taskInput.focus();
    cx.spawn(async (/** @type {import("gpui-kit").AsyncContext} */ cx) => {
      this.skills = await loadSkills({ space, machine });
      cx.notify();
    });
    if (!machine && !row) {
      cx.spawn(async (/** @type {import("gpui-kit").AsyncContext} */ cx) => {
        this.listedRepos = await loadRepos();
        cx.notify();
      });
    }
  }

  // The /word at the cursor of the first task, as a key: where it starts and what is typed; null for none.
  queryKey() {
    const query = getSkillQuery({ text: this.taskInput.value(), cursor: this.taskInput.selected_range().end });
    return query ? `${query.start}:${query.typed}` : null;
  }

  // The skills matching the /word at the cursor of the first task, and where that word starts.
  // None once Esc hid them, until the /word changes.
  skillSuggestions() {
    const text = this.taskInput.value();
    const query = this.isTaskFocused ? getSkillQuery({ text, cursor: this.taskInput.selected_range().end }) : null;
    if (!query || this.dismissedQuery === `${query.start}:${query.typed}`) return { query: null, matches: [] };
    return { query, matches: getSkillMatches({ skills: this.skills, typed: query.typed, limit: SKILL_SUGGESTIONS }) };
  }

  /** @param {string} name */
  handlePickSkill(name) {
    const { query } = this.skillSuggestions();
    if (!query) return;
    const next = insertSkill({ text: this.taskInput.value(), cursor: this.taskInput.selected_range().end, start: query.start, name });
    this.taskInput.set_value(next.text);
    this.taskInput.set_selected_range({ start: next.cursor, end: next.cursor });
    this.taskInput.focus();
  }

  // The Lead select: none, start as a lead, or a lead on this computer to start under.
  newAgentLead() {
    const value = /** @type {{ value?: string } | undefined} */ (shared(LEAD_PICK_STORE))?.value;
    const under = this.model?.leads ?? readModel({ isCollapsed: false }).leads;
    const lead = under.find((l) => l.address === value && isLocal(l.address)) ?? null;
    return { asLead: value === AS_LEAD, lead };
  }

  get isLead() {
    return this.newAgentLead().asLead;
  }

  // The Repo select's value: a repo name or Auto.
  newAgentRepo() {
    const value = /** @type {{ value?: unknown } | undefined} */ (shared(REPO_PICK_STORE))?.value;
    return typeof value === "string" && value ? value : AUTO_REPO;
  }

  // New worktree: never for a lead (it starts its children's worktrees itself); a row's only when its
  // ticket can have one; else the click, or on for a ticket or PR link.
  isWorktreeOn() {
    if (this.isLead) return false;
    if (this.rowStart) return Boolean(this.rowStart.canWorktree) && this.worktreeChoice === true;
    return this.worktreeChoice ?? hasWorkLink(this.taskInput.value());
  }

  // What Start does now, or null while it can't: a lead needs a task. A new space starts without one
  // (omnia-work names a worktree's branch work-<id>; Auto with no task asks you for the repo).
  newAgentPlan() {
    const { machine, space } = props().newAgent;
    const { asLead, lead } = this.newAgentLead();
    if (lead) return { kind: /** @type {const} */ ("child") };
    // An Omnia row not under a lead: the panel starts it (as a lead too), in its new worktree or its repo's space.
    if (this.rowStart && (this.isWorktreeOn() || space)) return { kind: /** @type {const} */ ("row") };
    const task = this.taskInput.value().trim();
    const repo = this.newAgentRepo();
    const plan = getStartPlan({
      task, repo, isRepoPicked: repo !== this.defaultRepo, isWorktree: this.isWorktreeOn(), isLead: asLead,
      spaceRepos: readSpaceRepos(), ownSpace: space ?? null, machine,
    });
    return asLead && !task ? null : plan;
  }

  handleNewAgent() {
    const plan = this.newAgentPlan();
    if (!plan) return;
    const { space } = props().newAgent;
    const task = this.taskInput.value().trim();
    const { asLead, lead } = this.newAgentLead();
    const isWorktree = this.isWorktreeOn();
    if (plan.kind === "row" && this.rowStart) {
      const { skill, target, role, isBackground, store } = this.rowStart;
      setShared(store, { skill, target, role, isBackground, isWorktree, prompt: asLead ? getLeadPrompt({ task, brief: this.leadBrief }) : task, space: isWorktree ? null : space });
      run("gh44-omnia.start-row");
      closeOverlay(props().overlay);
      return;
    }
    // Under a lead: in a new worktree on the row's (or the task's ticket's) branch, else in the
    // row's space's folder, else in the lead's checkout.
    const isRowWorktree = Boolean(this.rowStart) && isWorktree;
    const folder = this.rowStart && space ? spaceFolder(space) : null;
    request({
      kind: "newAgent", asLead, lead: lead?.address ?? null, plan: plan.kind === "child" ? null : plan,
      branch: lead && isRowWorktree ? this.rowBranch : null, repo: lead ? this.rowRepo : null, folder: lead && !isRowWorktree ? folder : null,
      name: task ? getQuickName(task) : DEFAULT_NAME, isNamed: !task, task,
    });
    closeOverlay(props().overlay);
  }

  // Opens the Omnia panel's select menu under the pressed button (its box from the mouse down).
  // groups: several, each with its title (or none: a line before it); else one, titled title.
  /** @param {{ store: string, title: string, value: string, options?: { value: string, label: string }[], groups?: { title: string, options: { value: string, label: string }[] }[], anchor: any }} params */
  openPick({ store, title, value, options = [], groups = [{ title, options }], anchor }) {
    setShared(store, { value });
    const extra = groups.length > 1 ? groups.reduce((sum, g) => sum + (g.title ? PICK_MENU.title : PICK_MENU.line), 0) : 0;
    const rows = groups.reduce((sum, g) => sum + g.options.length, 0);
    const height = Math.min(PICK_MENU.max, rows * PICK_MENU.row + extra + PICK_MENU.padding + PICK_MENU.search);
    const at = anchor ? { x: Math.max(0, anchor.left), y: anchor.top + anchor.height + PICK_MENU.gap } : "pointer";
    openOverlay({
      mod: "gh44-omnia", kind: "popup", width: PICK_MENU.width, height, at,
      props: { menu: { store, groups: groups.map((g) => ({ ...g, field: "value", isMulti: false })), anchor, align: "left", height } },
    });
  }

  // A labelled select, as the Omnia panel draws one: a mark, its value and a chevron. Disabled: dimmed,
  // its reason as a tooltip, and a click does nothing.
  pickField(t, { id, label, text, mark = null, onOpen, disabledReason = null }) {
    let anchor = null;
    const isDisabled = disabledReason !== null;
    return v_flex().flex_1().min_w(0).gap(4)
      .child(div().text_size(10.5).text_color(t.dim).child(label))
      .child(h_flex().id(`pick-${id}`).h(28).px(8).gap(7).items_center().rounded(6).border(1).border_color(t.input).bg(t.background)
        .on_mouse_down("left", (e, cx) => {
          anchor = e.local_position && e.bounds ? { left: e.position.x - e.local_position.x, top: e.position.y - e.local_position.y, width: e.bounds.width, height: e.bounds.height } : null;
          cx.stop_propagation();
        })
        .when(isDisabled, (el) => el.opacity(DISABLED_OPACITY).tooltip(disabledReason ?? ""))
        .when(!isDisabled, (el) => el.cursor_pointer().hover((s) => s.bg(t.hover))
          .on_click((_e, cx) => { cx.stop_propagation(); onOpen(anchor); }))
        .when(Boolean(mark), (el) => el.child(mark))
        .child(div().flex_1().min_w(0).truncate().text_size(12.5).text_color(t.foreground).child(text))
        .child(svg(icon("chevron")).size(12).flex_none().text_color(t.muted)));
  }

  // The Lead select: No lead, Start as lead (it gets the lead brief with the task and starts its
  // agents as children), or Under a lead (a child of it: a pane in its tab).
  /** @param {any} t */
  leadField(t) {
    const { asLead, lead } = this.newAgentLead();
    const leads = (this.model?.leads ?? []).filter((l) => isLocal(l.address));
    const options = [
      { value: NO_LEAD, label: "No lead" },
      { value: AS_LEAD, label: "Start as lead" },
      ...leads.map((l) => ({ value: l.address, label: `Under ${l.name}` })),
    ];
    const text = asLead ? "Start as lead" : lead ? `Under ${lead.name}` : "No lead";
    return this.pickField(t, {
      id: "lead", label: "Lead", text,
      mark: svg(icon("crown")).size(12).flex_none().text_color(asLead || lead ? t.ansi3 : t.muted),
      onOpen: (/** @type {any} */ anchor) => this.openPick({ store: LEAD_PICK_STORE, title: "Lead", value: asLead ? AS_LEAD : lead?.address ?? NO_LEAD, options, anchor }),
    });
  }

  // The Repo select: Auto (Claude picks), then the repos folder's repos by folder and open spaces'. Locked
  // (shown, not pickable) under a lead, on its repo, and for an Omnia row, on the row's.
  /** @param {any} t @param {{ lockedRepo: string | null, disabledReason: string | null }} params */
  repoField(t, { lockedRepo, disabledReason }) {
    const repo = lockedRepo ?? this.newAgentRepo();
    const isAuto = repo === AUTO_REPO;
    const repoSpace = readSpaceRepos().find((s) => s.repo === repo)?.space ?? null;
    const groups = [
      { title: "", options: [{ value: AUTO_REPO, label: "Auto: Claude picks" }] },
      ...getRepoGroups({ listed: this.listedRepos, spaceRepos: readSpaceRepos() })
        .map((g) => ({ title: g.title, options: g.repos.map((name) => ({ value: name, label: name })) })),
    ];
    return this.pickField(t, {
      id: "repo", label: "Repo", text: isAuto ? (lockedRepo ? "The lead's repo" : "Auto: Claude picks") : repo,
      mark: repoSpace ? this.spaceMark(t, repoSpace) : svg(chromeIcon(isAuto ? "search" : "branch")).size(12).flex_none().text_color(t.muted),
      onOpen: (/** @type {any} */ anchor) => this.openPick({ store: REPO_PICK_STORE, title: "Repo", value: repo, groups, anchor }),
      disabledReason,
    });
  }

  // New worktree: a check with its label; a click sets it for good. Disabled: dimmed, off, its reason as a tooltip.
  /** @param {any} t @param {{ isOn: boolean, label: string, disabledReason?: string | null }} params */
  worktreeCheck(t, { isOn, label, disabledReason = null }) {
    const isDisabled = disabledReason !== null;
    return h_flex().id("new-worktree").role("check_box").accessibility_label("New worktree").h(24).gap(7).items_center().self_start()
      .text_size(12.5).text_color(t.foreground)
      .on_mouse_down("left", stop)
      .when(isDisabled, (el) => el.opacity(DISABLED_OPACITY).tooltip(disabledReason ?? ""))
      .when(!isDisabled, (el) => el.cursor_pointer().on_click((_e, cx) => { this.worktreeChoice = !isOn; cx.notify(); }))
      .child(div().size(14).flex_none().flex().items_center().justify_center().rounded(4).border(1)
        .border_color(isOn ? t.accent : t.input).bg(isOn ? t.accent : t.background)
        .when(isOn, (el) => el.child(svg(icon("tick")).size(10).text_color(t.accent_foreground))))
      .child(div().min_w(0).truncate().child(label));
  }

  renderNewAgent(t) {
    const { machine, space } = props().newAgent;
    const isMachine = machine !== null && machine !== undefined;
    const model = readModel({ isCollapsed: false });
    this.model = model;
    const plan = this.newAgentPlan();
    const under = this.newAgentLead().lead;
    const isWorktree = this.isWorktreeOn();
    const rowSpace = spaces().find((x) => x.id === space) ?? null;
    const worktreeName = this.rowStart?.worktreeName ?? "";
    // The repo and New worktree: not on another machine (opened on this computer: ""). Shown but
    // disabled, with the reason, where they don't apply: under a lead (its pane opens beside it, in
    // its repo), a row's fixed repo, and a lead's worktree (it starts its children's itself).
    const isRemote = Boolean(machine);
    const leadRepo = under ? getDefaultRepo({ space: under.space, spaceRepos: readSpaceRepos() }) : null;
    const repoLock = getRepoLock({ leadRepo, isLeadPicked: Boolean(under), rowRepo: this.rowStart ? this.rowRepo ?? this.newAgentRepo() : null });
    const worktreeOff = getWorktreeOffReason({ isLead: this.isLead, isUnderLead: Boolean(under), row: this.rowStart });
    const preview = (() => {
      if (!plan) return "A lead needs a task";
      switch (plan.kind) {
        case "machine": return `New space on ${machineName(machine || null)}`;
        case "tab": return `${this.isLead ? "Lead" : "New tab"} in ${spaces().find((x) => x.id === plan.space)?.name ?? ""}`;
        case "work": return `${plan.what} · ${plan.how}`;
        case "child": {
          if (this.rowStart && isWorktree && this.rowBranch) return `A pane beside its lead · worktree ${this.rowBranch}`;
          if (this.rowStart && rowSpace) return `A pane beside its lead · in ${rowSpace.name}'s folder`;
          return `A pane beside its lead · ${getChildPlan({ task: this.taskInput.value() }).how}`;
        }
        case "row": {
          const what = this.isLead ? "Lead" : "New tab";
          return isWorktree ? `${what} in a new worktree ${worktreeName}` : `${what} in ${rowSpace?.name ?? ""}`;
        }
        default: {
          /** @type {never} */
          const unknownPlan = plan;
          return unknownPlan;
        }
      }
    })();
    return v_flex().id("new-agent").size_full().p(16).gap(14).bg(t.popover).text_size(12.5)
      .on_window_mouse_move((e, cx) => {
        if (!this.taskDrag) return;
        if (e.pressed_button !== "left") { this.taskDrag = null; cx.notify(); return; }
        this.handleTaskDrag({ y: e.position.y });
        cx.notify();
      })
      .on_window_mouse_up("left", (_e, cx) => { if (this.taskDrag) { this.taskDrag = null; cx.notify(); } })
      .child(this.boxHeader(t, {
        title: isMachine ? `New agent on ${machineName(machine || null)}` : "New agent",
        // Claude's own icon, as a running Claude agent's row shows it.
        mark: this.agentIcon(t, { program: agents().find((a) => a.program?.key === "claude")?.program ?? null, isLead: this.isLead }),
      }))
      .child(this.taskField(t))
      // Where it starts, in the order one decides it: the Lead first (under a lead, Repo and New
      // worktree follow from it), then the Repo and, under it, New worktree.
      .child(this.section(t, { title: "Where it starts" }).flex_none()
        .child(h_flex().gap(10)
          .child(this.leadField(t))
          .when(!isRemote, (el) => el.child(this.repoField(t, repoLock))))
        .when(!isRemote, (el) => el.child(this.worktreeCheck(t, {
          isOn: worktreeOff === null && isWorktree,
          label: this.rowStart ? `New worktree · ${worktreeName}` : "New worktree",
          disabledReason: worktreeOff,
        }))))
      .child(div().flex_1())
      .child(this.boxFooter(t, { hint: preview, label: "Start ↵", isReady: Boolean(plan), onSave: () => this.handleNewAgent() }));
  }

  // ── The list ──

  // The view button's box, from its mouse down: the view menu opens under it.
  openViewMenu() {
    const box = this.viewAnchor;
    const at = box ? { x: Math.max(0, box.left + box.width - VIEW_MENU_BOX.width), y: box.top + box.height + 4 } : "pointer";
    openOverlay({ mod: "gh44-agents", kind: "popup", ...VIEW_MENU_BOX, at, props: { viewMenu: true } });
  }

  render() {
    const t = theme();
    const p = props() ?? {};
    if (p.renameAgent) return this.renderRename(t);
    if (p.newAgent) return this.renderNewAgent(t);
    if (p.viewMenu) return this.renderViewMenu(t);
    if (p.agentMenu) return this.renderMenu(t);
    if (p.groupMenu) return this.renderGroupMenu(t);
    const collapsed = narrow();
    const isFolded = !collapsed && isSectionFolded();
    const layoutId = getAgentsLayout(shared(AGENTS_LAYOUT_STORE));
    const model = readModel({ isCollapsed: collapsed });
    this.model = model;
    const shown = focused()?.agent;
    const now = Date.now();
    this.track(model.list, now);
    const listed = new Set(model.list.map((a) => a.address));
    // By status walks the stock priority order: most recently changed first.
    const byRecent = layoutId === "status" ? [...model.list].sort((x, y) => this.since(y) - this.since(x) || y.seq - x.seq) : model.list;
    const machines = [null, ...new Set(spaces().map((s) => s.machine).filter(Boolean))].map((m) => ({ id: m, name: machineName(m) }));
    const { groups, order } = groupAgents({
      agents: byRecent, layout: layoutId, leads: model.leads, machines,
      spaces: spaces().map((s) => ({ id: s.id, name: s.name, machine: s.machine ?? null, parent: (shared(PARENTS_STORE) ?? {})[s.id] ?? null })),
    });
    setAgentOrder(order);
    const byAddress = new Map(model.list.map((a) => [a.address, a]));
    const ctx = { model, now, shown };

    const compactRow = (a) => h_flex().flex_none().justify_center().child(h_flex()
      .id(`ag-${a.address}`).relative().size(RAIL_CELL - 2).rounded(7).flex_none().items_center().justify_center()
      .when(a.focused, (el) => el.bg(t.selected))
      .hover((s) => s.bg(t.hover))
      .on_click(() => run("pane.focus", { pane: a.pane }))
      .child(this.agentBadge(t, a, { isLead: model.leads.some((l) => l.address === a.address) })));
    fitRail(BLOCK_ID, { px: 17 + order.length * RAIL_STEP });
    const rows = collapsed
      ? order.map((address) => compactRow(byAddress.get(address)))
      : groups.flatMap((g) => this.groupTree(t, g, ctx));
    const viewLabel = AGENTS_LAYOUTS.find((l) => l.id === layoutId)?.label ?? "";

    return v_flex()
      .id("agents-root")
      .size_full()
      .on_window_mouse_up("left", (_e, cx) => this.handleDrop(cx))
      .min_h(0)
      .when(!collapsed, (el) => el.border_t(1).border_color(t.border))
      .when(collapsed, (el) => el.child(h_flex().h(9).flex_none().items_end().justify_center().child(div().w(16).h(1).bg(t.border))))
      .text_size(13)
      .when(!collapsed, (el) => el.child(h_flex().h(HEADER_PX).pl(10).pr(10).flex_none().gap(8).items_center()
        .child(h_flex().id("agents-fold").flex_1().min_w(0).h_full().gap(6).items_center().cursor_pointer()
          .on_click(() => toggleSectionFold())
          .child(svg(icon(isFolded ? "chevron-right" : "chevron")).size(12).flex_none().text_color(t.unknown))
          .child(div().flex_none().text_size(11.5).font_medium().text_color(t.dim).child("Agents"))
          .child(div().flex_1().min_w(0).truncate().text_size(11.5).text_color(t.unknown).child(`· ${viewLabel}`)))
        .child(this.foldAllButton(t, groups))
        .child(div().id("view-button").size(22).flex_none().flex().items_center().justify_center().rounded(5).text_color(t.dim)
          .cursor_pointer().hover((s) => s.bg(t.hover).text_color(t.foreground)).tooltip("Group agents")
          .on_mouse_down("left", (e, cx) => {
            this.viewAnchor = e.local_position && e.bounds ? { left: e.position.x - e.local_position.x, top: e.position.y - e.local_position.y, width: e.bounds.width, height: e.bounds.height } : null;
            cx.stop_propagation();
          })
          .on_click(() => this.openViewMenu())
          .child(svg(icon("view")).size(14)))))
      .when(model.list.length === 0 && !collapsed && !isFolded, (el) =>
        el.child(div().px(16).pt(6).text_size(12).text_color(t.dim).child("No agent status yet. Agents show up here when they report their status. Older versions and agents inside tmux may not.")))
      .when(!isFolded && !collapsed, (el) => el.child(v_flex().id("ag-list").flex_1().min_h(0).pt(2).pb(10).overflow_y_scrollbar().mode("always").children(rows)))
      // The rail has no room for a scrollbar: it would push its cells off center.
      .when(collapsed, (el) => el.child(v_flex().id("ag-list").flex_1().min_h(0).pt(8).gap(2).overflow_y_scroll().children(rows)));
  }
}
