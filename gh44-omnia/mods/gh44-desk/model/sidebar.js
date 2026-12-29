// Pure, so tests/ can load it.
// The Sections sidebar as a flat row model (03 §4.4, §4.5, §4.18; desk.js treeSections): Spaces
// (machines, their spaces, the worktrees of a space with more than one checkout), Agents · By space
// (Pinned, one group per space with its teams) and Terminals · By space. Each row
// carries its kind, depth (one 18px indent per level), fold key, tail, chip, count and menu key, so
// parts/sidebar.js only draws, and the keyboard tree (2.6, model/treeNav.js) walks the same list.
import { MIN_ROWS } from "./sectionSplit.js";
import { getTeam, isLead } from "./team.js";
import { getUrgentState, getTeamState } from "./urgent.js";
import { isAgentTerminal, getCountsLine, LOCAL_MACHINE } from "./world.js";
import { isAttention, getWaitText, STATE_WORDS } from "./states.js";
import { MINUTE_MS } from "../lib/omnia/time.js";
import { getAttention } from "./attention.js";
import { getNoteText } from "./permission.js";
import { getMachineLabel } from "../lib/spaces/machineNames.js";
import { getTerminalRows } from "../lib/running/running.js";
import { getLabelRank } from "../lib/agents/ranks.js";
import { SEARCH_COPY, getSearchResults, isSearching } from "./search.js";
import { getSectionOrder } from "./rules.js";
import { getViewClaims, getRulesText, getView, getViewName, VIEW_COPY, QUICK_COPY } from "./views.js";
import { sortBySaved, getSectionSlot } from "./spaceOrder.js";
import { withTreeGuides } from "./treeGuides.js";
import { SIZE } from "./tokens.js";

const SPACE_LABEL = "herdr.space";
const TAB_LABEL = "herdr.tab";
// By status (desk.js treeStatus): the groups top to bottom with the comp's names.
// mark: the state its head's square shows (gh44-agents statusMark).
const STATUS_GROUPS = [
  { key: "needs", name: "Needs you", mark: "needs" },
  { key: "blocked", name: "Blocked", mark: "blocked" },
  { key: "working", name: "Working", mark: "working" },
  { key: "idle", name: "Idle", mark: "idle" },
  { key: "done", name: "Done", mark: "done" },
];

// The group of rows whose space this window does not show.
export const OTHER_SPACE = "elsewhere";
export const OTHER_SPACE_NAME = "Other spaces";

// Fold keys (omnia.desk.fold): true is folded. Spaces starts folded (store.js).
export const FOLD = {
  spaces: "sec:spaces",
  agents: "sec:agents",
  terms: "sec:terms",
  pinned: "pn",
  // By leader's No lead group.
  noLead: "nl",
  /** @param {string} machine */
  machine: (machine) => `mc:${machine}`,
  /** @param {string} space */
  worktrees: (space) => `wt:${space}`,
  /** @param {string} space */
  agentSpace: (space) => `as:${space}`,
  /** @param {string} id */
  lead: (id) => `ld:${id}`,
  /** @param {string} space */
  termSpace: (space) => `tm:${space}`,
  /** @param {string} group */
  status: (group) => `st:${group}`,
  /** @param {string} space */
  mergedSpace: (space) => `sp:${space}`,
};

// The sidebar's layout (omnia.desk.side, round 3 item 3): Sections (Spaces, Agents, Terminals) or
// Merged (one tree of spaces, each with its teams then its terminals). Merged has no lens: the view
// menu, ⌥n and everything view-related (filing into sections, Save as view, quick views) ask isMerged.
export const SIDE = { sections: "sections", merged: "merged" };

/** @param {unknown} side */
export const isMerged = (side) => side === SIDE.merged;

// The Agents section's lens (omnia.desk.lens): By space, By status, or a custom view's id (2.8).
export const LENS = { spaces: "spaces", status: "status", lead: "lead" };
// The lenses every window has, in the view menu's order (⌥1 ⌥2 ⌥3); custom views follow.
export const BUILT_IN_LENSES = [LENS.spaces, LENS.status, LENS.lead];

// Copy from comps/b/desk.js, verbatim.
export const SIDEBAR_COPY = {
  spaces: "Spaces",
  agents: "Agents",
  terminals: "Terminals",
  bySpace: "By space",
  byStatus: "By status",
  byLeader: "By leader",
  // By leader (gh44-agents groupAgents.js, main.js groupTree).
  noLead: "No lead",
  noTeamYet: "No agents yet · drag one here",
  pinned: "Pinned",
  closed: "Recently closed",
  noAgents: "No agents yet.",
  // Round 4 item 7: one line in the tree; the how-to in its tooltip.
  noTerminals: "No terminals yet.",
  noTerminalsTip: "Programs started with hc run --bg show here with their ports.",
  ssh: "ssh",
  reopenTip: "Reopen with claude --resume",
  online: "Connected",
};

/**
 * A plain terminal (not an agent) as the sidebar lists it.
 * @typedef {{ id: string, name: string, cmd: string, space: string | null, machine: string | null }} DeskTerminal
 * session: its Claude session (Copy session id, Remove from list), "" when none; count: the agents a
 * Restore brings back (a lead and everything closed under it). A closed lead's sub agents follow it
 * as rows of their own: top, the close it belongs to (its own id on a close's row); nest, its level
 * under it; isLead, it led agents.
 * @typedef {{ id: string, name: string, space: string | null, ago: string, session?: string, count?: number, top?: string, nest?: number, isLead?: boolean }} ClosedRow
 * path: the checkout's folder; isMain: the repo's main checkout, which git never removes.
 * @typedef {{ branch: string, isCurrent: boolean, path?: string | null, isMain?: boolean }} Worktree
 * repo: its repo (machine and git folder, io/git.js); isLinked: its folder is a linked worktree.
 * top: its checkout's folder (git rev-parse --show-toplevel).
 * @typedef {{ worktrees?: Worktree[], behind?: number, repo?: string | null, isLinked?: boolean, top?: string | null }} SpaceGit
 * @typedef {{ kind: string, root?: string | null, focus?: string | null, term?: string | null } | null} ActiveTab
 */

/**
 * @typedef {{ kind: "section", key: string, depth: 0, title: string, foldKey: string, isOpen: boolean, isFirst: boolean, hasViewMenu: boolean }} SectionRow
 * @typedef {{ kind: "machine", key: string, depth: 0, machine: string, name: string, icon: "laptop" | "server", sub: string | null, isOnline: boolean, foldKey: string, isOpen: boolean,
 *   menuKey: string }} MachineRow
 * @typedef {{ kind: "space", key: string, depth: number, space: string, name: string, hue: string, count: number, behind: number,
 *   isCurrent: boolean, hasTwisty: boolean, foldKey: string | null, isOpen: boolean, tooltip: string, menuKey: string }} SpaceRow
 * folder: the checkout's folder when it is not open as a space (space is then its checkout's); else null.
 * @typedef {{ kind: "worktree", key: string, depth: number, space: string, folder: string | null, branch: string, isCurrent: boolean, isMain: boolean, isChild: true, tooltip: string,
 *   menuKey: string | null }} WorktreeRow
 * isWorktree: a worktree's space nested under its checkout's group (depth 1, a worktree for its mark).
 * mark: the most urgent state under a space group, drawn in its square; urgent: a folded worktree's ring at the row's end;
 * isBare: folded with every agent idle, its square without a ring.
 * @typedef {{ kind: "group", key: string, depth: number, space: string, name: string, hue: string | null, count: number, mark: string | null, urgent: string | null,
 *   isBare: boolean, foldKey: string, isOpen: boolean, tooltip: string, menuKey: string | null, isWorktree: boolean }} GroupRow
 * hasTile: a By status group or Unsorted, its head a neutral square with mark's state and its rows
 * on tree lines (gh44-agents statusMark, sectionMark). viewId: Unsorted's view.
 * icon: its mark is that icon in place of the square (Pinned's pin).
 * family: its mark is that gh44-agents family icon in place of the square (By leader's No lead).
 * @typedef {{ kind: "stateGroup", key: string, depth: 0, name: string, count: number, foldKey: string, isOpen: boolean,
 *   tone: "needs" | "blocked" | null, menuKey: string | null, hasTile: boolean, mark: string | null, viewId?: string, family?: "nolead", icon?: "pin" }} StateGroupRow
 * mark, isBare: a view section's square, as a space group's.
 * @typedef {{ kind: "viewSection", key: string, depth: number, viewId: string, sectionId: string, name: string, hue: string,
 *   count: number, mark: string | null, isBare: boolean, foldKey: string, isOpen: boolean, tooltip: string | null, menuKey: string }} ViewSectionRow
 * @typedef {{ kind: "rest", key: string, depth: 0, viewId: string, text: string, action: string }} RestRow
 * mark: the state its icon shows: folded, its team's most urgent (itself and everyone under it); else its own.
 * isBare: folded with the whole team idle, its icon without a status ring.
 * @typedef {{ kind: "agent", key: string, depth: number, nest?: number, id: string, lead: string | null, label: string, state: string, mark: string, isBare: boolean, isLead: boolean, isChild: boolean,
 *   hasTwisty: boolean, foldKey: string | null, isOpen: boolean, isCurrent: boolean, isOnDesk: boolean,
 *   since: string | null, sinceTone: "needs" | "blocked" | null, chip: string | null, sub: { reason: string | null, msg: string } | null,
 *   tooltip: string, menuKey: string, count?: number, logo?: import("./logos.js").DeskLogo }} AgentRow
 * @typedef {{ kind: "terminal", key: string, depth: number, id: string, name: string, cmd: string, ports: number[], isCurrent: boolean, menuKey: string }} TerminalRow
 * @typedef {{ kind: "closed", key: string, depth: number, nest: number, id: string, name: string, ago: string, tooltip: string, menuKey: string,
 *   isLead: boolean, count: number }} ClosedItemRow
 * @typedef {{ kind: "empty", key: string, depth: number, text: string, tooltip?: string, runs?: import("./search.js").TextRun[] }} EmptyRow
 * @typedef {{ kind: "resultGroup", key: string, depth: 0, name: string, count: number | null }} ResultGroupRow
 * @typedef {{ kind: "start", key: string, depth: 0, text: string, query: string }} StartRow
 * @typedef {{ kind: "quickBar", key: string, depth: 0, viewId: string, text: string }} QuickBarRow
 * guide: its tree lines and inset (model/treeGuides.js), set by getSidebarTree.
 * slot: the space whose list a drag orders it in (Merged: a team's top row, a terminal, a worktree), or the
 * custom view's section (a team's top row; model/spaceOrder.js).
 * @typedef {(SectionRow | MachineRow | SpaceRow | WorktreeRow | GroupRow | StateGroupRow | AgentRow | TerminalRow | ClosedItemRow | EmptyRow
 *   | ResultGroupRow | StartRow | ViewSectionRow | RestRow | QuickBarRow) & { guide?: import("./treeGuides.js").TreeGuide, slot?: string }} SidebarRow
 */

// How long an agent has been in its state, at its row's end; null when Herdr does not know.
/** @param {{ since: number | null, now: number }} params */
export const getRowTime = ({ since, now }) => {
  if (since === null) return null;
  return now - since < MINUTE_MS ? "now" : getWaitText({ since, now });
};

// A space's short name in chips (desk.js shortSpace): "gh44-theme" → "theme".
/** @param {string} name */
export const getShortSpaceName = (name) => name.replace(/^gh44-/, "");

// "Omnia redesign › 2 · clean-view · Needs you · Permission: Bash · python3 readview.py"
// (desk.js agentRow title). leadName: only in flat views, where the row does not sit under its lead.
// Round 8: an agent with no reason and no words gets no empty part ("Done").
/**
 * @param {{ member: { label: string, state: string, reason: string | null, msg: string | null }, leadName?: string | null }} params
 */
export const getAgentTooltip = ({ member, leadName = null }) => {
  const reason = member.reason && isAttention(member.state) ? `${member.reason}: ` : "";
  const note = `${reason}${getNoteText(member.msg) ?? ""}`;
  const state = STATE_WORDS[/** @type {keyof typeof STATE_WORDS} */ (member.state)] ?? member.state;
  return `${leadName ? `${leadName} › ` : ""}${[member.label, state, note].filter(Boolean).join(" · ")}`;
};

// Round 7 item 3: Omnia's background services, hc terminals with no pane and no space (the
// On-call service, gh44-omnia/oncall/config.js SERVICE_NAME). gh44-omnia lists only paned
// terminals, so it never shows them; Desk hides them by name.
const SERVICE_NAMES = ["gh44-oncall"];

// Every plain terminal (not an agent): a pane's terminal takes its space from its tab and its name
// from lib/running (the pane's name, a telling title, its folder); a paneless one (hc run --bg) its
// herdr.space label and hc name. Space order, then input order.
/**
 * @param {{ terminals: any[], panes?: any[], spaces: { id: string, name: string, machine?: string | null, tabs?: { id: string, name: string }[] }[] }} params
 * @returns {DeskTerminal[]}
 */
export const getDeskTerminals = ({ terminals, panes = [], spaces }) => {
  const spaceById = new Map(spaces.map((s) => [s.id, s]));
  const paned = new Map(getTerminalRows({ panes, spaces: spaces.map((s) => ({ ...s, machine: s.machine ?? null, tabs: s.tabs ?? [] })) })
    .map((r) => [r.terminal, r]));
  const tabIds = new Set(spaces.flatMap((s) => (s.tabs ?? []).map((tab) => tab.id)));
  // Closing a terminal's tab takes its pane at once; its shell ends a moment later. Until then it
  // has no pane and its tab is gone: it is closed already, never a row named by its command line.
  /** @param {any} t */
  const isClosing = (t) => !paned.has(t.address) && Boolean(t.labels?.[TAB_LABEL]) && !tabIds.has(t.labels[TAB_LABEL]);
  const plain = terminals.filter((t) => (t.state ?? "live") === "live" && !isAgentTerminal(t) && !SERVICE_NAMES.includes(t.name) && !isClosing(t));
  const out = plain.map((t) => {
    const row = paned.get(t.address);
    const labelSpace = t.labels?.[SPACE_LABEL] ?? null;
    const space = row?.space ?? (labelSpace && spaceById.has(labelSpace) ? labelSpace : null);
    const argv = Array.isArray(t.argv) ? t.argv.join(" ") : "";
    return {
      id: t.address,
      name: row?.title || t.name || t.title || argv || t.address,
      cmd: argv || row?.title || "",
      space,
      machine: space ? spaceById.get(space)?.machine ?? null : null,
    };
  });
  const order = new Map(spaces.map((s, i) => [s.id, i]));
  // Round 8 item 8: in its space, ranked first by rank (a drag sets omnia.rank, as gh44-running).
  const rank = (/** @type {number} */ i) => getLabelRank(plain[i].labels ?? undefined) ?? Infinity;
  return out.map((t, i) => ({ t, i }))
    .sort((a, b) => (order.get(a.t.space ?? "") ?? Infinity) - (order.get(b.t.space ?? "") ?? Infinity) || rank(a.i) - rank(b.i) || a.i - b.i)
    .map(({ t }) => t);
};

/** @param {{ world: import("./world.js").DeskWorld, tab: ActiveTab }} params */
const getDeskRoot = ({ tab }) => (tab?.kind === "team" ? tab.root ?? null : null);

/**
 * @typedef {{ world: import("./world.js").DeskWorld, terminals?: DeskTerminal[], ports?: Record<string, number[]>, closed?: ClosedRow[],
 *   git?: Record<string, SpaceGit>, fold?: Record<string, boolean>, tab?: ActiveTab,
 *   machineNames?: unknown, offline?: string[], lens?: string, search?: import("./search.js").SearchState | null,
 *   views?: import("./views.js").DeskView[], order?: import("./spaceOrder.js").SpaceOrder }} SectionsInput
 */

// Spaces section (desk.js sectionSpaces): one group per machine, its spaces as rows with A's tile,
// count and ↓behind (its agents' states show in Agents only); a space with more than one checkout lists them on tree lines.
/** @param {SectionsInput & { fold: Record<string, boolean> }} input @returns {SidebarRow[]} */
const spacesRows = ({ world, git = {}, fold, tab = null, machineNames = null, offline = [] }) => {
  const deskRoot = getDeskRoot({ world, tab });
  const deskSpace = deskRoot ? world.members.find((m) => m.id === deskRoot)?.space ?? null : null;
  const machines = [...new Set(world.spaces.map((s) => s.machine))];
  return machines.flatMap((machine) => {
    const isLocal = machine === LOCAL_MACHINE;
    const foldKey = FOLD.machine(machine);
    /** @type {SidebarRow[]} */
    const rows = [{
      kind: "machine", key: `mc-${machine}`, depth: 0, machine, menuKey: `machine:${machine}`,
      name: getMachineLabel({ names: machineNames, machine: isLocal ? null : machine }).name,
      icon: isLocal ? "laptop" : "server", sub: isLocal ? null : SIDEBAR_COPY.ssh, isOnline: !offline.includes(machine),
      foldKey, isOpen: !fold[foldKey],
    }];
    if (fold[foldKey]) return rows;
    // Round 5: a worktree's space is its checkout's worktree row (a click opens New work in it), not a row of its own.
    const parents = getSpaceParents({ spaces: world.spaces, git });
    for (const sp of world.spaces.filter((s) => s.machine === machine && !parents[s.id])) {
      const kids = world.spaces.filter((w) => parents[w.id] === sp.id);
      const all = world.members.filter((m) => m.space === sp.id || kids.some((k) => k.id === m.space));
      const listed = git[sp.id]?.worktrees ?? [];
      // A worktree's own space: the one whose checkout folder it is, else the one on its branch.
      /** @param {Worktree} w */
      const kidAt = (w) => kids.find((k) => w.path && git[k.id]?.top === w.path) ?? kids.find((k) => (k.branch ?? k.name) === w.branch) ?? null;
      const listedKids = new Set(listed.map((w) => kidAt(w)?.id));
      /** @type {Worktree[]} */
      const wts = [...listed, ...kids.filter((k) => !listedKids.has(k.id)).map((k) => ({ branch: k.branch ?? k.name, isCurrent: false }))];
      const hasTree = wts.length > 1;
      const wtKey = FOLD.worktrees(sp.id);
      rows.push({
        kind: "space", key: `sp-${sp.id}`, depth: 1, space: sp.id, name: sp.name, hue: sp.hue, count: all.length,
        behind: git[sp.id]?.behind ?? 0,
        isCurrent: deskSpace === sp.id, hasTwisty: hasTree, foldKey: hasTree ? wtKey : null, isOpen: hasTree && !fold[wtKey],
        tooltip: [sp.name, sp.branch, getCountsLine({ members: all })].filter(Boolean).join(" · "), menuKey: getSpaceMenuKey({ space: sp.id, kids: kids.map((k) => k.id) }),
      });
      if (!hasTree || fold[wtKey]) continue;
      wts.forEach((w) => {
        const kid = kidAt(w)?.id ?? null;
        // Round 6 item 6: a checkout open as a space (the repo's own, or a worktree's space) gets
        // that space's menu, New agent… on this checkout; one not open yet, a menu on its folder.
        const open = kid ?? (w.isCurrent || (w.isMain && !git[sp.id]?.isLinked) ? sp.id : null);
        rows.push({
          kind: "worktree", key: `wt-${sp.id}-${w.branch}`, depth: 1, space: kid ?? sp.id, folder: open ? null : w.path ?? null, branch: w.branch, isCurrent: w.isCurrent, isMain: w.isMain === true,
          isChild: true, tooltip: `${w.branch}${w.isCurrent ? " · checked out" : " · worktree"}`,
          menuKey: open ? `wtrow:${open}` : w.path ? getWorktreeMenuKey({ space: sp.id, folder: w.path, isMain: w.isMain === true }) : null,
        });
      });
    }
    return rows;
  });
};

// One agent row. flat: a mixed view where the row does not sit under its lead (Pinned): the tooltip
// names the lead and a lead or lone agent carries its space chip, unless hasChip is off (Merged's
// Pinned, desk.js pinnedGroup).
/**
 * @param {{ world: import("./world.js").DeskWorld, m: import("./world.js").DeskMember, depth: number, tab: ActiveTab, fold: Record<string, boolean>,
 *   isChild?: boolean, hasTwisty?: boolean, isFlat?: boolean, hasChip?: boolean, keyPrefix?: string, nest?: number }} params
 * @returns {AgentRow}
 */
const agentRow = ({ world, m, depth, tab, fold, isChild = false, hasTwisty = false, isFlat = false, hasChip = isFlat, keyPrefix = "ag", nest = 0 }) => {
  const lead = m.lead ? world.members.find((x) => x.id === m.lead) ?? null : null;
  const space = m.space ? world.spaces.find((s) => s.id === m.space) ?? null : null;
  const isAttn = isAttention(m.state);
  const foldKey = hasTwisty ? FOLD.lead(m.id) : null;
  const isFolded = foldKey !== null && Boolean(fold[foldKey]);
  const teamState = isFolded ? getTeamState({ members: getTeam({ members: world.members, root: m.id }) }) : null;
  return {
    kind: "agent", key: `${keyPrefix}-${m.id}`, depth, nest, id: m.id, lead: m.lead ?? null, label: m.label, state: m.state,
    mark: teamState ?? m.state, logo: m.logo,
    // Folded with the whole team idle, it shows no status: its crown alone.
    isBare: teamState === "idle",
    isLead: Boolean(/** @type {FilteredMember} */ (m).isTeamLead) || world.members.some((x) => x.lead === m.id), isChild, hasTwisty, foldKey, isOpen: foldKey ? !fold[foldKey] : false,
    isCurrent: tab?.kind === "team" && tab.focus === m.id,
    isOnDesk: tab?.kind === "team" && Boolean(tab.root) && (/** @type {FilteredMember} */ (m).teamRoot ?? m.root) === tab.root,
    since: getRowTime({ since: m.since, now: world.now }),
    sinceTone: isAttn ? /** @type {"needs" | "blocked"} */ (m.state) : null,
    chip: hasChip && !m.lead && space ? getShortSpaceName(space.name) : null,
    // Round 3: needs you keeps a second line with the reason and the agent's words; an error shows its icon and time only.
    sub: m.state === "needs" ? { reason: m.reason, msg: getNoteText(m.msg) ?? "" } : null,
    tooltip: getAgentTooltip({ member: m, leadName: isFlat ? lead?.name ?? null : null }),
    menuKey: `agent:${m.id}`,
  };
};

// A team (desk.js teamBlock): the lead with a twisty, then everyone under it on tree lines; a lone
// agent is one row.
/**
 * @param {{ world: import("./world.js").DeskWorld, root: import("./world.js").DeskMember, depth: number, tab: ActiveTab, fold: Record<string, boolean>,
 *   hasChip?: boolean, keyPrefix?: string }} params
 * @returns {AgentRow[]}
 */
const teamRows = ({ world, root, depth, tab, fold, hasChip = false, keyPrefix = "ag" }) => {
  const byId = new Map(world.members.map((m) => [m.id, m]));
  const team = getTeam({ members: world.members, root: root.id });
  const below = team.slice(1).filter((t) => byId.has(t.id));
  if (below.length === 0) return [agentRow({ world, m: root, depth, tab, fold, hasChip, keyPrefix })];
  const head = agentRow({ world, m: root, depth, tab, fold, hasTwisty: true, hasChip, keyPrefix });
  if (!head.isOpen) return [head];
  // Round 5 item 5: each child sits one level under its own lead (nest), so a child's children
  // hang off its icon; a child with children folds them with its own twisty.
  const parents = new Set(team.map((t) => t.lead));
  /** @type {AgentRow[]} */
  const rows = [head];
  let hideBelow = Infinity;
  below.forEach((t) => {
    if (t.depth > hideBelow) return;
    hideBelow = Infinity;
    const m = /** @type {import("./world.js").DeskMember} */ (byId.get(t.id));
    const row = agentRow({ world, m, depth, tab, fold, isChild: true, hasTwisty: parents.has(t.id), nest: t.depth, keyPrefix });
    rows.push(row);
    if (row.hasTwisty && !row.isOpen) hideBelow = t.depth;
  });
  return rows;
};

/**
 * @param {{ world: import("./world.js").DeskWorld, space: string, name: string, hue: string | null, members: { id: string, state: string }[],
 *   count: number, foldKey: string, fold: Record<string, boolean>, hasUrgent: boolean, menuKey: string | null, keyPrefix: string, tooltip: string,
 *   isWorktree?: boolean }} params
 * @returns {GroupRow}
 */
const groupRow = ({ space, name, hue, members, count, foldKey, fold, hasUrgent, menuKey, keyPrefix, tooltip, isWorktree = false }) => {
  const state = hasUrgent ? getTeamState({ members }) : null;
  // Folded, all idle says nothing: its square bare, no ring at its end.
  const isFoldedIdle = Boolean(fold[foldKey]) && state === "idle";
  return {
    kind: "group", key: `${keyPrefix}-${space}`, depth: isWorktree ? 1 : 0, space, name, hue, count,
    // Round 8: a space's square always shows the most urgent state under it; a worktree only folded.
    mark: !isWorktree && !isFoldedIdle ? state : null,
    isBare: !isWorktree && isFoldedIdle,
    urgent: isWorktree && fold[foldKey] && !isFoldedIdle ? state : null,
    foldKey, isOpen: !fold[foldKey], tooltip, menuKey, isWorktree,
  };
};

// A space's place in a repo, from `git rev-parse --path-format=absolute --git-common-dir
// --show-toplevel`: its repo (machine and git folder) and whether its folder is a linked worktree
// (its top's .git is not the repo's), as gh44-spaces reads it.
/** @param {{ on: string | null, text: string }} params @returns {{ repo: string | null, isLinked: boolean, top: string | null }} */
export const getRepoPlace = ({ on, text }) => {
  const [common, top] = text.split("\n").map((l) => l.trim());
  if (!common || !top) return { repo: null, isLinked: false, top: null };
  return { repo: JSON.stringify([on, common]), isLinked: common !== `${top}/.git`, top };
};

// Round 5 (r5-tree-original-omnia.png): a worktree's space nests under its checkout's space, as
// original Omnia's lists (gh44-spaces getWorktreeParents): a linked worktree's parent is the space
// of its repo's main checkout (the repo key holds the machine). One whose checkout has no space, or
// a bare repo's, stays on top.
/** @param {{ spaces: { id: string }[], git?: Record<string, SpaceGit> }} params @returns {Record<string, string>} */
export const getSpaceParents = ({ spaces, git = {} }) => {
  /** @type {Map<string, string>} */
  const mainOf = new Map();
  for (const s of spaces) {
    const g = git[s.id];
    if (g?.repo && !g.isLinked && !mainOf.has(g.repo)) mainOf.set(g.repo, s.id);
  }
  return Object.fromEntries(spaces.flatMap((s) => {
    const g = git[s.id];
    const main = g?.repo && g.isLinked ? mainOf.get(g.repo) : undefined;
    return main && main !== s.id ? [[s.id, main]] : [];
  }));
};

// The main checkout folder of each linked worktree whose repo has no space for its main checkout
// (gh44-spaces spaceOrder.js getMissingMains). A bare repo has no .git folder to name a checkout: skipped.
/**
 * @param {{ spaces: { id: string, machine?: string | null }[], git?: Record<string, SpaceGit> }} params
 * @returns {{ key: string, folder: string, machine: string | null }[]}
 */
export const getMissingMains = ({ spaces, git = {} }) => {
  const withMain = new Set(spaces.map((s) => git[s.id]).filter((g) => g?.repo && !g.isLinked).map((g) => g?.repo));
  /** @type {Map<string, { key: string, folder: string, machine: string | null }>} */
  const missing = new Map();
  for (const s of spaces) {
    const repo = git[s.id]?.repo;
    if (!repo || !git[s.id]?.isLinked || withMain.has(repo) || missing.has(repo)) continue;
    const common = String(JSON.parse(repo)[1] ?? "");
    if (!common.endsWith("/.git")) continue;
    missing.set(repo, { key: repo, folder: common.slice(0, -"/.git".length), machine: s.machine ?? null });
  }
  return [...missing.values()];
};

// A main checkout with no space (its last terminal closed, or never opened) still heads its
// worktrees: a stand-in space with no Herdr space or shell behind it. Its id carries the machine and
// folder, so a click opens the checkout as a space (io/spaces.js openSpace).
const CHECKOUT_PREFIX = "checkout:";

/** @param {{ machine: string, folder: string }} params */
export const getCheckoutSpaceId = ({ machine, folder }) => `${CHECKOUT_PREFIX}${JSON.stringify([machine, folder])}`;

/** @param {string} id @returns {{ machine: string, folder: string } | null} */
export const parseCheckoutSpaceId = (id) => {
  if (!id.startsWith(CHECKOUT_PREFIX)) return null;
  const [machine, folder] = JSON.parse(id.slice(CHECKOUT_PREFIX.length));
  return { machine: String(machine), folder: String(folder) };
};

/** @param {string} id */
export const isCheckoutSpace = (id) => id.startsWith(CHECKOUT_PREFIX);

// A main checkout's stand-in carries its worktree spaces in its menu key, so its menu
// (model/menus.js getCheckoutMenu) reads no git.
/** @param {{ space: string, kids: string[] }} params */
export const getCheckoutMenuKey = ({ space, kids }) => `checkout:${JSON.stringify({ space, kids })}`;

// The menu key of a worktree that is not open as a space: the space it is listed under, and its folder.
/** @param {{ space: string, folder: string, isMain: boolean }} params */
export const getWorktreeMenuKey = ({ space, folder, isMain }) => `wtfolder:${JSON.stringify({ space, folder, isMain })}`;

// A space's menu key; a stand-in's names its worktree spaces.
/** @overload @param {{ space: string, kids: string[] }} params @returns {string} */
/** @overload @param {{ space: string | null, kids: string[] }} params @returns {string | null} */
/** @param {{ space: string | null, kids: string[] }} params */
const getSpaceMenuKey = ({ space, kids }) => {
  if (space === null) return null;
  return isCheckoutSpace(space) ? getCheckoutMenuKey({ space, kids }) : `space:${space}`;
};

// Each missing main checkout as a stand-in space, placed before its first worktree in Herdr's order
// and in that worktree's color; its git says it is the repo's checkout, so its worktrees nest under it.
/** @template {SectionsInput} T @param {T} input @returns {T} */
export const withCheckoutSpaces = (input) => {
  const { world, git = {} } = input;
  const mains = getMissingMains({ spaces: world.spaces, git });
  if (mains.length === 0) return input;
  const spaces = [...world.spaces];
  /** @type {Record<string, SpaceGit>} */
  const extra = {};
  for (const main of mains) {
    const at = spaces.findIndex((s) => git[s.id]?.repo === main.key);
    const kid = spaces[at];
    const id = getCheckoutSpaceId({ machine: kid.machine, folder: main.folder });
    spaces.splice(at, 0, { id, name: main.folder.split("/").pop() ?? main.folder, branch: null, machine: kid.machine, hue: kid.hue, index: kid.index });
    extra[id] = { repo: main.key, isLinked: false, top: main.folder };
  }
  return { ...input, world: { ...world, spaces }, git: { ...git, ...extra } };
};

// The window's spaces as the tree lists them: each top space with the worktree spaces under it, in
// Herdr's order, then null for Other spaces.
/** @param {{ world: import("./world.js").DeskWorld, git?: Record<string, SpaceGit> }} params @returns {{ id: string | null, kids: string[] }[]} */
const getSpaceTree = ({ world, git = {} }) => {
  const parents = getSpaceParents({ spaces: world.spaces, git });
  const tops = world.spaces.filter((s) => !parents[s.id]);
  return [...tops.map((s) => ({ id: /** @type {string | null} */ (s.id), kids: world.spaces.filter((w) => parents[w.id] === s.id).map((w) => w.id) })), { id: null, kids: [] }];
};

/** @param {{ world: import("./world.js").DeskWorld, sp: import("./world.js").DeskSpace, members: { state: string }[] }} params */
const spaceTooltip = ({ sp, members }) => [`${sp.name}${sp.machine === LOCAL_MACHINE ? "" : ` on ${sp.machine}`}`, getCountsLine({ members })].filter(Boolean).join(" · ");

// A team's By status group (gh44-agents: a lead and its team move together): its loudest state
// (getTeamState: needs you, then an error, then working, done, idle, as gh44-agents' crew.js
// getSpaceStates).
/** @param {{ team: import("./world.js").DeskMember[] }} params @returns {string} */
export const getTeamStatusKey = ({ team }) => {
  const state = getTeamState({ members: team });
  switch (state) {
    case "needs":
    case "blocked":
      return state;
    case "working":
    case "quiet":
      return "working";
    case "done":
    case "idle":
      return state;
    default:
      throw new Error(`unknown team state ${state}`);
  }
};

// By status's groups (desk.js treeStatus), whole teams in each: a team sits in the group of its
// loudest agent (getTeamStatusKey). Needs you and Blocked put the team with the oldest wait first;
// the rest keep world order. members: every agent the group shows, each team lead first; roots: its
// teams' leads (or lone agents). Empty groups drop out.
/**
 * @param {{ world: import("./world.js").DeskWorld }} params
 * @returns {{ key: string, name: string, mark: string, members: import("./world.js").DeskMember[], roots: import("./world.js").DeskMember[] }[]}
 */
export const getStatusGroups = ({ world }) => {
  const byId = new Map(world.members.map((m) => [m.id, m]));
  /** @param {import("./world.js").DeskMember} root */
  const teamOf = (root) => getTeam({ members: world.members, root: root.id }).flatMap((t) => {
    const m = byId.get(t.id);
    return m ? [m] : [];
  });
  // The oldest wait first: each team at its first waiting agent (getAttention's order), then the rest.
  const waitAt = new Map();
  getAttention({ members: world.members }).forEach((m, i) => { if (!waitAt.has(m.root)) waitAt.set(m.root, i); });
  const roots = world.members.filter((m) => m.root === m.id)
    .map((m, i) => ({ m, i }))
    .sort((a, b) => (waitAt.get(a.m.id) ?? Infinity) - (waitAt.get(b.m.id) ?? Infinity) || a.i - b.i)
    .map(({ m }) => ({ root: m, team: teamOf(m) }));
  const placed = roots.map((r) => ({ ...r, key: getTeamStatusKey({ team: r.team }) }));
  return STATUS_GROUPS.map((g) => {
    const mine = placed.filter((p) => p.key === g.key);
    return { ...g, members: mine.flatMap((p) => p.team), roots: mine.map((p) => p.root) };
  }).filter((g) => g.members.length > 0);
};

// By status: each group's head wears its status's square; its teams hang off it on tree lines, a
// lead with its team under it as By space draws them (gh44-agents), a space chip on each lead and
// lone agent. The count is every agent shown. Each group has a menu (2.5: Close done).
/**
 * @param {{ world: import("./world.js").DeskWorld, fold: Record<string, boolean>, tab: ActiveTab }} params
 * @returns {SidebarRow[]}
 */
const statusRows = ({ world, fold, tab }) => getStatusGroups({ world }).flatMap((g) => {
  const foldKey = FOLD.status(g.key);
  const isOpen = !fold[foldKey];
  /** @type {SidebarRow} */
  const head = {
    kind: "stateGroup", key: `st-${g.key}`, depth: 0, name: g.name, count: g.members.length, foldKey, isOpen,
    tone: g.key === "needs" || g.key === "blocked" ? g.key : null, menuKey: `status:${g.key}`, hasTile: true, mark: g.mark,
  };
  if (!isOpen) return [head];
  return [head, ...g.roots.flatMap((root) => teamRows({ world, root, depth: 1, tab, fold, hasChip: true, keyPrefix: `st-${g.key}` }))];
});

// By leader (gh44-agents' By lead: groupAgents.js "lead", main.js leadHeader): each lead is its own
// head, with its count and space chip, its whole team under it on tree lines; a lead with nobody
// yet says how to add one. Then No lead, gh44-agents' nolead mark on its head, with every lone
// agent. Leads in world order; rows keep their own keys, so By leader never reorders by rank.
/**
 * @param {{ world: import("./world.js").DeskWorld, fold: Record<string, boolean>, tab: ActiveTab }} params
 * @returns {SidebarRow[]}
 */
const leaderRows = ({ world, fold, tab }) => {
  const roots = world.members.filter((m) => m.root === m.id);
  const leads = roots.filter((m) => isLead({ members: world.members, id: m.id }));
  const lone = roots.filter((m) => !leads.includes(m));
  /** @type {SidebarRow[]} */
  const rows = leads.flatMap((root) => {
    const [head, ...team] = teamRows({ world, root, depth: 0, tab, fold, hasChip: true, keyPrefix: "ld" });
    const count = getTeam({ members: world.members, root: root.id }).length - 1;
    /** @type {SidebarRow[]} */
    const empty = count === 0 ? [{ kind: "empty", key: `empty-ld-${root.id}`, depth: 1, text: SIDEBAR_COPY.noTeamYet }] : [];
    return [{ ...head, count }, ...team, ...empty];
  });
  if (lone.length === 0) return rows;
  const isOpen = !fold[FOLD.noLead];
  /** @type {SidebarRow} */
  const head = {
    kind: "stateGroup", key: "ld-none", depth: 0, name: SIDEBAR_COPY.noLead, count: lone.length, foldKey: FOLD.noLead, isOpen,
    tone: null, menuKey: null, hasTile: true, mark: null, family: "nolead",
  };
  return [...rows, head, ...(isOpen ? lone.map((m) => agentRow({ world, m, depth: 1, tab, fold, hasChip: true, keyPrefix: "ld" })) : [])];
};

// Pinned (desk.js pinnedGroup): its rows on one line under the pin, the lead in the tooltip; a space chip only where the
// tree does not already sit under the space (hasChip off in Merged).
/**
 * @param {{ world: import("./world.js").DeskWorld, fold: Record<string, boolean>, tab: ActiveTab, hasChip: boolean }} params
 * @returns {SidebarRow[]}
 */
const pinnedRows = ({ world, fold, tab, hasChip }) => {
  const pinned = world.members.filter((m) => m.isPinned);
  if (pinned.length === 0) return [];
  /** @type {SidebarRow} */
  const head = {
    kind: "stateGroup", key: "grp-pinned", depth: 0, name: SIDEBAR_COPY.pinned, count: pinned.length, foldKey: FOLD.pinned, isOpen: !fold[FOLD.pinned],
    tone: null, menuKey: null, hasTile: true, mark: null, icon: "pin",
  };
  if (fold[FOLD.pinned]) return [head];
  return [head, ...pinned.map((m) => agentRow({ world, m, depth: 1, tab, fold, isFlat: true, hasChip, keyPrefix: "pin" }))];
};

// A Recently closed row (search's `is:closed`): each close with its team under it on tree lines, as
// the live tree draws a lead's (round 9).
/** @param {ClosedRow} c @returns {ClosedItemRow} */
const closedRow = (c) => ({
  kind: "closed", key: `cl-${c.id}`, depth: 0, nest: c.nest ?? 0, id: c.id, name: c.name, ago: c.ago, tooltip: SIDEBAR_COPY.reopenTip, menuKey: `closed:${c.id}`,
  isLead: c.isLead === true, count: c.count ?? 1,
});

// One plain terminal (desk.js termRow) with its port chips.
/** @param {{ t: DeskTerminal, ports: Record<string, number[]>, tab: ActiveTab, depth?: number }} params @returns {TerminalRow} */
const terminalRow = ({ t, ports, tab, depth = 1 }) => ({
  kind: "terminal", key: `term-${t.id}`, depth, id: t.id, name: t.name, cmd: t.cmd, ports: ports[t.id] ?? [],
  isCurrent: tab?.kind === "shell" && tab.term === t.id, menuKey: `term:${t.id}`,
});

// Agents (desk.js sectionAgents): Pinned, then By space (the spaces with agents, Other spaces) or
// By status.
/** @param {SectionsInput & { fold: Record<string, boolean>, claims?: Record<string, string> }} input @returns {SidebarRow[]} */
const agentRows = ({ world, git = {}, fold, tab = null, lens = LENS.spaces, views = [], order = {}, claims }) => {
  const view = getView({ views, id: lens });
  // Slice 2.10 (desk.js quickBar): a quick view says it is not saved, with Keep and Discard, above it all.
  /** @type {SidebarRow[]} */
  const rows = [
    ...(view?.temp ? [/** @type {SidebarRow} */ ({ kind: "quickBar", key: "quick-bar", depth: 0, viewId: view.id, text: QUICK_COPY.bar })] : []),
    ...pinnedRows({ world, fold, tab, hasChip: true }),
  ];
  if (lens === LENS.status) rows.push(...statusRows({ world, fold, tab }));
  if (lens === LENS.lead) rows.push(...leaderRows({ world, fold, tab }));
  // Slice 2.8: a custom view's sections in place of By space.
  if (view) {
    rows.push(...getViewTree({ view, world, fold, tab, order, claims }));
    return rows;
  }
  const rootsOf = (/** @type {string | null} */ id) => world.members.filter((m) => m.root === m.id && m.space === id);
  const membersOf = (/** @type {string | null} */ id) => world.members.filter((m) => m.space === id);
  // A space with agents, or with a worktree space that has some (round 5: they nest under it).
  for (const { id, kids } of lens === LENS.spaces ? getSpaceTree({ world, git }) : []) {
    const used = kids.filter((k) => rootsOf(k).length > 0);
    if (rootsOf(id).length === 0 && used.length === 0) continue;
    const all = [...membersOf(id), ...used.flatMap(membersOf)];
    const sp = id ? world.spaces.find((s) => s.id === id) ?? null : null;
    const space = id ?? OTHER_SPACE;
    const foldKey = FOLD.agentSpace(space);
    rows.push(groupRow({
      world, space, name: sp?.name ?? OTHER_SPACE_NAME, hue: sp?.hue ?? null, members: all, count: all.length, foldKey, fold,
      hasUrgent: true, menuKey: getSpaceMenuKey({ space: id, kids }), keyPrefix: "as",
      tooltip: sp ? spaceTooltip({ world, sp, members: membersOf(id) }) : "Agents whose space this window does not show",
    }));
    if (fold[foldKey]) continue;
    for (const root of rootsOf(id)) rows.push(...teamRows({ world, root, depth: 1, tab, fold }));
    for (const k of used) {
      const wt = /** @type {import("./world.js").DeskSpace} */ (world.spaces.find((s) => s.id === k));
      const wtKey = FOLD.agentSpace(k);
      rows.push(groupRow({
        world, space: k, name: wt.name, hue: wt.hue, members: membersOf(k), count: membersOf(k).length, foldKey: wtKey, fold,
        hasUrgent: true, menuKey: `space:${k}`, keyPrefix: "as", tooltip: spaceTooltip({ world, sp: wt, members: membersOf(k) }), isWorktree: true,
      }));
      if (!fold[wtKey]) for (const root of rootsOf(k)) rows.push(...teamRows({ world, root, depth: 2, tab, fold }));
    }
  }
  if (rows.length === 0) rows.push({ kind: "empty", key: "empty-agents", depth: 0, text: SIDEBAR_COPY.noAgents });
  return rows;
};

// Terminals · By space (desk.js sectionTerminals): a group per space with terminals, rows with port chips.
/** @param {SectionsInput & { fold: Record<string, boolean> }} input @returns {SidebarRow[]} */
const terminalRows = ({ world, git = {}, terminals = [], ports = {}, fold, tab = null }) => {
  /** @type {SidebarRow[]} */
  const rows = [];
  const termsOf = (/** @type {string | null} */ id) => terminals.filter((t) => t.space === id);
  /** @param {import("./world.js").DeskSpace} sp */
  const where = (sp) => `${sp.name}${sp.machine === LOCAL_MACHINE ? "" : ` on ${sp.machine}`}`;
  for (const { id, kids } of getSpaceTree({ world, git })) {
    const used = kids.filter((k) => termsOf(k).length > 0);
    if (termsOf(id).length === 0 && used.length === 0) continue;
    const sp = id ? world.spaces.find((s) => s.id === id) ?? null : null;
    const space = id ?? OTHER_SPACE;
    const foldKey = FOLD.termSpace(space);
    rows.push(groupRow({
      world, space, name: sp?.name ?? OTHER_SPACE_NAME, hue: sp?.hue ?? null, members: [], count: termsOf(id).length + used.reduce((n, k) => n + termsOf(k).length, 0),
      foldKey, fold, hasUrgent: false, menuKey: null, keyPrefix: "tm",
      tooltip: sp ? where(sp) : "Terminals whose space this window does not show",
    }));
    if (fold[foldKey]) continue;
    for (const t of termsOf(id)) rows.push(terminalRow({ t, ports, tab }));
    for (const k of used) {
      const wt = /** @type {import("./world.js").DeskSpace} */ (world.spaces.find((s) => s.id === k));
      const wtKey = FOLD.termSpace(k);
      rows.push(groupRow({
        world, space: k, name: wt.name, hue: wt.hue, members: [], count: termsOf(k).length, foldKey: wtKey, fold,
        hasUrgent: false, menuKey: null, keyPrefix: "tm", tooltip: where(wt), isWorktree: true,
      }));
      if (!fold[wtKey]) for (const t of termsOf(k)) rows.push(terminalRow({ t, ports, tab, depth: 2 }));
    }
  }
  if (rows.length === 0) rows.push({ kind: "empty", key: "empty-terms", depth: 0, text: SIDEBAR_COPY.noTerminals, tooltip: SIDEBAR_COPY.noTerminalsTip });
  return rows;
};

// The view's name, as the collapsed rail's tooltip shows it (desk.js lensName): a custom view names itself (slice 2.8).
/** @param {string | undefined} lens @param {import("./views.js").DeskView[]} [views] */
export const getLensName = (lens, views = []) => {
  if (lens === LENS.status) return SIDEBAR_COPY.byStatus;
  if (lens === LENS.lead) return SIDEBAR_COPY.byLeader;
  const view = getView({ views, id: lens });
  return view ? getViewName(view) : SIDEBAR_COPY.bySpace;
};

// A section's rows, then its subsections', a level deeper.
/**
 * @param {{ order: ReturnType<typeof getSectionOrder>, sec: import("./rules.js").ViewSection, depth: number,
 *   partsOf: (p: { sec: import("./rules.js").ViewSection, depth: number }) => { head: SidebarRow, own: SidebarRow[] | null, ifEmpty: SidebarRow } }} params
 * @returns {SidebarRow[]}
 */
const getSectionRows = ({ order, sec, depth, partsOf }) => {
  const { head, own, ifEmpty } = partsOf({ sec, depth });
  if (!own) return [head];
  const body = [...own, ...order.filter((x) => x.section.parentId === sec.id).flatMap((x) => getSectionRows({ order, sec: x.section, depth: depth + 1, partsOf }))];
  return [head, ...(body.length > 0 ? body : [ifEmpty])];
};

// A custom view's tree (desk.js treeView): its sections nested three deep, each with a square in
// its color holding the most urgent state, its agents' count and, when rules fill it, a tooltip
// ("… fills itself: …"), its
// teams (a space chip on each lead) then its subsections, or an empty hint. Teams in no section
// follow in Unsorted, or, when the view hides them, as one "n other teams · Show" row. A quick
// view of one section (2.10) shows its teams without a head.
/**
 * @param {{ view: import("./views.js").DeskView, world: import("./world.js").DeskWorld, fold: Record<string, boolean>, tab: ActiveTab,
 *   order?: import("./spaceOrder.js").SpaceOrder, claims?: Record<string, string> }} params claims: which section shows each team, when not the world's own (a filter).
 * @returns {SidebarRow[]}
 */
export const getViewTree = ({ view, world, fold, tab, order: saved = {}, claims = getViewClaims({ view, world }) }) => {
  const roots = world.members.filter((m) => m.root === m.id);
  /** @param {string} rootId */
  const teamOf = (rootId) => world.members.filter((m) => m.root === rootId);
  // A section's teams (null: Unsorted's) in the order a drag left.
  /** @param {{ list: import("./world.js").DeskMember[], depth: number, sectionId: string | null }} params @returns {SidebarRow[]} */
  const teams = ({ list, depth, sectionId }) => {
    const slot = getSectionSlot({ viewId: view.id, sectionId });
    const blocks = list.map((root) => {
      const [head, ...rest] = teamRows({ world, root, depth, tab, fold, hasChip: true });
      return { key: head.key, rows: [{ ...head, slot }, ...rest] };
    });
    return sortBySaved({ items: blocks, saved: saved[slot] }).flatMap((b) => b.rows);
  };
  if (view.temp && view.sections.length === 1) {
    const only = roots.filter((r) => claims[r.id] === view.sections[0].id);
    // desk.js teamBlock(r) without a space chip: the quick view names its team or space already.
    return only.length > 0
      ? only.flatMap((root) => teamRows({ world, root, depth: 0, tab, fold, hasChip: false }))
      : [{ kind: "empty", key: `empty-${view.id}`, depth: 0, text: VIEW_COPY.nothingHere }];
  }
  const order = getSectionOrder(view);
  // A section's head, and what is in it (null: folded): its own teams, before its subsections.
  /** @param {{ sec: import("./rules.js").ViewSection, depth: number }} params @returns {{ head: SidebarRow, own: SidebarRow[] | null, ifEmpty: SidebarRow }} */
  const partsOf = ({ sec, depth }) => {
    const mine = roots.filter((r) => claims[r.id] === sec.id);
    const members = mine.flatMap((r) => teamOf(r.id));
    const said = (sec.rules?.length ?? 0) > 0 ? getRulesText({ section: sec, world }) : null;
    const foldKey = `sc:${sec.id}`;
    const isOpen = !fold[foldKey];
    const name = sec.name || VIEW_COPY.untitled;
    const state = getTeamState({ members });
    const isBare = !isOpen && state === "idle";
    /** @type {SidebarRow} */
    const head = {
      kind: "viewSection", key: `sc-${sec.id}`, depth, viewId: view.id, sectionId: sec.id, name, hue: sec.color,
      count: members.length, mark: isBare ? null : state, isBare, foldKey, isOpen,
      tooltip: said ? VIEW_COPY.fillsItself({ name, said }) : null, menuKey: `section:${view.id}/${sec.id}`,
    };
    return {
      head, own: isOpen ? teams({ list: mine, depth: depth + 1, sectionId: sec.id }) : null,
      // Round 4 item 7: one line; a rule's whole sentence goes in the tooltip.
      ifEmpty: said
        ? { kind: "empty", key: `empty-sc-${sec.id}`, depth: depth + 1, text: VIEW_COPY.noMatchShort, tooltip: VIEW_COPY.noMatch(said) }
        : { kind: "empty", key: `empty-sc-${sec.id}`, depth: depth + 1, text: VIEW_COPY.dragHere },
    };
  };
  const rows = order.filter((x) => x.depth === 0).flatMap((x) => getSectionRows({ order, sec: x.section, depth: 0, partsOf }));
  const loose = roots.filter((r) => !claims[r.id]);
  if (loose.length === 0) return rows;
  if (view.rest === "hide") {
    return [...rows, { kind: "rest", key: `rest-${view.id}`, depth: 0, viewId: view.id, text: VIEW_COPY.otherTeams(loose.length), action: VIEW_COPY.show }];
  }
  const foldKey = `sc:unsorted:${view.id}`;
  const isOpen = !fold[foldKey];
  const all = loose.flatMap((r) => teamOf(r.id));
  /** @type {SidebarRow} */
  const head = {
    kind: "stateGroup", key: `sc-unsorted-${view.id}`, depth: 0, name: VIEW_COPY.unsorted, count: loose.length, foldKey, isOpen,
    tone: null, menuKey: `unsorted:${view.id}`,
    hasTile: true, mark: getTeamState({ members: all }), viewId: view.id,
  };
  return [...rows, head, ...(isOpen ? teams({ list: loose, depth: 1, sectionId: null }) : [])];
};

// ⌥n's lens (desk.js keys): ⌥1 By space, ⌥2 By status, ⌥3 By leader, ⌥4… the custom views in order (2.8), or
// null when there is none. Merged has no lens, so no ⌥n.
/** @param {{ n: number, side: string, viewIds?: string[] }} params @returns {string | null} */
export const getLensAt = ({ n, side, viewIds = [] }) => {
  if (isMerged(side)) return null;
  return [...BUILT_IN_LENSES, ...viewIds][n - 1] ?? null;
};

// The three sections' heads, each over its rows. A folded section keeps its head. A filter gives its
// own Agents and Terminals rows, and Agents' fold.
/**
 * @param {SectionsInput & { fold: Record<string, boolean> }} full
 * @param {{ agentsKey?: string, getAgents?: () => SidebarRow[], getTerms?: () => SidebarRow[] }} [own]
 * @returns {SidebarRow[]}
 */
const getSections = (full, { agentsKey = FOLD.agents, getAgents = () => agentRows(full), getTerms = () => terminalRows(full) } = {}) => {
  const { fold } = full;
  /** @param {{ key: string, title: string, foldKey: string, isFirst: boolean, hasViewMenu?: boolean }} p @returns {SectionRow} */
  const section = ({ key, title, foldKey, isFirst, hasViewMenu = false }) => ({
    kind: "section", key, depth: 0, title, foldKey, isOpen: !fold[foldKey], isFirst, hasViewMenu,
  });
  return [
    section({ key: "sec-spaces", title: SIDEBAR_COPY.spaces, foldKey: FOLD.spaces, isFirst: true }),
    ...(fold[FOLD.spaces] ? [] : spacesRows(full)),
    section({ key: "sec-agents", title: SIDEBAR_COPY.agents, foldKey: agentsKey, isFirst: false, hasViewMenu: true }),
    ...(fold[agentsKey] ? [] : getAgents()),
    // Distill (round 4): Terminals has one way to group, so its head names no lens.
    section({ key: "sec-terms", title: SIDEBAR_COPY.terminals, foldKey: FOLD.terms, isFirst: false }),
    ...(fold[FOLD.terms] ? [] : getTerms()),
  ];
};

// The whole Sections sidebar, top to bottom (desk.js treeSections).
/** @param {SectionsInput} input @returns {SidebarRow[]} */
export const getSectionsTree = (input) => getSections({ ...input, fold: input.fold ?? {} });

// The Merged sidebar (round 3 item 3, desk.js treeMerged): Pinned on top, then every space of the
// window as a group holding its teams, its terminals and its worktrees, in the order a drag left
// (model/spaceOrder.js; "No agents yet." when it has none). No sections, so no lens. Agents and terminals whose space this
// window does not show close the list under Other spaces, as in Sections.
/** @param {SectionsInput} input @returns {SidebarRow[]} */
export const getMergedTree = (input) => {
  const fold = input.fold ?? {};
  const { world, git = {}, terminals = [], ports = {}, tab = null, order = {} } = input;
  /** @type {SidebarRow[]} */
  const rows = [...pinnedRows({ world, fold, tab, hasChip: false })];
  const membersOf = (/** @type {string | null} */ id) => world.members.filter((m) => m.space === id);
  const termsOf = (/** @type {string | null} */ id) => terminals.filter((t) => t.space === id);
  // A space's teams, terminals and worktrees (each a block: its row, then the rows under it) in the
  // space's order, at depth.
  /** @param {{ id: string | null, depth: number, worktrees?: SidebarRow[][] }} params @returns {SidebarRow[]} */
  const bodyOf = ({ id, depth, worktrees = [] }) => {
    const slot = id ?? OTHER_SPACE;
    /** @type {SidebarRow[][]} */
    const blocks = [
      ...membersOf(id).filter((m) => m.root === m.id).map((root) => teamRows({ world, root, depth, tab, fold })),
      ...termsOf(id).map((t) => [terminalRow({ t, ports, tab, depth })]),
      ...worktrees,
    ];
    return sortBySaved({ items: blocks.map(([head, ...rest]) => ({ key: head.key, rows: [{ ...head, slot }, ...rest] })), saved: order[slot] })
      .flatMap((b) => b.rows);
  };
  /** @param {string} space @param {number} depth @returns {SidebarRow} */
  const empty = (space, depth) => ({ kind: "empty", key: `empty-${space}`, depth, text: SIDEBAR_COPY.noAgents });
  // Round 5: a worktree's space sits under its checkout's.
  /** @param {string} k @returns {SidebarRow[]} */
  const worktreeBlock = (k) => {
    const wt = /** @type {import("./world.js").DeskSpace} */ (world.spaces.find((s) => s.id === k));
    const wtKey = FOLD.mergedSpace(k);
    const head = groupRow({
      world, space: k, name: wt.name, hue: wt.hue, members: membersOf(k), count: membersOf(k).length, foldKey: wtKey, fold,
      hasUrgent: true, menuKey: `space:${k}`, keyPrefix: "sp", tooltip: spaceTooltip({ world, sp: wt, members: membersOf(k) }), isWorktree: true,
    });
    if (fold[wtKey]) return [head];
    const body = bodyOf({ id: k, depth: 2 });
    return [head, ...(body.length > 0 ? body : [empty(k, 2)])];
  };
  for (const { id, kids } of getSpaceTree({ world, git })) {
    const all = [...membersOf(id), ...kids.flatMap(membersOf)];
    if (id === null && all.length === 0 && termsOf(id).length === 0) continue;
    const sp = id ? world.spaces.find((s) => s.id === id) ?? null : null;
    const space = id ?? OTHER_SPACE;
    const foldKey = FOLD.mergedSpace(space);
    rows.push(groupRow({
      world, space, name: sp?.name ?? OTHER_SPACE_NAME, hue: sp?.hue ?? null, members: all, count: all.length, foldKey, fold,
      hasUrgent: true, menuKey: getSpaceMenuKey({ space: id, kids }), keyPrefix: "sp",
      tooltip: sp ? spaceTooltip({ world, sp, members: membersOf(id) }) : "Agents and terminals whose space this window does not show",
    }));
    if (fold[foldKey]) continue;
    const body = bodyOf({ id, depth: 1, worktrees: kids.map(worktreeBlock) });
    rows.push(...(body.length > 0 ? body : [empty(space, 1)]));
  }
  if (rows.length === 0) rows.push({ kind: "empty", key: "empty-agents", depth: 0, text: SIDEBAR_COPY.noAgents });
  return rows;
};

// ── Filters: the same tree with what matches ──

// While a filter is on, every group it leaves is open; one folded then keeps that under its own key,
// so the tree's own folds are as you left them once the filter goes (io/search.js drops these).
const FILTER_FOLD = "flt:";
/** @param {string} key */
const toFilterFold = (key) => `${FILTER_FOLD}${key}`;
/** @param {Record<string, boolean>} fold */
const getFilterFolds = (fold) => Object.fromEntries(Object.entries(fold).filter(([k]) => k.startsWith(FILTER_FOLD)).map(([k, v]) => [k.slice(FILTER_FOLD.length), v]));
/** @param {Record<string, boolean>} fold */
export const withoutFilterFolds = (fold) => (Object.keys(fold).some((k) => k.startsWith(FILTER_FOLD))
  ? Object.fromEntries(Object.entries(fold).filter(([k]) => !k.startsWith(FILTER_FOLD))) : fold);

// isTeamLead, teamRoot: its crown and its team in the whole world.
/** @typedef {import("./world.js").DeskMember & { isTeamLead?: boolean, teamRoot?: string }} FilteredMember */

// The world with the found agents only: each hangs under its nearest lead that was found too, else it
// stands alone. withLeads: By leader's groups
// are the leads, so a found sub agent brings its lead.
/** @param {{ world: import("./world.js").DeskWorld, found: import("./world.js").DeskMember[], withLeads: boolean }} params @returns {import("./world.js").DeskWorld & { members: FilteredMember[] }} */
const getFoundWorld = ({ world, found, withLeads }) => {
  const ids = new Set(found.flatMap((m) => (withLeads ? [m.id, m.root] : [m.id])));
  const byId = new Map(world.members.map((m) => [m.id, m]));
  /** @param {import("./world.js").DeskMember} m @returns {string | null} */
  const leadOf = (m) => {
    const seen = new Set([m.id]);
    for (let id = m.lead; id && !seen.has(id); id = byId.get(id)?.lead ?? null) {
      if (ids.has(id)) return id;
      seen.add(id);
    }
    return null;
  };
  const leads = new Map([...ids].flatMap((id) => {
    const m = byId.get(id);
    return m ? [[id, leadOf(m)]] : [];
  }));
  /** @param {string} id @returns {string} */
  const topOf = (id) => {
    let top = id;
    const seen = new Set();
    for (let lead = leads.get(id); lead && !seen.has(lead); lead = leads.get(lead)) {
      top = lead;
      seen.add(lead);
    }
    return top;
  };
  /** @type {FilteredMember[]} */
  const members = world.members.filter((m) => ids.has(m.id))
    .map((m) => ({ ...m, lead: leads.get(m.id) ?? null, root: topOf(m.id), teamRoot: m.root, isTeamLead: world.members.some((x) => x.lead === m.id) }));
  return { ...world, members };
};

// The view with the sections that show one of the found teams, or hold one that does.
/** @param {{ view: import("./views.js").DeskView, claims: Record<string, string> }} params */
const withUsedSections = ({ view, claims }) => {
  const used = new Set(Object.values(claims));
  const byId = new Map(view.sections.map((s) => [s.id, s]));
  for (const id of [...used]) {
    for (let up = byId.get(id)?.parentId ?? null; up && !used.has(up); up = byId.get(up)?.parentId ?? null) used.add(up);
  }
  return { ...view, sections: view.sections.filter((s) => used.has(s.id)) };
};

/**
 * The tree while a filter is on (model/search.js): the same sections, view and nesting with only the
 * agents that match, so nothing moves. In Sections, Spaces stays as it is and Terminals follows the
 * typed text only; Merged keeps the spaces with something found, and shows terminals for plain text
 * alone. Then Recently closed (`is:closed`), and what to say when no agent is left.
 * @param {SectionsInput & { side?: string, search: import("./search.js").SearchState }} input @returns {SidebarRow[]}
 */
const getFilteredTree = ({ side = SIDE.sections, search, ...input }) => {
  const fold = input.fold ?? {};
  const { world, terminals = [], ports = {}, closed = [], git = {}, views = [] } = input;
  const isTree = isMerged(side);
  const lens = isTree ? LENS.spaces : input.lens ?? LENS.spaces;
  const res = getSearchResults({ world, terminals, ports, closed, search, isMerged: isTree });
  const found = getFoundWorld({ world, found: res.agents, withLeads: lens === LENS.lead });
  const view = getView({ views, id: lens });
  /** @returns {{ views: import("./views.js").DeskView[], claims?: Record<string, string> }} */
  const getOwnView = () => {
    if (!view) return { views };
    const all = getViewClaims({ view, world });
    const claims = Object.fromEntries(/** @type {FilteredMember[]} */ (found.members).flatMap((m) => {
      const section = all[m.teamRoot ?? m.id];
      return m.root === m.id && section ? [[m.id, section]] : [];
    }));
    // A quick view is one section, drawn without a head: it stays whole.
    return { claims, views: views.map((v) => (v.id === view.id && !v.temp ? withUsedSections({ view: v, claims }) : v)) };
  };
  // No slot: a drag among some of the rows can't set the order of all of them.
  /** @param {SidebarRow[]} rows @returns {SidebarRow[]} */
  const withFolds = (rows) => rows.map(({ slot, ...r }) => /** @type {SidebarRow} */ ("foldKey" in r && r.foldKey ? { ...r, foldKey: toFilterFold(r.foldKey) } : r));
  const own = { ...input, world: found, lens, fold: getFilterFolds(fold) };
  /** @param {string} key @param {import("./search.js").TextRun[] | null} runs @returns {SidebarRow[]} */
  const hint = (key, runs) => (runs ? [{ kind: "empty", key, depth: 0, text: runs.map((r) => r.text).join(""), runs }] : []);
  /** @type {SidebarRow[]} */
  const after = [
    ...(res.closed.length > 0
      ? /** @type {SidebarRow[]} */ ([{ kind: "resultGroup", key: "res-closed", depth: 0, name: SIDEBAR_COPY.closed, count: null }, ...res.closed.map(closedRow)])
      : []),
    ...hint("res-empty", res.empty), ...hint("res-unknown", res.unknown),
    ...(res.start ? [/** @type {SidebarRow} */ ({ kind: "start", key: "res-start", depth: 0, text: res.start.text, query: res.start.query })] : []),
  ];
  if (isTree) {
    const terms = search.tokens.length > 0 ? [] : res.terminals;
    const used = new Set([...found.members, ...terms].map((x) => x.space));
    const kept = new Set(getSpaceTree({ world, git }).flatMap(({ id, kids }) => {
      const mine = kids.filter((k) => used.has(k));
      return used.has(id) || mine.length > 0 ? [id, ...mine] : [];
    }));
    const isAny = found.members.length > 0 || terms.length > 0;
    return [...(isAny ? withFolds(getMergedTree({ ...own, terminals: terms, world: { ...found, spaces: world.spaces.filter((s) => kept.has(s.id)) } })) : []), ...after];
  }
  return getSections({ ...input, fold }, {
    agentsKey: toFilterFold(FOLD.agents),
    getAgents: () => [...(found.members.length > 0 ? withFolds(agentRows({ ...own, ...getOwnView() })) : []), ...after],
    getTerms: () => (search.query && res.terminals.length === 0
      ? [{ kind: "empty", key: "empty-terms", depth: 0, text: SEARCH_COPY.noTerminal }]
      : terminalRows({ ...input, fold, terminals: res.terminals })),
  });
};

// Round 4 item 7: a group's count shows only while the group is folded, and never 0: open, its
// rows say it already (stock Herdr's groups carry no counts at all).
/** @param {{ count: number | null, isOpen: boolean }} params @returns {number | null} */
export const getShownCount = ({ count, isOpen }) => (count === null || count === 0 || isOpen ? null : count);

// The tree for the chosen layout: Merged, or Sections with its lens, narrowed while a filter is on. ⌥↑ ⌥↓ (io/nav.js) read the same tree, so they step through what shows.
/** @param {SectionsInput & { side?: string }} input @returns {SidebarRow[]} */
export const getSidebarTree = ({ side = SIDE.sections, search = null, ...rest }) => {
  const input = withCheckoutSpaces(withSharedFolders(rest));
  if (search && isSearching(search)) return withTreeGuides(getFilteredTree({ ...input, side, search }));
  return withTreeGuides(isMerged(side) ? getMergedTree(input) : getSectionsTree(input));
};

// Round 8: spaces open on one worktree folder (a second space opened there) show as one: the first
// in Herdr's order keeps its rows, and the others' agents and terminals join it, never two rows with
// the same name.
/** @template {SectionsInput} T @param {T} input @returns {T} */
export const withSharedFolders = (input) => {
  const { world, git = {}, terminals = [] } = input;
  /** @type {Map<string, string>} */
  const firstAt = new Map();
  /** @type {Map<string, string>} */
  const alias = new Map();
  for (const s of world.spaces) {
    const g = git[s.id];
    if (!g?.isLinked || !g.top) continue;
    const key = JSON.stringify([s.machine, g.top]);
    const first = firstAt.get(key);
    if (first) alias.set(s.id, first);
    else firstAt.set(key, s.id);
  }
  if (alias.size === 0) return input;
  /** @template {{ space: string | null }} R @param {R} r @returns {R} */
  const moved = (r) => (r.space && alias.has(r.space) ? { ...r, space: alias.get(r.space) ?? r.space } : r);
  return {
    ...input,
    world: { ...world, spaces: world.spaces.filter((s) => !alias.has(s.id)), members: world.members.map(moved) },
    terminals: terminals.map(moved),
  };
};

// Where a click on a rail tile goes (desk.js openSpace): its open tab, else its first team, else
// New work in that space.
/**
 * @param {{ world: import("./world.js").DeskWorld, tabs: { id: string, kind: string, root?: string | null }[], space: string }} params
 * @returns {{ kind: "tab", id: string } | { kind: "agent", id: string } | { kind: "new", space: string }}
 */
export const getSpaceTarget = ({ world, tabs, space }) => {
  const spaceOf = (/** @type {string | null | undefined} */ id) => world.members.find((m) => m.id === id)?.space ?? null;
  const tab = tabs.find((t) => t.kind === "team" && spaceOf(t.root) === space);
  if (tab) return { kind: "tab", id: tab.id };
  const root = world.members.find((m) => m.root === m.id && m.space === space);
  if (root) return { kind: "agent", id: root.id };
  return { kind: "new", space };
};

// Recently closed rows from lib/agents/closed.js's model: one per close, newest first, each with
// every closed agent under it right after, a level deeper per generation (round 9: the live tree's
// look); "3h ago" shortened to the comp's "3h". A close's count adds the sub agents that run again
// on their own (model.revived): its Restore takes them back too.
/**
 * @param {{ agents: { address: string, name: string, space: string, finishedAt: number, lead: string | null, session?: string, labels?: Record<string, string> }[],
 *   revived?: { address: string, lead: string }[] }} model
 * @param {{ now: number, formatAgo: (p: { finishedAt: number, now: number }) => string }} params
 * @returns {ClosedRow[]}
 */
export const getClosedRows = (model, { now, formatAgo }) => {
  const revived = model.revived ?? [];
  /** @type {Set<string>} */
  const seen = new Set();
  return model.agents.filter((a) => a.lead === null)
    .flatMap((a) => getClosedTeamRows({ agents: model.agents, revived, a, top: a.address, nest: 0, seen, agoOf: (at) => formatAgo({ finishedAt: at, now }) }));
};

/** @typedef {{ address: string, name: string, space: string, finishedAt: number, lead: string | null, session?: string, labels?: Record<string, string> }} ClosedAgentInput */
/**
 * @param {{ agents: ClosedAgentInput[], revived: { address: string, lead: string }[], a: ClosedAgentInput, top: string, nest: number, seen: Set<string>,
 *   agoOf: (finishedAt: number) => string }} params
 * @returns {ClosedRow[]}
 */
const getClosedTeamRows = ({ agents, revived, a, top, nest, seen, agoOf }) => {
  seen.add(a.address);
  const kids = agents.filter((c) => c.lead === a.address && !seen.has(c.address));
  const team = countClosedTeam({ agents, address: a.address });
  const row = {
    id: a.address, name: a.name, space: a.space, ago: agoOf(a.finishedAt).replace(/ ago$/, ""),
    session: a.session ?? "", count: team.size + revived.filter((r) => team.has(r.lead)).length, top, nest,
    isLead: kids.length > 0 || revived.some((r) => r.lead === a.address) || a.labels?.["omnia.role"] === "lead",
  };
  return [row, ...kids.flatMap((c) => getClosedTeamRows({ agents, revived, a: c, top, nest: nest + 1, seen, agoOf }))];
};

// A closed agent and every closed agent under it, at any depth.
/** @param {{ agents: { address: string, lead: string | null }[], address: string }} params @returns {Set<string>} */
const countClosedTeam = ({ agents, address }) => {
  const team = new Set([address]);
  for (let grew = true; grew;) {
    grew = false;
    for (const a of agents) if (a.lead && team.has(a.lead) && !team.has(a.address)) { team.add(a.address); grew = true; }
  }
  return team;
};

// The checkouts of a space's repo as worktree rows: the space's own branch is the current one.
/** @param {{ checkouts: { branch: string | null, path: string, isMain: boolean }[], branch: string | null }} params @returns {Worktree[]} */
export const getWorktrees = ({ checkouts, branch }) => checkouts
  .filter((c) => c.branch)
  .map((c) => ({ branch: /** @type {string} */ (c.branch), isCurrent: c.branch === branch, path: c.path, isMain: c.isMain }));

// ── The rail (slice 2.4, desk.js renderRail) ──

// The side stack's two children and their widths (desk.css --side-w, .desk.collapsed). Collapsing
// selects the rail and resizes the stack to its width; expanding goes back to the width it had (272 when
// it never had another), as spike C2's API does it.
export const SIDE_STACK = { id: "side", sidebar: "sidebar", rail: "rail" };
export const SIDE_PX = { sidebar: SIZE.sideW, rail: SIZE.railW };

// The collapse button's label and tooltip (desk.js renderSide).
/** @param {boolean} isCollapsed */
export const getCollapseCopy = (isCollapsed) => {
  const label = isCollapsed ? "Expand sidebar" : "Collapse sidebar";
  return { label, tooltip: `${label}  ⌘B` };
};

// What to send so the side stack shows the wished state, from the side node layout() reads back:
// the child to select (null when it already shows), the width to set (null when it has it), and the
// sidebar width to remember before collapsing (null when there is nothing new to keep).
/**
 * @param {{ node: { active?: string, size?: { px?: number } } | null, isCollapsed: boolean, sidebarPx?: number | null }} params
 * @returns {{ select: string | null, px: number | null, keepPx: number | null }}
 */
export const getSidePlan = ({ node, isCollapsed, sidebarPx = null }) => {
  const active = node?.active ?? SIDE_STACK.sidebar;
  const px = typeof node?.size?.px === "number" ? node.size.px : null;
  const child = isCollapsed ? SIDE_STACK.rail : SIDE_STACK.sidebar;
  const width = isCollapsed ? SIDE_PX.rail : sidebarPx && sidebarPx > SIDE_PX.rail ? sidebarPx : SIDE_PX.sidebar;
  const isSidebarShown = active === SIDE_STACK.sidebar;
  return {
    select: active === child ? null : child,
    // A shown sidebar keeps the width it was dragged to; only the rail is held at its own.
    px: px === width || (!isCollapsed && isSidebarShown) ? null : width,
    keepPx: isCollapsed && isSidebarShown && px !== null && px > SIDE_PX.rail ? px : null,
  };
};

// A whole layout tree with the side stack as the store wishes it (rail at its width, or the sidebar at its
// width or the remembered one). The conductor writes layout() back with layout.set, and layout()
// can lag a select or resize sent just before: without this, a canvas write right after ⌘B would put
// the old side back. A new tree; the one passed in is not changed.
/** @param {{ layout: any, isCollapsed: boolean, sidebarPx?: number | null }} params @returns {any} */
export const withSideWish = ({ layout: node, isCollapsed, sidebarPx = null }) => {
  if (!node || typeof node !== "object") return node;
  if (node.id === SIDE_STACK.id) {
    const plan = getSidePlan({ node, isCollapsed, sidebarPx });
    return {
      ...node,
      active: plan.select ?? node.active ?? SIDE_STACK.sidebar,
      ...(plan.px !== null ? { size: { ...(node.size ?? {}), px: plan.px } } : {}),
    };
  }
  if (!Array.isArray(node.children)) return node;
  return { ...node, children: node.children.map((/** @type {any} */ child) => withSideWish({ layout: child, isCollapsed, sidebarPx })) };
};

// Round 5 (item 4): the sidebar's tree is a retained view (parts/sidebar.js TreeBox) that redraws
// only when this key changes, not on every hc event or store write. The key holds everything the
// tree draws: the rows (tree lines, nesting, states, counts, search runs, the closed list and ports
// live in them), the folds, the selection, the keyboard's row, the hovered id, a held drag and its
// place, the settle mark after a drop, the crown setting, the fields being named or renamed, a
// scene's hover, the look and the sections' heights set by hand. Hover, keys and drags change it from the tree's own handlers, so the
// tree redraws whichever view a handler's notify reaches. Pure.
/**
 * @param {{ rows: unknown[], fold: unknown, selIds: string[], keyRow: string | null, isKeyOn: boolean, hovered: string | null,
 *   held: { id: string, x: number, y: number, width: number, at?: { key?: string, drop?: { isOk?: boolean } } | null } | null,
 *   settle: unknown, ports: unknown, icons: unknown, namingView: unknown, viewNameId: string | null, renameId: string | null,
 *   hoverDemo: unknown, look: string, sectionH?: unknown }} params
 * @returns {string}
 */
export const getTreeBoxKey = ({ rows, fold, selIds, keyRow, isKeyOn, hovered, held, settle, ports, icons, namingView, viewNameId, renameId, hoverDemo, look, sectionH = null }) => JSON.stringify([
  rows, fold, selIds, keyRow, isKeyOn, hovered,
  held ? [held.id, held.x, held.y, held.width, held.at?.key ?? null, held.at?.drop?.isOk ?? null] : null,
  settle, ports, icons, namingView, viewNameId, renameId, hoverDemo, look, sectionH,
]);

// The one pane of Merged (getTreePanes).
export const TREE_PANE = "tree";

// Every pane's key: the sections' (getSectionsTree) and Merged's, so their scroll handles can be
// made up front (GPUI refuses a ScrollHandle made during render).
export const PANE_KEYS = ["sec-spaces", "sec-agents", "sec-terms", TREE_PANE];

// Round 6 item 5: the tree in panes, as gh44-omnia's sidebar lists (one layout block each). In
// Sections a pane per section: its head stays put and an open section's rows scroll inside it;
// the last open section takes the free height, so every folded section after it docks at the
// bottom, right above the footer, and those before it stay on top. Merged is one
// pane without a head. A pane's rows are its scroll area's children, in order. Pure.
/**
 * @typedef {{ key: string, head: SectionRow | null, rows: SidebarRow[], isOpen: boolean, isLastOpen: boolean }} TreePane
 * @param {SidebarRow[]} rows @returns {TreePane[]}
 */
export const getTreePanes = (rows) => {
  if (rows[0]?.kind !== "section") return [{ key: TREE_PANE, head: null, rows, isOpen: true, isLastOpen: true }];
  /** @type {TreePane[]} */
  const panes = [];
  for (const r of rows) {
    if (r.kind === "section") panes.push({ key: r.key, head: r, rows: [], isOpen: r.isOpen, isLastOpen: false });
    else panes[panes.length - 1].rows.push(r);
  }
  const last = panes.map((p) => p.isOpen).lastIndexOf(true);
  return panes.map((p, i) => ({ ...p, isLastOpen: i === last }));
};

// Where a row sits in the panes: its pane and its index among the pane's scroll children, or -1
// for a section head (it does not scroll). Null when no pane has it.
/** @param {{ panes: TreePane[], key: string }} params @returns {{ pane: TreePane, at: number } | null} */
export const getPaneSpot = ({ panes, key }) => {
  for (const pane of panes) {
    if (pane.head?.key === key) return { pane, at: -1 };
    const at = pane.rows.findIndex((r) => r.key === key);
    if (at >= 0) return { pane, at };
  }
  return null;
};

// Each pane's box down the tree (window px, from on_size_change): where it starts, where its
// scroll area starts (under the head) and where it ends. padTop: the tree's own top padding.
/**
 * @param {{ panes: TreePane[], paneH: Record<string, number>, heights: Record<string, number>, padTop: number }} params
 * @returns {{ key: string, top: number, bodyTop: number, bottom: number }[]}
 */
export const getPaneBoxes = ({ panes, paneH, heights, padTop }) => {
  let top = padTop;
  return panes.map((p) => {
    const box = { key: p.key, top, bodyTop: top + (p.head ? heights[p.head.key] ?? 0 : 0), bottom: top + (paneH[p.key] ?? 0) };
    top = box.bottom;
    return box;
  });
};

// The pane under a point of the tree (window px down from its top): the one it falls in, else the
// nearest (the point sits above the first or below the last). Null with no panes.
/** @param {{ boxes: { key: string, top: number, bodyTop: number, bottom: number }[], y: number }} params */
export const getPaneAt = ({ boxes, y }) => boxes.find((b) => y >= b.top && y < b.bottom) ?? (y < (boxes[0]?.top ?? 0) ? boxes[0] : boxes[boxes.length - 1]) ?? null;

// Round 6 item 5: the height of each open section above the last open one, from the rows'
// measured heights (window px, on_size_change; an unmeasured row counts rowH). The room under the
// heads is shared fairly: a section whose rows fit its share takes just their height, and the rest
// share what is left evenly, so a short section never scrolls while a long one has room, and no
// section sits half empty. The last open section takes what is left (flex), so it is not in the
// result; a folded section is its head. pads: each pane's scroll padding (top plus bottom).
// avail: the tree's height under its top padding; 0 when not measured yet (the result is empty).
// fixed: the heights set by hand (rows without the head, window px; model/sectionSplit.js). Those come
// first, cut down where the other open sections would lose their last MIN_ROWS rows.
/**
 * @param {{ panes: TreePane[], heights: Record<string, number>, pads: Record<string, number>, avail: number, rowH: number, fixed?: Record<string, number> }} params
 * @returns {Record<string, number>}
 */
export const getPaneHeights = ({ panes, heights, pads, avail, rowH, fixed = {} }) => {
  if (avail <= 0) return {};
  const headOf = (/** @type {TreePane} */ p) => (p.head ? heights[p.head.key] ?? rowH : 0);
  const open = panes.filter((p) => p.isOpen);
  const want = new Map(open.map((p) => [p.key, p.rows.reduce((sum, r) => sum + (heights[r.key] ?? rowH), 0) + (pads[p.key] ?? 0)]));
  let room = avail - panes.reduce((sum, p) => sum + headOf(p), 0);
  /** @type {Map<string, number>} */
  const given = new Map();
  const min = Math.min(MIN_ROWS * rowH, Math.max(0, room) / Math.max(1, open.length));
  for (const p of open) {
    if (p.isLastOpen || fixed[p.key] === undefined) continue;
    const others = open.length - given.size - 1;
    const height = Math.max(min, Math.min(fixed[p.key], room - others * min));
    given.set(p.key, height);
    room -= height;
  }
  let left = open.filter((p) => !given.has(p.key)).sort((a, b) => /** @type {number} */ (want.get(a.key)) - /** @type {number} */ (want.get(b.key)));
  while (left.length > 0) {
    const share = Math.max(0, room) / left.length;
    const fits = left.filter((p) => /** @type {number} */ (want.get(p.key)) <= share);
    if (fits.length === 0) {
      for (const p of left) given.set(p.key, share);
      break;
    }
    for (const p of fits) {
      given.set(p.key, /** @type {number} */ (want.get(p.key)));
      room -= /** @type {number} */ (want.get(p.key));
    }
    left = left.filter((p) => !fits.includes(p));
  }
  /** @type {Record<string, number>} */
  const out = {};
  for (const p of open) {
    if (!p.isLastOpen) out[p.key] = Math.ceil(headOf(p) + /** @type {number} */ (given.get(p.key)));
  }
  return out;
};
