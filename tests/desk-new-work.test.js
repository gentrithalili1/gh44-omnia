import { test } from "node:test";
import assert from "node:assert/strict";
import {
  getPreselection, pickSpace, getTabLead, getCheckoutOptions, getTypeGroups, getTypeLabel, getMachineOptions, getOptionLabel,
  fitChoice, getStartName, getWorkName, getHcName, getStartNonce, getLabelArgs, getCliArgs, getStartPlan, getStartArgs, getStartToast,
  findStarted, getPickerQuery, getDemoStartTerminal, withDemoStarts,
  START_LABEL, NAME_LABEL, NEW_WORK_COPY,
  getWhereValue, pickWhere, getWhereLabel, getWhereGroups, filterGroups, getChoiceRepo, getRepoMain, fitCheckout,
  getLeadChoices, getTypeValue, readTypeValue, pickMachine, cleanBranch, getStartProblem, getProblemText, isPromptFixed, getSuggestedWorktree, getLinkMatches,
  getDraftId, saveDraft, removeDraft, getDraftTitle, getDraftRows, isPromptChanged, getDialogWidth, getDraggedWidth,
  getPicksKey, getDraftPrompt, getDraftImageFolders, getHandoff, getOpeningPrompt,
  readSpaceRepos, withWorktreeSpaces, getSpaceFolder, getPlusGroups, getTokenIcon, getStartTexts, hasPastedImage, readRepoList, getPickPlace, PLUS_RECENT,
  isMainPick, readBranchList, readMainBranch, getBranchGroups, getNamedBranch, NEW_BRANCH, getModelLabel, getClaudeArgs, MODEL_OPTIONS, EFFORT_OPTIONS, getSwitchBranch, getSwitchArgs, getSwitchProblemText,
} from "../gh44-omnia/mods/gh44-desk/model/newWork.js";
import { getDeskWorld } from "../gh44-omnia/mods/gh44-desk/model/world.js";

const NOW = 1_800_000_000_000;

// Two local spaces and one on the mini: lead t1 (with child t2) in omnia, t5 alone in theme.
const world = getDeskWorld({
  now: NOW,
  spaces: [
    { id: "sp1", name: "omnia", branch: "main" },
    { id: "sp2", name: "theme", branch: "round-3" },
    { id: "sp3", name: "web", branch: "main", machine: "mini" },
  ],
  terminals: [
    { address: "t1", name: "Omnia redesign", status: "working", report: { state: "working" }, labels: { "herdr.space": "sp1" } },
    { address: "t2", name: "native stack", parent: "t1", status: "idle", report: { state: "idle" }, labels: { "omnia.n": "1" } },
    { address: "t5", name: "State tokens", status: "idle", report: { state: "idle" }, labels: { "herdr.space": "sp2" } },
  ],
  agents: [{ address: "t1", space: "sp1" }, { address: "t5", space: "sp2" }],
});
const team = (root) => ({ kind: "team", root });
const SP1 = { id: "sp1", name: "omnia", folder: "/c/omnia", branch: "main", machine: null };
const SP3 = { id: "sp3", name: "web", folder: "/m/web", branch: "main", machine: "mini" };
const LEAD = { id: "t1", name: "Omnia redesign", cwd: "/w/omnia-v2", space: "sp1" };

test("a lead's menu preselects a child of that lead, in the lead's space", () => {
  const { choice, lead } = getPreselection({ world, tab: team("t5"), last: { space: "sp2" }, lead: "t1" });
  assert.deepEqual(choice, { space: "sp1", repo: null, checkout: "new", type: "child", machine: "local" });
  assert.equal(lead, "t1");
});

test("a space's menu preselects that space; a tab with a lead offers the child option as an agent", () => {
  const fromSpace = getPreselection({ world, tab: team("t1"), last: null, space: "sp2" });
  assert.equal(fromSpace.choice.space, "sp2");
  assert.equal(fromSpace.choice.type, "agent");
  // A worktree row's menu brings its checkout, over the last pick.
  assert.equal(getPreselection({ world, tab: null, last: { checkout: "new" }, space: "sp2", checkout: "wt:/w/a" }).choice.checkout, "wt:/w/a");
  assert.equal(fromSpace.lead, "t1");
  assert.equal(getTabLead({ world, tab: team("t5") }), null);
  assert.equal(getTabLead({ world, tab: { kind: "shell" } }), null);
});

test("a clicked worktree fills in its checkout for that open only: the last pick comes back after", () => {
  const clicked = getPreselection({ world, tab: null, last: { checkout: "new" }, space: "sp2", checkout: "current" }).choice;
  assert.deepEqual([clicked.space, clicked.checkout], ["sp2", "current"]);
  const again = getPreselection({ world, tab: null, last: clicked, space: "sp1", checkout: "current" }).choice;
  assert.equal(getPreselection({ world, tab: null, last: again }).choice.checkout, "new");
  // Nothing picked before: Settings still decides. A pick made in the dialog is kept.
  const first = getPreselection({ world, tab: null, last: null, space: "sp2", checkout: "current" }).choice;
  assert.equal(getPreselection({ world, tab: null, last: first, defaults: { checkout: "main" } }).choice.checkout, "main");
  assert.equal(getPreselection({ world, tab: null, last: { ...clicked, checkout: "main", keptCheckout: undefined } }).choice.checkout, "main");
});

test("no menu: the shown tab's space, else the last pick, else the first space; a remote space brings its machine", () => {
  assert.equal(getPreselection({ world, tab: team("t5"), last: { space: "sp1" } }).choice.space, "sp2");
  assert.equal(getPreselection({ world, tab: null, last: { space: "sp3" } }).choice.machine, "mini");
  assert.equal(getPreselection({ world, tab: null, last: { space: "gone" } }).choice.space, "sp1");
  assert.equal(getPreselection({ world: { ...world, spaces: [] }, tab: null, last: null }).choice.space, null);
});

test("the last checkout stays; Settings defaults fill what is not set; an unknown lead is ignored", () => {
  assert.equal(getPreselection({ world, tab: null, last: { checkout: "current" } }).choice.checkout, "current");
  const defaults = { type: "lead", checkout: "current" };
  assert.deepEqual(getPreselection({ world, tab: null, last: null, defaults }).choice, { space: "sp1", repo: null, checkout: "current", type: "lead", machine: "local" });
  assert.equal(getPreselection({ world, tab: null, last: null, lead: "t99" }).choice.type, "agent");
  assert.equal(getPreselection({ world, tab: null, last: null, defaults: { type: "child" } }).choice.type, "agent");
});

test("picking a space brings its machine; a child without a lead falls back to an agent", () => {
  const choice = { space: "sp1", checkout: "new", type: "agent", machine: "local" };
  assert.equal(pickSpace({ world, choice, space: "sp3" }).machine, "mini");
  assert.equal(fitChoice({ choice: { ...choice, type: "child" }, lead: null }).type, "agent");
  assert.equal(fitChoice({ choice: { ...choice, type: "child" }, lead: "t1" }).type, "child");
});

test("the sentence's options read as in the comp", () => {
  const sp1 = world.spaces[0];
  const choice = { space: "sp1", repo: null, checkout: "new", type: "agent", machine: "local" };
  const repos = [{ space: "sp1", repo: "omnia", main: "/c/omnia", isWorktree: false }];
  assert.deepEqual(getCheckoutOptions({ choice, space: sp1, repo: "omnia", spaceRepos: repos }).map((o) => [o.value, o.label]), [["new", "new worktree"], ["current", "main checkout"]]);
  assert.equal(getCheckoutOptions({ choice, space: { id: "x", name: "notes", branch: null }, repo: "auto", spaceRepos: [] })[1].label, "notes (current)");
  assert.deepEqual(getTypeGroups({ leads: [] }).map((g) => [g.title, g.options.map((o) => o.label)]), [[null, ["Agent", "Lead agent"]]]);
  const groups = getTypeGroups({ leads: [{ id: "t1", name: "Omnia redesign" }] });
  assert.deepEqual(groups.map((g) => [g.title, g.options.map((o) => [o.value, o.label])]), [
    [null, [["agent", "Agent"], ["lead", "Lead agent"]]], ["Under a lead", [["child:t1", "Omnia redesign"]]],
  ]);
  assert.equal(getTypeLabel({ groups, value: "child:t1" }), "Under Omnia redesign");
  assert.equal(getTypeLabel({ groups, value: "lead" }), "Lead agent");
  assert.deepEqual(getMachineOptions({ spaces: world.spaces }).map((o) => [o.value, o.label]), [["local", "This computer"], ["mini", "mini"]]);
  assert.equal(getOptionLabel({ options: getMachineOptions({ spaces: [] }), value: "local" }), NEW_WORK_COPY.thisComputer);
  assert.equal(getOptionLabel({ options: [], value: "x" }), "x");
});

// The v1 New agent box's repo menu, now [where]: a repo or an open space.
const SPACE_REPOS = [
  { space: "sp1", repo: "gh44-omnia", main: "/c/gh44-omnia", isWorktree: false },
  { space: "sp2", repo: "gh44-theme", main: "/c/gh44-theme", isWorktree: true },
];
const LISTED = ["Gentrit/gh44-omnia", "Gentrit/gh44-theme", "Join/frontend", "Join/gateway"];

test("[where] lists Auto, open spaces, each machine's spaces, then the repos folder without the open ones", () => {
  const groups = getWhereGroups({ spaces: world.spaces, spaceRepos: SPACE_REPOS, listed: LISTED });
  assert.deepEqual(groups.map((g) => g.title), [null, "Open spaces", "mini", "Gentrit", "Join"]);
  assert.deepEqual(groups[0].options.map((o) => o.label), ["Auto"]);
  assert.deepEqual(groups[1].options.map((o) => [o.value, o.label, o.hint, o.icon]), [["space:sp1", "gh44-omnia", "omnia · main", "space"]]);
  assert.deepEqual(groups[2].options.map((o) => o.value), ["new:mini", "space:sp3"]);
  // gh44-omnia's main checkout is the open space sp1: the folder group drops it; gh44-theme is open only as a worktree.
  assert.deepEqual(groups[3].options.map((o) => o.label), ["gh44-theme"]);
  assert.deepEqual(groups[4].options.map((o) => o.label), ["frontend", "gateway"]);
  const found = filterGroups({ groups, query: "front" });
  assert.deepEqual(found.flatMap((g) => g.options.map((o) => o.value)), ["repo:frontend"]);
  assert.deepEqual(filterGroups({ groups, query: "join" }).flatMap((g) => g.options.map((o) => o.label)), ["frontend", "gateway"]);
  assert.equal(filterGroups({ groups, query: "" }), groups);
});

test("[where] never lists a worktree: its space reads as its repo, in the chip and the menu", () => {
  const choice = { space: "sp2", repo: null, checkout: "current", type: "agent", machine: "local" };
  const at = { choice, spaces: world.spaces };
  assert.equal(getWhereValue({ ...at, spaceRepos: SPACE_REPOS }), "repo:gh44-theme");
  // With the repo's main checkout open too, that space.
  const both = SPACE_REPOS.map((s) => ({ ...s, repo: "gh44-omnia" }));
  assert.equal(getWhereValue({ ...at, spaceRepos: both }), "space:sp1");
  const lists = (spaceRepos, listed) => getWhereGroups({ spaces: world.spaces, spaceRepos, listed });
  const values = (groups, title) => groups.find((g) => g.title === title)?.options.map((o) => o.value);
  // A repo in no folder, open only as a worktree, still has a row.
  assert.deepEqual(values(lists(SPACE_REPOS, []), "Open spaces"), ["space:sp1", "repo:gh44-theme"]);
  for (const groups of [lists(both, LISTED), lists(SPACE_REPOS, LISTED), lists(SPACE_REPOS, [])]) {
    assert.ok(!groups.some((g) => g.options.some((o) => o.value === "space:sp2" || o.icon === "worktree")));
  }
});

test("[where] names a repo's space by its repo: found by it, its own name in the hint, the same in the rail", () => {
  const spaces = [{ id: "s1", name: "~", branch: "main" }, { id: "s2", name: "notes", branch: null }, { id: "s3", name: "gateway", branch: "main" }];
  const spaceRepos = [
    { space: "s1", repo: "frontend", main: "/c/Join/frontend", isWorktree: false },
    { space: "s3", repo: "gateway", main: "/c/Join/gateway", isWorktree: false },
  ];
  const groups = getWhereGroups({ spaces, spaceRepos, listed: LISTED });
  assert.deepEqual(groups[1].options.map((o) => [o.label, o.hint]), [["frontend", "~ · main"], ["notes", ""], ["gateway", "main"]]);
  for (const query of ["frontend", "~"]) {
    assert.deepEqual(filterGroups({ groups, query }).flatMap((g) => g.options.map((o) => o.value)), ["space:s1"]);
  }
  const choice = { space: "s1", repo: null, checkout: "current", type: "agent", machine: "local" };
  assert.equal(getWhereLabel({ choice, spaces, spaceRepos }), "frontend");
  assert.equal(getWhereLabel({ choice: { ...choice, space: "s2" }, spaces, spaceRepos }), "notes");
  const drafts = [{ id: "da", name: "Fix it", text: "", branch: "", choice, lead: null, at: NOW }];
  assert.deepEqual(getDraftRows({ drafts, spaces, spaceRepos, now: NOW }).map((r) => r.where), ["frontend"]);
});

test("[where] pins: Pinned after Auto (an open main checkout as its space), out of its folder; repo rows carry their pin", () => {
  const groups = getWhereGroups({ spaces: world.spaces, spaceRepos: SPACE_REPOS, listed: LISTED, pinned: ["frontend", "gh44-omnia", "gone"] });
  assert.deepEqual(groups.map((g) => g.title), [null, "Pinned", "Open spaces", "mini", "Gentrit", "Join"]);
  assert.deepEqual(groups[1].options.map((o) => [o.value, o.label, o.hint, o.pin, o.isPinned]), [
    ["repo:frontend", "frontend", "", "frontend", true],
    ["space:sp1", "gh44-omnia", "omnia · main", "gh44-omnia", true],
  ]);
  // The open main checkout pins its repo.
  assert.deepEqual(groups[2].options.map((o) => [o.value, o.pin ?? null, o.isPinned ?? null]), [["space:sp1", "gh44-omnia", true]]);
  assert.deepEqual(groups[5].options.map((o) => [o.label, o.pin, o.isPinned]), [["gateway", "gateway", false]]);
  // A search shows a row once: the pinned open space is in Pinned, not again in Open spaces.
  assert.deepEqual(filterGroups({ groups, query: "omnia" }).flatMap((g) => g.options.map((o) => `${g.title}:${o.value}`)), ["Pinned:space:sp1"]);
});

test("[where] folds: a repos folder's group folds by its name, other groups never; a search shows a folded group's matches", () => {
  const groups = getWhereGroups({ spaces: world.spaces, spaceRepos: SPACE_REPOS, listed: LISTED, collapsed: ["Join"] });
  assert.deepEqual(groups.map((g) => [g.title, g.fold ?? null, g.isFolded ?? null]), [
    [null, null, null], ["Open spaces", null, null], ["mini", null, null], ["Gentrit", "Gentrit", false], ["Join", "Join", true],
  ]);
  const found = filterGroups({ groups, query: "gateway" });
  assert.deepEqual(found.map((g) => [g.title, g.isFolded, g.options.map((o) => o.label)]), [["Join", false, ["gateway"]]]);
});

test("the / @ # list sits under the caret's line, counting wraps and tokens as labels; above it when there is no room below", () => {
  const at = { textTop: 50, textW: 100, textH: 100, lineH: 20, charW: 10, gap: 4, roomH: 600 };
  assert.deepEqual(getPickPlace({ ...at, text: "#", spans: [], cursor: 1, listH: 100 }), { top: 74, isAbove: false, line: 0 });
  // Two lines, then 12 characters wrap at 10 a line: line 3.
  assert.equal(getPickPlace({ ...at, text: "a\nb\n0123456789ab#", spans: [], cursor: 15, listH: 100 }).line, 3);
  // A long link token shows as its short label: the caret stays on the first line.
  const url = "https://github.com/o/r/pull/171";
  const spans = [{ range: { start: 0, end: url.length }, token: { text: url, label: "#171" } }];
  assert.equal(getPickPlace({ ...at, text: `${url} #`, spans, cursor: url.length + 2, listH: 100 }).line, 0);
  // Past the visible lines (100 / 20 = 5): the last visible one.
  assert.equal(getPickPlace({ ...at, text: "\n\n\n\n\n\n\n#", spans: [], cursor: 8, listH: 100 }).line, 4);
  assert.deepEqual(getPickPlace({ ...at, text: "#", spans: [], cursor: 1, listH: 560 }), { top: 0, isAbove: true, line: 0 });
  assert.deepEqual(getPickPlace({ ...at, text: "\n\n#", spans: [], cursor: 3, listH: 40, roomH: 120 }), { top: 46, isAbove: true, line: 2 });
});

test("the repos folder's list: one repo path per line, trimmed, sorted, no repeats", () => {
  assert.deepEqual(readRepoList("Join/gateway\nGentrit/gh44-omnia/\n\n Join/gateway \n"), ["Gentrit/gh44-omnia", "Join/gateway"]);
  assert.deepEqual(readRepoList(""), []);
});

test("the + menu: files, folder and issue or PR on this computer, docs link and instructions, then the repo's recent tokens", () => {
  const recent = [{ id: "file:src/a.js", text: "@src/a.js", label: "a.js" }, { id: "pr:https://github.com/o/r/pull/1", text: "https://github.com/o/r/pull/1", label: "#1" }];
  const local = getPlusGroups({ isLocal: true, recent });
  assert.deepEqual(local[0].options.map((o) => [o.value, o.label, o.hint ?? null]), [
    ["files", "Files…", "⌘O"], ["folder", "Folder…", "⇧⌘O"], ["link", "Issue or PR…", "⌘I"], ["docs", "Docs link…", null], ["note", "Instructions…", null],
  ]);
  assert.deepEqual(local[1].options.map((o) => [o.value, o.label, o.icon]), [[`${PLUS_RECENT}0`, "a.js", "file"], [`${PLUS_RECENT}1`, "#1", "pr"]]);
  const remote = getPlusGroups({ isLocal: false, recent: [] });
  assert.deepEqual(remote.flatMap((g) => g.options.map((o) => o.value)), ["docs", "note"]);
  assert.equal(getTokenIcon({ id: "note:hi" }), "note");
  assert.equal(getTokenIcon({ id: "number:5" }), "hash");
  assert.equal(getTokenIcon({ id: "odd" }), "file");
});

test("pasted images: the prompt names each file and says how to open it; the words name the agent without the paths", () => {
  const value = "Fix this [Image #3: /tmp/omnia-images.x/image-3.png] and @src/a.js";
  assert.ok(hasPastedImage(value));
  assert.ok(!hasPastedImage("Fix [Image #1] by hand"));
  const { text, prompt } = getStartTexts(value);
  assert.equal(text, "Fix this [Image #3] and @src/a.js");
  assert.match(prompt, /^Fix this \[Image #1: \/tmp\/omnia-images\.x\/image-3\.png\] and @src\/a\.js\n\nEach \[Image #n: path\]/);
  const plan = getStartPlan({ text, prompt, choice: { space: "sp1", checkout: "new", type: "agent", machine: "local" }, space: SP1, lead: null, nonce: "n9" });
  assert.equal(plan.labels["omnia.name"], getStartName(text));
  assert.deepEqual(plan.tail, ["--prompt", prompt, "--", text]);
  const child = getStartPlan({ text, prompt, choice: { space: "sp1", checkout: "current", type: "child", machine: "local" }, space: SP1, lead: LEAD, nonce: "n9" });
  assert.deepEqual(child.tail, ["--", prompt]);
  const tab = getStartPlan({ text, prompt, choice: { space: "sp1", checkout: "current", type: "agent", machine: "local" }, space: SP1, lead: null, nonce: "n9" });
  assert.equal(tab.kind === "tab" ? tab.task : null, prompt);
});

test("a [where] pick: a space, a repo (its open main checkout is that space), a new space on a machine, Auto", () => {
  const choice = { space: "sp2", repo: null, checkout: "new", type: "agent", machine: "local" };
  assert.deepEqual(pickWhere({ world, choice, value: "repo:frontend", spaceRepos: SPACE_REPOS }), { ...choice, space: null, repo: "frontend" });
  assert.deepEqual(pickWhere({ world, choice, value: "repo:gh44-omnia", spaceRepos: SPACE_REPOS }), { ...choice, space: "sp1" });
  assert.deepEqual(pickWhere({ world, choice, value: "space:sp3", spaceRepos: SPACE_REPOS }), { ...choice, space: "sp3", machine: "mini" });
  assert.deepEqual(pickWhere({ world, choice, value: "new:mini", spaceRepos: SPACE_REPOS }), { ...choice, space: null, machine: "mini" });
  assert.deepEqual(pickWhere({ world, choice, value: "auto", spaceRepos: SPACE_REPOS }), { ...choice, space: null });
  assert.equal(getWhereValue({ choice: { ...choice, space: null, repo: "frontend" }, spaces: world.spaces, spaceRepos: [] }), "repo:frontend");
  assert.equal(getWhereValue({ choice: { ...choice, space: null, machine: "mini" }, spaces: world.spaces, spaceRepos: [] }), "new:mini");
  assert.equal(getWhereValue({ choice: { ...choice, space: null }, spaces: world.spaces, spaceRepos: [] }), "auto");
  assert.equal(getWhereLabel({ choice, spaces: world.spaces }), "theme");
  assert.equal(getWhereLabel({ choice: { ...choice, space: null, machine: "mini" }, spaces: world.spaces }), "a new space");
  assert.equal(getWhereLabel({ choice: { ...choice, space: null }, spaces: world.spaces }), "Auto");
});

test("the last repo picked without a space comes back when no tab or menu says where", () => {
  const pre = getPreselection({ world, tab: null, last: { space: null, repo: "frontend", checkout: "new" } });
  assert.deepEqual([pre.choice.space, pre.choice.repo], [null, "frontend"]);
  assert.deepEqual([getPreselection({ world, tab: team("t5"), last: { space: null, repo: "frontend" } }).choice.space], ["sp2"]);
});

test("the repo a choice works in, and its main checkout", () => {
  assert.equal(getChoiceRepo({ choice: { space: "sp2", repo: null, checkout: "new", type: "agent", machine: "local" }, spaceRepos: SPACE_REPOS }), "gh44-theme");
  assert.equal(getChoiceRepo({ choice: { space: null, repo: "frontend", checkout: "new", type: "agent", machine: "local" }, spaceRepos: [] }), "frontend");
  assert.equal(getChoiceRepo({ choice: { space: "sp9", repo: null, checkout: "new", type: "agent", machine: "local" }, spaceRepos: [] }), "auto");
  assert.equal(getRepoMain({ repo: "gh44-theme", spaceRepos: SPACE_REPOS }), "/c/gh44-theme");
  assert.equal(getRepoMain({ repo: "frontend", spaceRepos: [], listed: LISTED, reposFolder: "~/Code", userHome: "/Users/g" }), "/Users/g/Code/Join/frontend");
  assert.equal(getRepoMain({ repo: "auto", spaceRepos: SPACE_REPOS }), null);
});

test("checkout: new, the space's current one, the main checkout, the repo's other worktrees; a child's lead's", () => {
  const sp2 = world.spaces[1];
  const choice = { space: "sp2", repo: null, checkout: "new", type: "agent", machine: "local" };
  const worktrees = [
    { folder: "/w/gh44-theme/round-3", branch: "round-3", space: "sp2" },
    { folder: "/w/gh44-theme/fonts", branch: "fonts", space: null },
    { folder: "/w/gh44-theme/icons", branch: "icons", space: "spX" },
  ];
  const options = getCheckoutOptions({ choice, space: sp2, repo: "gh44-theme", spaceRepos: SPACE_REPOS, worktrees });
  assert.deepEqual(options.map((o) => [o.value, o.label, o.hint ?? ""]), [
    ["new", "new worktree", ""], ["current", "round-3 (current)", ""], ["main", "main checkout", ""],
    ["wt:/w/gh44-theme/fonts", "fonts", ""], ["wt:/w/gh44-theme/icons", "icons", "open"],
  ]);
  const child = getCheckoutOptions({ choice: { ...choice, type: "child" }, space: sp2, repo: "auto", spaceRepos: [], worktrees, isChild: true });
  assert.deepEqual(child.map((o) => o.label), ["new worktree", "lead's checkout"]);
  assert.equal(fitCheckout({ checkout: "wt:/gone", options }), "new");
  assert.equal(fitCheckout({ checkout: "main", options }), "main");
  // The last pick "main checkout" stays the main checkout in a space that works in it.
  const own = getCheckoutOptions({ choice: { ...choice, space: "sp1" }, space: world.spaces[0], repo: "gh44-omnia", spaceRepos: SPACE_REPOS });
  assert.equal(fitCheckout({ checkout: "main", options: own }), "current");
  // Only the main checkout has a branch to pick: a worktree is its branch.
  assert.deepEqual(["new", "current", "main", "wt:/w/gh44-theme/fonts"].map((checkout) => isMainPick({ checkout, options })), [false, false, true, false]);
  assert.equal(isMainPick({ checkout: "current", options: own }), true);
  assert.equal(isMainPick({ checkout: "current", options: child }), false);
});

test("a repo with no open space lists its worktrees, and Start opens the picked one", () => {
  const choice = { space: null, repo: "gh44-omnia", checkout: "wt:/w/omnia-v2", type: "agent", machine: "local" };
  const worktrees = [{ folder: "/w/omnia-v2", branch: "omnia-v2", space: null }];
  const options = getCheckoutOptions({ choice, space: null, repo: "gh44-omnia", spaceRepos: [], worktrees });
  assert.deepEqual(options.map((o) => [o.value, o.label]), [["new", "new worktree"], ["main", "main checkout"], ["wt:/w/omnia-v2", "omnia-v2"]]);
  const plan = getStartPlan({ text: "Pin tabs", choice, space: null, lead: null, nonce: "n1", worktrees });
  assert.match(JSON.stringify(plan), /"--branch","omnia-v2"/);
});

test("the main checkout's branches: the one it is on first, those in another worktree left out", () => {
  const list = readBranchList(" \t/w/fonts\tfonts\n \t\tnewest\n*\t/c/omnia\tmain\n \t\told/one\n");
  assert.deepEqual(list, { head: "main", branches: ["main", "newest", "old/one"], taken: ["fonts"] });
  assert.deepEqual(readBranchList(" \t\tmain\n"), { head: null, branches: ["main"], taken: [] });
  const rows = (query) => filterGroups({ groups: getBranchGroups(list), query }).flatMap((g) => g.options).map((o) => [o.value, o.icon, o.hint ?? ""]);
  assert.deepEqual(rows(""), [[NEW_BRANCH, "plus", ""], ["main", "branch", "checked out"], ["newest", "branch", ""], ["old/one", "branch", ""]]);
  assert.deepEqual(rows("old"), [["old/one", "branch", ""]]);
});

test("a new branch is named as a new worktree's is: typed, cleaned, required; a branch that has the name is taken as is", () => {
  const list = { head: "main", branches: ["main", "fonts"], taken: [] };
  const named = (typed, picked = NEW_BRANCH) => getNamedBranch({ picked, typed, list });
  assert.deepEqual([named("My fix"), named("fonts"), named("My fix", "fonts"), named("My fix", null)], ["new:My-fix", "fonts", "fonts", null]);
  const problem = (branch, isNewBranch = true) => getStartProblem({ text: "Fix it", checkout: "main", branch, isLocal: true, isNewBranch });
  assert.deepEqual([problem(""), problem("fix"), problem("", false)], ["branch", null, null]);
});

test("what stops Start is said in the form, and fixing the prompt clears it", () => {
  const image = "Fix [Image #1: /tmp/a.png]";
  const problem = (extra) => getStartProblem({ text: "Fix it", checkout: "main", branch: "", isLocal: false, ...extra });
  assert.deepEqual([problem({ text: " " }), problem({ hasImage: true }), problem({ hasImage: true, isLocal: true }), problem({})], ["empty", "images", null, null]);
  const said = [["empty", false], ["images", false], ["branch", false], ["branch", true]].map(([p, isNewBranch]) => getProblemText({ problem: p, isNewBranch }));
  assert.deepEqual(said, [NEW_WORK_COPY.empty, NEW_WORK_COPY.imagesRemote, NEW_WORK_COPY.branchMissing, NEW_WORK_COPY.newBranchMissing]);
  const fixed = [["empty", " "], ["empty", "Fix"], ["images", image], ["images", "Fix"], ["branch", "Fix"], [null, "Fix"]].map(([p, value]) => isPromptFixed({ problem: p, value }));
  assert.deepEqual(fixed, [false, true, false, true, false, false]);
});

test("model and effort: the button says what is picked, Claude gets only that, the next open is Default", () => {
  const labels = [{}, { model: "opus" }, { effort: "high" }, { model: "opus", effort: "high" }].map(getModelLabel);
  assert.deepEqual(labels, ["Default model", "Opus", "High effort", "Opus · High"]);
  assert.deepEqual([MODEL_OPTIONS[0], EFFORT_OPTIONS[0]].map((o) => [o.value, o.label]), [["", "Default"], ["", "Default"]]);
  assert.deepEqual(getClaudeArgs({ model: null, effort: null }), []);
  assert.deepEqual(getClaudeArgs({ model: "opus", effort: "high" }), ["--model", "opus", "--effort", "high"]);
  const plan = { args: ["--repo", "x"], tail: ["--", "Fix it"], labels: { a: "1" } };
  assert.deepEqual(getCliArgs({ plan, hasLabels: true, claudeArgs: ["--effort", "low"] }), ["--repo", "x", "--effort", "low", "--label", "a=1", "--", "Fix it"]);
  const last = { space: "sp1", repo: null, checkout: "new", type: "agent", machine: "local", model: "opus", effort: "max" };
  const next = getPreselection({ world, tab: null, last }).choice;
  assert.deepEqual([next.model, next.effort], [undefined, undefined]);
  assert.notEqual(getPicksKey({ choice: last, lead: null }), getPicksKey({ choice: { ...last, model: null }, lead: null }));
});

test("icons: the main checkout and a worktree each have their own, in every checkout pick", () => {
  const icons = (space) => getCheckoutOptions({
    choice: { space, repo: null, checkout: "new", type: "agent", machine: "local" }, space: world.spaces.find((x) => x.id === space), repo: space === "sp1" ? "gh44-omnia" : "gh44-theme",
    spaceRepos: SPACE_REPOS, worktrees: [{ folder: "/w/x", branch: "x", space: null }],
  }).map((o) => [o.value, o.icon]);
  assert.deepEqual(icons("sp1"), [["new", "plus"], ["current", "checkout"], ["wt:/w/x", "worktree"]]);
  assert.deepEqual(icons("sp2"), [["new", "plus"], ["current", "worktree"], ["main", "checkout"], ["wt:/w/x", "worktree"]]);
});

test("a refused switch says in the form what it would overwrite and what to do", () => {
  const stderr = "error: Your local changes to the following files would be overwritten by checkout:\n\ta.ts\n\tb.ts\nPlease commit your changes or stash them before you switch branches.\nAborting\n";
  const text = getSwitchProblemText({ value: "main", head: "fix", stderr });
  assert.equal(text, "Can't switch the main checkout from fix to main: it would overwrite 2 uncommitted files. Commit them, pick a new worktree, or stay on fix.");
  assert.equal(getProblemText({ problem: "switch", isNewBranch: false, refusal: text }), text);
  assert.equal(getSwitchProblemText({ value: "main", head: null, stderr: "fatal: invalid reference: main\n" }), "Could not switch the main checkout to main: invalid reference: main");
  // Typing in the prompt does not clear it; another pick does.
  assert.equal(isPromptFixed({ problem: "switch", value: "Fix" }), false);
});

test("Start switches the main checkout only for another branch, and only when it works there", () => {
  const choice = { space: "sp1", repo: null, checkout: "current", type: "agent", machine: "local" };
  const get = (mainBranch, isMain = true) => getSwitchBranch({ choice: { ...choice, mainBranch }, isMain, head: "main" });
  assert.equal(getSwitchBranch({ choice, isMain: true, head: "main" }), null);
  assert.deepEqual([get(null), get("main"), get("fonts"), get("new:fix"), get("fonts", false)], [null, null, "fonts", "new:fix", null]);
  assert.deepEqual(getSwitchArgs("fonts"), ["switch", "--no-guess", "fonts"]);
  assert.deepEqual(getSwitchArgs("new:fix"), ["switch", "--no-track", "-c", "fix"]);
  assert.deepEqual(readMainBranch("new:fix"), { branch: "fix", isNew: true });
  assert.equal(NEW_WORK_COPY.switchNote({ branch: "fonts", isNew: false, agents: 2 }), "Start switches the main checkout to fonts. 2 agents already there move with it.");
  // The next open starts on the branch it is on again.
  assert.equal(getPreselection({ world, tab: null, last: { ...choice, mainBranch: "fonts" } }).choice.mainBranch, undefined);
});

test("type: Under a lead lists this computer's leads in the picked repo (all on Auto), the offered one first", () => {
  const leads = getLeadChoices({ world, offered: "t1" });
  assert.deepEqual(leads, [{ id: "t1", name: "Omnia redesign" }]);
  const spaceRepos = [{ space: "sp1", repo: "gh44-omnia", main: "/c/gh44-omnia", isWorktree: false }];
  assert.deepEqual(getLeadChoices({ world, offered: null, repo: "gh44-omnia", spaceRepos }), [{ id: "t1", name: "Omnia redesign" }]);
  assert.deepEqual(getLeadChoices({ world, offered: "t1", repo: "gh44-theme", spaceRepos }), []);
  const choice = { space: "sp1", repo: null, checkout: "new", type: "child", machine: "local" };
  assert.equal(getTypeValue({ choice, lead: "t1" }), "child:t1");
  assert.equal(getTypeValue({ choice: { ...choice, type: "lead" }, lead: "t1" }), "lead");
  assert.deepEqual(readTypeValue("child:t1"), { type: "child", lead: "t1" });
  assert.deepEqual(readTypeValue("agent"), { type: "agent", lead: null });
});

test("a machine pick keeps a space there, else a new space; this computer keeps a local space", () => {
  const choice = { space: "sp1", repo: null, checkout: "new", type: "agent", machine: "local" };
  assert.deepEqual(pickMachine({ world, choice, machine: "mini" }), { ...choice, space: null, machine: "mini" });
  assert.deepEqual(pickMachine({ world, choice, machine: "local" }), choice);
  assert.deepEqual(pickMachine({ world, choice: { ...choice, space: "sp3", machine: "mini" }, machine: "mini" }).space, "sp3");
});

test("a new worktree's branch fills from a ticket in the prompt (lowercase under a lead), else none", () => {
  assert.equal(getSuggestedWorktree({ text: "Fix THU-5448 created by", isChild: false }), "THU-5448");
  assert.equal(getSuggestedWorktree({ text: "https://linear.app/join/issue/thu-77/show-creator", isChild: false }), "THU-77");
  assert.equal(getSuggestedWorktree({ text: "Fix THU-5448", isChild: true }), "thu-5448");
  // Plain words, a PR link or lowercase prose name no branch.
  assert.equal(getSuggestedWorktree({ text: "Fix the login", isChild: false }), "");
  assert.equal(getSuggestedWorktree({ text: "Fix https://github.com/o/web/pull/51", isChild: false }), "");
  assert.equal(getSuggestedWorktree({ text: "covid-19 dashboard", isChild: false }), "");
});

test("a new worktree's branch is typed and cleaned, never guessed: Start waits for it", () => {
  assert.equal(cleanBranch("  my new feature!! "), "my-new-feature");
  assert.equal(cleanBranch("feat/THU-12 fix"), "feat/THU-12-fix");
  assert.equal(cleanBranch("/-x-/"), "x");
  for (const name of ["feat/#12+odd", "fix--two", "user@fix", "fix/ümlaut", "dependabot/npm_and_yarn/x-1.2"]) assert.equal(cleanBranch(name), name, "a PR's branch stays");
  assert.deepEqual(["a..b", "x.lock", "$(x)", "a;b", "=x"].map(cleanBranch).filter((name) => /[$;()=]/.test(name)), []);
  const start = (extra) => getStartProblem({ text: "Fix THU-5448 https://github.com/o/web/pull/51", checkout: "new", branch: "", isLocal: true, ...extra });
  // The field is what counts: an empty one waits, whatever the prompt says.
  assert.equal(start({}), "branch");
  assert.equal(start({ branch: " !! " }), "branch");
  assert.equal(start({ branch: "fix login" }), null);
  assert.equal(start({ checkout: "main" }), null);
  assert.equal(start({ checkout: "wt:/w/x" }), null);
  // Another machine has no checkout to pick.
  assert.equal(start({ isLocal: false }), null);
  assert.equal(start({ text: "  " }), "empty");
});

test("# lists the repo's PRs and issues by number or title, and a bare #number it does not have", () => {
  const items = [
    { kind: "pr", value: "https://github.com/o/web/pull/171", title: "Layout recipe", number: 171 },
    { kind: "issue", value: "https://github.com/o/web/issues/52", title: "Lost the repo picker", number: 52 },
  ];
  assert.deepEqual(getLinkMatches({ items, typed: "171", limit: 6 }).map((i) => i.value), ["https://github.com/o/web/pull/171"]);
  assert.deepEqual(getLinkMatches({ items, typed: "17", limit: 6 }).map((i) => i.value), ["https://github.com/o/web/pull/171", "17"]);
  assert.deepEqual(getLinkMatches({ items, typed: "lost", limit: 6 }).map((i) => i.number), [52]);
  assert.deepEqual(getLinkMatches({ items, typed: "9", limit: 6 }), [{ kind: "number", value: "9", title: "" }]);
  assert.equal(getLinkMatches({ items, typed: "", limit: 6 }).length, 2);
});

test("each open space's repo from git, and a repo's worktrees with their spaces", () => {
  const stdout = "/c/omnia\t/c/omnia/.git\n\n/w/omnia/v2\t/c/omnia/.git\n";
  assert.deepEqual(readSpaceRepos({ spaces: [{ id: "a", folder: "/c/omnia" }, { id: "b", folder: "/tmp" }, { id: "c", folder: "/w/omnia/v2" }], stdout }), [
    { space: "a", repo: "omnia", main: "/c/omnia", isWorktree: false },
    { space: "c", repo: "omnia", main: "/c/omnia", isWorktree: true },
  ]);
  assert.deepEqual(withWorktreeSpaces({ worktrees: [{ folder: "/w/omnia/v2", branch: "v2" }], spaces: [{ id: "c", folder: "/w/omnia/v2/" }] }), [
    { folder: "/w/omnia/v2", branch: "v2", space: "c" },
  ]);
});

test("a space works where its first terminal works, not in the folder Herdr keeps for it", () => {
  // The frontend space kept the gh44-omnia worktree as its folder after a tab opened there; its
  // first terminal works in frontend. Tab 1 holds only a slot whose member is gone (no cwd).
  const space = { folder: "/w/omnia/v2", tabs: [{ id: "tb1" }, { id: "tb3" }, { id: "tb4" }] };
  const panes = [
    { tab: "tb1", cwd: null }, { tab: "tb3", cwd: "/c/frontend" }, { tab: "tb4", cwd: "/w/omnia/v2" },
  ];
  assert.equal(getSpaceFolder({ space, panes }), "/c/frontend");
  // No terminal in it: the kept folder; none at all: null.
  assert.equal(getSpaceFolder({ space, panes: [] }), "/w/omnia/v2");
  assert.equal(getSpaceFolder({ space: { folder: "", tabs: [] }, panes: [] }), null);
  // So the gh44-omnia worktree has no open space, and its start opens a new space (omnia-work).
  const folder = getSpaceFolder({ space, panes });
  assert.deepEqual(withWorktreeSpaces({ worktrees: [{ folder: "/w/omnia/v2", branch: "v2" }], spaces: [{ id: "frontend", folder }] }), [
    { folder: "/w/omnia/v2", branch: "v2", space: null },
  ]);
});

test("a worktree's open space may work in a folder inside it, never in a sibling that shares its prefix", () => {
  const worktrees = [{ folder: "/w/omnia/v2", branch: "v2" }];
  assert.equal(withWorktreeSpaces({ worktrees, spaces: [{ id: "a", folder: "/w/omnia/v2/gh44-omnia" }] })[0].space, "a");
  assert.equal(withWorktreeSpaces({ worktrees, spaces: [{ id: "b", folder: "/w/omnia/v2-old" }] })[0].space, null);
  assert.equal(withWorktreeSpaces({ worktrees, spaces: [{ id: "c", folder: null }] })[0].space, null);
});

test("names: the prompt's first words, an hc name, a branch, a nonce", () => {
  assert.equal(getStartName("Fix the #171 review comments in the layout recipe"), "Fix the #171 review");
  assert.equal(getHcName("Fix the #171 review"), "fix-the-171-review");
  assert.equal(getHcName("!!!"), "");
  // A name typed in the Name row wins; blank falls back to the prompt's words.
  assert.equal(getWorkName({ name: "  Theme   tokens ", text: "Fix the #171 review comments" }), "Theme tokens");
  assert.equal(getWorkName({ name: " ", text: "Fix the #171 review comments in the layout recipe" }), "Fix the #171 review");
  const named = getStartPlan({ text: "Fix the tests", choice: { space: "sp1", checkout: "current", type: "child", machine: "local" }, space: SP1, lead: LEAD, nonce: "n3", workName: "Flaky CI" });
  assert.deepEqual(getCliArgs({ plan: named, hasLabels: true }).slice(0, 2), ["--name", "flaky-ci"]);
  assert.equal(named.labels["omnia.name"], "Flaky CI");
  assert.match(getStartNonce({ now: NOW, salt: 12345 }), /^n[a-z0-9]+$/);
  assert.notEqual(getStartNonce({ now: NOW, salt: 1 }), getStartNonce({ now: NOW, salt: 2 }));
});

test("an agent on a new worktree: omnia-work on the space's folder, labeled with the nonce and the name", () => {
  const plan = getStartPlan({ text: "Fix the login redirect", choice: { space: "sp1", checkout: "new", type: "agent", machine: "local" }, space: SP1, lead: null, nonce: "n1" });
  assert.equal(plan.kind, "work");
  assert.deepEqual(getCliArgs({ plan, hasLabels: true }), [
    "--repo", "/c/omnia", "--label", "omnia.start=n1", "--label", "omnia.name=Fix the login redirect", "--", "Fix the login redirect",
  ]);
  assert.deepEqual(getCliArgs({ plan, hasLabels: false }), ["--repo", "/c/omnia", "--", "Fix the login redirect"]);
  assert.equal(getStartArgs, getStartPlan);
});

test("a lead: omnia-work --lead, the brief and topic as its first message, its role label", () => {
  const plan = getStartPlan({ text: "Ship Desk", choice: { space: "sp1", checkout: "new", type: "lead", machine: "local" }, space: SP1, lead: null, nonce: "n2", brief: "BRIEF" });
  assert.equal(plan.kind, "work");
  assert.deepEqual(plan.args, ["--repo", "/c/omnia", "--lead"]);
  assert.deepEqual(plan.tail, ["--prompt", "BRIEF\n\nYour topic: Ship Desk", "--", "Ship Desk"]);
  assert.equal(plan.labels["omnia.role"], "lead");
});

test("a child: omnia-child from its lead, in the lead's folder or a new worktree of its repo", () => {
  const current = getStartPlan({ text: "Fix the tests", choice: { space: "sp2", checkout: "current", type: "child", machine: "local" }, space: SP1, lead: LEAD, nonce: "n3" });
  assert.equal(current.kind, "child");
  assert.equal(current.lead, "t1");
  assert.deepEqual(getCliArgs({ plan: current, hasLabels: true }), [
    "--name", "fix-the-tests", "--label", "omnia.start=n3", "--label", "omnia.name=Fix the tests", "--", "Fix the tests",
  ]);
  const fresh = getStartPlan({ text: "Fix the tests", choice: { space: "sp1", checkout: "new", type: "child", machine: "local" }, space: SP1, lead: LEAD, nonce: "n3", branch: "tests" });
  assert.deepEqual(fresh.args.slice(0, 3), ["--worktree", "/w/omnia-v2", "tests"]);
  // A new worktree with no branch fails with the reason, never starts in the lead's folder.
  assert.throws(
    () => getStartPlan({ text: "Fix the tests", choice: { space: "sp1", checkout: "new", type: "child", machine: "local" }, space: SP1, lead: LEAD, nonce: "n3" }),
    { message: "Name the new worktree's branch to start." },
  );
});

test("a repo start runs the New agent box's plan: main checkout, a worktree, a typed branch, a PR, a ticket on Auto", () => {
  const agent = { space: null, repo: "frontend", checkout: "new", type: "agent", machine: "local" };
  const plan = (choice, extra = {}) => getStartPlan({ text: "Fix the login", choice, space: null, lead: null, nonce: "n1", ...extra });
  assert.deepEqual(plan(agent).args, ["--repo", "frontend"]);
  assert.deepEqual(plan(agent, { branch: "my login fix" }).args, ["--repo", "frontend", "--branch", "my-login-fix"]);
  assert.deepEqual(plan({ ...agent, checkout: "main" }).args, ["--repo", "frontend", "--no-worktree"]);
  // The main checkout open as a space: a tab there.
  const open = plan({ ...agent, space: "sp1", repo: null, checkout: "main" }, { space: SP1, spaceRepos: SPACE_REPOS });
  assert.deepEqual([open.kind, open.kind === "tab" ? open.space : null], ["tab", "sp1"]);
  const worktrees = [{ folder: "/w/frontend/fonts", branch: "fonts", space: null }, { folder: "/w/frontend/v2", branch: "v2", space: "sp2" }];
  assert.deepEqual(plan({ ...agent, checkout: "wt:/w/frontend/fonts" }, { worktrees }).args, ["--repo", "frontend", "--branch", "fonts"]);
  const openWt = plan({ ...agent, checkout: "wt:/w/frontend/v2" }, { worktrees });
  assert.deepEqual([openWt.kind, openWt.kind === "tab" ? openWt.space : null], ["tab", "sp2"]);
  const pr = getStartPlan({ text: "Review https://github.com/o/frontend/pull/51", choice: agent, space: null, lead: null, nonce: "n1" });
  assert.deepEqual(pr.kind === "work" ? pr.args : null, ["--repo", "frontend", "--pr", "51"]);
  const ticket = getStartPlan({ text: "THU-12", choice: { ...agent, repo: null }, space: null, lead: null, nonce: "n1" });
  assert.deepEqual(ticket.kind === "work" ? ticket.args : null, ["--repo", "auto", "--branch", "THU-12", "--linear", "THU-12"]);
  const lead = plan({ ...agent, type: "lead" }, { brief: "B" });
  assert.deepEqual(lead.kind === "work" ? lead.args : null, ["--repo", "frontend", "--lead"]);
});

test("a child: the repo's main checkout or worktree (--folder), a typed branch for a new worktree", () => {
  const child = { space: "sp1", repo: null, checkout: "main", type: "child", machine: "local" };
  const plan = (choice, extra = {}) => getStartPlan({ text: "Fix THU-9 now", choice, space: SP1, lead: LEAD, nonce: "n1", spaceRepos: SPACE_REPOS, ...extra });
  assert.deepEqual(plan(child).args.slice(0, 2), ["--folder", "/c/gh44-omnia"]);
  assert.deepEqual(plan({ ...child, checkout: "wt:/w/x" }).args.slice(0, 2), ["--folder", "/w/x"]);
  assert.deepEqual(plan({ ...child, checkout: "new" }, { branch: "Own name" }).args.slice(0, 3), ["--worktree", "/c/gh44-omnia", "Own-name"]);
  assert.equal(plan({ ...child, checkout: "current" }).args[0], "--name");
});

test("the current checkout opens a tab in that space; another machine a tab there or a new space", () => {
  const choice = { space: "sp1", checkout: "current", type: "agent", machine: "local" };
  const tab = getStartPlan({ text: "Look at it", choice, space: SP1, lead: null, nonce: "n4" });
  assert.deepEqual(tab, { kind: "tab", space: "sp1", name: "Look at it", task: "Look at it", labels: { [START_LABEL]: "n4", [NAME_LABEL]: "Look at it" } });
  const remoteTab = getStartPlan({ text: "Look", choice: { ...choice, space: "sp3", machine: "mini" }, space: SP3, lead: null, nonce: "n5" });
  assert.equal(remoteTab.kind, "tab");
  const remoteSpace = getStartPlan({ text: "Look", choice: { ...choice, checkout: "new", machine: "mini" }, space: SP1, lead: null, nonce: "n6" });
  assert.deepEqual([remoteSpace.kind, remoteSpace.kind === "space" ? remoteSpace.machine : null], ["space", "mini"]);
  const noSpace = getStartPlan({ text: "Look", choice: { ...choice, space: null, checkout: "new" }, space: null, lead: null, nonce: "n7" });
  assert.equal(noSpace.kind === "work" ? noSpace.args[1] : null, "auto");
});

test("the start toast names the CLI and the space, as the comp says it", () => {
  const work = getStartPlan({ text: "x y", choice: { space: "sp1", checkout: "new", type: "agent", machine: "local" }, space: SP1, lead: null, nonce: "n" });
  assert.equal(getStartToast({ plan: work, spaceName: "omnia", isHaikuOn: true }), "Started with omnia-work in omnia. Haiku names it in a few seconds.");
  const child = getStartPlan({ text: "x y", choice: { space: "sp1", checkout: "current", type: "child", machine: "local" }, space: SP1, lead: LEAD, nonce: "n" });
  assert.equal(getStartToast({ plan: child, spaceName: "omnia", isHaikuOn: false }), "Started with omnia-child in omnia.");
  const tab = getStartPlan({ text: "x y", choice: { space: "sp1", checkout: "current", type: "agent", machine: "local" }, space: SP1, lead: null, nonce: "n" });
  assert.equal(getStartToast({ plan: tab, spaceName: "omnia", isHaikuOn: true }), "Started in omnia. Haiku names it in a few seconds.");
});

test("finding the started agent: its label, the printed address, the printed folder, a new tab or space", () => {
  const terminals = [
    { address: "t1", labels: {} },
    { address: "t7", labels: { [START_LABEL]: "n1" } },
    { address: "t8", cwd: "/w/fix/", labels: {} },
    { address: "t9", state: "finished", labels: { [START_LABEL]: "n2" } },
  ];
  assert.equal(findStarted({ match: { nonce: "n1", known: [] }, terminals }), "t7");
  assert.equal(findStarted({ match: { nonce: "n2", known: [] }, terminals }), null);
  assert.equal(findStarted({ match: { nonce: "x", known: [], address: "t1" }, terminals }), "t1");
  assert.equal(findStarted({ match: { nonce: "x", known: ["t1"], folder: "/w/fix" }, terminals }), "t8");
  assert.equal(findStarted({ match: { nonce: "x", known: ["t1", "t7", "t8"], folder: "/w/fix" }, terminals }), null);
  const agents = [{ address: "t1", space: "sp1" }, { address: "t8", space: "sp1" }, { address: "t7", space: "sp9" }];
  assert.equal(findStarted({ match: { nonce: "x", known: ["t1"], space: "sp1" }, terminals: [], agents }), "t8");
  const spaces = [{ id: "sp1", machine: null }, { id: "sp9", machine: "mini" }];
  assert.equal(findStarted({ match: { nonce: "x", known: ["t1"], machine: "mini", knownSpaces: ["sp1"] }, terminals: [], agents, spaces }), "t7");
  assert.equal(findStarted({ match: { nonce: "x", known: ["t1"], machine: "mini", knownSpaces: ["sp1", "sp9"] }, terminals: [], agents, spaces }), null);
});

test("/ @ and # open their pickers at the cursor, never over a chip", () => {
  assert.deepEqual(getPickerQuery({ text: "run /gh44-le", cursor: 12 }), { trigger: "/", start: 4, typed: "gh44-le" });
  assert.deepEqual(getPickerQuery({ text: "see @src/ma", cursor: 11 }), { trigger: "@", start: 4, typed: "src/ma" });
  assert.deepEqual(getPickerQuery({ text: "fix #171", cursor: 8 }), { trigger: "#", start: 4, typed: "171" });
  assert.equal(getPickerQuery({ text: "# heading", cursor: 9 }), null);
  assert.equal(getPickerQuery({ text: "a/b", cursor: 3 }), null);
  // A picked skill is a token: the caret right after its /name opens no list over it.
  assert.equal(getPickerQuery({ text: "/gh44-learn", cursor: 11, taken: [{ start: 0, end: 11 }] }), null);
  assert.deepEqual(getPickerQuery({ text: "/gh44-learn /pl", cursor: 15, taken: [{ start: 0, end: 11 }] }), { trigger: "/", start: 12, typed: "pl" });
});

test("demo mode: a started agent joins the demo world as a working member of its space or lead", () => {
  const plan = getStartPlan({ text: "Fix it now", choice: { space: "sp1", checkout: "current", type: "child", machine: "local" }, space: SP1, lead: LEAD, nonce: "n9" });
  const terminal = getDemoStartTerminal({ address: "t90", nonce: "n9", name: "Fix it now", plan, space: "sp1", lead: "t1", now: NOW });
  const input = { terminals: [], agents: [], spaces: [{ id: "sp1", name: "omnia" }], now: NOW };
  const next = withDemoStarts({ input, started: [terminal, { bad: true }] });
  assert.equal(next.terminals.length, 1);
  assert.equal(withDemoStarts({ input, started: null }), input);
  const member = getDeskWorld(next).members.find((m) => m.id === "t90");
  assert.equal(member?.name, "Fix it now");
  assert.equal(member?.state, "working");
  const lone = getDemoStartTerminal({ address: "t91", nonce: "n10", name: "Solo", plan: getStartPlan({ text: "Solo", choice: { space: "sp1", checkout: "new", type: "agent", machine: "local" }, space: SP1, lead: null, nonce: "n10" }), space: "sp1", lead: null, now: NOW });
  assert.equal(getDeskWorld(withDemoStarts({ input, started: [lone] })).members[0].space, "sp1");
  assert.deepEqual(getLabelArgs({ a: "1" }), ["--label", "a=1"]);
});

test("the demo world's Haiku names a start from its first words that say something", async () => {
  const { getDemoHaikuName } = await import("../gh44-omnia/mods/gh44-desk/model/newWork.js");
  assert.equal(getDemoHaikuName("Fix the #171 review comments in the layout recipe"), "review comments layout");
  assert.equal(getDemoHaikuName("fix it"), "new work");
});

test("the new command's value preselects a lead, a space or a text", async () => {
  const { parseNewWorkValue, getCommandOwner } = await import("../gh44-omnia/mods/gh44-desk/commands.js");
  assert.deepEqual(parseNewWorkValue(null), {});
  assert.deepEqual(parseNewWorkValue("lead:t41"), { lead: "t41" });
  assert.deepEqual(parseNewWorkValue("space:sp1"), { space: "sp1" });
  assert.deepEqual(parseNewWorkValue("text:fix: the thing"), { text: "fix: the thing" });
  assert.deepEqual(parseNewWorkValue("nope:x"), {});
  assert.deepEqual(parseNewWorkValue("lead:"), {});
  assert.equal(getCommandOwner("startWork"), "tabrow");
});

test("drafts: saved newest first in place of their older copy, titled by name or first line, removed by id", () => {
  const choice = { space: "sp1", repo: null, checkout: "new", type: "agent", machine: "local" };
  const draft = (id, at, extra = {}) => ({ id, name: "", text: "", content: "", choice, lead: null, branch: "", at, ...extra });
  const a = draft("da", NOW - 3 * 3_600_000, { name: "Theme tokens", text: "Move every color" });
  const b = draft("db", NOW - 60_000, { text: "\n  Audit the sidebar drag\nmore" });
  let drafts = saveDraft({ drafts: [], draft: a });
  drafts = saveDraft({ drafts, draft: b });
  assert.deepEqual(drafts.map((d) => d.id), ["db", "da"]);
  drafts = saveDraft({ drafts, draft: { ...a, text: "Move every color, then shots", at: NOW } });
  assert.deepEqual(drafts.map((d) => d.id), ["da", "db"]);
  assert.equal(getDraftTitle(b), "Audit the sidebar drag");
  assert.deepEqual(getDraftRows({ drafts, spaces: [{ id: "sp1", name: "omnia" }], now: NOW }), [
    { id: "da", title: "Theme tokens", isNamed: true, where: "omnia", age: "0m" },
    { id: "db", title: "Audit the sidebar drag", isNamed: false, where: "omnia", age: "1m" },
  ]);
  assert.deepEqual(removeDraft({ drafts, id: "da" }).map((d) => d.id), ["db"]);
  assert.match(getDraftId({ now: NOW, salt: 3 }), /^dn[a-z0-9]+$/);
  // While the dialog is open the rail keeps the order it opened with; a draft saved since goes on top.
  const order = ["db", "da"];
  assert.deepEqual(getDraftRows({ drafts, spaces: [], now: NOW, order }).map((r) => r.id), ["db", "da"]);
  const added = saveDraft({ drafts, draft: draft("dc", NOW - 120_000, { text: "New one" }) });
  assert.deepEqual(getDraftRows({ drafts: added, spaces: [], now: NOW, order }).map((r) => r.id), ["dc", "db", "da"]);
});

test("a prompt is changed once it has words that differ from what it opened with", () => {
  const opened = { name: "", text: "", branch: "", picks: "" };
  assert.equal(isPromptChanged({ name: "", text: "  ", branch: "", picks: "p", opened }), false);
  assert.equal(isPromptChanged({ name: "x", text: "", branch: "x", picks: "p", opened }), false);
  assert.equal(isPromptChanged({ name: "", text: "Fix it", branch: "", picks: "p", opened }), true);
  const choice = { space: "omnia", repo: null, checkout: "new", type: "agent", machine: "local" };
  const draft = getDraftPrompt({ name: "Flaky CI", text: "Fix it", branch: "ci", choice, lead: null });
  const same = { name: "Flaky CI ", text: "Fix it", branch: "ci", picks: getPicksKey({ choice: { ...choice }, lead: null }) };
  assert.equal(isPromptChanged({ ...same, opened: draft }), false);
  assert.equal(isPromptChanged({ ...same, name: "CI", opened: draft }), true);
  assert.equal(isPromptChanged({ ...same, text: "Fix it now", opened: draft }), true);
  assert.equal(isPromptChanged({ ...same, branch: "flaky-ci", opened: draft }), true);
  // Another pick or lead is a change too.
  assert.equal(isPromptChanged({ ...same, picks: getPicksKey({ choice: { ...choice, checkout: "main" }, lead: null }), opened: draft }), true);
  assert.equal(isPromptChanged({ ...same, picks: getPicksKey({ choice, lead: "t41" }), opened: draft }), true);
});

test("the image folders a draft's words point at", () => {
  const text = (dir) => `See [Image #1: ${dir}/image-1.png] and [Image #2: ${dir}/image-2.png]`;
  const drafts = [
    { text: text("/tmp/omnia-images.ab12"), content: null },
    { text: "no image", content: null },
    { text: text("/tmp/omnia-images.cd34"), content: null },
  ];
  assert.deepEqual(getDraftImageFolders(drafts), ["/tmp/omnia-images.ab12", "/tmp/omnia-images.cd34"]);
  assert.deepEqual(getDraftImageFolders([]), []);
});

test("the dialog's width: 956 by default, dragged from either side, held between 600 and 1400 and inside the window", () => {
  assert.equal(getDialogWidth({ width: null, viewport: 1600, railW: 0 }), 956);
  assert.equal(getDialogWidth({ width: 1100, viewport: 1600, railW: 0 }), 1100);
  assert.equal(getDialogWidth({ width: 300, viewport: 1600, railW: 0 }), 600);
  assert.equal(getDialogWidth({ width: 2000, viewport: null, railW: 0 }), 1400);
  // The window and the rail cap it.
  assert.equal(getDialogWidth({ width: 2000, viewport: 1440, railW: 220 }), 1172);
  // Near 956 it snaps back, unless the window is too narrow for 956.
  assert.equal(getDialogWidth({ width: 950, viewport: 1600, railW: 0 }), 956);
  assert.equal(getDialogWidth({ width: 950, viewport: 1172, railW: 220 }), 904);
  // The right edge dragged 50 right, the left edge 50 left: both grow it by 100.
  assert.equal(getDraggedWidth({ startW: 956, startX: 1000, x: 1050, side: 1 }), 1056);
  assert.equal(getDraggedWidth({ startW: 956, startX: 400, x: 350, side: -1 }), 1056);
});

test("New work opens blank after a saved draft, a discard, a start or a close; only full screen carries the prompt", () => {
  const choice = { space: "omnia", repo: null, checkout: "new", type: "agent", machine: "local" };
  const saved = { id: "da", name: "Flaky CI", text: "Fix it", content: "Fix it", choice, lead: null, branch: "ci", at: NOW };
  const prompt = { content: "Fix it", name: "Flaky CI", branch: "ci", draftId: "da" };
  const blank = { content: "", name: "", branch: "", draft: null, token: null, given: null, fromPr: null };
  for (const reason of /** @type {const} */ (["saved", "discarded", "started", "closed"])) {
    assert.equal(getHandoff({ reason, prompt }), null, reason);
    assert.deepEqual(getOpeningPrompt({ handoff: getHandoff({ reason, prompt }), drafts: [saved] }), blank, reason);
  }
  // Into or out of full screen: the same words, name, branch and open draft.
  assert.deepEqual(getOpeningPrompt({ handoff: getHandoff({ reason: "full", prompt }), drafts: [saved] }), { content: "Fix it", name: "Flaky CI", branch: "ci", draft: saved, token: null, given: null, fromPr: null });
  // A search's words, no draft; a handed draft that was deleted meanwhile opens as plain words.
  assert.deepEqual(getOpeningPrompt({ handoff: { content: "THU-5448", name: "", branch: "", draftId: null }, drafts: [saved] }), { content: "THU-5448", name: "", branch: "", draft: null, token: null, given: null, fromPr: null });
  assert.equal(getOpeningPrompt({ handoff: prompt, drafts: [] }).draft, null);
});
