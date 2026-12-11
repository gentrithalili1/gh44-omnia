// The Open worktree dialog's logic (Omnia's copy of Herdr's, plus remove): a repo's checkouts from
// git, the filter, the spaces open in a checkout, and what removing one asks first. Pure, so tests/
// can load it without Herdr.

/** @typedef {{ path: string, branch: string | null, head: string | null, isMain: boolean, isLocked: boolean, at: number }} Checkout */
/** @typedef {"dirty" | "unmerged"} RemoveRisk */
/** @typedef {{ status: "ask", risks: RemoveRisk[] } | { status: "remove", isForced: boolean }} RemoveStep */

const SECONDS_PER_MINUTE = 60;
const SECONDS_PER_HOUR = 3600;
const SECONDS_PER_DAY = 86400;
const DAYS_AS_DAYS = 60; // older shows in months
const DAYS_PER_MONTH = 30;

/** @param {{ lines: string[], prefix: string }} params */
const getField = ({ lines, prefix }) => lines.find((l) => l.startsWith(prefix))?.slice(prefix.length) ?? null;

// Every checkout of a repo from `git worktree list --porcelain` and `git for-each-ref
// --format=%(refname:short)%09%(committerdate:unix) refs/heads`: the main one first, then the most
// recently committed. Bare and prunable ones are left out, as Herdr does.
/** @param {{ listText: string, refsText: string }} params @returns {Checkout[]} */
export const parseCheckouts = ({ listText, refsText }) => {
  const when = new Map(refsText.split("\n").filter(Boolean).map((l) => l.split("\t")).map(([b, at]) => [b, Number(at) || 0]));
  /** @type {Checkout[]} */
  const out = [];
  for (const block of listText.trim().split(/\n\n+/)) {
    const lines = block.split("\n");
    const path = getField({ lines, prefix: "worktree " });
    if (!path || lines.some((l) => l === "bare" || l.startsWith("prunable"))) continue;
    const branch = getField({ lines, prefix: "branch " })?.replace(/^refs\/heads\//, "") ?? null;
    out.push({
      path, branch, head: getField({ lines, prefix: "HEAD " }), isMain: out.length === 0,
      isLocked: lines.some((l) => l === "locked" || l.startsWith("locked ")), at: branch ? (when.get(branch) ?? 0) : 0,
    });
  }
  return out.sort((a, b) => Number(b.isMain) - Number(a.isMain) || b.at - a.at);
};

// The checkouts whose branch or path holds the filter, case ignored.
/** @param {{ checkouts: Checkout[], filter: string }} params */
export const getShownCheckouts = ({ checkouts, filter }) => {
  const f = filter.trim().toLowerCase();
  return checkouts.filter((c) => !f || `${c.branch ?? ""} ${c.path}`.toLowerCase().includes(f));
};

// "3 checkouts", or "1/3 checkouts" while filtered.
/** @param {{ shown: number, total: number }} params */
export const getCheckoutCount = ({ shown, total }) => (shown === total ? `${total} checkouts` : `${shown}/${total} checkouts`);

// How long ago a unix time was: 5m ago, 3h ago, 12d ago, 4mo ago.
/** @param {{ at: number, now: number }} params now in ms */
export const formatAge = ({ at, now }) => {
  const d = now / 1000 - at;
  if (d < SECONDS_PER_HOUR) return `${Math.max(1, Math.round(d / SECONDS_PER_MINUTE))}m ago`;
  if (d < SECONDS_PER_DAY) return `${Math.round(d / SECONDS_PER_HOUR)}h ago`;
  if (d < SECONDS_PER_DAY * DAYS_AS_DAYS) return `${Math.round(d / SECONDS_PER_DAY)}d ago`;
  return `${Math.round(d / SECONDS_PER_DAY / DAYS_PER_MONTH)}mo ago`;
};

// Home as ~ (git says C:/Users/x where Windows says C:\Users\x).
/** @param {{ path: string, home: string | null }} params */
export const toTilde = ({ path, home }) => {
  if (!home) return path;
  const [p, h] = [path, home].map((s) => s.replace(/\\/g, "/").replace(/\/$/, ""));
  return p === h || p.startsWith(`${h}/`) ? `~${p.slice(h.length)}` : path;
};

/** @param {{ path: string, dir: string }} params */
const isInside = ({ path, dir }) => path === dir || path.startsWith(`${dir}/`);

// The spaces on this machine whose folder is in the checkout, not in a deeper checkout inside it
// (a worktree kept in the main checkout's folder). at: where the space is now.
/** @param {{ path: string, checkouts: Checkout[], spaces: { id: string, machine: string | null, at: string | null }[], machine: string | null }} params */
export const getSpacesInCheckout = ({ path, checkouts, spaces, machine }) => spaces.filter((s) => {
  const at = s.at?.replace(/\\/g, "/");
  if ((s.machine ?? null) !== machine || !at || !isInside({ path: at, dir: path })) return false;
  return !checkouts.some((c) => c.path !== path && c.path.length > path.length && isInside({ path: at, dir: c.path }));
}).map((s) => s.id);

// What a removal does next: ask once when it would lose work (uncommitted changes, commits the
// base branch lacks), else remove. Once asked and confirmed it forces; submodules always need it.
/** @param {{ isDirty: boolean, isMerged: boolean, hasSubmodules: boolean, isConfirmed: boolean }} params @returns {RemoveStep} */
export const getRemoveStep = ({ isDirty, isMerged, hasSubmodules, isConfirmed }) => {
  /** @type {RemoveRisk[]} */
  const risks = [...(isDirty ? /** @type {const} */ (["dirty"]) : []), ...(isMerged ? [] : /** @type {const} */ (["unmerged"]))];
  if (risks.length > 0 && !isConfirmed) return { status: "ask", risks };
  return { status: "remove", isForced: isDirty || hasSubmodules || isConfirmed };
};

// The git runs a removal makes, from the main checkout: the worktree, then its branch when asked.
// -D: whether its work is merged was asked before. A locked worktree needs --force twice.
/** @param {{ path: string, branch: string | null, isForced: boolean, isLocked: boolean, shouldDeleteBranch: boolean }} params */
export const getRemoveCommands = ({ path, branch, isForced, isLocked, shouldDeleteBranch }) => ({
  worktree: ["worktree", "remove", ...(isLocked ? ["--force", "--force"] : isForced ? ["--force"] : []), path],
  branch: shouldDeleteBranch && branch ? ["branch", "-D", branch] : null,
});

// The ask's line: what would be lost.
/** @param {{ risks: RemoveRisk[], base: string | null }} params */
export const getRiskText = ({ risks, base }) => {
  /** @param {RemoveRisk} risk */
  const say = (risk) => {
    switch (risk) {
      case "dirty": return "uncommitted changes";
      case "unmerged": return base ? `commits not merged into ${base}` : "commits not merged";
      default: {
        /** @type {never} */
        const unknownRisk = risk;
        return unknownRisk;
      }
    }
  };
  return `It has ${risks.map(say).join(" and ")}.`;
};

// The row after the removed one stays chosen; the last row's removal chooses the new last.
/** @param {{ at: number, count: number }} params count: rows left */
export const getChosenAfterRemove = ({ at, count }) => Math.max(0, Math.min(at, count - 1));
