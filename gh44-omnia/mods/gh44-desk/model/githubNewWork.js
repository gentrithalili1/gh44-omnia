// Pure, so tests/ can load it.
// What New work opens with for a PR (io/githubNewWork.js).
import { toToken } from "../lib/agents/triggers.js";
import { getForkBranch, WHERE_REPO, WHERE_SPACE } from "./newWork.js";

const TITLE_MAX = 60;

// The PR as the prompt's chip: its number and title shown, its link sent (a click opens it).
/** @param {{ url: string, number: number, title: string }} pr */
export const getPrToken = ({ url, number, title }) => {
  const text = title.trim();
  const short = text.length > TITLE_MAX ? `${text.slice(0, TITLE_MAX - 1).trimEnd()}…` : text;
  return { ...toToken({ kind: "pr", value: url }), label: `#${number} ${short}`.trim() };
};

// A new worktree takes the PR's branch. A fork's is not on origin: the local one Start fetches it into.
/** @param {{ id: string, url: string, number: number, title: string, branch: string, isFork: boolean }} pr @returns {import("./newWork.js").NwHandoff} */
export const getPrHandoff = (pr) => ({ content: "", name: "", branch: pr.isFork ? getForkBranch(pr) : pr.branch, draftId: null, token: getPrToken(pr), fromPr: pr.id });

// New work's [where] value for the PR's repo: the open space of its main checkout; on another machine
// a space of the repo there, the PR's branch first; else the repo by its folder's name.
/** @param {{ repo: import("./githubRepos.js").GithubRepo, branch: string, spaces: { id: string }[] }} params */
export const getPrPlace = ({ repo, branch, spaces }) => {
  const open = repo.spaces.filter((s) => spaces.some((x) => x.id === s.id));
  const main = open.find((s) => !s.isLinked && !s.machine);
  if (main) return `${WHERE_SPACE}${main.id}`;
  if (!repo.main || repo.machine) {
    const there = open.find((s) => s.branch === branch) ?? open.find((s) => !s.isLinked) ?? open[0];
    if (there) return `${WHERE_SPACE}${there.id}`;
  }
  return `${WHERE_REPO}${repo.main?.replace(/\/+$/, "").split("/").pop() || repo.name}`;
};
