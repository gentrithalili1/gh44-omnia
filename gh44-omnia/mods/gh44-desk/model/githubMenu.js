// Pure, so tests/ can load it.
// The ▾ menu of a row in the GitHub panel tab: its agent, the skills that fit the PR's type with the
// picked one first, the other skills, links and copies, then Details.
import { OPEN_CHOICE, OPEN_LABEL, isOthersType } from "./githubTypes.js";

/** @typedef {"agent" | "open" | "copyId" | "copyLink" | "copyBranch" | "details"} GithubMenuActId */
// id: a GithubMenuActId, or "skill:<name>". icon: a file in ui/icons.
/** @typedef {{ id: string, label: string, icon: string, tip: string | null, isDisabled: boolean }} GithubMenuItem */
/** @typedef {{ id: "agent" | "fits" | "other" | "links" | "more", title: string | null, items: GithubMenuItem[] }} GithubMenuSection */

const SKILL_ID = "skill:";
// The skills made for my PRs: on someone else's they have nothing to do, nor have the review skills on mine.
const MY_SKILLS = ["gh44-address-review", "gh44-resolve-conflicts"];

// The skill an item runs; null for the other items.
/** @param {string} id */
export const getMenuSkill = (id) => (id.startsWith(SKILL_ID) ? id.slice(SKILL_ID.length) : null);

/** @param {{ id: GithubMenuActId, label: string, icon: string, tip?: string | null }} item @returns {GithubMenuItem} */
const toItem = ({ id, label, icon, tip = null }) => ({ id, label, icon, tip, isDisabled: false });

// skills: the installed ones; null while they are not listed, and then only those that fit show. choice: what the type runs.
/**
 * @param {{ row: import("./githubList.js").GithubRow, choice: string, skills: { name: string, description?: string }[] | null, reviewSkills: string[], isStarting: boolean }} params
 * @returns {GithubMenuSection[]}
 */
export const getGithubMenu = ({ row, choice, skills, reviewSkills, isStarting }) => {
  const { pr, agent } = row;
  const isOthers = isOthersType(row.typeId);
  const isInstalled = (/** @type {string} */ name) => !skills || skills.some((s) => s.name === name);
  const fits = [...new Set([choice, ...(isOthers ? reviewSkills : MY_SKILLS)])].filter((name) => name !== OPEN_CHOICE && isInstalled(name));
  const unfit = isOthers ? MY_SKILLS : reviewSkills;
  const others = (skills ?? []).map((s) => s.name).filter((name) => !fits.includes(name) && !unfit.includes(name));
  /** @param {string} name @returns {GithubMenuItem} */
  const toSkill = (name) => ({
    id: `${SKILL_ID}${name}`, label: name, icon: "play", isDisabled: isStarting,
    tip: isStarting ? `An agent is starting on #${pr.number}` : skills?.find((s) => s.name === name)?.description || `Run /${name} on #${pr.number}`,
  });
  /** @type {GithubMenuSection[]} */
  const sections = [
    { id: "agent", title: null, items: agent ? [toItem({ id: "agent", label: "Go to agent", icon: "terminal", tip: agent.name })] : [] },
    { id: "fits", title: "For this PR", items: fits.map(toSkill) },
    { id: "other", title: "Other skills", items: others.map(toSkill) },
    {
      id: "links", title: null,
      items: [
        toItem({ id: "open", label: OPEN_LABEL, icon: "external" }),
        toItem({ id: "copyId", label: "Copy PR ID", icon: "copy", tip: `#${pr.number}` }),
        toItem({ id: "copyLink", label: "Copy link", icon: "copy", tip: pr.url }),
        ...(pr.branch ? [toItem({ id: "copyBranch", label: "Copy branch name", icon: "branch", tip: pr.branch })] : []),
      ],
    },
    { id: "more", title: null, items: [toItem({ id: "details", label: "Details", icon: "pr-eye" })] },
  ];
  return sections.filter((s) => s.items.length > 0);
};
