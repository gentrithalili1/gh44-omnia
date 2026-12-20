// Pure, so tests/ can load it.
// The Overview island (03 §4.9, desk.js overviewHTML): the shown tab's team task as the right
// island draws it. With a task doc (slice 5.1): title, objective, "Plan updated … by the lead",
// pips, the plan with owners, Needs you, Blockers, Next, Decided and Recent activity. Needs you is
// the doc's open decisions plus members waiting on a permission or a question, computed here and
// never written (05 Q20, slice 5.2). Without a doc: the lead's first prompt as the objective, a Now
// row and "Want a plan here?". Times in a doc are ISO strings; the demo world's are preformatted
// ("9 min ago", "Dec 17", "6m") and pass through as they are.
import { getWaitText, STATE_WORDS } from "./states.js";
import { readTaskDoc, OWNER_YOU } from "./taskDoc.js";
import { getPendingAsk, getNoteText } from "./permission.js";
import { MINUTE_MS, HOUR_MS, DAY_MS } from "../lib/omnia/time.js";

// Recent activity shows the newest this many entries.
export const ACTIVITY_SHOWN = 20;
// Reasons that make a member a Needs you entry (model/states.js REASONS).
const NEEDS_REASONS = ["Permission", "Question"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const ISO_TIME = /^\d{4}-\d{2}-\d{2}T/;
// A child's report as omnia-alert types it into its lead: [omnia] child <name> (<address>) <state>: <result>
const CHILD_REPORT = /\[omnia\] child (.+?) \(((?:[a-z0-9_-]+\/)?t[0-9a-z]+)\) (done|blocked|needs-permission)(?::[ \t]*([^\n<]*))?/g;
const REPORT_WHAT = { done: "finished", blocked: "blocked", "needs-permission": "asked for permission" };
// A report's result is cut to this many characters in Recent activity.
const REPORT_TEXT_MAX = 120;

export const SOLO_NOTE = "Objective is the first prompt: a solo agent has no plan.";
export const TEAM_NOTE = "Objective is the lead's first prompt: the lead keeps no plan yet.";
export const NO_PROMPT = "No prompt yet.";
export const NOTHING_WAITS = "Nothing waits on you in this task.";
export const NO_BLOCKERS = "None.";
export const PLAN_TITLE = "Want a plan here?";
export const SOLO_PLAN_TEXT = "Start the work as a lead (New work › as a lead). Leads keep their plan in the task doc with omnia-task step <n> done, and Overview shows it without following every tool call.";
export const TEAM_PLAN_TEXT = "Ask the lead to set one with omnia-task init and omnia-task step add. Leads keep their plan in the task doc with omnia-task step <n> done, and Overview shows it without following every tool call.";

/**
 * @typedef {import("./world.js").DeskMember} DeskMember
 * @typedef {import("./taskDoc.js").TaskDoc} TaskDoc
 * @typedef {{ at: number | null, who: string, name: string, state: "done" | "blocked" | "needs-permission", text: string }} ChildReport
 * @typedef {{ id: string, label: string } | null} Owner
 * @typedef {{ title: string, state: string, owner: Owner, isYou: boolean, at: string }} OverviewStep
 * @typedef {{ key: string, q: string, detail: string | null, from: Owner, canAnswer: boolean, decision: string | null }} NeedsItem
 * @typedef {{ key: string, what: string, detail: string, from: Owner }} BlockerItem
 * @typedef {{ key: string, q: string, detail: string }} DecidedItem
 * @typedef {{ key: string, text: string, ago: string }} ActivityItem
 * @typedef {{ kind: "none" }
 *   | { kind: "plain", title: string, objective: string, note: string, now: { state: string, text: string, who: string },
 *       needs: NeedsItem[], isTeam: boolean, planText: string }
 *   | { kind: "task", title: string, objective: string, updated: string, pips: string[], doneLine: string, steps: OverviewStep[],
 *       needs: NeedsItem[], blockers: BlockerItem[], next: string, decided: DecidedItem[], activity: ActivityItem[] }} Overview
 */

/** @param {unknown} value @returns {number | null} */
const toTime = (value) => {
  if (typeof value !== "string" || !ISO_TIME.test(value)) return null;
  const ms = Date.parse(value);
  return Number.isNaN(ms) ? null : ms;
};

// "9 min ago", "2 hours ago", "3 days ago"; a preformatted demo value as it is.
/** @param {{ value: unknown, now: number }} params */
export const formatAgo = ({ value, now }) => {
  const at = toTime(value);
  if (at === null) return typeof value === "string" ? value : "";
  const ms = Math.max(0, now - at);
  if (ms < MINUTE_MS) return "just now";
  if (ms < HOUR_MS) return `${Math.floor(ms / MINUTE_MS)} min ago`;
  if (ms < DAY_MS) {
    const h = Math.floor(ms / HOUR_MS);
    return `${h} ${h === 1 ? "hour" : "hours"} ago`;
  }
  const d = Math.floor(ms / DAY_MS);
  return `${d} ${d === 1 ? "day" : "days"} ago`;
};

// "Dec 17" in local time; a preformatted demo value as it is.
/** @param {unknown} value */
export const formatDay = (value) => {
  const at = toTime(value);
  if (at === null) return typeof value === "string" ? value : "";
  const date = new Date(at);
  return `${MONTHS[date.getMonth()]} ${date.getDate()}`;
};

// The comp's short age (6m, 1h, 3d); a preformatted demo value as it is.
/** @param {{ value: unknown, now: number }} params */
export const formatShortAgo = ({ value, now }) => {
  const at = toTime(value);
  if (at === null) return typeof value === "string" ? value : "";
  return getWaitText({ since: at, now });
};

/** @param {{ id: string | null | undefined, byId: Map<string, DeskMember> }} params @returns {Owner} */
const ownerOf = ({ id, byId }) => {
  const m = id ? byId.get(id) : null;
  return m ? { id: m.id, label: m.label } : null;
};

/** @param {{ id: string | null | undefined, byId: Map<string, DeskMember>, lead: string }} params */
const whoText = ({ id, byId, lead }) => {
  if (!id) return "";
  if (id === OWNER_YOU) return "you";
  if (id === lead) return "the lead";
  return byId.get(id)?.label ?? id;
};

const isWaitingOnYou = (/** @type {DeskMember} */ m) => m.state === "needs" && NEEDS_REASONS.includes(m.reason ?? "");

/** @param {DeskMember | null | undefined} m */
// The same ask the tiles answer (model/permission.js, slice 3.5).
const canAnswer = (m) => Boolean(m) && getPendingAsk({ status: m }) !== null;

// Needs you: the doc's open decisions, then each member waiting on a permission or a question that
// no open decision already names.
/** @param {{ decisions: import("./taskDoc.js").TaskDecision[], team: DeskMember[], byId: Map<string, DeskMember>, now: number }} params @returns {NeedsItem[]} */
export const getNeedsYou = ({ decisions, team, byId, now }) => {
  const open = decisions.filter((d) => d.state === "open");
  const named = new Set(open.map((d) => d.from).filter(Boolean));
  return [
    ...open.map((d, i) => {
      const from = d.from ? byId.get(d.from) ?? null : null;
      return { key: `decision-${i}`, q: d.q, detail: null, from: ownerOf({ id: d.from, byId }), canAnswer: canAnswer(from), decision: d.q };
    }),
    ...team.filter((m) => isWaitingOnYou(m) && !named.has(m.id)).map((m) => {
      const wait = getWaitText({ since: m.since, now });
      return {
        key: `member-${m.id}`,
        q: getNoteText(m.msg) || `${m.label} waits for your answer.`,
        detail: [m.label, m.reason, wait].filter(Boolean).join(" · "),
        from: { id: m.id, label: m.label },
        canAnswer: canAnswer(m),
        decision: null,
      };
    }),
  ];
};

// Child reports from the lead's transcript (Q20): every "[omnia] child …" line in the texts given,
// once each (a queued report and its delivery are one), oldest first.
/** @param {{ entries: { at?: string | null, text: string }[] }} params @returns {ChildReport[]} */
export const getChildReports = ({ entries }) => {
  /** @type {Map<string, ChildReport>} */
  const seen = new Map();
  for (const entry of entries) {
    const at = toTime(entry.at);
    for (const match of String(entry.text ?? "").matchAll(CHILD_REPORT)) {
      const [, name, who, state, result] = match;
      const text = (result ?? "").trim();
      const key = `${who}|${state}|${text}`;
      const known = seen.get(key);
      if (known && (known.at === null || at === null || known.at <= at)) continue;
      seen.set(key, { at, who, name, state: /** @type {ChildReport["state"]} */ (state), text });
    }
  }
  return [...seen.values()].sort((a, b) => (a.at ?? 0) - (b.at ?? 0));
};

/** @param {string} text */
const clip = (text) => (text.length > REPORT_TEXT_MAX ? `${text.slice(0, REPORT_TEXT_MAX - 1)}…` : text);

// Recent activity: the doc's step changes plus the child reports, newest first; entries without a
// time (the demo world's) keep their order after the timed ones.
/** @param {{ activity: import("./taskDoc.js").TaskActivity[] | any[], reports: ChildReport[], byId: Map<string, DeskMember>, now: number }} params @returns {ActivityItem[]} */
export const getActivity = ({ activity, reports, byId, now }) => {
  const items = [
    ...activity.map((x, i) => ({
      key: `doc-${i}`,
      at: toTime(x.at),
      text: `${byId.get(x.who)?.label ?? x.who} ${x.what}`,
      ago: x.ago ?? formatShortAgo({ value: x.at, now }),
      order: i,
    })),
    ...reports.map((r, i) => {
      const verb = REPORT_WHAT[r.state];
      const text = r.state === "needs-permission" || !r.text ? verb : `${verb}: ${clip(r.text)}`;
      return {
        key: `report-${i}`,
        at: r.at,
        text: `${byId.get(r.who)?.label ?? r.name} ${text}`,
        ago: r.at === null ? "" : getWaitText({ since: r.at, now }),
        order: activity.length + i,
      };
    }),
  ];
  const timed = items.filter((x) => x.at !== null).sort((a, b) => /** @type {number} */ (b.at) - /** @type {number} */ (a.at));
  const untimed = items.filter((x) => x.at === null).sort((a, b) => a.order - b.order);
  return [...timed, ...untimed].slice(0, ACTIVITY_SHOWN).map(({ key, text, ago }) => ({ key, text, ago }));
};

// "“<first prompt>”", or the comp's "No prompt yet.".
/** @param {string | null | undefined} prompt */
const quoted = (prompt) => (prompt ? `“${prompt}”` : NO_PROMPT);

/**
 * The Overview of one team. `doc` is the hc doc's value (or a demo task); `members` the whole world's
 * members (owners outside the team still get a label); `reports` the lead's child reports.
 * @param {{ doc: unknown, root: DeskMember | null, members: DeskMember[], now: number, reports?: ChildReport[], firstPrompt?: string | null }} params
 * @returns {Overview}
 */
export const getOverview = ({ doc, root, members, now, reports = [], firstPrompt = null }) => {
  if (!root) return { kind: "none" };
  const byId = new Map(members.map((m) => [m.id, m]));
  const team = members.filter((m) => m.root === root.id);
  const task = readTaskDoc(doc);
  if (!task || !task.title) {
    const isTeam = team.length > 1;
    const wait = getWaitText({ since: root.since, now });
    return {
      kind: "plain",
      title: root.name,
      objective: quoted(firstPrompt),
      note: isTeam ? TEAM_NOTE : SOLO_NOTE,
      now: { state: root.state, text: getNoteText(root.msg) || STATE_WORDS[root.state] || "", who: [STATE_WORDS[root.state], wait].filter(Boolean).join(" · ") },
      needs: isTeam ? getNeedsYou({ decisions: [], team, byId, now }) : [],
      isTeam,
      planText: isTeam ? TEAM_PLAN_TEXT : SOLO_PLAN_TEXT,
    };
  }
  const lead = task.lead || root.id;
  const done = task.steps.filter((s) => s.state === "done").length;
  const raw = /** @type {{ updated?: string }} */ (doc);
  return {
    kind: "task",
    title: task.title,
    objective: task.objective,
    updated: `Plan updated ${formatAgo({ value: raw.updated ?? task.updated, now })} by ${whoText({ id: task.updatedBy || lead, byId, lead })}`,
    pips: task.steps.map((s) => s.state),
    doneLine: `${done} of ${task.steps.length} steps done`,
    steps: task.steps.map((s) => ({
      title: s.title,
      state: s.state,
      owner: s.owner === OWNER_YOU ? null : ownerOf({ id: s.owner, byId }),
      isYou: s.owner === OWNER_YOU,
      at: formatDay(s.at),
    })),
    needs: getNeedsYou({ decisions: task.decisions, team, byId, now }),
    blockers: task.blockers.map((b, i) => {
      const from = ownerOf({ id: b.from, byId });
      const since = /** @type {{ since?: string }} */ (b).since ?? formatShortAgo({ value: b.at, now });
      return { key: `blocker-${i}`, what: b.what, detail: [from?.label, since].filter(Boolean).join(" · "), from };
    }),
    next: task.next,
    decided: task.decisions.filter((d) => d.state !== "open").map((d, i) => ({
      key: `decided-${i}`,
      q: d.q,
      detail: `${d.answer ?? ""} · ${d.by ? whoText({ id: d.by, byId, lead }) : ""}`,
    })),
    activity: getActivity({ activity: task.activity, reports, byId, now }),
  };
};

// The first thing the person asked, from a transcript's user entries (oldest first): a typed
// prompt, not a tool result, a meta entry or a command's own output.
/** @param {{ entries: { text: string, isMeta?: boolean }[] }} params */
export const getFirstPrompt = ({ entries }) => {
  const first = entries.find((e) => !e.isMeta && typeof e.text === "string" && e.text.trim() && !e.text.trim().startsWith("<") && !e.text.startsWith("Caveat:"));
  return first ? first.text.trim() : null;
};

// The answer a Needs you button records on an open decision.
export const ANSWER_WORDS = { once: "Allowed once", deny: "Denied" };
