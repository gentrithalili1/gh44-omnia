// The On-call settings' selects: the shared store each one puts its picks in. The rows open them
// (settings-rows.js); OncallSettings reads the picks back (settings.js).
// Where the triage skill, org and project selects put their picks.
export const TRIAGE_SKILL_SELECT = "omnia.oncall.triageSkillSelect";
export const ORG_SELECT = "omnia.oncall.orgSelect";
export const PROJECTS_SELECT = "omnia.oncall.projectsSelect";
// The other settings picked from a select: each one's shared store.
export const SETTING_SELECTS = {
  notify: "omnia.oncall.notifySelect",
  model: "omnia.oncall.modelSelect",
  priorities: "omnia.oncall.prioritiesSelect",
  poll: "omnia.oncall.pollSelect",
  catchUp: "omnia.oncall.catchUpSelect",
};
/** @typedef {keyof typeof SETTING_SELECTS} SettingSelect */
