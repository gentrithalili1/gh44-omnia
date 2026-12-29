// Pure, so tests/ can load it.
// The GitHub panel tab's ten kinds of PR and the one skill each runs from its button, or "open" for
// the PR's page. Same kinds and order as gh44-omnia's settings.js GITHUB_SITUATIONS, whose file
// brings every tab's skill settings along, so the rules are written again here (tests compare them).
import { getUnresolvedThreads, isReadyToApprove, isRepliedTo } from "../lib/omnia/filters.js";
import { toRecord } from "../lib/omnia/guards.js";

/** @typedef {"myConflicts" | "myChecksFailing" | "myChangesRequested" | "myUnresolvedComments" | "myApproved" | "myDraft" | "myPullRequest" | "othersReadyToApprove" | "othersReplied" | "othersPullRequest"} GithubTypeId */
// A PR as lib/omnia/github.js toPullRequest reads it, whether its branch is in a fork, what others did on it and
// when I last did something (model/githubNews.js).
/**
 * @typedef {{ id: string, number: number, title: string, url: string, author: string, authorAvatarUrl?: string | null, assignees: string[],
 *   branch: string, isFork: boolean, isDraft: boolean, hasConflicts: boolean, labels: string[], labelColors: Record<string, string>,
 *   ci: "passing" | "failing" | "pending" | "none", failingChecks: string[], requestedUsers: string[], requestedTeams: { value: string, label: string }[],
 *   reviewers: string[], reviews: import("../lib/omnia/filters.js").Review[], headCommittedAt: string | null, decision: string | null,
 *   additions: number, deletions: number, createdAt: string, threads: import("../lib/omnia/filters.js").ReviewThread[],
 *   acts: import("./githubNews.js").PrAct[], mineAt: string | null }} GithubPr
 */
// icon: a file in ui/icons; tone: a color role of model/tokens.js.
/** @typedef {{ id: GithubTypeId, label: string, icon: string, tone: string, defaultSkill: string }} GithubType */

// A type's stored choice that opens the PR's page. No skill has this name.
export const OPEN_CHOICE = "open";
export const OPEN_LABEL = "Open on GitHub";

/** @type {GithubType[]} */
export const GITHUB_TYPES = [
  { id: "myConflicts", label: "My PR with conflicts", icon: "pr-fix", tone: "blockedText", defaultSkill: "gh44-resolve-conflicts" },
  { id: "myChecksFailing", label: "My PR, checks failing", icon: "pr-fix", tone: "blockedText", defaultSkill: "gh44-address-review" },
  { id: "myChangesRequested", label: "My PR, changes requested", icon: "pr-fix", tone: "blockedText", defaultSkill: "gh44-address-review" },
  { id: "myUnresolvedComments", label: "My PR, unresolved comments", icon: "pr-reply", tone: "blockedText", defaultSkill: "gh44-address-review" },
  { id: "myApproved", label: "My PR, approved", icon: "pr-merge", tone: "done", defaultSkill: OPEN_CHOICE },
  { id: "myDraft", label: "My draft PR", icon: "pr-draft", tone: "textSubtle", defaultSkill: OPEN_CHOICE },
  { id: "myPullRequest", label: "My PR", icon: "pr-clock", tone: "textSubtle", defaultSkill: OPEN_CHOICE },
  { id: "othersReadyToApprove", label: "Someone else's PR, ready to approve", icon: "pr-merge", tone: "done", defaultSkill: OPEN_CHOICE },
  { id: "othersReplied", label: "Someone else's PR, replied to you", icon: "pr-reply", tone: "needsText", defaultSkill: OPEN_CHOICE },
  { id: "othersPullRequest", label: "Someone else's PR", icon: "pr-eye", tone: "needsText", defaultSkill: "gh44-code-review" },
];

// A PR's kind: the first that fits (gh44-omnia's getGithubSituation).
/** @param {{ pr: GithubPr, login: string | null }} params @returns {GithubTypeId} */
export const getGithubTypeId = ({ pr, login }) => {
  if (isReadyToApprove({ pr, login })) return "othersReadyToApprove";
  if (isRepliedTo({ pr, login })) return "othersReplied";
  if (!login || pr.author !== login) return "othersPullRequest";
  if (pr.hasConflicts) return "myConflicts";
  if (pr.ci === "failing") return "myChecksFailing";
  if (pr.decision === "CHANGES_REQUESTED") return "myChangesRequested";
  if (getUnresolvedThreads({ pr, login }).length > 0) return "myUnresolvedComments";
  if (pr.decision === "APPROVED") return "myApproved";
  return pr.isDraft ? "myDraft" : "myPullRequest";
};

/** @param {GithubTypeId} id @returns {GithubType} */
export const getGithubType = (id) => {
  const type = GITHUB_TYPES.find((t) => t.id === id);
  if (!type) throw new Error(`unknown PR type: ${id}`);
  return type;
};

/** @param {GithubTypeId} id */
export const isOthersType = (id) => id === "othersReadyToApprove" || id === "othersReplied" || id === "othersPullRequest";

// The review skills by gh44-omnia's rule (settings.js getReviewSkills): the built-in one, and the first its
// Settings show for "Someone else's PR".
const BUILT_IN_REVIEW_SKILL = "gh44-code-review";
// Its entries that are no skill: "(open)", "(checks)" and the like, and Ask.
const NO_SKILL = /^(\(.*\)|ask)$/;
/** @param {unknown} omniaSettings what gh44-omnia saved. @returns {string[]} */
export const getReviewSkills = (omniaSettings) => {
  const { order, hidden } = toRecord(toRecord(toRecord(toRecord(toRecord(omniaSettings).skills).github).cases).othersPullRequest);
  const first = Array.isArray(order) ? order.find((name) => !(Array.isArray(hidden) && hidden.includes(name))) : null;
  return [...new Set([...(typeof first === "string" && !NO_SKILL.test(first) ? [first] : []), BUILT_IN_REVIEW_SKILL])];
};

// More skills that read the PR by its link and leave the folder they start in as it is; the join ones work
// in worktrees of their own. Not here: security-review reviews the branch checked out, and join-review
// writes its report into the folder.
const READING_SKILLS = ["review-pr", "code-review", "join-code-review", "join-code-rereview"];

// What a review skill fetches itself. pr: the PR's head. more: maybe origin's default branch too, as
// the join ones do; so may any skill not known here. nothing: it reads the PR from gh alone.
/** @type {Record<string, "pr" | "nothing">} */
const SKILL_FETCHES = { [BUILT_IN_REVIEW_SKILL]: "pr", "review-pr": "pr", "code-review": "nothing" };
/** @param {string} skill @returns {"pr" | "more" | "nothing"} */
export const getSkillFetches = (skill) => SKILL_FETCHES[skill] ?? "more";

// Whether a skill runs in the repo's main checkout: a review of someone else's PR. Any other may change
// files, so it gets the PR's worktree.
/** @param {{ typeId: GithubTypeId, skill: string, reviewSkills: string[] }} params */
export const isReviewRun = ({ typeId, skill, reviewSkills }) => isOthersType(typeId) && (reviewSkills.includes(skill) || READING_SKILLS.includes(skill));

/** @param {GithubTypeId} id */
export const getGithubTypeRank = (id) => GITHUB_TYPES.findIndex((t) => t.id === id);

// "code-review" for gh44-code-review; the open choice in words.
/** @param {string} choice */
export const getChoiceLabel = (choice) => (choice === OPEN_CHOICE ? OPEN_LABEL : choice.replace(/^gh44-/, ""));

// What a type runs: the stored choice, else its default.
/** @param {{ saved: unknown, typeId: GithubTypeId }} params @returns {string} */
export const getTypeChoice = ({ saved, typeId }) => {
  const choice = toRecord(saved)[typeId];
  return typeof choice === "string" && choice.trim() ? choice : getGithubType(typeId).defaultSkill;
};

// The stored choices after one changed; a type back on its default is not stored.
/** @param {{ saved: unknown, typeId: GithubTypeId, choice: string }} params @returns {Record<string, string>} */
export const setTypeChoice = ({ saved, typeId, choice }) => {
  const { [typeId]: _old, ...rest } = toRecord(saved);
  return choice === getGithubType(typeId).defaultSkill ? rest : { ...rest, [typeId]: choice };
};

// The skill picker's options: Open on GitHub, then the skills; a chosen skill that is gone stays, so
// the picker can show it. skills null: not listed yet. isComplete: all are listed, so a missing one is not installed.
/** @param {{ skills: { name: string, description?: string }[] | null, choice: string, isComplete?: boolean }} params @returns {{ value: string, label: string, description: string }[]} */
export const getChoiceOptions = ({ skills, choice, isComplete = skills !== null }) => {
  const list = skills ?? [];
  const lost = choice !== OPEN_CHOICE && !list.some((s) => s.name === choice) ? [{ name: choice, description: isComplete ? "Not installed" : "" }] : [];
  return [
    { value: OPEN_CHOICE, label: OPEN_LABEL, description: "" },
    ...[...lost, ...list].map((s) => ({ value: s.name, label: getChoiceLabel(s.name), description: s.description ?? "" })),
  ];
};
