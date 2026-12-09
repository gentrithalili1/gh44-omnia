// Starting a gh44 skill in a new Claude tab: here, in the background, or in the ticket's worktree.
// Also Ask, the gh44 installs and uninstall, and the Omnia sidebar switch.
import { run, spaces, agents, panes, appHome, home, notify, exec, readTextFile, layout, shared, setShared } from "herdr";
import { OMNIA_ICONS_STORE, OMNIA_ICONS_OPTIONS_STORE, getToggledOmniaIcons, getCrewOptions } from "./crew.js";
import { OMNIA_SIDEBAR_STORE, getSidebarLayout } from "./omnia-sidebar.js";
import { getWorktreesRoot, getWorktreePath } from "./worktree-path.js";
import { getCheckoutFolder, getGh44ReposFolder } from "./gh44-folder.js";
import { moveIssueToInProgress } from "./linear.js";
import { shouldMoveIssue, shortSkill, getAskPrompt, isValidSkillName, ASK_ACTION } from "./settings.js";
import { lastLines } from "./find-program.js";
import { toMessage } from "./guards.js";

async function startIssue(issue) {
  /** @type {Awaited<ReturnType<typeof moveIssueToInProgress>>} */
  const r = await moveIssueToInProgress(issue).catch((error) => ({ status: /** @type {const} */ ("error"), reason: /** @type {const} */ ("failed"), message: toMessage(error) }));
  if (r.status === "success") {
    notify({ title: `${issue.identifier} moved to ${r.state}`, level: "info" });
    return;
  }
  const body = r.reason === "auth" ? "Add your Linear API key in the Omnia panel's ⚙ settings." : r.message;
  notify({ title: `Could not move ${issue.identifier} to In Progress`, body, level: "warning" });
}

// Whether the gh44 Herdr themes are in Herdr's themes folder. null: couldn't check.
/** @returns {Promise<boolean | null>} */
export async function loadHasGh44Theme() {
  try {
    return (await exec("test", ["-f", `${appHome()}/themes/gh44-dark.json`])).code === 0;
  } catch {
    return null;
  }
}

const GITHUB_OWNER_URL = "https://github.com/gentrithalili1";
const CLONE_TIMEOUT_MS = 60_000;
const BRAIN_INSTALL_TIMEOUT_MS = 600_000;

/** @typedef {{ status: "success" } | { status: "failed", reason: "clone" | "install", message?: string }} InstallOutcome */
/** @type {Record<"clone" | "install", string>} */
export const INSTALL_ERRORS = {
  clone: "git clone failed. Check your network and GitHub access.",
  install: "The install failed.",
};

// Where this mod links to; null for a copy, as the gallery installs it.
/** @returns {Promise<string | null>} */
async function loadModLink() {
  const link = await exec("readlink", [`${appHome()}/mods/gh44-omnia`]);
  return link.code === 0 ? link.stdout : null;
}

// Whether this mod is linked from a gh44-omnia checkout (install.sh), so its uninstall.sh is known.
// null: couldn't check.
/** @returns {Promise<boolean | null>} */
export async function loadIsLinked() {
  try {
    return getCheckoutFolder(await loadModLink()) !== null;
  } catch {
    return null;
  }
}

// Clones a gh44 repo next to the gh44-omnia checkout, or into ~/.herdr/gh44 without one. A clone already there is reused.
/** @param {{ name: "gh44-theme" | "gh44-brain" }} params @returns {Promise<{ status: "success", folder: string } | InstallOutcome>} */
async function cloneGh44Repo({ name }) {
  const parent = getGh44ReposFolder({ linkTarget: await loadModLink(), home: home() });
  const folder = `${parent}/${name}`;
  if ((await exec("test", ["-d", `${folder}/.git`])).code === 0) return { status: "success", folder };
  const clone = await exec("sh", ["-c", 'mkdir -p "$(dirname "$1")" && git clone -q "$0" "$1"', `${GITHUB_OWNER_URL}/${name}.git`, folder], { timeout: CLONE_TIMEOUT_MS });
  return clone.code === 0 ? { status: "success", folder } : { status: "failed", reason: "clone", message: lastLines(clone.stderr) };
}

// gh44-theme: cloned, then its Herdr themes copied into Herdr's themes folder.
/** @returns {Promise<InstallOutcome>} */
export async function installGh44Theme() {
  try {
    const repo = await cloneGh44Repo({ name: "gh44-theme" });
    if (repo.status === "failed") return repo;
    if (!("folder" in repo)) return { status: "failed", reason: "clone" };
    const copy = await exec("sh", ["-c", 'mkdir -p "$1" && cp "$0"/herdr/*.json "$1"/', repo.folder, `${appHome()}/themes`]);
    return copy.code === 0 ? { status: "success" } : { status: "failed", reason: "install", message: lastLines(copy.stderr) };
  } catch (error) {
    return { status: "failed", reason: "install", message: String(error) };
  }
}

// gh44-brain: cloned, then its install.sh links the skills into ~/.claude.
/** @returns {Promise<InstallOutcome>} */
export async function installGh44Brain() {
  try {
    const repo = await cloneGh44Repo({ name: "gh44-brain" });
    if (repo.status === "failed") return repo;
    if (!("folder" in repo)) return { status: "failed", reason: "clone" };
    const install = await exec("bash", [`${repo.folder}/install.sh`], { cwd: repo.folder, timeout: BRAIN_INSTALL_TIMEOUT_MS });
    return install.code === 0 ? { status: "success" } : { status: "failed", reason: "install", message: lastLines(install.stderr || install.stdout) };
  } catch (error) {
    return { status: "failed", reason: "install", message: String(error) };
  }
}

/** @typedef {{ status: "started" } | { status: "failed", reason: "notLinked" | "start", message?: string }} UninstallOutcome */

// gh44-omnia's uninstall.sh, detached: it removes this panel's mod, so it must outlive it.
/** @returns {Promise<UninstallOutcome>} */
export async function uninstallGh44Omnia() {
  try {
    const folder = getCheckoutFolder(await loadModLink());
    if (!folder) return { status: "failed", reason: "notLinked" };
    const start = await exec("sh", ["-c", 'nohup bash "$0" >/dev/null 2>&1 &', `${folder}/uninstall.sh`]);
    return start.code === 0 ? { status: "started" } : { status: "failed", reason: "start", message: lastLines(start.stderr) };
  } catch (error) {
    return { status: "failed", reason: "start", message: String(error) };
  }
}

// Settings › General › Icons' "Use Omnia icons": flips it for every mod that draws agents (crew.js).
export function toggleOmniaIcons() {
  setShared(OMNIA_ICONS_STORE, getToggledOmniaIcons(shared(OMNIA_ICONS_STORE)));
}

// The Omnia icons dialog's options: the patch over what is saved.
/** @param {Partial<import("./crew.js").CrewOptions>} patch */
export function setCrewOptions(patch) {
  setShared(OMNIA_ICONS_OPTIONS_STORE, { ...getCrewOptions(shared(OMNIA_ICONS_OPTIONS_STORE)), ...patch });
}

// Puts the omnia or Herdr's own mods in the shown layout's sidebar blocks, and keeps the choice.
/** @param {boolean} isOmnia */
export function setOmniaSidebar(isOmnia) {
  const next = getSidebarLayout({ layout: layout(), isOmnia });
  if (next) run("layout.set", { layout: next });
  setShared(OMNIA_SIDEBAR_STORE, isOmnia);
}

// The skills in ~/.claude/skills: its folders and symlinks, not plain files.
// [] when the folder doesn't exist; null when it couldn't be listed (unknown, keep the defaults).
/** @returns {Promise<string[] | null>} */
export async function loadInstalledSkills() {
  const folder = `${home()}/.claude/skills`;
  try {
    if ((await exec("test", ["-e", folder])).code !== 0) return [];
    const r = await exec("find", [folder, "-mindepth", "1", "-maxdepth", "1", "(", "-type", "d", "-o", "-type", "l", ")"]);
    if (r.code !== 0) return null;
    return r.stdout.split("\n").map((path) => path.trim().split("/").pop()).filter((name) => name && !name.startsWith("."));
  } catch {
    return null;
  }
}

// Lists a checkout's .claude/skills folders (one per line, "skills/<name>/") and .claude/commands/*.md.
const LIST_REPO_SKILLS = 'cd "$0/.claude" 2>/dev/null || exit 0; for p in skills/*/ commands/*.md; do [ -e "$p" ] && echo "$p"; done; exit 0';
const REPO_SKILL_PATH = /^(?:skills\/([^/]+)\/|commands\/([^/]+)\.md)$/;

// The repo's own skills and commands, from the checkout holding folder (a worktree has its own).
// [] when it has none or folder is not in a repo; null when they couldn't be listed.
/** @param {{ folder: string | null | undefined, machine?: string }} params @returns {Promise<string[] | null>} */
export async function loadRepoSkills({ folder, machine }) {
  if (!folder) return [];
  try {
    const top = await exec("git", ["rev-parse", "--show-toplevel"], { cwd: folder, on: machine });
    if (top.code !== 0) return [];
    const r = await exec("sh", ["-c", LIST_REPO_SKILLS, top.stdout.trim()], { on: machine });
    if (r.code !== 0) return null;
    const names = r.stdout.split("\n").map((line) => line.trim().match(REPO_SKILL_PATH)).map((m) => m?.[1] ?? m?.[2]);
    return [...new Set(names.filter((name) => typeof name === "string" && isValidSkillName(name)))];
  } catch {
    return null;
  }
}

// A space already working on this branch, other than the shown one.
export const findSpaceOnBranch = (branch) => (branch ? spaces().find((s) => !s.active && s.branch === branch) ?? null : null);

// Most urgent first, like Herdr's own space and tab status.
const STATUS_RANK = { blocked: 0, done: 1, working: 2, idle: 3 };

// The agent working on an item: in a tab this panel named after it ("THU-123 plan",
// "#123 code-review"), or anywhere in a space on its branch. The most urgent one wins.
export function findAgentFor({ label, branch }) {
  const branchSpaces = new Set(spaces().filter((s) => branch && s.branch === branch).map((s) => s.id));
  // A pane checked out on the branch too: a lead's child in its worktree sits in the lead's tab.
  const branchPanes = new Set(panes().filter((p) => branch && p.branch === branch).map((p) => p.pane));
  const matches = agents().filter((a) => a.tab_name?.startsWith(`${label} `) || branchSpaces.has(a.space) || branchPanes.has(a.pane));
  return matches.sort((a, b) => (STATUS_RANK[a.status] ?? 9) - (STATUS_RANK[b.status] ?? 9) || b.seq - a.seq)[0] ?? null;
}

// Its own pane, so a child in a lead's tab gets the focus, not the lead.
export function focusAgent(agent) {
  if (agent.pane) {
    run("pane.focus", { pane: agent.pane });
    return;
  }
  run("space.select", { id: agent.space });
  run("tab.select", { id: agent.tab });
}

// target: { ref (what the skill gets), prRef? (for PR skills), label (tab name prefix),
//   branch?, folderName? (a new worktree's folder, else the branch's), folder?, main? (the repo's main checkout), worktree? (an existing checkout of the branch),
//   space? (a space already open on the branch), issue? (the Linear issue, for its status) }
// role (settings.js getSkillRole): a review skill gets prRef, a work skill moves a not started ticket.
// isBackground: open the tab without switching to it (reviews). isWorktree: in the ticket's worktree.
// shouldMoveToInProgress: the Linear setting that lets a work skill move the ticket.
// Ask runs as startAsk. Resolves once a new worktree's branch is ready and its dialog is open.
// From the New agent box: prompt is the task as edited there, space the space picked for a new tab.
// isPromptLater: Claude starts with no prompt (the box pastes images first, then sends the task).
// Resolves with the folder Claude opened in (the box finds that agent by it), null when none started.
/**
 * @param {{ skill: string, target: { ref: string, label: string } & Record<string, any>, role?: import("./settings.js").SkillRole, isWorktree?: boolean, isBackground?: boolean,
 *   shouldMoveToInProgress?: boolean, prompt?: string | null, isPromptLater?: boolean, space?: string | null }} params
 */
export async function startSkill({ skill, target, role = "other", isWorktree = false, isBackground = false, shouldMoveToInProgress = true, prompt: edited = null, isPromptLater = false, space: pickedSpace = null }) {
  if (skill === ASK_ACTION) {
    startAsk(target);
    return null;
  }
  const ref = role === "review" && target.prRef ? target.prRef : target.ref;
  const prompt = isPromptLater ? "" : edited || `/${skill} ${ref}`;
  const claude = prompt ? ["claude", prompt] : ["claude"];
  const name = `${target.label} ${shortSkill(skill)}`;
  const space = spaces().find((s) => (pickedSpace ? s.id === pickedSpace : s.active));
  if (shouldMoveIssue({ isOn: shouldMoveToInProgress, role, issue: target.issue })) void startIssue(target.issue);
  if (isWorktree && target.space) {
    run("tab.new", { name, space: target.space, folder: target.worktree, argv: claude, focus: !isBackground });
    return target.worktree ?? null;
  }
  // An existing worktree needs no main checkout; a new one is made from it.
  if (isWorktree && (target.worktree || (target.branch && target.main))) {
    return startInWorktree({ target, name, prompt });
  }
  // A review with no space picked: the repo's main checkout, in its space or a new one there.
  const reviewFolder = role === "review" && !pickedSpace && !target.folder ? target.main ?? null : null;
  if (reviewFolder) {
    openFolderTab({ name, folder: reviewFolder, argv: claude, focus: !isBackground });
    if (isBackground) notify({ title: `Started ${name}`, body: "Running in the background. Herdr tells you when it needs you or is done.", level: "info" });
    return reviewFolder;
  }
  run("tab.new", { name, space: space?.id, argv: claude, focus: !isBackground, ...(target.folder && !pickedSpace ? { folder: target.folder } : {}) });
  if (isBackground) notify({ title: `Started ${name}`, body: "Running in the background. Herdr tells you when it needs you or is done.", level: "info" });
  return (target.folder && !pickedSpace ? target.folder : space?.folder) ?? null;
}

// Ask: Claude reads the PR (its URL) or ticket (its ID) in a new tab here, in front, and waits.
// It never moves the ticket or asks where to run.
/** @param {{ label: string }} target */
export const getAskTabName = (target) => `${target.label} ${ASK_ACTION}`;

// Shows the tab with this name: the shown space's first, else another space's, switching to it.
/** @param {string} name */
export function selectTabNamed(name) {
  const all = spaces();
  const space = [...all.filter((s) => s.active), ...all.filter((s) => !s.active)].find((s) => s.tabs.some((t) => t.name === name));
  const tab = space?.tabs.find((t) => t.name === name);
  if (!space || !tab) return;
  if (!space.active) run("space.select", { id: space.id });
  run("tab.select", { id: tab.id });
}

// The space open on a repo folder: one rooted there, else one with a pane in it. null: none.
/** @param {string | null | undefined} folder */
export const findRepoSpace = (folder) => {
  if (!folder) return null;
  const byFolder = spaces().find((sp) => sp.folder === folder);
  if (byFolder) return byFolder.id;
  const tab = panes().find((p) => p.cwd === folder)?.tab;
  return spaces().find((sp) => sp.tabs.some((tb) => tb.id === tab))?.id ?? null;
};

// A new Claude tab in a repo folder, in that repo's space: a new space there when none is open.
// No folder: a tab in the shown space.
/** @param {{ name: string, folder?: string | null, argv: string[], focus: boolean }} params */
export function openFolderTab({ name, folder, argv, focus }) {
  const space = findRepoSpace(folder);
  if (folder && !space) {
    run("space.new", { folder, tab: name, argv, focus });
    return;
  }
  run("tab.new", { name, argv, focus, space: space ?? spaces().find((s) => s.active)?.id, ...(folder ? { folder } : {}) });
}

/** @param {{ ref: string, label: string, folder?: string | null, main?: string | null }} target */
function startAsk(target) {
  openFolderTab({ name: getAskTabName(target), folder: target.folder ?? target.main, argv: ["claude", getAskPrompt(target.ref)], focus: true });
}

const GIT_FETCH_TIMEOUT_MS = 120_000;
const GIT_WORKTREE_ADD_TIMEOUT_MS = 600_000;
const DEFAULT_BASE = "origin/main";
// Numbered folders tried after a leftover one (thu-1, thu-1-2, ...) before giving up.
const MAX_WORKTREE_PATH_ATTEMPTS = 10;

/** @param {{ stderr: string, stdout: string }} r */
const gitError = (r) => (r.stderr || r.stdout).trim().split("\n").at(-1) ?? "";

// The first free folder for a worktree named name. null: all taken, or no usable worktrees folder.
/** @param {{ main: string, name: string }} params @returns {Promise<string | null>} */
async function findFreeWorktreePath({ main, name }) {
  const root = getWorktreesRoot({ settingsText: await readTextFile(`${appHome()}/settings.json`), userHome: home() });
  if (!root) return null;
  const repo = main.split("/").filter(Boolean).at(-1) ?? "repo";
  for (let attempt = 0; attempt < MAX_WORKTREE_PATH_ATTEMPTS; attempt += 1) {
    const path = getWorktreePath({ root, repo, name, attempt });
    if ((await exec("test", ["-e", path])).code !== 0) return path;
  }
  return null;
}

// A ticket's new worktree, always made from the main checkout on the fresh remote default branch,
// wherever the panel was opened from: a new branch starts there, an existing one gets it merged in.
// The folder goes where Herdr keeps worktrees; a leftover folder there is skipped, never deleted.
// Then a space opens in it; its first tab prepares the worktree and starts Claude.
// An existing checkout of the branch is reused as is. Resolves with the worktree's folder, null when it failed.
/** @returns {Promise<string | null>} */
async function startInWorktree({ target, name, prompt }) {
  const script = `${appHome()}/mods/gh44-omnia/start-worktree.sh`;
  const { main, branch } = target;
  if (target.worktree) {
    run("space.new", { folder: target.worktree, tab: name, argv: ["bash", script, prompt] });
    return target.worktree;
  }
  /** @param {string} body */
  const fail = (body) => notify({ title: `Could not create the ${target.label} worktree`, body, level: "warning" });
  try {
    const fetched = await exec("git", ["fetch", "-q", "origin"], { cwd: main, timeout: GIT_FETCH_TIMEOUT_MS });
    if (fetched.code !== 0) notify({ title: "Could not fetch origin", body: `Starting from the last fetched main. ${gitError(fetched)}`, level: "warning" });
    const base = (await exec("git", ["symbolic-ref", "-q", "--short", "refs/remotes/origin/HEAD"], { cwd: main })).stdout.trim() || DEFAULT_BASE;
    const path = await findFreeWorktreePath({ main, name: target.folderName ?? branch });
    if (!path) {
      fail("No free folder for it in Herdr's worktrees folder (settings.json worktrees.directory).");
      return null;
    }
    const hasBranch = (await exec("git", ["show-ref", "-q", "--verify", `refs/heads/${branch}`], { cwd: main })).code === 0;
    const add = hasBranch ? ["worktree", "add", path, branch] : ["worktree", "add", "--no-track", "-b", branch, path, base];
    const added = await exec("git", add, { cwd: main, timeout: GIT_WORKTREE_ADD_TIMEOUT_MS });
    if (added.code !== 0) {
      fail(gitError(added));
      return null;
    }
    if (hasBranch) {
      const merged = await exec("git", ["merge", "--no-edit", base], { cwd: path });
      if (merged.code !== 0) {
        await exec("git", ["merge", "--abort"], { cwd: path });
        notify({ title: `${branch} is not up to date`, body: `Merging ${base} conflicted, so it was left as is.`, level: "warning" });
      }
    }
    run("space.new", { folder: path, tab: name, argv: ["bash", script, prompt, "--prepare"] });
    return path;
  } catch (error) {
    fail(toMessage(error));
    return null;
  }
}
