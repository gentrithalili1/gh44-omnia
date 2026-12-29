// New work opened from a PR of the GitHub panel tab: on the PR's repo, the PR as a chip in the prompt
// and its branch for a new worktree. Nothing starts until it is submitted. Thin.
import { getPrHandoff, getPrPlace } from "../model/githubNewWork.js";
import { NEW_WORKTREE } from "../lib/agents/newAgent.js";
import { openNewWork } from "./newWork.js";
import { readWorld } from "./live.js";

/** @param {{ pr: import("../model/githubTypes.js").GithubPr, repo: import("../model/githubRepos.js").GithubRepo }} params */
export const openPrNewWork = ({ pr, repo }) => openNewWork({
  where: getPrPlace({ repo, branch: pr.branch, spaces: readWorld().spaces }), prompt: getPrHandoff(pr), checkout: NEW_WORKTREE, isOnce: true,
});
