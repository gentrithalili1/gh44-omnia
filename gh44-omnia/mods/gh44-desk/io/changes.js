// The shown team's changes (slice 5.3; 03 §2.6, §4.10). One watcher, run by the tab row (always
// shown, so the Changes badge counts while the island is closed), reads the active tab's team:
// each member's git worktree with one bash script (status, numstat against HEAD, new files, the
// commits since the base) and each member's transcript Edit and Write calls from the last byte read.
// It keeps the result in omnia.desk.changes; parts build the groups from it with the members'
// live states (model/changes.js), so a turn that ends turns In progress into Ready for review at
// once. Git reads write nothing under .git (as gh44-omnia's review reads). Agents on another
// machine are skipped. Demo mode reads the comp's changes and never runs git. Thin.
import { exec, checking, terminals, focused } from "herdr";
import {
  splitSections, getWorktreeChanges, parseTranscriptRead, toRepoPaths, getChangeGroups,
  fromDemoGroups, setTabDiff, getSendStep, getQueueStep, getSentText, getQueuedText, getSendFailedText,
} from "../model/changes.js";
import { getTeam } from "../model/team.js";
import { getMember } from "../model/world.js";
import { TASK_LABEL } from "../model/taskDoc.js";
import { DEMO_SHARED } from "../model/demo.js";
import { EDIT_CALL } from "../lib/review/agent.js";
import { readStore, writeStore } from "./shared.js";
import { readWorld, isDemo } from "./live.js";
import { readTabs } from "./tabs.js";
import { syncCanvas } from "./canvas.js";
import { send } from "./hc.js";
import { showToast } from "./toasts.js";
import { timeAsync } from "./perf.js";

/** @typedef {import("../model/world.js").DeskMember} DeskMember */
/** @typedef {import("../model/world.js").DeskWorld} DeskWorld */
/** @typedef {import("../model/changes.js").ChangesRead} ChangesRead */
/** @typedef {import("../model/changes.js").ChangeGroup} ChangeGroup */

// How often the watcher looks: often while Changes shows, slowly for the tab row's badge only
// (round 5: a git script every 15 s for a badge did not earn its place). Opening Changes or
// showing another team reads at once.
const OPEN_EVERY_MS = 3_000;
const CLOSED_EVERY_MS = 60_000;
// How often it checks the shown team and the send queue between reads.
const TICK_MS = 500;
const SCRIPT_TIMEOUT_MS = 10_000;
// A found transcript is trusted this long before it is looked up again (a /clear starts a new one).
const TRANSCRIPT_FIND_MS = 30_000;
// Commits since the base looked at, and new files counted, per worktree.
const LOG_MAX = 50;
const NEW_FILES_MAX = 50;
const SESSION_LABEL = "revive.session";

// One worktree in one run: its top folder, then sections the model splits (model/changes.js).
// $1 a member's folder. Read-only: no optional locks, no fsmonitor, no index refresh.
const READ_WORKTREE = `cd "$1" 2>/dev/null || exit 0
G() { git --no-optional-locks -c core.fsmonitor=false -c diff.autoRefreshIndex=false -c core.quotePath=false "$@"; }
root=$(G rev-parse --show-toplevel 2>/dev/null) || exit 0
cd "$root" || exit 0
S=$(printf '\\036')
printf '%sroot\\n%s\\n' "$S" "$root"
printf '%sstatus\\n' "$S"; G status --porcelain=v1 -z --untracked-files=all
printf '\\n%snumstat\\n' "$S"; G diff --numstat --no-renames --no-color --no-ext-diff HEAD 2>/dev/null
printf '%snew\\n' "$S"
n=0
G ls-files --others --exclude-standard -z | while IFS= read -r -d '' f; do
  n=$((n+1)); [ "$n" -gt ${NEW_FILES_MAX} ] && break
  s=$(G diff --no-index --numstat --no-color -- /dev/null "$f" 2>/dev/null | cut -f1,2)
  [ -n "$s" ] && printf '%s\\t%s\\n' "$s" "$f"
done
def=$(G symbolic-ref --quiet --short refs/remotes/origin/HEAD 2>/dev/null)
if [ -z "$def" ]; then for b in main master; do G rev-parse --verify -q "refs/heads/$b" >/dev/null && { def=$b; break; }; done; fi
cur=$(G rev-parse --abbrev-ref HEAD 2>/dev/null)
base=""
[ -n "$def" ] && [ "\${def#origin/}" != "$cur" ] && base=$(G merge-base HEAD "$def" 2>/dev/null)
[ -z "$base" ] && base=$(G rev-parse --verify -q '@{upstream}' 2>/dev/null)
printf '%slog\\n' "$S"
[ -n "$base" ] && G log --no-color --format='%x1f%h' --numstat --no-renames -n ${LOG_MAX} "$base..HEAD"
exit 0`;

// A member's transcript edit calls from a byte offset. $1 the terminal, $2 its revive.session,
// $3 the transcript path to read (empty: find it), $4 the offset in $6 (the transcript read last),
// $5 the grep pattern. A transcript other than $6 is read from its start.
// Prints the path, its size, then the matches. The transcript is the Claude process's that carries
// HC_TERMINAL_ID (its own session after a /clear too), else the revive.session one (io/context.js).
const READ_EDITS = `dir=\${CLAUDE_CONFIG_DIR:-$HOME/.claude}
f=$3
if [ -z "$f" ]; then
  for s in "$dir"/sessions/*.json; do
    [ -f "$s" ] || continue
    grep -q '"kind":"interactive"' "$s" || continue
    pid=$(basename "$s" .json)
    ps eww -o command= -p "$pid" 2>/dev/null | tr ' ' '\\n' | grep -qx "HC_TERMINAL_ID=$1" || continue
    sid=$(sed -n 's/.*"sessionId":"\\([A-Za-z0-9-]*\\)".*/\\1/p' "$s")
    [ -n "$sid" ] && f=$(ls "$dir"/projects/*/"$sid".jsonl 2>/dev/null | head -1)
    break
  done
  [ -z "$f" ] && [ -n "$2" ] && f=$(ls "$dir"/projects/*/"$2".jsonl 2>/dev/null | head -1)
fi
[ -n "$f" ] && [ -f "$f" ] || exit 0
size=$(wc -c < "$f" | tr -d ' ')
off=$4; [ "$f" != "$6" ] && off=0; [ "$off" -gt "$size" ] && off=0
printf '%s\\n%s\\n' "$f" "$size"
[ "$size" -gt "$off" ] && tail -c +$((off+1)) "$f" | head -c $((size-off)) | grep -oE "$5"
exit 0`;

/**
 * Per terminal: the edited files across its transcripts (absolute paths), the transcript in use and
 * when it was found, and how far each transcript was read. Kept by the watcher's copy only.
 * @type {Map<string, { paths: Set<string>, path: string | null, foundAt: number, offsets: Record<string, number> }>}
 */
const transcripts = new Map();

/** @param {{ script: string, args: string[] }} params @returns {Promise<string>} */
const runScript = async ({ script, args }) => {
  const r = await timeAsync("changes.script", () => exec("bash", ["-c", script, "bash", ...args], { timeout: SCRIPT_TIMEOUT_MS }));
  if ((r.code ?? 0) !== 0) throw new Error(`exit ${r.code}: ${String(r.stderr ?? "").trim()}`);
  return String(r.stdout ?? "");
};

// The team in tree order as world members (they carry the live state).
/** @param {{ world: DeskWorld, root: string }} params @returns {DeskMember[]} */
const readTeam = ({ world, root }) => getTeam({ members: /** @type {any} */ (world.members), root })
  .map((m) => getMember({ world, id: m.id }))
  .filter((m) => m !== null);

// Each local member's live folder: Claude's own (the foreground program's), else the terminal's.
/** @returns {Map<string, string>} */
const readFolders = () => new Map(/** @type {any[]} */ (terminals() ?? []).flatMap((t) => {
  const cwd = t.foreground?.cwd ?? t.cwd ?? null;
  return cwd && !String(t.address).includes("/") ? [[String(t.address), String(cwd)]] : [];
}));

// A member's edited files so far (absolute), reading its transcript from where the last read ended.
/** @param {{ member: DeskMember }} params @returns {Promise<string[] | null>} */
const readEdited = async ({ member }) => {
  const now = Date.now();
  const kept = transcripts.get(member.id) ?? { paths: new Set(), path: null, foundAt: 0, offsets: {} };
  const known = kept.path && now - kept.foundAt < TRANSCRIPT_FIND_MS ? kept.path : "";
  const session = member.labels?.[SESSION_LABEL] ?? "";
  const offset = kept.path ? kept.offsets[kept.path] ?? 0 : 0;
  const got = parseTranscriptRead(await runScript({
    script: READ_EDITS, args: [member.id, /^[A-Za-z0-9-]+$/.test(session) ? session : "", known, String(offset), EDIT_CALL, kept.path ?? ""],
  }));
  if (!got) {
    transcripts.set(member.id, { ...kept, path: null, foundAt: now });
    return kept.paths.size ? [...kept.paths] : null;
  }
  for (const p of got.paths) kept.paths.add(p);
  kept.offsets[got.path] = got.size;
  transcripts.set(member.id, { ...kept, path: got.path, foundAt: known ? kept.foundAt : now });
  return [...kept.paths];
};

/**
 * Read the team's worktrees and transcripts.
 * @param {{ world: DeskWorld, root: string }} params
 * @returns {Promise<ChangesRead>}
 */
const readTeamChanges = async ({ world, root }) => {
  const team = readTeam({ world, root }).filter((m) => !m.id.includes("/"));
  const folders = readFolders();
  /** @type {ChangesRead} */
  const read = { root, worktrees: {}, places: {}, edited: {} };
  // One read per distinct folder; members in one worktree share its result.
  const byFolder = new Map();
  await Promise.all([...new Set(team.map((m) => folders.get(m.id)).filter(Boolean))].map(async (folder) => {
    try {
      const wt = getWorktreeChanges({ sections: splitSections(await runScript({ script: READ_WORKTREE, args: [/** @type {string} */ (folder)] })) });
      if (wt) byFolder.set(folder, wt);
    } catch (error) {
      console.log(`gh44-desk: changes in ${folder} not read this round: ${error}`);
    }
  }));
  await Promise.all(team.map(async (m) => {
    const wt = byFolder.get(folders.get(m.id));
    if (!wt) return;
    read.worktrees[wt.root] = wt;
    read.places[m.id] = wt.root;
    try {
      const edited = await readEdited({ member: m });
      read.edited[m.id] = edited ? toRepoPaths({ paths: edited, root: wt.root }) : null;
    } catch (error) {
      console.log(`gh44-desk: ${m.id}'s transcript not read this round: ${error}`);
      read.edited[m.id] = null;
    }
  }));
  return read;
};

/**
 * The team's change groups as parts draw them: none (no team), loading (not read yet), ready.
 * @param {{ world: DeskWorld, root: DeskMember | null }} params
 * @returns {{ status: "none" } | { status: "loading" } | { status: "ready", groups: ChangeGroup[] }}
 */
export const readChangeGroups = ({ world, root }) => {
  if (!root) return { status: "none" };
  if (isDemo()) {
    const task = root.labels?.[TASK_LABEL];
    const demo = /** @type {Record<string, any[]>} */ (DEMO_SHARED.changes ?? {});
    // A demo Discard file (io/diff.js) takes the file out, as the comp's discardFile does.
    const discarded = /** @type {{ discarded?: Record<string, boolean> }} */ (readStore("diffDemo")).discarded ?? {};
    const groups = fromDemoGroups(task ? demo[task] : null)
      .map((g) => ({ ...g, files: g.files.filter((f) => !discarded[f.path]) }))
      .filter((g) => g.files.length > 0);
    return { status: "ready", groups };
  }
  const kept = /** @type {{ root?: string, read?: ChangesRead } | null} */ (readStore("changes"));
  if (kept?.root !== root.id || !kept.read) return { status: "loading" };
  return { status: "ready", groups: getChangeGroups({ members: readTeam({ world, root: root.id }), read: kept.read }) };
};

// The active tab's team root, or null (no tab, a shell tab, demo mode).
const readShownRoot = () => {
  if (isDemo()) return null;
  const world = readWorld();
  const { tabs, active } = readTabs({ world });
  const shown = tabs.find((t) => t.id === active);
  return shown?.kind === "team" ? shown.root ?? null : null;
};

// ---------- sending to an agent: now, or at the end of its turn ----------

// A queued item may carry `what` (the short name its toasts use, slice 5.5: "3 comments") and
// `sent` (its own toast once sent: "Sent 3 comments to X as one message.").
/** @param {{ text: string, what?: string }} item */
const toastName = (item) => item.what ?? item.text;

/** @param {{ terminal: string, text: string, label: string, what?: string, sent?: string }} params */
const sendNow = async ({ terminal, text, label, what, sent }) => {
  try {
    await send({ terminal, text });
    showToast({ text: sent ?? getSentText({ text: toastName({ text, what }), label }) });
  } catch (error) {
    showToast({ text: getSendFailedText({ text: toastName({ text, what }), label, reason: error instanceof Error ? error.message : String(error) }) });
  }
};

// Queued sends whose agent finished its turn go now; those whose agent closed fail with a toast.
const flushQueue = async () => {
  const queue = /** @type {import("../model/changes.js").QueuedSend[]} */ (readStore("sendQueue"));
  if (!queue.length) return;
  const step = getQueueStep({ queue, members: readWorld().members });
  if (!step.send.length && !step.failed.length) return;
  writeStore({ name: "sendQueue", value: step.keep });
  for (const q of step.failed) showToast({ text: getSendFailedText({ ...q, text: toastName(q), reason: "it closed" }) });
  for (const q of step.send) await sendNow(q);
};

/**
 * Send a text to an agent (hc send), or queue it while the agent is mid-turn (05 §8 5.3, getSendStep).
 * Demo mode sends nothing: demo addresses are the comp's ids. The toasts are the outcome. what and
 * sent: a long text's short name and its own sent toast (slice 5.5's review).
 * @param {{ member: DeskMember, text: string, cx: any, what?: string, sent?: string }} params
 */
export const sendToAgent = ({ member, text, cx, what, sent }) => {
  const item = { terminal: member.id, text, label: member.label, ...(what ? { what } : {}), ...(sent ? { sent } : {}) };
  if (isDemo() || checking()) {
    showToast({ text: sent ?? getSentText({ text: toastName(item), label: item.label }) });
    return;
  }
  const step = getSendStep({ state: member.state });
  switch (step) {
    case "send":
      cx.spawn(async () => sendNow(item));
      return;
    case "queue":
      writeStore({ name: "sendQueue", value: [.../** @type {any[]} */ (readStore("sendQueue")), item] });
      showToast({ text: getQueuedText({ text: toastName(item), label: item.label }) });
      return;
    case "fail":
      showToast({ text: getSendFailedText({ text: toastName(item), label: item.label, reason: "it closed" }) });
      return;
    default:
      throw new Error(`unknown send step: ${step}`);
  }
};

// ---------- a file's diff on the stage ----------

// Selecting a file puts its diff on the active tab (slice 5.4 draws the diff island); the conductor
// selects the stage body's diff (model/deskLayout.js getStageBodyChild).
/** @param {{ path: string, author: string, worktree: string | null }} params */
export const openFileDiff = ({ path, author, worktree }) => {
  const { tabs, active } = readTabs();
  const tab = tabs.find((t) => t.id === active);
  if (!tab || tab.kind !== "team" || !active) return;
  // The diff hides the stage's agent block, and the window then reports a fallback agent (06
  // change 37): demo mode keeps the real agent it showed, for io/diff.js to put back on close.
  if (isDemo() && !checking() && !tab.diff) writeStore({ name: "stageAgent", value: focused()?.agent ?? null });
  writeStore({ name: "tabs", value: setTabDiff({ tabs, id: active, diff: { path, author, worktree } }) });
  syncCanvas();
};

// ---------- the watcher ----------

/** @param {{ cx: any }} params */
export const startChangesWatch = ({ cx }) => {
  if (checking()) return;
  cx.spawn(async (cx) => {
    /** @type {string | null} */
    let lastRoot = null;
    let lastAt = 0;
    for (;;) {
      try {
        await flushQueue();
        const root = readShownRoot();
        const every = readStore("right") === "changes" ? OPEN_EVERY_MS : CLOSED_EVERY_MS;
        if (root && (root !== lastRoot || Date.now() - lastAt >= every)) {
          lastRoot = root;
          lastAt = Date.now();
          const read = await readTeamChanges({ world: readWorld(), root });
          // The tab may have changed during the read: keep it only for the team still shown.
          if (readShownRoot() === root) writeStore({ name: "changes", value: { root, read } });
        }
      } catch (error) {
        console.log(`gh44-desk: changes not read this round: ${error}`);
      }
      await cx.sleep(TICK_MS);
    }
  });
};

