// Pure, so tests/ can load it.
// The New picker: the list under the sidebar's + (and the rail's +). New work and any folder
// first, then the repos folder's repos, each once, as New work's [where] menu groups them (Pinned,
// folders that fold), then a new space on each other machine. No worktrees and no list of open spaces:
// the sidebar has those. A pick opens a space with no agent; tab writes a task there.
// Typed words find a repo, and become the task when picked as such.
import { NEW_WORK_COPY, filterGroups, getWhereGroups } from "./newWork.js";
import { LOCAL_MACHINE } from "./world.js";

/** @typedef {import("./newWork.js").NwGroup} NwGroup */

export const NEW_PICKER_COPY = {
  button: "New space or work",
  search: "Find a repo, or type a task",
  newWork: "New work",
  newWorkKey: "⌘⇧N",
  openFolder: "Another folder…",
  setReposFolder: "Choose your repos folder…",
  startWith: (/** @type {string} */ words) => `Start work: “${words}”`,
  writeTask: "Write a task  ⇥",
  hintRepo: "↵ open space · ⇥ write a task there",
  hintSpace: "↵ go to space · ⇥ write a task there",
  hintNew: "↵ write a task",
  hintFolder: "↵ choose a folder",
};

// The rows that are no place: New work (with the typed words, if any), a folder of your choice, the repos folder.
export const PICK_WORK = "act:work";
export const PICK_FOLDER = "act:folder";
export const PICK_REPOS_FOLDER = "act:reposFolder";

/** @typedef {{ kind: "work" } | { kind: "folder" } | { kind: "reposFolder" } | { kind: "space", space: string } | { kind: "repo", repo: string } | { kind: "machine", machine: string }} NewPick */

// What a row's value stands for: an action, or one of [where]'s values (space:, repo:, new:).
/** @param {string} value @returns {NewPick} */
export const readPick = (value) => {
  if (value === PICK_WORK) return { kind: "work" };
  if (value === PICK_FOLDER) return { kind: "folder" };
  if (value === PICK_REPOS_FOLDER) return { kind: "reposFolder" };
  const cut = value.indexOf(":");
  const rest = value.slice(cut + 1);
  switch (value.slice(0, cut)) {
    case "space":
      return { kind: "space", space: rest };
    case "repo":
      return { kind: "repo", repo: rest };
    case "new":
      return { kind: "machine", machine: rest };
    default:
      throw new Error(`unknown pick ${value}`);
  }
};

// Does the row name a place a task can go to?
/** @param {string} value */
export const isPlace = (value) => ["space", "repo", "machine"].includes(readPick(value).kind);

// What ↵ and tab do on the lit row, for the line under the list.
/** @param {string | null} value */
export const getPickHint = (value) => {
  if (value === null) return "";
  const { kind } = readPick(value);
  switch (kind) {
    case "work":
      return NEW_PICKER_COPY.hintNew;
    case "folder":
    case "reposFolder":
      return NEW_PICKER_COPY.hintFolder;
    case "space":
      return NEW_PICKER_COPY.hintSpace;
    case "repo":
    case "machine":
      return NEW_PICKER_COPY.hintRepo;
    default:
      throw new Error(`unknown pick kind ${kind}`);
  }
};

// The list: at rest New work and Another folder…, then the places. A repo whose main checkout is an
// open space goes to that space and says open. hasReposFolder false (Settings has none) offers to choose it. With words typed, the
// places they match (a folded folder's too), then starting work with them.
/**
 * @param {{ spaces: import("./newWork.js").NwSpace[], spaceRepos: import("./newWork.js").SpaceRepo[], listed: string[], pinned: string[],
 *   collapsed: string[], hasReposFolder: boolean, query: string }} params
 * @returns {NwGroup[]}
 */
export const getNewPickerGroups = ({ spaces, spaceRepos, listed, pinned, collapsed, hasReposFolder, query }) => {
  const localIds = new Set(spaces.filter((s) => (s.machine ?? LOCAL_MACHINE) === LOCAL_MACHINE).map((s) => s.id));
  /** @param {import("./newWork.js").NwOption} option */
  const toRepoOption = (option) => {
    const main = spaceRepos.find((s) => s.repo === option.pin && !s.isWorktree && localIds.has(s.space));
    return main ? { ...option, value: `space:${main.space}`, hint: NEW_WORK_COPY.open } : option;
  };
  // No local spaces go in, so every repo stays in its folder.
  const repos = getWhereGroups({ spaces: [], spaceRepos: [], listed, recent: [], pinned, collapsed })
    .filter((g) => Boolean(g.fold) || g.title === NEW_WORK_COPY.pinned)
    .map((g) => ({ ...g, options: g.options.map(toRepoOption) }));
  const machines = [...new Set(spaces.map((s) => s.machine ?? LOCAL_MACHINE).filter((m) => m !== LOCAL_MACHINE))]
    .map((m) => ({ title: m, options: [{ value: `new:${m}`, label: NEW_WORK_COPY.newSpace, icon: "plus" }] }));
  const places = [...repos, ...machines];
  const words = query.trim();
  if (words) {
    return [...filterGroups({ groups: places, query }), { title: null, options: [{ value: PICK_WORK, label: NEW_PICKER_COPY.startWith(words), icon: "pencil" }] }];
  }
  return [
    {
      title: null,
      options: [
        { value: PICK_WORK, label: NEW_PICKER_COPY.newWork, hint: NEW_PICKER_COPY.newWorkKey, icon: "pencil" },
        { value: PICK_FOLDER, label: NEW_PICKER_COPY.openFolder, icon: "folder" },
        ...(hasReposFolder ? [] : [{ value: PICK_REPOS_FOLDER, label: NEW_PICKER_COPY.setReposFolder, icon: "folder" }]),
      ],
    },
    ...places,
  ];
};

