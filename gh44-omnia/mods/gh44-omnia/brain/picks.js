// The model's skill picks on GitHub and Linear rows: what the panel hands the Brain service
// (brain/skills.json) and the picks it reads back from the verdicts.
// Pure, so tests/ can load it without Herdr.
import { GITHUB_SITUATIONS, LINEAR_SITUATIONS, getDefaultSkill, getCaseActions, isModelPickOn, isLinkEntry } from "../settings.js";
import { verdictKey } from "./service/verdict.mjs";

/** @typedef {import("./service/verdict.mjs").SkillList} SkillList */
/** @typedef {import("./service/verdict.mjs").SkillLists} SkillLists */
/** @typedef {import("./service/verdict.mjs").Verdict} Verdict */
/** @typedef {import("../row-action.js").ModelPick} ModelPick */

// Per case that lets the model pick: the skills its rows show (no link entries), in the case's
// order, and its default. The same set a row takes the model's pick from (row-action.js getRowActions).
/** @param {{ skills: import("../settings.js").Skills, tab: "github" | "linear" }} params @returns {SkillList} */
const toSkillList = ({ skills, tab }) => {
  const situations = tab === "github" ? GITHUB_SITUATIONS : LINEAR_SITUATIONS;
  const cases = situations.filter((sit) => isModelPickOn({ skills, tab, situation: sit.id })).map((sit) => [sit.id, {
    names: getCaseActions({ skills, tab, situation: sit.id }).filter((name) => !isLinkEntry(name)),
    caseDefault: getDefaultSkill({ skills, tab, situation: sit.id }),
  }]);
  return { cases: Object.fromEntries(cases) };
};

// brain/skills.json: the GitHub and Linear tabs' runnable skills.
/** @param {import("../settings.js").Skills} skills @returns {SkillLists} */
export const getSkillLists = (skills) => ({ github: toSkillList({ skills, tab: "github" }), linear: toSkillList({ skills, tab: "linear" }) });

// Per item url, the model's skill for the item's current version; none for an item my rule ignores.
/**
 * @param {{ snapshot: import("./service/watch.mjs").Snapshot | null, issues: import("./service/watch-linear.mjs").IssueSnapshot | null,
 *   verdicts: Record<string, Verdict> }} params
 * @returns {Record<string, ModelPick>}
 */
export function getPicks({ snapshot, issues, verdicts }) {
  const items = [...Object.values(snapshot?.items ?? {}), ...Object.values(issues?.items ?? {})];
  return Object.fromEntries(items.flatMap((item) => {
    const verdict = verdicts[verdictKey(item)];
    return verdict?.skill && !verdict.isIgnored ? [[item.url, { skill: verdict.skill, reason: verdict.reason, updatedAt: item.updatedAt }]] : [];
  }));
}
