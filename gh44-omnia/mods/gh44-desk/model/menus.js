// Pure, so tests/ can load it.
// The sidebar's menus (04 ★2, desk.js rowMenu, termMenu, groupMenu, showMenu): what each context
// offers, with the comp's labels, icons, kbd hints and disabled rules, plus the sizes and keyboard
// steps parts/menu.js draws them with and the agent sets Close acts on. Each item
// carries an action as JSON ({ kind, ... }): the menu overlay sends it back through the request
// queue (omnia.desk.rowActs) and io/rowActions.js runs it.
import { getTeam, isLead } from "./team.js";
import { isMerged, getStatusGroups, LENS, SIDE, BUILT_IN_LENSES } from "./sidebar.js";
import { getSectionOrder, getRuleFieldItems, getRuleValueItems } from "./rules.js";
import { VIEW_COPY, getViewName, canAddSubsection, getSubtreeIds } from "./views.js";
import { STATE_WORDS } from "./states.js";
import { CURRENT_CHECKOUT } from "./newWork.js";

// revive.session: the Claude session Reopen resumes, and Copy session id copies.
export const SESSION_LABEL = "revive.session";

/**
 * @typedef {{ kind: string } & Record<string, unknown>} MenuAction
 * @typedef {{ icon: string, label: string, action: MenuAction }} MenuTrail
 * isChecked true or false: one of the items is picked, and a radio takes the icon's place.
 * @typedef {{ kind: "item", key: string, label: string, icon: string, kbd?: string | null, isChecked?: boolean | null,
 *   isDisabled?: boolean, isDanger?: boolean, pre?: import("./rules.js").MenuPre | null, trail?: MenuTrail | null, action: MenuAction }} MenuItem
 * @typedef {{ kind: "rule", key: string }} MenuRule
 * @typedef {{ kind: "head", key: string, label: string }} MenuHead
 * @typedef {MenuItem | MenuRule | MenuHead} MenuEntry
 * @typedef {{ id: string, name: string, label: string, lead: string | null, state: string, isPinned: boolean,
 *   labels?: Record<string, string>, isLeadRole?: boolean, space?: string | null, root?: string }} MenuMember
 */

/** @typedef {{ agents: number, terminals: number }} CloseCounts */

/** @param {{ n: number, word: string }} params */
const plural = ({ n, word }) => `${n} ${word}${n === 1 ? "" : "s"}`;

// "2 agents and 1 terminal"; a kind with none is left out.
/** @param {CloseCounts} counts */
export const getCountText = ({ agents, terminals }) => [
  ...(agents > 0 ? [plural({ n: agents, word: "agent" })] : []),
  ...(terminals > 0 ? [plural({ n: terminals, word: "terminal" })] : []),
].join(" and ");

// Copy from comps/b/desk.js, verbatim.
export const MENU_COPY = {
  open: "Open",
  // Round 6 item 6: gh44-omnia's right-click wording (gh44-agents menus.js, gh44-spaces
  // spaceMenus.js, gh44-running main.js; Herdr's stock space menu).
  rename: "Rename…",
  newAgent: "New agent…",
  quickTeam: "Quick view of this team",
  quickSpace: "Quick view of this space",
  pin: "Pin to the top",
  unpin: "Unpin",
  copySession: "Copy session id",
  stop: "Stop",
  close: "Close",
  closeTeam: "Close the team",
  /** @param {number} port */
  openPort: (port) => `Open localhost:${port}`,
  restart: "Restart",
  /** @param {number} n */
  closeDone: (n) => `Close done (${n})`,
  newTab: "New tab",
  manageWorktrees: "Worktrees and branches…",
  removeWorktree: "Remove worktree…",
  closeSpace: "Close space",
  newSpace: "New space",
  collapseAll: "Collapse all",
  expandAll: "Expand all",
  reopen: "Reopen",
  /** @param {number} n */
  reopenAll: (n) => `Reopen all ${n}`,
  reopenLead: "Reopen only the lead",
  removeFromList: "Remove from list",
  // Slice 2.8: custom views (desk.js openMenu, rowMenu, groupMenu, selAction).
  layout: "Layout",
  sections: "Sections",
  merged: "Merged",
  showAgents: "Show agents",
  bySpace: "By space",
  byStatus: "By status",
  byLeader: "By leader",
  newView: "New view…",
  newViewFromFilter: "New view from a filter",
  /** @param {string} name */
  /** @param {{ n: number, view: string }} p */
  moveTeamsTo: ({ n, view }) => `Move ${n} teams to a section in ${view}`,
  addRule: "Add a rule…",
  /** @param {number} n */
  removeRules: (n) => (n > 1 ? `Remove its ${n} rules` : "Remove the rule"),
  // A section's or Unsorted's menu (gh44-agents' place menu).
  newSection: "New section",
  deleteSection: "Delete section…",
  closeAll: "Close all…",
  editViewTip: "Edit view",
  hideRest: "Hide teams in no section",
  // Round 8: the pane menu, Herdr's own (mods/menu) with Desk's New sub agent… in a team tab.
  splitRight: "Split right",
  splitDown: "Split down",
  newSubAgent: "New sub agent…",
  zoom: "Zoom",
  rightClicksToPane: "Send right-clicks to pane",
  rightClicksToMenu: "Use Herdr right-click menu",
  /** @param {string} name */
  sendBack: (name) => `Send back to ${name}`,
  closePane: "Close pane",
  /** @param {CloseCounts} counts */
  closeSelected: (counts) => `Close ${getCountText(counts)}`,
  // A close confirm's line for the sub agents that end with it.
  /** @param {number} n */
  alsoEnds: (n) => `This also ends ${n} sub agent${n === 1 ? "" : "s"}.`,
};

/**
 * A custom view as the menus need it, with the section each team shows in (model/views.js).
 * @typedef {{ view: import("./views.js").DeskView, claims: Record<string, string> }} MenuView
 */

// Toasts from comps/b/desk.js, verbatim (the stop toast's Undo is Desk's: see io/rowActions.js).
export const ROW_TOASTS = {
  /** @param {string} name */
  renamed: (name) => `Renamed to ${name} (Herdr pane title, kept on resume).`,
  /** @param {{ isOn: boolean, name: string, count: number }} params */
  pinned: ({ isOn, name, count }) => `${isOn ? "Pinned" : "Unpinned"} ${count > 1 ? `${count} agents` : name}.`,
  /** @param {string} label */
  copied: (label) => `Copied the session id of ${label} (revive.session).`,
  /** @param {string} label */
  stopped: (label) => `Sent ctrl+c to ${label}. It keeps its session.`,
  /** @param {{ name: string, count: number }} params */
  closed: ({ name, count }) => `Closed ${count > 1 ? `${count} agents` : name}. Reopen from search, is:closed.`,
  // A selection's Close with terminals in it: only agents come back.
  /** @param {CloseCounts} counts */
  closedSelected: (counts) => `Closed ${getCountText(counts)}.${counts.agents > 0 ? " Undo reopens only the agents." : ""}`,
  /** @param {string} name */
  restarted: (name) => `Restarted ${name} (ctrl+c, then the same command).`,
  /** @param {string} name */
  termStopped: (name) => `Sent ctrl+c to ${name}.`,
  /** @param {string} name */
  termClosed: (name) => `Closed ${name}.`,
  /** @param {string} name */
  reopening: (name) => `Reopening ${name} with claude --resume in its space.`,
  /** @param {string} name */
  hidden: (name) => `Removed ${name} from Recently closed. Its session stays.`,
  // Desk's own, where the comp does not fail.
  /** @param {{ what: string, name: string, reason: string }} params */
  failed: ({ what, name, reason }) => `Could not ${what} ${name}: ${reason}`,
  noSession: "This agent has no session id yet.",
};

// The keys the actions answer to (comp kbd hints; the splits are gh44-desk.keys.json's).
const KBD = { rename: "F2", stop: "ctrl+c", splitRight: "⌘D", splitDown: "⌘⇧D" };

// A Stop does nothing to an agent that is not working (desk.js: disabled when done or idle).
const STOPPED_STATES = ["done", "idle"];

/** @param {string} key */
const rule = (key) => /** @type {MenuRule} */ ({ kind: "rule", key });

/** @param {Omit<MenuItem, "kind">} item @returns {MenuItem} */
const item = (item) => ({ kind: "item", isDisabled: false, isDanger: false, kbd: null, isChecked: null, ...item });

// A member's children in the world (any depth) and whether it leads anyone.
/** @param {{ members: MenuMember[], id: string }} params */
const getTeamIds = ({ members, id }) => getTeam({ members: /** @type {any} */ (members), root: id }).map((m) => m.id);

/** @param {{ members: MenuMember[], id: string }} params */
const countBelow = ({ members, id }) => getTeamIds({ members, id }).length - 1;

/**
 * The row menu of one agent (desk.js rowMenu), in gh44-omnia's order (round 6 item 6): a lead's
 * New agent… (a child under it) first, then the row's own items, then Close. canQuickView: quick
 * views exist (slice 2.10); they live in the Sections layout only, as everything view-related does.
 * Round 7 item 4: no Move to section; a drag files a team into a section, as gh44-omnia does.
 * @param {{ member: MenuMember, members: MenuMember[], side: string, canQuickView?: boolean }} params
 * @returns {MenuEntry[]}
 */
export const getRowMenu = ({ member, members, side, canQuickView = false }) => {
  const n = countBelow({ members, id: member.id });
  const isTop = !member.lead;
  const isLeadRow = n > 0 || (isTop && Boolean(member.isLeadRole));
  const id = member.id;
  /** @type {MenuEntry[]} */
  const items = isLeadRow ? [item({ key: "newAgent", label: MENU_COPY.newAgent, icon: "plus", action: { kind: "newChild", id } }), rule("r0")] : [];
  items.push(
    item({ key: "open", label: MENU_COPY.open, icon: "terminal", action: { kind: "open", id } }),
    item({ key: "rename", label: MENU_COPY.rename, icon: "pencil", kbd: KBD.rename, action: { kind: "rename", id } }),
  );
  if (isTop && n > 0 && canQuickView && !isMerged(side)) {
    items.push(item({ key: "quickTeam", label: MENU_COPY.quickTeam, icon: "views", action: { kind: "quickView", scope: "team", id } }));
  }
  const session = member.labels?.[SESSION_LABEL] ?? "";
  items.push(
    rule("r1"),
    item({ key: "pin", label: member.isPinned ? MENU_COPY.unpin : MENU_COPY.pin, icon: "pin", action: { kind: "pin", ids: [id], isOn: !member.isPinned } }),
    item({ key: "copySession", label: MENU_COPY.copySession, icon: "copy", isDisabled: !session, action: { kind: "copySession", id } }),
    rule("r2"),
    item({ key: "stop", label: MENU_COPY.stop, icon: "stop", kbd: KBD.stop, isDisabled: STOPPED_STATES.includes(member.state), action: { kind: "stop", id } }),
    item({ key: "close", label: n > 0 ? MENU_COPY.closeTeam : MENU_COPY.close, icon: "x", isDanger: true, action: { kind: "close", ids: [id] } }),
  );
  return items;
};

// The menu of several selected rows (model/treeNav.js getSelectionMenuKey): only what fits them all.
/** @param {{ ids: string[], counts: CloseCounts }} params @returns {MenuEntry[]} */
export const getSelectionMenu = ({ ids, counts }) => (ids.length === 0 ? [] : [
  item({ key: "close", label: MENU_COPY.closeSelected(counts), icon: "x", isDanger: true, action: { kind: "close", ids } }),
]);

/**
 * The menu of a plain terminal (desk.js termMenu, gh44-running's row menu): Open, Rename… (Herdr
 * asks for the name; a terminal with a pane only), one Open localhost:<port> per port, then
 * Restart, Stop and Close. canOpen: shell tabs exist (slice 3.6).
 * @param {{ terminal: { id: string, name: string }, ports: number[], canOpen?: boolean, canRename?: boolean }} params
 * @returns {MenuEntry[]}
 */
export const getTermMenu = ({ terminal, ports, canOpen = true, canRename = false }) => {
  const id = terminal.id;
  /** @type {MenuEntry[]} */
  const items = [item({ key: "open", label: MENU_COPY.open, icon: "terminal", isDisabled: !canOpen, action: { kind: "openTerm", id } })];
  if (canRename) items.push(item({ key: "rename", label: MENU_COPY.rename, icon: "pencil", action: { kind: "renameTerm", id } }));
  for (const port of ports) {
    items.push(item({ key: `openPort-${port}`, label: MENU_COPY.openPort(port), icon: "external", action: { kind: "openUrl", url: `http://localhost:${port}/` } }));
  }
  items.push(
    rule("r1"),
    item({ key: "restart", label: MENU_COPY.restart, icon: "restore", action: { kind: "restartTerm", id } }),
    item({ key: "stop", label: MENU_COPY.stop, icon: "stop", kbd: KBD.stop, action: { kind: "stopTerm", id } }),
    item({ key: "close", label: MENU_COPY.close, icon: "x", isDanger: true, action: { kind: "closeTerm", id } }),
  );
  return items;
};

// Round 8: the lead a pane's split becomes "New sub agent" for, or null where splits stay. A lead's
// pane: itself. A sub agent's: its lead (sub agents do not nest). Any other pane of a team tab
// (a shell split beside the team): the tab's lead. A lone agent's or a terminal's tab: null.
/** @param {{ members: MenuMember[], member: MenuMember | null, tab: { kind: string, root?: string | null } | null }} params @returns {string | null} */
export const getSplitLead = ({ members, member, tab }) => {
  const known = (/** @type {string | null | undefined} */ id) => (id && members.some((m) => m.id === id) ? id : null);
  if (member && isLead({ members: /** @type {any} */ (members), id: member.id })) return member.id;
  if (member?.lead) return known(member.lead);
  const root = tab?.kind === "team" ? known(tab.root) : null;
  return root && isLead({ members: /** @type {any} */ (members), id: root }) ? root : null;
};

// The pane menu's key: the pane, then its terminal (ids carry no space).
/** @param {{ pane: string, terminal: string }} params */
export const getPaneMenuKey = ({ pane, terminal }) => `pane:${pane} ${terminal}`;

/** @param {string} value @returns {{ pane: string, terminal: string }} */
export const parsePaneMenuValue = (value) => {
  const cut = value.indexOf(" ");
  return cut < 0 ? { pane: value, terminal: "" } : { pane: value.slice(0, cut), terminal: value.slice(cut + 1) };
};

/**
 * A terminal pane's menu (round 8): Herdr's (mods/menu, its order and wording), Desk-drawn, so a
 * team tab offers New sub agent… where Herdr offers Split right and Split down. isInTab: the pane is
 * a tab's (a layout block's terminal has nothing to split, zoom or close); isToProgram: right-clicks
 * go to the program; parent: a kept sub agent's parent, for Send back.
 * @param {{ pane: string, terminal: string, isInTab: boolean, isToProgram: boolean, parent: { name: string } | null, lead: string | null }} params
 * @returns {MenuEntry[]}
 */
export const getPaneMenu = ({ pane, terminal, isInTab, isToProgram, parent, lead }) => {
  /** @param {string} command @param {Record<string, unknown>} args @returns {MenuAction} */
  const herdr = (command, args) => ({ kind: "herdrPane", command, args });
  const splits = lead
    ? [item({ key: "newSubAgent", label: MENU_COPY.newSubAgent, icon: "plus", kbd: KBD.splitRight, action: { kind: "newChild", id: lead } })]
    : [
      item({ key: "splitRight", label: MENU_COPY.splitRight, icon: "panel", kbd: KBD.splitRight, action: herdr("pane.split", { direction: "right", pane }) }),
      item({ key: "splitDown", label: MENU_COPY.splitDown, icon: "drawer", kbd: KBD.splitDown, action: herdr("pane.split", { direction: "down", pane }) }),
    ];
  /** @type {MenuEntry[]} */
  const items = isInTab
    ? [
      item({ key: "rename", label: MENU_COPY.rename, icon: "pencil", action: herdr("pane.rename", { pane }) }),
      ...splits,
      item({ key: "zoom", label: MENU_COPY.zoom, icon: "expand", action: herdr("pane.zoom", { pane }) }),
    ]
    : [];
  items.push(isToProgram
    ? item({ key: "rightClicks", label: MENU_COPY.rightClicksToMenu, icon: "terminal", action: herdr("terminal.right_click", { terminal, to: "menu" }) })
    : item({ key: "rightClicks", label: MENU_COPY.rightClicksToPane, icon: "terminal", action: herdr("terminal.right_click", { terminal, to: "program" }) }));
  if (parent) items.push(item({ key: "sendBack", label: MENU_COPY.sendBack(parent.name), icon: "outdent", action: herdr("terminal.park", { terminal }) }));
  if (isInTab) {
    // Close pane closes that pane as a window (io/rowActions.js closePane, model/paneClose.js).
    items.push(rule("r1"), item({ key: "closePane", label: MENU_COPY.closePane, icon: "x", isDanger: true, action: { kind: "closePane", pane } }));
  }
  return items;
};

// The Herdr commands a pane menu's items run (io/rowActions.js runs only these).
export const PANE_COMMANDS = ["pane.rename", "pane.split", "pane.zoom", "terminal.right_click", "terminal.park"];

/**
 * What a space's menu knows of its folder (io/git.js): a repo gets Worktrees and
 * branches…, a linked worktree Remove worktree… too.
 * @typedef {{ isRepo: boolean, isLinked: boolean }} SpaceFacts
 */

/** @param {import("./sidebar.js").SpaceGit | null | undefined} git @returns {SpaceFacts} */
export const getSpaceFacts = (git) => ({ isRepo: Boolean(git?.repo), isLinked: Boolean(git?.repo && git.isLinked) });

/**
 * A space's menu: a space row, a worktree row open as a space, or a space's group in Agents
 * (round 6 item 6). gh44-omnia's space menu first (New agent…, New tab, the worktree items,
 * Rename…), then Desk's own (Quick view, Close done), then Remove worktree… and
 * Close space. Worktrees and branches… and Remove worktree… are Desk's worktrees dialog
 * (parts/worktrees.js), which also makes new ones; Rename… is Herdr's own rename prompt.
 * @param {{ space: string, members: MenuMember[], side: string, canQuickView?: boolean, facts?: SpaceFacts,
 *   isWorktreeRow?: boolean }} params
 * @returns {MenuEntry[]}
 */
export const getSpaceMenu = ({ space, members, side, canQuickView = false, facts = { isRepo: false, isLinked: false }, isWorktreeRow = false }) => {
  const done = getDoneIds({ group: getGroupMembers({ menuKey: `space:${space}`, members }) });
  /** @type {MenuEntry[]} */
  const items = [
    item({ key: "newAgent", label: MENU_COPY.newAgent, icon: "plus", action: { kind: "newWork", space, ...(isWorktreeRow ? { checkout: CURRENT_CHECKOUT } : {}) } }),
    item({ key: "newTab", label: MENU_COPY.newTab, icon: "plus", action: { kind: "newTab", space } }),
  ];
  if (facts.isRepo) items.push(item({ key: "manageWorktrees", label: MENU_COPY.manageWorktrees, icon: "worktree", action: { kind: "worktree", space, step: "manage" } }));
  items.push(rule("r1"), item({ key: "rename", label: MENU_COPY.rename, icon: "pencil", action: { kind: "renameSpace", space } }));
  if (canQuickView && !isMerged(side)) items.push(item({ key: "quickSpace", label: MENU_COPY.quickSpace, icon: "views", action: { kind: "quickView", scope: "space", id: space } }));
  items.push(
    item({ key: "closeDone", label: MENU_COPY.closeDone(done.length), icon: "x", isDisabled: done.length === 0, action: { kind: "close", ids: done } }),
    rule("r2"),
  );
  if (facts.isLinked) items.push(item({ key: "removeWorktree", label: MENU_COPY.removeWorktree, icon: "worktree", action: { kind: "worktree", space, step: "remove" } }));
  items.push(item({ key: "closeSpace", label: MENU_COPY.closeSpace, icon: "x", isDanger: true, action: { kind: "closeSpace", space } }));
  return items;
};

// The menu key value of a worktree not open as a space (model/sidebar.js getWorktreeMenuKey).
/** @param {string} value @returns {{ space: string, folder: string, isMain: boolean }} */
export const parseWorktreeMenuValue = (value) => {
  const { space, folder, isMain } = JSON.parse(value);
  return { space: String(space), folder: String(folder), isMain: isMain === true };
};

/**
 * The menu of a worktree not open as a space: New agent… and New tab open it as one, Remove
 * worktree… is Desk's worktrees dialog on its folder. The main checkout has no Remove: git refuses it.
 * @param {{ space: string, folder: string, isMain: boolean }} params space: the one it is listed under
 * @returns {MenuEntry[]}
 */
export const getWorktreeMenu = ({ space, folder, isMain }) => [
  item({ key: "newAgent", label: MENU_COPY.newAgent, icon: "plus", action: { kind: "worktreeAgent", space, folder } }),
  item({ key: "newTab", label: MENU_COPY.newTab, icon: "plus", action: { kind: "worktreeTab", space, folder } }),
  item({ key: "manageWorktrees", label: MENU_COPY.manageWorktrees, icon: "worktree", action: { kind: "worktree", space, folder, step: "manage" } }),
  ...(isMain ? [] : [
    rule("r1"),
    item({ key: "removeWorktree", label: MENU_COPY.removeWorktree, icon: "worktree", action: { kind: "worktree", space, folder, step: "remove" } }),
  ]),
];

// A stand-in's menu key value (model/sidebar.js getCheckoutMenuKey).
/** @param {string} value @returns {{ space: string, kids: string[] }} */
export const parseCheckoutMenuValue = (value) => {
  const { space, kids } = JSON.parse(value);
  return { space: String(space), kids: Array.isArray(kids) ? kids.map(String) : [] };
};

/**
 * A main checkout's stand-in (model/sidebar.js withCheckoutSpaces): no Herdr space behind it, so
 * New agent… and New tab open the checkout as one, the worktree items open Desk's worktrees dialog
 * on a worktree space of the same repo, Rename… opens the checkout and asks for its name, and Close
 * done covers the agents of its worktrees. There is no space to close. A click on the row opens the checkout.
 * @param {{ folder: string, kids: string[], members: MenuMember[] }} params folder: the main checkout's
 * @returns {MenuEntry[]}
 */
export const getCheckoutMenu = ({ folder, kids, members }) => {
  const done = getDoneIds({ group: members.filter((m) => kids.includes(m.space ?? "")) });
  const repoSpace = kids[0] ?? null;
  return [
    ...(repoSpace
      ? [
        item({ key: "newAgent", label: MENU_COPY.newAgent, icon: "plus", action: { kind: "worktreeAgent", space: repoSpace, folder, isMain: true } }),
        item({ key: "newTab", label: MENU_COPY.newTab, icon: "plus", action: { kind: "worktreeTab", space: repoSpace, folder } }),
        item({ key: "manageWorktrees", label: MENU_COPY.manageWorktrees, icon: "worktree", action: { kind: "worktree", space: repoSpace, step: "manage" } }),
        rule("r1"),
        item({ key: "rename", label: MENU_COPY.rename, icon: "pencil", action: { kind: "renameCheckout", space: repoSpace, folder } }),
      ]
      : []),
    item({ key: "closeDone", label: MENU_COPY.closeDone(done.length), icon: "x", isDisabled: done.length === 0, action: { kind: "close", ids: done } }),
  ];
};

/**
 * A machine head's menu (gh44-spaces' machine menu, round 6): New space and New agent… there, its
 * name, and with more than one machine Collapse all (Expand all when every machine is folded).
 * @param {{ machine: string, machines: string[], fold: Record<string, boolean> }} params
 * @returns {MenuEntry[]}
 */
export const getMachineMenu = ({ machine, machines, fold }) => {
  /** @type {MenuEntry[]} */
  const items = [
    item({ key: "newSpace", label: MENU_COPY.newSpace, icon: "plus", action: { kind: "newSpace", machine } }),
    item({ key: "newAgent", label: MENU_COPY.newAgent, icon: "plus", action: { kind: "newWorkOn", machine } }),
    rule("r1"),
    item({ key: "rename", label: MENU_COPY.rename, icon: "pencil", action: { kind: "renameMachine", machine } }),
  ];
  if (machines.length > 1) {
    const isAllFolded = machines.every((m) => fold[`mc:${m}`]);
    items.push(rule("r2"), item({
      key: "foldAll", label: isAllFolded ? MENU_COPY.expandAll : MENU_COPY.collapseAll, icon: "tree",
      action: { kind: "foldMachines", machines, isFolded: !isAllFolded },
    }));
  }
  return items;
};

/**
 * A Recently closed row's menu (gh44-agents' closed menu): Reopen (a lead: Reopen all n, then
 * Reopen only the lead), Copy session id, Remove from list.
 * @param {{ row: import("./sidebar.js").ClosedRow }} params
 * @returns {MenuEntry[]}
 */
export const getClosedMenu = ({ row }) => {
  const count = row.count ?? 1;
  const session = row.session ?? "";
  const isTeam = count > 1;
  /** @type {MenuEntry[]} */
  const items = [item({ key: "reopen", label: isTeam ? MENU_COPY.reopenAll(count) : MENU_COPY.reopen, icon: "restore",
    action: { kind: "reopenClosed", id: row.id, name: row.name, scope: "all" } })];
  if (isTeam) items.push(item({ key: "reopenLead", label: MENU_COPY.reopenLead, icon: "crown", action: { kind: "reopenClosed", id: row.id, name: row.name, scope: "one" } }));
  items.push(
    rule("r1"),
    item({ key: "copySession", label: MENU_COPY.copySession, icon: "copy", isDisabled: !session, kbd: session ? session.slice(0, SHORT_SESSION) : null,
      action: { kind: "copyClosedSession", session, name: row.name } }),
    item({ key: "remove", label: MENU_COPY.removeFromList, icon: "x", action: { kind: "hideClosed", key: getClosedKey(row) } }),
  );
  return items;
};

// What Remove from list keeps hidden: the session, else (a demo row) the row's id.
/** @param {import("./sidebar.js").ClosedRow} row */
export const getClosedKey = (row) => row.session || row.id;

// Recently closed without the rows Remove from list hid.
/** @param {{ rows: import("./sidebar.js").ClosedRow[], hidden: unknown }} params */
export const withoutHidden = ({ rows, hidden }) => {
  const keys = new Set(Array.isArray(hidden) ? hidden : []);
  if (keys.size === 0) return rows;
  // A close removed takes its team's rows with it.
  const gone = new Set(rows.filter((r) => keys.has(getClosedKey(r))).map((r) => r.id));
  return rows.filter((r) => !gone.has(r.id) && !gone.has(r.top ?? r.id));
};

// Remove from list keeps the newest this many (gh44-agents' CLOSED_HIDDEN_KEPT).
export const CLOSED_HIDDEN_KEPT = 100;
// Copy session id shows its first characters (gh44-agents' SHORT_SESSION).
const SHORT_SESSION = 8;

// A group's done agents, by id.
/** @param {{ group: MenuMember[] }} params */
const getDoneIds = ({ group }) => group.filter((m) => m.state === "done").map((m) => m.id);

/**
 * The agents a group menu acts on (desk.js groupMenu): a space's agents, or a status group's, a
 * custom view's section or its Unsorted (slice 2.8, with the view's claims): the teams it shows,
 * whole (a status group's from model/sidebar.js getStatusGroups).
 * @param {{ menuKey: string, members: MenuMember[], menuView?: MenuView | null }} params
 * @returns {MenuMember[]}
 */
export const getGroupMembers = ({ menuKey, members, menuView = null }) => {
  const { kind, value } = parseMenuKey(menuKey);
  switch (kind) {
    case "section":
    case "unsorted": {
      if (!menuView) return [];
      const sectionId = kind === "section" ? value.slice(value.indexOf("/") + 1) : null;
      // A section's teams and its subsections' (gh44-agents' Close all takes both).
      const inside = new Set(sectionId ? getSubtreeIds({ sections: menuView.view.sections, id: sectionId }) : []);
      const roots = members.filter((m) => !m.lead && (sectionId ? inside.has(menuView.claims[m.id]) : !menuView.claims[m.id]));
      const ids = new Set(roots.flatMap((r) => getTeamIds({ members, id: r.id })));
      return members.filter((m) => ids.has(m.id));
    }
    case "space":
      return members.filter((m) => m.space === value);
    case "status":
      return getStatusGroups({ world: /** @type {any} */ ({ members }) }).find((g) => g.key === value)?.members ?? [];
    default:
      return [];
  }
};

/**
 * A custom view's section or Unsorted (gh44-agents' place menu): New agent… that lands there, New
 * section inside it (not on Unsorted or at the deepest level), Desk's rule items, then apart
 * Delete section… (a section) and Close all… with its count (only with agents to close).
 * @param {{ kind: "section" | "unsorted", value: string, group: MenuMember[], menuView: MenuView }} params
 * @returns {MenuEntry[]}
 */
const getPlaceMenu = ({ kind, value, group, menuView }) => {
  const viewId = menuView.view.id;
  const sectionId = kind === "section" ? value.slice(value.indexOf("/") + 1) : null;
  const { sections } = menuView.view;
  /** @type {MenuEntry[]} */
  const items = [item({ key: "newAgent", label: MENU_COPY.newAgent, icon: "plus", action: { kind: "newWorkIn", viewId, sectionId } })];
  if (sectionId && canAddSubsection({ sections, id: sectionId })) {
    items.push(item({ key: "newSection", label: MENU_COPY.newSection, icon: "views", action: { kind: "newSectionIn", viewId, parentId: sectionId } }));
  }
  if (sectionId) {
    const n = sections.find((s) => s.id === sectionId)?.rules?.length ?? 0;
    items.push(rule("rv"), item({ key: "addRule", label: MENU_COPY.addRule, icon: "filter", action: { kind: "sectionRulePick", viewId, sectionId } }));
    if (n > 0) items.push(item({ key: "removeRules", label: MENU_COPY.removeRules(n), icon: "x", action: { kind: "removeRules", viewId, sectionId } }));
  } else {
    items.push(rule("rv"), item({ key: "hideRest", label: MENU_COPY.hideRest, icon: "views", action: { kind: "setRest", viewId, rest: "hide" } }));
  }
  const ids = group.map((m) => m.id);
  if (sectionId || ids.length > 0) items.push(rule("rx"));
  if (sectionId) items.push(item({ key: "deleteSection", label: MENU_COPY.deleteSection, icon: "x", action: { kind: "deleteSectionAsk", viewId, sectionId } }));
  if (ids.length > 0) items.push(item({ key: "closeAll", label: MENU_COPY.closeAll, icon: "x", kbd: String(ids.length), action: { kind: "close", ids } }));
  return items;
};

/**
 * A group's menu (desk.js groupMenu): Close done (n). A space's is getSpaceMenu.
 * A view's section or Unsorted: getPlaceMenu.
 * @param {{ menuKey: string, members: MenuMember[], menuView?: MenuView | null }} params
 * @returns {MenuEntry[]}
 */
export const getGroupMenu = ({ menuKey, members, menuView = null }) => {
  const { kind, value } = parseMenuKey(menuKey);
  const group = getGroupMembers({ menuKey, members, menuView });
  if ((kind === "section" || kind === "unsorted") && menuView) return getPlaceMenu({ kind, value, group, menuView });
  const done = getDoneIds({ group });
  /** @type {MenuEntry[]} */
  const items = [
    item({ key: "closeDone", label: MENU_COPY.closeDone(done.length), icon: "x", isDisabled: done.length === 0, action: { kind: "close", ids: done } }),
  ];
  return items;
};

// ── Custom views (slice 2.8) ──

/**
 * The sidebar head's Show menu: Sections or Merged, then for Sections the Agents views: By space ⌥1,
 * By status ⌥2, By leader ⌥3 (gh44-agents' By lead), then in the same list the custom views ⌥4… (each with a pen on the
 * right that opens its editor), New view…, New view from a filter. Merged has no views.
 * @param {{ lens: string, views: import("./views.js").DeskView[], side?: string }} params
 * @returns {MenuEntry[]}
 */
export const getLensMenu = ({ lens, views, side = SIDE.sections }) => {
  /** @type {MenuEntry[]} */
  const items = [
    { kind: "head", key: "layout", label: MENU_COPY.layout },
    item({ key: "sections", label: MENU_COPY.sections, icon: "sections", isChecked: !isMerged(side), action: { kind: "setSide", side: SIDE.sections } }),
    item({ key: "merged", label: MENU_COPY.merged, icon: "tree", isChecked: isMerged(side), action: { kind: "setSide", side: SIDE.merged } }),
  ];
  if (isMerged(side)) return items;
  items.push(
    rule("r0"),
    { kind: "head", key: "show", label: MENU_COPY.showAgents },
    item({ key: "spaces", label: MENU_COPY.bySpace, icon: "space", kbd: "⌥1", isChecked: lens === LENS.spaces, action: { kind: "setLens", lens: LENS.spaces } }),
    item({ key: "status", label: MENU_COPY.byStatus, icon: "inbox", kbd: "⌥2", isChecked: lens === LENS.status, action: { kind: "setLens", lens: LENS.status } }),
    item({ key: "lead", label: MENU_COPY.byLeader, icon: "crown", kbd: "⌥3", isChecked: lens === LENS.lead, action: { kind: "setLens", lens: LENS.lead } }),
  );
  const firstViewKey = BUILT_IN_LENSES.length + 1;
  views.forEach((v, i) => items.push(item({
    key: `view-${v.id}`, label: `${getViewName(v)}${v.temp ? VIEW_COPY.quickView : ""}`, icon: "views", kbd: i + firstViewKey <= 9 ? `⌥${i + firstViewKey}` : null,
    isChecked: lens === v.id, action: { kind: "setLens", lens: v.id },
    // A pen on the right opens the view's editor without picking the view (gh44-agents' view menu).
    trail: { icon: "pencil", label: MENU_COPY.editViewTip, action: { kind: "editView", viewId: v.id } },
  })));
  items.push(
    rule("r2"),
    item({ key: "newView", label: MENU_COPY.newView, icon: "plus", action: { kind: "editView", viewId: null } }),
    item({ key: "fromFilter", label: MENU_COPY.newViewFromFilter, icon: "filter", action: { kind: "filterView" } }),
  );
  return items;
};

/**
 * Move on the selection bar (desk.js selAction move): one item per section of the view.
 * @param {{ view: import("./views.js").DeskView, roots: string[] }} params
 * @returns {MenuEntry[]}
 */
export const getSelMoveMenu = ({ view, roots }) => [
  { kind: "head", key: "h", label: MENU_COPY.moveTeamsTo({ n: roots.length, view: getViewName(view) }) },
  ...getSectionOrder(view).map(({ section: s }) => item({
    key: `move-${s.id}`, label: s.name || VIEW_COPY.untitled, icon: "move", action: { kind: "moveTeams", viewId: view.id, sectionId: s.id, ids: roots },
  })),
];

/**
 * Add a rule… on a section (desk.js rulePicker with onName): step one names the field, step two
 * its value; Name contains… opens the editor with a new name rule on the section.
 * @param {{ viewId: string, sectionId: string, sectionName: string, field: string | null, world: any }} params
 * @returns {MenuEntry[]}
 */
export const getSectionRuleMenu = ({ viewId, sectionId, sectionName, field, world }) => {
  const target = `${viewId}/${sectionId}`;
  if (!field) {
    const fields = /** @type {MenuEntry[]} */ (getRuleFieldItems({ head: VIEW_COPY.fillHead(sectionName) }))
      .map((e) => (e.kind === "item" ? { ...e, action: { kind: "ruleField", field: e.action.field, menuKey: `secrule:${target}/${e.action.field}` } } : e));
    return [...fields, item({ key: "name", label: VIEW_COPY.nameContainsItem, icon: "search", action: { kind: "editView", viewId, nameRuleFor: sectionId } })];
  }
  return /** @type {MenuEntry[]} */ (getRuleValueItems({ field, world }))
    .map((e) => (e.kind === "item" ? { ...e, action: { kind: "addSectionRule", viewId, sectionId, rule: e.action.rule } } : e));
};

// "agent:t41" → { kind: "agent", value: "t41" }. The sidebar's menu keys (model/sidebar.js).
/** @param {string} menuKey */
export const parseMenuKey = (menuKey) => {
  const raw = String(menuKey ?? "");
  const cut = raw.indexOf(":");
  return cut < 0 ? { kind: raw, value: "" } : { kind: raw.slice(0, cut), value: raw.slice(cut + 1) };
};

/**
 * Every agent a Close takes (desk.js closeAgents): each one and, for a lead, its team; and the
 * closes that show in Recently closed (a team counts once, under its top agent).
 * @param {{ members: MenuMember[], ids: string[] }} params
 * @returns {{ gone: string[], tops: string[] }}
 */
export const getCloseSet = ({ members, ids }) => {
  /** @type {string[]} */
  const gone = [];
  for (const id of ids) {
    if (!members.some((m) => m.id === id)) continue;
    for (const k of getTeamIds({ members, id })) if (!gone.includes(k)) gone.push(k);
  }
  const lead = new Map(members.map((m) => [m.id, m.lead]));
  const tops = gone.filter((id) => !gone.includes(lead.get(id) ?? ""));
  return { gone, tops };
};

// The order to end a close's terminals in: children before their leads, so hc never ends a lead
// with agents still under it (getTeamToStop order).
/** @param {{ members: MenuMember[], gone: string[] }} params */
export const getCloseOrder = ({ members, gone }) => {
  const depth = (/** @type {string} */ id) => {
    let d = 0;
    const byId = new Map(members.map((m) => [m.id, m]));
    for (let at = byId.get(id)?.lead ?? null; at && d < members.length; at = byId.get(at)?.lead ?? null) d += 1;
    return d;
  };
  return gone.map((id, i) => ({ id, i, d: depth(id) })).sort((a, b) => b.d - a.d || a.i - b.i).map((x) => x.id);
};

// Round 8 item 6: the question before a Close ends agents, worded as gh44-omnia asks (gh44-omnia-tabs
// cmd-w, gh44-agents Close all): who stops, with their state, and how many sub agents go with them.
// Null when none of ids is live. terminals: the plain terminals that close with them (a selection).
/** @param {{ members: MenuMember[], ids: string[], terminals?: { name: string }[] }} params @returns {{ title: string, detail: string } | null} */
export const getCloseAsk = ({ members, ids, terminals = [] }) => {
  const { gone, tops } = getCloseSet({ members, ids });
  if (gone.length === 0 && terminals.length === 0) return null;
  const byId = new Map(members.map((m) => [m.id, m]));
  const who = tops.map((id) => byId.get(id))
    .map((m) => `${m?.label ?? m?.name ?? ""} (${STATE_WORDS[/** @type {keyof typeof STATE_WORDS} */ (m?.state)] ?? m?.state ?? ""})`);
  const names = [...who, ...terminals.map((t) => t.name)].join(", ");
  const subs = gone.length - tops.length;
  const team = subs === 0 ? "" : ` ${MENU_COPY.alsoEnds(subs)}`;
  const isOneAgent = tops.length === 1 && terminals.length === 0;
  return { title: isOneAgent ? "Close this agent?" : `Close ${getCountText({ agents: gone.length, terminals: terminals.length })}?`, detail: `${names} will stop.${team}` };
};

// The close dialog's buttons (parts/closeAsk.js).
export const CLOSE_ASK_COPY = { cancel: "Cancel", close: "Close" };

// The question before Close space: its agents with their state, the sub agents and terminals that go too.
/** @param {{ name: string, space: string, members: (MenuMember & { space: string | null })[], terminals: { name: string }[] }} params */
export const getSpaceCloseAsk = ({ name, space, members, terminals }) => {
  const ask = getCloseAsk({ members, ids: members.filter((m) => m.space === space).map((m) => m.id), terminals });
  return { title: `Close ${name}?`, detail: ask?.detail ?? "Nothing is running in it." };
};

// Round 7 item 2: what Close space ends besides the space's panes, in close order: every agent of
// the space with its whole team (a paneless sub agent, or one paned in another space, outlives
// space.close otherwise).
/** @param {{ members: (MenuMember & { space: string | null })[], space: string }} params */
export const getSpaceCloseOrder = ({ members, space }) => {
  const { gone } = getCloseSet({ members, ids: members.filter((m) => m.space === space).map((m) => m.id) });
  return getCloseOrder({ members, gone });
};

// ── Drawing sizes (desk.css .menu) ──

// .menu: padding s2, min-width 228, max-width 320; rows 28 (--row-h); <hr> 1px with s2 above and
// below; .lbl xs text with s3 above and s2 below; a 1px border around the panel.
export const MENU_SIZE = { pad: 4, minW: 228, maxW: 320, rowH: 28, ruleH: 9, headH: 25, border: 1 };
// A row: s4 padding each side, a 14px icon, s4 gaps; kbd gets s5 in front of it; a trail button is 20px after a gap.
const ROW_W = { pad: 8, icon: 14, gap: 8, kbdPad: 12, trail: 20 };
// Average advance of sm (12px) sans text, and of xs (11px) mono kbd text, in px per character.
const CHAR_W = { label: 6.6, kbd: 6.7 };

/** @param {MenuEntry} entry */
const entryHeight = (entry) => {
  switch (entry.kind) {
    case "item":
      return MENU_SIZE.rowH;
    case "rule":
      return MENU_SIZE.ruleH;
    case "head":
      return MENU_SIZE.headH;
    default:
      throw new Error(`unknown menu entry ${JSON.stringify(entry)}`);
  }
};

// The overlay box a menu needs: its rows' height and its longest row's width, held to the comp's
// min and max width.
/** @param {{ items: MenuEntry[] }} params @returns {{ width: number, height: number }} */
export const getMenuSize = ({ items }) => {
  const frame = 2 * (MENU_SIZE.pad + MENU_SIZE.border);
  const height = items.reduce((sum, e) => sum + entryHeight(e), 0) + frame;
  const widest = items.reduce((w, e) => {
    if (e.kind === "rule") return w;
    if (e.kind === "head") return Math.max(w, 2 * ROW_W.pad + e.label.length * CHAR_W.label);
    const kbdW = e.kbd ? ROW_W.kbdPad + e.kbd.length * CHAR_W.kbd : 0;
    const trailW = e.trail ? ROW_W.gap + ROW_W.trail : 0;
    return Math.max(w, 2 * ROW_W.pad + ROW_W.icon + ROW_W.gap + e.label.length * CHAR_W.label + kbdW + trailW);
  }, 0);
  const width = Math.min(MENU_SIZE.maxW, Math.max(MENU_SIZE.minW, Math.ceil(widest + frame)));
  return { width, height };
};

// Where the menu opens: under a box, 4px below, left edges lined up (desk.js showMenu; the
// keyboard's row for ⇧F10) or, with isEnd, right edges (the sidebar's funnel and view control, so
// their menus stay in the sidebar), or at the pointer for a right-click.
const MENU_GAP = 4;
/** @typedef {{ x: number, y: number } | { right: number, y: number }} MenuSpot */
/** @param {{ box: { left: number, top: number, width: number, height: number } | null, pointer: { x: number, y: number } | null, isEnd?: boolean }} params @returns {MenuSpot | null} */
export const getMenuSpot = ({ box, pointer, isEnd = false }) => {
  if (box && isEnd) return { right: Math.round(box.left + box.width), y: Math.round(box.top + box.height + MENU_GAP) };
  if (box) return { x: Math.max(0, Math.round(box.left)), y: Math.round(box.top + box.height + MENU_GAP) };
  if (pointer) return { x: Math.round(pointer.x), y: Math.round(pointer.y) };
  return null;
};

// A spot from an overlay's props or a queued action, or null.
/** @param {any} spot @returns {MenuSpot | null} */
export const readMenuSpot = (spot) => {
  if (typeof spot?.y !== "number") return null;
  if (typeof spot.right === "number") return { right: spot.right, y: spot.y };
  return typeof spot.x === "number" ? { x: spot.x, y: spot.y } : null;
};

// The window point of a menu `width` window px wide.
/** @param {{ spot: MenuSpot, width: number }} params @returns {{ x: number, y: number }} */
export const getMenuPoint = ({ spot, width }) => ("right" in spot ? { x: Math.max(0, Math.round(spot.right - width)), y: spot.y } : spot);

// The Show menu of the sidebar's head (io/shared.js menuKey).
/** @param {string | null} menuKey */
export const isViewMenu = (menuKey) => Boolean(menuKey?.startsWith("lens:"));

// ── Keyboard (desk.js: ↑↓ wrap over enabled items, Home and End jump) ──

/** @param {MenuEntry[]} items @returns {number[]} */
const enabledIndexes = (items) => items.flatMap((e, i) => (e.kind === "item" && !e.isDisabled ? [i] : []));

// The item that has the keyboard when the menu opens: the checked one, else the first enabled one.
/** @param {{ items: MenuEntry[] }} params */
export const getFirstIndex = ({ items }) => {
  const checked = items.findIndex((e) => e.kind === "item" && e.isChecked === true && !e.isDisabled);
  if (checked >= 0) return checked;
  return enabledIndexes(items)[0] ?? -1;
};

/**
 * The next item for a key: "down" and "up" wrap, "home" and "end" jump. Disabled items, rules and
 * heads are skipped.
 * @param {{ items: MenuEntry[], index: number, step: "down" | "up" | "home" | "end" }} params
 */
export const stepMenu = ({ items, index, step }) => {
  const enabled = enabledIndexes(items);
  if (enabled.length === 0) return -1;
  const at = enabled.indexOf(index);
  switch (step) {
    case "home":
      return enabled[0];
    case "end":
      return enabled[enabled.length - 1];
    case "down":
      return enabled[at < 0 ? 0 : (at + 1) % enabled.length];
    case "up":
      return enabled[at < 0 ? enabled.length - 1 : (at - 1 + enabled.length) % enabled.length];
    default:
      throw new Error(`unknown menu step ${step}`);
  }
};

// ── Rename (desk.js finishRename) ──

/**
 * What a finished rename does: keep (↵, blur) with a new non-empty name renames; anything else
 * leaves the name.
 * @param {{ prev: string, text: string, isKeep: boolean }} params
 * @returns {{ status: "renamed", name: string } | { status: "unchanged" }}
 */
export const getRenameOutcome = ({ prev, text, isKeep }) => {
  const name = String(text ?? "").trim();
  if (!isKeep || !name || name === prev) return { status: "unchanged" };
  return { status: "renamed", name };
};

// A pane's title after a rename: a numbered child keeps "<n> · " (the lead brief's pane titles).
/** @param {{ n: number | null, name: string }} params */
export const getPaneTitle = ({ n, name }) => (n ? `${n} · ${name}` : name);

// ── Demo mode (omnia.desk.menuDemo): what the menus did to the comp's world ──

/**
 * A demo close: the closed top agent (one Recently closed row) and every agent it took along.
 * team: who closed with it (each name and lead), so Recently closed nests them as the live list does.
 * @typedef {{ id: string, name: string, space: string | null, at: number, ids: string[], team?: { id: string, name: string, lead: string | null }[] }} DemoClose
 * @typedef {{ names: Record<string, string>, pinned: Record<string, boolean>, stopped: string[], closed: DemoClose[] }} MenuDemo
 */

/** @param {unknown} value @returns {MenuDemo} */
export const readMenuDemo = (value) => {
  const v = /** @type {Partial<MenuDemo>} */ (value && typeof value === "object" ? value : {});
  return {
    names: v.names && typeof v.names === "object" ? v.names : {},
    pinned: v.pinned && typeof v.pinned === "object" ? v.pinned : {},
    stopped: Array.isArray(v.stopped) ? v.stopped : [],
    closed: Array.isArray(v.closed) ? v.closed.filter((c) => c && typeof c.id === "string" && Array.isArray(c.ids)) : [],
  };
};

/** @param {MenuDemo} m */
const closedIds = (m) => new Set(m.closed.flatMap((c) => c.ids));

const NAME_LABEL = "omnia.name";
const STOPPED_MSG = "Stopped by you";

/**
 * The demo world with the menus' changes: renamed agents carry omnia.name, pins show, a stopped
 * agent is idle with "Stopped by you", closed agents are gone (desk.js finishRename, togglePin,
 * stopAgent, closeAgents).
 * @param {{ input: import("./world.js").LiveInput, menu: unknown }} params
 * @returns {import("./world.js").LiveInput}
 */
export const withDemoMenu = ({ input, menu }) => {
  const m = readMenuDemo(menu);
  const closed = closedIds(m);
  const terminals = input.terminals.filter((t) => !closed.has(t.address)).map((t) => {
    const name = m.names[t.address];
    const isStopped = m.stopped.includes(t.address);
    if (!name && !isStopped) return t;
    return {
      ...t,
      ...(name ? { labels: { ...(t.labels ?? {}), [NAME_LABEL]: name } } : {}),
      ...(isStopped ? { status: "idle", report: { ...(t.report ?? {}), state: "idle", kind: null, msg: STOPPED_MSG } } : {}),
    };
  });
  const agents = input.agents.filter((a) => !closed.has(a.address))
    .map((a) => (a.address in m.pinned ? { ...a, pinned: Boolean(m.pinned[a.address]) } : a));
  return { ...input, terminals, agents };
};

/** @param {{ close: DemoClose, team: any[], id: string, nest: number }} params @returns {import("./sidebar.js").ClosedRow[]} */
const getDemoClosedUnder = ({ close, team, id, nest }) => team.filter((t) => t.lead === id && t.id !== close.id)
  .flatMap((t) => [{ id: t.id, name: t.name, space: close.space, ago: "now", top: close.id, nest, isLead: team.some((x) => x.lead === t.id) },
    ...getDemoClosedUnder({ close, team, id: t.id, nest: nest + 1 })]);

// Demo Recently closed: the menus' closes first, newest first, then the comp's rows.
/** @param {{ menu: unknown, rows: import("./sidebar.js").ClosedRow[] }} params @returns {import("./sidebar.js").ClosedRow[]} */
export const withDemoClosed = ({ menu, rows }) => {
  const m = readMenuDemo(menu);
  const own = [...m.closed].sort((a, b) => b.at - a.at).flatMap((c) => {
    const team = Array.isArray(c.team) ? c.team : [];
    return [{ id: c.id, name: c.name, space: c.space, ago: "now", count: c.ids.length, top: c.id, nest: 0, isLead: c.ids.length > 1 }, ...getDemoClosedUnder({ close: c, team, id: c.id, nest: 1 })];
  });
  const ownIds = new Set(own.map((r) => r.id));
  return [...own, ...rows.filter((r) => !ownIds.has(r.id))];
};

// A demo close as the menus record it, and a reopen that takes it back.
/** @param {{ menu: unknown, close: DemoClose }} params @returns {MenuDemo} */
export const addDemoClose = ({ menu, close }) => {
  const m = readMenuDemo(menu);
  return { ...m, closed: [...m.closed.filter((c) => c.id !== close.id), close] };
};

/** @param {{ menu: unknown, id: string }} params @returns {MenuDemo} */
export const dropDemoClose = ({ menu, id }) => {
  const m = readMenuDemo(menu);
  return { ...m, closed: m.closed.filter((c) => c.id !== id) };
};
