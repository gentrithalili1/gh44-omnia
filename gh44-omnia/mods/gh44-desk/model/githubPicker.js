// Pure, so tests/ can load it.
// The skill picker the PR details dialog and Settings › GitHub share (parts/githubSkillPicker.js), and
// the dialog's main button. The options and choices are model/githubTypes.js's.
import { OPEN_CHOICE, OPEN_LABEL, getGithubType } from "./githubTypes.js";

/** @typedef {{ value: string, label: string, description: string }} ChoiceOption */
/** @typedef {import("./githubTypes.js").GithubTypeId} GithubTypeId */

export const SKILL_PICKER_COPY = { search: "Search skills", noMatch: "No matches", missing: "not installed", loading: "Loading skills…", failed: "Couldn't load the skills" };

// getChoiceOptions's note on a chosen skill that is gone.
const MISSING_NOTE = "Not installed";

/** @param {{ options: ChoiceOption[], choice: string }} params */
export const isChoiceMissing = ({ options, choice }) => options.some((o) => o.value === choice && o.description === MISSING_NOTE);

// A choice by the skill's full name: "code-review" alone could be gh44-code-review or another skill.
// The list's row buttons keep the short one (getChoiceLabel).
/** @param {string} choice */
export const getFullChoiceLabel = (choice) => (choice === OPEN_CHOICE ? OPEN_LABEL : choice);

// The line under the menu's rows while the skills are not all there; an error has Try again.
/** @param {"loading" | "ready" | "error"} status @returns {{ text: string, isError: boolean } | null} */
export const getSkillsNote = (status) => {
  switch (status) {
    case "loading":
      return { text: SKILL_PICKER_COPY.loading, isError: false };
    case "error":
      return { text: SKILL_PICKER_COPY.failed, isError: true };
    case "ready":
      return null;
    default: {
      /** @type {never} */
      const unknownStatus = status;
      throw new Error(`unknown skills status: ${unknownStatus}`);
    }
  }
};

// The menu's rows for what is typed, the picked one first.
/** @param {{ options: ChoiceOption[], choice: string, query: string }} params @returns {import("./newWork.js").NwGroup[]} */
export const getPickerGroups = ({ options, choice, query }) => {
  const q = query.trim().toLowerCase();
  const isMissing = isChoiceMissing({ options, choice });
  const ordered = [...options.filter((o) => o.value === choice), ...options.filter((o) => o.value !== choice)];
  const shown = ordered.map((o) => ({
    value: o.value, label: getFullChoiceLabel(o.value), icon: o.value === OPEN_CHOICE ? "external" : "skill", hint: isMissing && o.value === choice ? SKILL_PICKER_COPY.missing : "",
  })).filter((o) => o.label.toLowerCase().includes(q));
  return shown.length > 0 ? [{ title: null, options: shown }] : [];
};

// The types that do not run their default: what Reset to defaults changes.
/** @template {{ id: GithubTypeId, choice: string }} T @param {T[]} types @returns {T[]} */
export const getChangedTypes = (types) => types.filter((t) => t.choice !== getGithubType(t.id).defaultSkill);

// The dialog's main button, with the skill's full name, or null when Open on GitHub, always there, is all it does.
/** @param {import("./githubList.js").GithubAction} action @returns {{ label: string, iconName: string | null, isDisabled: boolean } | null} */
export const getMainButton = (action) => {
  switch (action.kind) {
    case "agent":
      return { label: action.label, iconName: null, isDisabled: false };
    case "run":
      return { label: `Run ${action.skill ?? action.label}`, iconName: "play", isDisabled: false };
    case "starting":
      return { label: action.label, iconName: null, isDisabled: true };
    case "open":
      return null;
    default: {
      /** @type {never} */
      const unknownKind = action.kind;
      throw new Error(`unknown PR action: ${unknownKind}`);
    }
  }
};
