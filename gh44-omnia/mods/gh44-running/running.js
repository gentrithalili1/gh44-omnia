// What the Terminals list shows: every terminal that is not an agent, running a program in front of
// its shell (a dev server, docker, a watcher) or idle at its prompt, and the TCP ports each one
// listens on. Pure, so tests/ can load it without Herdr.

/** @typedef {{ key?: string, name?: string, icon?: string | null, tint?: boolean, shell?: boolean, agent?: boolean }} RunningProgram */
/** @typedef {{ pane: string, terminal: string | null, mod?: string, tab: string, title: string, name: string | null, cwd: string | null, status: string | null, program?: RunningProgram, focused?: boolean }} RunningPane */
/** @typedef {{ id: string, name: string, machine: string | null, tabs: { id: string, name: string }[] }} RunningSpace */
/**
 * @typedef {{ pane: string, terminal: string, tab: string, tabName: string, space: string, spaceName: string,
 *   machine: string | null, title: string, cwd: string | null, program: RunningProgram, isFocused: boolean, isRunning: boolean }} RunningRow
 */
/** @typedef {"all" | "running" | "idle" | "scripts"} TerminalFilter */

// The view menu beside "Terminals": which terminals show, or the project's scripts.
export const TERMINAL_FILTER_STORE = "terminals.filter";
/** @type {{ id: TerminalFilter, label: string }[]} */
export const TERMINAL_FILTERS = [
  { id: "all", label: "All" },
  { id: "running", label: "Running" },
  { id: "idle", label: "Idle" },
  { id: "scripts", label: "Scripts" },
];
/** @param {unknown} saved @returns {TerminalFilter} */
export const getTerminalFilter = (saved) => TERMINAL_FILTERS.find((f) => f.id === saved)?.id ?? "all";

// a mixed into b by w (0..1), for #rrggbb colours; anything else comes back as a. The agents list's
// (gh44-agents/rowNames.js): a mod can't import another's.
/** @param {`#${string}`} a @param {`#${string}`} b @param {number} w @returns {`#${string}`} */
export const mixHex = (a, b, w) => {
  const hex = /^#([0-9a-f]{6})/i;
  const [ma, mb] = [hex.exec(a ?? ""), hex.exec(b ?? "")];
  if (!ma || !mb) return a;
  const ch = (/** @type {RegExpExecArray} */ m, /** @type {number} */ i) => parseInt(m[1].slice(i, i + 2), 16);
  return `#${[0, 2, 4].map((i) => Math.round(ch(ma, i) * w + ch(mb, i) * (1 - w)).toString(16).padStart(2, "0")).join("")}`;
};

/** @param {unknown} v @returns {v is `#${string}`} */
const isHex = (v) => typeof v === "string" && /^#[0-9a-f]{6}/i.test(v);
// A space's colour from the saved space fills (space id -> #rrggbb), else fallback.
/** @param {{ saved: unknown, space: string, fallback: `#${string}` }} params @returns {`#${string}`} */
export const getSpaceFill = ({ saved, space, fallback }) => {
  const fill = saved && typeof saved === "object" ? Reflect.get(saved, space) : null;
  return isHex(fill) ? fill : fallback;
};

// The view menu's "By space": the rows under one header per space. Off unless saved on.
export const TERMINAL_BY_SPACE_STORE = "terminals.bySpace";
/** @param {unknown} saved */
export const isTerminalsBySpace = (saved) => saved === true;

/** @typedef {{ space: string, spaceName: string, rows: RunningRow[] }} TerminalSpaceGroup */
// The rows by space, in the order their spaces first come (getTerminalRows sorts them by space).
/** @param {{ rows: RunningRow[] }} params @returns {TerminalSpaceGroup[]} */
export const groupTerminalRowsBySpace = ({ rows }) => {
  /** @type {Map<string, TerminalSpaceGroup>} */
  const groups = new Map();
  for (const r of rows) {
    const group = groups.get(r.space) ?? { space: r.space, spaceName: r.spaceName, rows: [] };
    group.rows.push(r);
    groups.set(r.space, group);
  }
  return [...groups.values()];
};

// Drops a leading status glyph or spinner a program puts before its title ("⠋ pnpm dev").
const cleanTitle = (/** @type {string} */ s) => (s ?? "").replace(/^[^\p{L}\p{N}~/.[(]+/u, "").trim();

// The terminal's title when it says more than the program's own name or the terminal's id
// ("pnpm run dev", not "pnpm" or "t15x").
const getTellingTitle = (/** @type {RunningPane} */ p) => {
  const title = cleanTitle(p.title);
  // A shell's prompt title ("me@my-mac") names the user and host, not the terminal.
  const isPromptTitle = Boolean(p.program?.shell) && /^[^\s@]+@\S+/.test(title);
  return title && !isPromptTitle && title !== p.program?.name && title !== p.program?.key && title !== p.terminal ? title : "";
};

// An idle shell without a telling title goes by its folder's name ("frontend" for /r/frontend).
const getFolderName = (/** @type {RunningPane} */ p) => (p.program?.shell && p.cwd ? p.cwd.replace(/\/+$/, "").split("/").pop() ?? "" : "");

// Every terminal but agents and mod panes, in space, then tab, then pane order. A terminal runs
// while a program that is not its shell is in front; else it is idle.
/** @param {{ panes: RunningPane[], spaces: RunningSpace[] }} params @returns {RunningRow[]} */
export const getTerminalRows = ({ panes, spaces }) => {
  /** @type {Map<string, { space: RunningSpace, tabName: string }>} */
  const tabs = new Map();
  for (const space of spaces) for (const tab of space.tabs ?? []) tabs.set(tab.id, { space, tabName: tab.name });
  /** @type {RunningRow[]} */
  const rows = [];
  for (const p of panes) {
    const at = tabs.get(p.tab);
    if (!p.terminal || p.mod || !at || p.status || p.program?.agent) continue;
    rows.push({
      pane: p.pane, terminal: p.terminal, tab: p.tab, tabName: at.tabName,
      space: at.space.id, spaceName: at.space.name, machine: at.space.machine ?? null,
      title: p.name || getTellingTitle(p) || getFolderName(p) || at.tabName,
      cwd: p.cwd, program: p.program ?? {}, isFocused: Boolean(p.focused), isRunning: !p.program?.shell,
    });
  }
  const order = new Map(spaces.map((s, i) => [s.id, i]));
  return rows.sort((a, b) => (order.get(a.space) ?? 0) - (order.get(b.space) ?? 0));
};

// The rows a filter shows; Scripts shows no terminals.
/** @param {{ rows: RunningRow[], filter: TerminalFilter }} params @returns {RunningRow[]} */
export const filterTerminalRows = ({ rows, filter }) => {
  switch (filter) {
    case "all": return rows;
    case "running": return rows.filter((r) => r.isRunning);
    case "idle": return rows.filter((r) => !r.isRunning);
    case "scripts": return [];
    default: {
      /** @type {never} */
      const unknown = filter;
      throw new Error(`Unknown terminal filter: ${unknown}`);
    }
  }
};

// `ps -axo pid=,ppid=`: each process's parent.
/** @param {string} stdout @returns {Map<number, number>} */
export const parseParents = (stdout) => {
  const parents = new Map();
  for (const line of stdout.split("\n")) {
    const [pid, ppid] = line.trim().split(/\s+/).map(Number);
    if (pid && Number.isFinite(ppid)) parents.set(pid, ppid);
  }
  return parents;
};

// `lsof -nP -iTCP -sTCP:LISTEN -Fpn`: "p<pid>" starts a process, "n<host>:<port>" is one of its sockets.
/** @param {string} stdout @returns {Map<number, Set<number>>} */
export const parseListening = (stdout) => {
  const ports = new Map();
  let pid = 0;
  for (const line of stdout.split("\n")) {
    if (line.startsWith("p")) pid = Number(line.slice(1));
    else if (line.startsWith("n") && pid) {
      const port = Number(line.slice(line.lastIndexOf(":") + 1));
      if (!port) continue;
      if (!ports.has(pid)) ports.set(pid, new Set());
      ports.get(pid).add(port);
    }
  }
  return ports;
};

// A process's ancestors this many steps up are enough: a dev server sits a few levels under its shell.
const MAX_DEPTH = 32;

// Each terminal's listening ports: every listening process whose ancestors reach the terminal's
// own process (its shell), sorted.
/**
 * @param {{ roots: Record<string, number>, parents: Map<number, number>, listening: Map<number, Set<number>> }} params
 * @returns {Record<string, number[]>}
 */
export const getPortsByTerminal = ({ roots, parents, listening }) => {
  /** @type {Map<number, string>} */
  const terminalOf = new Map(Object.entries(roots).map(([terminal, pid]) => [pid, terminal]));
  /** @type {Record<string, Set<number>>} */
  const found = {};
  for (const [pid, ports] of listening) {
    let at = pid;
    for (let depth = 0; depth < MAX_DEPTH && at > 1; depth++) {
      const terminal = terminalOf.get(at);
      if (terminal) {
        found[terminal] ??= new Set();
        for (const port of ports) found[terminal].add(port);
        break;
      }
      at = parents.get(at) ?? 0;
    }
  }
  return Object.fromEntries(Object.entries(found).map(([terminal, ports]) => [terminal, [...ports].sort((a, b) => a - b)]));
};

// The port chips a row shows before folding the rest into "+n".
export const MAX_PORT_CHIPS = 3;
