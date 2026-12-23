// A space's git for the Spaces section: its repo's checkouts (worktree rows under a space with more
// than one) and how far its branch is behind its upstream (`↓n`); and its repo, and whether its
// folder is a linked worktree, so a worktree's space nests under its checkout's (round 5). Ref-only reads, as gh44-spaces
// does, at the space's first terminal's folder on its machine (lib/spaces/spaceGit.js where). Thin.
import { exec, checking } from "herdr";
import { where } from "../lib/spaces/spaceGit.js";
import { parseCheckouts } from "../lib/spaces/worktreeList.js";
import { getWorktrees, getRepoPlace } from "../model/sidebar.js";

// How often the sidebar looks again (git changes slowly; a checkout added shows within this).
export const GIT_EVERY_MS = 30_000;

/** @param {{ cwd: string, on: string | null, args: string[] }} params */
const git = ({ cwd, on, args }) => exec("git", args, { cwd, on });

// A folder's repo and whether it is a linked worktree; no repo when git finds none there.
/** @param {{ cwd: string, on: string | null }} params */
export const readRepoPlace = async ({ cwd, on }) => {
  const place = await git({ cwd, on, args: ["rev-parse", "--path-format=absolute", "--git-common-dir", "--show-toplevel"] });
  return getRepoPlace({ on, text: place.code === 0 ? String(place.stdout ?? "") : "" });
};

/**
 * One space's checkouts and behind count; null when its folder is not in a repo.
 * @param {{ cwd: string, on: string | null, branch: string | null }} params
 * @returns {Promise<import("../model/sidebar.js").SpaceGit | null>}
 */
const readPlace = async ({ cwd, on, branch }) => {
  const [list, refs, counts, place] = await Promise.all([
    git({ cwd, on, args: ["worktree", "list", "--porcelain"] }),
    git({ cwd, on, args: ["for-each-ref", "--format=%(refname:short)%09%(committerdate:unix)", "refs/heads"] }),
    git({ cwd, on, args: ["rev-list", "--left-right", "--count", "HEAD...@{upstream}"] }),
    readRepoPlace({ cwd, on }),
  ]);
  if (list.code !== 0) return null;
  const checkouts = parseCheckouts({ listText: String(list.stdout ?? ""), refsText: refs.code === 0 ? String(refs.stdout ?? "") : "" });
  const behind = counts.code === 0 ? Number(String(counts.stdout ?? "").trim().split(/\s+/)[1]) || 0 : 0;
  return { worktrees: getWorktrees({ checkouts, branch }), behind, ...place };
};

/**
 * Every space's git, by space id. A space not in a repo is left out (no worktrees, no ↓); one whose
 * read fails (a machine away, a folder gone) keeps its last answer, so its worktree space stays
 * nested under its repo's (round 8 item 5).
 * @param {{ spaces: any[], panes: any[], last?: Record<string, import("../model/sidebar.js").SpaceGit> }} params
 * @returns {Promise<Record<string, import("../model/sidebar.js").SpaceGit>>}
 */
export const readSpacesGit = async ({ spaces, panes, last = {} }) => {
  if (checking()) return {};
  /** @type {Record<string, import("../model/sidebar.js").SpaceGit>} */
  const out = {};
  await Promise.all(spaces.map(async (s) => {
    const [on, cwd] = JSON.parse(where(s, panes));
    if (!cwd) return;
    try {
      const got = await readPlace({ cwd, on, branch: s.branch ?? null });
      if (got) out[s.id] = got;
      else if (last[s.id]) out[s.id] = last[s.id];
    } catch (error) {
      // A machine that is away: what it said last time, and the next look tries again.
      if (last[s.id]) out[s.id] = last[s.id];
      console.log(`gh44-desk: git for ${s.name}: ${error}`);
    }
  }));
  return out;
};
