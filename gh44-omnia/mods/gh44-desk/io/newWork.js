// New work at work (model/newWork.js, slice 6.1): open the dialog with its preselection, queue a
// start for the tab row, and run it there: omnia-work, omnia-child, or Herdr's tab.new and
// space.new; find the new agent, label and name it, open its team's tab next to the current one
// (a child joins its lead's tab), then let Haiku name it. Demo mode never runs a CLI: the started
// agent joins the demo world (omnia.desk.nwDemo). It also reads what the dialog's lists show: the
// repos folder (omnia-work --list-repos), each open space's repo, a repo's worktrees and its open PRs
// and issues (gh). Thin.
import { run, exec, openOverlay, closeOverlay, terminals, agents, spaces, panes, readTextFile, appHome, checking } from "herdr";
import {
  getPreselection, getStartPlan, getCliArgs, getStartNonce, getStartName, getStartToast, findStarted, addRecent,
  getDemoStartTerminal, getDemoHaikuName, NAME_LABEL, addRecentWhere, getWhereValue, readSpaceRepos, withWorktreeSpaces,
  getDemoSpaceRepos, getDemoWorktrees, getDemoLinks, DEMO_LISTED, DEMO_REPOS_FOLDER,
} from "../model/newWork.js";
import { readWorktreeList, readNewAgentSettings } from "../lib/agents/newAgent.js";
import { readLinkList } from "../lib/agents/triggers.js";
import { getNameArgs, readNameReply } from "../lib/agents/newAgent.js";
import { getMember } from "../model/world.js";
import { getActiveTab } from "../model/tabs.js";
import { readStore, writeStore } from "./shared.js";
import { readWorld, isDemo } from "./live.js";
import { putOnStage } from "./stage.js";
import { setLabels } from "./hc.js";
import { showToast } from "./toasts.js";

/** @typedef {import("../model/newWork.js").NwChoice} NwChoice */
/** @typedef {import("../model/newWork.js").StartPlan} StartPlan */
/** @typedef {import("../model/newWork.js").SpaceRepo} SpaceRepo */
/** @typedef {import("../model/newWork.js").NwWorktree} NwWorktree */
/**
 * @typedef {{ id: string, at: number, text: string, choice: NwChoice, lead: string | null, branch?: string | null,
 *   spaceRepos?: SpaceRepo[], worktrees?: NwWorktree[] }} StartRequest
 */

// The dialog: 760 wide (desk.css #nwDlg). Herdr centers a dialog, and the comp puts it 14vh from
// the top of a 922px window, so the overlay is taller than the panel and the panel sits at its
// top; the room below holds the / and @ picker. Its own frame, so the whole panel pops (A5).
const DIALOG_BOX = { width: 760, height: 664 };
// omnia-child runs as if from the lead's terminal (gh44-agents starts.js START_CHILD).
const START_CHILD = 'lead=$1 cwd=$2; shift 2; cd "$cwd" || exit 1; export HC_TERMINAL_ID=$lead; exec omnia-child --notify-lead "$@"';
const START_WORK = 'exec omnia-work "$@"';
// Does the installed CLI take --label (05 §5: the live install gets it only after a merge)?
const HAS_LABEL = '"$0" --help 2>/dev/null | grep -q -- "--label <k=v>"';
const CLI_MS = { work: 180_000, child: 120_000, check: 10_000 };
// Looking for the new agent: how often and how long; a new worktree may install first.
const WAIT_EVERY_MS = 400;
const WAIT_MS = 120_000;
// The lists' reads: omnia-work --list-repos (a login shell, for its PATH), git, gh.
const LIST_MS = { repos: 10_000, git: 10_000, links: 15_000 };
const LIST_REPOS = 'exec omnia-work --list-repos';
// One line per folder: its top level and git common dir, or an empty line where there is no repo.
const READ_SPACE_REPOS = 'for f; do t=$(git -C "$f" rev-parse --show-toplevel 2>/dev/null) && c=$(git -C "$f" rev-parse --path-format=absolute --git-common-dir 2>/dev/null) && printf "%s\\t%s\\n" "$t" "$c" || echo; done';
const LINK_LIMIT = "30";
const LINK_FIELDS = "number,title,state,url";
// Haiku's naming call, and the demo world's stand-in delay (desk.js: 1.8s).
const NAME_MS = 60_000;
const DEMO_NAME_MS = 1800;
const LEAD_BRIEF = "mods/gh44-agents/lead-brief.md";
// Demo addresses for started agents: t9<n>, as the comp numbers them.
const DEMO_ADDRESS_PREFIX = "t9";

/** @type {Record<string, boolean>} */
const labelSupport = {};
let salt = 0;

// ── Opening ──

// Opens the dialog (desk.js newWork). lead: from a lead's menu (a child of it); space: from a
// space's menu; text: from a search without results. A dialog already open is replaced in place,
// keeping its choices: the draft and picks live in the store.
/** @param {{ text?: string | null, lead?: string | null, space?: string | null }} [params] */
export const openNewWork = ({ text = null, lead = null, space = null } = {}) => {
  if (checking()) return;
  const world = readWorld();
  const tab = getActiveTab({ tabs: readStore("tabs"), active: readStore("active") });
  const settings = /** @type {Record<string, unknown>} */ (readStore("settings") ?? {});
  const open = readStore("nwOverlay");
  if (!open || lead || space) {
    const pre = getPreselection({
      world, tab, last: readStore("nw"), lead, space,
      defaults: { type: /** @type {string | null} */ (settings.defaultType ?? null), checkout: /** @type {string | null} */ (settings.defaultCheckout ?? null) },
    });
    writeStore({ name: "nw", value: pre.choice });
    writeStore({ name: "nwLead", value: pre.lead });
  }
  if (text) writeStore({ name: "nwDraft", value: text });
  if (open) closeOverlay(String(open));
  const id = openOverlay({ mod: "gh44-desk", kind: "dialog", frame: "none", ...DIALOG_BOX, props: { part: "newWork" } });
  writeStore({ name: "nwOverlay", value: id });
};

// ── The dialog's lists ──

/** @typedef {{ listed: string[], spaceRepos: SpaceRepo[], reposFolder: string | null, recentRepos: string[] }} NwSources */
/** @type {NwSources | null} */
let sourcesSeen = null;
// The New agent box's settings file: its repos folder (omnia-work reads the same one).
const NEW_AGENT_FILE = "hub/new-agent.json";

// What the [where] menu lists: the repos folder's repos and each local space's repo. The last read
// answers at once (sourcesSeen); the dialog reads again on each open.
export const readNwSourcesSeen = () => sourcesSeen;

/** @returns {Promise<NwSources>} */
export const loadNwSources = async () => {
  if (isDemo()) {
    sourcesSeen = { listed: DEMO_LISTED, spaceRepos: getDemoSpaceRepos({ spaces: readWorld().spaces }), reposFolder: DEMO_REPOS_FOLDER, recentRepos: [] };
    return sourcesSeen;
  }
  const local = /** @type {any[]} */ (spaces() ?? []).filter((s) => !s.machine && typeof s.folder === "string" && s.folder)
    .map((s) => ({ id: String(s.id), folder: String(s.folder) }));
  const [repos, git, file] = await Promise.all([
    exec("zsh", ["-lc", LIST_REPOS], { timeout: LIST_MS.repos }).catch(() => null),
    local.length ? exec("sh", ["-c", READ_SPACE_REPOS, "sh", ...local.map((s) => s.folder)], { timeout: LIST_MS.git }).catch(() => null) : null,
    readTextFile(`${appHome()}/${NEW_AGENT_FILE}`).catch(() => null),
  ]);
  const listed = repos?.code === 0 ? String(repos.stdout ?? "").split("\n").map((l) => l.trim()).filter(Boolean) : sourcesSeen?.listed ?? [];
  const spaceRepos = git?.code === 0 ? readSpaceRepos({ spaces: local, stdout: String(git.stdout ?? "") }) : sourcesSeen?.spaceRepos ?? [];
  const settings = readNewAgentSettings(file);
  sourcesSeen = { listed, spaceRepos, reposFolder: settings.reposFolder, recentRepos: settings.recent };
  return sourcesSeen;
};

// A repo's worktrees (git worktree list), each with its open space; [] when git can't list them.
/** @param {{ repo: string, main: string | null, spaceRepos: SpaceRepo[] }} params @returns {Promise<NwWorktree[]>} */
export const loadWorktrees = async ({ repo, main, spaceRepos }) => {
  if (isDemo()) return getDemoWorktrees({ repo, spaceRepos });
  if (!main) return [];
  const r = await exec("git", ["worktree", "list", "--porcelain"], { cwd: main, timeout: LIST_MS.git }).catch(() => null);
  if (r?.code !== 0) return [];
  return withWorktreeSpaces({ worktrees: readWorktreeList(String(r.stdout ?? "")), spaces: /** @type {any[]} */ (spaces() ?? []).filter((s) => !s.machine) });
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

// Start in the dialog: queue the start for the tab row (the dialog closes now; the start outlives
// it), keep the text in Recent and the [where] pick in the menu's Recent, clear the draft.
/**
 * @param {{ text: string, choice: NwChoice, lead: string | null, branch?: string | null, spaceRepos?: SpaceRepo[], worktrees?: NwWorktree[] }} params
 */
export const requestStart = ({ text, choice, lead, branch = null, spaceRepos = [], worktrees = [] }) => {
  const now = Date.now();
  salt += 1;
  /** @type {StartRequest} */
  const request = { id: getStartNonce({ now, salt: salt * 7919 + Math.random() * 1e6 }), at: now, text: text.trim(), choice, lead, branch, spaceRepos, worktrees };
  const queue = /** @type {StartRequest[]} */ (readStore("nwStart") ?? []).filter((r) => now - r.at < WAIT_MS);
  writeStore({ name: "nwStart", value: [...queue, request] });
  writeStore({ name: "nwRecent", value: addRecent({ recent: readStore("nwRecent"), text }) });
  if (choice.type !== "child") writeStore({ name: "nwWhere", value: addRecentWhere({ recent: readStore("nwWhere"), value: getWhereValue(choice) }) });
  writeStore({ name: "nwDraft", value: "" });
  run("gh44-desk.startWork");
};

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
        showToast({ text: `Could not start ${getStartName(request.text)}: ${firstLine(error)}` });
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
  const herdrSpace = /** @type {any[]} */ (spaces() ?? []).find((s) => s.id === request.choice.space) ?? null;
  const deskSpace = world.spaces.find((s) => s.id === request.choice.space) ?? null;
  const space = deskSpace ? { id: deskSpace.id, name: deskSpace.name, branch: deskSpace.branch, machine: deskSpace.machine, folder: herdrSpace?.folder ?? null } : null;
  const leadMember = request.choice.type === "child" ? getMember({ world, id: request.lead }) : null;
  const lead = leadMember ? { id: leadMember.id, name: leadMember.name, space: leadMember.space, cwd: readCwd(leadMember.id) } : null;
  const brief = request.choice.type === "lead" ? await readBrief() : null;
  const plan = getStartPlan({
    text: request.text, choice: request.choice, space, lead, nonce: request.id, brief,
    branch: request.branch ?? null, spaceRepos: request.spaceRepos ?? [], worktrees: request.worktrees ?? [],
  });
  const spaceName = plan.kind === "child" ? world.spaces.find((s) => s.id === lead?.space)?.name ?? null : space?.name ?? null;
  return { plan, spaceName, folder: space?.folder ?? null };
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

/** @param {"omnia-work" | "omnia-child"} command */
const hasLabelOption = async (command) => {
  if (command in labelSupport) return labelSupport[command];
  const r = await exec("zsh", ["-lc", HAS_LABEL, command], { timeout: CLI_MS.check }).catch(() => null);
  labelSupport[command] = r?.code === 0;
  return labelSupport[command];
};

// Runs the plan. Resolves with what finds its agent, or throws with the CLI's reason.
/** @param {{ plan: StartPlan, nonce: string, known: string[] }} params @returns {Promise<import("../model/newWork.js").StartMatch & { hasLabels: boolean }>} */
const launch = async ({ plan, nonce, known }) => {
  switch (plan.kind) {
    case "work": {
      const hasLabels = await hasLabelOption("omnia-work");
      const r = await exec("zsh", ["-lc", START_WORK, "omnia-work", ...getCliArgs({ plan, hasLabels })], { timeout: CLI_MS.work });
      if (r.code !== 0) throw new Error(String(r.stderr ?? "").trim() || "omnia-work is not on your PATH");
      return { nonce, known, folder: String(r.stdout ?? "").trim().split("\n")[0]?.trim() || null, hasLabels };
    }
    case "child": {
      if (!plan.cwd) throw new Error("its lead's folder is unknown");
      const hasLabels = await hasLabelOption("omnia-child");
      const r = await exec("zsh", ["-lc", START_CHILD, "omnia-child", plan.lead, plan.cwd, ...getCliArgs({ plan, hasLabels })], { timeout: CLI_MS.child });
      if (r.code !== 0) throw new Error(String(r.stderr ?? "").trim() || "omnia-child is not on your PATH");
      return { nonce, known, address: String(r.stdout ?? "").trim().split("\n").pop()?.trim() || null, hasLabels };
    }
    case "tab": {
      const folder = /** @type {any[]} */ (spaces() ?? []).find((s) => s.id === plan.space)?.folder;
      run("tab.new", { space: plan.space, name: plan.name, argv: ["claude"], task: plan.task, focus: false, ...(folder ? { folder } : {}) });
      return { nonce, known, space: plan.space, hasLabels: false };
    }
    case "space": {
      const knownSpaces = /** @type {any[]} */ (spaces() ?? []).map((s) => s.id);
      run("space.new", { name: plan.name, machine: plan.machine, argv: ["claude"], task: plan.task, focus: false });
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

// Terminal or Clean for a new agent: Settings › Start in (the last mode picked, or a fixed one).
/** @param {string} address */
const setStartMode = (address) => {
  const settings = /** @type {Record<string, unknown>} */ (readStore("settings") ?? {});
  const mode = settings.startMode === "clean" || settings.startMode === "term" ? settings.startMode : readStore("lastMode");
  writeStore({ name: "modes", value: { ...readStore("modes"), [address]: mode } });
};

const isHaikuOn = () => (/** @type {Record<string, unknown>} */ (readStore("settings") ?? {})).renameWithHaiku !== false;

/** @param {{ request: StartRequest, cx: any }} params */
const startLive = async ({ request, cx }) => {
  const { plan, spaceName } = await readPlan(request);
  const known = /** @type {any[]} */ (terminals() ?? []).map((t) => t.address);
  const match = await launch({ plan, nonce: request.id, known });
  showToast({ text: getStartToast({ plan, spaceName, isHaikuOn: isHaikuOn() }) });
  const address = await waitForAgent({ match, cx });
  if (!address) {
    showToast({ text: `${getStartName(request.text)} started, but Desk did not find it. It shows in the sidebar once it reports.` });
    return;
  }
  // Labels the CLI could not set (an older install, or tab.new and space.new, which take none).
  if (!match.hasLabels) await setLabels({ terminal: address, labels: plan.labels });
  setStartMode(address);
  putOnStage({ id: address });
  cx.notify();
  if (isHaikuOn()) await nameWithHaiku({ address, text: request.text });
};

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
  const name = getStartName(request.text);
  const space = plan.kind === "child" ? getMember({ world: readWorld(), id: plan.lead })?.space ?? null : request.choice.space;
  const terminal = getDemoStartTerminal({ address, nonce: request.id, name, plan, space, lead: plan.kind === "child" ? plan.lead : null, now: Date.now() });
  writeStore({ name: "nwDemo", value: [...started, terminal] });
  setStartMode(address);
  putOnStage({ id: address });
  showToast({ text: getStartToast({ plan, spaceName, isHaikuOn: isHaikuOn() }) });
  cx.notify();
  if (!isHaikuOn()) return;
  await cx.sleep(DEMO_NAME_MS);
  const now = /** @type {any[]} */ (readStore("nwDemo") ?? []);
  writeStore({
    name: "nwDemo",
    value: now.map((t) => (t.address === address ? { ...t, labels: { ...t.labels, [NAME_LABEL]: getDemoHaikuName(request.text) } } : t)),
  });
};
