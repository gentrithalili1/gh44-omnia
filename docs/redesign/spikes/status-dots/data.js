// Synthetic world in the shapes model/sidebar.js reads. No real names or tickets.
const MIN = 60_000;
export const NOW = 1_700_000_000_000;

const space = (id, name, branch, hue, index, machine = "local") => ({ id, name, branch, hue, index, machine });
const agent = ({ id, name, space, lead = null, root = lead ?? id, n = null, state = "idle", mins = 0, reason = null, msg = null, isPinned = false, section = null }) => ({
  id, name, n, label: n ? `${n} · ${name}` : name, lead, root, isLeadRole: false, space, branch: null, pane: null, isPinned,
  state, reason, msg, since: NOW - mins * MIN, labels: section ? { "omnia.section.release": section } : {},
});

export const VIEW = {
  id: "release", name: "Release week", rest: "show",
  sections: [
    { id: "ship", name: "Ship", color: "seafoam", parentId: null },
    { id: "review", name: "Reviews", color: "sky", parentId: "ship" },
    { id: "fixes", name: "Fixes", color: "rose", parentId: null, rules: [{ field: "space", op: "is", value: "billing" }] },
  ],
};

export const WORLD = {
  now: NOW,
  spaces: [
    space("store", "storefront", "main", "seafoam", 0),
    space("cart", "cart-steps", "cart-steps", "clay", 1),
    space("billing", "billing-api", "main", "rose", 2),
    space("docs", "design-docs", "main", "sage", 3),
    space("infra", "build-cache", "main", "ochre", 4, "build-box"),
  ],
  members: [
    agent({ id: "a5", name: "Fix footer links", space: "store", state: "idle", mins: 38 }),
    agent({ id: "a1", name: "Checkout redesign", space: "cart", state: "working", mins: 14, section: "ship" }),
    agent({ id: "a2", n: 1, name: "cart-summary", space: "cart", lead: "a1", state: "done", mins: 60 }),
    agent({ id: "a3", n: 2, name: "payment-form", space: "cart", lead: "a1", state: "needs", mins: 6, reason: "Permission", msg: "Bash · pnpm test payment" }),
    agent({ id: "a4", n: 3, name: "address-step", space: "cart", lead: "a1", state: "working", mins: 4 }),
    agent({ id: "b1", name: "Invoice export", space: "billing", state: "working", mins: 22 }),
    agent({ id: "b2", n: 1, name: "csv-writer", space: "billing", lead: "b1", state: "working", mins: 9 }),
    agent({ id: "b3", n: 2, name: "totals-check", space: "billing", lead: "b1", state: "blocked", mins: 11 }),
    agent({ id: "c2", name: "Review color tokens", space: "docs", state: "done", mins: 18, isPinned: true, section: "review" }),
    agent({ id: "d1", name: "Warm the cache", space: "infra", state: "working", mins: 3 }),
  ],
};

export const UNSEEN = new Set(["a2", "c2"]);

export const EXTRAS = {
  terminals: [
    { id: "s1", name: "dev-server", cmd: "pnpm dev", space: "store", machine: null },
    { id: "s2", name: "worker-logs", cmd: "tail -f worker.log", space: "billing", machine: null },
  ],
  ports: { s1: [5173] },
  git: {
    store: { repo: "store", isLinked: false, behind: 3 },
    cart: { repo: "store", isLinked: true },
    billing: { repo: "billing", isLinked: false },
    docs: { repo: "docs", isLinked: false },
    infra: { repo: "infra", isLinked: false },
  },
  closed: [
    { id: "x1", name: "Search filters", space: "store", ago: "2h", count: 2, top: "x1", nest: 0, isLead: true },
    { id: "x2", name: "1 · facet-list", space: "store", ago: "2h", top: "x1", nest: 1 },
    { id: "x3", name: "Rename tax fields", space: "billing", ago: "1d", top: "x3", nest: 0 },
  ],
};

// Which program each agent runs (Herdr: agents()[].program.icon); the rest run Claude Code.
export const PROGRAMS = { a4: "codex", b1: "codex", b2: "codex", d1: "codex", x3: "codex" };
