// Pure, so tests/ can load it.
// New work (03 §2.5 and §4.8, desk.js renderNewWork, newWork, startNew): one field, then a sentence
// "Start in [where] on [checkout] as [type] on [machine]". This module picks what the dialog shows
// when it opens (preselection), the sentence's options, and what Start runs: omnia-work, omnia-child
// (both tagged omnia.start=<nonce>, 05 Q25), or Herdr's tab.new and space.new where the CLIs do not
// reach (a space's current checkout, another machine). It also finds the agent a start made.
// Round 6 brings back what the New agent box (gh44-agents) had: [where] is a repo or an open space,
// searched (Auto, Recent, Open spaces, each machine's spaces, the repos folder); [checkout] lists
// the repo's main checkout and existing worktrees, and a new worktree takes a branch name typed in
// place (a ticket in the task fills it); # in the field lists the repo's open PRs and issues (gh).
// What a repo start runs is the box's own plan (lib/agents/newAgent.js getStartPlan).
// Round 9 brings back the rest of the box: the + menu (files, a folder, an issue or PR, a docs link,
// instructions, the repo's recent tokens), pasted images (each a file, named by path in the prompt:
// lib/agents/handover.js), and pinned repos in [where] (hub/new-agent.json, shared with the box).
import {
  getQuickName, getWorkPromptArgs, getStartPlan as getRepoStartPlan, getChildArgs, getSuggestedBranch, getRepoGroups, getRepoFolder,
  AUTO_REPO, MAIN_CHECKOUT, NEW_WORKTREE, toWorktreeValue, readWorktreeValue,
} from "../lib/agents/newAgent.js";
import { getLeadPrompt } from "../lib/agents/leads.js";
import { getTriggerQuery, getTriggerMatches, overlaps, getShownText } from "../lib/agents/triggers.js";
import { getImageTask, withoutImagePaths } from "../lib/agents/handover.js";
import { getCaretLine } from "../lib/agents/skills.js";
import { isLead } from "./team.js";
import { LOCAL_MACHINE } from "./world.js";
import { getDefaultModelName, getDefaultEffort } from "./claudeDefaults.js";
import { getWaitText } from "./states.js";

// Copy, verbatim from desk.js where the comp has it.
export const NEW_WORK_COPY = {
  title: "New work",
  placeholder: "Fix the #171 review comments in the layout recipe",
  recent: "Recent",
  cancel: "Cancel",
  startButton: "Start",
  close: "Close new work",
  empty: "Describe the work first.",
  newWorktree: "new worktree",
  // The small labels over the line of picks.
  pickLabels: { machine: "Machine", repo: "Repo", space: "Space", checkout: "Checkout", branch: "Branch", type: "Start as" },
  thisComputer: "This computer",
  agent: "Agent",
  lead: "Lead agent",
  underLead: "Under a lead",
  under: "Under",
  auto: "Auto",
  autoHint: "Claude picks",
  newSpace: "a new space",
  mainCheckout: "main checkout",
  leadCheckout: "lead's checkout",
  modelTip: "Model and effort  ⌘J",
  model: "Model",
  effort: "Effort",
  defaultPick: "Default",
  defaultModel: "Default model",
  defaultIs: (/** @type {string} */ name) => `Default (${name})`,
  effortOnly: (/** @type {string} */ effort) => `${effort} effort`,
  defaultHint: "Default uses your Claude setting",
  modelUnsupported: (/** @type {string} */ command) => `The installed ${command} takes no model or effort yet: update it, or pick Default.`,
  searchBranch: "Search branches",
  noBranch: "no branch",
  checkedOut: "checked out",
  newBranch: "new branch",
  newBranchTip: "The new branch's name",
  newBranchMissing: "Name the new branch to start.",
  switchNote: (/** @type {{ branch: string, isNew: boolean, agents: number }} */ { branch, isNew, agents }) => {
    const what = isNew ? `Start makes ${branch} in the main checkout and switches to it.` : `Start switches the main checkout to ${branch}.`;
    return agents === 0 ? what : `${what} ${agents === 1 ? "1 agent already there moves" : `${agents} agents already there move`} with it.`;
  },
  starting: "Starting…",
  switchFailed: (/** @type {{ branch: string, reason: string }} */ { branch, reason }) => `Could not switch the main checkout to ${branch}: ${reason}`,
  switchBlocked: (/** @type {{ branch: string, head: string | null, files: number }} */ { branch, head, files }) => {
    const what = files === 1 ? "1 uncommitted file" : `${files} uncommitted files`;
    return `Can't switch the main checkout${head ? ` from ${head}` : ""} to ${branch}: it would overwrite ${what}. Commit them, pick a new worktree, or ${head ? `stay on ${head}` : "pick another branch"}.`;
  },
  openSpaces: "Open spaces",
  searchWhere: "Search repos and spaces",
  searchType: "Search lead agents",
  noMatch: "No match",
  name: "Name",
  nameOptional: "optional",
  drafts: "Drafts",
  newDraft: "New",
  showDrafts: "Show drafts",
  hideDrafts: "Hide drafts",
  saveDraft: "Save draft",
  draftSaved: "Saved to Drafts",
  draftKept: "The open prompt was kept in Drafts",
  draftDeleted: "Draft deleted",
  deleteDraft: "Delete draft  ⌫",
  draftStatus: (/** @type {string} */ age) => `Draft · saved ${age}`,
  draftSavedNow: "Draft · saved just now",
  checkoutMissing: "The picked checkout has no folder on this computer.",
  draftUndo: "Undo",
  closeConfirm: "Close with an unsaved prompt?",
  discard: "Discard",
  keepWriting: "Keep writing",
  branchPlaceholder: "branch name",
  worktreePlaceholder: "new worktree",
  branchTip: "The new worktree's branch",
  branchMissing: "Name the new worktree's branch to start.",
  forkNote: (/** @type {{ number: string, branch: string }} */ { number, branch }) => `Starts from the code of PR #${number}, fetched from its fork into ${branch}.`,
  forkChildNote: (/** @type {{ number: string }} */ { number }) => `Starts from the default branch, not from PR #${number}: a sub agent can't fetch a fork's PR. Pick Agent or Lead for its code.`,
  forkLinkNote: "Starts from the default branch: the PR's link is no longer in the prompt.",
  notPrNote: (/** @type {{ branch: string }} */ { branch }) => `Not the PR's branch (${branch}): a new branch starts from the default branch.`,
  open: "open",
  linksLoading: "Loading PRs and issues…",
  linksFailed: "gh could not list them: type #number",
  linksNone: "No open PRs or issues",
  linksNoRepo: "Pick a repo for # PRs and issues",
  pinned: "Pinned",
  pin: "Pin",
  unpin: "Unpin",
  addContext: "Add context  ⌘K",
  skills: "Skills  /",
  barHint: "↵ start · ⇧↵ new line",
  barHintFull: "⌘↵ start · ↵ new line",
  fullScreen: "Full screen  ⇧⌘F",
  exitFullScreen: "Exit full screen  ⇧⌘F",
  files: "Files…",
  folder: "Folder…",
  issueOrPr: "Issue or PR…",
  docsLink: "Docs link…",
  instructions: "Instructions…",
  docsTitle: "Docs link",
  instructionsTitle: "Instructions",
  docsHint: "↵ add · esc back",
  instructionsHint: "↵ add · ⇧↵ new line · esc back",
  searchContext: "Search",
  imagesRemote: "Pasted images can't go to another machine: remove them",
  pastedImage: "Pasted image",
  reposFolderUnset: "Not set: Auto cannot pick a repo, [where] lists open spaces only",
};

const NW_TYPES = ["agent", "lead", "child"];
// The checkout picks: a new worktree, the picked space's own checkout (a child: its lead's), the
// repo's main checkout, or one of its worktrees (wt:<folder>).
export const CURRENT_CHECKOUT = "current";
const NW_CHECKOUTS = [NEW_WORKTREE, CURRENT_CHECKOUT, MAIN_CHECKOUT];
// The [where] values: Auto, an open space, a repo by name, a new space on another machine.
export const WHERE_SPACE = "space:";
export const WHERE_REPO = "repo:";
const WHERE_NEW = "new:";
// The type values that pick a lead: child:<address>.
const TYPE_CHILD = "child:";
// Labels Desk puts on an agent it starts: the start's nonce (how Desk finds it, Q25) and its name
// (team.js reads omnia.name first, so the tab is named from the prompt at once).
export const START_LABEL = "omnia.start";
export const NAME_LABEL = "omnia.name";
export const ROLE_LABEL = "omnia.role";
export const LEAD_ROLE = "lead";
// hc names: 1-32 of a-z 0-9 - _ (omnia-child slugs a name the same way).
const HC_NAME_MAX = 32;
// The branch pick that makes one, typed in place as a new worktree's is; a start carries it as
// new:<branch> (":" is never in a branch's name).
export const NEW_BRANCH = "new:";
// A typed branch name: git's forbidden characters and runs go to "-".
const BRANCH_BAD = /[^A-Za-z0-9._/-]+/g;
// A name git takes as it is (a PR's feat/#12+x or fix--y), in characters no shell reads: kept, or a
// new worktree would make another branch, from the default one.
const BRANCH_GOOD = /^(?!.*(?:\.\.|\/\/|\/\.|\.lock(?:\/|$)))[\p{L}\p{N}_][\p{L}\p{N}._/#+@=,-]*(?<![/.-])$/u;

/**
 * keptCheckout: your last checkout pick, while the row you clicked filled in another; the next open uses it.
 * keptPlace: the same for where it works, while a PR filled in its repo.
 * model, effort: Claude's, for this start only; null or unset: your Claude setting. No open remembers them.
 * mainBranch: the branch Start switches the main checkout to (new:<branch>: makes it); null or unset: the one it is on.
 * @typedef {{ space: string | null, repo?: string | null, checkout: string, type: string, machine: string, keptCheckout?: string | null, keptPlace?: { space: string | null, repo: string | null } | null, mainBranch?: string | null, model?: string | null, effort?: string | null }} NwChoice
 * @typedef {{ value: string, label: string, hint?: string, icon?: string, pin?: string | null, isPinned?: boolean, isMain?: boolean }} NwOption
 * @typedef {{ title: string | null, options: NwOption[], fold?: string | null, isFolded?: boolean }} NwGroup
 * @typedef {import("./world.js").DeskWorld} DeskWorld
 * @typedef {{ id: string, name: string, folder?: string | null, branch?: string | null, machine?: string | null }} NwSpace
 * @typedef {{ id: string, name: string, cwd: string | null, space: string | null }} NwLead
 * @typedef {import("../lib/agents/newAgent.js").SpaceRepo} SpaceRepo
 * @typedef {{ folder: string, branch: string, space: string | null }} NwWorktree
 * head: the branch the main checkout is on (null: none, a detached commit); branches: the ones it can
 * switch to, head first; taken: the ones another worktree has checked out (git refuses those).
 * @typedef {{ head: string | null, branches: string[], taken: string[] }} NwBranches
 * @typedef {{ kind: "work", args: string[], tail: string[], labels: Record<string, string>, command: "omnia-work" }
 *   | { kind: "child", lead: string, cwd: string | null, args: string[], tail: string[], labels: Record<string, string>, command: "omnia-child" }
 *   | { kind: "tab", space: string, name: string, task: string, labels: Record<string, string> }
 *   | { kind: "space", machine: string, name: string, task: string, labels: Record<string, string> }} StartPlan
 */

/** @param {string} value */
const isType = (value) => NW_TYPES.includes(value);
/** @param {string} value */
const isCheckout = (value) => NW_CHECKOUTS.includes(value);

// The lead a tab offers "Under a lead" for: the shown team tab's root, when it leads (desk.js newWork).
/** @param {{ world: DeskWorld, tab: { kind: string, root?: string | null } | null }} params @returns {string | null} */
export const getTabLead = ({ world, tab }) => {
  if (!tab || tab.kind !== "team" || !tab.root) return null;
  return isLead({ members: world.members, id: tab.root }) ? tab.root : null;
};

// What the dialog shows when it opens (desk.js newWork). A lead from a lead's menu preselects "a
// child of" it; a space from a space's menu preselects that space; else the shown tab's space, else
// the last pick (a space, or a repo picked without one). A worktree's row and menu bring its checkout
// (current when it is open as a space, else wt:<folder>), for that open only: your last pick stays. The shown tab's lead is offered as the child option either way. Defaults from Settings › New work (6.2) fill a type or checkout that is not set.
/**
 * @param {{ world: DeskWorld, tab: { kind: string, root?: string | null } | null, last: Partial<NwChoice> | null,
 *   lead?: string | null, space?: string | null, checkout?: string | null, defaults?: { type?: string | null, checkout?: string | null } }} params
 * @returns {{ choice: NwChoice, lead: string | null }}
 */
export const getPreselection = ({ world, tab, last, lead = null, space = null, checkout = null, defaults = {} }) => {
  const known = (/** @type {string | null | undefined} */ id) => (id && world.spaces.some((s) => s.id === id) ? id : null);
  const memberSpace = (/** @type {string | null | undefined} */ id) => world.members.find((m) => m.id === id)?.space ?? null;
  const leadId = lead && world.members.some((m) => m.id === lead) ? lead : null;
  const offered = leadId ?? getTabLead({ world, tab });
  const tabRoot = tab?.kind === "team" ? tab.root ?? null : null;
  const contextSpace = known(space) ?? (leadId ? known(memberSpace(leadId)) : null) ?? known(memberSpace(tabRoot));
  // The last repo picked without a space comes back when nothing else says where.
  const place = last?.keptPlace ?? last;
  const lastRepo = !contextSpace && !known(place?.space) && typeof place?.repo === "string" && place.repo ? place.repo : null;
  const pickedSpace = contextSpace ?? known(place?.space) ?? (lastRepo ? null : world.spaces[0]?.id ?? null);
  const defaultType = defaults.type && isType(defaults.type) && defaults.type !== "child" ? defaults.type : "agent";
  const type = leadId ? "child" : defaultType;
  const lastPick = last?.keptCheckout === undefined ? last?.checkout : last.keptCheckout;
  const lastCheckout = lastPick && isCheckout(lastPick) ? lastPick : null;
  const defaultCheckout = defaults.checkout && isCheckout(defaults.checkout) ? defaults.checkout : NEW_WORKTREE;
  const machine = world.spaces.find((s) => s.id === pickedSpace)?.machine ?? LOCAL_MACHINE;
  const picks = { space: pickedSpace, repo: lastRepo, type, machine };
  const choice = checkout ? { ...picks, checkout, keptCheckout: lastCheckout } : { ...picks, checkout: lastCheckout ?? defaultCheckout };
  return { choice, lead: offered };
};

// A choice something else filled in (a PR), for this open only: your last place stays for the next one.
/** @param {{ choice: NwChoice, last: Partial<NwChoice> | null }} params @returns {NwChoice} */
export const keepLastPlace = ({ choice, last }) => ({ ...choice, keptPlace: last?.keptPlace ?? { space: last?.space ?? null, repo: last?.repo ?? null } });

// A new space pick brings its machine along (a space lives on one machine).
/** @param {{ world: DeskWorld, choice: NwChoice, space: string }} params @returns {NwChoice} */
export const pickSpace = ({ world, choice, space }) => ({
  ...choice, space, repo: null, machine: world.spaces.find((s) => s.id === space)?.machine ?? choice.machine,
});

// ── [where]: a repo or a space ──

// A repo's [where] value: its main checkout's open space (the same place), else the repo.
/** @param {{ repo: string, spaces: NwSpace[], spaceRepos: SpaceRepo[] }} params */
const getRepoValue = ({ repo, spaces, spaceRepos }) => {
  const main = spaceRepos.find((s) => s.repo === repo && !s.isWorktree && spaces.some((x) => x.id === s.space));
  return main ? `${WHERE_SPACE}${main.space}` : `${WHERE_REPO}${repo}`;
};

// The [where] value of a choice: its space, else its repo, else a new space on another machine, else
// Auto. A worktree's space reads as its repo: [checkout] says which worktree.
/** @param {{ choice: NwChoice, spaces: NwSpace[], spaceRepos: SpaceRepo[] }} params */
export const getWhereValue = ({ choice, spaces, spaceRepos }) => {
  const own = choice.space ? spaceRepos.find((s) => s.space === choice.space) : null;
  if (own?.isWorktree) return getRepoValue({ repo: own.repo, spaces, spaceRepos });
  if (choice.space) return `${WHERE_SPACE}${choice.space}`;
  if (choice.machine !== LOCAL_MACHINE) return `${WHERE_NEW}${choice.machine}`;
  return choice.repo ? `${WHERE_REPO}${choice.repo}` : AUTO_REPO;
};

// A [where] pick. A repo whose main checkout is an open space picks that space (it is the same
// place, and its current checkout is offered). A local pick brings this computer along.
/** @param {{ world: DeskWorld, choice: NwChoice, value: string, spaceRepos: SpaceRepo[] }} params @returns {NwChoice} */
export const pickWhere = ({ world, choice, value, spaceRepos }) => {
  if (value.startsWith(WHERE_SPACE)) return pickSpace({ world, choice, space: value.slice(WHERE_SPACE.length) });
  if (value.startsWith(WHERE_NEW)) return { ...choice, space: null, repo: null, machine: value.slice(WHERE_NEW.length) };
  if (value.startsWith(WHERE_REPO)) {
    const repo = value.slice(WHERE_REPO.length);
    const main = spaceRepos.find((s) => s.repo === repo && !s.isWorktree && world.spaces.some((x) => x.id === s.space));
    if (main) return pickSpace({ world, choice, space: main.space });
    return { ...choice, space: null, repo, machine: LOCAL_MACHINE };
  }
  return { ...choice, space: null, repo: null, machine: LOCAL_MACHINE };
};

// The repo a choice works in: its space's (null when the space is no repo, or not read yet), else
// the picked one, else Auto.
/** @param {{ choice: NwChoice, spaceRepos: SpaceRepo[] }} params @returns {string} */
export const getChoiceRepo = ({ choice, spaceRepos }) => {
  if (choice.space) return spaceRepos.find((s) => s.space === choice.space)?.repo ?? AUTO_REPO;
  return choice.repo || AUTO_REPO;
};

// A repo's main checkout folder: an open space's, else its folder in the repos folder; null on
// Auto or when unknown (omnia-work and omnia-child find it by name then).
/** @param {{ repo: string, spaceRepos: SpaceRepo[], listed?: string[], reposFolder?: string | null, userHome?: string }} params @returns {string | null} */
export const getRepoMain = ({ repo, spaceRepos, listed = [], reposFolder = null, userHome = "" }) => (
  repo === AUTO_REPO ? null : getRepoFolder({ repo, spaceRepos, listed, reposFolder, userHome }));

// The [where] label: the repo (a space's too), else the space's name, "a new space" on another
// machine, else Auto.
/** @param {{ choice: NwChoice, spaces: NwSpace[], spaceRepos?: SpaceRepo[] }} params */
export const getWhereLabel = ({ choice, spaces, spaceRepos = [] }) => {
  if (choice.space) return spaceRepos.find((s) => s.space === choice.space)?.repo ?? spaces.find((s) => s.id === choice.space)?.name ?? choice.space;
  if (choice.machine !== LOCAL_MACHINE) return NEW_WORK_COPY.newSpace;
  return choice.repo || NEW_WORK_COPY.auto;
};

// The [where] menu (the New agent box's repo menu, with spaces): Auto; the pinned repos (an open
// main checkout as its space); this computer's open spaces (never a worktree's: its
// repo is here, the worktree in [checkout]; a repo open only as a worktree and in no folder shows here); each other machine's spaces after "a new space" there; then the repos folder by folder,
// without the repos an open space already shows or Pinned holds. A repo row and an open main
// checkout's row carry the repo to pin (pin). A repo's space is labeled with the repo; its own name,
// when it differs, goes in the hint before the branch. A folder's group folds (fold: its name), as the New
// agent box's does: collapsed lists the folded ones (hub/new-agent.json collapsedFolders).
/**
 * @param {{ spaces: NwSpace[], spaceRepos: SpaceRepo[], listed: string[], pinned?: string[], collapsed?: string[] }} params
 * @returns {NwGroup[]}
 */
export const getWhereGroups = ({ spaces, spaceRepos, listed, pinned = [], collapsed = [] }) => {
  const local = spaces.filter((s) => (s.machine ?? LOCAL_MACHINE) === LOCAL_MACHINE);
  const repoOf = (/** @type {string} */ id) => spaceRepos.find((s) => s.space === id) ?? null;
  const localRepos = spaceRepos.filter((s) => local.some((x) => x.id === s.space));
  const known = new Set([...getRepoGroups({ listed, spaceRepos: localRepos }).flatMap((g) => g.repos)]);
  const pins = [...new Set(pinned)].filter((r) => known.has(r));
  /** @param {string} repo @returns {Pick<NwOption, "pin" | "isPinned">} */
  const pinOf = (repo) => ({ pin: repo, isPinned: pins.includes(repo) });
  /** @param {NwSpace} s @returns {NwOption} */
  const spaceOption = (s) => {
    const repo = repoOf(s.id)?.repo ?? null;
    const label = repo ?? s.name;
    const hint = [label === s.name ? null : s.name, s.branch].filter(Boolean).join(" · ");
    return { value: `${WHERE_SPACE}${s.id}`, label, hint, icon: "space", ...(repo ? pinOf(repo) : {}) };
  };
  const mainOf = new Map(localRepos.filter((s) => !s.isWorktree).map((s) => [s.repo, s.space]));
  const shown = new Set(mainOf.keys());
  const folders = getRepoGroups({ listed, spaceRepos: localRepos })
    .map((g) => ({ title: g.title, fold: g.title, isFolded: collapsed.includes(g.title), options: g.repos.filter((r) => !shown.has(r) && !pins.includes(r)).map((r) => ({ value: `${WHERE_REPO}${r}`, label: r, icon: "space", ...pinOf(r) })) }))
    .filter((g) => g.options.length > 0 && g.title !== NEW_WORK_COPY.openSpaces);
  const pinnedOptions = pins.map((r) => {
    const space = local.find((x) => x.id === mainOf.get(r));
    return space ? spaceOption(space) : { value: `${WHERE_REPO}${r}`, label: r, hint: "", icon: "space", ...pinOf(r) };
  });
  const inFolders = new Set(folders.flatMap((g) => g.options.map((o) => o.label)));
  const unlisted = [...new Set(localRepos.filter((s) => s.isWorktree).map((s) => s.repo))].filter((r) => !shown.has(r) && !pins.includes(r) && !inFolders.has(r))
    .map((r) => ({ value: `${WHERE_REPO}${r}`, label: r, icon: "space", ...pinOf(r) }));
  const machines = [...new Set(spaces.map((s) => s.machine ?? LOCAL_MACHINE).filter((m) => m !== LOCAL_MACHINE))];
  const remote = machines.map((m) => ({
    title: m,
    options: [
      { value: `${WHERE_NEW}${m}`, label: NEW_WORK_COPY.newSpace, icon: "plus" },
      ...spaces.filter((s) => s.machine === m).map((s) => ({ value: `${WHERE_SPACE}${s.id}`, label: s.name, hint: s.branch ?? "", icon: "space" })),
    ],
  }));
  /** @type {NwGroup[]} */
  const all = [
    { title: null, options: [{ value: AUTO_REPO, label: NEW_WORK_COPY.auto, hint: NEW_WORK_COPY.autoHint, icon: "search" }] },
    { title: NEW_WORK_COPY.openSpaces, options: [...local.filter((s) => !repoOf(s.id)?.isWorktree).map(spaceOption), ...unlisted] },
    ...remote,
    ...folders,
  ];
  return [
    all[0],
    ...(pinnedOptions.length ? [{ title: NEW_WORK_COPY.pinned, options: pinnedOptions }] : []),
    ...all.slice(1),
  ].filter((g) => g.options.length > 0);
};

// A search over grouped options: a label or hint holding the words, in order. A row
// shows once (a pinned open space is in Pinned). A search shows every match, a folded group's too.
/** @param {{ groups: NwGroup[], query: string }} params @returns {NwGroup[]} */
export const filterGroups = ({ groups, query }) => {
  const q = query.trim().toLowerCase();
  if (!q) return groups;
  const seen = new Set();
  return groups.map((g) => ({
    ...g,
    isFolded: false,
    options: g.options.filter((o) => {
      if (seen.has(o.value) || !`${o.label} ${o.hint ?? ""} ${g.title ?? ""}`.toLowerCase().includes(q)) return false;
      seen.add(o.value);
      return true;
    }),
  })).filter((g) => g.options.length > 0);
};

// ── The + menu (the New agent box's Add context) ──

/** @typedef {"files" | "folder" | "link" | "docs" | "note"} PlusAction */
// Its values: an action, or recent:<n> for the repo's n-th recent token.
export const PLUS_RECENT = "recent:";
// A saved token's icon, by the kind its id starts with.
const TOKEN_ICONS = { skill: "skill", file: "file", folder: "folder", pr: "pr", issue: "issue", number: "hash", docs: "book", note: "note", image: "image" };

// A token's icon from its id (<kind>:<value>); a file's for one Desk did not make.
/** @param {{ id: string }} token */
export const getTokenIcon = (token) => /** @type {Record<string, string>} */ (TOKEN_ICONS)[token.id.split(":")[0]] ?? "file";

// The + menu: Files…, Folder…, Issue or PR… (this computer's only: the pickers and gh run here),
// Docs link…, Instructions…, then the repo's recent tokens. Shortcuts as hints.
/** @param {{ isLocal: boolean, recent: { id: string, text: string, label?: string }[] }} params @returns {NwGroup[]} */
export const getPlusGroups = ({ isLocal, recent }) => [
  {
    title: null,
    options: [
      ...(isLocal ? [
        { value: "files", label: NEW_WORK_COPY.files, icon: "file", hint: "⌘O" },
        { value: "folder", label: NEW_WORK_COPY.folder, icon: "folder", hint: "⇧⌘O" },
        { value: "link", label: NEW_WORK_COPY.issueOrPr, icon: "pr", hint: "⌘I" },
      ] : []),
      { value: "docs", label: NEW_WORK_COPY.docsLink, icon: "book" },
      { value: "note", label: NEW_WORK_COPY.instructions, icon: "note" },
    ],
  },
  ...(recent.length ? [{ title: NEW_WORK_COPY.recent, options: recent.map((t, i) => ({ value: `${PLUS_RECENT}${i}`, label: t.label ?? t.text, icon: getTokenIcon(t) })) }] : []),
];

// What Start sends: your words (they name the agent, its branch and Recent) and the prompt Claude
// gets, each pasted image named by its file (lib/agents/handover.js).
/** @param {string} value @returns {{ text: string, prompt: string }} */
export const getStartTexts = (value) => ({ text: withoutImagePaths(value).trim(), prompt: getImageTask(value) });

// Does the task hold a pasted image (an [Image #n: path] a token wrote)?
/** @param {string} value */
export const hasPastedImage = (value) => /\[Image #\d+: [^\]\n]+\]/.test(value);

// The repos folder's repos, one path per line relative to it (omnia-lib.sh list_repo_paths).
/** @param {string} stdout @returns {string[]} */
export const readRepoList = (stdout) => [...new Set(stdout.split("\n").map((l) => l.trim().replace(/\/+$/, "")).filter(Boolean))].sort();

// ── [checkout] ──

// The checkout options (the New agent box's checkout pick): a new worktree; the picked space's own
// checkout, or a child's lead's; the repo's main checkout where it is not that already; the repo's
// other worktrees (an open one says so). Another machine has none: its space decides.
/**
 * @param {{ choice: NwChoice, space: NwSpace | null, repo: string, spaceRepos: SpaceRepo[], worktrees?: NwWorktree[], isChild?: boolean }} params
 * @returns {NwOption[]}
 */
export const getCheckoutOptions = ({ choice, space, repo, spaceRepos, worktrees = [], isChild = false }) => {
  const own = choice.space ? spaceRepos.find((s) => s.space === choice.space) ?? null : null;
  const isMainShown = !isChild && Boolean(own) && !own?.isWorktree;
  const ownIcon = own?.isWorktree ? "worktree" : own ? "checkout" : "folder";
  // The main checkout goes by that name: its branch has a pick of its own beside it.
  const current = isMainShown
    ? [{ value: CURRENT_CHECKOUT, label: NEW_WORK_COPY.mainCheckout, icon: "checkout", isMain: true }]
    : isChild
    ? [{ value: CURRENT_CHECKOUT, label: NEW_WORK_COPY.leadCheckout, icon: ownIcon }]
    : space ? [{ value: CURRENT_CHECKOUT, label: `${space.branch || space.name || "this folder"} (current)`, icon: ownIcon }] : [];
  const main = isMainShown || (isChild && repo === AUTO_REPO) ? [] : [{ value: MAIN_CHECKOUT, label: NEW_WORK_COPY.mainCheckout, icon: "checkout", isMain: true }];
  const others = repo === AUTO_REPO ? [] : worktrees.filter((w) => isChild || !w.space || w.space !== choice.space).map((w) => ({
    value: toWorktreeValue(w.folder), label: w.branch, icon: "worktree", ...(w.space ? { hint: NEW_WORK_COPY.open } : {}),
  }));
  return [{ value: NEW_WORKTREE, label: NEW_WORK_COPY.newWorktree, icon: "plus" }, ...current, ...main, ...others];
};

// A checkout that still fits its options, else a new worktree. The main checkout picked elsewhere is
// the space's own where the space works in it.
/** @param {{ checkout: string, options: NwOption[] }} params */
export const fitCheckout = ({ checkout, options }) => {
  if (options.some((o) => o.value === checkout)) return checkout;
  return (checkout === MAIN_CHECKOUT && options.find((o) => o.isMain)?.value) || NEW_WORKTREE;
};

// ── Model and effort ──

// The two lists of the model button's menu; "" is Default. The values are claude's own --model
// aliases and --effort levels.
export const MODEL_OPTIONS = [
  { value: "", label: NEW_WORK_COPY.defaultPick }, { value: "fable", label: "Fable" }, { value: "opus", label: "Opus" },
  { value: "sonnet", label: "Sonnet" }, { value: "haiku", label: "Haiku" },
];
export const EFFORT_OPTIONS = [
  { value: "", label: NEW_WORK_COPY.defaultPick }, { value: "low", label: "Low" }, { value: "medium", label: "Medium" },
  { value: "high", label: "High" }, { value: "xhigh", label: "Xhigh" }, { value: "max", label: "Max" },
];

/** @typedef {{ model?: string | null, effort?: string | null }} ModelPick */

// The two lists with what Default means in its row: "Default (Opus 5.6)", "Default (Medium)". claude
// null (not read, another machine's): plain Default.
/** @param {{ claude: import("./claudeDefaults.js").ClaudeDefaults | null, model?: string | null }} params */
export const getModelOptions = ({ claude, model = null }) => {
  /** @param {{ value: string, label: string }[]} options @param {string | null} name */
  const withDefault = (options, name) => options.map((o) => (o.value === "" && name ? { ...o, label: NEW_WORK_COPY.defaultIs(name) } : o));
  const effort = getDefaultEffort({ claude, model });
  const effortName = EFFORT_OPTIONS.find((o) => o.value === effort)?.label ?? null;
  return { models: withDefault(MODEL_OPTIONS, getDefaultModelName(claude)), efforts: withDefault(EFFORT_OPTIONS, effortName) };
};

// What the model button says: only what is picked, else what Default is.
/** @param {ModelPick & { claude?: import("./claudeDefaults.js").ClaudeDefaults | null }} pick */
export const getModelLabel = ({ model, effort, claude = null }) => {
  const effortLabel = effort ? getOptionLabel({ options: EFFORT_OPTIONS, value: effort }) : "";
  const defaultName = getDefaultModelName(claude);
  if (!model) return effortLabel ? NEW_WORK_COPY.effortOnly(effortLabel) : defaultName ? NEW_WORK_COPY.defaultIs(defaultName) : NEW_WORK_COPY.defaultModel;
  const modelLabel = getOptionLabel({ options: MODEL_OPTIONS, value: model });
  return effortLabel ? `${modelLabel} · ${effortLabel}` : modelLabel;
};

// claude's options for a pick (omnia-work and omnia-child take the same two); none for Default.
/** @param {ModelPick} pick @returns {string[]} */
export const getClaudeArgs = ({ model, effort }) => [...(model ? ["--model", model] : []), ...(effort ? ["--effort", effort] : [])];

// ── The main checkout's branch ──

// Does this checkout pick work in the repo's main checkout? Only then is there a branch to pick: a
// worktree is its branch.
/** @param {{ checkout: string, options: NwOption[] }} params */
export const isMainPick = ({ checkout, options }) => options.some((o) => o.value === checkout && o.isMain === true);

// A repo's branches from git for-each-ref in its main checkout, newest first, one per line:
// "<* when checked out here>\t<the worktree it is checked out in>\t<branch>".
/** @param {string} stdout @returns {NwBranches} */
export const readBranchList = (stdout) => {
  const rows = stdout.split("\n").map((l) => l.split("\t")).filter((r) => r.length === 3 && r[2]);
  const head = rows.find((r) => r[0] === "*")?.[2] ?? null;
  const free = rows.filter((r) => r[0] !== "*" && !r[1]).map((r) => r[2]);
  return { head, branches: head ? [head, ...free] : free, taken: rows.filter((r) => r[0] !== "*" && r[1]).map((r) => r[2]) };
};

/** @param {string} value @returns {{ branch: string, isNew: boolean }} */
export const readMainBranch = (value) => (value.startsWith(NEW_BRANCH) ? { branch: value.slice(NEW_BRANCH.length), isNew: true } : { branch: value, isNew: false });

// The branch menu: a new one, the one checked out, then the rest, newest first.
/** @param {NwBranches} list @returns {NwGroup[]} */
export const getBranchGroups = ({ head, branches }) => [{
  title: null,
  options: [
    { value: NEW_BRANCH, label: NEW_WORK_COPY.newBranch, icon: "plus" },
    ...branches.map((b) => ({ value: b, label: b, icon: "branch", ...(b === head ? { hint: NEW_WORK_COPY.checkedOut } : {}) })),
  ],
}];

// What a branch pick starts on: a new branch with the name typed for it, or the branch that has that
// name already (as a new worktree takes an existing branch).
/** @param {{ picked: string | null, typed: string, list: NwBranches | null }} params @returns {string | null} */
export const getNamedBranch = ({ picked, typed, list }) => {
  if (picked !== NEW_BRANCH) return picked;
  const name = cleanBranch(typed);
  return list?.branches.includes(name) ? name : `${NEW_BRANCH}${name}`;
};

// The branch Start switches the main checkout to; null when it stays where it is.
/** @param {{ choice: NwChoice, isMain: boolean, head: string | null }} params @returns {string | null} */
export const getSwitchBranch = ({ choice, isMain, head }) => (isMain && choice.mainBranch && choice.mainBranch !== head ? choice.mainBranch : null);

// git's arguments for that switch. A new branch starts from what is checked out.
/** @param {string} value @returns {string[]} */
export const getSwitchArgs = (value) => {
  const { branch, isNew } = readMainBranch(value);
  return isNew ? ["switch", "--no-track", "-c", branch] : ["switch", "--no-guess", branch];
};

// Why git refused that switch, for the form: how many uncommitted files it would overwrite (git lists
// each on its own tabbed line), else git's first line.
/** @param {{ value: string, head: string | null, stderr: string }} params */
export const getSwitchProblemText = ({ value, head, stderr }) => {
  const { branch } = readMainBranch(value);
  const files = stderr.includes("would be overwritten by checkout") ? stderr.split("\n").filter((l) => l.startsWith("\t")).length : 0;
  if (files > 0) return NEW_WORK_COPY.switchBlocked({ branch, head, files });
  const reason = stderr.trim().split("\n")[0].replace(/^(error|fatal): /, "") || "git switch failed";
  return NEW_WORK_COPY.switchFailed({ branch, reason });
};

// ── [type] ──

// The type menu (the New agent box's): Agent and Lead agent, then "Under a lead" with the leads a
// sub agent can join (the offered one first).
/** @param {{ leads: { id: string, name: string }[] }} params @returns {NwGroup[]} */
export const getTypeGroups = ({ leads }) => [
  { title: null, options: [{ value: "agent", label: NEW_WORK_COPY.agent }, { value: "lead", label: NEW_WORK_COPY.lead, icon: "crown" }] },
  ...(leads.length ? [{ title: NEW_WORK_COPY.underLead, options: leads.map((l) => ({ value: `${TYPE_CHILD}${l.id}`, label: l.name, icon: "crown" })) }] : []),
];

// The type field's label: a sub agent reads "Under <lead>".
/** @param {{ groups: NwGroup[], value: string }} params */
export const getTypeLabel = ({ groups, value }) => {
  const label = getOptionLabel({ options: groups.flatMap((g) => g.options), value });
  return value.startsWith(TYPE_CHILD) ? `${NEW_WORK_COPY.under} ${label}` : label;
};

// The leads a sub agent can join: this computer's, in the picked repo (every one on Auto: a lead in
// another repo makes no sense once a repo is picked), the offered one first.
/** @param {{ world: DeskWorld, offered: string | null, repo?: string, spaceRepos?: SpaceRepo[] }} params @returns {{ id: string, name: string }[]} */
export const getLeadChoices = ({ world, offered, repo = AUTO_REPO, spaceRepos = [] }) => {
  const local = new Set(world.spaces.filter((s) => (s.machine ?? LOCAL_MACHINE) === LOCAL_MACHINE).map((s) => s.id));
  const isInRepo = (/** @type {string | null} */ space) => repo === AUTO_REPO || spaceRepos.some((s) => s.space === space && s.repo === repo);
  const leads = world.members.filter((m) => isLead({ members: world.members, id: m.id }) && (!m.space || local.has(m.space)) && isInRepo(m.space ?? null));
  return [...leads.filter((m) => m.id === offered), ...leads.filter((m) => m.id !== offered)].map((m) => ({ id: m.id, name: m.name }));
};

// The type value a choice shows: child:<lead> for a child.
/** @param {{ choice: NwChoice, lead: string | null }} params */
export const getTypeValue = ({ choice, lead }) => (choice.type === "child" && lead ? `${TYPE_CHILD}${lead}` : choice.type);

// A type pick: its type and, for a child, its lead.
/** @param {string} value @returns {{ type: string, lead: string | null }} */
export const readTypeValue = (value) => (value.startsWith(TYPE_CHILD) ? { type: "child", lead: value.slice(TYPE_CHILD.length) } : { type: value, lead: null });

// This computer, then every other machine a space lives on.
/** @param {{ spaces: { machine?: string | null }[] }} params @returns {NwOption[]} */
export const getMachineOptions = ({ spaces }) => {
  const others = [...new Set(spaces.map((s) => s.machine ?? LOCAL_MACHINE).filter((m) => m !== LOCAL_MACHINE))];
  return [{ value: LOCAL_MACHINE, label: NEW_WORK_COPY.thisComputer, icon: "laptop" }, ...others.map((m) => ({ value: m, label: m, icon: "server" }))];
};

// A machine pick: another machine keeps a space there, else a new space; this computer keeps a local space.
/** @param {{ world: DeskWorld, choice: NwChoice, machine: string }} params @returns {NwChoice} */
export const pickMachine = ({ world, choice, machine }) => {
  const spaceMachine = world.spaces.find((s) => s.id === choice.space)?.machine ?? LOCAL_MACHINE;
  return { ...choice, machine, space: choice.space && spaceMachine === machine ? choice.space : null, repo: machine === LOCAL_MACHINE ? choice.repo ?? null : null };
};

// The label of a value among options, or the value itself.
/** @param {{ options: NwOption[], value: string | null }} params */
export const getOptionLabel = ({ options, value }) => options.find((o) => o.value === value)?.label ?? value ?? "";

// A choice that still fits its options: a child without a lead to offer falls back to an agent.
/** @param {{ choice: NwChoice, lead: string | null }} params @returns {NwChoice} */
export const fitChoice = ({ choice, lead }) => (choice.type === "child" && !lead ? { ...choice, type: "agent" } : choice);

// The name a new agent shows until Haiku names it: the prompt's first words (lib getQuickName).
/** @param {string} text */
export const getStartName = (text) => getQuickName(text.trim());

// The work's name: the one typed in New work's Name row, else the prompt's first words.
/** @param {{ name?: string | null, text: string }} params */
export const getWorkName = ({ name = null, text }) => name?.trim().replace(/\s+/g, " ") || getStartName(text);

// An hc terminal name from a display name.
/** @param {string} name */
export const getHcName = (name) => name.toLowerCase().replace(/[^a-z0-9_-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, HC_NAME_MAX).replace(/-+$/, "");

// A typed branch name git takes: spaces and other characters to "-", no "-" or "/" at the ends.
/** @param {string} typed */
export const cleanBranch = (typed) => BRANCH_GOOD.test(typed.trim()) ? typed.trim() : typed.trim().replace(BRANCH_BAD, "-").replace(/-{2,}/g, "-").replace(/^[-/.]+|[-/.]+$/g, "");

// The branch a new worktree's field fills in until you type in it: a ticket's ID in the prompt (as
// the New agent box does; lowercase under a lead, as omnia-child names it); "" for none.
/** @param {{ text: string, isChild: boolean }} params */
export const getSuggestedWorktree = ({ text, isChild }) => getSuggestedBranch({ task: text, isUnderLead: isChild }) ?? "";

// A fork's PR has no branch on origin: omnia-work --pr fetches it into this local one.
/** @param {{ number: number | string, branch: string }} pr */
export const getForkBranch = ({ number, branch }) => `pr-${number}-${branch}`;
const FORK_BRANCH = /^pr-(\d+)-./;
const PR_LINKS = /https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/pull\/(\d+)/g;

// The fork's PR a new worktree starts from: its branch is named as getForkBranch does and the prompt
// has that PR's link (so a saved draft still knows). null: none.
/** @param {{ text: string, branch: string }} params @returns {{ number: string, link: string } | null} */
export const getForkPr = ({ text, branch }) => {
  const number = cleanBranch(branch).match(FORK_BRANCH)?.[1];
  const link = number ? [...text.matchAll(PR_LINKS)].find((m) => m[1] === number) : null;
  return number && link ? { number, link: link[0] } : null;
};

// The form's line on which code a new worktree starts from, where the branch field alone does not
// say it: a fork's PR, or a PR whose branch you changed. opened: the branch a PR filled in.
/** @param {{ text: string, branch: string, opened: string | null, checkout: string, isChild: boolean, isLocal: boolean }} params @returns {string | null} */
export const getCodeNote = ({ text, branch, opened, checkout, isChild, isLocal }) => {
  const name = cleanBranch(branch);
  if (!isLocal || checkout !== NEW_WORKTREE || !name) return null;
  const fork = getForkPr({ text, branch });
  if (fork) return isChild ? NEW_WORK_COPY.forkChildNote(fork) : NEW_WORK_COPY.forkNote({ number: fork.number, branch: name });
  if (opened && name !== cleanBranch(opened)) return NEW_WORK_COPY.notPrNote({ branch: opened });
  return FORK_BRANCH.test(name) && opened ? NEW_WORK_COPY.forkLinkNote : null;
};

/** @typedef {"empty" | "images" | "branch"} NwFormProblem */
// What only git or the CLI can say once Start asks them, with its line for the form.
/** @typedef {{ problem: "switch" | "model", text: string }} NwRefusal */
/** @typedef {NwFormProblem | NwRefusal["problem"]} NwProblem */

// Why Start cannot go yet: no words, pasted images for another machine (they are this computer's files), or
// a new worktree or new branch on this computer with no name (typed, or a ticket's; never guessed from other
// words or a PR link). null: it can start.
/** @param {{ text: string, checkout: string, branch: string, isLocal: boolean, isNewBranch?: boolean, hasImage?: boolean }} params @returns {NwFormProblem | null} */
export const getStartProblem = ({ text, checkout, branch, isLocal, isNewBranch = false, hasImage = false }) => {
  if (!text.trim()) return "empty";
  if (!isLocal && hasImage) return "images";
  if (isLocal && (checkout === NEW_WORKTREE || isNewBranch) && !cleanBranch(branch)) return "branch";
  return null;
};

// The form's line for what stops Start (refusal: git's or the CLI's line).
/** @param {{ problem: NwProblem, isNewBranch: boolean, refusal?: string }} params */
export const getProblemText = ({ problem, isNewBranch, refusal = "" }) => {
  switch (problem) {
    case "empty":
      return NEW_WORK_COPY.empty;
    case "images":
      return NEW_WORK_COPY.imagesRemote;
    case "branch":
      return isNewBranch ? NEW_WORK_COPY.newBranchMissing : NEW_WORK_COPY.branchMissing;
    case "switch":
    case "model":
      return refusal;
    default: {
      /** @type {never} */
      const unknown = problem;
      throw new Error(`unknown New work problem: ${unknown}`);
    }
  }
};

// Whether the prompt no longer has the problem it was marked with (a missing branch is the branch field's).
/** @param {{ problem: NwProblem | null, value: string }} params */
export const isPromptFixed = ({ problem, value }) => (problem === "empty" && value.trim() !== "") || (problem === "images" && !hasPastedImage(value));

// A nonce for omnia.start: short, unique enough within a session, a valid label value.
/** @param {{ now: number, salt: number }} params */
export const getStartNonce = ({ now, salt }) => `n${now.toString(36)}${Math.abs(Math.floor(salt)).toString(36)}`;

/** @param {Record<string, string>} labels @returns {string[]} */
export const getLabelArgs = (labels) => Object.entries(labels).flatMap(([k, v]) => ["--label", `${k}=${v}`]);

// The CLI's whole argument list: its options, Claude's model and effort, its labels (when the installed CLI takes --label),
// then the task.
/** @param {{ plan: { args: string[], tail: string[], labels: Record<string, string> }, hasLabels: boolean, claudeArgs?: string[] }} params */
export const getCliArgs = ({ plan, hasLabels, claudeArgs = [] }) => [...plan.args, ...claudeArgs, ...(hasLabels ? getLabelArgs(plan.labels) : []), ...plan.tail];

// The checkout as the box's plan takes it: the main checkout, an existing worktree (with its open
// space) or a new one (branch null: the PR's, the ticket's, else omnia-work names it).
/** @param {{ checkout: string, branch: string | null, worktrees: NwWorktree[] }} params @returns {import("../lib/agents/newAgent.js").StartCheckout} */
const getRepoCheckout = ({ checkout, branch, worktrees }) => {
  const folder = readWorktreeValue(checkout);
  const worktree = folder ? worktrees.find((w) => w.folder === folder) ?? null : null;
  if (worktree) return { kind: "existing", branch: worktree.branch, space: worktree.space };
  if (checkout === NEW_WORKTREE) return { kind: "new", branch: branch || null };
  return { kind: "main" };
};

// omnia-work's --branch <name> as --pr <link>: a fork's branch it must fetch.
/** @param {{ args: string[], link: string }} params */
const toPrArgs = ({ args, link }) => {
  const at = args.indexOf("--branch");
  return at < 0 ? args : [...args.slice(0, at), "--pr", link, ...args.slice(at + 2)];
};

// What Start runs (desk.js startNew, 03 §2.5):
// - a child: omnia-child as if from the lead's terminal, in the lead's folder (current), the repo's
//   main checkout or a worktree of it (--folder), or a new worktree (--worktree, its branch typed:
//   getStartProblem keeps Start from going without one); it joins its lead's space and tab.
// - another machine: a tab in the picked space when it lives there, else a new space there.
// - the space's current checkout: a tab in that space.
// - else the New agent box's plan on the repo: a tab in the open space of the main checkout or a
//   worktree, else omnia-work (--no-worktree, --branch, --pr for a PR link, --linear for a ticket on
//   Auto), --lead for a lead.
// A lead's first message is the lead brief with its topic; its words still name the branch.
/**
 * @param {{ text: string, prompt?: string | null, choice: NwChoice, space: NwSpace | null, lead: NwLead | null, nonce: string, brief?: string | null,
 *   branch?: string | null, spaceRepos?: SpaceRepo[], worktrees?: NwWorktree[], workName?: string | null }} params
 * @returns {StartPlan}
 */
export const getStartPlan = ({ text, prompt = null, choice, space, lead, nonce, brief = null, branch = null, spaceRepos = [], worktrees = [], workName = null }) => {
  const task = text.trim();
  // What Claude gets: the prompt (pasted images named by path), else the words.
  const said = prompt?.trim() || task;
  const name = getWorkName({ name: workName, text: task });
  const isLeadType = choice.type === "lead";
  const labels = { [START_LABEL]: nonce, [NAME_LABEL]: name, ...(isLeadType ? { [ROLE_LABEL]: LEAD_ROLE } : {}) };
  const repo = getChoiceRepo({ choice, spaceRepos });
  const typed = branch ? cleanBranch(branch) : "";
  if (choice.type === "child" && lead) {
    const main = getRepoMain({ repo, spaceRepos }) ?? (repo === AUTO_REPO ? lead.cwd : null);
    const checkout = choice.checkout === CURRENT_CHECKOUT ? "lead" : choice.checkout;
    const where = getChildArgs({ checkout, repo: repo === AUTO_REPO ? lead.cwd ?? "" : repo, mainFolder: main, branch: typed || null });
    // No silent fallback to the lead's folder: the start toast says why.
    if (where === null) throw new Error(checkout === NEW_WORKTREE ? NEW_WORK_COPY.branchMissing : NEW_WORK_COPY.checkoutMissing);
    const hcName = getHcName(name);
    return {
      kind: "child", command: "omnia-child", lead: lead.id, cwd: lead.cwd,
      args: [...where, ...(hcName ? ["--name", hcName] : [])], tail: ["--", said], labels: { [START_LABEL]: nonce, [NAME_LABEL]: name },
    };
  }
  const first = isLeadType ? getLeadPrompt({ task: said, brief }) : said;
  const spaceMachine = space?.machine ?? LOCAL_MACHINE;
  if (choice.machine !== LOCAL_MACHINE) {
    if (space && spaceMachine === choice.machine) return { kind: "tab", space: space.id, name, task: first, labels };
    return { kind: "space", machine: choice.machine, name, task: first, labels };
  }
  if (choice.checkout === CURRENT_CHECKOUT && space && spaceMachine === LOCAL_MACHINE) return { kind: "tab", space: space.id, name, task: first, labels };
  // A space whose repo is not read (no git, or not yet): omnia-work on its folder.
  const repoArg = repo === AUTO_REPO && space?.folder ? space.folder : repo;
  const known = repoArg === repo ? spaceRepos : [];
  const fork = choice.checkout === NEW_WORKTREE ? getForkPr({ text: task, branch: typed }) : null;
  const plan = getRepoStartPlan({
    task, repo: repoArg, checkout: getRepoCheckout({ checkout: choice.checkout, branch: typed, worktrees }), isLead: isLeadType,
    spaceRepos: known, ownSpace: choice.space,
  });
  switch (plan.kind) {
    case "tab": return { kind: "tab", space: plan.space, name, task: first, labels };
    case "work": return { kind: "work", command: "omnia-work", args: [...(fork ? toPrArgs({ args: plan.args, link: fork.link }) : plan.args), ...(isLeadType ? ["--lead"] : [])], tail: getWorkPromptArgs({ first, task }), labels };
    case "machine": return { kind: "space", machine: plan.machine, name, task: first, labels };
    default: {
      /** @type {never} */
      const unknownPlan = plan;
      throw new Error(`unknown repo plan: ${JSON.stringify(unknownPlan)}`);
    }
  }
};

// The brief's own name for this: one function that turns the dialog's choice into a start.
export const getStartArgs = getStartPlan;

// The toast after Start (desk.js startNew). A start through Herdr's tab.new names no CLI.
/** @param {{ plan: StartPlan, spaceName: string | null, isHaikuOn: boolean }} params */
export const getStartToast = ({ plan, spaceName, isHaikuOn }) => {
  const where = spaceName ? ` in ${spaceName}` : "";
  const haiku = isHaikuOn ? " Haiku names it in a few seconds." : "";
  switch (plan.kind) {
    case "work":
    case "child":
      return `Started with ${plan.command}${where}.${haiku}`;
    case "tab":
      return `Started${where}.${haiku}`;
    case "space":
      return `Started on ${plan.machine}.${haiku}`;
    default: {
      /** @type {never} */
      const unknownPlan = plan;
      throw new Error(`unknown start plan: ${JSON.stringify(unknownPlan)}`);
    }
  }
};

/**
 * What a start knows to find its agent by.
 * @typedef {{ nonce: string, known: string[], address?: string | null, folder?: string | null, space?: string | null,
 *   machine?: string | null, knownSpaces?: string[] }} StartMatch
 * @typedef {{ address: string, state?: string, labels?: Record<string, string> | null, cwd?: string | null }} SeenTerminal
 * @typedef {{ address: string, space?: string | null }} SeenAgent
 * @typedef {{ id: string, machine?: string | null }} SeenSpace
 */

// The agent a start made: its omnia.start label; else the address omnia-child printed; else a new
// terminal in the folder omnia-work printed; else a new agent in the picked space (tab.new) or in a
// new space on the machine (space.new). New means not among `known` (the addresses before Start).
/** @param {{ match: StartMatch, terminals: SeenTerminal[], agents?: SeenAgent[], spaces?: SeenSpace[] }} params @returns {string | null} */
export const findStarted = ({ match, terminals, agents = [], spaces = [] }) => {
  const live = terminals.filter((t) => (t.state ?? "live") === "live");
  const byLabel = live.find((t) => t.labels?.[START_LABEL] === match.nonce);
  if (byLabel) return byLabel.address;
  if (match.address && live.some((t) => t.address === match.address)) return match.address;
  const known = new Set(match.known);
  const fresh = live.filter((t) => !known.has(t.address));
  if (match.folder) {
    const folder = match.folder.replace(/\/+$/, "");
    const inFolder = fresh.find((t) => (t.cwd ?? "").replace(/\/+$/, "") === folder);
    if (inFolder) return inFolder.address;
  }
  const freshAgents = agents.filter((a) => !known.has(a.address));
  if (match.space) return freshAgents.find((a) => a.space === match.space)?.address ?? null;
  if (match.machine) {
    const knownSpaces = new Set(match.knownSpaces ?? []);
    const newSpaces = new Set(spaces.filter((s) => s.machine === match.machine && !knownSpaces.has(s.id)).map((s) => s.id));
    return freshAgents.find((a) => a.space && newSpaces.has(a.space))?.address ?? null;
  }
  return null;
};

// The / @ or # word being typed at the cursor: / a skill, @ a file, # a PR or issue of the repo
// (the New agent box's # list; round 6 brings it back over decision X). A token's own text (a
// skill's /name, a file's @path, a #51) is no word to pick for: taken holds the tokens' ranges.
/**
 * @param {{ text: string, cursor: number, taken?: import("gpui-base").InputRange[] }} params
 * @returns {{ trigger: "/" | "@" | "#", start: number, typed: string } | null}
 */
export const getPickerQuery = ({ text, cursor, taken = [] }) => {
  const query = getTriggerQuery({ text, cursor });
  if (!query || taken.some((t) => overlaps({ a: { start: query.start, end: cursor }, b: t }))) return null;
  return { trigger: query.trigger, start: query.start, typed: query.typed };
};

// Where the / @ # list sits (the New agent box's triggerPopup): right under the caret's line, as
// wide as the field's text; above that line when the room below (roomH, from the panel's top) is
// too short for it. The caret's line counts wrapped lines, with each token as its label; a caret
// past the field's visible lines sits on its last one (the field scrolls to keep it in view).
/**
 * @param {{ text: string, spans: import("gpui-base").InlineTokenSpan[], cursor: number,
 *   textTop: number, textW: number, textH: number, lineH: number, charW: number, listH: number, roomH: number, gap: number }} params
 * @returns {{ top: number, isAbove: boolean, line: number }}
 */
export const getPickPlace = ({ text, spans, cursor, textTop, textW, textH, lineH, charW, listH, roomH, gap }) => {
  const shown = getShownText({ text, spans, cursor });
  const caret = getCaretLine({ text: shown.text, cursor: shown.cursor, charsPerLine: textW / charW });
  const line = Math.min(caret, Math.max(0, Math.floor(textH / lineH) - 1));
  const below = textTop + (line + 1) * lineH + gap;
  if (below + listH <= roomH) return { top: below, isAbove: false, line };
  return { top: Math.max(0, textTop + line * lineH - gap - listH), isAbove: true, line };
};

// The # rows for what is typed: the repo's open PRs and issues that match (number or title), and a
// bare #number row when the list has no such number (gh could not list it, or it is closed).
/**
 * @param {{ items: import("../lib/agents/triggers.js").TriggerItem[], typed: string, limit: number }} params
 * @returns {import("../lib/agents/triggers.js").TriggerItem[]}
 */
export const getLinkMatches = ({ items, typed, limit }) => {
  const found = getTriggerMatches({ items, typed, limit });
  const hasNumber = /^\d+$/.test(typed) && !found.some((i) => String(i.number) === typed);
  return hasNumber ? [...found.slice(0, limit - 1), { kind: "number", value: typed, title: "" }] : found;
};

// The demo world's stand-in for a started agent (demo mode never runs a CLI): a working terminal
// in Herdr's shape that model/world.js reads like a real one.
/**
 * @param {{ address: string, nonce: string, name: string, plan: StartPlan, space: string | null, lead: string | null, now: number }} params
 */
export const getDemoStartTerminal = ({ address, nonce, name, plan, space, lead, now }) => ({
  address,
  name: getHcName(name) || address,
  parent: plan.kind === "child" ? lead : null,
  state: "live",
  status: "working",
  report: { app: "claude-code", state: "working", msg: "Starting" },
  status_ms: now,
  program: { agent: true },
  labels: {
    ...plan.labels, [START_LABEL]: nonce, "revive.agent": "claude",
    ...(space ? { "herdr.space": space } : {}),
  },
});

// The demo input with the agents started in demo mode added (omnia.desk.nwDemo). A start may bring
// the space it opened (newSpace: a worktree space, as omnia-work makes one), which joins the spaces.
/** @template {{ terminals: any[], spaces?: any[] }} T @param {{ input: T, started: unknown }} params @returns {T} */
export const withDemoStarts = ({ input, started }) => {
  const list = Array.isArray(started) ? started.filter((t) => t && typeof t.address === "string") : [];
  if (list.length === 0) return input;
  const seen = new Set(input.terminals.map((t) => t.address));
  const known = new Set((input.spaces ?? []).map((s) => s.id));
  const opened = list.flatMap((t) => (t.newSpace && !known.has(t.newSpace.id) ? [t.newSpace] : []));
  return {
    ...input,
    terminals: [...input.terminals, ...list.filter((t) => !seen.has(t.address))],
    ...(opened.length > 0 ? { spaces: [...(input.spaces ?? []), ...opened.filter((s, i) => opened.findIndex((x) => x.id === s.id) === i)] } : {}),
  };
};

// The demo world's Haiku: the prompt's first three words that say something (desk.js haikuName).
const DEMO_STOP_WORDS = ["the", "a", "an", "in", "on", "of", "to", "and", "for", "with", "fix", "add", "make", "please", "this", "that", "it", "is"];
const DEMO_NAME_WORDS = 3;
/** @param {string} text */
export const getDemoHaikuName = (text) => text.toLowerCase().replace(/[^a-z0-9#\s-]/g, " ").split(/\s+/)
  .filter((w) => w && !DEMO_STOP_WORDS.includes(w) && !/^#|^\d+$/.test(w)).slice(0, DEMO_NAME_WORDS).join(" ") || "new work";

// ── Where the lists come from ──

// Each local space's repo from one shell line per folder, "<top level>\t<git common dir>" (empty:
// no repo there). A worktree's top level is not its repo's main checkout.
/** @param {{ spaces: { id: string, folder: string }[], stdout: string }} params @returns {SpaceRepo[]} */
export const readSpaceRepos = ({ spaces, stdout }) => {
  const lines = stdout.split("\n");
  return spaces.flatMap((s, i) => {
    const [top, common] = (lines[i] ?? "").split("\t").map((x) => (x ?? "").trim().replace(/\/+$/, ""));
    if (!top || !common) return [];
    const main = common.replace(/\/(\.git|\.bare)$/, "");
    const repo = (main.split("/").pop() ?? "").replace(/\.git$/, "");
    return repo ? [{ space: s.id, repo, main, isWorktree: top !== main }] : [];
  });
};

// The folder a space works in: its first terminal's (tab then pane order, a slot's member
// counted), the one Herdr names an unnamed space by; else the folder Herdr keeps for it. That kept
// folder is only where its next terminal starts: a tab once opened in another repo's folder leaves
// it there, and the space would pass for that repo's (an agent started in gh44-omnia joined the
// frontend space).
/**
 * @param {{ space: { folder?: string | null, tabs?: { id: string }[] }, panes: { tab: string, cwd: string | null }[] }} params
 * @returns {string | null}
 */
export const getSpaceFolder = ({ space, panes }) => {
  for (const tab of space.tabs ?? []) {
    const cwd = panes.find((p) => p.tab === tab.id && p.cwd)?.cwd;
    if (cwd) return cwd;
  }
  return space.folder || null;
};

/** @param {string} folder */
const trimSlash = (folder) => folder.replace(/\/+$/, "");

// A repo's worktrees (lib readWorktreeList), each with the open space working in its folder (or a
// folder inside it).
/**
 * @param {{ worktrees: { folder: string, branch: string }[], spaces: { id: string, folder?: string | null }[] }} params
 * @returns {NwWorktree[]}
 */
export const withWorktreeSpaces = ({ worktrees, spaces }) => worktrees.map((w) => {
  const folder = trimSlash(w.folder);
  const space = spaces.find((s) => {
    const own = trimSlash(s.folder ?? "");
    return own !== "" && (own === folder || own.startsWith(`${folder}/`));
  });
  return { ...w, space: space?.id ?? null };
});

// The demo world's repos folder, space repos, worktrees and # list (demo mode runs no git or gh).
const DEMO_HOME = "/Users/demo";
export const DEMO_REPOS_FOLDER = `${DEMO_HOME}/Code`;
export const DEMO_LISTED = ["gh44-omnia", "gh44-theme", "gh44-brain", "herdr-mods", "join/frontend", "join/gateway", "join/jobs", "join/design-system"];
/** @param {{ spaces: NwSpace[] }} params @returns {SpaceRepo[]} */
export const getDemoSpaceRepos = ({ spaces }) => spaces.filter((s) => (s.machine ?? LOCAL_MACHINE) === LOCAL_MACHINE).map((s) => ({
  space: s.id, repo: s.name, main: `${DEMO_HOME}/Code/${s.name}`, isWorktree: Boolean(s.branch) && s.branch !== "main",
}));
/** @param {{ repo: string, spaceRepos: SpaceRepo[] }} params @returns {NwWorktree[]} */
export const getDemoWorktrees = ({ repo, spaceRepos }) => {
  const open = spaceRepos.filter((s) => s.repo === repo && s.isWorktree).map((s) => ({ folder: `${DEMO_HOME}/worktrees/${repo}/${s.space}`, branch: s.space, space: s.space }));
  return [...open, { folder: `${DEMO_HOME}/worktrees/${repo}/round-6-polish`, branch: "round-6-polish", space: null }];
};
/** @returns {NwBranches} */
export const getDemoBranches = () => ({ head: "main", branches: ["main", "sidebar-search", "fix-tab-drag", "release-notes"], taken: ["round-6-polish"] });
// The demo branch git refuses to switch to, and what it says.
export const DEMO_BLOCKED_BRANCH = "release-notes";
export const DEMO_BLOCKED_ERROR = "error: Your local changes to the following files would be overwritten by checkout:\n\tREADME.md\n\tsrc/tabs.js\nPlease commit your changes or stash them before you switch branches.\nAborting\n";
/** @param {string} repo @returns {import("../lib/agents/triggers.js").TriggerItem[]} */
export const getDemoLinks = (repo) => [
  { kind: "pr", value: `https://github.com/demo/${repo}/pull/171`, title: "Layout recipe review comments", number: 171, state: "open" },
  { kind: "pr", value: `https://github.com/demo/${repo}/pull/168`, title: "State tokens for the sidebar", number: 168, state: "open" },
  { kind: "issue", value: `https://github.com/demo/${repo}/issues/52`, title: "New work lost the repo picker", number: 52, state: "open" },
];

// ── Drafts (the rail of saved prompts) ──

/**
 * A saved prompt: its name, its words (text for the rail, content to restore tokens), its picks and
 * branch. Newest first in omnia.desk.nwDrafts.
 * @typedef {{ id: string, name: string, text: string, content: unknown, choice: NwChoice, lead: string | null, branch: string, at: number }} NwDraft
 * @typedef {{ id: string, title: string, isNamed: boolean, where: string, age: string }} NwDraftRow
 */

// A new draft's id.
/** @param {{ now: number, salt: number }} params */
export const getDraftId = ({ now, salt }) => `d${getStartNonce({ now, salt })}`;

// The drafts with this one saved: put first, in place of its older copy.
/** @param {{ drafts: NwDraft[], draft: NwDraft }} params @returns {NwDraft[]} */
export const saveDraft = ({ drafts, draft }) => [draft, ...drafts.filter((d) => d.id !== draft.id)];

/** @param {{ drafts: NwDraft[], id: string }} params @returns {NwDraft[]} */
export const removeDraft = ({ drafts, id }) => drafts.filter((d) => d.id !== id);

// A draft's title in the rail: its name, else its first line, a PR's or issue's chip by its label
// instead of its link.
/** @param {{ name: string, text: string, content?: unknown }} draft */
export const getDraftTitle = ({ name, text, content = null }) => {
  if (name.trim()) return name.trim();
  const chips = /** @type {{ token: import("gpui-base").InlineToken }[]} */ (/** @type {any} */ (content)?.tokens ?? []).map((t) => t.token).filter((t) => /^(pr|issue):/.test(t.id));
  const shown = chips.reduce((words, t) => words.replace(t.text, () => t.label ?? t.text), text);
  return (shown.split("\n").find((l) => l.trim()) ?? "").trim();
};

// The rail's rows: the title, where it would start and how long ago it was saved. Newest first, but
// in the order the dialog opened with (order: its ids), so a draft saved while typing stays put;
// drafts that order does not know (saved since) go on top.
/** @param {{ drafts: NwDraft[], spaces: { id: string, name: string }[], spaceRepos?: SpaceRepo[], now: number, order?: string[] | null }} params @returns {NwDraftRow[]} */
export const getDraftRows = ({ drafts, spaces, spaceRepos = [], now, order = null }) => {
  const place = (/** @type {string} */ id) => order?.indexOf(id) ?? -1;
  const newest = [...drafts].sort((a, b) => b.at - a.at);
  const sorted = [...newest.filter((d) => place(d.id) < 0), ...newest.filter((d) => place(d.id) >= 0).sort((a, b) => place(a.id) - place(b.id))];
  return sorted.map((d) => ({
    id: d.id, title: getDraftTitle(d), isNamed: Boolean(d.name.trim()), where: getWhereLabel({ choice: d.choice, spaces, spaceRepos }), age: getWaitText({ since: d.at, now }),
  }));
};

// A prompt's picks as one value, to compare: where it runs, its checkout, type and lead.
/** @param {{ choice: NwChoice, lead: string | null }} params */
export const getPicksKey = ({ choice, lead }) => [choice.machine, choice.space, choice.repo ?? "", choice.checkout, choice.type, lead ?? "", choice.mainBranch ?? "", choice.model ?? "", choice.effort ?? ""].join("|");

// What a draft opens the dialog with, to tell later whether the prompt changed.
/** @typedef {{ name: string, text: string, branch: string, picks: string }} NwPrompt */
/** @param {Pick<NwDraft, "name" | "text" | "branch" | "choice" | "lead">} draft @returns {NwPrompt} */
export const getDraftPrompt = (draft) => ({ name: draft.name, text: draft.text, branch: draft.branch, picks: getPicksKey(draft) });

// The open prompt differs from what it was opened with (an open draft, or an empty field).
/** @param {NwPrompt & { opened: NwPrompt }} params */
export const isPromptChanged = ({ name, text, branch, picks, opened }) => text.trim() !== ""
  && (text !== opened.text || name.trim() !== opened.name.trim() || branch.trim() !== opened.branch.trim() || picks !== opened.picks);

// Nothing but the chip it was opened with: Start asks for words first.
/** @param {{ text: string, given: NwPrompt | null }} params */
export const isOnlyGiven = ({ text, given }) => given !== null && text.trim() !== "" && text.trim() === given.text.trim();

// The folders of the pasted images the drafts point at ([Image #n: <folder>/<file>]), so neither
// closing the dialog nor the day-old sweep removes them.
/** @param {Pick<NwDraft, "text">[]} drafts @returns {string[]} */
export const getDraftImageFolders = (drafts) => [...new Set(drafts.flatMap((d) => [...d.text.matchAll(/\[Image #\d+: ([^\]\n]+)\]/g)]
  .map((m) => m[1].trim().split("/").slice(0, -1).join("/")).filter(Boolean)))];

// ── Opening ──

// What the next dialog opens with, once: a search's words, or the prompt carried into or out of
// full screen. Anything else opens blank; a draft loads only from the rail.
// token: a chip put in the empty prompt (a PR from the GitHub tab). given: what a prompt with such a
// chip held before anything was typed, through full screen too. fromPr: the PR's id in the GitHub list it was
// opened from, which gets the keyboard back.
/** @typedef {{ content: unknown, name: string, branch: string, draftId: string | null, token?: import("gpui-base").InlineToken | null, given?: NwPrompt | null, fromPr?: string | null }} NwHandoff */

// Why a dialog goes, and the hand-off it leaves: only the switch to or from full screen carries the
// prompt; a start, a saved draft, a discard or a plain close leave none.
/** @param {{ reason: "full" | "started" | "saved" | "discarded" | "closed", prompt: NwHandoff }} params @returns {NwHandoff | null} */
export const getHandoff = ({ reason, prompt }) => {
  switch (reason) {
    case "full":
      return prompt;
    case "started":
    case "saved":
    case "discarded":
    case "closed":
      return null;
    default: {
      /** @type {never} */
      const unknownReason = reason;
      throw new Error(`Unknown reason: ${unknownReason}`);
    }
  }
};

// The prompt a dialog opens with: the hand-off's words, name, branch and its draft (if still saved), else blank.
/** @param {{ handoff: unknown, drafts: NwDraft[] }} params */
export const getOpeningPrompt = ({ handoff, drafts }) => {
  const given = handoff && typeof handoff === "object" ? /** @type {Partial<NwHandoff>} */ (handoff) : null;
  const draft = given?.draftId ? drafts.find((d) => d.id === given.draftId) ?? null : null;
  return { content: given?.content ?? "", name: String(given?.name ?? ""), branch: String(given?.branch ?? ""), draft, token: given?.token ?? null, given: given?.given ?? null, fromPr: given?.fromPr ?? null };
};

// ── The dialog's width ──

// The prompt column's width (the rail is beside it): 956 by default (the line of five picks, all one
// width, fits on one line), dragged between min and max,
// never closer than margin to the window's sides, snapping to 956 when near it.
export const NW_WIDTH = { base: 956, min: 600, max: 1400, margin: 24, snap: 12 };

// A width for the dialog: the dragged or kept one, held to the window (viewport null: unknown).
/** @param {{ width: number | null, viewport: number | null, railW: number }} params */
export const getDialogWidth = ({ width, viewport, railW }) => {
  const max = viewport === null ? NW_WIDTH.max : Math.min(NW_WIDTH.max, viewport - 2 * NW_WIDTH.margin - railW);
  const wanted = typeof width === "number" && Number.isFinite(width) ? width : NW_WIDTH.base;
  const held = Math.round(Math.max(NW_WIDTH.min, Math.min(Math.max(NW_WIDTH.min, max), wanted)));
  return Math.abs(held - NW_WIDTH.base) <= NW_WIDTH.snap && NW_WIDTH.base <= max ? NW_WIDTH.base : held;
};

// A drag on either side: the dialog stays centered, so it grows by twice the pointer's move.
/** @param {{ startW: number, startX: number, x: number, side: -1 | 1 }} params */
export const getDraggedWidth = ({ startW, startX, x, side }) => startW + side * (x - startX) * 2;
