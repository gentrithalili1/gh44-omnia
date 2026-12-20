// Pure, so tests/ can load it.
// The sidebar's menus (04 ★2, desk.js rowMenu, termMenu, groupMenu, showMenu): what each context
// offers, with the comp's labels, icons, kbd hints and disabled rules, plus the sizes and keyboard
// steps parts/menu.js draws them with and the agent sets Close and Mark all seen act on. Each item
// carries an action as JSON ({ kind, ... }): the menu overlay sends it back through the request
// queue (omnia.desk.rowActs) and io/rowActions.js runs it.
import { getTeam } from "./team.js";
import { isMerged } from "./sidebar.js";

// revive.session: the Claude session Reopen resumes, and Copy session id copies.
export const SESSION_LABEL = "revive.session";

/**
 * @typedef {{ kind: string } & Record<string, unknown>} MenuAction
 * @typedef {{ kind: "item", key: string, label: string, icon: string, kbd?: string | null, isChecked?: boolean | null,
 *   isDisabled?: boolean, isDanger?: boolean, pre?: import("./rules.js").MenuPre | null, action: MenuAction }} MenuItem
 * @typedef {{ kind: "rule", key: string }} MenuRule
 * @typedef {{ kind: "head", key: string, label: string }} MenuHead
 * @typedef {MenuItem | MenuRule | MenuHead} MenuEntry
 * @typedef {{ id: string, name: string, label: string, lead: string | null, state: string, isPinned: boolean,
 *   labels?: Record<string, string>, isLeadRole?: boolean, space?: string | null, root?: string }} MenuMember
 */

// Copy from comps/b/desk.js, verbatim.
export const MENU_COPY = {
  open: "Open",
  rename: "Rename",
  /** @param {string} name */
  newChild: (name) => `New child of ${name}…`,
  quickTeam: "Quick view of this team",
  quickSpace: "Quick view of this space",
  pin: "Pin",
  unpin: "Unpin",
  copySession: "Copy session id",
  stop: "Stop",
  close: "Close",
  closeTeam: "Close the team",
  /** @param {number} port */
  openPort: (port) => `Open localhost:${port}`,
  noPort: "No port",
  restart: "Restart",
  /** @param {number} n */
  closeDone: (n) => `Close done (${n})`,
  markSeen: "Mark all seen",
  /** @param {string} space */
  newWorkIn: (space) => `New work in ${space}…`,
};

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
  closed: ({ name, count }) => `Closed ${count > 1 ? `${count} agents` : name}. Reopen from Recently closed.`,
  /** @param {string} name */
  restarted: (name) => `Restarted ${name} (ctrl+c, then the same command).`,
  /** @param {string} name */
  termStopped: (name) => `Sent ctrl+c to ${name}.`,
  // Desk's own, where the comp does not fail.
  /** @param {{ what: string, name: string, reason: string }} params */
  failed: ({ what, name, reason }) => `Could not ${what} ${name}: ${reason}`,
  noSession: "This agent has no session id yet.",
};

// The keys the actions answer to (comp kbd hints).
const KBD = { rename: "F2", stop: "ctrl+c" };

// A Stop does nothing to an agent that is not working (desk.js: disabled when done or idle).
const STOPPED_STATES = ["done", "idle"];

/** @param {string} key */
const rule = (key) => /** @type {MenuRule} */ ({ kind: "rule", key });

/** @param {Omit<MenuItem, "kind">} item @returns {MenuItem} */
const item = (item) => ({ kind: "item", isDisabled: false, isDanger: false, kbd: null, isChecked: null, ...item });

// A member's children in the world (any depth) and whether it leads anyone.
/** @param {{ members: MenuMember[], id: string }} params */
export const getTeamIds = ({ members, id }) => getTeam({ members: /** @type {any} */ (members), root: id }).map((m) => m.id);

/** @param {{ members: MenuMember[], id: string }} params */
const countBelow = ({ members, id }) => getTeamIds({ members, id }).length - 1;

/**
 * The row menu of one agent (desk.js rowMenu). canQuickView: quick views exist (slice 2.10); they
 * live in the Sections layout only, as everything view-related does.
 * @param {{ member: MenuMember, members: MenuMember[], side: string, canQuickView?: boolean }} params
 * @returns {MenuEntry[]}
 */
export const getRowMenu = ({ member, members, side, canQuickView = false }) => {
  const n = countBelow({ members, id: member.id });
  const isTop = !member.lead;
  const isLeadRow = isTop && (n > 0 || Boolean(member.isLeadRole));
  const id = member.id;
  /** @type {MenuEntry[]} */
  const items = [
    item({ key: "open", label: MENU_COPY.open, icon: "terminal", action: { kind: "open", id } }),
    item({ key: "rename", label: MENU_COPY.rename, icon: "pencil", kbd: KBD.rename, action: { kind: "rename", id } }),
  ];
  if (isLeadRow) items.push(item({ key: "newChild", label: MENU_COPY.newChild(member.name), icon: "plus", action: { kind: "newChild", id } }));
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

/**
 * The menu of a plain terminal (desk.js termMenu). canOpen: shell tabs exist (slice 3.6).
 * @param {{ terminal: { id: string, name: string }, ports: number[], canOpen?: boolean }} params
 * @returns {MenuEntry[]}
 */
export const getTermMenu = ({ terminal, ports, canOpen = true }) => {
  const port = ports[0] ?? null;
  const id = terminal.id;
  return [
    item({ key: "open", label: MENU_COPY.open, icon: "terminal", isDisabled: !canOpen, action: { kind: "openTerm", id } }),
    item({ key: "openPort", label: port ? MENU_COPY.openPort(port) : MENU_COPY.noPort, icon: "external", isDisabled: !port, action: { kind: "openUrl", url: `http://localhost:${port}/` } }),
    rule("r1"),
    item({ key: "restart", label: MENU_COPY.restart, icon: "restore", action: { kind: "restartTerm", id } }),
    item({ key: "stop", label: MENU_COPY.stop, icon: "stop", kbd: KBD.stop, isDanger: true, action: { kind: "stopTerm", id } }),
  ];
};

/**
 * The agents a group menu acts on (desk.js groupMenu): a space's agents, or a status group's
 * (`unseen` for "Done, not seen"). Views' sections arrive in 2.8.
 * @param {{ menuKey: string, members: MenuMember[], unseen: ReadonlySet<string> | null }} params
 * @returns {MenuMember[]}
 */
export const getGroupMembers = ({ menuKey, members, unseen }) => {
  const { kind, value } = parseMenuKey(menuKey);
  switch (kind) {
    case "space":
      return members.filter((m) => m.space === value);
    case "status":
      return value === "unseen" ? members.filter((m) => unseen?.has(m.id)) : members.filter((m) => m.state === value);
    default:
      return [];
  }
};

/**
 * A group's menu (desk.js groupMenu): Close done (n), Mark all seen; a space adds its quick view
 * (Sections only) and New work in it.
 * @param {{ menuKey: string, members: MenuMember[], unseen: ReadonlySet<string> | null, side: string, spaceName?: string | null, canQuickView?: boolean }} params
 * @returns {MenuEntry[]}
 */
export const getGroupMenu = ({ menuKey, members, unseen, side, spaceName = null, canQuickView = false }) => {
  const { kind, value } = parseMenuKey(menuKey);
  const group = getGroupMembers({ menuKey, members, unseen });
  const done = group.filter((m) => m.state === "done").map((m) => m.id);
  const notSeen = group.filter((m) => unseen?.has(m.id)).map((m) => m.id);
  /** @type {MenuEntry[]} */
  const items = [
    item({ key: "closeDone", label: MENU_COPY.closeDone(done.length), icon: "x", isDisabled: done.length === 0, action: { kind: "close", ids: done } }),
    item({ key: "markSeen", label: MENU_COPY.markSeen, icon: "check", isDisabled: notSeen.length === 0, action: { kind: "markSeen", ids: group.map((m) => m.id) } }),
  ];
  if (kind === "space") {
    items.push(rule("r1"));
    if (canQuickView && !isMerged(side)) items.push(item({ key: "quickSpace", label: MENU_COPY.quickSpace, icon: "views", action: { kind: "quickView", scope: "space", id: value } }));
    items.push(item({ key: "newWork", label: MENU_COPY.newWorkIn(spaceName ?? value), icon: "plus", action: { kind: "newWork", space: value } }));
  }
  return items;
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

// ── Drawing sizes (desk.css .menu) ──

// .menu: padding s2, min-width 228, max-width 320; rows 28 (--row-h); <hr> 1px with s2 above and
// below; .lbl xs text with s3 above and s2 below; a 1px border around the panel.
export const MENU_SIZE = { pad: 4, minW: 228, maxW: 320, rowH: 28, ruleH: 9, headH: 25, border: 1 };
// A row: s4 padding each side, a 14px icon, s4 gaps; kbd gets s5 in front of it.
const ROW_W = { pad: 8, icon: 14, gap: 8, kbdPad: 12 };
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
    return Math.max(w, 2 * ROW_W.pad + ROW_W.icon + ROW_W.gap + e.label.length * CHAR_W.label + kbdW);
  }, 0);
  const width = Math.min(MENU_SIZE.maxW, Math.max(MENU_SIZE.minW, Math.ceil(widest + frame)));
  return { width, height };
};

// Where the menu opens: under its ⋯ button, left edges lined up, 4px below (desk.js showMenu), or
// at the pointer for a right-click. box: the ⋯ button's window box.
export const MENU_GAP = 4;
/** @param {{ box: { left: number, top: number, width: number, height: number } | null, pointer: { x: number, y: number } | null }} params */
export const getMenuSpot = ({ box, pointer }) => {
  if (box) return { x: Math.max(0, Math.round(box.left)), y: Math.round(box.top + box.height + MENU_GAP) };
  if (pointer) return { x: Math.round(pointer.x), y: Math.round(pointer.y) };
  return null;
};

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
 * @typedef {{ id: string, name: string, space: string | null, at: number, ids: string[] }} DemoClose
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

// Demo Recently closed: the menus' closes first, newest first, then the comp's rows.
/** @param {{ menu: unknown, rows: import("./sidebar.js").ClosedRow[] }} params @returns {import("./sidebar.js").ClosedRow[]} */
export const withDemoClosed = ({ menu, rows }) => {
  const m = readMenuDemo(menu);
  const own = [...m.closed].sort((a, b) => b.at - a.at).map((c) => ({ id: c.id, name: c.name, space: c.space, ago: "now" }));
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
