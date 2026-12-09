// The On-call settings' selects: the shared store each one puts its picks in. The rows open them
// (settings-rows.js); OncallSettings reads the picks back (settings.js).
// Where the triage skill, org and project selects put their picks.
export const TRIAGE_SKILL_SELECT = "hub.oncall.triageSkillSelect";
export const ORG_SELECT = "hub.oncall.orgSelect";
export const PROJECTS_SELECT = "hub.oncall.projectsSelect";
// The other settings picked from a select: each one's shared store.
export const SETTING_SELECTS = {
  notify: "hub.oncall.notifySelect",
  model: "hub.oncall.modelSelect",
  priorities: "hub.oncall.prioritiesSelect",
  poll: "hub.oncall.pollSelect",
  catchUp: "hub.oncall.catchUpSelect",
};
/** @typedef {keyof typeof SETTING_SELECTS} SettingSelect */
