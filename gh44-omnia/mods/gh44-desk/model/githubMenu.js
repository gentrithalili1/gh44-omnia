// Pure, so tests/ can load it.
// The ▾ menu of a row in the GitHub panel tab: the one skill its PR type runs, New work with a prompt
// of one's own, links and copies, then Details.
import { OPEN_CHOICE, OPEN_LABEL } from "./githubTypes.js";

/** @typedef {"newWork" | "open" | "copyId" | "copyLink" | "copyBranch" | "details"} GithubMenuActId */
// id: a GithubMenuActId, or "skill:<name>". icon: a file in ui/icons.
/** @typedef {{ id: string, label: string, icon: string, tip: string | null, isDisabled: boolean }} GithubMenuItem */
/** @typedef {{ id: "run" | "links" | "more", title: string | null, items: GithubMenuItem[] }} GithubMenuSection */

const SKILL_ID = "skill:";

// The skill an item runs; null for the other items.
/** @param {string} id */
export const getMenuSkill = (id) => (id.startsWith(SKILL_ID) ? id.slice(SKILL_ID.length) : null);

/** @param {{ id: GithubMenuActId, label: string, icon: string, tip?: string | null }} item @returns {GithubMenuItem} */
const toItem = ({ id, label, icon, tip = null }) => ({ id, label, icon, tip, isDisabled: false });

// choice: what the PR's type runs; "open" and a skill that is not installed have no item, as Open on GitHub
// is there below. skills: the installed ones; null while they are not listed, and then every one counts.
/**
 * @param {{ row: Pick<import("./githubList.js").GithubRow, "pr">, choice: string, skills: { name: string, description?: string }[] | null, isStarting: boolean }} params
 * @returns {GithubMenuSection[]}
 */
export const getGithubMenu = ({ row: { pr }, choice, skills, isStarting }) => {
  const skill = skills?.find((s) => s.name === choice);
  const canRun = choice !== OPEN_CHOICE && (!skills || skill !== undefined);
  return [
    {
      id: "run", title: null,
      items: [
        ...(canRun ? [{
          id: `${SKILL_ID}${choice}`, label: choice, icon: "play", isDisabled: isStarting,
          tip: isStarting ? `An agent is starting on #${pr.number}` : skill?.description || `Run /${choice} on #${pr.number}`,
        }] : []),
        toItem({ id: "newWork", label: "New work with a prompt…", icon: "pencil", tip: `Write what Claude does with #${pr.number}` }),
      ],
    },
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
};
