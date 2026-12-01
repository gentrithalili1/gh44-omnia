// The Home tab's view of the watcher's alerts: what needs you now and today, what was dismissed,
// what to toast, and the skills the watcher may pick from.
// Pure, so tests/ can load it without Herdr.
import { GITHUB_SITUATIONS, LINEAR_SITUATIONS, getDefaultSkill, isLinkEntry, isModelPickOn } from "../settings.js";
import { withKind } from "./service/watch.mjs";
/** @typedef {import("./service/watch.mjs").Alert} Alert */

// An alert as it was toasted: per version, so a change on the item toasts again.
/** @param {Alert} alert */
export const dismissKey = (alert) => `${alert.id}@${alert.version}`;

// An alert closed with ×: which version, and the check that made it. A later version comes back
// with only the events found after that check.
/** @typedef {{ id: string, version: string, changedAt: string }} Dismissal */

/** @param {Alert} alert @returns {Dismissal} */
export const toDismissal = (alert) => ({ id: alert.id, version: alert.version, changedAt: alert.changedAt });

/** @param {unknown} saved @returns {Dismissal[]} */
export const readDismissals = (saved) => (Array.isArray(saved)
  ? saved.filter((d) => d && typeof d.id === "string" && typeof d.version === "string" && typeof d.changedAt === "string")
  : []);

/** @param {Alert[]} alerts */
const newestFirst = (alerts) => [...alerts].sort((a, b) => b.changedAt.localeCompare(a.changedAt));

// An alert after its latest dismissal: hidden while unchanged; changed since, it shows only the
// events after the dismissed check, since then.
/** @param {{ alert: Alert, dismissed: Dismissal[] }} params @returns {Alert | null} */
function afterDismissal({ alert, dismissed }) {
  const last = dismissed.filter((d) => d.id === alert.id).sort((a, b) => b.changedAt.localeCompare(a.changedAt))[0];
  if (!last) return alert;
  if (last.version === alert.version) return null;
  return { ...alert, since: last.changedAt, events: alert.events.filter((e) => e.checkedAt > last.changedAt) };
}

// Alerts the model (or the rules) said need you, not dismissed, by how soon. Undecided and
// "none" ones stay hidden.
/** @param {{ alerts: Alert[], dismissed: Dismissal[] }} params @returns {{ now: Alert[], today: Alert[] }} */
export function getShownAlerts({ alerts, dismissed }) {
  const shown = alerts.filter((a) => a.verdict?.needsYou).flatMap((a) => afterDismissal({ alert: a, dismissed }) ?? []);
  return { now: newestFirst(shown.filter((a) => a.verdict?.urgency === "now")), today: newestFirst(shown.filter((a) => a.verdict?.urgency === "today")) };
}

// The watcher's alerts.json read back safely.
/** @param {unknown} saved @returns {{ checkedAt: string | null, alerts: Alert[] }} */
export function readAlertsFile(saved) {
  const s = /** @type {Record<string, any>} */ (saved && typeof saved === "object" ? saved : {});
  const items = s.items && typeof s.items === "object" ? Object.values(s.items) : [];
  return {
    checkedAt: typeof s.checkedAt === "string" ? s.checkedAt : null,
    alerts: items.filter((a) => a && typeof a.id === "string" && typeof a.version === "string" && Array.isArray(a.events)).map(withKind),
  };
}

// Needs-you alerts not toasted yet; ones the watcher already showed on macOS (Herdr was closed) are skipped.
/** @param {{ alerts: Alert[], toasted: string[] }} params */
export const getUntoasted = ({ alerts, toasted }) => alerts.filter((a) => a.verdict?.needsYou && !a.notifiedAt && !toasted.includes(dismissKey(a)));

// One tab's part of brain/skills.json: its skills, each case's default and the cases that let the model pick.
/** @param {{ skills: import("../settings.js").Skills, tab: "github" | "linear" }} params @returns {import("./service/verdict.mjs").SkillList} */
const toSkillList = ({ skills, tab }) => {
  const situations = tab === "github" ? GITHUB_SITUATIONS : LINEAR_SITUATIONS;
  return {
    names: skills[tab].list.map((s) => s.name).filter((name) => !isLinkEntry(name)),
    defaults: Object.fromEntries(situations.map((sit) => [sit.id, getDefaultSkill({ skills, tab, situation: sit.id })])),
    picks: situations.filter((sit) => isModelPickOn({ skills, tab, situation: sit.id })).map((sit) => sit.id),
  };
};

// What the panel hands the watcher (brain/skills.json): the GitHub and Linear tabs' skills.
/** @param {import("../settings.js").Skills} skills @returns {import("./service/verdict.mjs").SkillLists} */
export const getSkillLists = (skills) => ({ github: toSkillList({ skills, tab: "github" }), linear: toSkillList({ skills, tab: "linear" }) });

// The watcher's picks.json read back safely: the model's skill per item url.
/** @param {unknown} saved @returns {Record<string, import("../row-action.js").ModelPick>} */
export function readPicksFile(saved) {
  const s = /** @type {Record<string, any>} */ (saved && typeof saved === "object" ? saved : {});
  const items = s.items && typeof s.items === "object" ? Object.entries(s.items) : [];
  return Object.fromEntries(items.filter(([, p]) => p && typeof p.skill === "string" && typeof p.reason === "string")
    .map(([url, p]) => [url, { skill: p.skill, reason: p.reason, updatedAt: typeof p.updatedAt === "string" ? p.updatedAt : null }]));
}
