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

// Typed empties, so the made-up objects match the real shapes.
/** @type {string | null} */
const NO_TEXT = null;
/** @type {number | null} */
const NO_TIME = null;
/** @type {null} */
const NO_VALUE = null;

// Spaces top to bottom. A worktree space names its checkout's space in `parent`.
/** @type {{ id: string, name: string, folder: string, branch: string, machine: string | null, parent: string | null, behind?: number }[]} */
const SPACES = [
  { id: "demo-sp-storefront", name: "storefront", folder: STOREFRONT, branch: "main", machine: null, parent: null, behind: 3 },
  { id: "demo-sp-412", name: "web-412-keep-promo-code", folder: `${WORKTREES}/web-412-keep-promo-code`, branch: "web-412-keep-promo-code", machine: null, parent: "demo-sp-storefront" },
  { id: "demo-sp-398", name: "web-398-cart-skeleton", folder: `${WORKTREES}/web-398-cart-skeleton`, branch: "web-398-cart-skeleton", machine: null, parent: "demo-sp-storefront" },
  { id: "demo-sp-design", name: "design-system", folder: `${ROOT}/design-system`, branch: "main", machine: null, parent: null, behind: 1 },
  { id: "demo-sp-api", name: "api", folder: `/srv/orbit-labs/api`, branch: "main", machine: DEMO_MACHINE, parent: null },
];

// Each pane: its tab (named), the program, and for an agent its status, title and how long ago it changed.
// lead: the agent leads a team; parent: its lead (an omnia-child pane in the lead's tab).
/**
 * @type {{ id: string, space: string, tab: string, tabName: string, program: string, status?: DemoStatus,
 *   title: string, ago?: number, isLead?: boolean, parent?: string, name?: string, port?: number, cwd?: string, section?: string }[]}
 */
const PANES = [
  { id: "demo-t11", space: "demo-sp-storefront", tab: "demo-tab-lead", tabName: "WEB-427 order history", program: "claude", status: "working", title: "WEB-427 order history filters", ago: 2, isLead: true, section: "s-account" },
  { id: "demo-t12", space: "demo-sp-storefront", tab: "demo-tab-lead", tabName: "WEB-427 order history", program: "claude", status: "working", title: "Filter chips and date range", ago: 1, parent: "demo-t11" },
  { id: "demo-t13", space: "demo-sp-storefront", tab: "demo-tab-lead", tabName: "WEB-427 order history", program: "claude", status: "done", title: "Orders query by status", ago: 6, parent: "demo-t11" },
  { id: "demo-t14", space: "demo-sp-storefront", tab: "demo-tab-1291", tabName: "#1291 code-review", program: "claude", status: "blocked", title: "#1291 code-review", ago: 4, section: "s-reviews" },
  { id: "demo-t15", space: "demo-sp-storefront", tab: "demo-tab-dev", tabName: "dev", program: "pnpm", title: "pnpm dev", port: 5173 },
  { id: "demo-t16", space: "demo-sp-storefront", tab: "demo-tab-shell", tabName: "2", program: "shell", title: "mara@orbit:~/storefront" },
  { id: "demo-t21", space: "demo-sp-412", tab: "demo-tab-412", tabName: "WEB-412 implement", program: "claude", status: "working", title: "WEB-412 implement", ago: 12, section: "s-checkout" },
  { id: "demo-t31", space: "demo-sp-398", tab: "demo-tab-398", tabName: "WEB-398 address-review", program: "claude", status: "done", title: "WEB-398 address-review", ago: 3, section: "s-reviews" },
  { id: "demo-t41", space: "demo-sp-design", tab: "demo-tab-storybook", tabName: "storybook", program: "node", title: "storybook dev -p 6006", port: 6006 },
  { id: "demo-t42", space: "demo-sp-design", tab: "demo-tab-tokens", tabName: "Token docs", program: "claude", status: "idle", title: "Document the color tokens", ago: 40, section: "s-platform" },
  { id: "demo-t51", space: "demo-sp-api", tab: "demo-tab-api", tabName: "api", program: "node", title: "node --watch server.ts", port: 8080 },
  { id: "demo-t52", space: "demo-sp-api", tab: "demo-tab-db", tabName: "db", program: "docker", title: "docker compose up", port: 5432 },
  { id: "demo-t53", space: "demo-sp-api", tab: "demo-tab-431", tabName: "WEB-431 plan", program: "claude", status: "working", title: "WEB-431 plan", ago: 7, section: "s-checkout" },
];

// The demo's custom view: sections (nested, colored) that agents are sorted into by hand.
export const DEMO_VIEW_ID = "demo-view";
const DEMO_VIEW = {
  id: DEMO_VIEW_ID, name: "Sprint 42",
  sections: [
    { id: "s-checkout", name: "Checkout v2", color: "ansi4", parentId: null },
    { id: "s-reviews", name: "Reviews", color: "ansi2", parentId: "s-checkout" },
    { id: "s-account", name: "Account", color: "ansi5", parentId: null },
    { id: "s-platform", name: "Platform", color: "ansi6", parentId: null },
  ],
};

// Claude agents closed today, for Recently closed: a lead with its agent, and two on their own.
// Each: hc's address, its name, minutes ago, its space and tab, and its lead.
const CLOSED = [
  { id: "demo-c1", name: "WEB-405 free shipping bar", ago: 18, space: "demo-sp-storefront", parent: null, isLead: false },
  { id: "demo-c2", name: "WEB-401 gift card balance", ago: 95, space: "demo-sp-storefront", parent: null, isLead: true },
  { id: "demo-c3", name: "Balance API client", ago: 96, space: "demo-sp-storefront", parent: "demo-c2", isLead: false },
  { id: "demo-c4", name: "Fix the flaky checkout e2e", ago: 260, space: "demo-sp-design", parent: null, isLead: false },
];

// Shown space and focused pane.
const ACTIVE_SPACE = "demo-sp-storefront";
const FOCUSED_PANE = "demo-t11";

/** @type {Record<DemoStatus, number>} */
const URGENCY = { blocked: 4, done: 3, working: 2, idle: 1 };
/** @param {(DemoStatus | undefined)[]} statuses @returns {DemoStatus | null} */
const getLoudest = (statuses) => statuses.reduce((loudest, s) => (s && (!loudest || URGENCY[s] > URGENCY[loudest]) ? s : loudest), /** @type {DemoStatus | null} */ (null));

// A pane id as Herdr writes one: a remote machine's carry its name.
/** @param {{ id: string, machine: string | null }} params */
const toAddress = ({ id, machine }) => (machine ? `${machine}/${id}` : id);
const paneId = (/** @type {string} */ id) => `${id}-pane`;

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
        status: getLoudest(own.map((p) => p.status)), panes: own.length, zoomed: false, settled: false, settled_at: NO_TIME,
        changed_at: NO_TIME, working_since: own.some((p) => p.status === "working") ? now - 15 * MINUTE_MS : null,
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
    pane_name: NO_TEXT, seq: agentPanes.length - i, pinned: false, focused: p.id === FOCUSED_PANE,
  }));

  const panes = PANES.map((p) => {
    const space = spaceOf.get(p.space);
    return {
      pane: paneId(p.id), terminal: addressOf(p.id), tab: p.tab, title: p.title, name: NO_TEXT, cwd: space?.folder ?? null,
      branch: space?.branch ?? null, status: p.status ?? null, app: p.status ? "claude-code" : null, program: program(p.program),
      focused: p.id === FOCUSED_PANE, zoomed: false, movable: false, scroll: NO_VALUE, program_background: NO_TEXT,
    };
  });

  const terminals = PANES.map((p) => ({
    address: addressOf(p.id), name: p.title, state: "live", status: p.status ?? null, report: NO_VALUE, program: program(p.program),
    parent: p.parent ? addressOf(p.parent) : null,
    labels: { ...(p.isLead ? { "omnia.role": "lead" } : {}), ...(p.section ? { [`omnia.section.${DEMO_VIEW_ID}`]: p.section } : {}) },
    argv: [program(p.program).key], selection: NO_VALUE,
  }));

  return {
    spaces, agents, panes, terminals,
    machines: [{ name: null, layout: "ready" }, { name: DEMO_MACHINE, layout: "ready" }],
    // What `hc machine ls` would list.
    hcMachines: [{ name: DEMO_MACHINE, state: "connected", temporary: false }],
    // Each worktree space's checkout space, as gh44-spaces works it out from git.
    spaceParents: Object.fromEntries(SPACES.filter((s) => s.parent).map((s) => [s.id, s.parent])),
    // Each space's repo: a checkout and its worktrees share one.
    spaceRepos: Object.fromEntries(SPACES.map((s) => [s.id, `${s.parent ? spaceOf.get(s.parent)?.folder : s.folder}/.git`])),
    // New agent's repos folder listing (omnia-work --list-repos), its saved settings (hub/new-agent.json) and the skills it offers.
    repos: ["orbit-labs/api", "orbit-labs/design-system", "orbit-labs/docs", "orbit-labs/storefront", "playground/ui-experiments"],
    newAgentFile: {
      reposFolder: "~/code", recentRepos: ["orbit-labs/storefront", "orbit-labs/api", "orbit-labs/design-system"], pinnedRepos: ["orbit-labs/storefront"],
    },
    skills: [
      { name: "address-review", description: "Fix the open review comments on a PR and reply to each." },
      { name: "code-review", description: "Review a PR or branch for bugs and broken conventions." },
      { name: "create-pr", description: "Verify, commit, push and open a pull request." },
      { name: "debug", description: "Find the cause of a bug or slowdown, then fix it." },
      { name: "implement", description: "Build an approved plan slice by slice." },
      { name: "plan", description: "Turn a ticket into a plan of small slices." },
    ],
    views: [DEMO_VIEW],
    // Finished terminals as hc get describes them, for Recently closed.
    closedTerminals: CLOSED.map((c) => ({
      address: c.id, name: c.name, state: "finished", parent: c.parent, finished_ms: now - c.ago * MINUTE_MS,
      where: `${spaceOf.get(c.space)?.name ?? ""} / 1 · ${c.name}`,
      labels: {
        "revive.agent": "claude", "revive.session": `${c.id}-session`, "herdr.space": c.space, "herdr.tab": `${c.id}-tab`,
        "revive.cwd": spaceOf.get(c.space)?.folder ?? "", ...(c.isLead ? { "omnia.role": "lead" } : {}),
      },
    })),
    // Run script's packages for the shown space, nearest first, and their package manager.
    packages: [
      { dir: STOREFRONT, label: "@orbit/storefront", scripts: [
        { name: "dev", command: "vite --port 5173" }, { name: "test", command: "vitest" }, { name: "lint", command: "oxlint ." },
        { name: "typecheck", command: "tsc --noEmit" }, { name: "storybook", command: "storybook dev -p 6006" }, { name: "build", command: "vite build" },
      ] },
    ],
    manager: /** @type {const} */ ("pnpm"),
    // The TCP ports each terminal listens on.
    ports: Object.fromEntries(PANES.filter((p) => p.port).map((p) => [addressOf(p.id), [p.port]])),
  };
};

// What git says about a demo folder, as gh44-spaces' check() reads it: null for a folder outside the demo.
/** @param {{ cwd: string, on: string | null }} params */
export const getDemoGit = ({ cwd, on }) => {
  const space = SPACES.find((s) => s.folder === cwd && s.machine === (on ?? null));
  if (!space) return null;
  const main = space.parent ? SPACES.find((s) => s.id === space.parent) ?? space : space;
  const repo = `${main.folder}/.git`;
  return { name: main.name, branch: space.branch, ahead: 0, behind: space.behind ?? 0, repo: JSON.stringify([on ?? null, repo]), linked: Boolean(space.parent) };
};
