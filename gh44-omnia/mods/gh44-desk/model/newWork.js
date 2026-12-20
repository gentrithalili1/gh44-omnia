// Pure, so tests/ can load it.
// New work (03 §2.5 and §4.8, desk.js renderNewWork, newWork, startNew): one field, then a sentence
// "Start in [space] on [checkout] as [type] on [machine]". This module picks what the dialog shows
// when it opens (preselection), the sentence's options, and what Start runs: omnia-work, omnia-child
// (both tagged omnia.start=<nonce>, 05 Q25), or Herdr's tab.new and space.new where the CLIs do not
// reach (a space's current checkout, another machine). It also finds the agent a start made.
import { getQuickName, getWorkPromptArgs } from "../lib/agents/newAgent.js";
import { getLeadPrompt } from "../lib/agents/leads.js";
import { getTriggerQuery } from "../lib/agents/triggers.js";
import { isLead } from "./team.js";
import { LOCAL_MACHINE } from "./world.js";

// Copy, verbatim from desk.js where the comp has it.
export const NEW_WORK_COPY = {
  title: "New work",
  placeholder: "Fix the #171 review comments in the layout recipe",
  start: "Start in",
  on: "on",
  as: "as",
  recent: "Recent",
  cancel: "Cancel",
  startButton: "Start",
  close: "Close new work",
  empty: "Describe the work first.",
  newWorktree: "+ new worktree",
  thisComputer: "this computer",
  agent: "an agent",
  lead: "a lead",
};

const NW_TYPES = ["agent", "lead", "child"];
const NW_CHECKOUTS = ["new", "current"];
// Labels Desk puts on an agent it starts: the start's nonce (how Desk finds it, Q25) and its name
// (team.js reads omnia.name first, so the tab is named from the prompt at once).
export const START_LABEL = "omnia.start";
export const NAME_LABEL = "omnia.name";
export const ROLE_LABEL = "omnia.role";
export const LEAD_ROLE = "lead";
// Recent sentences kept, and how many chips the footer shows (the comp shows two).
export const RECENT_MAX = 5;
const RECENT_SHOWN = 2;
// A recent chip holds the first line, cut to this many characters.
const RECENT_CHARS = 60;
// The comp's Recent chips, for the demo world.
export const DEMO_RECENT = ["/gh44-address-review #171", "/gh44-learn tidy"];
// hc names: 1-32 of a-z 0-9 - _ (omnia-child slugs a name the same way).
const HC_NAME_MAX = 32;
// A branch named from the task's first words, as omnia-work's branch_from_task does.
const BRANCH_WORDS = 5;
const BRANCH_MAX = 40;
const URL = /https?:\/\/\S+/g;

/**
 * @typedef {{ space: string | null, checkout: string, type: string, machine: string }} NwChoice
 * @typedef {{ value: string, label: string }} NwOption
 * @typedef {import("./world.js").DeskWorld} DeskWorld
 * @typedef {{ id: string, name: string, folder?: string | null, branch?: string | null, machine?: string | null }} NwSpace
 * @typedef {{ id: string, name: string, cwd: string | null, space: string | null }} NwLead
 * @typedef {{ kind: "work", args: string[], tail: string[], labels: Record<string, string>, command: "omnia-work" }
 *   | { kind: "child", lead: string, cwd: string | null, args: string[], tail: string[], labels: Record<string, string>, command: "omnia-child" }
 *   | { kind: "tab", space: string, name: string, task: string, labels: Record<string, string> }
 *   | { kind: "space", machine: string, name: string, task: string, labels: Record<string, string> }} StartPlan
 */

/** @param {string} value */
const isType = (value) => NW_TYPES.includes(value);
/** @param {string} value */
const isCheckout = (value) => NW_CHECKOUTS.includes(value);

// The lead a tab offers "a child of" for: the shown team tab's root, when it leads (desk.js newWork).
/** @param {{ world: DeskWorld, tab: { kind: string, root?: string | null } | null }} params @returns {string | null} */
export const getTabLead = ({ world, tab }) => {
  if (!tab || tab.kind !== "team" || !tab.root) return null;
  return isLead({ members: world.members, id: tab.root }) ? tab.root : null;
};

// What the dialog shows when it opens (desk.js newWork). A lead from a lead's menu preselects "a
// child of" it; a space from a space's menu preselects that space; else the shown tab's space, else
// the last pick. The shown tab's lead is offered as the child option either way. Defaults from
// Settings › New work (6.2) fill a type or checkout that is not set.
/**
 * @param {{ world: DeskWorld, tab: { kind: string, root?: string | null } | null, last: Partial<NwChoice> | null,
 *   lead?: string | null, space?: string | null, defaults?: { type?: string | null, checkout?: string | null } }} params
 * @returns {{ choice: NwChoice, lead: string | null }}
 */
export const getPreselection = ({ world, tab, last, lead = null, space = null, defaults = {} }) => {
  const known = (/** @type {string | null | undefined} */ id) => (id && world.spaces.some((s) => s.id === id) ? id : null);
  const memberSpace = (/** @type {string | null | undefined} */ id) => world.members.find((m) => m.id === id)?.space ?? null;
  const leadId = lead && world.members.some((m) => m.id === lead) ? lead : null;
  const offered = leadId ?? getTabLead({ world, tab });
  const tabRoot = tab?.kind === "team" ? tab.root ?? null : null;
  const pickedSpace = known(space)
    ?? (leadId ? known(memberSpace(leadId)) : null)
    ?? known(memberSpace(tabRoot))
    ?? known(last?.space)
    ?? world.spaces[0]?.id ?? null;
  const defaultType = defaults.type && isType(defaults.type) && defaults.type !== "child" ? defaults.type : "agent";
  const type = leadId ? "child" : defaultType;
  const lastCheckout = last?.checkout && isCheckout(last.checkout) ? last.checkout : null;
  const defaultCheckout = defaults.checkout && isCheckout(defaults.checkout) ? defaults.checkout : "new";
  const machine = world.spaces.find((s) => s.id === pickedSpace)?.machine ?? LOCAL_MACHINE;
  return { choice: { space: pickedSpace, checkout: lastCheckout ?? defaultCheckout, type, machine }, lead: offered };
};

// A new space pick brings its machine along (a space lives on one machine).
/** @param {{ world: DeskWorld, choice: NwChoice, space: string }} params @returns {NwChoice} */
export const pickSpace = ({ world, choice, space }) => ({
  ...choice, space, machine: world.spaces.find((s) => s.id === space)?.machine ?? choice.machine,
});

// The sentence's options (desk.js renderNewWork).
/** @param {{ spaces: NwSpace[] }} params @returns {NwOption[]} */
export const getSpaceOptions = ({ spaces }) => spaces.map((s) => ({ value: s.id, label: s.name }));

/** @param {{ space: NwSpace | null }} params @returns {NwOption[]} */
export const getCheckoutOptions = ({ space }) => [
  { value: "new", label: NEW_WORK_COPY.newWorktree },
  { value: "current", label: `${space?.branch || space?.name || "this folder"} (current)` },
];

/** @param {{ leadName: string | null }} params @returns {NwOption[]} */
export const getTypeOptions = ({ leadName }) => [
  { value: "agent", label: NEW_WORK_COPY.agent },
  { value: "lead", label: NEW_WORK_COPY.lead },
  ...(leadName ? [{ value: "child", label: `a child of ${leadName}` }] : []),
];

// This computer, then every other machine a space lives on.
/** @param {{ spaces: { machine?: string | null }[] }} params @returns {NwOption[]} */
export const getMachineOptions = ({ spaces }) => {
  const others = [...new Set(spaces.map((s) => s.machine ?? LOCAL_MACHINE).filter((m) => m !== LOCAL_MACHINE))];
  return [{ value: LOCAL_MACHINE, label: NEW_WORK_COPY.thisComputer }, ...others.map((m) => ({ value: m, label: m }))];
};

// The label of a value among options, or the value itself.
/** @param {{ options: NwOption[], value: string | null }} params */
export const getOptionLabel = ({ options, value }) => options.find((o) => o.value === value)?.label ?? value ?? "";

// A choice that still fits its options: a child without a lead to offer falls back to an agent.
/** @param {{ choice: NwChoice, lead: string | null }} params @returns {NwChoice} */
export const fitChoice = ({ choice, lead }) => (choice.type === "child" && !lead ? { ...choice, type: "agent" } : choice);

// The name a new agent shows until Haiku names it: the prompt's first words (lib getQuickName).
/** @param {string} text */
export const getStartName = (text) => getQuickName(text.trim());

// An hc terminal name from a display name.
/** @param {string} name */
export const getHcName = (name) => name.toLowerCase().replace(/[^a-z0-9_-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, HC_NAME_MAX).replace(/-+$/, "");

// A branch from the task's first words ("Fix the login redirect" → fix-the-login-redirect), as
// omnia-work names one; `fallback` when no word is left.
/** @param {{ text: string, fallback: string }} params */
export const getBranchName = ({ text, fallback }) => {
  const words = text.replace(URL, " ").toLowerCase().split(/[^a-z0-9]+/).filter(Boolean).slice(0, BRANCH_WORDS).join("-");
  return words.slice(0, BRANCH_MAX).replace(/-+$/, "") || fallback;
};

// A nonce for omnia.start: short, unique enough within a session, a valid label value.
/** @param {{ now: number, salt: number }} params */
export const getStartNonce = ({ now, salt }) => `n${now.toString(36)}${Math.abs(Math.floor(salt)).toString(36)}`;

/** @param {Record<string, string>} labels @returns {string[]} */
export const getLabelArgs = (labels) => Object.entries(labels).flatMap(([k, v]) => ["--label", `${k}=${v}`]);

// The CLI's whole argument list: its options, its labels (when the installed CLI takes --label),
// then the task.
/** @param {{ plan: { args: string[], tail: string[], labels: Record<string, string> }, hasLabels: boolean }} params */
export const getCliArgs = ({ plan, hasLabels }) => [...plan.args, ...(hasLabels ? getLabelArgs(plan.labels) : []), ...plan.tail];

// What Start runs (desk.js startNew, 03 §2.5):
// - a child: omnia-child as if from the lead's terminal, in the lead's folder (current) or a new
//   worktree of its repo (new); it joins its lead's space and tab.
// - another machine: a tab in the picked space when it lives there, else a new space there.
// - the space's current checkout: a tab in that space.
// - a new worktree: omnia-work on the space's folder (it finds the main checkout), --lead for a lead.
// A lead's first message is the lead brief with its topic; its words still name the branch.
/**
 * @param {{ text: string, choice: NwChoice, space: NwSpace | null, lead: NwLead | null, nonce: string, brief?: string | null }} params
 * @returns {StartPlan}
 */
export const getStartPlan = ({ text, choice, space, lead, nonce, brief = null }) => {
  const task = text.trim();
  const name = getStartName(task);
  const isLeadType = choice.type === "lead";
  const labels = { [START_LABEL]: nonce, [NAME_LABEL]: name, ...(isLeadType ? { [ROLE_LABEL]: LEAD_ROLE } : {}) };
  if (choice.type === "child" && lead) {
    const worktree = choice.checkout === "new" && lead.cwd ? ["--worktree", lead.cwd, getBranchName({ text: task, fallback: `work-${nonce}` })] : [];
    const hcName = getHcName(name);
    return {
      kind: "child", command: "omnia-child", lead: lead.id, cwd: lead.cwd,
      args: [...worktree, ...(hcName ? ["--name", hcName] : [])], tail: ["--", task], labels: { [START_LABEL]: nonce, [NAME_LABEL]: name },
    };
  }
  const first = isLeadType ? getLeadPrompt({ task, brief }) : task;
  const spaceMachine = space?.machine ?? LOCAL_MACHINE;
  if (choice.machine !== LOCAL_MACHINE) {
    if (space && spaceMachine === choice.machine) return { kind: "tab", space: space.id, name, task: first, labels };
    return { kind: "space", machine: choice.machine, name, task: first, labels };
  }
  if (choice.checkout === "current" && space && spaceMachine === LOCAL_MACHINE) return { kind: "tab", space: space.id, name, task: first, labels };
  const repo = space?.folder || "auto";
  return {
    kind: "work", command: "omnia-work",
    args: ["--repo", repo, ...(isLeadType ? ["--lead"] : [])], tail: getWorkPromptArgs({ first, task }), labels,
  };
};

// The brief's own name for this: one function that turns the dialog's choice into a start.
export const getStartArgs = getStartPlan;

// The toast after Start (desk.js startNew). A start through Herdr's tab.new names no CLI.
/** @param {{ plan: StartPlan, spaceName: string | null, isHaikuOn: boolean }} params */
export const getStartToast = ({ plan, spaceName, isHaikuOn }) => {
  const where = spaceName ? ` in ${spaceName}` : "";
  const haiku = isHaikuOn ? " Haiku names it in a few seconds." : "";
  switch (plan.kind) {
    case "work":
    case "child":
      return `Started with ${plan.command}${where}.${haiku}`;
    case "tab":
      return `Started${where}.${haiku}`;
    case "space":
      return `Started on ${plan.machine}.${haiku}`;
    default: {
      /** @type {never} */
      const unknownPlan = plan;
      throw new Error(`unknown start plan: ${JSON.stringify(unknownPlan)}`);
    }
  }
};

/**
 * What a start knows to find its agent by.
 * @typedef {{ nonce: string, known: string[], address?: string | null, folder?: string | null, space?: string | null,
 *   machine?: string | null, knownSpaces?: string[] }} StartMatch
 * @typedef {{ address: string, state?: string, labels?: Record<string, string> | null, cwd?: string | null }} SeenTerminal
 * @typedef {{ address: string, space?: string | null }} SeenAgent
 * @typedef {{ id: string, machine?: string | null }} SeenSpace
 */

// The agent a start made: its omnia.start label; else the address omnia-child printed; else a new
// terminal in the folder omnia-work printed; else a new agent in the picked space (tab.new) or in a
// new space on the machine (space.new). New means not among `known` (the addresses before Start).
/** @param {{ match: StartMatch, terminals: SeenTerminal[], agents?: SeenAgent[], spaces?: SeenSpace[] }} params @returns {string | null} */
export const findStarted = ({ match, terminals, agents = [], spaces = [] }) => {
  const live = terminals.filter((t) => (t.state ?? "live") === "live");
  const byLabel = live.find((t) => t.labels?.[START_LABEL] === match.nonce);
  if (byLabel) return byLabel.address;
  if (match.address && live.some((t) => t.address === match.address)) return match.address;
  const known = new Set(match.known);
  const fresh = live.filter((t) => !known.has(t.address));
  if (match.folder) {
    const folder = match.folder.replace(/\/+$/, "");
    const inFolder = fresh.find((t) => (t.cwd ?? "").replace(/\/+$/, "") === folder);
    if (inFolder) return inFolder.address;
  }
  const freshAgents = agents.filter((a) => !known.has(a.address));
  if (match.space) return freshAgents.find((a) => a.space === match.space)?.address ?? null;
  if (match.machine) {
    const knownSpaces = new Set(match.knownSpaces ?? []);
    const newSpaces = new Set(spaces.filter((s) => s.machine === match.machine && !knownSpaces.has(s.id)).map((s) => s.id));
    return freshAgents.find((a) => a.space && newSpaces.has(a.space))?.address ?? null;
  }
  return null;
};

// Recents: the started text's first line, newest first, no repeats.
/** @param {{ recent: unknown, text: string }} params @returns {string[]} */
export const addRecent = ({ recent, text }) => {
  const line = text.trim().split("\n")[0].trim().slice(0, RECENT_CHARS).trim();
  const list = Array.isArray(recent) ? recent.filter((r) => typeof r === "string" && r) : [];
  if (!line) return list.slice(0, RECENT_MAX);
  return [line, ...list.filter((r) => r !== line)].slice(0, RECENT_MAX);
};

// The chips the footer shows: the comp's two in the demo world.
/** @param {{ recent: unknown, isDemo: boolean }} params @returns {string[]} */
export const getShownRecent = ({ recent, isDemo }) => (isDemo ? DEMO_RECENT : (Array.isArray(recent) ? recent : []))
  .filter((r) => typeof r === "string" && r).slice(0, RECENT_SHOWN);

// A Recent chip puts its text in the field, ready to add to (desk.js data-recent).
/** @param {string} recent */
export const getRecentText = (recent) => `${recent} `;

// The / or @ word being typed at the cursor; # stays text (03 §2.5, decision X).
/** @param {{ text: string, cursor: number }} params @returns {{ trigger: "/" | "@", start: number, typed: string } | null} */
export const getPickerQuery = ({ text, cursor }) => {
  const query = getTriggerQuery({ text, cursor });
  if (!query || query.trigger === "#") return null;
  return { trigger: query.trigger, start: query.start, typed: query.typed };
};

// A pick replaces the typed word (and any word characters right after the cursor) with the trigger
// and the value, then a space; the cursor lands after it.
/** @param {{ text: string, cursor: number, query: { trigger: string, start: number }, value: string }} params */
export const insertPick = ({ text, cursor, query, value }) => {
  const rest = /^\S*/.exec(text.slice(cursor))?.[0].length ?? 0;
  const inserted = `${query.trigger}${value} `;
  const next = `${text.slice(0, query.start)}${inserted}${text.slice(cursor + rest).replace(/^ /, "")}`;
  return { text: next, cursor: query.start + inserted.length };
};

// The demo world's stand-in for a started agent (demo mode never runs a CLI): a working terminal
// in Herdr's shape that model/world.js reads like a real one.
/**
 * @param {{ address: string, nonce: string, name: string, plan: StartPlan, space: string | null, lead: string | null, now: number }} params
 */
export const getDemoStartTerminal = ({ address, nonce, name, plan, space, lead, now }) => ({
  address,
  name: getHcName(name) || address,
  parent: plan.kind === "child" ? lead : null,
  state: "live",
  status: "working",
  report: { app: "claude-code", state: "working", msg: "Starting" },
  status_ms: now,
  program: { agent: true },
  labels: {
    ...plan.labels, [START_LABEL]: nonce, "revive.agent": "claude",
    ...(space ? { "herdr.space": space } : {}),
  },
});

// The demo input with the agents started in demo mode added (omnia.desk.nwDemo). A start may bring
// the space it opened (newSpace: a worktree space, as omnia-work makes one), which joins the spaces.
/** @template {{ terminals: any[], spaces?: any[] }} T @param {{ input: T, started: unknown }} params @returns {T} */
export const withDemoStarts = ({ input, started }) => {
  const list = Array.isArray(started) ? started.filter((t) => t && typeof t.address === "string") : [];
  if (list.length === 0) return input;
  const seen = new Set(input.terminals.map((t) => t.address));
  const known = new Set((input.spaces ?? []).map((s) => s.id));
  const opened = list.flatMap((t) => (t.newSpace && !known.has(t.newSpace.id) ? [t.newSpace] : []));
  return {
    ...input,
    terminals: [...input.terminals, ...list.filter((t) => !seen.has(t.address))],
    ...(opened.length > 0 ? { spaces: [...(input.spaces ?? []), ...opened.filter((s, i) => opened.findIndex((x) => x.id === s.id) === i)] } : {}),
  };
};

// The demo world's Haiku: the prompt's first three words that say something (desk.js haikuName).
const DEMO_STOP_WORDS = ["the", "a", "an", "in", "on", "of", "to", "and", "for", "with", "fix", "add", "make", "please", "this", "that", "it", "is"];
const DEMO_NAME_WORDS = 3;
/** @param {string} text */
export const getDemoHaikuName = (text) => text.toLowerCase().replace(/[^a-z0-9#\s-]/g, " ").split(/\s+/)
  .filter((w) => w && !DEMO_STOP_WORDS.includes(w) && !/^#|^\d+$/.test(w)).slice(0, DEMO_NAME_WORDS).join(" ") || "new work";
