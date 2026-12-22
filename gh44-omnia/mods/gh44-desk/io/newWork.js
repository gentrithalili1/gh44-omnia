// New work at work (model/newWork.js, slice 6.1): open the dialog with its preselection, queue a
// start for the tab row, and run it there: omnia-work, omnia-child, or Herdr's tab.new and
// space.new; find the new agent, label and name it, open its team's tab next to the current one
// (a child joins its lead's tab), then let Haiku name it. Demo mode never runs a CLI: the started
// agent joins the demo world (omnia.desk.nwDemo). It also reads what the dialog's lists show: the
// repos in the repos folder Settings › New work names (hub/new-agent.json, the New agent box's and
// omnia-work's too), the pinned repos and recent tokens there, each open space's repo, a repo's
// worktrees and its open PRs and issues (gh); and keeps pasted images in a folder of their own. Thin.
import { run, exec, openOverlay, closeOverlay, terminals, agents, spaces, panes, readTextFile, writeTextFile, appHome, home, checking } from "herdr";
import {
  getPreselection, getStartPlan, getCliArgs, getStartNonce, getStartName, getWorkName, getStartToast, findStarted,
  getDemoStartTerminal, getDemoHaikuName, NAME_LABEL, addRecentWhere, getWhereValue, readSpaceRepos, withWorktreeSpaces, getSpaceFolder,
  pickWhere, getDemoSpaceRepos, getDemoWorktrees, getDemoLinks, DEMO_LISTED, DEMO_REPOS_FOLDER, saveDraft, getDraftImageFolders, removeDraft, NEW_WORK_COPY,
  readBranchList, getDemoBranches, getSwitchArgs, getSwitchProblemText, getClaudeArgs, DEMO_BLOCKED_BRANCH, DEMO_BLOCKED_ERROR,
} from "../model/newWork.js";
import { readClaudeDefaults, CLAUDE_FILES_MARK, DEMO_CLAUDE_DEFAULTS } from "../model/claudeDefaults.js";
import { readWorktreeList, readNewAgentSettings, changeNewAgentSettings, AUTO_REPO } from "../lib/agents/newAgent.js";
import { readRepoList } from "../model/newWork.js";
import { setReposFolder } from "../lib/omnia/repos-folder.js";
import { readLinkList } from "../lib/agents/triggers.js";
import { getNameArgs, readNameReply } from "../lib/agents/newAgent.js";
import { getMember } from "../model/world.js";
import { getActiveTab } from "../model/tabs.js";
import { readStore, writeStore } from "./shared.js";
import { readWorld, isDemo } from "./live.js";
import { putOnStage } from "./stage.js";
import { setLabels } from "./hc.js";
import { showToast } from "./toasts.js";
import { fileNewTeam } from "./views.js";

/** @typedef {import("../model/newWork.js").NwChoice} NwChoice */
/** @typedef {import("../model/newWork.js").StartPlan} StartPlan */
/** @typedef {import("../model/newWork.js").SpaceRepo} SpaceRepo */
/** @typedef {import("../model/newWork.js").NwWorktree} NwWorktree */
/** @typedef {{ viewId: string, sectionId: string | null }} NwPlace */
/**
 * @typedef {{ id: string, at: number, text: string, prompt?: string | null, choice: NwChoice, lead: string | null, branch?: string | null, name?: string | null,
 *   spaceRepos?: SpaceRepo[], worktrees?: NwWorktree[], place?: NwPlace | null }} StartRequest
 */

// The dialog: 760 wide (desk.css #nwDlg), dragged wider from its sides, plus its drafts rail (220).
// Herdr centers a dialog, and the comp puts it 14vh from the top of a 922px window, so the overlay
// is taller than the panel and the panel sits at its top; the room below holds the / and @ picker.
// The overlay spans the window's width (a share of 1) and the panel is centered in it, so a drag
// widens it without opening it again. Its own frame, so the whole panel pops (A5).
export const DIALOG_BOX = { width: 1, height: 694 };
// Full screen: the whole window (a share of 1); the dialog draws its own inset.
const FULL_BOX = { width: 1, height: 1 };
// omnia-child runs as if from the lead's terminal (gh44-agents starts.js START_CHILD).
const START_CHILD = 'lead=$1 cwd=$2; shift 2; cd "$cwd" || exit 1; export HC_TERMINAL_ID=$lead; exec omnia-child --notify-lead "$@"';
const START_WORK = 'exec omnia-work "$@"';
// Does the installed CLI take an option (05 §5: the live install gets a new one only after a merge)?
const HAS_OPTION = '"$0" --help 2>/dev/null | grep -q -- "$1"';
const LABEL_OPTION = "--label <k=v>";
const MODEL_OPTION = "--model";
const CLI_MS = { work: 180_000, child: 120_000, check: 10_000 };
// Looking for the new agent: how often and how long; a new worktree may install first.
const WAIT_EVERY_MS = 400;
const WAIT_MS = 120_000;
// The lists' reads: the repos folder (find), git, gh.
const LIST_MS = { repos: 10_000, git: 10_000, links: 15_000 };
// The repos in the folder $1, one path per line relative to it: its folders with a .git, 1 to 3
// deep (omnia-lib.sh list_repo_paths, so [where] lists what omnia-work --repo takes).
const LIST_REPOS = 'root=${1%/}; [ -d "$root" ] || exit 0; find "$root" -mindepth 2 -maxdepth 4 -name .git -prune 2>/dev/null | while IFS= read -r p; do p=${p%/.git}; printf "%s\\n" "${p#"$root"/}"; done';
// One line per folder: its top level and git common dir, or an empty line where there is no repo.
// Claude's settings, then its newest model catalog (one per account), for what Default means.
const READ_CLAUDE_FILES = `dir=\${CLAUDE_CONFIG_DIR:-$HOME/.claude}
cat "$dir/settings.json" 2>/dev/null
printf "%s" "$1"
f=$(ls -t "$dir"/cache/model-catalog/*-cc.json 2>/dev/null | head -1)
[ -z "$f" ] || cat "$f"`;
const READ_SPACE_REPOS = 'for f; do t=$(git -C "$f" rev-parse --show-toplevel 2>/dev/null) && c=$(git -C "$f" rev-parse --path-format=absolute --git-common-dir 2>/dev/null) && printf "%s\\t%s\\n" "$t" "$c" || echo; done';
// A switch may run the repo's own post-checkout hook.
const SWITCH_MS = 60_000;
const LINK_LIMIT = "30";
const LINK_FIELDS = "number,title,state,url";
// Haiku's naming call, and the demo world's stand-in delay (desk.js: 1.8s).
const NAME_MS = 60_000;
const DEMO_NAME_MS = 1800;
const LEAD_BRIEF = "mods/gh44-agents/lead-brief.md";
// Demo addresses for started agents: t9<n>, as the comp numbers them.
const DEMO_ADDRESS_PREFIX = "t9";

// The demo world's pinned repo and recent tokens (the + menu's Recent).
const DEMO_PINNED = ["frontend"];
const DEMO_RECENT_TOKENS = { "gh44-omnia": [{ id: "skill:gh44-address-review", text: "/gh44-address-review", label: "/gh44-address-review" }] };

/** @type {Record<string, boolean>} */
const optionSupport = {};
let salt = 0;

// ── Opening ──

// Opens the dialog (desk.js newWork). lead: from a lead's menu (a child of it); space: from a
// space's menu; where: a [where] value (the New picker's place); text: from a search without results; menu: a menu open at once (render-check
// scenes only). A dialog already open is replaced in place, keeping its choices: the draft and
// picks live in the store.
// A render-check scene opens it with a menu open, or as if Start or esc was pressed (press).
// place: a custom view's section the new agent lands in (a section's New agent…); a fresh open
// without it lands nowhere, a reopen in place (full screen) keeps it.
/**
 * @param {{ text?: string | null, name?: string | null, lead?: string | null, space?: string | null, where?: string | null, checkout?: string | null, menu?: "plus" | "where" | "mainBranch" | "model" | null,
 *   press?: "start" | "close" | "railDelete" | null, isFull?: boolean, prompt?: import("../model/newWork.js").NwHandoff | null, place?: NwPlace | null }} [params]
 */
export const openNewWork = ({ text = null, name = null, lead = null, space = null, where = null, checkout = null, menu = null, press = null, isFull = false, prompt = null, place = null } = {}) => {
  if (checking()) return;
  if (place || !readStore("nwOverlay")) writeStore({ name: "nwPlace", value: place });
  const world = readWorld();
  const tab = getActiveTab({ tabs: readStore("tabs"), active: readStore("active") });
  const settings = /** @type {Record<string, unknown>} */ (readStore("settings") ?? {});
  const open = readStore("nwOverlay");
  if (!open || lead || space || where) {
    const pre = getPreselection({
      world, tab, last: readStore("nw"), lead, space, checkout,
      defaults: { type: /** @type {string | null} */ (settings.defaultType ?? null), checkout: /** @type {string | null} */ (settings.defaultCheckout ?? null) },
    });
    writeStore({ name: "nw", value: where ? pickWhere({ world, choice: pre.choice, value: where, spaceRepos: sourcesSeen?.spaceRepos ?? [] }) : pre.choice });
    writeStore({ name: "nwLead", value: pre.lead });
  }
  // It opens blank, or with what it is handed: words from outside (a search with no results, a
  // command) or the prompt carried into or out of full screen.
  const given = prompt ?? (text || name ? { content: text ?? "", name: name ?? "", branch: "", draftId: null } : null);
  writeStore({ name: "nwOpen", value: given });
  if (open) closeOverlay(String(open));
  // Modal: a click beside it does nothing; esc, × and Cancel close it, and ask first with unsaved words.
  const id = openOverlay({
    mod: "gh44-desk", kind: "dialog", modal: true, frame: "none", ...(isFull ? FULL_BOX : DIALOG_BOX),
    props: { part: "newWork", ...(menu ? { menu } : {}), ...(press ? { press } : {}), ...(isFull ? { full: true } : {}) },
  });
  writeStore({ name: "nwOverlay", value: id });
};

// ── The dialog's lists ──

/**
 * @typedef {{ listed: string[], spaceRepos: SpaceRepo[], reposFolder: string | null, recentRepos: string[], pinned: string[], collapsed: string[],
 *   recentTokens: Record<string, import("../lib/agents/newAgent.js").SavedToken[]>,
 *   claude: import("../model/claudeDefaults.js").ClaudeDefaults | null }} NwSources
 */
/** @type {NwSources | null} */
let sourcesSeen = null;
// The New agent box's settings file: its repos folder (omnia-work reads the same one), its pinned
// repos and each repo's recent tokens.
export const NEW_AGENT_FILE = "hub/new-agent.json";
const getNewAgentPath = () => `${appHome()}/${NEW_AGENT_FILE}`;

// What the [where] menu lists: the repos folder's repos and each local space's repo. The last read
// answers at once (sourcesSeen); the dialog reads again on each open.
export const readNwSourcesSeen = () => sourcesSeen;

// A folder as the shell takes it: a leading ~ is the home folder.
/** @param {string} folder */
const expandHome = (folder) => folder.replace(/^~(?=\/|$)/, home());

/** @returns {Promise<NwSources>} */
export const loadNwSources = async () => {
  if (isDemo()) {
    sourcesSeen = {
      listed: DEMO_LISTED, spaceRepos: getDemoSpaceRepos({ spaces: readWorld().spaces }), reposFolder: DEMO_REPOS_FOLDER, recentRepos: [],
      pinned: sourcesSeen?.pinned ?? DEMO_PINNED, collapsed: sourcesSeen?.collapsed ?? [], recentTokens: sourcesSeen?.recentTokens ?? DEMO_RECENT_TOKENS,
      claude: DEMO_CLAUDE_DEFAULTS,
    };
    return sourcesSeen;
  }
  const local = readLocalSpaces().flatMap((s) => (s.folder ? [{ id: s.id, folder: s.folder }] : []));
  const [git, file, claude] = await Promise.all([
    local.length ? exec("sh", ["-c", READ_SPACE_REPOS, "sh", ...local.map((s) => s.folder)], { timeout: LIST_MS.git }).catch(() => null) : null,
    readTextFile(getNewAgentPath()).catch(() => null),
    exec("sh", ["-c", READ_CLAUDE_FILES, "sh", CLAUDE_FILES_MARK], { timeout: LIST_MS.git }).catch(() => null),
  ]);
  const settings = readNewAgentSettings(file);
  const repos = settings.reposFolder
    ? await exec("sh", ["-c", LIST_REPOS, "sh", expandHome(settings.reposFolder)], { timeout: LIST_MS.repos }).catch(() => null)
    : null;
  const listed = !settings.reposFolder ? [] : repos?.code === 0 ? readRepoList(String(repos.stdout ?? "")) : sourcesSeen?.listed ?? [];
  const spaceRepos = git?.code === 0 ? readSpaceRepos({ spaces: local, stdout: String(git.stdout ?? "") }) : sourcesSeen?.spaceRepos ?? [];
  sourcesSeen = {
    listed, spaceRepos, reposFolder: settings.reposFolder, recentRepos: settings.recent, pinned: settings.pinned, collapsed: settings.collapsed,
    recentTokens: settings.recentTokens,
    claude: claude?.code === 0 ? readClaudeDefaults(String(claude.stdout ?? "")) : sourcesSeen?.claude ?? null,
  };
  return sourcesSeen;
};

// hub/new-agent.json after a change (the box's changeNewAgentSettings), its other keys kept. Demo
// mode changes only what the dialog has seen. Resolves with the sources as they are now.
/** @param {import("../lib/agents/newAgent.js").SettingsChange} change @returns {Promise<NwSources | null>} */
const changeNewAgentFile = async (change) => {
  if (isDemo()) {
    const seen = { pinnedRepos: sourcesSeen?.pinned ?? [], collapsedFolders: sourcesSeen?.collapsed ?? [], recentTokens: sourcesSeen?.recentTokens ?? {} };
    const now = readNewAgentSettings(changeNewAgentSettings({ text: JSON.stringify(seen), change }));
    if (sourcesSeen) sourcesSeen = { ...sourcesSeen, pinned: now.pinned, collapsed: now.collapsed, recentTokens: now.recentTokens };
    return sourcesSeen;
  }
  const path = getNewAgentPath();
  const text = await readTextFile(path).catch(() => null);
  const next = changeNewAgentSettings({ text, change });
  // Written only over the text just read: a box that wrote between makes it fail, not lose its change.
  await writeTextFile(path, next, text);
  const now = readNewAgentSettings(next);
  if (sourcesSeen) sourcesSeen = { ...sourcesSeen, pinned: now.pinned, collapsed: now.collapsed, recentTokens: now.recentTokens, recentRepos: now.recent };
  return sourcesSeen;
};

// A repo pinned in [where], or unpinned: the New agent box's Pinned group too.
/** @param {{ repo: string }} params */
export const togglePin = async ({ repo }) => {
  try {
    return await changeNewAgentFile({ kind: "togglePin", repo });
  } catch (error) {
    showToast({ text: `Could not pin ${repo}: ${firstLine(error)}` });
    return sourcesSeen;
  }
};

// A repos folder's group in [where] folded, or opened: the New agent box's repo menu too.
/** @param {{ folder: string }} params */
export const toggleFolder = async ({ folder }) => {
  try {
    return await changeNewAgentFile({ kind: "toggleFolder", folder });
  } catch (error) {
    showToast({ text: `Could not fold ${folder}: ${firstLine(error)}` });
    return sourcesSeen;
  }
};

// A start's tokens first in its repo's recent tokens (the + menu's Recent, the box's too). Pasted
// images never: the dialog alone holds them.
/** @param {{ repo: string, tokens: import("../lib/agents/newAgent.js").SavedToken[] }} params */
const rememberTokens = async ({ repo, tokens }) => {
  if (repo === AUTO_REPO || tokens.length === 0) return;
  await changeNewAgentFile({ kind: "useRepo", repo, tokens }).catch((error) => console.log(`gh44-desk: recent tokens of ${repo}: ${error}`));
};

// The repos folder Settings › New work shows: hub/new-agent.json's, as written (~ kept).
/** @returns {Promise<string | null>} */
export const loadReposFolder = async () => {
  if (isDemo()) return DEMO_REPOS_FOLDER;
  return readNewAgentSettings(await readTextFile(getNewAgentPath()).catch(() => null)).reposFolder;
};

// Settings › New work › Repos folder: written to hub/new-agent.json (under ~ in the home folder), so
// the New agent box and omnia-work use it too. Resolves with the folder as written.
/** @param {string} folder @returns {Promise<{ status: "success", folder: string } | { status: "error" }>} */
export const writeReposFolder = async (folder) => {
  if (isDemo()) return { status: "success", folder };
  const path = getNewAgentPath();
  try {
    const text = await readTextFile(path).catch(() => null);
    const next = setReposFolder({ text, folder, userHome: home() });
    await writeTextFile(path, next, text);
    sourcesSeen = null;
    return { status: "success", folder: readNewAgentSettings(next).reposFolder ?? folder };
  } catch (error) {
    showToast({ text: `Could not save the repos folder: ${firstLine(error)}` });
    return { status: "error" };
  }
};

// ── Pasted images ──

// A pasted image: the clipboard written as a PNG to $1, only its owner can read it; exit
// NO_CLIPBOARD_IMAGE (and no file) when the clipboard holds no image (the box's WRITE_CLIPBOARD_IMAGE).
const WRITE_CLIPBOARD_IMAGE = "osascript -e 'on run argv' -e 'set f to open for access POSIX file (item 1 of argv) with write permission' "
  + "-e 'write (the clipboard as «class PNGf») to f' -e 'close access f' -e 'end run' \"$1\" >/dev/null 2>&1 "
  + '&& [ -s "$1" ] && chmod 600 "$1" && exit 0; rm -f "$1"; exit 1';
const NO_CLIPBOARD_IMAGE = 1;
const READ_IMAGE_MS = 10_000;
// Each dialog's images wait in a folder of their own (mktemp -d, its owner's only), the New agent
// box's prefix, so either sweep clears them: a dialog closed without a start removes its folder,
// a started one stays a day for the new agent (and a lead's children) to read.
const IMAGE_FOLDER_PREFIX = "omnia-images";
// The folders a saved draft points at ($@) are touched first, so the sweep keeps them.
const SWEEP_IMAGE_FOLDERS = `for d in "$@"; do [ -d "$d" ] && touch "$d"; done; `
  + `find "\${TMPDIR:-/tmp}" -maxdepth 1 -type d -name '${IMAGE_FOLDER_PREFIX}.*' -mmin +1440 -exec rm -rf {} + 2>/dev/null; exit 0`;

// A new folder for a dialog's images, or why mktemp could not make one.
/** @returns {Promise<{ status: "success", dir: string } | { status: "error", reason: string }>} */
export const makeImageFolder = async () => {
  const made = await exec("mktemp", ["-d", "-t", IMAGE_FOLDER_PREFIX]).catch(() => null);
  const dir = made?.code === 0 ? String(made.stdout ?? "").trim() : "";
  return dir ? { status: "success", dir } : { status: "error", reason: String(made?.stderr ?? "").trim() || "mktemp failed" };
};

// The clipboard's image as a PNG at file: written, no image there, or failed (with the reason).
/** @param {string} file @returns {Promise<{ status: "success" } | { status: "none" } | { status: "error", reason: string }>} */
export const writeClipboardImage = async (file) => {
  const r = await exec("sh", ["-c", WRITE_CLIPBOARD_IMAGE, "sh", file], { timeout: READ_IMAGE_MS }).catch(() => null);
  if (r?.code === 0) return { status: "success" };
  if (r?.code === NO_CLIPBOARD_IMAGE) return { status: "none" };
  return { status: "error", reason: String(r?.stderr ?? "").trim() || "Reading the clipboard failed or timed out." };
};

// Removes a dialog's image folder: only one mktemp made with this prefix.
/** @param {string} dir */
export const removeImageFolder = async (dir) => {
  if (!isImageFolder(dir)) return;
  await exec("rm", ["-rf", dir]).catch(() => null);
};

// Image folders older than a day go (the box's sweep does the same where gh44-agents runs), but
// not the ones a saved draft points at.
export const sweepImageFolders = () => {
  if (isDemo() || checking()) return;
  const kept = getDraftImageFolders(readNwDrafts()).filter(isImageFolder);
  void exec("sh", ["-c", SWEEP_IMAGE_FOLDERS, "sh", ...kept]).catch(() => null);
};

// A folder this prefix made: the only kind removed or touched here.
/** @param {string} dir */
const isImageFolder = (dir) => (dir.split("/").pop() ?? "").startsWith(`${IMAGE_FOLDER_PREFIX}.`);

// Whether a saved draft points at a pasted image in the folder.
/** @param {string} dir */
export const isDraftImageFolder = (dir) => getDraftImageFolders(readNwDrafts()).includes(dir);

// Which dropped paths are folders: "folder" or "file" for each, in order.
const CLASSIFY_PATHS = 'for p in "$@"; do if [ -d "$p" ]; then echo d; else echo f; fi; done';
/** @param {string[]} paths @returns {Promise<("file" | "folder")[]>} */
export const readPathKinds = async (paths) => {
  const r = await exec("sh", ["-c", CLASSIFY_PATHS, "sh", ...paths]).catch(() => null);
  const kinds = r?.code === 0 ? String(r.stdout ?? "").split("\n") : [];
  return paths.map((_, i) => (kinds[i] === "d" ? "folder" : "file"));
};

// A repo's worktrees (git worktree list), each with its open space; [] when git can't list them.
/** @param {{ repo: string, main: string | null, spaceRepos: SpaceRepo[] }} params @returns {Promise<NwWorktree[]>} */
export const loadWorktrees = async ({ repo, main, spaceRepos }) => {
  if (isDemo()) return getDemoWorktrees({ repo, spaceRepos });
  if (!main) return [];
  const r = await exec("git", ["worktree", "list", "--porcelain"], { cwd: main, timeout: LIST_MS.git }).catch(() => null);
  if (r?.code !== 0) return [];
  return withWorktreeSpaces({ worktrees: readWorktreeList(String(r.stdout ?? "")), spaces: readLocalSpaces() });
};

// One line per local branch, newest first (model readBranchList).
const BRANCH_FORMAT = "%(HEAD)%09%(worktreepath)%09%(refname:short)";
// The branches a repo's main checkout is on and can switch to; throws with git's reason.
/** @param {{ main: string | null }} params @returns {Promise<import("../model/newWork.js").NwBranches>} */
export const loadBranches = async ({ main }) => {
  if (isDemo()) return getDemoBranches();
  if (!main) throw new Error("its main checkout is unknown");
  const r = await exec("git", ["for-each-ref", "--sort=-committerdate", `--format=${BRANCH_FORMAT}`, "refs/heads"], { cwd: main, timeout: LIST_MS.git });
  if (r.code !== 0) throw new Error(String(r.stderr ?? "").trim() || "git could not list branches");
  return readBranchList(String(r.stdout ?? ""));
};

// The # list: a repo's open PRs, then its issues (gh, in its folder); an error only when gh lists neither.
/** @param {{ repo: string, folder: string }} params @returns {Promise<{ status: "error" } | { status: "success", items: import("../lib/agents/triggers.js").TriggerItem[] }>} */
export const loadLinks = async ({ repo, folder }) => {
  if (isDemo()) return { status: "success", items: getDemoLinks(repo) };
  /** @param {"pr" | "issue"} kind */
  const list = (kind) => exec("gh", [kind, "list", "--limit", LINK_LIMIT, "--json", LINK_FIELDS], { cwd: folder, timeout: LIST_MS.links }).catch(() => null);
  const [prs, issues] = await Promise.all([list("pr"), list("issue")]);
  if (prs?.code !== 0 && issues?.code !== 0) return { status: "error" };
  return { status: "success", items: readLinkList({ prs: prs?.code === 0 ? String(prs.stdout ?? "") : "", issues: issues?.code === 0 ? String(issues.stdout ?? "") : "" }) };
};

// The dialog closed (Cancel, ×, esc or Start): forget its overlay id if it is still this one.
/** @param {string | null} id */
export const forgetNewWork = (id) => {
  if (readStore("nwOverlay") === id) writeStore({ name: "nwOverlay", value: null });
};

// ── Starting ──

/**
 * @typedef {{ text: string, prompt?: string | null, choice: NwChoice, lead: string | null, branch?: string | null, name?: string | null,
 *   spaceRepos?: SpaceRepo[], worktrees?: NwWorktree[], repo?: string, tokens?: import("../lib/agents/newAgent.js").SavedToken[], draftId?: string | null, mainFolder?: string | null }} StartParams
 */

/** @param {StartParams} params @returns {StartRequest} */
const toRequest = ({ text, prompt = null, choice, lead, branch = null, name = null, spaceRepos = [], worktrees = [] }) => {
  const now = Date.now();
  salt += 1;
  const place = /** @type {NwPlace | null} */ (readStore("nwPlace") ?? null);
  return { id: getStartNonce({ now, salt: salt * 7919 + Math.random() * 1e6 }), at: now, text: text.trim(), prompt, choice, lead, branch, name: name?.trim() || null, spaceRepos, worktrees, place };
};

// Start in the dialog: queue the start for the tab row (the dialog closes now; the start outlives
// it), keep the [where] pick in the menu's Recent, clear the draft (a saved one leaves the rail).
/** @param {StartParams} params */
export const requestStart = (params) => {
  const { choice, repo = AUTO_REPO, tokens = [], draftId = null } = params;
  const request = toRequest(params);
  const now = request.at;
  writeStore({ name: "nwPlace", value: null });
  void rememberTokens({ repo, tokens });
  const queue = /** @type {StartRequest[]} */ (readStore("nwStart") ?? []).filter((r) => now - r.at < WAIT_MS);
  writeStore({ name: "nwStart", value: [...queue, request] });
  if (choice.type !== "child") writeStore({ name: "nwWhere", value: addRecentWhere({ recent: readStore("nwWhere"), value: getWhereValue(choice) }) });
  // A started draft leaves the rail.
  if (draftId) writeStore({ name: "nwDrafts", value: removeDraft({ drafts: readNwDrafts(), id: draftId }) });
  run("gh44-desk.startWork");
};

// ── Drafts ──

/** @returns {import("../model/newWork.js").NwDraft[]} */
export const readNwDrafts = () => /** @type {any[]} */ (readStore("nwDrafts") ?? []);

// Saves a draft (new, or over its older copy).
/** @param {import("../model/newWork.js").NwDraft} draft */
export const writeNwDraft = (draft) => {
  writeStore({ name: "nwDrafts", value: saveDraft({ drafts: readNwDrafts(), draft }) });
};

// Deletes a draft and returns it, for the rail's own Undo (a toast would sit under the dialog).
/** @param {string} id */
export const deleteNwDraft = (id) => {
  const draft = readNwDrafts().find((d) => d.id === id) ?? null;
  if (draft) writeStore({ name: "nwDrafts", value: removeDraft({ drafts: readNwDrafts(), id }) });
  return draft;
};

/** @param {import("../model/newWork.js").NwDraft} draft */
export const restoreNwDraft = (draft) => writeStore({ name: "nwDrafts", value: saveDraft({ drafts: readNwDrafts(), draft }) });

// The tab row's command: take every queued start and run each in its own task.
/** @param {{ cx: any }} params */
export const runQueuedStarts = ({ cx }) => {
  const queue = /** @type {StartRequest[]} */ (readStore("nwStart") ?? []);
  if (queue.length === 0) return;
  writeStore({ name: "nwStart", value: [] });
  for (const request of queue) {
    cx.spawn(async (/** @type {any} */ cx) => {
      try {
        await (isDemo() ? startDemo({ request, cx }) : startLive({ request, cx }));
      } catch (error) {
        showToast({ text: `Could not start ${getWorkName({ name: request.name, text: request.text })}: ${firstLine(error)}` });
      }
    });
  }
};

/** @param {unknown} error */
const firstLine = (error) => String(error instanceof Error ? error.message : error).trim().split("\n")[0];

// The plan for a request, with what it needs from Herdr: the space, the lead and its folder, the brief.
/** @param {StartRequest} request */
const readPlan = async (request) => {
  const world = readWorld();
  const deskSpace = world.spaces.find((s) => s.id === request.choice.space) ?? null;
  const space = deskSpace ? { id: deskSpace.id, name: deskSpace.name, branch: deskSpace.branch, machine: deskSpace.machine, folder: readSpaceFolder(deskSpace.id) } : null;
  const leadMember = request.choice.type === "child" ? getMember({ world, id: request.lead }) : null;
  const lead = leadMember ? { id: leadMember.id, name: leadMember.name, space: leadMember.space, cwd: readCwd(leadMember.id) } : null;
  const brief = request.choice.type === "lead" ? await readBrief() : null;
  const plan = getStartPlan({
    text: request.text, prompt: request.prompt ?? null, choice: request.choice, space, lead, nonce: request.id, brief,
    branch: request.branch ?? null, spaceRepos: request.spaceRepos ?? [], worktrees: request.worktrees ?? [], workName: request.name ?? null,
  });
  const spaceName = plan.kind === "child" ? world.spaces.find((s) => s.id === lead?.space)?.name ?? null : space?.name ?? null;
  return { plan, spaceName, folder: space?.folder ?? null };
};

// Each local space with the folder it works in (model getSpaceFolder): where its first terminal
// works, not the folder Herdr keeps for it.
/** @returns {{ id: string, folder: string | null }[]} */
const readLocalSpaces = () => {
  const shown = /** @type {any[]} */ (panes() ?? []).map((p) => {
    const address = p.terminal ?? null;
    return { tab: String(p.tab), cwd: address ? readCwd(address) : null };
  });
  return /** @type {any[]} */ (spaces() ?? []).filter((s) => !s.machine).map((s) => ({ id: String(s.id), folder: getSpaceFolder({ space: s, panes: shown }) }));
};

// A space's folder: a local one's as readLocalSpaces finds it, another machine's as Herdr keeps it.
/** @param {string} id @returns {string | null} */
const readSpaceFolder = (id) => {
  const local = readLocalSpaces().find((s) => s.id === id);
  if (local) return local.folder;
  const folder = /** @type {any[]} */ (spaces() ?? []).find((s) => s.id === id)?.folder;
  return typeof folder === "string" && folder ? folder : null;
};

// A terminal's folder: hc's cwd, else its pane's.
/** @param {string} address @returns {string | null} */
const readCwd = (address) => {
  const t = /** @type {any[]} */ (terminals() ?? []).find((x) => x.address === address);
  if (typeof t?.cwd === "string" && t.cwd) return t.cwd;
  const p = /** @type {any[]} */ (panes() ?? []).find((x) => x.terminal === address);
  return typeof p?.cwd === "string" && p.cwd ? p.cwd : null;
};

// The lead brief gh44-agents ships; null falls back to leads.js's short one.
const readBrief = async () => {
  try {
    return await readTextFile(`${appHome()}/${LEAD_BRIEF}`);
  } catch (error) {
    console.log(`gh44-desk: no lead brief, the short one goes: ${error}`);
    return null;
  }
};

/** @param {{ command: "omnia-work" | "omnia-child", option: string }} params */
const hasOption = async ({ command, option }) => {
  const key = `${command} ${option}`;
  // Only a yes is kept: an updated CLI counts at once.
  if (optionSupport[key]) return true;
  const r = await exec("zsh", ["-lc", HAS_OPTION, command, option], { timeout: CLI_MS.check }).catch(() => null);
  optionSupport[key] = r?.code === 0;
  return optionSupport[key];
};

// Runs the plan. Resolves with what finds its agent, or throws with the CLI's reason.
/** @param {{ plan: StartPlan, nonce: string, known: string[], claudeArgs: string[] }} params @returns {Promise<import("../model/newWork.js").StartMatch & { hasLabels: boolean }>} */
const launch = async ({ plan, nonce, known, claudeArgs }) => {
  switch (plan.kind) {
    case "work": {
      const hasLabels = await hasOption({ command: "omnia-work", option: LABEL_OPTION });
      const r = await exec("zsh", ["-lc", START_WORK, "omnia-work", ...getCliArgs({ plan, hasLabels, claudeArgs })], { timeout: CLI_MS.work });
      if (r.code !== 0) throw new Error(String(r.stderr ?? "").trim() || "omnia-work is not on your PATH");
      return { nonce, known, folder: String(r.stdout ?? "").trim().split("\n")[0]?.trim() || null, hasLabels };
    }
    case "child": {
      if (!plan.cwd) throw new Error("its lead's folder is unknown");
      const hasLabels = await hasOption({ command: "omnia-child", option: LABEL_OPTION });
      const r = await exec("zsh", ["-lc", START_CHILD, "omnia-child", plan.lead, plan.cwd, ...getCliArgs({ plan, hasLabels, claudeArgs })], { timeout: CLI_MS.child });
      if (r.code !== 0) throw new Error(String(r.stderr ?? "").trim() || "omnia-child is not on your PATH");
      return { nonce, known, address: String(r.stdout ?? "").trim().split("\n").pop()?.trim() || null, hasLabels };
    }
    case "tab": {
      const folder = readSpaceFolder(plan.space);
      run("tab.new", { space: plan.space, name: plan.name, argv: ["claude", ...claudeArgs], task: plan.task, focus: false, ...(folder ? { folder } : {}) });
      return { nonce, known, space: plan.space, hasLabels: false };
    }
    case "space": {
      const knownSpaces = /** @type {any[]} */ (spaces() ?? []).map((s) => s.id);
      run("space.new", { name: plan.name, machine: plan.machine, argv: ["claude", ...claudeArgs], task: plan.task, focus: false });
      return { nonce, known, machine: plan.machine, knownSpaces, hasLabels: false };
    }
    default: {
      /** @type {never} */
      const unknownPlan = plan;
      throw new Error(`unknown start plan: ${JSON.stringify(unknownPlan)}`);
    }
  }
};

// The new agent once Desk's world has it as a member (a fresh Claude reports a moment after it
// starts); null when it never shows.
/** @param {{ match: import("../model/newWork.js").StartMatch, cx: any }} params */
const waitForAgent = async ({ match, cx }) => {
  const until = Date.now() + WAIT_MS;
  /** @type {string | null} */
  let address = null;
  while (Date.now() < until) {
    address = address ?? findStarted({ match, terminals: /** @type {any} */ (terminals() ?? []), agents: /** @type {any} */ (agents() ?? []), spaces: /** @type {any} */ (spaces() ?? []) });
    if (address && getMember({ world: readWorld(), id: address })) return address;
    await cx.sleep(WAIT_EVERY_MS);
  }
  return address;
};

const isHaikuOn = () => (/** @type {Record<string, unknown>} */ (readStore("settings") ?? {})).renameWithHaiku !== false;

// Whether Start must ask git or the CLI first (prepareStart).
/** @param {NwChoice} choice */
export const needsPrepare = (choice) => Boolean(choice.mainBranch) || getClaudeArgs(choice).length > 0;

// Before the dialog closes: asks the CLI for the model option, then switches the repo's main checkout to
// the picked branch. git refuses when that would overwrite uncommitted work. null: the start can go;
// else what the form says, and nothing was started or switched.
/** @param {StartParams & { head: string | null }} params @returns {Promise<import("../model/newWork.js").NwRefusal | null>} */
export const prepareStart = async ({ head, ...params }) => {
  const { choice, mainFolder = null } = params;
  if (isDemo()) {
    return choice.mainBranch === DEMO_BLOCKED_BRANCH ? { problem: "switch", text: getSwitchProblemText({ value: DEMO_BLOCKED_BRANCH, head, stderr: DEMO_BLOCKED_ERROR }) } : null;
  }
  if (getClaudeArgs(choice).length > 0) {
    // Never a silent start on another model: an older CLI says so before anything is switched or made.
    const { plan } = await readPlan(toRequest(params));
    if ((plan.kind === "work" || plan.kind === "child") && !(await hasOption({ command: plan.command, option: MODEL_OPTION }))) {
      return { problem: "model", text: NEW_WORK_COPY.modelUnsupported(plan.command) };
    }
  }
  const value = choice.mainBranch;
  if (!value) return null;
  const r = mainFolder
    ? await exec("git", getSwitchArgs(value), { cwd: mainFolder, timeout: SWITCH_MS }).catch((error) => ({ code: 1, stderr: firstLine(error) }))
    : { code: 1, stderr: "its main checkout is unknown" };
  return r.code === 0 ? null : { problem: "switch", text: getSwitchProblemText({ value, head, stderr: String(r.stderr ?? "") }) };
};

/** @param {{ request: StartRequest, cx: any }} params */
const startLive = async ({ request, cx }) => {
  const { plan, spaceName } = await readPlan(request);
  const claudeArgs = getClaudeArgs(request.choice);
  const known = /** @type {any[]} */ (terminals() ?? []).map((t) => t.address);
  const match = await launch({ plan, nonce: request.id, known, claudeArgs });
  showToast({ text: getStartToast({ plan, spaceName, isHaikuOn: isHaikuNaming(request) }) });
  const address = await waitForAgent({ match, cx });
  if (!address) {
    showToast({ text: `${getWorkName({ name: request.name, text: request.text })} started, but Desk did not find it. It shows in the sidebar once it reports.` });
    return;
  }
  // Labels the CLI could not set (an older install, or tab.new and space.new, which take none).
  if (!match.hasLabels) await setLabels({ terminal: address, labels: plan.labels });
  if (request.place) await fileNewTeam({ ...request.place, id: address });
  putOnStage({ id: address });
  cx.notify();
  if (isHaikuNaming(request)) await nameWithHaiku({ address, text: request.text });
};

// Haiku renames the new agent only when the person typed no name (Settings › Rename with Haiku on).
/** @param {StartRequest} request */
const isHaikuNaming = (request) => isHaikuOn() && !request.name;

// Haiku names the new agent from its prompt (gh44-agents autoName): its omnia.name label.
/** @param {{ address: string, text: string }} params */
const nameWithHaiku = async ({ address, text }) => {
  const r = await exec("zsh", ["-lc", 'claude "$@" </dev/null', "claude", ...getNameArgs(text)], { timeout: NAME_MS }).catch(() => null);
  const name = r?.code === 0 ? readNameReply(String(r.stdout ?? "")) : null;
  if (!name || name === getStartName(text)) return;
  await setLabels({ terminal: address, labels: { [NAME_LABEL]: name } });
};

// Demo mode: the comp's start (desk.js startNew) on the demo world, no CLI.
/** @param {{ request: StartRequest, cx: any }} params */
const startDemo = async ({ request, cx }) => {
  const { plan, spaceName } = await readPlan(request);
  const started = /** @type {any[]} */ (readStore("nwDemo") ?? []);
  const address = `${DEMO_ADDRESS_PREFIX}${started.length}`;
  const name = getWorkName({ name: request.name, text: request.text });
  const space = plan.kind === "child" ? getMember({ world: readWorld(), id: plan.lead })?.space ?? null : request.choice.space;
  const terminal = getDemoStartTerminal({ address, nonce: request.id, name, plan, space, lead: plan.kind === "child" ? plan.lead : null, now: Date.now() });
  writeStore({ name: "nwDemo", value: [...started, terminal] });
  if (request.place) await fileNewTeam({ ...request.place, id: address });
  putOnStage({ id: address });
  showToast({ text: getStartToast({ plan, spaceName, isHaikuOn: isHaikuNaming(request) }) });
  cx.notify();
  if (!isHaikuNaming(request)) return;
  await cx.sleep(DEMO_NAME_MS);
  const now = /** @type {any[]} */ (readStore("nwDemo") ?? []);
  writeStore({
    name: "nwDemo",
    value: now.map((t) => (t.address === address ? { ...t, labels: { ...t.labels, [NAME_LABEL]: getDemoHaikuName(request.text) } } : t)),
  });
};
