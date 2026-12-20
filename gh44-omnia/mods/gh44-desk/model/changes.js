// Pure, so tests/ can load it.
// The Changes island (03 §2.6, §4.10; desk.js changesHTML): the team's files grouped by the agent
// that made them, with a status per agent. io/changes.js reads each team worktree once with one
// script (status, numstat against HEAD, new files, the commits since the base) and each member's
// transcript Edit and Write calls; this file parses that output, attributes the files and builds
// the groups and the lines the island draws.
//
// Attribution: a changed file belongs to the member whose transcript edited it (the last one in
// team order when several did, so a child's work is not taken by its lead). A changed file no
// transcript names (a Bash edit, a generator, a person) belongs to the worktree's first member in
// team order, so every change of the worktree shows. A member whose edited files are all committed
// shows as Committed with the newest commit that touched them.

// Section marks in the reader script's output (io/changes.js): ASCII record separator + name.
export const SECTION_MARK = "\u001e";
// Commit marks in `git log --format=%x1f%h --numstat`: ASCII unit separator + short sha.
export const COMMIT_MARK = "\u001f";
// Status words (desk.js changesHTML ST).
export const STATUS_TEXT = { ready: "Ready for review", working: "In progress", committed: "Committed" };
export const NO_TEAM = { title: "Nothing selected", text: "Open an agent's tab to see what its team changed." };
export const READING = "Reading the team's changes…";
export const PR_COMMAND = "/gh44-create-pr";
// Binary files show "-" in numstat: counted as 0 lines.
const BINARY = "-";

/**
 * @typedef {{ path: string, add: number, del: number, isNew: boolean }} ChangedFile
 * @typedef {{ sha: string, files: { path: string, add: number, del: number }[] }} Commit
 * @typedef {{ root: string, files: ChangedFile[], commits: Commit[] }} WorktreeChanges
 * @typedef {{ root: string, worktrees: Record<string, WorktreeChanges>, places: Record<string, string>,
 *   edited: Record<string, string[] | null> }} ChangesRead
 * @typedef {"working" | "ready" | "committed"} GroupStatus
 * @typedef {{ agent: string, status: GroupStatus, commit: string | null, worktree: string | null,
 *   files: ChangedFile[] }} ChangeGroup
 * @typedef {{ id: string, state: string }} StateMember
 */

// ---------- parsing the reader's output ----------

// The script's sections by name: "\x1e<name>\n<body>" each.
/** @param {string} text @returns {Record<string, string>} */
export const splitSections = (text) => {
  /** @type {Record<string, string>} */
  const out = {};
  for (const part of String(text ?? "").split(SECTION_MARK).slice(1)) {
    const nl = part.indexOf("\n");
    const name = nl < 0 ? part : part.slice(0, nl);
    out[name] = nl < 0 ? "" : part.slice(nl + 1);
  }
  return out;
};

// `git status --porcelain=v1 -z`: "XY path\0", a rename or copy followed by its old path. Returns
// the paths and whether each is new (untracked or added to the index).
/** @param {string} text @returns {{ path: string, isNew: boolean, isDeleted: boolean }[]} */
export const parseStatus = (text) => {
  const parts = String(text ?? "").split("\0");
  const out = [];
  for (let i = 0; i < parts.length; i += 1) {
    const entry = parts[i].replace(/^\n/, "");
    if (entry.length < 4) continue;
    const xy = entry.slice(0, 2);
    out.push({ path: entry.slice(3), isNew: xy === "??" || xy[0] === "A", isDeleted: xy.includes("D") });
    // A rename or copy carries its old path in the next entry.
    if (xy[0] === "R" || xy[0] === "C") i += 1;
  }
  return out;
};

/** @param {string} n */
const toCount = (n) => (n === BINARY ? 0 : Number(n) || 0);

// `git diff --numstat` lines: "add\tdel\tpath". Returns { path: { add, del } }.
/** @param {string} text @returns {Record<string, { add: number, del: number }>} */
export const parseNumstat = (text) => {
  /** @type {Record<string, { add: number, del: number }>} */
  const out = {};
  for (const line of String(text ?? "").split("\n")) {
    const m = /^(\d+|-)\t(\d+|-)\t(.+)$/.exec(line);
    if (m) out[m[3]] = { add: toCount(m[1]), del: toCount(m[2]) };
  }
  return out;
};

// `git log --format=%x1f%h --numstat`: newest first, each commit with its files.
/** @param {string} text @returns {Commit[]} */
export const parseLog = (text) => String(text ?? "").split(COMMIT_MARK).slice(1).map((chunk) => {
  const [head, ...rest] = chunk.split("\n");
  const stats = parseNumstat(rest.join("\n"));
  return { sha: head.trim(), files: Object.entries(stats).map(([path, s]) => ({ path, ...s })) };
}).filter((c) => c.sha);

// One worktree's changes from the reader's sections: status gives the paths, numstat against HEAD
// and the new files' numstat give the counts.
/** @param {{ sections: Record<string, string> }} params @returns {WorktreeChanges | null} */
export const getWorktreeChanges = ({ sections }) => {
  const root = (sections.root ?? "").trim();
  if (!root) return null;
  const counts = { ...parseNumstat(sections.numstat ?? ""), ...parseNumstat(sections.new ?? "") };
  const files = parseStatus(sections.status ?? "").map(({ path, isNew }) => ({
    path, add: counts[path]?.add ?? 0, del: counts[path]?.del ?? 0, isNew,
  }));
  return { root, files, commits: parseLog(sections.log ?? "") };
};

// The tool calls that change a file, one per line as `grep -oE EDIT_CALL` prints them (lib/review/
// agent.js): the absolute file paths, once each, in first-edit order.
/** @param {string} output @returns {string[]} */
export const parseEditCalls = (output) => {
  const paths = String(output ?? "").split("\n").flatMap((line) => {
    if (!line.trim()) return [];
    try {
      const path = JSON.parse(`{${line}}}`)?.input?.file_path;
      return typeof path === "string" ? [path] : [];
    } catch {
      return [];
    }
  });
  return [...new Set(paths)];
};

// Absolute paths inside a worktree, as repo paths; others left out.
/** @param {{ paths: string[], root: string }} params @returns {string[]} */
export const toRepoPaths = ({ paths, root }) => {
  const prefix = `${root.replace(/\/$/, "")}/`;
  return paths.filter((p) => p.startsWith(prefix)).map((p) => p.slice(prefix.length));
};

// A transcript read from a byte offset (io/changes.js): the transcript's path, its size then, and
// the edit calls since the offset. Returns null when no transcript was found.
/** @param {string} output @returns {{ path: string, size: number, paths: string[] } | null} */
export const parseTranscriptRead = (output) => {
  const [path = "", sizeText = "", ...rest] = String(output ?? "").split("\n");
  const size = Number(sizeText.trim());
  if (!path.trim() || !sizeText.trim() || !Number.isFinite(size)) return null;
  return { path: path.trim(), size, paths: parseEditCalls(rest.join("\n")) };
};

// ---------- groups ----------

// working and quiet are In progress; a member waiting on you is still mid-turn. Done and idle with
// changes are Ready for review.
/** @param {string} state @returns {"working" | "ready"} */
export const getGroupStatus = (state) => {
  switch (state) {
    case "working":
    case "quiet":
    case "needs":
    case "blocked":
      return "working";
    case "done":
    case "idle":
      return "ready";
    default:
      throw new Error(`unknown member state: ${state}`);
  }
};

/**
 * The team's change groups, in team order. members: the team in tree order (root first).
 * @param {{ members: StateMember[], read: ChangesRead | null }} params
 * @returns {ChangeGroup[]}
 */
export const getChangeGroups = ({ members, read }) => {
  if (!read) return [];
  /** @type {Map<string, string>} the owner of each "worktree\0path" */
  const ownerOf = new Map();
  const keyOf = (/** @type {string} */ root, /** @type {string} */ path) => `${root}\0${path}`;
  // Later members win: a child's edit is its own even when its lead touched the file too.
  for (const m of members) {
    const root = read.places[m.id];
    for (const path of (root && read.edited[m.id]) || []) ownerOf.set(keyOf(root, path), m.id);
  }
  // Files no transcript names go to the worktree's first member.
  for (const [root, wt] of Object.entries(read.worktrees)) {
    const first = members.find((m) => read.places[m.id] === root);
    if (!first) continue;
    for (const f of wt.files) if (!ownerOf.has(keyOf(root, f.path))) ownerOf.set(keyOf(root, f.path), first.id);
  }
  /** @type {ChangeGroup[]} */
  const groups = [];
  for (const m of members) {
    const root = read.places[m.id];
    const wt = root ? read.worktrees[root] : null;
    if (!root || !wt) continue;
    const mine = wt.files.filter((f) => ownerOf.get(keyOf(root, f.path)) === m.id);
    if (mine.length) {
      // In first-edit order, then the rest as git lists them.
      const order = read.edited[m.id] ?? [];
      const rank = (/** @type {string} */ p) => (order.includes(p) ? order.indexOf(p) : order.length);
      const files = mine.map((f, i) => ({ f, i })).sort((a, b) => rank(a.f.path) - rank(b.f.path) || a.i - b.i).map((x) => x.f);
      groups.push({ agent: m.id, status: getGroupStatus(m.state), commit: null, worktree: root, files });
      continue;
    }
    const edited = new Set(read.edited[m.id] ?? []);
    const touching = wt.commits.filter((c) => c.files.some((f) => edited.has(f.path)));
    if (!touching.length) continue;
    /** @type {Map<string, ChangedFile>} */
    const files = new Map();
    // Oldest first, so counts add up per file in commit order.
    for (const c of [...touching].reverse()) {
      for (const f of c.files) {
        if (!edited.has(f.path)) continue;
        const was = files.get(f.path);
        files.set(f.path, { path: f.path, add: (was?.add ?? 0) + f.add, del: (was?.del ?? 0) + f.del, isNew: false });
      }
    }
    groups.push({ agent: m.id, status: "committed", commit: touching[0].sha, worktree: root, files: [...files.values()] });
  }
  return groups;
};

// The comp's demo changes (D.changes[task]) as groups.
/** @param {any[] | null | undefined} demo @returns {ChangeGroup[]} */
export const fromDemoGroups = (demo) => (demo ?? []).map((g) => ({
  agent: String(g.agent),
  status: /** @type {GroupStatus} */ (g.status),
  commit: g.commit ?? null,
  worktree: null,
  files: (g.files ?? []).map((/** @type {any} */ f) => ({ path: String(f.path), add: Number(f.add) || 0, del: Number(f.del) || 0, isNew: Boolean(f.isNew) })),
}));

// ---------- what the island draws ----------

/** @param {number} n @param {string} one @param {string} many */
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

// "5 files from 4 agents · 1 ready for review" (desk.js ch-sum). Round 3 dropped the brief's
// "Select a file…" line after it (03 §4.17), so the comp's count is the whole summary.
/** @param {{ groups: ChangeGroup[] }} params */
export const getChangesSummary = ({ groups }) => {
  const files = groups.reduce((n, g) => n + g.files.length, 0);
  const ready = groups.filter((g) => g.status === "ready").length;
  return `${plural(files, "file", "files")} from ${plural(groups.length, "agent", "agents")}${ready ? ` · ${ready} ready for review` : ""}`;
};

// The comp's empty state for a team with no changes.
/** @param {{ name: string }} params */
export const getNoChanges = ({ name }) => ({
  title: "No changes yet",
  text: `${name} has not edited files in its worktree. Changes show here per agent, with a status per agent: In progress, Ready for review, Committed.`,
});

// A path as the row shows it: the folder in fg-subtle, then the name.
/** @param {string} path */
export const splitPath = (path) => {
  const at = path.lastIndexOf("/");
  return at < 0 ? { dir: "", name: path } : { dir: path.slice(0, at + 1), name: path.slice(at + 1) };
};

// A path cut to fit maxChars as the comp's rtl ellipsis does: the name stays whole, the folder
// loses its start ("…mods/gh44-clean/"). maxChars null: no cut.
/** @param {{ path: string, maxChars: number | null }} params */
export const fitPath = ({ path, maxChars }) => {
  const { dir, name } = splitPath(path);
  if (maxChars === null || path.length <= maxChars) return { dir, name };
  const room = maxChars - name.length - 1;
  return { dir: room > 0 ? `…${dir.slice(dir.length - room)}` : dir ? "…" : "", name };
};

/**
 * @typedef {{ path: string, dir: string, name: string, add: number, del: number, isCurrent: boolean, pending: number }} FileRow
 * @typedef {{ agent: string, status: GroupStatus, statusText: string, commit: string | null, worktree: string | null,
 *   pending: number, canAskPr: boolean, files: FileRow[] }} GroupView
 */

/**
 * The groups as the island draws them. current: the tab's diff path (aria-current). pending: review
 * comments not sent yet per author (slice 5.5, omnia.desk.review), each with its path.
 * @param {{ groups: ChangeGroup[], current?: string | null, pending?: Record<string, { path: string }[]> | null }} params
 * @returns {GroupView[]}
 */
export const getGroupViews = ({ groups, current = null, pending = null }) => groups.map((g) => {
  const notes = pending?.[g.agent] ?? [];
  return {
    agent: g.agent,
    status: g.status,
    statusText: STATUS_TEXT[g.status],
    commit: g.commit,
    worktree: g.worktree,
    pending: notes.length,
    canAskPr: g.status === "ready",
    files: g.files.map((f) => ({
      ...splitPath(f.path), path: f.path, add: f.add, del: f.del,
      isCurrent: current === f.path, pending: notes.filter((c) => c.path === f.path).length,
    })),
  };
});

// ---------- the tab's diff and the PR ask ----------

/**
 * The tab with a file's diff on the stage (5.4 draws it): { path, author, worktree }.
 * @template {{ id: string, diff?: unknown }} T
 * @param {{ tabs: T[], id: string, diff: { path: string, author: string, worktree: string | null } | null }} params
 * @returns {T[]}
 */
export const setTabDiff = ({ tabs, id, diff }) => tabs.map((t) => (t.id === id ? { ...t, diff } : t));

// The tab's diff path, or null.
/** @param {{ diff?: unknown } | null | undefined} tab */
export const getDiffPath = (tab) => {
  const diff = /** @type {{ path?: unknown } | null | undefined} */ (tab?.diff);
  return typeof diff?.path === "string" ? diff.path : null;
};

// What sending to an agent does in its state (lib/review/feedback.js getSendStep, in Desk words):
// done or idle takes it now; mid-turn or waiting on you queues it for the end of the turn; gone fails.
/** @param {{ state: string | null }} params @returns {"send" | "queue" | "fail"} */
export const getSendStep = ({ state }) => {
  if (state === null) return "fail";
  return getGroupStatus(state) === "ready" ? "send" : "queue";
};

/** @typedef {{ terminal: string, text: string, label: string, what?: string, sent?: string }} QueuedSend */

// The queue after one look at the world: what to send now, what stays, what failed (agent gone).
/**
 * @param {{ queue: QueuedSend[], members: StateMember[] }} params
 * @returns {{ send: QueuedSend[], keep: QueuedSend[], failed: QueuedSend[] }}
 */
export const getQueueStep = ({ queue, members }) => {
  /** @type {{ send: QueuedSend[], keep: QueuedSend[], failed: QueuedSend[] }} */
  const out = { send: [], keep: [], failed: [] };
  for (const q of queue ?? []) {
    const step = getSendStep({ state: members.find((m) => m.id === q.terminal)?.state ?? null });
    switch (step) {
      case "send":
        out.send.push(q);
        break;
      case "queue":
        out.keep.push(q);
        break;
      case "fail":
        out.failed.push(q);
        break;
      default:
        throw new Error(`unknown send step: ${step}`);
    }
  }
  return out;
};

// Toasts (desk.js: "Sent /gh44-create-pr to <label>.").
/** @param {{ text: string, label: string }} params */
export const getSentText = ({ text, label }) => `Sent ${text} to ${label}.`;
/** @param {{ text: string, label: string }} params */
export const getQueuedText = ({ text, label }) => `Queued ${text} for ${label}: it goes when ${label} finishes its turn.`;
/** @param {{ text: string, label: string, reason: string }} params */
export const getSendFailedText = ({ text, label, reason }) => `Could not send ${text} to ${label}: ${reason}`;
