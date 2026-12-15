// Made-up spaces, agents and terminals for the sidebar's demo mode (README screenshots): the same
// fictional "Orbit" storefront team as gh44-omnia's demo.js, so the panel's rows and the sidebar's
// agents tell one story. Nothing here comes from hc or git. The master lives in gh44-agents;
// tools/sync-shared.mjs copies it into the other mods and tests/crew.test.js checks the copies match.
// Pure, so tests/ can load it without Herdr.

export const DEMO_STORE = "omnia.demo";
export const isDemoOn = (/** @type {unknown} */ value) => value === true;

const MINUTE_MS = 60_000;
const DEMO_MACHINE = "build-box";
const ROOT = "/demo/orbit-labs";
const STOREFRONT = `${ROOT}/storefront`;
const WORKTREES = `${STOREFRONT}/.worktrees`;

/** @typedef {"working" | "blocked" | "done" | "idle"} DemoStatus */
/** @typedef {{ key: string, name: string, icon: string | null, tint: boolean, tile: string | null, color: string | null, shell: boolean, agent: boolean }} DemoProgram */

// The programs the demo runs; the live list hands Herdr's own entry for a key when it has one.
export const DEMO_PROGRAM_KEYS = /** @type {const} */ (["claude", "pnpm", "node", "docker", "shell"]);
/** @type {Record<string, DemoProgram>} */
const FALLBACK_PROGRAMS = {
  claude: { key: "claude", name: "Claude Code", icon: "icons/claude.svg", tint: false, tile: null, color: null, shell: false, agent: true },
  pnpm: { key: "pnpm", name: "pnpm", icon: "icons/pnpm.svg", tint: false, tile: null, color: null, shell: false, agent: false },
  node: { key: "node", name: "node", icon: "icons/node.svg", tint: false, tile: null, color: null, shell: false, agent: false },
  docker: { key: "docker", name: "docker", icon: "icons/docker.svg", tint: false, tile: null, color: null, shell: false, agent: false },
  shell: { key: "shell", name: "zsh", icon: "icons/shell.svg", tint: true, tile: null, color: null, shell: true, agent: false },
};

// Spaces top to bottom. A worktree space names its checkout's space in `parent`.
const SPACES = [
  { id: "demo-sp-storefront", name: "storefront", folder: STOREFRONT, branch: "main", machine: null, parent: null },
  { id: "demo-sp-412", name: "web-412-keep-promo-code", folder: `${WORKTREES}/web-412-keep-promo-code`, branch: "web-412-keep-promo-code", machine: null, parent: "demo-sp-storefront" },
  { id: "demo-sp-398", name: "web-398-cart-skeleton", folder: `${WORKTREES}/web-398-cart-skeleton`, branch: "web-398-cart-skeleton", machine: null, parent: "demo-sp-storefront" },
  { id: "demo-sp-design", name: "design-system", folder: `${ROOT}/design-system`, branch: "main", machine: null, parent: null },
  { id: "demo-sp-api", name: "api", folder: `/srv/orbit-labs/api`, branch: "main", machine: DEMO_MACHINE, parent: null },
];

// Each pane: its tab (named), the program, and for an agent its status, title and how long ago it changed.
// lead: the agent leads a team; parent: its lead (an omnia-child pane in the lead's tab).
/**
 * @type {{ id: string, space: string, tab: string, tabName: string, program: string, status?: DemoStatus,
 *   title: string, ago?: number, isLead?: boolean, parent?: string, name?: string, port?: number, cwd?: string }[]}
 */
const PANES = [
  { id: "t11", space: "demo-sp-storefront", tab: "demo-tab-lead", tabName: "WEB-427 order history", program: "claude", status: "working", title: "WEB-427 order history filters", ago: 2, isLead: true },
  { id: "t12", space: "demo-sp-storefront", tab: "demo-tab-lead", tabName: "WEB-427 order history", program: "claude", status: "working", title: "Filter chips and date range", ago: 1, parent: "t11" },
  { id: "t13", space: "demo-sp-storefront", tab: "demo-tab-lead", tabName: "WEB-427 order history", program: "claude", status: "done", title: "Orders query by status", ago: 6, parent: "t11" },
  { id: "t14", space: "demo-sp-storefront", tab: "demo-tab-1291", tabName: "#1291 code-review", program: "claude", status: "blocked", title: "#1291 code-review", ago: 4 },
  { id: "t15", space: "demo-sp-storefront", tab: "demo-tab-dev", tabName: "dev", program: "pnpm", title: "pnpm dev", port: 5173 },
  { id: "t16", space: "demo-sp-storefront", tab: "demo-tab-shell", tabName: "2", program: "shell", title: "mara@orbit:~/storefront" },
  { id: "t21", space: "demo-sp-412", tab: "demo-tab-412", tabName: "WEB-412 implement", program: "claude", status: "working", title: "WEB-412 implement", ago: 12 },
  { id: "t31", space: "demo-sp-398", tab: "demo-tab-398", tabName: "WEB-398 address-review", program: "claude", status: "done", title: "WEB-398 address-review", ago: 3 },
  { id: "t41", space: "demo-sp-design", tab: "demo-tab-storybook", tabName: "storybook", program: "node", title: "storybook dev -p 6006", port: 6006 },
  { id: "t42", space: "demo-sp-design", tab: "demo-tab-tokens", tabName: "Token docs", program: "claude", status: "idle", title: "Document the color tokens", ago: 40 },
  { id: "t51", space: "demo-sp-api", tab: "demo-tab-api", tabName: "api", program: "node", title: "node --watch server.ts", port: 8080 },
  { id: "t52", space: "demo-sp-api", tab: "demo-tab-db", tabName: "db", program: "docker", title: "docker compose up", port: 5432 },
  { id: "t53", space: "demo-sp-api", tab: "demo-tab-431", tabName: "WEB-431 plan", program: "claude", status: "working", title: "WEB-431 plan", ago: 7 },
];

// Shown space and focused pane.
const ACTIVE_SPACE = "demo-sp-storefront";
const FOCUSED_PANE = "t11";

/** @type {Record<DemoStatus, number>} */
const URGENCY = { blocked: 4, done: 3, working: 2, idle: 1 };
/** @param {(DemoStatus | undefined)[]} statuses @returns {DemoStatus | null} */
const getLoudest = (statuses) => statuses.reduce((loudest, s) => (s && (!loudest || URGENCY[s] > URGENCY[loudest]) ? s : loudest), /** @type {DemoStatus | null} */ (null));

// A pane id as Herdr writes one: a remote machine's carry its name.
/** @param {{ id: string, machine: string | null }} params */
const toAddress = ({ id, machine }) => (machine ? `${machine}/${id}` : id);
const paneId = (/** @type {string} */ id) => `demo-pane-${id}`;

/**
 * The whole demo world at `now`, in the shapes spaces(), agents(), terminals(), panes() and machines() return.
 * programOf: Herdr's own Program for a key, or null to use the fallback.
 * @param {{ now: number, programOf?: (key: string) => DemoProgram | null }} params
 */
export const getDemoWorld = ({ now, programOf = () => null }) => {
  /** @param {string} key */
  const program = (key) => programOf(key) ?? FALLBACK_PROGRAMS[key];
  const spaceOf = new Map(SPACES.map((s) => [s.id, s]));
  const machineOf = (/** @type {string} */ space) => spaceOf.get(space)?.machine ?? null;
  const addressOf = (/** @type {string} */ id) => toAddress({ id, machine: machineOf(PANES.find((p) => p.id === id)?.space ?? "") });

  const tabsOf = (/** @type {string} */ space) => {
    const ids = [...new Set(PANES.filter((p) => p.space === space).map((p) => p.tab))];
    return ids.map((id, i) => {
      const own = PANES.filter((p) => p.tab === id);
      return {
        id, index: i + 1, name: own[0].tabName, named: !/^\d+$/.test(own[0].tabName), active: i === 0,
        status: getLoudest(own.map((p) => p.status)), panes: own.length, zoomed: false, settled: false, settled_at: null,
        changed_at: null, working_since: own.some((p) => p.status === "working") ? now - 15 * MINUTE_MS : null,
      };
    });
  };

  const spaces = SPACES.map((s, i) => ({
    id: s.id, index: i + 1, name: s.name, named: false, folder: s.folder, machine: s.machine, branch: s.branch,
    active: s.id === ACTIVE_SPACE, status: getLoudest(PANES.filter((p) => p.space === s.id).map((p) => p.status)), tabs: tabsOf(s.id),
  }));

  const tabIndex = new Map(spaces.flatMap((s) => s.tabs.map((t) => [t.id, t.index])));
  const agentPanes = PANES.filter((p) => p.status);
  const agents = agentPanes.map((p, i) => ({
    address: addressOf(p.id), pane: paneId(p.id), space: p.space, space_name: spaceOf.get(p.space)?.name ?? "",
    tab: p.tab, tab_index: tabIndex.get(p.tab) ?? 1, tab_name: p.tabName, status: p.status,
    since: now - (p.ago ?? 0) * MINUTE_MS, app: "claude-code", program: program(p.program), title: p.title,
    pane_name: null, seq: agentPanes.length - i, pinned: false, focused: p.id === FOCUSED_PANE,
  }));

  const panes = PANES.map((p) => {
    const space = spaceOf.get(p.space);
    return {
      pane: paneId(p.id), terminal: addressOf(p.id), tab: p.tab, title: p.title, name: null, cwd: space?.folder ?? null,
      branch: space?.branch ?? null, status: p.status ?? null, app: p.status ? "claude-code" : null, program: program(p.program),
      focused: p.id === FOCUSED_PANE, zoomed: false, movable: false, scroll: null, program_background: null,
    };
  });

  const terminals = PANES.map((p) => ({
    address: addressOf(p.id), name: p.title, state: "live", status: p.status ?? null, report: null, program: program(p.program),
    parent: p.parent ? addressOf(p.parent) : null, labels: p.isLead ? { "omnia.role": "lead" } : {},
    argv: [program(p.program).key], selection: null,
  }));

  return {
    spaces, agents, panes, terminals,
    machines: [{ name: null, layout: "ready" }, { name: DEMO_MACHINE, layout: "ready" }],
    // Each worktree space's checkout space, as gh44-spaces works it out from git.
    spaceParents: Object.fromEntries(SPACES.filter((s) => s.parent).map((s) => [s.id, s.parent])),
    // Each space's repo: a checkout and its worktrees share one.
    spaceRepos: Object.fromEntries(SPACES.map((s) => [s.id, `${s.parent ? spaceOf.get(s.parent)?.folder : s.folder}/.git`])),
    // The TCP ports each terminal listens on.
    ports: Object.fromEntries(PANES.filter((p) => p.port).map((p) => [addressOf(p.id), [p.port]])),
  };
};
